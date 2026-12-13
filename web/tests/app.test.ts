import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { AppState } from '../src/lib/app.svelte';
import { Database } from '../src/lib/db';
import { createEntry } from '../src/lib/model';
import { createJournal } from '../src/lib/sync/engine';
import { createDeviceKeys } from '../src/lib/sync/keys';
import type { OAuthConfig } from '../src/lib/sync/oauth';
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

describe('AppState cloud sign-in', () => {
  const config: OAuthConfig = {
    clientId: 'client-1',
    endpoint: 'https://login.example/oauth2/v2.0',
    scopes: ['Files.ReadWrite.AppFolder', 'offline_access'],
    redirectUri: 'https://app.example/samino/',
  };

  /** Token endpoint that accepts the code `c1` and refresh tokens, rotating them. */
  function fakeLogin(): typeof fetch {
    let n = 0;
    return async (_input, init) => {
      const body = new URLSearchParams(String(init?.body));
      const ok = body.get('code') === 'c1' || body.get('grant_type') === 'refresh_token';
      if (!ok) return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      n += 1;
      return Response.json({ access_token: `at${n}`, refresh_token: `rt${n}`, expires_in: 3600 });
    };
  }

  function redirectFrom(authorizeUrl: string, code = 'c1'): URL {
    const state = new URL(authorizeUrl).searchParams.get('state')!;
    return new URL(`https://app.example/samino/?code=${code}&state=${state}`);
  }

  it('survives the redirect (reopened database) and stores the tokens', async () => {
    const factory = new IDBFactory();
    const before = new AppState();
    await before.init(await Database.open('s', factory));
    const authorize = await before.beginCloudSignIn(config);

    const after = new AppState();
    const db = await Database.open('s', factory);
    await after.init(db);
    expect(after.cloudSignedIn).toBe(false);
    expect(await after.completeCloudSignIn(config, redirectFrom(authorize), fakeLogin())).toBe(true);
    expect(after.cloudSignedIn).toBe(true);
    expect(after.signInError).toBeNull();
    expect((await db.getCloudTokens())?.refreshToken).toBe('rt1');
    expect(await db.pendingSignIn.get()).toBeUndefined();

    const again = new AppState();
    await again.init(db);
    expect(again.cloudSignedIn).toBe(true);
  });

  it('ignores normal start URLs and reports failed sign-ins without throwing', async () => {
    const { app, db } = await device('f');
    expect(await app.completeCloudSignIn(config, new URL('https://app.example/samino/#/journal'))).toBe(false);

    const wrongState = new URL('https://app.example/samino/?code=c1&state=other');
    await app.beginCloudSignIn(config);
    expect(await app.completeCloudSignIn(config, wrongState, fakeLogin())).toBe(true);
    expect(app.signInError).toBe('state_mismatch');
    expect(app.cloudSignedIn).toBe(false);

    const denied = await app.beginCloudSignIn(config);
    const state = new URL(denied).searchParams.get('state');
    await app.completeCloudSignIn(config, new URL(`https://app.example/samino/?error=access_denied&state=${state}`));
    expect(app.signInError).toBe('access_denied');
    expect(await db.getCloudTokens()).toBeUndefined();
  });

  it('saves rotated tokens and forgets them on sign-out', async () => {
    const { app, db } = await device('t');
    const login = fakeLogin();
    await app.completeCloudSignIn(config, redirectFrom(await app.beginCloudSignIn(config)), login);
    const source = await app.cloudTokens(config, login);
    expect(await source!.accessToken(true)).toBe('at2');
    expect((await db.getCloudTokens())?.refreshToken).toBe('rt2');

    await app.signOutCloud();
    expect(app.cloudSignedIn).toBe(false);
    expect(await app.cloudTokens(config, login)).toBeNull();
  });
});
