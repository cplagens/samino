import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { AppState } from '../src/lib/app.svelte';
import { Database } from '../src/lib/db';
import { createEntry } from '../src/lib/model';
import { createJournal } from '../src/lib/sync/engine';
import { createDeviceKeys } from '../src/lib/sync/keys';
import { MemoryCloud } from './memory-cloud';

async function device(name: string) {
  const db = await Database.open(name, new IDBFactory());
  const app = new AppState();
  await app.init(db);
  return { app, db };
}

describe('AppState sync', () => {
  it('does nothing before the device has joined a journal', async () => {
    const { app } = await device('a');
    expect(await app.syncNow(new MemoryCloud())).toBeNull();
    expect(app.syncing).toBe(false);
  });

  it('brings entries and deletes to the other device and reloads its state', async () => {
    const cloud = new MemoryCloud();
    const { session } = await createJournal(cloud, await createDeviceKeys(), 'A');
    const a = await device('a');
    const b = await device('b');
    await a.db.setJournal(session);
    await b.db.setJournal(session);

    const entry = createEntry({ body: 'Heute war ein guter Tag.' });
    await a.app.saveEntry(entry);
    await a.app.completeExercise('t', 'e');
    expect((await a.app.syncNow(cloud))?.uploaded).toBe(2);

    const result = await b.app.syncNow(cloud);
    expect(result?.applied).toBe(2);
    expect(b.app.entries.map((e) => e.body)).toEqual(['Heute war ein guter Tag.']);
    expect(b.app.sessions).toHaveLength(1);
    expect(await b.db.getSyncState()).toEqual(result?.state);

    await b.app.deleteEntry(entry.id);
    await b.app.syncNow(cloud);
    await a.app.syncNow(cloud);
    expect(a.app.entries).toEqual([]);
  });

  it('runs one round at a time', async () => {
    const cloud = new MemoryCloud();
    const { session } = await createJournal(cloud, await createDeviceKeys(), 'A');
    const { app, db } = await device('a');
    await db.setJournal(session);
    const first = app.syncNow(cloud);
    expect(await app.syncNow(cloud)).toBeNull();
    expect(await first).not.toBeNull();
  });
});
