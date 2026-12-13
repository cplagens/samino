// Sync engine, independent of the provider: journal set-up, joining with the recovery code or by
// pairing, and one sync round. The provider adapters (OneDrive, Google Drive) only implement `Cloud`.
// Cloud layout (docs/SYNC.md):
//   journal.json                 format, version, journal id – no content
//   keys/<deviceId>              journal key wrapped for that device + its sealed name
//   keys/recovery                journal key wrapped for the recovery code
//   pairing/<id>.request|.answer|.reveal   pairing messages, deleted afterwards
//   entries/<id>, sessions/<id>  sealed items (envelope.ts)
//   attachments/<id>             sealed attachment (binary, immutable)
//   attachments/<id>.deleted     sealed tombstone of a deleted attachment

import type { Attachment } from '../attachments';
import { attachmentRecord, readAttachmentRecord } from '../backup';
import { seal, open, openBytes, sealBytes } from './envelope';
import { CloudError } from './http';
import {
  SyncError,
  checkNumber,
  createJournalKey,
  createRecoveryCode,
  pairingCommitment,
  parseRecoveryCode,
  randomNonce,
  unwrapForDevice,
  unwrapWithRecovery,
  wrapForDevice,
  wrapForRecovery,
  type DeviceKeys,
} from './keys';
import { fileName, itemStamp, normalizeItem, replaces, type SyncItem } from './merge';

// MARK: Interfaces

export interface CloudFile {
  name: string;
  /** Changes whenever the file's content changes. */
  etag: string;
}

/** A folder at the provider that only Samino can see. Names are relative (`entries/<id>`). */
export interface Cloud {
  list(prefix: string): Promise<CloudFile[]>;
  get(name: string): Promise<{ text: string; etag: string } | null>;
  /** Creates or replaces the file; returns the new etag. */
  put(name: string, text: string): Promise<string>;
  delete(name: string): Promise<void>;
}

/** The device's own data, including tombstones of deleted entries. */
export interface LocalStore {
  items(): Promise<SyncItem[]>;
  /** Writes newer versions from the cloud (a tombstone deletes the entry and is kept). */
  apply(items: SyncItem[]): Promise<void>;
}

/** An opened journal: what is needed to read and write its files. */
export interface JournalSession {
  journalId: string;
  key: CryptoKey;
}

export const SYNC_FORMAT = 'samino-sync';
export const SYNC_VERSION = 1;

const JOURNAL_FILE = 'journal.json';
const RECOVERY_FILE = 'keys/recovery';

interface JournalFile {
  format: typeof SYNC_FORMAT;
  version: number;
  journalId: string;
  createdAt: string;
}

