import { describe, expect, it } from 'vitest';
import type { Attachment } from '../src/lib/attachments';
import {
  BackupError,
  createBackupBlob,
  encryptBackup,
  openBackup,
  shouldRestoreAttachment,
} from '../src/lib/backup';
import { createEntry } from '../src/lib/model';

const ROUNDS = 1_000;
const PASS = 'korrekt-pferd';

const bytes = (...values: number[]) => new Uint8Array(values).buffer;

function sample() {
  const entry = createEntry({ title: 'Ausflug', body: 'Am See 🌊', mood: 5 });
  const photo: Attachment = {
    id: 'photo-1',
    entryId: entry.id,
    name: 'See.jpg',
    type: 'image/jpeg',
    size: 4,
    created: '2026-12-01T10:00:00.000Z',
    data: bytes(1, 2, 3, 4),
    thumbnail: bytes(9, 9),
    width: 2000,
    height: 1500,
  };
  const motion: Attachment = {
    id: 'video-1',
    entryId: entry.id,
    name: 'See.mov',
    type: 'video/quicktime',
    size: 3,
    created: '2026-12-01T10:00:01.000Z',
    data: bytes(7, 8, 9),
    motionOf: 'photo-1',
  };
  const store = new Map([photo, motion].map((a) => [a.id, a]));
  return { entry, photo, motion, store, load: async (id: string) => store.get(id) };
}

async function collect(gen: AsyncGenerator<Attachment>): Promise<Attachment[]> {
  const list: Attachment[] = [];
  for await (const a of gen) list.push(a);
  return list;
}

async function expectCode(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(BackupError);
  expect((error as BackupError).code).toBe(code);
}

describe('backup version 2', () => {
  it('round-trips entries, sessions and attachments with thumbnails and motion', async () => {
    const { entry, photo, motion, load } = sample();
    const session = { id: 's1', trainingId: 't', exerciseId: 'e', completedAt: '2026-12-01T09:00:00.000Z', note: '' };
    const blob = await createBackupBlob(
      { entries: [entry], trainingSessions: [session] },
      ['photo-1', 'gone', 'video-1'],
      load,
      PASS,
      ROUNDS,
    );
    const opened = await openBackup(blob, PASS);
    expect(opened.content.entries).toEqual([entry]);
    expect(opened.content.trainingSessions).toEqual([session]);
    expect(opened.attachmentCount).toBe(2);
    const [a, b] = await collect(opened.attachments());
    expect(a).toEqual(photo);
    expect(b).toEqual(motion);
    expect(b.thumbnail).toBeUndefined();
  });

  it('contains no plain text or file names', async () => {
    const { entry, load } = sample();
    const blob = await createBackupBlob({ entries: [entry], trainingSessions: [] }, ['photo-1'], load, PASS, ROUNDS);
    const text = new TextDecoder().decode(await blob.arrayBuffer());
    expect(text).not.toContain('Ausflug');
    expect(text).not.toContain('See.jpg');
    expect(text.split('\n')[0]).toContain('"version":2');
  });

  it('rejects a wrong passphrase', async () => {
    const { entry, load } = sample();
    const blob = await createBackupBlob({ entries: [entry], trainingSessions: [] }, ['photo-1'], load, PASS, ROUNDS);
    await expectCode(openBackup(blob, 'falsch-pferd'), 'wrongPassphrase');
  });

  it('detects a cut-off or damaged attachment', async () => {
    const { entry, load } = sample();
    const blob = await createBackupBlob({ entries: [entry], trainingSessions: [] }, ['photo-1'], load, PASS, ROUNDS);
    const cut = await openBackup(blob.slice(0, blob.size - 5), PASS);
    await expectCode(collect(cut.attachments()), 'invalidFile');

    const damaged = new Uint8Array(await blob.arrayBuffer());
    damaged[damaged.length - 1] ^= 1;
    const opened = await openBackup(new Blob([damaged]), PASS);
    expect(opened.content.entries).toHaveLength(1);
    await expectCode(collect(opened.attachments()), 'invalidFile');
  });

  it('rejects a newer header version', async () => {
    const header = JSON.stringify({ format: 'samino-backup', version: 99, kdf: {} });
    await expectCode(openBackup(new Blob([header + '\n']), PASS), 'unsupportedVersion');
  });

  it('still reads version 1 files', async () => {
    const { entry } = sample();
    const v1 = await encryptBackup({ entries: [entry], trainingSessions: [] }, PASS, ROUNDS);
    const opened = await openBackup(new Blob([JSON.stringify(v1, null, 2)]), PASS);
    expect(opened.content.entries).toEqual([entry]);
    expect(await collect(opened.attachments())).toEqual([]);
    await expectCode(openBackup(new Blob([JSON.stringify(v1)]), 'falsch-pferd'), 'wrongPassphrase');
    await expectCode(openBackup(new Blob(['kein backup']), PASS), 'invalidFile');
  });

  it('restores only unknown attachments of existing entries', () => {
    const { photo } = sample();
    expect(shouldRestoreAttachment(photo, new Set(), new Set([photo.entryId]))).toBe(true);
    expect(shouldRestoreAttachment(photo, new Set([photo.id]), new Set([photo.entryId]))).toBe(false);
    expect(shouldRestoreAttachment(photo, new Set(), new Set())).toBe(false);
  });
});
