'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';

export type ColorSchemePreference = 'light dark' | 'light' | 'dark';

const STORAGE_KEY = 'color-scheme';
const CHANGE_EVENT = 'trips:color-scheme-change';

function readMetaScheme(): ColorSchemePreference {
  if (typeof document === 'undefined') return 'light dark';
  const content = document
    .querySelector('meta[name="color-scheme"]')
    ?.getAttribute('content');
  if (content === 'light' || content === 'dark') return content;
  return 'light dark';
}

function subscribeColorScheme(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    const next: ColorSchemePreference =
      event.newValue === 'light' || event.newValue === 'dark' ? event.newValue : 'light dark';
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', next);
    callback();
  };

  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

export function applyColorScheme(preference: ColorSchemePreference): void {
  if (typeof document === 'undefined') return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute('content', preference);
  }
  try {
    if (preference === 'light dark') {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, preference);
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function ThemeToggle() {
  const preference = useSyncExternalStore<ColorSchemePreference>(
    subscribeColorScheme,
    readMetaScheme,
    () => 'light dark',
  );

  const options: Array<{
    value: ColorSchemePreference;
    label: string;
    icon: typeof Sun;
  }> = [
    { value: 'light', label: 'Light', icon: Sun },
    { value: 'dark', label: 'Dark', icon: Moon },
    { value: 'light dark', label: 'System', icon: Monitor },
  ];

  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center gap-0.5 rounded-full border p-0.5 text-xs"
      style={{
        borderColor: 'var(--border-subtle)',
        backgroundColor: 'var(--bg-elevated)',
      }}
    >
      {options.map(({ value, label, icon: Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            onClick={() => applyColorScheme(value)}
            aria-pressed={active}
            aria-label={`Use ${label.toLowerCase()} theme`}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium transition-colors"
            style={{
              backgroundColor: active ? 'var(--accent)' : 'transparent',
              color: active ? 'var(--accent-contrast)' : 'var(--text-muted)',
            }}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
