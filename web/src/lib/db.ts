// IndexedDB storage. Everything lives on this device, in the browser storage of the app's address
// (origin). Schema changes get a new DB_VERSION and an upgrade step – never a reset.

import type { Attachment } from './attachments';
import { nowISO, type JournalEntry, type TrainingSession } from './model';
import type { AttachmentStore, JournalSession, LocalStore, SyncState } from './sync/engine';
import type { DeviceKeys } from './sync/keys';
import { replaces, type SyncItem } from './sync/merge';
import type { PendingSignIn, PendingStore, Tokens } from './sync/oauth';

export const DB_NAME = 'samino';
export const DB_VERSION = 3;

const ENTRIES = 'entries';
const SESSIONS = 'trainingSessions';
const TOMBSTONES = 'tombstones';
const META = 'meta';
const ATTACHMENTS = 'attachments';
const ATTACHMENT_TOMBSTONES = 'attachmentTombstones';

/** A deleted entry, kept so that sync can pass the delete on to the other devices. */
export interface Tombstone {
  id: string;
  deletedAt: string;
}

// Meta keys of the sync set-up (no diary content; the keys are CryptoKeys, stored as such).
const DEVICE_KEYS = 'syncDeviceKeys';
const JOURNAL = 'syncJournal';
const SYNC_STATE = 'syncState';
// Cloud sign-in (OAuth): the pending PKCE sign-in until the redirect returns, then the tokens.
const OAUTH_PENDING = 'syncOAuthPending';
const CLOUD_TOKENS = 'syncCloudTokens';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
  });
}

/** Deletes all attachments of an entry inside `tx`, leaving a tombstone for each. */
function deleteAttachmentsOf(tx: IDBTransaction, entryId: string, deletedAt: string): void {
  const attachments = tx.objectStore(ATTACHMENTS);
  const keys = attachments.index('entryId').getAllKeys(entryId);
  keys.onsuccess = () => {
    for (const key of keys.result) {
      attachments.delete(key);
      tx.objectStore(ATTACHMENT_TOMBSTONES).put({ id: String(key), deletedAt } satisfies Tombstone);
    }
  };
}

export class Database {
  private constructor(private readonly db: IDBDatabase) {}

