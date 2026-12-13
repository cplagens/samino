// Attachments: files added to a note. Stored on this device next to the entries (IndexedDB store
// `attachments`); backup and sync carry them encrypted like the entries.
//
// Photos are shrunk and re-encoded before they are stored: that keeps the diary small and drops
// location and other metadata (EXIF) the camera wrote into the file.

import { newId, nowISO } from './model';

export interface Attachment {
  id: string;
  entryId: string;
  /** File name as shown (the extension follows a re-encoded photo's new type). */
  name: string;
  /** MIME type of `data`; empty when the browser did not know it. */
  type: string;
  /** Bytes of `data`. */
  size: number;
  created: string;
  data: ArrayBuffer;
  /** Small JPEG preview, images only. */
  thumbnail?: ArrayBuffer;
  /** Pixel size of an image. */
  width?: number;
  height?: number;
  /** Set on a short video that belongs to a photo (Live Photo motion): the photo's id. */
  motionOf?: string;
}

/** Longest side of a stored photo, in pixels. */
export const PHOTO_MAX_SIDE = 2000;
/** Longest side of a thumbnail, in pixels. */
export const THUMBNAIL_MAX_SIDE = 320;
/** Largest file that is stored (after shrinking a photo). */
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
/** Largest photo that is read in for shrinking (decoding needs a lot of memory). */
export const MAX_PHOTO_INPUT_BYTES = 60 * 1024 * 1024;

/** Image types that are re-encoded (the browser may still fail to decode some, e.g. HEIC). */
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif']);

export class AttachmentTooLargeError extends Error {
  constructor(readonly size: number) {
    super('Attachment too large');
    this.name = 'AttachmentTooLargeError';
  }
}

/** A decoded image that can be rendered at a smaller size. */
export interface DecodedImage {
  width: number;
  height: number;
  /** Renders the image with its longest side at most `maxSide` (never enlarged). */
  render(maxSide: number, type: 'image/jpeg' | 'image/png', quality: number): Promise<Blob>;
  close(): void;
}

/** Decodes images; throws when the browser cannot read the file. Injected so tests run in Node. */
export type ImageDecoder = (blob: Blob) => Promise<DecodedImage>;

/** Width and height with the longest side at most `maxSide`, aspect kept, never enlarged. */
export function fitSize(width: number, height: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** `photo.HEIC` → `photo.jpg`; a name without extension gets one. */
export function renameForType(name: string, type: 'image/jpeg' | 'image/png'): string {
  const ext = type === 'image/png' ? 'png' : 'jpg';
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name || 'image';
  return `${base}.${ext}`;
}

/**
 * Turns a picked file into an attachment of `entryId`. Photos are shrunk to PHOTO_MAX_SIDE and
 * re-encoded (PNG stays PNG for screenshots and transparency, everything else becomes JPEG) and
 * get a thumbnail. A photo the browser cannot decode is kept as it is, like any other file.
 * Throws AttachmentTooLargeError when the result is over MAX_ATTACHMENT_BYTES.
 */
export async function prepareAttachment(
  file: Blob & { name?: string },
  entryId: string,
  decode: ImageDecoder = decodeImage,
): Promise<Attachment> {
  const name = file.name || 'file';
  const base = { id: newId(), entryId, created: nowISO() };

  if (PHOTO_TYPES.has(file.type) && file.size <= MAX_PHOTO_INPUT_BYTES) {
    let image: DecodedImage | undefined;
    try {
      image = await decode(file);
    } catch {
      image = undefined; // not decodable here: stored unchanged below
    }
    if (image) {
      try {
        const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const photo = await image.render(PHOTO_MAX_SIDE, type, 0.85);
        const thumbnail = await image.render(THUMBNAIL_MAX_SIDE, 'image/jpeg', 0.7);
        if (photo.size > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError(photo.size);
        const { width, height } = fitSize(image.width, image.height, PHOTO_MAX_SIDE);
        return {
          ...base,
          name: renameForType(name, type),
          type,
          size: photo.size,
          data: await photo.arrayBuffer(),
          thumbnail: await thumbnail.arrayBuffer(),
          width,
          height,
        };
      } finally {
        image.close();
      }
    }
  }

  if (file.size > MAX_ATTACHMENT_BYTES) throw new AttachmentTooLargeError(file.size);
  return { ...base, name, type: file.type, size: file.size, data: await file.arrayBuffer() };
}

/** Browser decoder: createImageBitmap (applies the EXIF orientation) + canvas re-encoding. */
export async function decodeImage(blob: Blob): Promise<DecodedImage> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  return {
    width: bitmap.width,
    height: bitmap.height,
    async render(maxSide, type, quality) {
      const { width, height } = fitSize(bitmap.width, bitmap.height, maxSide);
      const canvas = new OffscreenCanvas(width, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No 2D canvas');
      if (type === 'image/jpeg') {
        // JPEG has no transparency: a white background instead of black.
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, width, height);
      }
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(bitmap, 0, 0, width, height);
      return canvas.convertToBlob({ type, quality });
    },
    close: () => bitmap.close(),
  };
}

export const isImage = (a: Pick<Attachment, 'type'>): boolean => a.type.startsWith('image/');
export const isVideo = (a: Pick<Attachment, 'type'>): boolean => a.type.startsWith('video/');

/**
 * Live Photo motion: web pickers deliver only the still, so the user adds the photo and the
 * Live Photo saved as a video together. When one batch holds exactly one image and one video,
 * the video is marked as the photo's motion. Returns the batch (the video carries `motionOf`).
 */
export function pairMotion(batch: Attachment[]): Attachment[] {
  const images = batch.filter(isImage);
  const videos = batch.filter(isVideo);
  if (images.length !== 1 || videos.length !== 1) return batch;
  return batch.map((a) => (a === videos[0] ? { ...a, motionOf: images[0].id } : a));
}

/** The attachments shown in a strip: a photo's motion video is hidden behind its photo. */
export function visibleAttachments(list: Attachment[]): Attachment[] {
  const ids = new Set(list.map((a) => a.id));
  return list.filter((a) => !(a.motionOf && ids.has(a.motionOf)));
}

/** The motion video of a photo, if it has one. */
export function motionOf(list: Attachment[], photo: Attachment): Attachment | undefined {
  return list.find((a) => a.motionOf === photo.id);
}

/** Ids deleted together with `id`: the attachment and its motion video. */
export function deletionGroup(list: Attachment[], id: string): string[] {
  return [id, ...list.filter((a) => a.motionOf === id).map((a) => a.id)];
}

/** The attachment as a File, for viewing, sharing or saving. */
export function attachmentFile(a: Attachment): File {
  return new File([a.data], a.name, { type: a.type || 'application/octet-stream' });
}
