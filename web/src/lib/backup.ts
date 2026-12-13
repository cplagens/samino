// Encrypted backup file (.samino): JSON with the entries, encrypted with AES-GCM (256 bit) under a
// key derived from a passphrase with PBKDF2-SHA-256. Without the passphrase the file is unreadable –
// so it can live in iCloud Drive or any other place. Same plan as the iOS app (ROADMAP step 2.2).

import { ENTRY_KINDS, type EntryKind, type JournalEntry, type PromptAnswer, type TrainingSession } from './model';

export const BACKUP_FORMAT = 'samino-backup';
export const BACKUP_VERSION = 1;
export const DEFAULT_ITERATIONS = 600_000;
export const MIN_PASSPHRASE_LENGTH = 8;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: number;
  createdAt: string;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  data: string;
}

export interface BackupContent {
  entries: JournalEntry[];
  trainingSessions: TrainingSession[];
}

export type BackupErrorCode = 'invalidFile' | 'unsupportedVersion' | 'wrongPassphrase';

export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(code);
  }
}

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBackup(
  content: BackupContent,
  passphrase: string,
  iterations = DEFAULT_ITERATIONS,
): Promise<BackupFile> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, iterations);
  const plain = new TextEncoder().encode(
    JSON.stringify({ schema: 1, entries: content.entries, trainingSessions: content.trainingSessions }),
  );
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: new Date().toISOString(),
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(cipher),
  };
}

/** Reads and checks the outer file structure (no passphrase needed). */
export function parseBackupFile(text: string): BackupFile {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new BackupError('invalidFile');
  }
  if (!isRecord(file) || file.format !== BACKUP_FORMAT) throw new BackupError('invalidFile');
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) throw new BackupError('unsupportedVersion');
  const kdf = file.kdf;
  const cipher = file.cipher;
  if (
    !isRecord(kdf) ||
    kdf.name !== 'PBKDF2' ||
    kdf.hash !== 'SHA-256' ||
    typeof kdf.iterations !== 'number' ||
    kdf.iterations < 1 ||
    typeof kdf.salt !== 'string' ||
    !isRecord(cipher) ||
    cipher.name !== 'AES-GCM' ||
    typeof cipher.iv !== 'string' ||
    typeof file.data !== 'string'
  ) {
    throw new BackupError('invalidFile');
  }
  return file as unknown as BackupFile;
}

export async function decryptBackup(file: BackupFile, passphrase: string): Promise<BackupContent> {
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>;
  try {
    salt = fromBase64(file.kdf.salt);
    iv = fromBase64(file.cipher.iv);
    data = fromBase64(file.data);
  } catch {
    throw new BackupError('invalidFile');
  }
  const key = await deriveKey(passphrase, salt, file.kdf.iterations);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
  } catch {
    // AES-GCM authenticates the data: a wrong passphrase (or a damaged file) fails here.
    throw new BackupError('wrongPassphrase');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new BackupError('invalidFile');
  }
  if (!isRecord(payload) || !Array.isArray(payload.entries)) throw new BackupError('invalidFile');
  const sessions = Array.isArray(payload.trainingSessions) ? payload.trainingSessions : [];
  return {
    entries: payload.entries.map(normalizeEntry).filter((e): e is JournalEntry => e !== null),
    trainingSessions: sessions.map(normalizeSession).filter((s): s is TrainingSession => s !== null),
  };
}

export interface MergeResult {
  entriesToWrite: JournalEntry[];
  sessionsToWrite: TrainingSession[];
  added: number;
  updated: number;
  unchanged: number;
}

/**
 * Restore = merge by id, never a silent overwrite: new entries are added, an existing entry is only
 * replaced when the backup holds a newer version of it (later `updatedAt`). Nothing is deleted.
 */
export function mergeBackup(
  existing: { entries: JournalEntry[]; trainingSessions: TrainingSession[] },
  incoming: BackupContent,
): MergeResult {
  const byId = new Map(existing.entries.map((e) => [e.id, e]));
  const result: MergeResult = { entriesToWrite: [], sessionsToWrite: [], added: 0, updated: 0, unchanged: 0 };
  for (const entry of incoming.entries) {
    const current = byId.get(entry.id);
    if (!current) {
      result.entriesToWrite.push(entry);
      result.added++;
    } else if (entry.updatedAt > current.updatedAt) {
      result.entriesToWrite.push(entry);
      result.updated++;
    } else {
      result.unchanged++;
    }
  }
  const sessionIds = new Set(existing.trainingSessions.map((s) => s.id));
  result.sessionsToWrite = incoming.trainingSessions.filter((s) => !sessionIds.has(s.id));
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

function normalizeAnswer(value: unknown, index: number): PromptAnswer | null {
  if (!isRecord(value)) return null;
  return {
    promptId: str(value.promptId),
    promptText: str(value.promptText),
    order: typeof value.order === 'number' ? value.order : index,
    text: str(value.text),
    checked: typeof value.checked === 'boolean' ? value.checked : null,
  };
}

/** Accepts only well-formed entries; unknown fields are dropped. */
export function normalizeEntry(value: unknown): JournalEntry | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id || !isDate(value.createdAt)) return null;
  const kind = ENTRY_KINDS.includes(value.kind as EntryKind) ? (value.kind as EntryKind) : 'free';
  const mood = typeof value.mood === 'number' && value.mood >= 1 && value.mood <= 5 ? Math.round(value.mood) : null;
  const answers = Array.isArray(value.answers)
    ? value.answers.map(normalizeAnswer).filter((a): a is PromptAnswer => a !== null)
    : [];
  return {
    id: value.id,
    createdAt: value.createdAt,
    updatedAt: isDate(value.updatedAt) ? value.updatedAt : value.createdAt,
    kind,
    title: str(value.title),
    body: str(value.body),
    mood,
    isFavorite: value.isFavorite === true,
    answers,
  };
}

export function normalizeSession(value: unknown): TrainingSession | null {
  if (!isRecord(value) || typeof value.id !== 'string' || !isDate(value.completedAt)) return null;
  return {
    id: value.id,
    trainingId: str(value.trainingId),
    exerciseId: str(value.exerciseId),
    completedAt: value.completedAt,
    note: str(value.note),
  };
}
