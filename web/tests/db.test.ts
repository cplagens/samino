import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { Database } from '../src/lib/db';
import { createDeviceKeys, createJournalKey } from '../src/lib/sync/keys';
import { createEntry } from '../src/lib/model';
import type { Attachment } from '../src/lib/attachments';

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

  it('upgrades a version 2 database to attachments without touching its data', async () => {
    const factory = new IDBFactory();
    const entry = createEntry({ body: 'aus Version 2' });
    await new Promise<void>((resolve, reject) => {
      const req = factory.open('upgrade2', 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore('entries', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
        db.createObjectStore('trainingSessions', { keyPath: 'id' }).createIndex('trainingId', 'trainingId');
        db.createObjectStore('meta', { keyPath: 'key' });
        db.createObjectStore('tombstones', { keyPath: 'id' });
        req.transaction!.objectStore('entries').put(entry);
        req.transaction!.objectStore('tombstones').put({ id: 'old', deletedAt: '2026-12-01T10:00:00.000Z' });
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });

    const db = await Database.open('upgrade2', factory);
    expect(await db.allEntries()).toEqual([entry]);
    expect(await db.allTombstones()).toEqual([{ id: 'old', deletedAt: '2026-12-01T10:00:00.000Z' }]);
    expect(await db.attachmentsOf(entry.id)).toEqual([]);
    expect(await db.allAttachmentTombstones()).toEqual([]);
    db.close();
  });

  it('stores attachments by entry; deletes leave tombstones', async () => {
    const db = await Database.open('attach', new IDBFactory());
    const entry = createEntry({ body: 'mit Foto' });
    const other = createEntry({ body: 'ohne' });
    await db.putEntry(entry);
    await db.putEntry(other);
    const a = attachment('a', entry.id, '2026-12-13T10:00:00.000Z');
    const b = attachment('b', entry.id, '2026-12-13T09:00:00.000Z');
    const c = attachment('c', other.id, '2026-12-13T09:00:00.000Z');
    for (const x of [a, b, c]) await db.putAttachment(x);

    expect((await db.attachmentsOf(entry.id)).map((x) => x.id)).toEqual(['b', 'a']);
    expect(new Uint8Array((await db.getAttachment('a'))!.data)).toEqual(new Uint8Array([1, 2, 3]));

    await db.deleteAttachment('b', '2026-12-13T11:00:00.000Z');
    expect((await db.attachmentsOf(entry.id)).map((x) => x.id)).toEqual(['a']);
    expect(await db.allAttachmentTombstones()).toEqual([{ id: 'b', deletedAt: '2026-12-13T11:00:00.000Z' }]);

    await db.deleteEntry(entry.id, '2026-12-13T12:00:00.000Z');
    expect(await db.attachmentsOf(entry.id)).toEqual([]);
    expect(await db.getAttachment('a')).toBeUndefined();
    expect((await db.allAttachmentTombstones()).map((t) => t.id).sort()).toEqual(['a', 'b']);
    expect((await db.attachmentsOf(other.id)).map((x) => x.id)).toEqual(['c']);
    db.close();
  });

  it('sums attachment usage', async () => {
    const db = await Database.open('attach-usage', new IDBFactory());
    expect(await db.attachmentUsage()).toEqual({ count: 0, bytes: 0 });
    await db.putAttachment(attachment('a', 'e1', '2026-12-13T10:00:00.000Z'));
    await db.putAttachment({ ...attachment('b', 'e2', '2026-12-13T10:00:00.000Z'), thumbnail: new ArrayBuffer(4) });
    expect(await db.attachmentUsage()).toEqual({ count: 2, bytes: 10 });
    db.close();
  });

  it('lists the entries that have attachments, each once', async () => {
    const db = await Database.open('attach-marks', new IDBFactory());
    expect(await db.entryIdsWithAttachments()).toEqual(new Set());
    await db.putAttachment(attachment('a', 'e1', '2026-12-13T10:00:00.000Z'));
    await db.putAttachment(attachment('b', 'e1', '2026-12-13T11:00:00.000Z'));
    await db.putAttachment(attachment('c', 'e2', '2026-12-13T10:00:00.000Z'));
    expect(await db.entryIdsWithAttachments()).toEqual(new Set(['e1', 'e2']));
    await db.deleteAttachment('c');
    expect(await db.entryIdsWithAttachments()).toEqual(new Set(['e1']));
    db.close();
  });

  it('a synced entry delete also deletes its attachments', async () => {
    const db = await Database.open('attach-sync', new IDBFactory());
    const entry = createEntry({ body: 'weg mit Foto' });
    await db.putEntry(entry);
    await db.putAttachment(attachment('a', entry.id, '2026-12-13T10:00:00.000Z'));
    await db.applySyncItems([{ kind: 'tombstone', id: entry.id, deletedAt: '2099-12-13T10:00:00.000Z' }]);
    expect(await db.allEntries()).toEqual([]);
    expect(await db.attachmentsOf(entry.id)).toEqual([]);
    expect(await db.allAttachmentTombstones()).toEqual([{ id: 'a', deletedAt: '2099-12-13T10:00:00.000Z' }]);
    db.close();
  });

  it('stores synced attachments unless they or their entry were deleted here', async () => {
    const db = await Database.open('attach-synced', new IDBFactory());
    const kept = createEntry({ body: 'mit Foto' });
    const gone = createEntry({ body: 'gelöscht' });
    await db.putEntry(kept);
    await db.putEntry(gone);
    await db.deleteEntry(gone.id, '2026-12-13T12:00:00.000Z');
    await db.deleteAttachment('x', '2026-12-13T12:30:00.000Z');

    await db.attachmentStore.add(attachment('a', kept.id, '2026-12-13T10:00:00.000Z'));
    await db.attachmentStore.add(attachment('b', gone.id, '2026-12-13T10:00:00.000Z'));
    await db.attachmentStore.add(attachment('x', kept.id, '2026-12-13T10:00:00.000Z'));
    // An entry that has not arrived yet (no tombstone either) still gets its attachment.
    await db.attachmentStore.add(attachment('c', 'later', '2026-12-13T10:00:00.000Z'));
    expect((await db.attachmentIds()).sort()).toEqual(['a', 'c']);
    expect((await db.allAttachmentTombstones()).sort((p, q) => p.id.localeCompare(q.id))).toEqual([
      { id: 'b', deletedAt: '2026-12-13T12:00:00.000Z' },
      { id: 'x', deletedAt: '2026-12-13T12:30:00.000Z' },
    ]);

    await db.attachmentStore.remove([{ id: 'a', deletedAt: '2026-12-13T13:00:00.000Z' }]);
    expect(await db.attachmentIds()).toEqual(['c']);
    expect((await db.allAttachmentTombstones()).map((t) => t.id).sort()).toEqual(['a', 'b', 'x']);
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

function attachment(id: string, entryId: string, created: string): Attachment {
  return { id, entryId, name: `${id}.txt`, type: 'text/plain', size: 3, created, data: new Uint8Array([1, 2, 3]).buffer };
}
