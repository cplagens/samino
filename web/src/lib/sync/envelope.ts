// Encrypted file format for the cloud: AES-GCM under the journal key, with the journal id and the
// file's own name as additional data (a file moved to another name or journal fails to open), and
// the plain text padded to blocks so the provider learns only a rough size.

import { fromBase64, toBase64 } from '../backup';
import { SyncError } from './keys';

export const ENVELOPE_VERSION = 1;
export const PAD_BLOCK = 512;

const encoder = new TextEncoder();

interface Envelope {
  v: number;
  iv: string;
  data: string;
}

function additionalData(journalId: string, fileName: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(`samino-sync/v${ENVELOPE_VERSION}/${journalId}/${fileName}`);
}

/** Pads JSON with spaces (JSON.parse ignores them) to the next multiple of PAD_BLOCK. */
function pad(json: string): Uint8Array<ArrayBuffer> {
  const bytes = encoder.encode(json);
  const length = Math.ceil((bytes.length + 1) / PAD_BLOCK) * PAD_BLOCK;
  const padded = new Uint8Array(length).fill(0x20);
  padded.set(bytes);
  return padded;
}

export async function seal(key: CryptoKey, journalId: string, fileName: string, value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: additionalData(journalId, fileName) },
    key,
    pad(JSON.stringify(value)),
  );
  const envelope: Envelope = { v: ENVELOPE_VERSION, iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) };
  return JSON.stringify(envelope);
}

/** Decrypts a sealed file; any damage, a wrong key or a wrong place throws `invalidFile`. */
export async function open(key: CryptoKey, journalId: string, fileName: string, text: string): Promise<unknown> {
  try {
    const envelope = JSON.parse(text) as Envelope;
    if (envelope.v !== ENVELOPE_VERSION || typeof envelope.iv !== 'string' || typeof envelope.data !== 'string') {
      throw new Error('format');
    }
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: additionalData(journalId, fileName) },
      key,
      fromBase64(envelope.data),
    );
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new SyncError('invalidFile');
  }
}

// Binary files (attachments): the same AES-GCM sealing, but the plain text is bytes, not JSON, so
// a photo is base64-encoded only once. Plain text: [u32 length][bytes][zero padding to PAD_BLOCK].
// The additional data names the kind, so a binary file never opens as JSON and vice versa.

interface BytesEnvelope extends Envelope {
  t: 'bytes';
}

function bytesAdditionalData(journalId: string, fileName: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(`samino-sync/v${ENVELOPE_VERSION}/bytes/${journalId}/${fileName}`);
}

export async function sealBytes(key: CryptoKey, journalId: string, fileName: string, bytes: Uint8Array): Promise<string> {
  const padded = new Uint8Array(Math.ceil((bytes.length + 4) / PAD_BLOCK) * PAD_BLOCK);
  new DataView(padded.buffer).setUint32(0, bytes.length);
  padded.set(bytes, 4);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: bytesAdditionalData(journalId, fileName) },
    key,
    padded,
  );
  const envelope: BytesEnvelope = { v: ENVELOPE_VERSION, t: 'bytes', iv: toBase64(iv), data: toBase64(new Uint8Array(cipher)) };
  return JSON.stringify(envelope);
}

/** Is this sealed text a binary file (`sealBytes`)? Says nothing about whether it opens. */
export function isSealedBytes(text: string): boolean {
  try {
    return (JSON.parse(text) as Partial<BytesEnvelope>).t === 'bytes';
  } catch {
    return false;
  }
}

/** Decrypts a binary sealed file; any damage, a wrong key or a wrong place throws `invalidFile`. */
export async function openBytes(key: CryptoKey, journalId: string, fileName: string, text: string): Promise<Uint8Array> {
  try {
    const envelope = JSON.parse(text) as BytesEnvelope;
    if (envelope.v !== ENVELOPE_VERSION || envelope.t !== 'bytes' || typeof envelope.iv !== 'string' || typeof envelope.data !== 'string') {
      throw new Error('format');
    }
    const plain = new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: bytesAdditionalData(journalId, fileName) },
        key,
        fromBase64(envelope.data),
      ),
    );
    const length = new DataView(plain.buffer).getUint32(0);
    if (length > plain.length - 4) throw new Error('length');
    return plain.subarray(4, 4 + length);
  } catch {
    throw new SyncError('invalidFile');
  }
}
