// Key material for the optional sync (design: docs/SYNC.md). Everything here is WebCrypto; no key
// ever leaves a device in plain form.
//
//   Journal key (JK)   AES-GCM 256, one per journal, encrypts every file in the cloud
//   Device key pair    ECDH P-256, private key non-extractable
//   Device wrapping    ECDH(approver private, recipient public) → HKDF → AES-KW(JK)
//   Recovery wrapping  recovery secret (128 random bits) → HKDF → AES-KW(JK)

import { fromBase64, toBase64 } from '../backup';

const encoder = new TextEncoder();

export type SyncErrorCode =
  | 'noJournal'
  | 'journalExists'
  | 'invalidFile'
  | 'invalidRecoveryCode'
  | 'wrongRecoveryCode'
  | 'wrongKey'
  | 'pairingMismatch'
  | 'notApproved';

export class SyncError extends Error {
  constructor(readonly code: SyncErrorCode) {
    super(code);
  }
}

// MARK: Journal key

export function createJournalKey(): Promise<CryptoKey> {
  // Extractable only so that `wrapKey` can wrap it for another device or the recovery code; it is
  // never exported in plain form.
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']) as Promise<CryptoKey>;
}

// MARK: Device keys

export interface DeviceKeys {
  deviceId: string;
  keyPair: CryptoKeyPair;
  /** Raw public key, base64. */
  publicKey: string;
}

/** A new device identity. The private key cannot be exported, only used (IndexedDB can store it). */
export async function createDeviceKeys(): Promise<DeviceKeys> {
  const keyPair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  return { deviceId: crypto.randomUUID(), keyPair, publicKey: toBase64(raw) };
}

async function importPublicKey(base64: string): Promise<CryptoKey> {
  try {
    return await crypto.subtle.importKey('raw', fromBase64(base64), { name: 'ECDH', namedCurve: 'P-256' }, true, []);
  } catch {
    throw new SyncError('invalidFile');
  }
}

async function hkdfWrappingKey(secret: BufferSource, salt: string, info: string): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: encoder.encode(salt), info: encoder.encode(info) },
    material,
    { name: 'AES-KW', length: 256 },
    false,
    ['wrapKey', 'unwrapKey'],
  );
}

async function deviceWrappingKey(
  privateKey: CryptoKey,
  peerPublicKey: string,
  journalId: string,
  recipientId: string,
): Promise<CryptoKey> {
  const peer = await importPublicKey(peerPublicKey);
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, privateKey, 256);
  return hkdfWrappingKey(secret, journalId, `samino-sync/device/v1/${recipientId}`);
}

async function wrap(key: CryptoKey, wrappingKey: CryptoKey): Promise<string> {
  return toBase64(new Uint8Array(await crypto.subtle.wrapKey('raw', key, wrappingKey, 'AES-KW')));
}

async function unwrap(wrapped: string, wrappingKey: CryptoKey, error: SyncErrorCode): Promise<CryptoKey> {
  try {
    return await crypto.subtle.unwrapKey('raw', fromBase64(wrapped), wrappingKey, 'AES-KW', 'AES-GCM', true, [
      'encrypt',
      'decrypt',
    ]);
  } catch {
    // AES-KW has an integrity check: a wrong or swapped key fails here.
    throw new SyncError(error);
  }
}

/** Wraps the journal key for `recipientId` (may be the approver itself). */
export async function wrapForDevice(
  journalKey: CryptoKey,
  approver: DeviceKeys,
  recipientId: string,
  recipientPublicKey: string,
  journalId: string,
): Promise<string> {
  const key = await deviceWrappingKey(approver.keyPair.privateKey, recipientPublicKey, journalId, recipientId);
  return wrap(journalKey, key);
}

/** Opens a journal key wrapped for this device by the device with `approverPublicKey`. */
export async function unwrapForDevice(
  wrapped: string,
  device: DeviceKeys,
  approverPublicKey: string,
  journalId: string,
): Promise<CryptoKey> {
  const key = await deviceWrappingKey(device.keyPair.privateKey, approverPublicKey, journalId, device.deviceId);
  return unwrap(wrapped, key, 'wrongKey');
}

// MARK: Recovery code

