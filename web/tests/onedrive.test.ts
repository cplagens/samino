import { describe, expect, it } from 'vitest';
import { createEntry } from '../src/lib/model';
import { createJournal, emptySyncState, syncOnce, type LocalStore } from '../src/lib/sync/engine';
import { createDeviceKeys } from '../src/lib/sync/keys';
import type { SyncItem } from '../src/lib/sync/merge';
import { CloudError, GRAPH, OneDriveCloud } from '../src/lib/sync/onedrive';

const APP = `${GRAPH}/me/drive/special/approot:/`;
const DOWNLOAD = 'https://download.example/';

/** Graph's app folder in memory, enough for the adapter: list (paged), metadata, download, upload, delete. */
class FakeGraph {
  files = new Map<string, { text: string; cTag: string }>();
  requests: { method: string; url: string; auth: string | null }[] = [];
  validToken = 't1';
  pageSize = 2;
  /** Status to answer the next request with, once. */
  failNext: { status: number; retryAfter?: string } | null = null;
  private counter = 0;

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = String(input);
    const method = init.method ?? 'GET';
    const auth = new Headers(init.headers).get('Authorization');
    this.requests.push({ method, url, auth });
    if (this.failNext) {
      const { status, retryAfter } = this.failNext;
      this.failNext = null;
      return new Response(null, { status, headers: retryAfter ? { 'Retry-After': retryAfter } : {} });
    }
    if (url.startsWith(DOWNLOAD)) {
      if (auth) return new Response(null, { status: 400 }); // pre-authenticated, no token allowed
      const file = this.files.get(decodeURIComponent(url.slice(DOWNLOAD.length)));
      return file ? new Response(file.text) : new Response(null, { status: 404 });
    }
    if (auth !== `Bearer ${this.validToken}`) return new Response(null, { status: 401 });
    const path = url.slice(APP.length);

    const children = /^(.+):\/children\?.*?(?:&skip=(\d+))?$/.exec(path);
    if (method === 'GET' && children) {
      const folder = decodeURIComponent(children[1]) + '/';
      const all = [...this.files].filter(([n]) => n.startsWith(folder) && !n.slice(folder.length).includes('/'));
      if (all.length === 0) return new Response(null, { status: 404 });
      const skip = Number(children[2] ?? 0);
      const value = all.slice(skip, skip + this.pageSize).map(([n, f]) => ({ name: n.slice(folder.length), cTag: f.cTag, file: {} }));
      const next = skip + this.pageSize < all.length ? `${url.replace(/&skip=\d+$/, '')}&skip=${skip + this.pageSize}` : undefined;
      return Response.json({ value, ...(next ? { '@odata.nextLink': next } : {}) });
    }
    if (method === 'PUT' && path.endsWith(':/content')) {
      const name = decodeURIComponent(path.slice(0, -':/content'.length));
      const cTag = `c${++this.counter}`;
      this.files.set(name, { text: String(init.body), cTag });
      return Response.json({ name: name.split('/').pop(), cTag, file: {} }, { status: 201 });
    }
    const name = decodeURIComponent(path.split('?')[0]);
    const file = this.files.get(name);
    if (!file) return new Response(null, { status: 404 });
    if (method === 'DELETE') {
      this.files.delete(name);
      return new Response(null, { status: 204 });
    }
    return Response.json({
      name: name.split('/').pop(),
      cTag: file.cTag,
      file: {},
      '@microsoft.graph.downloadUrl': DOWNLOAD + encodeURIComponent(name),
    });
  };

  cloud(): { cloud: OneDriveCloud; refreshes: () => number } {
    let current = this.validToken;
    let refreshes = 0;
    const cloud = new OneDriveCloud(async (refresh) => {
      if (refresh) {
        refreshes++;
        current = this.validToken;
      }
      return current;
    }, this.fetch);
    return { cloud, refreshes: () => refreshes };
  }
}

class MemoryLocal implements LocalStore {
  map = new Map<string, SyncItem>();
  async items() {
    return [...this.map.values()];
  }
  async apply(items: SyncItem[]) {
    for (const item of items) this.map.set(item.kind === 'session' ? item.session.id : item.kind === 'entry' ? item.entry.id : item.id, item);
  }
}

