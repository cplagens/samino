import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import { AppState } from '../src/lib/app.svelte';
import { Database } from '../src/lib/db';
import { createEntry } from '../src/lib/model';
import { createJournal } from '../src/lib/sync/engine';
import { createDeviceKeys, SyncError } from '../src/lib/sync/keys';
import { GoogleDriveCloud } from '../src/lib/sync/gdrive';
import { CloudError } from '../src/lib/sync/http';
import { OneDriveCloud } from '../src/lib/sync/onedrive';
import { googleDriveConfig, type OAuthConfig } from '../src/lib/sync/oauth';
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

describe('AppState sync setup', () => {
  it('creates a journal on the first device and joins with the recovery code on the second', async () => {
    const cloud = new MemoryCloud();
    const a = await device('a');
    expect(await a.app.connectCloud(cloud)).toBe('none');
    const code = await a.app.createSyncJournal(cloud, 'Phone');
    expect(a.app.syncJoined).toBe(true);
    await a.app.saveEntry(createEntry({ body: 'Ein ruhiger Morgen.' }));
    expect(await a.app.syncQuietly(cloud)).toBe(true);
    expect(a.app.lastSyncAt).not.toBeNull();

    const b = await device('b');
    expect(await b.app.connectCloud(cloud)).toBe('locked');
    await expect(b.app.joinSyncJournal(cloud, 'Laptop', 'AAAA-BBBB')).rejects.toBeInstanceOf(SyncError);
    expect(b.app.syncJoined).toBe(false);
    await b.app.joinSyncJournal(cloud, 'Laptop', code.toLowerCase());
    expect(b.app.syncJoined).toBe(true);
    await b.app.syncQuietly(cloud);
    expect(b.app.entries.map((e) => e.body)).toEqual(['Ein ruhiger Morgen.']);
  });

  it('pairs a second device after both confirmed the same check number', async () => {
    const cloud = new MemoryCloud();
    const a = await device('pair-a');
    await a.app.createSyncJournal(cloud, 'Phone');
    await a.app.saveEntry(createEntry({ body: 'Ein heller Tag.' }));
    await a.app.syncQuietly(cloud);
    expect(await a.app.answerDevicePairing(cloud)).toBeNull();

    const b = await device('pair-b');
    expect(await b.app.connectCloud(cloud)).toBe('locked');
    const request = await b.app.requestDevicePairing(cloud);
    expect(await b.app.newDeviceCheckNumber(cloud, request)).toBeNull();

    const answer = await a.app.answerDevicePairing(cloud);
    expect(answer).not.toBeNull();
    expect(await a.app.approverCheckNumber(cloud, answer!)).toBeNull();
    const numberB = await b.app.newDeviceCheckNumber(cloud, request);
    const numberA = await a.app.approverCheckNumber(cloud, answer!);
    expect(numberB).toMatch(/^\d{3} \d{3}$/);
    expect(numberA).toBe(numberB);

    expect(await b.app.finishDevicePairing(cloud, 'Laptop', request)).toBe(false);
    expect(b.app.syncJoined).toBe(false);
    await a.app.approveDevice(cloud, answer!);
    expect(await b.app.finishDevicePairing(cloud, 'Laptop', request)).toBe(true);
    expect(b.app.syncJoined).toBe(true);
    expect(await cloud.list('pairing/')).toEqual([]);
    await b.app.syncQuietly(cloud);
    expect(b.app.entries.map((e) => e.body)).toEqual(['Ein heller Tag.']);
  });

  it('removes a pairing request when the user says no', async () => {
    const cloud = new MemoryCloud();
    const a = await device('no-a');
    await a.app.createSyncJournal(cloud, 'Phone');
    const b = await device('no-b');
    const request = await b.app.requestDevicePairing(cloud);
    const answer = await a.app.answerDevicePairing(cloud);
    await a.app.cancelPairing(cloud, answer!.request.requestId);
    expect(await cloud.list('pairing/')).toEqual([]);
    expect(await a.app.answerDevicePairing(cloud)).toBeNull();
    expect(request.requestId).toBe(answer!.request.requestId);
  });

  it('turns sync off without touching entries and joins again with its own key', async () => {
    const cloud = new MemoryCloud();
    const { app, db } = await device('a');
    await app.createSyncJournal(cloud, 'Phone');
    await app.saveEntry(createEntry({ body: 'Bleibt hier.' }));
    await app.syncQuietly(cloud);

    await app.leaveSync();
    expect(app.syncJoined).toBe(false);
    expect(app.lastSyncAt).toBeNull();
    expect(await db.getJournal()).toBeUndefined();
    expect(app.entries).toHaveLength(1);

    const reopened = new AppState();
    await reopened.init(db);
    expect(reopened.syncJoined).toBe(false);
    expect(await reopened.connectCloud(cloud)).toBe('joined');
    expect(reopened.syncJoined).toBe(true);
  });

  it('reports sync problems instead of throwing', async () => {
    const cloud = new MemoryCloud();
    const { app } = await device('a');
    await app.createSyncJournal(cloud, 'Phone');
    const broken = (error: Error): MemoryCloud => Object.assign(Object.create(cloud), { list: () => Promise.reject(error) });
    expect(await app.syncQuietly(broken(new CloudError(0)))).toBe(false);
    expect(app.syncProblem).toBe('offline');
    expect(await app.syncQuietly(broken(new CloudError(401)))).toBe(false);
    expect(app.syncProblem).toBe('signIn');
    expect(await app.syncQuietly(cloud)).toBe(true);
    expect(app.syncProblem).toBeNull();
  });

  it('syncs in the background after changes, one round for a burst', async () => {
    const cloud = new MemoryCloud();
    const { app } = await device('a');
    const provider = vi.fn(async () => cloud);
    app.syncProvider = provider;
    app.syncDelay = 20;
    const settle = () => new Promise((resolve) => setTimeout(resolve, 150));
    await app.saveEntry(createEntry({ body: 'Noch nicht verbunden.' }));
    await settle();
    expect(provider).not.toHaveBeenCalled(); // not joined yet

    await app.createSyncJournal(cloud, 'Phone');
    await app.saveEntry(createEntry({ body: 'Eins' }));
    await app.saveEntry(createEntry({ body: 'Zwei' }));
    await settle();
    expect(provider).toHaveBeenCalledTimes(1);
    expect(app.lastSyncAt).not.toBeNull();
  });
});

