// Encrypted backup file (.samino), encrypted with AES-GCM (256 bit) under a key derived from a
// passphrase with PBKDF2-SHA-256. Without the passphrase the file is unreadable – so it can live in
// iCloud Drive or any other place.
//
// Version 2 (written now) is binary so attachments need no base64:
//   one line of JSON (format, version, kdf) + "\n", then records [u32 length][12-byte IV][ciphertext].
//   Each record is sealed on its own with its index as additional data (no reordering).
//   Record 0: JSON { schema: 2, entries, trainingSessions, attachmentCount }.
//   Records 1…n: one attachment each: [u32 meta length][meta JSON][data][thumbnail].
// Version 1 (still read): one JSON object with the base64 ciphertext of the entries.

import type { Attachment } from './attachments';
import { ENTRY_KINDS, type EntryKind, type JournalEntry, type PromptAnswer, type TrainingSession } from './model';

export const BACKUP_FORMAT = 'samino-backup';
export const BACKUP_VERSION = 2;
export const DEFAULT_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 8;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

export interface BackupContent {
  entries: JournalEntry[];
  trainingSessions: TrainingSession[];
}

export type BackupErrorCode = 'invalidFile' | 'unsupportedVersion' | 'wrongPassphrase';

export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(code);
  }
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Writes a version 1 file (only for tests and reading old backups; the app writes version 2). */
export async function encryptBackup(
  content: BackupContent,
  passphrase: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<BackupFile> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = new TextEncoder().encode(
    JSON.stringify({ schema: 1, entries: content.entries, trainingSessions: content.trainingSessions }),
  );
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return {
    format: BACKUP_FORMAT,
    version: 1,
    createdAt: new Date().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(cipher),
  };
}

/** Reads and checks the outer file structure (no passphrase needed). */
export function parseBackupFile(text: string): BackupFile {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupError('invalidFile');
  }
  if (!isRecord(file) || file.format !== BACKUP_FORMAT) throw new BackupError('invalidFile');
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) throw new BackupError('unsupportedVersion');
  if (file.version !== 1) throw new BackupError('invalidFile');
  const kdf = file.kdf;
  const cipher = file.cipher;
  if (
    !isRecord(kdf) ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    typeof kdf.iterations !== 'number' ||
    kdf.iterations < 1 ||
    typeof kdf.salt !== 'string' ||
    !isRecord(cipher) ||
    cipher.name !== 'AES-GCM' ||
    typeof cipher.iv !== 'string' ||
    typeof file.data !== 'string'
  ) {
    throw new BackupError('invalidFile');
  }
  return file as unknown as BackupFile;
}

export async function decryptBackup(file: BackupFile, passphrase: string): Promise<BackupContent> {
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>;
  try {
    salt = fromBase64(file.kdf.salt);
    iv = fromBase64(file.cipher.iv);
    data = fromBase64(file.data);
  } catch {
    throw new BackupError('invalidFile');
  }
  const key = await deriveKey(passphrase, salt, file.kdf.iterations);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  } catch {
    // AES-GCM authenticates the data: a wrong passphrase (or a damaged file) fails here.
    throw new BackupError('wrongPassphrase');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new BackupError('invalidFile');
  }
  if (!isRecord(payload) || !Array.isArray(payload.entries)) throw new BackupError('invalidFile');
  const sessions = Array.isArray(payload.trainingSessions) ? payload.trainingSessions : [];
  return {
    entries: payload.entries.map(normalizeEntry).filter((e): e is JournalEntry => e !== null),
    trainingSessions: sessions.map(normalizeSession).filter((s): s is TrainingSession => s !== null),
  };
}

// MARK: Version 2

/** Reads attachments one at a time (so a backup never holds all photos in memory twice). */
export type AttachmentLoader = (id: string) => Promise<Attachment | undefined>;

interface HeaderV2 {
  format: typeof BACKUP_FORMAT;
  version: 2;
  createdAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM' };
}

/** The header line is short; a version 1 file has no newline near its start. */
const HEADER_MAX_BYTES = 4096;

const u32 = (n: number) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, n);
  return bytes;
};

async function sealRecord(key: CryptoKey, index: number, plain: Uint8Array<ArrayBuffer>): Promise<BlobPart[]> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: u32(index) }, key, plain);
  return [u32(cipher.byteLength), iv, cipher];
}

/**
 * Creates a version 2 backup: entries, training sessions and every attachment in `attachmentIds`
 * (ids that no longer exist are skipped).
 */