  static open(name = DB_NAME, factory: IDBFactory = indexedDB): Promise<Database> {
    return new Promise((resolve, reject) => {
      const req = factory.open(name, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = req.result;
        // Version 1: initial schema. Future versions add steps below, keyed on event.oldVersion.
        if (event.oldVersion < 1) {
          const entries = db.createObjectStore(ENTRIES, { keyPath: 'id' });
          entries.createIndex('createdAt', 'createdAt');
          const sessions = db.createObjectStore(SESSIONS, { keyPath: 'id' });
          sessions.createIndex('trainingId', 'trainingId');
          db.createObjectStore(META, { keyPath: 'key' });
        }
        // Version 2: tombstones of deleted entries (sync). Existing data is untouched.
        if (event.oldVersion < 2) {
          db.createObjectStore(TOMBSTONES, { keyPath: 'id' });
        }
        // Version 3: attachments (by entry) and their tombstones. Existing data is untouched.
        if (event.oldVersion < 3) {
          db.createObjectStore(ATTACHMENTS, { keyPath: 'id' }).createIndex('entryId', 'entryId');
          db.createObjectStore(ATTACHMENT_TOMBSTONES, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(new Database(req.result));
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Database blocked by another open copy of the app'));
    });
  }

  close(): void {
    this.db.close();
  }

  allEntries(): Promise<JournalEntry[]> {
    return request(this.db.transaction(ENTRIES).objectStore(ENTRIES).getAll());
  }

  /** Saves an entry; an entry that exists again is no longer deleted (its tombstone goes). */
  async putEntry(entry: JournalEntry): Promise<void> {
    const tx = this.db.transaction([ENTRIES, TOMBSTONES], 'readwrite');
    tx.objectStore(ENTRIES).put(entry);
    tx.objectStore(TOMBSTONES).delete(entry.id);
    await done(tx);
  }

  /** Deletes an entry and its attachments, leaving tombstones, in one transaction. */
  async deleteEntry(id: string, deletedAt: string = nowISO()): Promise<void> {
    const tx = this.db.transaction([ENTRIES, TOMBSTONES, ATTACHMENTS, ATTACHMENT_TOMBSTONES], 'readwrite');
    tx.objectStore(ENTRIES).delete(id);
    tx.objectStore(TOMBSTONES).put({ id, deletedAt } satisfies Tombstone);
    deleteAttachmentsOf(tx, id, deletedAt);
    await done(tx);
  }

  allTombstones(): Promise<Tombstone[]> {
    return request(this.db.transaction(TOMBSTONES).objectStore(TOMBSTONES).getAll());
  }

  // MARK: Attachments

  /** Saves an attachment (attachments are not edited; a new file gets a new id). */
  async putAttachment(attachment: Attachment): Promise<void> {
    const tx = this.db.transaction(ATTACHMENTS, 'readwrite');
    tx.objectStore(ATTACHMENTS).put(attachment);
    await done(tx);
  }

  /** Ids of all attachments (keys only, the files stay on disk). */
  async attachmentIds(): Promise<string[]> {
    const keys = await request(this.db.transaction(ATTACHMENTS).objectStore(ATTACHMENTS).getAllKeys());
    return keys.map(String);
  }

  /** Ids of the entries that have attachments (index keys only, no file is read). */
  entryIdsWithAttachments(): Promise<Set<string>> {
    return new Promise((resolve, reject) => {
      const ids = new Set<string>();
      const index = this.db.transaction(ATTACHMENTS).objectStore(ATTACHMENTS).index('entryId');
      const cursor = index.openKeyCursor(null, 'nextunique');
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) return resolve(ids);
        ids.add(String(current.key));
        current.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    });
  }

  getAttachment(id: string): Promise<Attachment | undefined> {
    return request(this.db.transaction(ATTACHMENTS).objectStore(ATTACHMENTS).get(id));
  }

  /** The attachments of one entry, oldest first. */
  async attachmentsOf(entryId: string): Promise<Attachment[]> {
    const index = this.db.transaction(ATTACHMENTS).objectStore(ATTACHMENTS).index('entryId');
    const list = await request<Attachment[]>(index.getAll(entryId));
    return list.sort((a, b) => a.created.localeCompare(b.created));
  }

  /** Deletes one attachment and leaves a tombstone in the same transaction. */
  async deleteAttachment(id: string, deletedAt: string = nowISO()): Promise<void> {
    const tx = this.db.transaction([ATTACHMENTS, ATTACHMENT_TOMBSTONES], 'readwrite');
    tx.objectStore(ATTACHMENTS).delete(id);
    tx.objectStore(ATTACHMENT_TOMBSTONES).put({ id, deletedAt } satisfies Tombstone);
    await done(tx);
  }

  /** Number and total size of all attachments (walks the store one record at a time). */
  attachmentUsage(): Promise<{ count: number; bytes: number }> {
    return new Promise((resolve, reject) => {
      const usage = { count: 0, bytes: 0 };
      const cursor = this.db.transaction(ATTACHMENTS).objectStore(ATTACHMENTS).openCursor();
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) return resolve(usage);
        const a = current.value as Attachment;
        usage.count += 1;
        usage.bytes += a.size + (a.thumbnail?.byteLength ?? 0);
        current.continue();
      };
      cursor.onerror = () => reject(cursor.error);
    });
  }

  allAttachmentTombstones(): Promise<Tombstone[]> {
    return request(this.db.transaction(ATTACHMENT_TOMBSTONES).objectStore(ATTACHMENT_TOMBSTONES).getAll());
  }

  allSessions(): Promise<TrainingSession[]> {
    return request(this.db.transaction(SESSIONS).objectStore(SESSIONS).getAll());
  }

  async putSession(session: TrainingSession): Promise<void> {
    const tx = this.db.transaction(SESSIONS, 'readwrite');
    tx.objectStore(SESSIONS).put(session);
    await done(tx);
  }

