// Google Drive as a sync `Cloud`: Drive API v3, the hidden app data folder (`appDataFolder`),
// scope `drive.appdata` – Samino sees nothing else in the user's Drive, and the user does not see
// these files in Drive either. Only sealed files go through here (envelope.ts).
//
// Drive has file ids, not paths: every file lies flat in `appDataFolder` and carries the whole
// name (`entries/<id>`) as its name. Drive allows two files with one name (two devices creating
// the same file at once): readers take the newest, a write replaces the newest and removes the
// others, a delete removes all.

import type { Cloud, CloudFile } from './engine';
import { AuthorizedClient, CloudError } from './http';

export const DRIVE = 'https://www.googleapis.com/drive/v3/files';
export const DRIVE_UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

interface DriveFile {
  id: string;
  name: string;
  /** Changes with the content (Drive computes it for every uploaded file). */
  md5Checksum?: string;
  modifiedTime?: string;
}

const FIELDS = 'id,name,md5Checksum,modifiedTime';

/** Up to this size a file goes up in one request; Drive refuses simple/multipart uploads over 5 MB. */
export const SIMPLE_UPLOAD_LIMIT = 4 * 1024 * 1024;
/** Bytes per request of a resumable upload; Drive wants a multiple of 256 KiB. */
export const UPLOAD_CHUNK = 8 * 1024 * 1024;
/** How often a resumable upload asks where it stands and goes on after a failed chunk. */
const UPLOAD_RESUMES = 3;

/** A string literal for a Drive query. */
const quoted = (value: string) => `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

/** Newest first; ISO times compare as strings. */
const newestFirst = (a: DriveFile, b: DriveFile) => (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '');

function etagOf(file: DriveFile): string {
  if (!file.md5Checksum) throw new CloudError(502);
  return file.md5Checksum;
}

export class GoogleDriveCloud extends AuthorizedClient implements Cloud {
  async list(prefix: string): Promise<CloudFile[]> {
    const folder = prefix.endsWith('/') ? prefix : `${prefix}/`;
    // All files of the app folder, filtered here: Drive's `contains` on names is a word match,
    // not a reliable prefix match.
    const newest = new Map<string, DriveFile>();
    for (const file of await this.query("'appDataFolder' in parents and trashed = false")) {
      const rest = file.name.slice(folder.length);
      if (!file.name.startsWith(folder) || !rest || rest.includes('/')) continue;
      const seen = newest.get(file.name);
      if (!seen || newestFirst(file, seen) < 0) newest.set(file.name, file);
    }
    return [...newest.values()].map((file) => ({ name: file.name, etag: etagOf(file) }));
  }

  async get(name: string): Promise<{ text: string; etag: string } | null> {
    const [file] = await this.byName(name);
    if (!file) return null;
    const res = await this.request(`${DRIVE}/${encodeURIComponent(file.id)}?alt=media`, {}, [404]);
    if (res.status === 404) return null; // deleted in between
    // If the file changed between the two requests, the content is newer than the tag: the next
    // round sees a different tag and reads it again – nothing is lost.
    return { text: await res.text(), etag: etagOf(file) };
  }

  async put(name: string, text: string): Promise<string> {
    const [current, ...duplicates] = await this.byName(name);
    let written: DriveFile;
    const bytes = new TextEncoder().encode(text);
    if (bytes.length > SIMPLE_UPLOAD_LIMIT) {
      written = await this.uploadResumable(name, current?.id, bytes);
    } else if (current) {
      const res = await this.request(
        `${DRIVE_UPLOAD}/${encodeURIComponent(current.id)}?uploadType=media&fields=${FIELDS}`,
        { method: 'PATCH', headers: { 'Content-Type': 'text/plain' }, body: text },
      );
      written = (await res.json()) as DriveFile;
    } else {
      const boundary = `samino-${crypto.randomUUID()}`;
      const metadata = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'text/plain' });
      const body =
        `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
        `--${boundary}\r\nContent-Type: text/plain\r\n\r\n${text}\r\n--${boundary}--`;
      const res = await this.request(`${DRIVE_UPLOAD}?uploadType=multipart&fields=${FIELDS}`, {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body,
      });
      written = (await res.json()) as DriveFile;
    }
    for (const file of duplicates) await this.remove(file.id);
    return etagOf(written);
  }

  async delete(name: string): Promise<void> {
    for (const file of await this.byName(name)) await this.remove(file.id);
  }

  /**
   * A large file (an attachment): a resumable upload session, sent in chunks. After a lost
   * connection or a server error the upload asks Drive how much arrived and goes on from there.
   */
  private async uploadResumable(name: string, id: string | undefined, bytes: Uint8Array): Promise<DriveFile> {
    const total = bytes.length;
    const metadata = id ? {} : { name, parents: ['appDataFolder'], mimeType: 'text/plain' };
    const start = await this.request(
      id
        ? `${DRIVE_UPLOAD}/${encodeURIComponent(id)}?uploadType=resumable&fields=${FIELDS}`
        : `${DRIVE_UPLOAD}?uploadType=resumable&fields=${FIELDS}`,
      {
        method: id ? 'PATCH' : 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': 'text/plain',
          'X-Upload-Content-Length': String(total),
        },
        body: JSON.stringify(metadata),
      },
    );
    const session = start.headers.get('Location');
    if (!session) throw new CloudError(502);

    let offset = 0;
    let resumes = 0;
    for (;;) {
      let res: Response;
      let resumed = false;
      try {
        const end = Math.min(offset + UPLOAD_CHUNK, total);
        res = await this.request(
          session,
          {
            method: 'PUT',
            headers: { 'Content-Range': `bytes ${offset}-${end - 1}/${total}` },
            body: bytes.slice(offset, end),
          },
          [308],
        );
      } catch (error) {
        const transient = error instanceof CloudError && (error.status === 0 || error.status >= 500);
        if (!transient || resumes++ >= UPLOAD_RESUMES) throw error;
        resumed = true;
        // Where does the upload stand? (An empty PUT with `*` as the range.)
        res = await this.request(
          session,
          { method: 'PUT', headers: { 'Content-Range': `bytes */${total}` } },
          [308],
        );
      }
      if (res.status !== 308) return (await res.json()) as DriveFile;
      // `Range: bytes=0-N` – what Drive has; none means nothing yet.
      const received = /bytes=0-(\d+)/.exec(res.headers.get('Range') ?? '');
      const next = received ? Number(received[1]) + 1 : 0;
      // A chunk that went through but moved nothing on counts as a resume too.
      if (next <= offset && !resumed && resumes++ >= UPLOAD_RESUMES) throw new CloudError(502);
      offset = next;
    }
  }

  /** The files with this exact name, newest first. */
  private async byName(name: string): Promise<DriveFile[]> {
    const files = await this.query(`name = ${quoted(name)} and 'appDataFolder' in parents and trashed = false`);
    return files.filter((f) => f.name === name).sort(newestFirst);
  }

  private async remove(id: string): Promise<void> {
    await this.request(`${DRIVE}/${encodeURIComponent(id)}`, { method: 'DELETE' }, [404]);
  }

  /** All pages of a file query in the app folder. */
  private async query(q: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        spaces: 'appDataFolder',
        q,
        fields: `nextPageToken,files(${FIELDS})`,
        pageSize: '1000',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const res = await this.request(`${DRIVE}?${params}`);
      const page = (await res.json()) as { files?: DriveFile[]; nextPageToken?: string };
      files.push(...(page.files ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }
}
