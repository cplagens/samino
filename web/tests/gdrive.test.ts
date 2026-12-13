import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createEntry } from '../src/lib/model';
import { createJournal, emptySyncState, syncOnce, type LocalStore } from '../src/lib/sync/engine';
import { DRIVE, DRIVE_UPLOAD, GoogleDriveCloud } from '../src/lib/sync/gdrive';
import { CloudError } from '../src/lib/sync/http';
import { createDeviceKeys } from '../src/lib/sync/keys';
import type { SyncItem } from '../src/lib/sync/merge';

interface FakeFile {
  id: string;
  name: string;
  parents: string[];
  text: string;
  modifiedTime: string;
}

const md5 = (text: string) => createHash('md5').update(text).digest('hex');

/** Drive v3 in memory, enough for the adapter: queries (paged), download, multipart create, update, delete. */
class FakeDrive {
  files = new Map<string, FakeFile>();
  requests: { method: string; url: string }[] = [];
  validToken = 't1';
  pageSize = 2;
  failNext: { status: number; retryAfter?: string } | null = null;
  private counter = 0;

  /** Adds a file directly (e.g. a duplicate from another device). */
  add(name: string, text: string): FakeFile {
    const file = { id: `id${++this.counter}`, name, parents: ['appDataFolder'], text, modifiedTime: this.time() };
    this.files.set(file.id, file);
    return file;
  }

  private time() {
    return new Date(Date.UTC(2026, 0, 1, 0, 0, ++this.counter)).toISOString();
  }

  private meta(f: FakeFile) {
    return { id: f.id, name: f.name, md5Checksum: md5(f.text), modifiedTime: f.modifiedTime };
  }

  fetch = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    this.requests.push({ method, url: url.href });
    if (this.failNext) {
      const { status, retryAfter } = this.failNext;
      this.failNext = null;
      return new Response(null, { status, headers: retryAfter ? { 'Retry-After': retryAfter } : {} });
    }
    if (new Headers(init.headers).get('Authorization') !== `Bearer ${this.validToken}`) return new Response(null, { status: 401 });
    const base = `${url.origin}${url.pathname}`;

    if (base === DRIVE && method === 'GET') {
      expect(url.searchParams.get('spaces')).toBe('appDataFolder');
      const q = url.searchParams.get('q')!;
      expect(q).toContain("'appDataFolder' in parents");
      const exact = /name = '((?:[^'\\]|\\.)*)'/.exec(q);
      const name = exact?.[1].replace(/\\(.)/g, '$1');
      const all = [...this.files.values()].filter((f) => name === undefined || f.name === name);
      const start = Number(url.searchParams.get('pageToken') ?? 0);
      const page = all.slice(start, start + this.pageSize);
      const next = start + this.pageSize < all.length ? String(start + this.pageSize) : undefined;
      return Response.json({ files: page.map((f) => this.meta(f)), nextPageToken: next });
    }
    if (base === DRIVE_UPLOAD && method === 'POST') {
      expect(url.searchParams.get('uploadType')).toBe('multipart');
      const boundary = /boundary=(.+)$/.exec(new Headers(init.headers).get('Content-Type')!)![1];
      const [, metaPart, contentPart] = String(init.body).split(`--${boundary}`);
      const metadata = JSON.parse(metaPart.split('\r\n\r\n')[1].trimEnd()) as { name: string; parents: string[] };
      const text = contentPart.split('\r\n\r\n').slice(1).join('\r\n\r\n').replace(/\r\n$/, '');
      const file = this.add(metadata.name, text);
      file.parents = metadata.parents;
      return Response.json(this.meta(file));
    }
    const id = decodeURIComponent(url.pathname.split('/').pop()!);
    const file = this.files.get(id);
    if (!file) return new Response(null, { status: 404 });
    if (base.startsWith(`${DRIVE_UPLOAD}/`) && method === 'PATCH') {
      file.text = String(init.body);
      file.modifiedTime = this.time();
      return Response.json(this.meta(file));
    }
    if (base.startsWith(`${DRIVE}/`) && method === 'GET' && url.searchParams.get('alt') === 'media') {
      return new Response(file.text);
    }
    if (base.startsWith(`${DRIVE}/`) && method === 'DELETE') {
      this.files.delete(id);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 400 });
  };

  cloud(): { cloud: GoogleDriveCloud; refreshes: () => number } {
    let current = this.validToken;
    let refreshes = 0;
    const cloud = new GoogleDriveCloud(async (refresh) => {
      if (refresh) {
        refreshes++;
        current = this.validToken;
      }
      return current;
    }, this.fetch);
    return { cloud, refreshes: () => refreshes };
  }

  byName(name: string) {
    return [...this.files.values()].filter((f) => f.name === name);
  }
}

class MemoryLocal implements LocalStore {
  map = new Map<string, SyncItem>();
  async items() {
    return [...this.map.values()];
  }
  async apply(items: SyncItem[]) {
    for (const item of items)
      this.map.set(item.kind === 'session' ? item.session.id : item.kind === 'entry' ? item.entry.id : item.id, item);
  }
}

