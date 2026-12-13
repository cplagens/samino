// Readable, unencrypted text export of the whole journal (Markdown).

import { mood } from './content';
import { formatDay, formatTime, t } from './i18n';
import { kindTitle } from './kinds';
import { groupByDay, plainText, type JournalEntry } from './model';

export function journalToMarkdown(entries: JournalEntry[], exportedAt = new Date()): string {
  const lines: string[] = [`# Samino – ${formatDay(dayOf(exportedAt))}`, ''];
  for (const group of groupByDay(entries)) {
    lines.push(`## ${formatDay(group.day)}`, '');
    for (const entry of group.entries) {
      const entryMood = mood(entry.mood);
      const heading = [formatTime(entry.createdAt), kindTitle(entry.kind)];
      if (entryMood) heading.push(`${entryMood.emoji} ${t(entryMood.title)}`);
      lines.push(`### ${heading.join(' · ')}`, '');
      const text = plainText(entry, t('Yes'), t('No'));
      if (text) lines.push(text, '');
    }
  }
  return lines.join('\n');
}

function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