export async function createBackupBlob(
  content: { entries: JournalEntry[]; trainingSessions: TrainingSession[] },
  attachmentIds: string[],
  load: AttachmentLoader,
  passphrase: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, iterations);
  const records: BlobPart[] = [];
  let count = 0;
  for (const id of attachmentIds) {
    const a = await load(id);
    if (!a) continue;
    count++;
    records.push(...(await sealRecord(key, count, attachmentRecord(a))));
  }
  const first = new TextEncoder().encode(
    JSON.stringify({
      schema: 2,
      entries: content.entries,
      trainingSessions: content.trainingSessions,
      attachmentCount: count,
    }),
  );
  const header: HeaderV2 = {
    format: BACKUP_FORMAT,
    version: 2,
    createdAt: new Date().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM' },
  };
  return new Blob([JSON.stringify(header) + '\n', ...(await sealRecord(key, 0, first)), ...records], {
    type: 'application/octet-stream',
  });
}

function attachmentRecord(a: Attachment): Uint8Array<ArrayBuffer> {
  const thumbnail = a.thumbnail ?? new ArrayBuffer(0);
  const meta = new TextEncoder().encode(
    JSON.stringify({
      id: a.id,
      entryId: a.entryId,
      name: a.name,
      type: a.type,
      created: a.created,
      width: a.width,
      height: a.height,
      motionOf: a.motionOf,
      dataLength: a.data.byteLength,
      thumbnailLength: thumbnail.byteLength,
    }),
  );
  const out = new Uint8Array(4 + meta.length + a.data.byteLength + thumbnail.byteLength);
  out.set(u32(meta.length), 0);
  out.set(meta, 4);
  out.set(new Uint8Array(a.data), 4 + meta.length);
  out.set(new Uint8Array(thumbnail), 4 + meta.length + a.data.byteLength);
  return out;
}

/** A backup opened with its passphrase: the entries, and the attachments read one by one. */
export interface OpenedBackup {
  content: BackupContent;
  attachmentCount: number;
  /** Yields every attachment; throws BackupError('invalidFile') on a damaged or cut-off file. */
  attachments(): AsyncGenerator<Attachment>;
}

/** Opens a backup file of any version. Throws BackupError. */
export async function openBackup(blob: Blob, passphrase: string): Promise<OpenedBackup> {
  const start = new Uint8Array(await blob.slice(0, HEADER_MAX_BYTES).arrayBuffer());
  const newline = start.indexOf(10);
  const header = newline > 0 ? parseHeaderV2(new TextDecoder().decode(start.subarray(0, newline))) : null;
  if (!header) {
    const content = await decryptBackup(parseBackupFile(await blob.text()), passphrase);
    return { content, attachmentCount: 0, async *attachments() {} };
  }

  let salt: Uint8Array<ArrayBuffer>;
  try {
    salt = fromBase64(header.kdf.salt);
  } catch {
    throw new BackupError('invalidFile');
  }
  const key = await deriveKey(passphrase, salt, header.kdf.iterations);
  let offset = newline + 1;
  const next = async (index: number): Promise<Uint8Array> => {
    const sizeBytes = new Uint8Array(await blob.slice(offset, offset + 4).arrayBuffer());
    if (sizeBytes.length < 4) throw new BackupError('invalidFile');
    const size = new DataView(sizeBytes.buffer).getUint32(0);
    const body = await blob.slice(offset + 4, offset + 16 + size).arrayBuffer();
    if (body.byteLength !== 12 + size) throw new BackupError('invalidFile');
    offset += 16 + size;
    const iv = new Uint8Array(body, 0, 12);
    try {
      return new Uint8Array(
        await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: u32(index) }, key, new Uint8Array(body, 12)),
      );
    } catch {
      throw new BackupError(index === 0 ? 'wrongPassphrase' : 'invalidFile');
    }
  };

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(await next(0)));
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError('invalidFile');
  }
  if (!isRecord(payload) || !Array.isArray(payload.entries)) throw new BackupError('invalidFile');
  const sessions = Array.isArray(payload.trainingSessions) ? payload.trainingSessions : [];
  const count = typeof payload.attachmentCount === 'number' ? payload.attachmentCount : 0;
  return {
    content: {
      entries: payload.entries.map(normalizeEntry).filter((e): e is JournalEntry => e !== null),
      trainingSessions: sessions.map(normalizeSession).filter((s): s is TrainingSession => s !== null),
    },
    attachmentCount: count,
    async *attachments() {
      for (let i = 1; i <= count; i++) {
        const attachment = readAttachmentRecord(await next(i));
        if (attachment) yield attachment;
      }
    },
  };
}

function parseHeaderV2(line: string): HeaderV2 | null {
  let header: unknown;
  try {
    header = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(header) || header.format !== BACKUP_FORMAT) return null;
  if (typeof header.version !== 'number' || header.version > BACKUP_VERSION) {
    throw new BackupError('unsupportedVersion');
  }
  const kdf = header.kdf;
  if (
    header.version !== 2 ||
    !isRecord(kdf) ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    typeof kdf.iterations !== 'number' ||
    kdf.iterations < 1 ||
    typeof kdf.salt !== 'string'
  ) {
    throw new BackupError('invalidFile');
  }
  return header as unknown as HeaderV2;
}

