// App state: all entries are loaded into memory (a journal stays small) and written through to
// IndexedDB. Arrays are replaced, never mutated, so Svelte sees every change ($state.raw).

import {
  createBackupBlob,
  mergeBackup,
  openBackup,
  shouldRestoreAttachment,
  type MergeResult,
} from './backup';
import type { Attachment } from './attachments';
import { Database } from './db';
import {
  answerPairing,
  approvePairing,
  approverCheckNumber,
  completePairing,
  createJournal,
  emptySyncState,
  joinWithRecoveryCode,
  listPairingRequests,
  openOwnKey,
  readJournal,
  rejectPairing,
  requestPairing,
  revealPairing,
  syncAttachments,
  syncOnce,
  type ApproverPairing,
  type Cloud,
  type NewDevicePairing,
  type SyncResult,
} from './sync/engine';
import { createDeviceKeys, SyncError, type DeviceKeys } from './sync/keys';
import { GoogleDriveCloud } from './sync/gdrive';
import { CloudError } from './sync/http';
import { OneDriveCloud } from './sync/onedrive';
import {
  beginSignIn,
  completeSignIn,
  isSignInRedirect,
  OAuthError,
  TokenSource,
  type OAuthConfig,
  type ProviderId,
} from './sync/oauth';
import { createEntry, newId, nowISO, type JournalEntry, type TrainingSession } from './model';
import { requestPersistentStorage } from './platform';

const LAST_BACKUP = 'lastBackupAt';
const LAST_SYNC = 'lastSyncAt';

/** What `connectCloud` found: no journal yet, joined again with this device's own key, or a
 *  journal this device cannot open yet (needs the recovery code or a pairing). */
export type CloudJournal = 'none' | 'joined' | 'locked';

/** Why the last background sync failed, for a kind message: no connection, sign in again, other. */
export type SyncProblem = 'offline' | 'signIn' | 'failed';

export class AppState {
  entries = $state.raw<JournalEntry[]>([]);
  sessions = $state.raw<TrainingSession[]>([]);
  /** Ids of entries that have attachments (for the paperclip in the journal list). */
  withAttachments = $state.raw<Set<string>>(new Set());
  lastBackupAt = $state<string | null>(null);
  persistent = $state(false);
  status = $state<'loading' | 'ready' | 'unavailable'>('loading');
  syncing = $state(false);
  /** Signed in to the cloud provider on this device (tokens stored). */
  cloudSignedIn = $state(false);
  /** The provider signed in to on this device, or null. */
  cloudProvider = $state<ProviderId | null>(null);
  /** Error code of the last failed sign-in (`OAuthError.code`), until the next attempt. */
  signInError = $state<string | null>(null);
  /** This device has joined a sync journal (its key is stored). */
  syncJoined = $state(false);
  lastSyncAt = $state<string | null>(null);
  /** The last background sync failed; cleared by the next successful round. */
  syncProblem = $state<SyncProblem | null>(null);
  /** Builds the cloud for background syncs (set by the app once sync is available); null = off. */
  syncProvider: (() => Promise<Cloud | null>) | null = null;
  /** Wait this long (ms) after a change before syncing, so a burst of saves becomes one round. */
  syncDelay = 3000;

  private db: Database | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;

  /** `db` is for tests; the app opens its own. */
  async init(db?: Database): Promise<void> {
    try {
      this.db = db ?? (await Database.open());
      const [entries, sessions, lastBackupAt, tokens, journal, lastSyncAt] = await Promise.all([
        this.db.allEntries(),
        this.db.allSessions(),
        this.db.getMeta<string>(LAST_BACKUP),
        this.db.getCloudTokens(),
        this.db.getJournal(),
        this.db.getMeta<string>(LAST_SYNC),
      ]);
      this.entries = entries;
      this.withAttachments = await this.db.entryIdsWithAttachments();
      this.sessions = sessions;
      this.lastBackupAt = lastBackupAt ?? null;
      this.cloudSignedIn = tokens !== undefined;
      this.cloudProvider = tokens ? (tokens.provider ?? 'onedrive') : null;
      this.syncJoined = journal !== undefined;
      this.lastSyncAt = lastSyncAt ?? null;
      this.status = 'ready';
    } catch (error) {
      console.error('Samino: storage unavailable', error);
      this.status = 'unavailable';
      return;
    }
    this.persistent = await requestPersistentStorage();
  }

  /** Reads entries and sessions again, e.g. after a sync wrote newer versions. */
  private async reload(): Promise<void> {
    const [entries, sessions] = await Promise.all([this.store.allEntries(), this.store.allSessions()]);
    this.entries = entries;
    this.sessions = sessions;
    await this.refreshAttachmentMarks();
  }

