import { useEffect, useSyncExternalStore } from 'react';
import { Languages, Monitor, Moon, Sun } from 'lucide-react';
import { locales, setLocale, t, useLocale, type Locale } from './i18n';

/** Display theme. "system" follows the operating system and updates when it changes. */
export type ThemeChoice = 'system' | 'light' | 'dark';
const storageKey = 'ileri.theme';
const listeners = new Set<() => void>();
const media =
  typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(storageKey);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* Storage unavailable: follow the system. */
  }
  return 'system';
}
let choice: ThemeChoice = readChoice();

export function resolvedTheme(value: ThemeChoice = choice): 'light' | 'dark' {
  return value === 'system' ? (media?.matches ? 'dark' : 'light') : value;
}
function apply() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#111a16' : '#173e35');
}
export function setThemeChoice(next: ThemeChoice) {
  choice = next;
  try {
    if (next === 'system') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, next);
  } catch {
    /* The choice still applies for this visit. */
  }
  apply();
  listeners.forEach((listener) => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function useThemeChoice() {
  return useSyncExternalStore(
    subscribe,
    () => choice,
    () => choice,
  );
}

const themeIcons = { system: Monitor, light: Sun, dark: Moon } as const;

/** Language and appearance switches shown at the bottom of the sidebar. */
export function DisplaySettings() {
  const theme = useThemeChoice();
  const locale = useLocale();
  useEffect(() => {
    apply();
    if (!media) return;
    const follow = () => {
      if (choice === 'system') apply();
    };
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);
  const ThemeIcon = themeIcons[theme];
  return (
    <div className="display-settings">
      <label>
        <Languages size={16} aria-hidden="true" />
        <select
          aria-label={t('shell.language')}
          value={locale}
          onChange={(e) => setLocale(e.target.value as Locale)}
        >
          {locales.map((value) => (
            <option key={value} value={value}>
              {t(`locale.${value}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        <ThemeIcon size={16} aria-hidden="true" />
        <select
          aria-label={t('shell.theme')}
          value={theme}
          onChange={(e) => setThemeChoice(e.target.value as ThemeChoice)}
        >
          {(['system', 'light', 'dark'] as const).map((value) => (
            <option key={value} value={value}>
              {t(`theme.${value}`)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