describe('AppState cloud sign-in', () => {
  const config: OAuthConfig = {
    provider: 'onedrive',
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

  it('signs in to the provider the user chose and hands out its cloud', async () => {
    const google = googleDriveConfig('https://app.example/samino/', 'g-client')!;
    const { app, db } = await device('g');
    expect(await app.providerCloud([google, config])).toBeNull();

    const authorize = new URL(await app.beginCloudSignIn(google));
    const state = authorize.searchParams.get('state');
    const redirect = new URL(`https://app.example/samino/#state=${state}&access_token=g1&expires_in=3599`);
    expect(await app.completeCloudSignIn([google, config], redirect)).toBe(true);
    expect(app.signInError).toBeNull();
    expect(app.cloudProvider).toBe('gdrive');
    expect((await db.getCloudTokens())?.provider).toBe('gdrive');
    expect(await app.providerCloud([config, google])).toBeInstanceOf(GoogleDriveCloud);
    // A build that no longer offers Google Drive has no cloud for these tokens.
    expect(await app.providerCloud([config])).toBeNull();

    const again = new AppState();
    await again.init(db);
    expect(again.cloudProvider).toBe('gdrive');
    await again.signOutCloud();
    expect(again.cloudProvider).toBeNull();
  });

  it('treats tokens stored before Google Drive was added as OneDrive', async () => {
    const { app, db } = await device('o');
    await db.setCloudTokens({ accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3600_000 });
    const again = new AppState();
    await again.init(db);
    expect(again.cloudProvider).toBe('onedrive');
    expect(await app.providerCloud([config])).toBeInstanceOf(OneDriveCloud);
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
