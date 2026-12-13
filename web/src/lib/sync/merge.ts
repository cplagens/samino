// What sync exchanges: one item per cloud file. An entry, a training session, or a tombstone for a
// deleted entry. The merge rule is the restore rule extended by deletes: the newer version wins;
// all devices decide the same way, so they converge whatever order they sync in.

import { normalizeEntry, normalizeSession } from '../backup';
import type { JournalEntry, TrainingSession } from '../model';

export type SyncItem =
  | { kind: 'entry'; entry: JournalEntry }
  | { kind: 'session'; session: TrainingSession }
  | { kind: 'tombstone'; id: string; deletedAt: string };

export function itemId(item: SyncItem): string {
  switch (item.kind) {
    case 'entry':
      return item.entry.id;
    case 'session':
      return item.session.id;
    case 'tombstone':
      return item.id;
  }
}

/** Cloud file name. An entry and its tombstone share one file, so a delete replaces the entry. */
export function fileName(item: SyncItem): string {
  return `${item.kind === 'session' ? 'sessions' : 'entries'}/${itemId(item)}`;
}

/** The moment this version was made – what "newer" means. */
export function itemStamp(item: SyncItem): string {
  switch (item.kind) {
    case 'entry':
      return item.entry.updatedAt;
    case 'session':
      return item.session.completedAt;
    case 'tombstone':
      return item.deletedAt;
  }
}

/**
 * Does `a` replace `b`? Later stamp wins. On an exact tie an entry beats a tombstone (never lose a
 * diary), otherwise the larger JSON wins – arbitrary, but the same on every device.
 */
export function replaces(a: SyncItem, b: SyncItem): boolean {
  const sa = itemStamp(a);
  const sb = itemStamp(b);
  if (sa !== sb) return sa > sb;
  if (a.kind !== b.kind) return a.kind === 'entry';
  return JSON.stringify(a) > JSON.stringify(b);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/** Checks a decrypted item and that it belongs to `name`; unknown fields are dropped. */
export function normalizeItem(value: unknown, name: string): SyncItem | null {
  if (!isRecord(value)) return null;
  let item: SyncItem | null = null;
  if (value.kind === 'entry') {
    const entry = normalizeEntry(value.entry);
    item = entry && { kind: 'entry', entry };
  } else if (value.kind === 'session') {
    const session = normalizeSession(value.session);
    item = session && { kind: 'session', session };
  } else if (value.kind === 'tombstone' && typeof value.id === 'string' && value.id && isDate(value.deletedAt)) {
    item = { kind: 'tombstone', id: value.id, deletedAt: value.deletedAt };
  }
  return item && fileName(item) === name ? item : null;
}
