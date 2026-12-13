// IndexedDB storage. Everything lives on this device, in the browser storage of the app's address
// (origin). Schema changes get a new DB_VERSION and an upgrade step – never a reset.

import type { JournalEntry, TrainingSession } from './model';

export const DB_NAME = 'samino';
export const DB_VERSION = 1;

const ENTRIES = 'entries';
const SESSIONS = 'trainingSessions';
const META = 'meta';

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

  async putEntry(entry: JournalEntry): Promise<void> {
    const tx = this.db.transaction(ENTRIES, 'readwrite');
    tx.objectStore(ENTRIES).put(entry);
    await done(tx);
  }

  async deleteEntry(id: string): Promise<void> {
    const tx = this.db.transaction(ENTRIES, 'readwrite');
    tx.objectStore(ENTRIES).delete(id);
    await done(tx);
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
}
