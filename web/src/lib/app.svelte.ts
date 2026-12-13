// App state: all entries are loaded into memory (a journal stays small) and written through to
// IndexedDB. Arrays are replaced, never mutated, so Svelte sees every change ($state.raw).

import {
  decryptBackup,
  encryptBackup,
  mergeBackup,
  parseBackupFile,
  type BackupFile,
  type MergeResult,
} from './backup';
import { Database } from './db';
import { emptySyncState, syncOnce, type Cloud, type SyncResult } from './sync/engine';
import {
  beginSignIn,
  completeSignIn,
  isSignInRedirect,
  OAuthError,
  TokenSource,
  type OAuthConfig,
} from './sync/oauth';
import { createEntry, newId, nowISO, type JournalEntry, type TrainingSession } from './model';
import { requestPersistentStorage } from './platform';

const LAST_BACKUP = 'lastBackupAt';

export class AppState {
  entries = $state.raw<JournalEntry[]>([]);
  sessions = $state.raw<TrainingSession[]>([]);
  lastBackupAt = $state<string | null>(null);
  persistent = $state(false);
  status = $state<'loading' | 'ready' | 'unavailable'>('loading');
  syncing = $state(false);
  /** Signed in to the cloud provider on this device (tokens stored). */
  cloudSignedIn = $state(false);
  /** Error code of the last failed sign-in (`OAuthError.code`), until the next attempt. */
  signInError = $state<string | null>(null);

  private db: Database | null = null;

  /** `db` is for tests; the app opens its own. */
  async init(db?: Database): Promise<void> {
    try {
      this.db = db ?? (await Database.open());
      const [entries, sessions, lastBackupAt, tokens] = await Promise.all([
        this.db.allEntries(),
        this.db.allSessions(),
        this.db.getMeta<string>(LAST_BACKUP),
        this.db.getCloudTokens(),
      ]);
      this.entries = entries;
      this.sessions = sessions;
      this.lastBackupAt = lastBackupAt ?? null;
      this.cloudSignedIn = tokens !== undefined;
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
      return result;
    } finally {
      this.syncing = false;
    }
  }

  /** Starts a cloud sign-in: returns the provider's URL to open (the page then leaves the app). */
  async beginCloudSignIn(config: OAuthConfig): Promise<string> {
    this.signInError = null;
    return beginSignIn(config, this.store.pendingSignIn);
  }

  /**
   * At app start: when `url` is the provider's redirect, finishes the sign-in and stores the
   * tokens. Returns false when `url` is no redirect. Failures end up in `signInError`, never thrown.
   * The caller removes the query from the address bar first (it holds the one-time code).
   */
  async completeCloudSignIn(
    config: OAuthConfig,
    url: URL,
    fetchImpl?: typeof fetch,
  ): Promise<boolean> {
    if (!isSignInRedirect(url)) return false;
    const db = this.store;
    try {
      const tokens = await completeSignIn(config, url, db.pendingSignIn, fetchImpl);
      await db.setCloudTokens(tokens);
      this.cloudSignedIn = true;
      this.signInError = null;
    } catch (error) {
      this.signInError = error instanceof OAuthError ? error.code : 'unexpected';
    }
    return true;
  }

  /** Access tokens for the cloud adapter, or null when not signed in. Refreshed tokens are saved. */
  async cloudTokens(config: OAuthConfig, fetchImpl?: typeof fetch): Promise<TokenSource | null> {
    const db = this.store;
    const tokens = await db.getCloudTokens();
    if (!tokens) return null;
    return new TokenSource(config, tokens, (fresh) => db.setCloudTokens(fresh), fetchImpl);
  }

  /** Signs out of the cloud provider on this device; journal and diary data stay. */
  async signOutCloud(): Promise<void> {
    await this.store.forgetCloudSignIn();
    this.cloudSignedIn = false;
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
    // The first saved entry is a good moment to ask again for persistent storage.
    if (!this.persistent) this.persistent = await requestPersistentStorage();
  }

  async deleteEntry(id: string): Promise<void> {
    await this.store.deleteEntry(id);
    this.entries = this.entries.filter((e) => e.id !== id);
  }

  sessionCount(exerciseId: string): number {
    return this.sessions.filter((s) => s.exerciseId === exerciseId).length;
  }

  async completeExercise(trainingId: string, exerciseId: string): Promise<void> {
    const session: TrainingSession = { id: newId(), trainingId, exerciseId, completedAt: nowISO(), note: '' };
    await this.store.putSession(session);
    this.sessions = [...this.sessions, session];
  }

  /** A training note: a journal entry of kind "training" with the exercise as title. */
  newTrainingEntry(title: string): JournalEntry {
    return createEntry({ kind: 'training', title });
  }

  async createBackup(passphrase: string): Promise<BackupFile> {
    const file = await encryptBackup({ entries: this.entries, trainingSessions: this.sessions }, passphrase);
    return file;
  }

  async markBackedUp(): Promise<void> {
    const now = nowISO();
    await this.store.setMeta(LAST_BACKUP, now);
    this.lastBackupAt = now;
  }

  async restoreBackup(text: string, passphrase: string): Promise<MergeResult> {
    const file = parseBackupFile(text);
    const content = await decryptBackup(file, passphrase);
    const result = mergeBackup({ entries: this.entries, trainingSessions: this.sessions }, content);
    await this.store.putMany(result.entriesToWrite, result.sessionsToWrite);
    const written = new Map(result.entriesToWrite.map((e) => [e.id, e]));
    this.entries = [...this.entries.filter((e) => !written.has(e.id)), ...result.entriesToWrite];
    this.sessions = [...this.sessions, ...result.sessionsToWrite];
    return result;
  }

  /** Whole days since the last backup, or null if there never was one. */
  daysSinceBackup(now = new Date()): number | null {
    if (!this.lastBackupAt) return null;
    const last = new Date(this.lastBackupAt);
    const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((startOf(now) - startOf(last)) / 86_400_000);
  }
}

export const app = new AppState();
