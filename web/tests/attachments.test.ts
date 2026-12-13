import { describe, expect, it } from 'vitest';
import {
  AttachmentTooLargeError,
  MAX_ATTACHMENT_BYTES,
  PHOTO_MAX_SIDE,
  THUMBNAIL_MAX_SIDE,
  deletionGroup,
  fitSize,
  motionOf,
  pairMotion,
  visibleAttachments,
  type Attachment,
  prepareAttachment,
  renameForType,
  type DecodedImage,
  type ImageDecoder,
} from '../src/lib/attachments';
import { formatBytes, setLang } from '../src/lib/i18n';

function file(bytes: number | string, name: string, type: string): Blob & { name: string } {
  const body = typeof bytes === 'number' ? new Uint8Array(bytes) : bytes;
  return Object.assign(new Blob([body], { type }), { name });
}

/** Fake decoder: records the renders and returns `<type>@<maxSide>` as the bytes. */
function fakeDecoder(width: number, height: number, renders: string[] = [], closed = { count: 0 }): ImageDecoder {
  return async (): Promise<DecodedImage> => ({
    width,
    height,
    async render(maxSide, type) {
      renders.push(`${type}@${maxSide}`);
      return new Blob([`${type}@${maxSide}`], { type });
    },
    close: () => void closed.count++,
  });
}

const text = (buffer: ArrayBuffer | undefined) => new TextDecoder().decode(buffer);

describe('attachments', () => {
  it('fits sizes without enlarging', () => {
    expect(fitSize(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitSize(3000, 4000, 320)).toEqual({ width: 240, height: 320 });
    expect(fitSize(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });

  it('renames re-encoded photos', () => {
    expect(renameForType('IMG_0001.HEIC', 'image/jpeg')).toBe('IMG_0001.jpg');
    expect(renameForType('shot.png', 'image/png')).toBe('shot.png');
    expect(renameForType('noext', 'image/jpeg')).toBe('noext.jpg');
    expect(renameForType('.hidden', 'image/jpeg')).toBe('.hidden.jpg');
  });

  it('keeps other files as they are', async () => {
    const decoder = fakeDecoder(1, 1);
    const a = await prepareAttachment(file('hello', 'notes.txt', 'text/plain'), 'entry-1', decoder);
    expect(a).toMatchObject({ entryId: 'entry-1', name: 'notes.txt', type: 'text/plain', size: 5 });
    expect(text(a.data)).toBe('hello');
    expect(a.thumbnail).toBeUndefined();
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('shrinks and re-encodes photos and adds a thumbnail', async () => {
    const renders: string[] = [];
    const closed = { count: 0 };
    const a = await prepareAttachment(
      file(1000, 'IMG_0001.HEIC', 'image/heic'),
      'e',
      fakeDecoder(4032, 3024, renders, closed),
    );
    expect(renders).toEqual([`image/jpeg@${PHOTO_MAX_SIDE}`, `image/jpeg@${THUMBNAIL_MAX_SIDE}`]);
    expect(a).toMatchObject({ name: 'IMG_0001.jpg', type: 'image/jpeg', width: 2000, height: 1500 });
    expect(text(a.data)).toBe(`image/jpeg@${PHOTO_MAX_SIDE}`);
    expect(a.size).toBe(a.data.byteLength);
    expect(text(a.thumbnail)).toBe(`image/jpeg@${THUMBNAIL_MAX_SIDE}`);
    expect(closed.count).toBe(1);
  });

  it('keeps PNG as PNG', async () => {
    const a = await prepareAttachment(file(10, 'screen.png', 'image/png'), 'e', fakeDecoder(1170, 2532));
    expect(a).toMatchObject({ name: 'screen.png', type: 'image/png', width: 924, height: 2000 });
  });

  it('stores a photo the browser cannot decode unchanged', async () => {
    const failing: ImageDecoder = async () => {
      throw new Error('cannot decode');
    };
    const a = await prepareAttachment(file('raw', 'IMG.HEIC', 'image/heic'), 'e', failing);
    expect(a).toMatchObject({ name: 'IMG.HEIC', type: 'image/heic', size: 3 });
    expect(a.thumbnail).toBeUndefined();
  });

  it('refuses files over the size limit', async () => {
    const big = file(MAX_ATTACHMENT_BYTES + 1, 'video.mov', 'video/quicktime');
    await expect(prepareAttachment(big, 'e', fakeDecoder(1, 1))).rejects.toBeInstanceOf(AttachmentTooLargeError);
  });
});

function att(id: string, type: string): Attachment {
  return { id, entryId: 'e', name: id, type, size: 1, created: '2026-12-13T10:00:00.000Z', data: new ArrayBuffer(1) };
}

describe('Live Photo motion', () => {
  it('pairs one photo and one video added together', () => {
    const batch = pairMotion([att('v', 'video/quicktime'), att('p', 'image/jpeg')]);
    expect(batch.find((a) => a.id === 'v')?.motionOf).toBe('p');
    expect(visibleAttachments(batch).map((a) => a.id)).toEqual(['p']);
    expect(motionOf(batch, batch[1])?.id).toBe('v');
    expect(deletionGroup(batch, 'p')).toEqual(['p', 'v']);
    expect(deletionGroup(batch, 'v')).toEqual(['v']);
  });

  it('does not guess when the batch is ambiguous', () => {
    const batch = pairMotion([att('p1', 'image/jpeg'), att('p2', 'image/png'), att('v', 'video/mp4')]);
    expect(batch.every((a) => a.motionOf === undefined)).toBe(true);
    expect(pairMotion([att('v', 'video/mp4'), att('f', 'application/pdf')])[0].motionOf).toBeUndefined();
  });

  it('shows a motion video whose photo is gone', () => {
    const orphan = { ...att('v', 'video/mp4'), motionOf: 'deleted' };
    expect(visibleAttachments([orphan]).map((a) => a.id)).toEqual(['v']);
  });
});

describe('formatBytes', () => {
  it('uses decimal units and the current language', () => {
    setLang('en');
    expect(formatBytes(512)).toBe('512 byte');
    expect(formatBytes(1_500)).toBe('1.5 kB');
    expect(formatBytes(25_000_000)).toBe('25 MB');
    setLang('de');
    expect(formatBytes(1_234_567)).toBe('1,2 MB');
    setLang('en');
  });
});
