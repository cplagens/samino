import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { Database } from '../src/lib/db';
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
});
