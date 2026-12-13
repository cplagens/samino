import { describe, expect, it } from 'vitest';
import {
  BackupError,
  decryptBackup,
  encryptBackup,
  fromBase64,
  mergeBackup,
  normalizeEntry,
  parseBackupFile,
  toBase64,
} from '../src/lib/backup';
import { createEntry, type JournalEntry } from '../src/lib/model';

// Fewer PBKDF2 rounds keep the tests fast; the format stores the count, so decryption uses it too.
const ROUNDS = 1_000;

const sampleEntries = (): JournalEntry[] => [
  createEntry({ title: 'Erster Eintrag', body: 'Heute war ein guter Tag 🌞', mood: 4 }),
  createEntry({
    kind: 'morning',
    answers: [
      { promptId: 'morning.grateful', promptText: 'Wofür kann ich dankbar sein?', order: 0, text: 'Kaffee', checked: null },
      { promptId: 'safety.food', promptText: 'Habe ich genug zu essen?', order: 1, text: '', checked: true },
    ],
  }),
];

async function expectCode(promise: Promise<unknown>, code: string) {
  await expect(promise).rejects.toBeInstanceOf(BackupError);
  await promise.catch((error: BackupError) => expect(error.code).toBe(code));
}

describe('backup encryption', () => {
  it('round-trips entries and training sessions', async () => {
    const entries = sampleEntries();
    const sessions = [{ id: 's1', trainingId: 'safety', exerciseId: 'safety.safePlace', completedAt: new Date().toISOString(), note: '' }];
    const file = await encryptBackup({ entries, trainingSessions: sessions }, 'korrekt-pferd', ROUNDS);
    const parsed = parseBackupFile(JSON.stringify(file));
    const content = await decryptBackup(parsed, 'korrekt-pferd');
    expect(content.entries).toEqual(entries);
    expect(content.trainingSessions).toEqual(sessions);
  });

  it('does not contain the plain text', async () => {
    const file = await encryptBackup({ entries: sampleEntries(), trainingSessions: [] }, 'korrekt-pferd', ROUNDS);
    const text = JSON.stringify(file);
    expect(text).not.toContain('Erster Eintrag');
    expect(text).not.toContain('Kaffee');
  });

  it('uses a fresh salt and IV every time', async () => {
    const a = await encryptBackup({ entries: [], trainingSessions: [] }, 'korrekt-pferd', ROUNDS);
    const b = await encryptBackup({ entries: [], trainingSessions: [] }, 'korrekt-pferd', ROUNDS);
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
  });

  it('rejects a wrong passphrase', async () => {
    const file = await encryptBackup({ entries: sampleEntries(), trainingSessions: [] }, 'korrekt-pferd', ROUNDS);
    await expectCode(decryptBackup(file, 'falsch-pferd'), 'wrongPassphrase');
  });

  it('rejects a tampered file', async () => {
    const file = await encryptBackup({ entries: sampleEntries(), trainingSessions: [] }, 'korrekt-pferd', ROUNDS);
    const data = fromBase64(file.data);
    data[5] ^= 0xff;
    await expectCode(decryptBackup({ ...file, data: toBase64(data) }, 'korrekt-pferd'), 'wrongPassphrase');
  });

  it('rejects files that are not Samino backups', () => {
    expect(() => parseBackupFile('not json')).toThrowError(BackupError);
    expect(() => parseBackupFile('{"format":"other"}')).toThrowError(BackupError);
    expect(() => parseBackupFile('[]')).toThrowError(BackupError);
  });

  it('rejects backups from a newer version', async () => {
    const file = await encryptBackup({ entries: [], trainingSessions: [] }, 'korrekt-pferd', ROUNDS);
    try {
      parseBackupFile(JSON.stringify({ ...file, version: 99 }));
      expect.unreachable();
    } catch (error) {
      expect((error as BackupError).code).toBe('unsupportedVersion');
    }
  });

  it('base64 handles large data', () => {
    const bytes = new Uint8Array(200_000).map((_, i) => i % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });
});

describe('normalizeEntry', () => {
  it('drops malformed entries and unknown fields', () => {
    expect(normalizeEntry(null)).toBeNull();
    expect(normalizeEntry({ id: 'x' })).toBeNull();
    expect(normalizeEntry({ id: 'x', createdAt: 'gestern' })).toBeNull();
    const entry = normalizeEntry({ id: 'x', createdAt: '2026-12-01T08:00:00.000Z', kind: 'weird', mood: 9, evil: true });
    expect(entry).toMatchObject({ id: 'x', kind: 'free', mood: null, answers: [], updatedAt: '2026-12-01T08:00:00.000Z' });
    expect(entry).not.toHaveProperty('evil');
  });
});

describe('mergeBackup', () => {
  it('adds new entries, updates only newer versions and never deletes', () => {
    const keep = createEntry({ id: 'keep', body: 'nur auf dem Gerät', updatedAt: '2026-12-01T10:00:00.000Z' });
    const older = createEntry({ id: 'same', body: 'alt', updatedAt: '2026-12-01T10:00:00.000Z' });
    const newer = { ...older, body: 'neu', updatedAt: '2026-12-02T10:00:00.000Z' };
    const localNewer = createEntry({ id: 'local', body: 'lokal neuer', updatedAt: '2026-12-05T10:00:00.000Z' });
    const backupOlder = { ...localNewer, body: 'Backup älter', updatedAt: '2026-12-04T10:00:00.000Z' };
    const added = createEntry({ id: 'added', body: 'nur in der Sicherung' });

    const result = mergeBackup(
      { entries: [keep, older, localNewer], trainingSessions: [] },
      { entries: [newer, backupOlder, added], trainingSessions: [] },
    );

    expect(result.added).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.unchanged).toBe(1);
    expect(result.entriesToWrite.map((e) => e.id).sort()).toEqual(['added', 'same']);
    expect(result.entriesToWrite.find((e) => e.id === 'same')?.body).toBe('neu');
  });

  it('adds only unknown training sessions', () => {
    const s = (id: string) => ({ id, trainingId: 't', exerciseId: 'e', completedAt: '2026-12-01T10:00:00.000Z', note: '' });
    const result = mergeBackup({ entries: [], trainingSessions: [s('a')] }, { entries: [], trainingSessions: [s('a'), s('b')] });
    expect(result.sessionsToWrite.map((x) => x.id)).toEqual(['b']);
  });
});