  /**
   * One sync round with the journal this device has joined. Returns null when sync is not set up
   * or a round is already running. Errors (offline, provider) are passed on; nothing is lost then,
   * the next round starts again from the stored state.
   */
  async syncNow(cloud: Cloud): Promise<SyncResult | null> {
    if (this.syncing) return null;
    const db = this.store;
    this.syncing = true;
    try {
      const journal = await db.getJournal();
      if (!journal) return null;
      const state = (await db.getSyncState()) ?? emptySyncState();
      const result = await syncOnce(cloud, db.localStore, journal, state);
      await db.setSyncState(result.state);
      if (result.applied > 0) await this.reload();
      // Attachments after the entries (they belong to them); an attachment that fails to upload
      // (offline, provider limit) leaves the entries' progress stored.
      const files = await syncAttachments(cloud, db.attachmentStore, journal, result.state);
      await db.setSyncState(files.state);
      if (files.applied > 0) await this.refreshAttachmentMarks();
      const now = nowISO();
      await db.setMeta(LAST_SYNC, now);
      this.lastSyncAt = now;
      return result;
    } finally {
      this.syncing = false;
    }
  }

  /**
   * A sync round that never throws: failures end up in `syncProblem` (the stored state is kept,
   * the next round starts from there). Returns true when a round ran and succeeded.
   */
  async syncQuietly(cloud?: Cloud | null): Promise<boolean> {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    try {
      const target = cloud ?? (await this.syncProvider?.()) ?? null;
      if (!target) return false;
      const result = await this.syncNow(target);
      if (result) this.syncProblem = null;
      return result !== null;
    } catch (error) {
      this.syncProblem = syncProblemOf(error);
      return false;
    }
  }