describe('GoogleDriveCloud', () => {
  it('writes, lists (all pages), reads, replaces and deletes files in the app data folder', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    expect(await cloud.list('entries/')).toEqual([]);
    expect(await cloud.get('journal.json')).toBeNull();

    const tags = [];
    for (const id of ['a', 'b', 'c']) tags.push(await cloud.put(`entries/${id}`, `sealed ${id}`));
    await cloud.put('pairing/x.request', 'req');
    expect(new Set(tags).size).toBe(3);
    for (const f of drive.files.values()) expect(f.parents).toEqual(['appDataFolder']);

    const listed = await cloud.list('entries/');
    expect(listed.map((f) => f.name).sort()).toEqual(['entries/a', 'entries/b', 'entries/c']);
    expect(listed.find((f) => f.name === 'entries/b')?.etag).toBe(tags[1]);
    expect(await cloud.get('entries/b')).toEqual({ text: 'sealed b', etag: tags[1] });

    const replaced = await cloud.put('entries/b', 'sealed b2');
    expect(replaced).not.toBe(tags[1]);
    expect(drive.byName('entries/b')).toHaveLength(1);
    expect(await cloud.get('entries/b')).toEqual({ text: 'sealed b2', etag: replaced });

    await cloud.delete('pairing/x.request');
    await cloud.delete('pairing/x.request'); // already gone: fine
    expect(await cloud.list('pairing/')).toEqual([]);
  });

  it('lists only the files directly under the prefix', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    await cloud.put('entries/a', 'x');
    await cloud.put('entriesX/b', 'x');
    await cloud.put('entries/sub/c', 'x');
    await cloud.put('journal.json', 'x');
    expect((await cloud.list('entries/')).map((f) => f.name)).toEqual(['entries/a']);
    expect((await cloud.list('entries')).map((f) => f.name)).toEqual(['entries/a']);
  });

  it('reads the newest of two files with one name, and a write or delete clears the duplicates', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    drive.add('devices/x', 'older');
    drive.add('devices/x', 'newer');
    expect(await cloud.list('devices/')).toEqual([{ name: 'devices/x', etag: md5('newer') }]);
    expect((await cloud.get('devices/x'))?.text).toBe('newer');

    await cloud.put('devices/x', 'latest');
    expect(drive.byName('devices/x').map((f) => f.text)).toEqual(['latest']);

    drive.add('devices/x', 'again');
    await cloud.delete('devices/x');
    expect(drive.byName('devices/x')).toEqual([]);
  });

  it('quotes names in queries', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    await cloud.put("keys/it's \\ here", 'k');
    expect(await cloud.get("keys/it's \\ here")).toMatchObject({ text: 'k' });
    expect(drive.requests.some((r) => new URL(r.url).searchParams.get('q')?.includes("name = 'keys/it\\'s \\\\ here'"))).toBe(true);
  });

  it('refreshes a rejected token once and retries', async () => {
    const drive = new FakeDrive();
    const { cloud, refreshes } = drive.cloud();
    drive.validToken = 't2';
    await cloud.put('entries/a', 'x');
    expect(refreshes()).toBe(1);
    expect(drive.byName('entries/a')[0].text).toBe('x');

    const signedOut = new GoogleDriveCloud(async () => 'stale', drive.fetch);
    const before = drive.requests.length;
    await expect(signedOut.put('entries/a', 'y')).rejects.toMatchObject({ status: 401 });
    expect(drive.requests.length - before).toBe(2);
    expect(drive.byName('entries/a')[0].text).toBe('x');
  });

  it('reports throttling with Retry-After and a lost connection as status 0', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    drive.failNext = { status: 429, retryAfter: '30' };
    const error = await cloud.list('entries/').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CloudError);
    expect(error).toMatchObject({ status: 429, retryAfter: 30 });

    const offline = new GoogleDriveCloud(async () => 't', async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(offline.get('journal.json')).rejects.toMatchObject({ status: 0 });
  });

  it('carries a full sync round between two devices', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    const { session } = await createJournal(cloud, await createDeviceKeys(), 'A');
    const a = new MemoryLocal();
    const b = new MemoryLocal();
    const entries = [1, 2, 3].map((n) => createEntry({ body: `Eintrag ${n}` }));
    await a.apply(entries.map((entry) => ({ kind: 'entry', entry })));

    const first = await syncOnce(cloud, a, session, emptySyncState());
    expect(first.uploaded).toBe(3);
    for (const f of drive.files.values()) expect(f.text).not.toContain('Eintrag');

    const got = await syncOnce(cloud, b, session, emptySyncState());
    expect(got.applied).toBe(3);
    expect((await b.items()).length).toBe(3);

    const again = await syncOnce(cloud, a, session, first.state);
    expect(again).toMatchObject({ downloaded: 0, uploaded: 0 });
  });
});
