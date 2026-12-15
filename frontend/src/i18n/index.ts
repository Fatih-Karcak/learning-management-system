import { useSyncExternalStore } from 'react';
import { tr, type MessageKey } from './tr';

/**
 * Small dependency-free translation layer.
 *
 * Turkish (`tr.ts`) is the source dictionary; every other language must provide every key, which
 * the compiler enforces through `Record<MessageKey, string>`. Text is looked up when rendered, and
 * the root re-mounts on a language change, so plain `t()` calls stay correct without wiring a hook
 * into every component.
 */
export type Locale = 'tr' | 'en';
export type { MessageKey };
export const locales: Locale[] = ['tr', 'en'];
/**
 * Turkish is bundled (it is the default and the fallback for every key); other languages are
 * separate chunks fetched only when chosen, so a Turkish visitor never downloads English text.
 */
const dictionaries: Partial<Record<Locale, Record<MessageKey, string>>> = { tr };
let enSingular: Partial<Record<MessageKey, string>> = {};
const loading = new Map<Locale, Promise<void>>();

/** Loads a language's dictionary once; resolves when t() can use it. */
export function loadLocale(locale: Locale): Promise<void> {
  if (dictionaries[locale]) return Promise.resolve();
  let pending = loading.get(locale);
  if (!pending) {
    pending = import('./en').then((m) => {
      dictionaries.en = m.en;
      enSingular = m.enSingular;
    });
    pending.catch(() => loading.delete(locale));
    loading.set(locale, pending);
  }
  return pending;
}
const storageKey = 'ileri.locale';
const listeners = new Set<() => void>();

function initialLocale(): Locale {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'tr' || saved === 'en') return saved;
  } catch {
    /* Storage can be unavailable (private mode); fall back to the product language. */
  }
  return 'tr';
}
let current: Locale = 'tr';
const preferred = initialLocale();
/** Resolves once the visitor's saved language can be shown; render after it. */
export const localeReady: Promise<void> =
  preferred === 'tr' ? Promise.resolve() : setLocale(preferred).catch(() => undefined);
if (typeof document !== 'undefined') document.documentElement.lang = current;

export function getLocale(): Locale {
  return current;
}
/**
 * Switches the language. A language that is not loaded yet is fetched first; the switch (and the
 * re-render it triggers) happens once its text is available, so nothing renders half-translated.
 */
export function setLocale(next: Locale): Promise<void> {
  if (next === current) return Promise.resolve();
  if (!dictionaries[next]) return loadLocale(next).then(() => setLocale(next));
  current = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    /* The choice still applies for this visit. */
  }
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
  return Promise.resolve();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, getLocale, getLocale);
}

/** BCP 47 tag for Intl formatting of dates, numbers and currency. */
export function intlLocale(locale: Locale = current) {
  return locale === 'tr' ? 'tr-TR' : 'en-GB';
}

/** Whether a (computed) key exists, so callers can fall back instead of showing the raw key. */
export function hasMessage(key: string): key is MessageKey {
  return key in tr;
}

export function t(key: MessageKey, params?: Record<string, string | number>): string {
  // English needs a singular form for "{n} …" texts; Turkish uses the same form after a number.
  const singular =
    current === 'en' && params && String(params.n) === '1' ? enSingular[key] : undefined;
  const template = singular ?? dictionaries[current]?.[key] ?? tr[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in params ? String(params[name]) : match,
  );
}

/**
 * A label map whose values follow the current language, e.g. `levels.BEGINNER`. Unknown codes
 * return undefined so callers can fall back to the raw value.
 */
export function labelMap<K extends string>(prefix: string, codes: readonly K[]): Record<K, string> {
  const map = {} as Record<K, string>;
  for (const code of codes)
    Object.defineProperty(map, code, {
      enumerable: true,
      get: () => t(`${prefix}.${code}` as MessageKey),
    });
  return map;
}