  /** Writes many records in one transaction (all or nothing) – used by the backup restore. */
  async putMany(entries: JournalEntry[], sessions: TrainingSession[]): Promise<void> {
    const tx = this.db.transaction([ENTRIES, SESSIONS], 'readwrite');
    const entryStore = tx.objectStore(ENTRIES);
    const sessionStore = tx.objectStore(SESSIONS);
    for (const entry of entries) entryStore.put(entry);
    for (const session of sessions) sessionStore.put(session);
    await done(tx);
  }

  // MARK: Sync

  /** This device's data as sync items: entries, training sessions and tombstones. */
  async syncItems(): Promise<SyncItem[]> {
    const tx = this.db.transaction([ENTRIES, SESSIONS, TOMBSTONES]);
    const [entries, sessions, tombstones] = await Promise.all([
      request<JournalEntry[]>(tx.objectStore(ENTRIES).getAll()),
      request<TrainingSession[]>(tx.objectStore(SESSIONS).getAll()),
      request<Tombstone[]>(tx.objectStore(TOMBSTONES).getAll()),
    ]);
    const entryIds = new Set(entries.map((e) => e.id));
    return [
      ...entries.map((entry): SyncItem => ({ kind: 'entry', entry })),
      ...sessions.map((session): SyncItem => ({ kind: 'session', session })),
      // putEntry removes the tombstone, so both exist only if older data was written around it.
      ...tombstones.filter((t) => !entryIds.has(t.id)).map((t): SyncItem => ({ kind: 'tombstone', ...t })),
    ];
  }

  /**
   * Writes items the sync decided are newer, in one transaction (all or nothing). Each item is
   * compared again with what is stored now: an edit made on this device while the round was
   * running must not be overwritten by the older cloud version.
   */
  async applySyncItems(items: SyncItem[]): Promise<void> {
    const tx = this.db.transaction(
      [ENTRIES, SESSIONS, TOMBSTONES, ATTACHMENTS, ATTACHMENT_TOMBSTONES],
      'readwrite',
    );
    const entries = tx.objectStore(ENTRIES);
    const sessions = tx.objectStore(SESSIONS);
    const tombstones = tx.objectStore(TOMBSTONES);
    for (const item of items) {
      if (item.kind === 'session') {
        const get = sessions.get(item.session.id);
        get.onsuccess = () => {
          const current = get.result as TrainingSession | undefined;
          if (!current || replaces(item, { kind: 'session', session: current })) sessions.put(item.session);
        };
        continue;
      }
      const id = item.kind === 'entry' ? item.entry.id : item.id;
      const getEntry = entries.get(id);
      const getTombstone = tombstones.get(id);
      getTombstone.onsuccess = () => {
        const entry = getEntry.result as JournalEntry | undefined;
        const tombstone = getTombstone.result as Tombstone | undefined;
        const current: SyncItem | undefined = entry
          ? { kind: 'entry', entry }
          : tombstone && { kind: 'tombstone', ...tombstone };
        if (current && !replaces(item, current)) return;
        if (item.kind === 'entry') {
          entries.put(item.entry);
          tombstones.delete(id);
        } else {
          entries.delete(id);
          tombstones.put({ id, deletedAt: item.deletedAt } satisfies Tombstone);
          deleteAttachmentsOf(tx, id, item.deletedAt);
        }
      };
    }
    await done(tx);
  }

  /**
   * Stores an attachment that came from another device – unless it was deleted here, or its entry
   * was (then a tombstone is kept instead, which sync passes on).
   */
  async addSyncedAttachment(attachment: Attachment): Promise<void> {
    const tx = this.db.transaction([ENTRIES, TOMBSTONES, ATTACHMENTS, ATTACHMENT_TOMBSTONES], 'readwrite');
    const getOwn = tx.objectStore(ATTACHMENT_TOMBSTONES).get(attachment.id);
    const getEntry = tx.objectStore(ENTRIES).get(attachment.entryId);
    const getEntryTombstone = tx.objectStore(TOMBSTONES).get(attachment.entryId);
    getEntryTombstone.onsuccess = () => {
      if (getOwn.result) return;
      const entryTombstone = getEntryTombstone.result as Tombstone | undefined;
      if (!getEntry.result && entryTombstone) {
        tx.objectStore(ATTACHMENT_TOMBSTONES).put({ id: attachment.id, deletedAt: entryTombstone.deletedAt } satisfies Tombstone);
      } else {
        tx.objectStore(ATTACHMENTS).put(attachment);
      }
    };
    await done(tx);
  }

