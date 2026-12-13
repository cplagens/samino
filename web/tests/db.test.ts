import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { Database } from '../src/lib/db';
import { createDeviceKeys, createJournalKey } from '../src/lib/sync/keys';
import { createEntry } from '../src/lib/model';

describe('Database', () => {
  it('stores, lists, updates and deletes entries', async () => {
    const factory = new IDBFactory();
    const db = await Database.open('test', factory);
    const a = createEntry({ body: 'A' });
    const b = createEntry({ body: 'B', mood: 3 });
    await db.putEntry(a);
    await db.putEntry(b);
    expect((await db.allEntries()).map((e) => e.body).sort()).toEqual(['A', 'B']);

    await db.putEntry({ ...a, body: 'A2' });
    expect((await db.allEntries()).find((e) => e.id === a.id)?.body).toBe('A2');

    await db.deleteEntry(b.id);
    expect((await db.allEntries()).map((e) => e.id)).toEqual([a.id]);
    db.close();
  });

  it('keeps data across reopening', async () => {
    const factory = new IDBFactory();
    const first = await Database.open('persist', factory);
    const entry = createEntry({ body: 'bleibt' });
    await first.putEntry(entry);
    await first.setMeta('lastBackupAt', '2026-12-11T10:00:00.000Z');
    first.close();

    const second = await Database.open('persist', factory);
    expect(await second.allEntries()).toEqual([entry]);
    expect(await second.getMeta('lastBackupAt')).toBe('2026-12-11T10:00:00.000Z');
    expect(await second.getMeta('unknown')).toBeUndefined();
    second.close();
  });

  it('writes a restore in one transaction', async () => {
    const db = await Database.open('many', new IDBFactory());
    const entries = Array.from({ length: 50 }, (_, i) => createEntry({ body: `Eintrag ${i}` }));
    const sessions = [{ id: 's', trainingId: 't', exerciseId: 'e', completedAt: '2026-12-11T10:00:00.000Z', note: '' }];
    await db.putMany(entries, sessions);
    expect(await db.allEntries()).toHaveLength(50);
    expect(await db.allSessions()).toEqual(sessions);
    db.close();
  });

  it('upgrades a version 1 database without touching its data', async () => {
    const factory = new IDBFactory();
    const entry = createEntry({ body: 'aus Version 1' });
    await new Promise<void>((resolve, reject) => {
      const req = factory.open('upgrade', 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        db.createObjectStore('trainingSessions', { keyPath: 'id' }).createIndex('trainingId', 'trainingId');
        db.createObjectStore('meta', { keyPath: 'key' });
        req.transaction!.objectStore('entries').put(entry);
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });

    const db = await Database.open('upgrade', factory);
    expect(await db.allEntries()).toEqual([entry]);
    expect(await db.allTombstones()).toEqual([]);
    await db.deleteEntry(entry.id, '2026-12-13T10:00:00.000Z');
    expect(await db.allTombstones()).toEqual([{ id: entry.id, deletedAt: '2026-12-13T10:00:00.000Z' }]);
    db.close();
  });

  it('deletes write a tombstone; saving the entry again removes it', async () => {
    const db = await Database.open('tomb', new IDBFactory());
    const entry = createEntry({ body: 'weg' });
    await db.putEntry(entry);
    await db.deleteEntry(entry.id, '2026-12-13T10:00:00.000Z');
    expect(await db.allEntries()).toEqual([]);
    expect(await db.syncItems()).toEqual([{ kind: 'tombstone', id: entry.id, deletedAt: '2026-12-13T10:00:00.000Z' }]);

    await db.putEntry(entry);
    expect(await db.allTombstones()).toEqual([]);
    expect(await db.syncItems()).toEqual([{ kind: 'entry', entry }]);
    db.close();
  });

  it('applies sync items in one transaction', async () => {
    const db = await Database.open('apply', new IDBFactory());
    const kept = createEntry({ body: 'bleibt' });
    const gone = createEntry({ body: 'gelöscht auf dem anderen Gerät' });
    const session = { id: 's', trainingId: 't', exerciseId: 'e', completedAt: '2026-12-11T10:00:00.000Z', note: '' };
    await db.putEntry(gone);
    await db.deleteEntry(kept.id, '2026-12-01T10:00:00.000Z'); // older tombstone, then the entry comes back

    await db.localStore.apply([
      { kind: 'entry', entry: kept },
      { kind: 'session', session },
      { kind: 'tombstone', id: gone.id, deletedAt: '2099-12-13T10:00:00.000Z' },
    ]);
    expect(await db.allEntries()).toEqual([kept]);
    expect(await db.allSessions()).toEqual([session]);
    expect(await db.allTombstones()).toEqual([{ id: gone.id, deletedAt: '2099-12-13T10:00:00.000Z' }]);
    const kinds = (await db.localStore.items()).map((i) => i.kind).sort();
    expect(kinds).toEqual(['entry', 'session', 'tombstone']);
    db.close();
  });

  it('keeps device keys, journal key and sync state across reopening', async () => {
    const factory = new IDBFactory();
    const first = await Database.open('sync', factory);
    const device = await createDeviceKeys();
    const key = await createJournalKey();
    await first.setDeviceKeys(device);
    await first.setJournal({ journalId: 'j1', key });
    await first.setSyncState({ etags: { 'entries/a': 'e1' }, stamps: { 'entries/a': '2026-12-13T10:00:00.000Z' } });
    first.close();

    const second = await Database.open('sync', factory);
    const storedDevice = await second.getDeviceKeys();
    expect(storedDevice?.deviceId).toBe(device.deviceId);
    expect(storedDevice?.publicKey).toBe(device.publicKey);
    expect(storedDevice?.keyPair.privateKey.extractable).toBe(false);
    const journal = await second.getJournal();
    expect(journal?.journalId).toBe('j1');
    // The stored key still decrypts what the original encrypted.
    const iv = new Uint8Array(12);
    const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode('hallo'));
    const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, journal!.key, sealed);
    expect(new TextDecoder().decode(opened)).toBe('hallo');
    expect((await second.getSyncState())?.etags).toEqual({ 'entries/a': 'e1' });

    await second.forgetJournal();
    expect(await second.getJournal()).toBeUndefined();
    expect(await second.getSyncState()).toBeUndefined();
    expect(await second.getDeviceKeys()).toBeDefined();
    second.close();
  });
});

describe('applySyncItems', () => {
  it('does not overwrite a newer local version written during the round', async () => {
    const db = await Database.open('guard', new IDBFactory());
    const entry = createEntry({ body: 'neu hier' });
    entry.updatedAt = '2026-12-13T10:00:00.000Z';
    await db.putEntry(entry);
    const older = { ...entry, body: 'alt aus der Cloud', updatedAt: '2026-12-13T09:00:00.000Z' };
    await db.applySyncItems([
      { kind: 'entry', entry: older },
      { kind: 'tombstone', id: entry.id, deletedAt: '2026-12-13T09:30:00.000Z' },
    ]);
    expect(await db.allEntries()).toEqual([entry]);
    expect(await db.allTombstones()).toEqual([]);

    const session = { id: 's', trainingId: 't', exerciseId: 'e', completedAt: '2026-12-13T10:00:00.000Z', note: 'neu' };
    await db.putSession(session);
    await db.applySyncItems([{ kind: 'session', session: { ...session, completedAt: '2026-12-13T08:00:00.000Z' } }]);
    expect(await db.allSessions()).toEqual([session]);
    db.close();
  });
});
