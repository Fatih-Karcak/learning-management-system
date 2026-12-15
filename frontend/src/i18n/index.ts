import { useSyncExternalStore } from 'react';
import { en, enSingular } from './en';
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
const dictionaries: Record<Locale, Record<MessageKey, string>> = { tr, en };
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
let current: Locale = initialLocale();
if (typeof document !== 'undefined') document.documentElement.lang = current;

export function getLocale(): Locale {
  return current;
}
export function setLocale(next: Locale) {
  if (next === current) return;
  current = next;
  try {
    localStorage.setItem(storageKey, next);
  } catch {
    /* The choice still applies for this visit. */
  }
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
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
  const template = singular ?? dictionaries[current][key] ?? tr[key] ?? key;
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
