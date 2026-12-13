import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createEntry } from '../src/lib/model';
import { createJournal, emptySyncState, syncOnce, type LocalStore } from '../src/lib/sync/engine';
import { DRIVE, DRIVE_UPLOAD, GoogleDriveCloud, SIMPLE_UPLOAD_LIMIT, UPLOAD_CHUNK } from '../src/lib/sync/gdrive';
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

const concat = (a: Uint8Array, b: Uint8Array) => {
  const all = new Uint8Array(a.length + b.length);
  all.set(a);
  all.set(b, a.length);
  return all;
};

const md5 = (text: string) => createHash('md5').update(text).digest('hex');

interface UploadSession {
  name: string;
  id?: string;
  total: number;
  received: Uint8Array;
}

/**
 * Drive v3 in memory, enough for the adapter: queries (paged), download, multipart create, update,
 * resumable uploads (create and update), delete.
 */
class FakeDrive {
  files = new Map<string, FakeFile>();
  requests: { method: string; url: string }[] = [];
  validToken = 't1';
  pageSize = 2;
  failNext: { status: number; retryAfter?: string } | null = null;
  /** Chunk requests (PUT to a session) that get lost; `keep` bytes of it arrive anyway. */
  dropChunks: { keep: number }[] = [];
  /** Largest request body seen, in bytes. */
  largestBody = 0;
  sessions = new Map<string, UploadSession>();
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
    const size = ArrayBuffer.isView(init.body) ? init.body.byteLength : new TextEncoder().encode(String(init.body ?? '')).length;
    this.largestBody = Math.max(this.largestBody, size);

    if (url.searchParams.get('uploadType') === 'resumable') {
      const headers = new Headers(init.headers);
      const total = Number(headers.get('X-Upload-Content-Length'));
      expect(headers.get('X-Upload-Content-Type')).toBe('text/plain');
      const metadata = JSON.parse(String(init.body)) as { name?: string; parents?: string[] };
      let session: UploadSession;
      if (method === 'POST' && base === DRIVE_UPLOAD) {
        expect(metadata.parents).toEqual(['appDataFolder']);
        session = { name: metadata.name!, total, received: new Uint8Array(0) };
      } else if (method === 'PATCH') {
        const file = this.files.get(decodeURIComponent(url.pathname.split('/').pop()!));
        if (!file) return new Response(null, { status: 404 });
        session = { name: file.name, id: file.id, total, received: new Uint8Array(0) };
      } else return new Response(null, { status: 400 });
      const key = `s${++this.counter}`;
      this.sessions.set(key, session);
      return new Response(null, { status: 200, headers: { Location: `${DRIVE_UPLOAD}?upload_id=${key}` } });
    }
    if (base === DRIVE_UPLOAD && method === 'PUT') {
      const session = this.sessions.get(url.searchParams.get('upload_id')!);
      if (!session) return new Response(null, { status: 404 });
      const range = new Headers(init.headers).get('Content-Range')!;
      const chunk = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
      if (chunk) {
        const [from, to] = [Number(chunk[1]), Number(chunk[2])];
        expect(from).toBe(session.received.length); // continues exactly where Drive stands
        const body = init.body as Uint8Array;
        expect(body.length).toBe(to - from + 1);
        const lost = this.dropChunks.shift();
        if (lost) {
          session.received = concat(session.received, body.subarray(0, lost.keep));
          throw new TypeError('Failed to fetch');
        }
        session.received = concat(session.received, body);
      } else expect(range).toBe(`bytes */${session.total}`);
      if (session.received.length < session.total) {
        const headers = session.received.length ? { Range: `bytes=0-${session.received.length - 1}` } : undefined;
        return new Response(null, { status: 308, headers });
      }
      const text = new TextDecoder().decode(session.received);
      const file = session.id ? this.files.get(session.id)! : this.add(session.name, text);
      file.text = text;
      file.modifiedTime = this.time();
      return Response.json(this.meta(file), { status: session.id ? 200 : 201 });
    }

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

  it('sends large files as a resumable upload in chunks, new and replaced', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    const small = 'a'.repeat(SIMPLE_UPLOAD_LIMIT);
    await cloud.put('attachments/s', small);
    expect(drive.sessions.size).toBe(0);

    const big = 'ä'.repeat(UPLOAD_CHUNK) + 'end'; // 2 bytes a character: three chunks
    const tag = await cloud.put('attachments/p1', big);
    expect(drive.sessions.size).toBe(1);
    expect(drive.largestBody).toBeLessThanOrEqual(UPLOAD_CHUNK);
    expect(tag).toBe(md5(big));
    expect(drive.byName('attachments/p1')[0]).toMatchObject({ text: big, parents: ['appDataFolder'] });

    const bigger = big + 'more';
    drive.add('attachments/p1', 'duplicate');
    expect(await cloud.put('attachments/p1', bigger)).toBe(md5(bigger));
    expect(drive.byName('attachments/p1').map((f) => f.text)).toEqual([bigger]);
    expect(await cloud.get('attachments/p1')).toEqual({ text: bigger, etag: md5(bigger) });
  });

  it('a resumable upload goes on where Drive stands after a lost chunk, and gives up in the end', async () => {
    const drive = new FakeDrive();
    const { cloud } = drive.cloud();
    const big = 'x'.repeat(UPLOAD_CHUNK * 2 + 5);
    drive.dropChunks = [{ keep: 1000 }, { keep: 0 }];
    expect(await cloud.put('attachments/p1', big)).toBe(md5(big));
    expect(drive.byName('attachments/p1')[0].text).toBe(big);

    drive.dropChunks = Array.from({ length: 10 }, () => ({ keep: 0 }));
    await expect(cloud.put('attachments/p2', big)).rejects.toMatchObject({ status: 0 });
    expect(drive.byName('attachments/p2')).toEqual([]);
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
