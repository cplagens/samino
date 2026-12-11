import { t } from './i18n';
import type { EntryKind } from './model';

const titles: Record<EntryKind, string> = {
  free: 'Note',
  morning: 'Morning check-in',
  evening: 'Evening check-in',
  training: 'Training',
};

const icons: Record<EntryKind, string> = {
  free: 'note',
  morning: 'sunrise',
  evening: 'moon',
  training: 'leaf',
};

export function kindTitle(kind: EntryKind): string {
  return t(titles[kind]);
}

export function kindIcon(kind: EntryKind): string {
  return icons[kind];
}
