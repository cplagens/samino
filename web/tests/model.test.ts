import { describe, expect, it } from 'vitest';
import { checkInTemplate, suggestedCheckIn } from '../src/lib/content';
import { createEntry, dayKey, groupByDay, hasContent, matchesSearch, plainText, searchText } from '../src/lib/model';
import { parseRoute } from '../src/lib/router.svelte';

describe('model', () => {
  it('groups by local day, newest first', () => {
    const at = (y: number, m: number, d: number, h: number) => new Date(y, m - 1, d, h).toISOString();
    const entries = [
      createEntry({ id: 'a', createdAt: at(2026, 12, 10, 9) }),
      createEntry({ id: 'b', createdAt: at(2026, 12, 11, 8) }),
      createEntry({ id: 'c', createdAt: at(2026, 12, 11, 21) }),
    ];
    const groups = groupByDay(entries);
    expect(groups.map((g) => g.day)).toEqual(['2026-12-11', '2026-12-10']);
    expect(groups[0].entries.map((e) => e.id)).toEqual(['c', 'b']);
    expect(dayKey(at(2026, 1, 5, 23))).toBe('2026-01-05');
  });

  it('builds search text from title, body and answers', () => {
    const entry = createEntry({
      title: 'Wald',
      body: 'Spaziergang',
      answers: [{ promptId: 'p', promptText: 'Frage', order: 0, text: 'Sonne', checked: null }],
    });
    expect(searchText(entry)).toBe('wald\nspaziergang\nsonne');
  });

  it('searches words and dates', () => {
    const entry = createEntry({ body: 'Spaziergang in der Sonne', createdAt: new Date(2026, 11, 13, 20).toISOString() });
    const hit = (query: string) => matchesSearch(entry, query.toLowerCase().split(/\s+/).filter(Boolean));
    expect(hit('sonne spazier')).toBe(true);
    expect(hit('sonne regen')).toBe(false);
    for (const q of ['2026', '2026-12', '2026-12-13', '13.12.', '13.12.2026', 'Dezember', 'dez', 'December', 'Sonntag', 'sunday'])
      expect(hit(q), q).toBe(true);
    for (const q of ['2025', '2026-11', '14.12.', 'November', 'Montag', '12', 'mo'])
      expect(hit(q), q).toBe(false);
    expect(hit('Dezember Sonne')).toBe(true);
    const early = createEntry({ createdAt: new Date(2026, 0, 3, 9).toISOString() });
    expect(matchesSearch(early, ['3.1.2026'])).toBe(true);
    expect(matchesSearch(early, ['03.01.'])).toBe(true);
  });

  it('renders plain text with yes/no answers in order', () => {
    const entry = createEntry({
      body: 'Notiz',
      answers: [
        { promptId: 'b', promptText: 'Bin ich sicher?', order: 1, text: '', checked: true },
        { promptId: 'a', promptText: 'Worauf freue ich mich?', order: 0, text: 'Abendessen', checked: null },
      ],
    });
    expect(plainText(entry, 'Ja', 'Nein')).toBe('Worauf freue ich mich?\nAbendessen\n\nBin ich sicher?: Ja\n\nNotiz');
  });

  it('knows when an entry is empty', () => {
    expect(hasContent(createEntry())).toBe(false);
    expect(hasContent(createEntry({ mood: 2 }))).toBe(true);
    expect(hasContent(createEntry({ body: '  ' }))).toBe(false);
  });
});

describe('content', () => {
  it('suggests the morning check-in before 15:00', () => {
    expect(suggestedCheckIn(new Date(2026, 11, 11, 7))).toBe('morning');
    expect(suggestedCheckIn(new Date(2026, 11, 11, 15))).toBe('evening');
  });

  it('keeps the stable prompt ids', () => {
    const ids = ['morning', 'evening'].flatMap((k) => checkInTemplate(k)!.sections.flatMap((s) => s.prompts.map((p) => p.id)));
    expect(ids).toEqual([
      'morning.lookForward',
      'morning.grateful',
      'safety.food',
      'safety.place',
      'safety.sleep',
      'safety.pain',
      'evening.wentWell',
      'evening.proud',
      'evening.didWell',
      'evening.great',
    ]);
  });
});

describe('router', () => {
  it('parses hash routes', () => {
    expect(parseRoute('')).toEqual({ name: 'today' });
    expect(parseRoute('#/journal')).toEqual({ name: 'journal' });
    expect(parseRoute('#/entry/abc')).toEqual({ name: 'entry', id: 'abc' });
    expect(parseRoute('#/new/safety.safePlace')).toEqual({ name: 'new', exercise: 'safety.safePlace' });
    expect(parseRoute('#/checkin/morning')).toEqual({ name: 'checkin', kind: 'morning' });
    expect(parseRoute('#/trainings/safety')).toEqual({ name: 'training', id: 'safety' });
    expect(parseRoute('#/nonsense')).toEqual({ name: 'today' });
  });
});
