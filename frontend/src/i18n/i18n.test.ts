import { afterEach, describe, expect, it, vi } from 'vitest';

// Unit tests run in Node: give the module the two browser objects it touches.
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
});
vi.stubGlobal('document', { documentElement: { lang: 'tr' } });

const { en } = await import('./en');
const { tr } = await import('./tr');
const { getLocale, labelMap, loadLocale, setLocale, t } = await import('.');
await loadLocale('en');

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('translations', () => {
  afterEach(() => setLocale('tr'));

  it('uses English singular forms only for a count of one', () => {
    setLocale('en');
    expect(t('studio.students', { n: 1 })).toBe('1 student');
    expect(t('studio.students', { n: 2 })).toBe('2 students');
    expect(t('studio.students', { n: 0 })).toBe('0 students');
    setLocale('tr');
    expect(t('studio.students', { n: 1 })).toBe('1 öğrenci');
  });

  it('use the same placeholders in every language', () => {
    for (const key of Object.keys(tr) as (keyof typeof tr)[])
      expect(placeholders(en[key]), key).toEqual(placeholders(tr[key]));
  });

  it('have no empty or untranslated English entries', () => {
    const turkishOnly = /[ğışçöüĞİŞÇÖÜ]/;
    const allowed = new Set(['locale.tr']); // the brand name "İleri" is not translated
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), key).not.toBe('');
      if (!allowed.has(key))
        expect(value.replace(/İleri|İLERİ/g, ''), key).not.toMatch(turkishOnly);
    }
  });

  it('fills placeholders and switches language at runtime', () => {
    expect(t('progress.ofGoal', { goal: 90 })).toBe('/ 90 dk hedef');
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(t('progress.streak', { n: 3 })).toBe('3-day streak');
    expect(localStorage.getItem('ileri.locale')).toBe('en');
  });

  it('keeps enum labels live after a language change', () => {
    const levels = labelMap('level', ['BEGINNER'] as const);
    const turkish = levels.BEGINNER;
    setLocale('en');
    expect(levels.BEGINNER).not.toBe(turkish);
  });
});
