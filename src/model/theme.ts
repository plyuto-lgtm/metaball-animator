import { signal, effect } from '@preact/signals';

export type ThemeChoice = 'light' | 'dark' | 'auto';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'mb.theme';

function loadInitial(): ThemeChoice {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'auto') return v;
  } catch {}
  return 'auto';
}

export const themeChoice = signal<ThemeChoice>(loadInitial());

/** Resolves 'auto' against the OS preference. */
export const resolvedTheme = signal<ResolvedTheme>(resolve(themeChoice.value));

function resolve(choice: ThemeChoice): ResolvedTheme {
  if (choice === 'auto') {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    return 'dark';
  }
  return choice;
}

export function setTheme(choice: ThemeChoice): void {
  themeChoice.value = choice;
  try { localStorage.setItem(STORAGE_KEY, choice); } catch {}
}

// Track OS-level changes (only matters when choice === 'auto')
if (typeof window !== 'undefined' && window.matchMedia) {
  const mql = window.matchMedia('(prefers-color-scheme: light)');
  const onChange = () => {
    if (themeChoice.value === 'auto') resolvedTheme.value = resolve('auto');
  };
  // modern browsers
  if (mql.addEventListener) mql.addEventListener('change', onChange);
  else if ((mql as any).addListener) (mql as any).addListener(onChange);
}

// Keep resolvedTheme in sync whenever the choice changes
effect(() => {
  resolvedTheme.value = resolve(themeChoice.value);
});

// Apply data-theme attribute to <html> so CSS can respond
effect(() => {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', resolvedTheme.value);
});
