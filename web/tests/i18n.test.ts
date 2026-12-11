import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECK_INS, HOTLINES_DE, MOODS, TRAININGS } from '../src/lib/content';
import { de, setLang, t } from '../src/lib/i18n';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : /\.(ts|svelte)$/.test(name) ? [path] : [];
  });
}

/** Every literal key passed to t('…') in the app's source. */
function literalKeys(): string[] {
  const keys = new Set<string>();
  for (const file of sourceFiles('src')) {
    const code = readFileSync(file, 'utf8');
    // t('…') or t("…"), also when the string spans the call's first argument over several lines.
    for (const match of code.matchAll(/\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/gs)) {
      keys.add(match[2].replace(/\\(['"\\])/g, '$1'));
    }
  }
  return [...keys];
}

function contentKeys(): string[] {
  return [
    ...CHECK_INS.flatMap((c) => [c.intro, ...c.sections.flatMap((s) => [s.title, ...s.prompts.map((p) => p.text)])]),
    ...TRAININGS.flatMap((tr) => [tr.title, tr.summary, ...tr.exercises.flatMap((e) => [e.title, e.instructions])]),
    ...MOODS.map((m) => m.title),
    ...HOTLINES_DE.flatMap((h) => [h.name, h.detail]),
    'Note',
    'Morning check-in',
    'Evening check-in',
    'Training',
  ];
}

describe('German translation', () => {
  it('covers every string used in the code', () => {
    const missing = literalKeys().filter((key) => !(key in de));
    expect(missing).toEqual([]);
  });

  it('covers all content (prompts, trainings, moods, crisis lines)', () => {
    const missing = contentKeys().filter((key) => !(key in de));
    expect(missing).toEqual([]);
  });

  it('has no unused translations', () => {
    const used = new Set([...literalKeys(), ...contentKeys()]);
    expect(Object.keys(de).filter((key) => !used.has(key))).toEqual([]);
  });

  it('fills placeholders', () => {
    setLang('de');
    expect(t('Done {n}×', { n: 3 })).toBe('3× gemacht');
    setLang('en');
    expect(t('Done {n}×', { n: 3 })).toBe('Done 3×');
  });
});
