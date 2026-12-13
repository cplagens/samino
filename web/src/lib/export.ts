// Readable, unencrypted text export of the whole journal (Markdown). With attachments it is a ZIP:
// the Markdown file plus an `attachments/` folder that the text links to.

import { isImage, type Attachment } from './attachments';
import { mood } from './content';
import { formatDay, formatTime, t } from './i18n';
import { kindTitle } from './kinds';
import { groupByDay, plainText, type JournalEntry } from './model';
import { createZip } from './zip';

/** An attachment as it appears in the export: shown name and path inside the ZIP. */
export interface ExportedFile {
  name: string;
  path: string;
  image: boolean;
}

/** Path of an attachment inside the export ZIP: unique (id prefix), no spaces or slashes. */
export function attachmentPath(a: Pick<Attachment, 'id' | 'name'>): string {
  const safe = a.name.replace(/[\\/:*?"<>|\s#%()[\]]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
  return `attachments/${a.id.slice(0, 8)}-${safe}`;
}

export function journalToMarkdown(
  entries: JournalEntry[],
  exportedAt = new Date(),
  files: Map<string, ExportedFile[]> = new Map(),
): string {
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
      const entryFiles = files.get(entry.id) ?? [];
      for (const file of entryFiles) lines.push(`${file.image ? '!' : ''}[${escapeLabel(file.name)}](${file.path})`);
      if (entryFiles.length) lines.push('');
    }
  }
  return lines.join('\n');
}

function dayOf(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const escapeLabel = (text: string) => text.replace(/([\\[\]])/g, '\\$1');

/**
 * The export file: Markdown alone, or a ZIP with the Markdown and the attachments of the exported
 * entries (`attachments` is read one at a time).
 */
export async function exportJournal(
  entries: JournalEntry[],
  attachments: AsyncIterable<Attachment>,
  exportedAt = new Date(),
): Promise<File> {
  const stamp = dayOf(exportedAt);
  const entryIds = new Set(entries.map((e) => e.id));
  const included: Attachment[] = [];
  for await (const a of attachments) if (entryIds.has(a.entryId)) included.push(a);
  included.sort((a, b) => a.created.localeCompare(b.created));

  const files = new Map<string, ExportedFile[]>();
  for (const a of included) {
    files.set(a.entryId, [...(files.get(a.entryId) ?? []), { name: a.name, path: attachmentPath(a), image: isImage(a) }]);
  }
  const markdown = journalToMarkdown(entries, exportedAt, files);
  if (included.length === 0) return new File([markdown], `Samino-${stamp}.md`, { type: 'text/markdown' });

  const archive = createZip([
    { path: `Samino-${stamp}.md`, data: new TextEncoder().encode(markdown), modified: exportedAt },
    ...included.map((a) => ({ path: attachmentPath(a), data: new Uint8Array(a.data), modified: new Date(a.created) })),
  ]);
  return new File([archive], `Samino-${stamp}.zip`, { type: 'application/zip' });
}
