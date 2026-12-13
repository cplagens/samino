// Data model. Dates are ISO-8601 strings, ids are UUID strings.

export type EntryKind = 'free' | 'morning' | 'evening' | 'training';

export const ENTRY_KINDS: EntryKind[] = ['free', 'morning', 'evening', 'training'];

/** The answer to one prompt of a check-in. */
export interface PromptAnswer {
  /** Stable id of the prompt (see content.ts) – never shown, never renamed. */
  promptId: string;
  /** The prompt as it was shown when answering, so old entries stay readable if a template changes. */
  promptText: string;
  order: number;
  text: string;
  /** For yes/no prompts (safety needs); null for free-text prompts. */
  checked: boolean | null;
}

/** One journal entry: free text, a check-in (with prompt answers) or a training note. */
export interface JournalEntry {
  id: string;
  /** The moment shown to the user; editable (an entry can be written for an earlier moment). */
  createdAt: string;
  updatedAt: string;
  kind: EntryKind;
  title: string;
  body: string;
  /** 1 (very low) … 5 (very good), null = not given. */
  mood: number | null;
  isFavorite: boolean;
  answers: PromptAnswer[];
}

/** One completed exercise of a training programme (progress tracking). */
export interface TrainingSession {
  id: string;
  trainingId: string;
  exerciseId: string;
  completedAt: string;
  note: string;
}

export function newId(): string {
  return crypto.randomUUID();
}

export function nowISO(): string {
  return new Date().toISOString();
}

export function createEntry(fields: Partial<JournalEntry> = {}): JournalEntry {
  const now = nowISO();
  return {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    kind: 'free',
    title: '',
    body: '',
    mood: null,
    isFavorite: false,
    answers: [],
    ...fields,
  };
}

/** Lower-cased text of title, body and answers – what the search runs on. */
export function searchText(entry: JournalEntry): string {
  return [entry.title, entry.body, ...entry.answers.map((a) => a.text)]
    .filter((part) => part.length > 0)
    .join('\n')
    .toLowerCase();
}

const DATE_LOCALES = ['en-GB', 'de-DE'];

/**
 * The entry's local date as searchable words: ISO (2026-12-13), day.month.year with and without
 * leading zeros (13.12.2026, 3.1.2026 / 03.01.2026), year, and month and weekday names in English
 * and German.
 */
export function dateWords(iso: string): { numbers: string[]; names: string[] } {
  const d = new Date(iso);
  const day = d.getDate();
  const month = d.getMonth() + 1;
  const year = d.getFullYear();
  const pad = (n: number) => String(n).padStart(2, '0');
  const numbers = [dayKey(iso), `${day}.${month}.${year}`, `${pad(day)}.${pad(month)}.${year}`];
  const names = DATE_LOCALES.flatMap((locale) => [
    new Intl.DateTimeFormat(locale, { month: 'long' }).format(d).toLowerCase(),
    new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(d).toLowerCase(),
  ]);
  return { numbers, names };
}

/**
 * Does one lower-cased search term match the entry's date? Dates: a year (2026), ISO prefixes
 * (2026-12, 2026-12-13), day.month (13.12., 13.12.2026); names: month or weekday, from 3 letters
 * (dez, december, montag). Bare short numbers ("12") only match text.
 */
export function matchesDate(term: string, words: { numbers: string[]; names: string[] }): boolean {
  if (/^\d{4}$/.test(term)) return words.numbers[0].startsWith(term);
  if (/^\d[\d.-]*[.-][\d.-]*$/.test(term)) return words.numbers.some((n) => n.startsWith(term));
  if (/^\p{L}{3,}$/u.test(term)) return words.names.some((n) => n.startsWith(term));
  return false;
}

/** Every term is found in the entry's text or matches its date (see `matchesDate`). */
export function matchesSearch(entry: JournalEntry, terms: string[]): boolean {
  const text = searchText(entry);
  let words: ReturnType<typeof dateWords> | undefined;
  return terms.every((term) => {
    if (text.includes(term)) return true;
    words ??= dateWords(entry.createdAt);
    return matchesDate(term, words);
  });
}

/** Answers in the order they were asked. */
export function sortedAnswers(entry: JournalEntry): PromptAnswer[] {
  return [...entry.answers].sort((a, b) => a.order - b.order);
}

/**
 * Plain text for read-aloud, sharing and the text export.
 * `yes`/`no` are passed in so this stays independent of the UI language.
 */
export function plainText(entry: JournalEntry, yes: string, no: string): string {
  const lines: string[] = [];
  if (entry.title) lines.push(entry.title);
  for (const answer of sortedAnswers(entry)) {
    if (answer.checked !== null) {
      lines.push(`${answer.promptText}: ${answer.checked ? yes : no}`);
    } else if (answer.text) {
      lines.push(`${answer.promptText}\n${answer.text}`);
    }
  }
  if (entry.body) lines.push(entry.body);
  return lines.join('\n\n');
}

/** Local calendar day (YYYY-MM-DD) of an ISO timestamp – the key entries are grouped by. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Entries newest first, grouped by local day (newest day first). */
export function groupByDay(entries: JournalEntry[]): { day: string; entries: JournalEntry[] }[] {
  const sorted = [...entries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const groups: { day: string; entries: JournalEntry[] }[] = [];
  for (const entry of sorted) {
    const day = dayKey(entry.createdAt);
    const last = groups.at(-1);
    if (last && last.day === day) last.entries.push(entry);
    else groups.push({ day, entries: [entry] });
  }
  return groups;
}

/** Does the entry contain anything worth keeping? */
export function hasContent(entry: JournalEntry): boolean {
  return (
    entry.title.trim() !== '' ||
    entry.body.trim() !== '' ||
    entry.mood !== null ||
    entry.answers.some((a) => a.text.trim() !== '' || a.checked !== null)
  );
}