describe('OneDriveCloud', () => {
  it('writes, lists (all pages), reads and deletes files in the app folder', async () => {
    const graph = new FakeGraph();
    const { cloud } = graph.cloud();
    expect(await cloud.list('entries/')).toEqual([]); // folder does not exist yet
    expect(await cloud.get('journal.json')).toBeNull();

    const tags = [];
    for (const id of ['a', 'b', 'c']) tags.push(await cloud.put(`entries/${id}`, `sealed ${id}`));
    await cloud.put('pairing/x.request', 'req');
    expect(new Set(tags).size).toBe(3);

    const listed = await cloud.list('entries/');
    expect(listed.map((f) => f.name).sort()).toEqual(['entries/a', 'entries/b', 'entries/c']);
    expect(listed.find((f) => f.name === 'entries/b')?.etag).toBe(tags[1]);
    expect(await cloud.get('entries/b')).toEqual({ text: 'sealed b', etag: tags[1] });

    await cloud.delete('pairing/x.request');
    await cloud.delete('pairing/x.request'); // already gone: fine
    expect(await cloud.list('pairing/')).toEqual([]);
  });

  it('sends the token to Graph only, never to the download URL', async () => {
    const graph = new FakeGraph();
    const { cloud } = graph.cloud();
    await cloud.put('entries/a', 'x');
    await cloud.get('entries/a');
    for (const r of graph.requests) expect(r.auth === null).toBe(r.url.startsWith(DOWNLOAD));
  });

  it('refreshes a rejected token once and retries', async () => {
    const graph = new FakeGraph();
    const { cloud, refreshes } = graph.cloud();
    graph.validToken = 't2'; // the cached token expired
    await cloud.put('entries/a', 'x');
    expect(refreshes()).toBe(1);
    expect(graph.files.get('entries/a')?.text).toBe('x');

    // Sign-in no longer valid (refresh gives a token Graph rejects too): one retry, then an error.
    const signedOut = new OneDriveCloud(async () => 'stale', graph.fetch);
    const before = graph.requests.length;
    await expect(signedOut.put('entries/a', 'y')).rejects.toMatchObject({ status: 401 });
    expect(graph.requests.length - before).toBe(2);
    expect(graph.files.get('entries/a')?.text).toBe('x');
  });

  it('reports throttling with Retry-After and a lost connection as status 0', async () => {
    const graph = new FakeGraph();
    const { cloud } = graph.cloud();
    graph.failNext = { status: 429, retryAfter: '30' };
    const error = await cloud.list('entries/').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CloudError);
    expect(error).toMatchObject({ status: 429, retryAfter: 30 });

    const offline = new OneDriveCloud(async () => 't', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(offline.get('journal.json')).rejects.toMatchObject({ status: 0 });
  });

  it('encodes path segments', async () => {
    const graph = new FakeGraph();
    const { cloud } = graph.cloud();
    await cloud.put('keys/a b#c', 'k');
    expect(graph.requests.at(-1)?.url).toBe(`${APP}keys/a%20b%23c:/content`);
    expect(await cloud.get('keys/a b#c')).toMatchObject({ text: 'k' });
  });

  it('carries a full sync round between two devices', async () => {
    const graph = new FakeGraph();
    const { cloud } = graph.cloud();
    const { session } = await createJournal(cloud, await createDeviceKeys(), 'A');
    const a = new MemoryLocal();
    const b = new MemoryLocal();
    const entries = [1, 2, 3].map((n) => createEntry({ body: `Eintrag ${n}` }));
    await a.apply(entries.map((entry) => ({ kind: 'entry', entry })));

    const first = await syncOnce(cloud, a, session, emptySyncState());
    expect(first.uploaded).toBe(3);
    // No content in plain text at the provider.
    for (const [, f] of graph.files) expect(f.text).not.toContain('Eintrag');

    const got = await syncOnce(cloud, b, session, emptySyncState());
    expect(got.applied).toBe(3);
    expect((await b.items()).length).toBe(3);

    const again = await syncOnce(cloud, a, session, first.state);
    expect(again).toMatchObject({ downloaded: 0, uploaded: 0 });
  });
});