/** Crockford Base32 (no I, L, O, U). */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const SECRET_BYTES = 16;
const CODE_LENGTH = 28; // (16 secret bytes + 1 check byte) = 136 bits → 28 characters (4 zero bits)

async function sha256(data: BufferSource): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data));
}

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(buffer >> (bits - 5)) & 31];
      bits -= 5;
    }
    buffer &= (1 << bits) - 1;
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/** Decodes Crockford Base32; returns null for unknown characters or non-zero padding bits. */
export function base32Decode(text: string): Uint8Array<ArrayBuffer> | null {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text) {
    const value = ALPHABET.indexOf(char);
    if (value < 0) return null;
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bytes.push((buffer >> (bits - 8)) & 0xff);
      bits -= 8;
    }
    buffer &= (1 << bits) - 1;
  }
  if (buffer !== 0) return null;
  return new Uint8Array(bytes);
}

/** Groups of four: `K7QF-3MXA-…`. */
function formatCode(raw: string): string {
  return raw.match(/.{1,4}/g)!.join('-');
}

/**
 * A new recovery code: 128 random bits plus one check byte (first byte of SHA-256 of the secret),
 * shown as 28 characters in 7 groups. Fully random, so its wrapped copy cannot be brute-forced.
 */
export async function createRecoveryCode(): Promise<{ code: string; secret: Uint8Array<ArrayBuffer> }> {
  const secret = crypto.getRandomValues(new Uint8Array(SECRET_BYTES));
  const check = (await sha256(secret))[0];
  const bytes = new Uint8Array([...secret, check]);
  return { code: formatCode(base32Encode(bytes)), secret };
}

/** Reads a typed code: case, spaces and dashes don't matter, O/I/L are read as 0/1/1. */
export async function parseRecoveryCode(code: string): Promise<Uint8Array<ArrayBuffer>> {
  const cleaned = code
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  const bytes = cleaned.length === CODE_LENGTH ? base32Decode(cleaned) : null;
  if (!bytes || bytes.length !== SECRET_BYTES + 1) throw new SyncError('invalidRecoveryCode');
  const secret = bytes.slice(0, SECRET_BYTES);
  if ((await sha256(secret))[0] !== bytes[SECRET_BYTES]) throw new SyncError('invalidRecoveryCode');
  return secret;
}

function recoveryWrappingKey(secret: Uint8Array<ArrayBuffer>, journalId: string): Promise<CryptoKey> {
  return hkdfWrappingKey(secret, journalId, 'samino-sync/recovery/v1');
}

export async function wrapForRecovery(
  journalKey: CryptoKey,
  secret: Uint8Array<ArrayBuffer>,
  journalId: string,
): Promise<string> {
  return wrap(journalKey, await recoveryWrappingKey(secret, journalId));
}

export async function unwrapWithRecovery(
  wrapped: string,
  secret: Uint8Array<ArrayBuffer>,
  journalId: string,
): Promise<CryptoKey> {
  return unwrap(wrapped, await recoveryWrappingKey(secret, journalId), 'wrongRecoveryCode');
}

// MARK: Pairing check number

export function randomNonce(): string {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)));
}

/** Commitment of the new device to its key and nonce, published before it sees the approver's nonce. */
export async function pairingCommitment(publicKey: string, nonce: string): Promise<string> {
  return toBase64(await sha256(encoder.encode(`samino-sync/commit/v1\n${publicKey}\n${nonce}`)));
}

/**
 * The 6-digit number both devices show ("482 913"). It covers both public keys and both nonces;
 * because the new device committed to its nonce before seeing the approver's, someone in the middle
 * cannot search for keys that give the same number (1 in a million chance per try).
 */
export async function checkNumber(
  approverPublicKey: string,
  newPublicKey: string,
  approverNonce: string,
  newNonce: string,
): Promise<string> {
  const digest = await sha256(
    encoder.encode(`samino-sync/check/v1\n${approverPublicKey}\n${newPublicKey}\n${approverNonce}\n${newNonce}`),
  );
  const n = ((digest[0] << 24) | (digest[1] << 16) | (digest[2] << 8) | digest[3]) >>> 0;
  const digits = String(n % 1_000_000).padStart(6, '0');
  return `${digits.slice(0, 3)} ${digits.slice(3)}`;
}
