import { describe, expect, it } from 'vitest';
import { fromBase64, mergeBackup, normalizeEntry, toBase64 } from '../src/lib/backup';
import { createEntry } from '../src/lib/model';

describe('base64', () => {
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