/** Unpacks one attachment record; null when its metadata is not usable (skipped, not fatal). */
function readAttachmentRecord(bytes: Uint8Array): Attachment | null {
  if (bytes.length < 4) throw new BackupError('invalidFile');
  const metaLength = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  let meta: unknown;
  try {
    meta = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + metaLength)));
  } catch {
    throw new BackupError('invalidFile');
  }
  if (!isRecord(meta)) throw new BackupError('invalidFile');
  const dataLength = typeof meta.dataLength === 'number' ? meta.dataLength : -1;
  const thumbLength = typeof meta.thumbnailLength === 'number' ? meta.thumbnailLength : 0;
  const dataStart = 4 + metaLength;
  if (dataLength < 0 || thumbLength < 0 || dataStart + dataLength + thumbLength !== bytes.length) {
    throw new BackupError('invalidFile');
  }
  if (typeof meta.id !== 'string' || !meta.id || typeof meta.entryId !== 'string' || !isDate(meta.created)) {
    return null;
  }
  const copy = (from: number, length: number) => bytes.slice(from, from + length).buffer;
  const size = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : undefined);
  const attachment: Attachment = {
    id: meta.id,
    entryId: meta.entryId,
    name: str(meta.name, 'file'),
    type: str(meta.type),
    size: dataLength,
    created: meta.created,
    data: copy(dataStart, dataLength),
  };
  if (thumbLength > 0) attachment.thumbnail = copy(dataStart + dataLength, thumbLength);
  const width = size(meta.width);
  const height = size(meta.height);
  if (width && height) Object.assign(attachment, { width, height });
  if (typeof meta.motionOf === 'string' && meta.motionOf) attachment.motionOf = meta.motionOf;
  return attachment;
}

/**
 * Attachments are never edited, so restoring one = adding it when its id is unknown here and its
 * entry exists (after the entries were merged).
 */
export function shouldRestoreAttachment(a: Attachment, existingIds: Set<string>, entryIds: Set<string>): boolean {
  return !existingIds.has(a.id) && entryIds.has(a.entryId);
}

export interface MergeResult {
  entriesToWrite: JournalEntry[];
  sessionsToWrite: TrainingSession[];
  added: number;
  updated: number;
  unchanged: number;
  /** Attachments added by the restore (set by the app after the entries were merged). */
  attachmentsAdded?: number;
}

/**
 * Restore = merge by id, never a silent overwrite: new entries are added, an existing entry is only
 * replaced when the backup holds a newer version of it (later `updatedAt`). Nothing is deleted.
 */
export function mergeBackup(
  existing: { entries: JournalEntry[]; trainingSessions: TrainingSession[] },
  incoming: BackupContent,
): MergeResult {
  const byId = new Map(existing.entries.map((e) => [e.id, e]));
  const result: MergeResult = { entriesToWrite: [], sessionsToWrite: [], added: 0, updated: 0, unchanged: 0 };
  for (const entry of incoming.entries) {
    const current = byId.get(entry.id);
    if (!current) {
      result.entriesToWrite.push(entry);
      result.added++;
    } else if (entry.updatedAt > current.updatedAt) {
      result.entriesToWrite.push(entry);
      result.updated++;
    } else {
      result.unchanged++;
    }
  }
  const sessionIds = new Set(existing.trainingSessions.map((s) => s.id));
  result.sessionsToWrite = incoming.trainingSessions.filter((s) => !sessionIds.has(s.id));
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

function normalizeAnswer(value: unknown, index: number): PromptAnswer | null {
  if (!isRecord(value)) return null;
  return {
    promptId: str(value.promptId),
    promptText: str(value.promptText),
    order: typeof value.order === 'number' ? value.order : index,
    text: str(value.text),
    checked: typeof value.checked === 'boolean' ? value.checked : null,
  };
}

/** Accepts only well-formed entries; unknown fields are dropped. */
export function normalizeEntry(value: unknown): JournalEntry | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || !isDate(value.createdAt)) return null;
  const kind = ENTRY_KINDS.includes(value.kind as EntryKind) ? (value.kind as EntryKind) : 'free';
  const mood = typeof value.mood === 'number' && value.mood >= 1 && value.mood <= 5 ? Math.round(value.mood) : null;
  const answers = Array.isArray(value.answers)
    ? value.answers.map(normalizeAnswer).filter((a): a is PromptAnswer => a !== null)
    : [];
  return {
    id: value.id,
    createdAt: value.createdAt,
    updatedAt: isDate(value.updatedAt) ? value.updatedAt : value.createdAt,
    kind,
    title: str(value.title),
    body: str(value.body),
    mood,
    isFavorite: value.isFavorite === true,
    answers,
  };
}

export function normalizeSession(value: unknown): TrainingSession | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !isDate(value.completedAt)) return null;
  return {
    id: value.id,
    trainingId: str(value.trainingId),
    exerciseId: str(value.exerciseId),
    completedAt: value.completedAt,
    note: str(value.note),
  };
}