interface KeyFile {
  v: 1;
  deviceId: string;
  publicKey: string;
  approverId: string;
  approverPublicKey: string;
  wrappedKey: string;
  /** Device name, sealed with the journal key ('' until the device names itself). */
  name: string;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function readJson(cloud: Cloud, name: string): Promise<Record<string, unknown> | null> {
  const file = await cloud.get(name);
  if (!file) return null;
  try {
    const value: unknown = JSON.parse(file.text);
    if (isRecord(value)) return value;
  } catch {
    // fall through
  }
  throw new SyncError('invalidFile');
}

function strings<K extends string>(value: Record<string, unknown> | null, keys: K[]): Record<K, string> | null {
  if (!value) return null;
  for (const key of keys) if (typeof value[key] !== 'string') throw new SyncError('invalidFile');
  return value as Record<K, string>;
}

const keyFileName = (deviceId: string) => `keys/${deviceId}`;

// MARK: Journal

/** The journal in this cloud folder, or null if there is none yet. */
export async function readJournal(cloud: Cloud): Promise<JournalFile | null> {
  const file = await readJson(cloud, JOURNAL_FILE);
  if (!file) return null;
  if (file.format !== SYNC_FORMAT || typeof file.journalId !== 'string') throw new SyncError('invalidFile');
  if (typeof file.version !== 'number' || file.version > SYNC_VERSION) throw new SyncError('invalidFile');
  return file as unknown as JournalFile;
}

async function requireJournal(cloud: Cloud): Promise<JournalFile> {
  const journal = await readJournal(cloud);
  if (!journal) throw new SyncError('noJournal');
  return journal;
}

/** Stores the journal key for this device, wrapped by itself, under its own name. */
async function writeOwnKey(cloud: Cloud, session: JournalSession, device: DeviceKeys, deviceName: string) {
  const name = keyFileName(device.deviceId);
  const file: KeyFile = {
    v: 1,
    deviceId: device.deviceId,
    publicKey: device.publicKey,
    approverId: device.deviceId,
    approverPublicKey: device.publicKey,
    wrappedKey: await wrapForDevice(session.key, device, device.deviceId, device.publicKey, session.journalId),
    name: await seal(session.key, session.journalId, `${name}/name`, deviceName),
  };
  await cloud.put(name, JSON.stringify(file));
}

/**
 * First device: creates the journal key, its wrapped copies and journal.json (last, so a journal
 * that is only half set up is never found). The caller must show `recoveryCode` and have it confirmed.
 */
export async function createJournal(
  cloud: Cloud,
  device: DeviceKeys,
  deviceName: string,
): Promise<{ session: JournalSession; recoveryCode: string }> {
  if (await readJournal(cloud)) throw new SyncError('journalExists');
  const session: JournalSession = { journalId: crypto.randomUUID(), key: await createJournalKey() };
  const { code, secret } = await createRecoveryCode();
  await writeOwnKey(cloud, session, device, deviceName);
  await cloud.put(
    RECOVERY_FILE,
    JSON.stringify({ v: 1, wrappedKey: await wrapForRecovery(session.key, secret, session.journalId) }),
  );
  const journal: JournalFile = {
    format: SYNC_FORMAT,
    version: SYNC_VERSION,
    journalId: session.journalId,
    createdAt: new Date().toISOString(),
  };
  await cloud.put(JOURNAL_FILE, JSON.stringify(journal));
  return { session, recoveryCode: code };
}

/** No old device at hand: opens the journal with the recovery code and registers this device. */
export async function joinWithRecoveryCode(
  cloud: Cloud,
  device: DeviceKeys,
  deviceName: string,
  code: string,
): Promise<JournalSession> {
  const secret = await parseRecoveryCode(code);
  const journal = await requireJournal(cloud);
  const recovery = strings(await readJson(cloud, RECOVERY_FILE), ['wrappedKey']);
  if (!recovery) throw new SyncError('invalidFile');
  const session = { journalId: journal.journalId, key: await unwrapWithRecovery(recovery.wrappedKey, secret, journal.journalId) };
  await writeOwnKey(cloud, session, device, deviceName);
  return session;
}

/**
 * Opens the journal key this device stored for itself. Only a self-wrapped key is accepted: the
 * cloud cannot make one (it would need this device's private key), so it cannot slip in its own.
 */
export async function openOwnKey(cloud: Cloud, device: DeviceKeys): Promise<JournalSession> {
  const journal = await requireJournal(cloud);
  const file = strings(await readJson(cloud, keyFileName(device.deviceId)), ['approverId', 'wrappedKey']);
  if (!file || file.approverId !== device.deviceId) throw new SyncError('notApproved');
  const key = await unwrapForDevice(file.wrappedKey, device, device.publicKey, journal.journalId);
  return { journalId: journal.journalId, key };
}

// MARK: Pairing
//
// New device N                         cloud                     Old device O
// requestPairing: key, commitment ───► .request
//                                      .answer ◄────────────── answerPairing: key, nonce
// revealPairing: nonce ──────────────► .reveal        (both show checkNumber)
//                                      keys/N ◄─────────────── approvePairing (user said yes on O)
// completePairing (user said yes on N): unwrap, store self-wrapped key, delete pairing files

export interface PairingRequest {
  requestId: string;
  deviceId: string;
  publicKey: string;
  commitment: string;
}

interface PairingAnswer {
  approverId: string;
  publicKey: string;
  nonce: string;
}

/** What the new device keeps in memory while pairing. */
export interface NewDevicePairing {
  requestId: string;
  nonce: string;
  answer?: PairingAnswer;
}

/** What the approving device keeps in memory while pairing. */
export interface ApproverPairing {
  request: PairingRequest;
  nonce: string;
  newNonce?: string;
}

const pairingFile = (requestId: string, part: 'request' | 'answer' | 'reveal') => `pairing/${requestId}.${part}`;

export async function requestPairing(cloud: Cloud, device: DeviceKeys): Promise<NewDevicePairing> {
  await requireJournal(cloud);
  const nonce = randomNonce();
  const request: PairingRequest = {
    requestId: crypto.randomUUID(),
    deviceId: device.deviceId,
    publicKey: device.publicKey,
    commitment: await pairingCommitment(device.publicKey, nonce),
  };
  await cloud.put(pairingFile(request.requestId, 'request'), JSON.stringify(request));
  return { requestId: request.requestId, nonce };
}

/** Devices waiting for approval. */
export async function listPairingRequests(cloud: Cloud): Promise<PairingRequest[]> {
  const files = (await cloud.list('pairing/')).filter((f) => f.name.endsWith('.request'));
  const requests: PairingRequest[] = [];
  for (const file of files) {
    try {
      const request = strings(await readJson(cloud, file.name), ['requestId', 'deviceId', 'publicKey', 'commitment']);
      if (request && file.name === pairingFile(request.requestId, 'request')) requests.push(request);
    } catch {
      // a damaged request is ignored
    }
  }
  return requests;
}

/** Old device: answers a request with its key and a fresh nonce. */
export async function answerPairing(cloud: Cloud, device: DeviceKeys, request: PairingRequest): Promise<ApproverPairing> {
  const answer: PairingAnswer = { approverId: device.deviceId, publicKey: device.publicKey, nonce: randomNonce() };
  await cloud.put(pairingFile(request.requestId, 'answer'), JSON.stringify(answer));
  return { request, nonce: answer.nonce };
}

/** New device: once answered, reveals its nonce and returns the check number to show (else null). */
export async function revealPairing(
  cloud: Cloud,
  device: DeviceKeys,
  pairing: NewDevicePairing,
): Promise<string | null> {
  const answer = strings(await readJson(cloud, pairingFile(pairing.requestId, 'answer')), [
    'approverId',
    'publicKey',
    'nonce',
  ]);
  if (!answer) return null;
  pairing.answer = { approverId: answer.approverId, publicKey: answer.publicKey, nonce: answer.nonce };
  await cloud.put(pairingFile(pairing.requestId, 'reveal'), JSON.stringify({ nonce: pairing.nonce }));
  return checkNumber(answer.publicKey, device.publicKey, answer.nonce, pairing.nonce);
}

/** Old device: once revealed, returns the check number to compare (else null). */
export async function approverCheckNumber(cloud: Cloud, device: DeviceKeys, pairing: ApproverPairing): Promise<string | null> {
  const reveal = strings(await readJson(cloud, pairingFile(pairing.request.requestId, 'reveal')), ['nonce']);
  if (!reveal) return null;
  if ((await pairingCommitment(pairing.request.publicKey, reveal.nonce)) !== pairing.request.commitment) {
    throw new SyncError('pairingMismatch');
  }
  pairing.newNonce = reveal.nonce;
  return checkNumber(device.publicKey, pairing.request.publicKey, pairing.nonce, reveal.nonce);
}

/** Old device, after the user confirmed the same number on both screens: shares the journal key. */
export async function approvePairing(
  cloud: Cloud,
  session: JournalSession,
  device: DeviceKeys,
  pairing: ApproverPairing,
): Promise<void> {
  if (!pairing.newNonce) throw new SyncError('pairingMismatch');
  const { request } = pairing;
  const file: KeyFile = {
    v: 1,
    deviceId: request.deviceId,
    publicKey: request.publicKey,
    approverId: device.deviceId,
    approverPublicKey: device.publicKey,
    wrappedKey: await wrapForDevice(session.key, device, request.deviceId, request.publicKey, session.journalId),
    name: '',
  };
  await cloud.put(keyFileName(request.deviceId), JSON.stringify(file));
}

/** Old device: the numbers differed or the user said no. */
export async function rejectPairing(cloud: Cloud, requestId: string): Promise<void> {
  for (const part of ['request', 'answer', 'reveal'] as const) await cloud.delete(pairingFile(requestId, part));
}

/**
 * New device, after the user confirmed the same number here too: opens the journal key – only if
 * it was wrapped by the very key that went into the check number – and stores it self-wrapped.
 * Returns null while the old device has not approved yet.
 */
export async function completePairing(
  cloud: Cloud,
  device: DeviceKeys,
  deviceName: string,
  pairing: NewDevicePairing,
): Promise<JournalSession | null> {
  if (!pairing.answer) throw new SyncError('pairingMismatch');
  const journal = await requireJournal(cloud);
  const file = strings(await readJson(cloud, keyFileName(device.deviceId)), ['approverId', 'approverPublicKey', 'wrappedKey']);
  if (!file) return null;
  if (file.approverId !== pairing.answer.approverId || file.approverPublicKey !== pairing.answer.publicKey) {
    throw new SyncError('pairingMismatch');
  }
  const key = await unwrapForDevice(file.wrappedKey, device, pairing.answer.publicKey, journal.journalId);
  const session = { journalId: journal.journalId, key };
  await writeOwnKey(cloud, session, device, deviceName);
  await rejectPairing(cloud, pairing.requestId);
  return session;
}

// MARK: Sync

/** What this device knows about the cloud, kept between rounds (no content). */
export interface SyncState {
  /** File name → etag of the version last read or written. */
  etags: Record<string, string>;
  /** File name → stamp of the version in the cloud. */
  stamps: Record<string, string>;
}

export const emptySyncState = (): SyncState => ({ etags: {}, stamps: {} });

/** A new state that keeps what other rounds know (file names outside `prefixes`). */
function keepOthers(state: SyncState, prefixes: string[]): SyncState {
  const mine = (name: string) => prefixes.some((p) => name.startsWith(p));
  const pick = (record: Record<string, string>) => Object.fromEntries(Object.entries(record).filter(([n]) => !mine(n)));
  return { etags: pick(state.etags), stamps: pick(state.stamps) };
}

export interface SyncResult {
  state: SyncState;
  downloaded: number;
  applied: number;
  uploaded: number;
  /** Files that could not be opened (damaged, foreign, newer format) – left alone. */
  failed: number;
}

/**
 * One round: read the files that changed since last time, keep the newer side of each item, upload
 * what is newer here. Never deletes a file; a delete travels as a tombstone. Uploads are plain
 * replaces: if two devices write the same file at once, the next round on each side compares again
 * and re-uploads the newer version, so all devices end up with the same result.
 */
export async function syncOnce(
  cloud: Cloud,
  local: LocalStore,
  session: JournalSession,
  state: SyncState,
): Promise<SyncResult> {
  const files = [...(await cloud.list('entries/')), ...(await cloud.list('sessions/'))];
  const localItems = new Map((await local.items()).map((item) => [fileName(item), item]));
  const next = keepOthers(state, ['entries/', 'sessions/']);
  const toApply: SyncItem[] = [];
  const toUpload: SyncItem[] = [];
  const decided = new Set<string>();
  let downloaded = 0;
  let failed = 0;

  for (const file of files) {
    const mine = localItems.get(file.name);
    const known = state.stamps[file.name];
    // Unchanged since last round – unless this device holds an older version (e.g. an edit made
    // with a clock that runs behind), which must be replaced by the cloud's.
    const localIsOlder = mine !== undefined && known !== undefined && itemStamp(mine) < known;
    if (state.etags[file.name] === file.etag && !localIsOlder) {
      next.etags[file.name] = file.etag;
      if (known !== undefined) next.stamps[file.name] = known;
      continue;
    }
    const fetched = await cloud.get(file.name);
    if (!fetched) continue;
    let remote: SyncItem | null = null;
    try {
      remote = normalizeItem(await open(session.key, session.journalId, file.name, fetched.text), file.name);
    } catch {
      remote = null;
    }
    if (!remote) {
      failed++; // etag not recorded: tried again next round
      continue;
    }
    downloaded++;
    next.etags[file.name] = fetched.etag;
    next.stamps[file.name] = itemStamp(remote);
    decided.add(file.name);
    if (!mine || replaces(remote, mine)) toApply.push(remote);
    else if (replaces(mine, remote)) toUpload.push(mine);
  }

  for (const [name, item] of localItems) {
    if (decided.has(name)) continue;
    const known = next.stamps[name];
    if (known === undefined || itemStamp(item) > known) toUpload.push(item);
  }

  if (toApply.length > 0) await local.apply(toApply);
  for (const item of toUpload) {
    const name = fileName(item);
    next.etags[name] = await cloud.put(name, await seal(session.key, session.journalId, name, item));
    next.stamps[name] = itemStamp(item);
  }
  return { state: next, downloaded, applied: toApply.length, uploaded: toUpload.length, failed };
}

// MARK: Attachments
//
// Attachments never change, so the merge is simple: a delete always wins. Each one has two possible
// files: its content (`attachments/<id>`, written once) and, after a delete, a small tombstone
// (`attachments/<id>.deleted`); then the content file is removed to free space. The listing alone
// tells which attachments exist, so a device downloads only content it does not have and never
// re-reads a photo it holds. Tombstones are read (sealed, so the provider cannot forge one) once
// per version; their stamps live in SyncState like those of entries.

/** A deleted attachment, kept so that sync can pass the delete on. */
export interface AttachmentTombstone {
  id: string;
  deletedAt: string;
}

/** The device's attachments; files are loaded one at a time. */
export interface AttachmentStore {
  ids(): Promise<string[]>;
  tombstones(): Promise<AttachmentTombstone[]>;
  get(id: string): Promise<Attachment | undefined>;
  /**
   * Stores an attachment from another device. If it or its entry was deleted here in the meantime,
   * the store keeps a tombstone instead (which the next round passes on).
   */
  add(attachment: Attachment): Promise<void>;
  /** Deletes attachments here and keeps their tombstones. */
  remove(tombstones: AttachmentTombstone[]): Promise<void>;
}

export interface AttachmentSyncResult {
  state: SyncState;
  downloaded: number;
  /** Attachments added or deleted here. */
  applied: number;
  uploaded: number;
  failed: number;
}

const ATTACHMENTS_PREFIX = 'attachments/';
const DELETED_SUFFIX = '.deleted';
const attachmentFile = (id: string) => `${ATTACHMENTS_PREFIX}${id}`;
const attachmentTombstoneFile = (id: string) => `${ATTACHMENTS_PREFIX}${id}${DELETED_SUFFIX}`;

/** Opens a sealed attachment tombstone that belongs to `name`, else throws `invalidFile`. */
async function openAttachmentTombstone(session: JournalSession, name: string, text: string): Promise<AttachmentTombstone> {
  const value = await open(session.key, session.journalId, name, text);
  if (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.deletedAt === 'string' &&
    !Number.isNaN(Date.parse(value.deletedAt)) &&
    name === attachmentTombstoneFile(value.id)
  ) {
    return { id: value.id, deletedAt: value.deletedAt };
  }
  throw new SyncError('invalidFile');
}

/**
 * A provider error that concerns one file, not the connection or the sign-in: offline (0),
 * signed out (401, 403) and throttled (429) end the round, so the app can say so.
 */
function fileOnlyFailure(error: unknown): boolean {
  return error instanceof CloudError && ![0, 401, 403, 429].includes(error.status);
}

/**
 * One attachment round, after `syncOnce` (so the entries are there first). Uploads attachments and
 * deletes the cloud does not have yet, downloads missing attachments, applies deletes from other
 * devices. Works through one file at a time, so photos are never all in memory at once.
 */
export async function syncAttachments(
  cloud: Cloud,
  local: AttachmentStore,
  session: JournalSession,
  state: SyncState,
): Promise<AttachmentSyncResult> {
  const next = keepOthers(state, [ATTACHMENTS_PREFIX]);
  const result: AttachmentSyncResult = { state: next, downloaded: 0, applied: 0, uploaded: 0, failed: 0 };
  const content = new Set<string>();
  const deletedInCloud = new Map<string, string>();

  for (const file of await cloud.list(ATTACHMENTS_PREFIX)) {
    const rest = file.name.slice(ATTACHMENTS_PREFIX.length);
    if (!rest.endsWith(DELETED_SUFFIX)) {
      content.add(rest);
      continue;
    }
    let stamp = state.etags[file.name] === file.etag ? state.stamps[file.name] : undefined;
    if (stamp === undefined) {
      const fetched = await cloud.get(file.name);
      if (!fetched) continue;
      try {
        stamp = (await openAttachmentTombstone(session, file.name, fetched.text)).deletedAt;
      } catch {
        result.failed++; // not recorded: tried again next round
        continue;
      }
      result.downloaded++;
      next.etags[file.name] = fetched.etag;
    } else {
      next.etags[file.name] = file.etag;
    }
    next.stamps[file.name] = stamp;
    deletedInCloud.set(rest.slice(0, -DELETED_SUFFIX.length), stamp);
  }

  // Deletes: from the cloud to here, from here to the cloud; then the content files go.
  const here = new Set(await local.ids());
  const toRemove = [...deletedInCloud]
    .filter(([id]) => here.has(id))
    .map(([id, deletedAt]) => ({ id, deletedAt }));
  if (toRemove.length > 0) {
    await local.remove(toRemove);
    result.applied += toRemove.length;
    for (const { id } of toRemove) here.delete(id);
  }
  for (const tombstone of await local.tombstones()) {
    if (deletedInCloud.has(tombstone.id)) continue;
    const name = attachmentTombstoneFile(tombstone.id);
    next.etags[name] = await cloud.put(name, await seal(session.key, session.journalId, name, tombstone));
    next.stamps[name] = tombstone.deletedAt;
    deletedInCloud.set(tombstone.id, tombstone.deletedAt);
    result.uploaded++;
  }
  for (const id of content) {
    if (deletedInCloud.has(id)) await cloud.delete(attachmentFile(id));
  }

  // New attachments here go up, one at a time.
  for (const id of here) {
    if (content.has(id) || deletedInCloud.has(id)) continue;
    const attachment = await local.get(id);
    if (!attachment) continue; // deleted in between
    const name = attachmentFile(id);
    try {
      await cloud.put(name, await sealBytes(session.key, session.journalId, name, attachmentRecord(attachment)));
    } catch (error) {
      if (!fileOnlyFailure(error)) throw error;
      result.failed++; // this file only (too large, refused): the others still go, tried again next round
      continue;
    }
    result.uploaded++;
  }

  // Attachments of other devices come down, one at a time.
  for (const id of content) {
    if (here.has(id) || deletedInCloud.has(id)) continue;
    const name = attachmentFile(id);
    const fetched = await cloud.get(name);
    if (!fetched) continue;
    let attachment: Attachment | null = null;
    try {
      attachment = readAttachmentRecord(await openBytes(session.key, session.journalId, name, fetched.text));
    } catch {
      attachment = null;
    }
    if (!attachment || attachment.id !== id) {
      result.failed++; // left alone, tried again next round
      continue;
    }
    await local.add(attachment);
    result.downloaded++;
    result.applied++;
  }
  return result;
}