  /** Deletes attachments that were deleted on another device, keeping their tombstones. */
  async removeSyncedAttachments(tombstones: Tombstone[]): Promise<void> {
    const tx = this.db.transaction([ATTACHMENTS, ATTACHMENT_TOMBSTONES], 'readwrite');
    for (const { id, deletedAt } of tombstones) {
      tx.objectStore(ATTACHMENTS).delete(id);
      tx.objectStore(ATTACHMENT_TOMBSTONES).put({ id, deletedAt } satisfies Tombstone);
    }
    await done(tx);
  }

  /** The `AttachmentStore` the sync engine works on. */
  get attachmentStore(): AttachmentStore {
    return {
      ids: () => this.attachmentIds(),
      tombstones: () => this.allAttachmentTombstones(),
      get: (id) => this.getAttachment(id),
      add: (attachment) => this.addSyncedAttachment(attachment),
      remove: (tombstones) => this.removeSyncedAttachments(tombstones),
    };
  }

  /** The `LocalStore` the sync engine works on. */
  get localStore(): LocalStore {
    return { items: () => this.syncItems(), apply: (items) => this.applySyncItems(items) };
  }

  getDeviceKeys(): Promise<DeviceKeys | undefined> {
    return this.getMeta<DeviceKeys>(DEVICE_KEYS);
  }

  setDeviceKeys(keys: DeviceKeys): Promise<void> {
    return this.setMeta(DEVICE_KEYS, keys);
  }

  getJournal(): Promise<JournalSession | undefined> {
    return this.getMeta<JournalSession>(JOURNAL);
  }

  setJournal(journal: JournalSession): Promise<void> {
    return this.setMeta(JOURNAL, journal);
  }

  getSyncState(): Promise<SyncState | undefined> {
    return this.getMeta<SyncState>(SYNC_STATE);
  }

  setSyncState(state: SyncState): Promise<void> {
    return this.setMeta(SYNC_STATE, state);
  }

  /** Where `beginSignIn` keeps verifier + state across the redirect (a page reload). */
  get pendingSignIn(): PendingStore {
    return {
      get: () => this.getMeta<PendingSignIn>(OAUTH_PENDING),
      set: (pending) => this.setMeta(OAUTH_PENDING, pending),
      clear: () => this.deleteMeta(OAUTH_PENDING),
    };
  }

  getCloudTokens(): Promise<Tokens | undefined> {
    return this.getMeta<Tokens>(CLOUD_TOKENS);
  }

  setCloudTokens(tokens: Tokens): Promise<void> {
    return this.setMeta(CLOUD_TOKENS, tokens);
  }

  /** Signs out of the cloud provider on this device: forgets tokens and a pending sign-in. */
  async forgetCloudSignIn(): Promise<void> {
    const tx = this.db.transaction(META, 'readwrite');
    tx.objectStore(META).delete(CLOUD_TOKENS);
    tx.objectStore(META).delete(OAUTH_PENDING);
    await done(tx);
  }

  /** Leaves sync on this device: forgets journal key and sync state, keeps all diary data. */
  async forgetJournal(): Promise<void> {
    const tx = this.db.transaction(META, 'readwrite');
    tx.objectStore(META).delete(JOURNAL);
    tx.objectStore(META).delete(SYNC_STATE);
    await done(tx);
  }

  async getMeta<T>(key: string): Promise<T | undefined> {
    const row = await request<{ key: string; value: T } | undefined>(
      this.db.transaction(META).objectStore(META).get(key),
    );
    return row?.value;
  }

  async setMeta<T>(key: string, value: T): Promise<void> {
    const tx = this.db.transaction(META, 'readwrite');
    tx.objectStore(META).put({ key, value });
    await done(tx);
  }

  async deleteMeta(key: string): Promise<void> {
    const tx = this.db.transaction(META, 'readwrite');
    tx.objectStore(META).delete(key);
    await done(tx);
  }
}