  /** Asks for a sync soon (after a change, at start, back online); several requests become one round. */
  requestSync(delay = this.syncDelay): void {
    if (!this.syncJoined || !this.syncProvider) return;
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.syncQuietly(), delay);
  }

  /**
   * The cloud of the signed-in provider, or null when not signed in (or this build does not offer
   * that provider any more). `configs`: the providers this build offers.
   */
  async providerCloud(configs: OAuthConfig | OAuthConfig[], fetchImpl?: typeof fetch): Promise<Cloud | null> {
    const tokens = await this.cloudTokens(configs, fetchImpl);
    if (!tokens) return null;
    return tokens.provider === 'gdrive'
      ? new GoogleDriveCloud(tokens.accessToken, fetchImpl)
      : new OneDriveCloud(tokens.accessToken, fetchImpl);
  }

  /** This device's sync identity, created and stored on first use. */
  private async deviceKeys(): Promise<DeviceKeys> {
    const db = this.store;
    const existing = await db.getDeviceKeys();
    if (existing) return existing;
    const keys = await createDeviceKeys();
    await db.setDeviceKeys(keys);
    return keys;
  }

  /**
   * After sign-in: looks for a journal in the cloud. If this device stored its own key there
   * before (sync was turned off and on again), it joins again right away.
   */
  async connectCloud(cloud: Cloud): Promise<CloudJournal> {
    if (!(await readJournal(cloud))) return 'none';
    try {
      const session = await openOwnKey(cloud, await this.deviceKeys());
      await this.store.setJournal(session);
      this.syncJoined = true;
      return 'joined';
    } catch (error) {
      if (error instanceof SyncError && error.code === 'notApproved') return 'locked';
      throw error;
    }
  }

  /** First device: creates the journal and joins it. The caller must show the recovery code. */
  async createSyncJournal(cloud: Cloud, deviceName: string): Promise<string> {
    const { session, recoveryCode } = await createJournal(cloud, await this.deviceKeys(), deviceName);
    await this.store.setJournal(session);
    this.syncJoined = true;
    return recoveryCode;
  }

  /** Joins the journal in the cloud with its recovery code. */
  async joinSyncJournal(cloud: Cloud, deviceName: string, code: string): Promise<void> {
    const session = await joinWithRecoveryCode(cloud, await this.deviceKeys(), deviceName, code);
    await this.store.setJournal(session);
    this.syncJoined = true;
  }

  // Pairing (docs/SYNC.md, "Add a second device"). The pairing objects only live in memory: a
  // pairing that is left half-way is simply started again.

  /** New device: asks the devices that already joined for the journal key. */
  async requestDevicePairing(cloud: Cloud): Promise<NewDevicePairing> {
    return requestPairing(cloud, await this.deviceKeys());
  }

  /** New device: the check number once another device answered, else null (ask again later). */
  async newDeviceCheckNumber(cloud: Cloud, pairing: NewDevicePairing): Promise<string | null> {
    return revealPairing(cloud, await this.deviceKeys(), pairing);
  }

  /**
   * New device, after the user confirmed the number: joins once the other device approved.
   * Returns false while it has not approved yet.
   */
  async finishDevicePairing(cloud: Cloud, deviceName: string, pairing: NewDevicePairing): Promise<boolean> {
    const session = await completePairing(cloud, await this.deviceKeys(), deviceName, pairing);
    if (!session) return false;
    await this.store.setJournal(session);
    this.syncJoined = true;
    return true;
  }

  /** Joined device: answers the first device that waits for approval; null when none waits. */
  async answerDevicePairing(cloud: Cloud): Promise<ApproverPairing | null> {
    const [request] = await listPairingRequests(cloud);
    return request ? answerPairing(cloud, await this.deviceKeys(), request) : null;
  }

  /** Joined device: the check number once the new device revealed its nonce, else null. */
  async approverCheckNumber(cloud: Cloud, pairing: ApproverPairing): Promise<string | null> {
    return approverCheckNumber(cloud, await this.deviceKeys(), pairing);
  }

  /** Joined device, after the user confirmed the same number on both screens. */
  async approveDevice(cloud: Cloud, pairing: ApproverPairing): Promise<void> {
    const session = await this.store.getJournal();
    if (!session) throw new SyncError('notApproved');
    await approvePairing(cloud, session, await this.deviceKeys(), pairing);
  }

  /** Either side: the user said no or gave up; removes the pairing messages. */
  async cancelPairing(cloud: Cloud, requestId: string): Promise<void> {
    await rejectPairing(cloud, requestId);
  }

  /** Turns sync off on this device: forgets journal key and sync state; all entries stay. */
  async leaveSync(): Promise<void> {
    if (this.syncTimer) clearTimeout(this.syncTimer);
    this.syncTimer = null;
    await this.store.forgetJournal();
    await this.store.deleteMeta(LAST_SYNC);
    this.syncJoined = false;
    this.lastSyncAt = null;
    this.syncProblem = null;
  }

  /** Starts a cloud sign-in: returns the provider's URL to open (the page then leaves the app). */
  async beginCloudSignIn(config: OAuthConfig): Promise<string> {
    this.signInError = null;
    return beginSignIn(config, this.store.pendingSignIn);
  }

  /**
   * At app start: when `url` is the provider's redirect, finishes the sign-in and stores the
   * tokens. Returns false when `url` is no redirect. Failures end up in `signInError`, never thrown.
   * The caller removes the answer from the address bar first (it holds the one-time code or token).
   * `configs`: the providers this build offers; the pending sign-in says which one was used.
   */
  async completeCloudSignIn(
    configs: OAuthConfig | OAuthConfig[],
    url: URL,
    fetchImpl?: typeof fetch,
  ): Promise<boolean> {
    if (!isSignInRedirect(url)) return false;
    const db = this.store;
    try {
      const started = await db.pendingSignIn.get();
      const config = configFor([configs].flat(), started?.provider ?? 'onedrive');
      if (!config) {
        await db.pendingSignIn.clear();
        throw new OAuthError('no_pending');
      }
      const tokens = await completeSignIn(config, url, db.pendingSignIn, fetchImpl);
      await db.setCloudTokens(tokens);
      this.cloudSignedIn = true;
      this.cloudProvider = config.provider;
      this.signInError = null;
    } catch (error) {
      this.signInError = error instanceof OAuthError ? error.code : 'unexpected';
    }
    return true;
  }

  /** Access tokens for the cloud adapter, or null when not signed in. Refreshed tokens are saved. */
  async cloudTokens(
    configs: OAuthConfig | OAuthConfig[],
    fetchImpl?: typeof fetch,
  ): Promise<TokenSource | null> {
    const db = this.store;
    const tokens = await db.getCloudTokens();
    const config = configFor([configs].flat(), tokens?.provider ?? 'onedrive');
    if (!tokens || !config) return null;
    return new TokenSource(config, tokens, (fresh) => db.setCloudTokens(fresh), fetchImpl);
  }

  /** Signs out of the cloud provider on this device; journal and diary data stay. */
  async signOutCloud(): Promise<void> {
    await this.store.forgetCloudSignIn();
    this.cloudSignedIn = false;
    this.cloudProvider = null;
  }

  private get store(): Database {
    if (!this.db) throw new Error('Storage is not available');
    return this.db;
  }

  entry(id: string): JournalEntry | undefined {
    return this.entries.find((e) => e.id === id);
  }

  async saveEntry(entry: JournalEntry): Promise<void> {
    const saved: JournalEntry = { ...entry, answers: entry.answers.map((a) => ({ ...a })), updatedAt: nowISO() };
    await this.store.putEntry(saved);
    this.entries = [...this.entries.filter((e) => e.id !== saved.id), saved];
    this.requestSync();
    // The first saved entry is a good moment to ask again for persistent storage.
    if (!this.persistent) this.persistent = await requestPersistentStorage();
  }

  async deleteEntry(id: string): Promise<void> {
    await this.store.deleteEntry(id);
    this.entries = this.entries.filter((e) => e.id !== id);
    await this.refreshAttachmentMarks();
    this.requestSync();
  }

  // MARK: Attachments

  attachmentsOf(entryId: string): Promise<Attachment[]> {
    return this.store.attachmentsOf(entryId);
  }

  /** Stores new attachments and deletes removed ones (with tombstones). */
  async changeAttachments(added: Attachment[], removedIds: string[]): Promise<void> {
    for (const a of added) await this.store.putAttachment(a);
    for (const id of removedIds) await this.store.deleteAttachment(id);
    await this.refreshAttachmentMarks();
  }

  private async refreshAttachmentMarks(): Promise<void> {
    this.withAttachments = await this.store.entryIdsWithAttachments();
  }

  attachmentUsage(): Promise<{ count: number; bytes: number }> {
    return this.store.attachmentUsage();
  }

  sessionCount(exerciseId: string): number {
    return this.sessions.filter((s) => s.exerciseId === exerciseId).length;
  }

  async completeExercise(trainingId: string, exerciseId: string): Promise<void> {
    const session: TrainingSession = { id: newId(), trainingId, exerciseId, completedAt: nowISO(), note: '' };
    await this.store.putSession(session);
    this.sessions = [...this.sessions, session];
    this.requestSync();
  }

  /** A training note: a journal entry of kind "training" with the exercise as title. */
  newTrainingEntry(title: string): JournalEntry {
    return createEntry({ kind: 'training', title });
  }

  /** Encrypted backup (format version 2) with entries, training sessions and attachments. */
  async createBackup(passphrase: string): Promise<Blob> {
    return createBackupBlob(
      { entries: this.entries, trainingSessions: this.sessions },
      await this.store.attachmentIds(),
      (id) => this.store.getAttachment(id),
      passphrase,
    );
  }

  async markBackedUp(): Promise<void> {
    const now = nowISO();
    await this.store.setMeta(LAST_BACKUP, now);
    this.lastBackupAt = now;
  }

  /** Merges a backup file (format version 2): entries first, then its attachments one at a time. */
  async restoreBackup(file: Blob, passphrase: string): Promise<MergeResult> {
    const backup = await openBackup(file, passphrase);
    const result = mergeBackup({ entries: this.entries, trainingSessions: this.sessions }, backup.content);
    await this.store.putMany(result.entriesToWrite, result.sessionsToWrite);
    const written = new Map(result.entriesToWrite.map((e) => [e.id, e]));
    this.entries = [...this.entries.filter((e) => !written.has(e.id)), ...result.entriesToWrite];
    this.sessions = [...this.sessions, ...result.sessionsToWrite];
    this.requestSync();
    result.attachmentsAdded = 0;
    if (backup.attachmentCount > 0) {
      const existing = new Set(await this.store.attachmentIds());
      const entryIds = new Set(this.entries.map((e) => e.id));
      for await (const attachment of backup.attachments()) {
        if (!shouldRestoreAttachment(attachment, existing, entryIds)) continue;
        await this.store.putAttachment(attachment);
        existing.add(attachment.id);
        result.attachmentsAdded++;
      }
      await this.refreshAttachmentMarks();
    }
    return result;
  }

  /** All attachments, one at a time (for the export). */
  async *allAttachments(): AsyncGenerator<Attachment> {
    for (const id of await this.store.attachmentIds()) {
      const attachment = await this.store.getAttachment(id);
      if (attachment) yield attachment;
    }
  }

  /** Whole days since the last backup, or null if there never was one. */
  daysSinceBackup(now = new Date()): number | null {
    if (!this.lastBackupAt) return null;
    const last = new Date(this.lastBackupAt);
    const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((startOf(now) - startOf(last)) / 86_400_000);
  }
}

const configFor = (configs: OAuthConfig[], provider: ProviderId) => configs.find((c) => c.provider === provider);

function syncProblemOf(error: unknown): SyncProblem {
  if (error instanceof CloudError && error.status === 0) return 'offline';
  if (error instanceof OAuthError && error.code === 'network') return 'offline';
  if (error instanceof CloudError && error.status === 401) return 'signIn';
  if (error instanceof OAuthError && error.signInRequired) return 'signIn';
  return 'failed';
}

export const app = new AppState();
