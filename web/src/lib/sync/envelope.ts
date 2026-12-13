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
