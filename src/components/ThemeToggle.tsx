'use client';

import { Moon, Sun } from 'lucide-react';

const THEME_STORAGE_KEY = 'meeting-summary-theme';

export function ThemeToggle() {
  function handleToggle() {
    const root = document.documentElement;
    const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = nextTheme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Переключить тему оформления"
      title="Сменить тему"
      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <Moon className="theme-icon-light h-3.5 w-3.5" aria-hidden="true" />
      <Sun className="theme-icon-dark h-3.5 w-3.5" aria-hidden="true" />
    </button>
  );
}
