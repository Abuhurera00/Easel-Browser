import { useEffect, useState } from 'react';
import type { ThemeSetting } from '../../shared/ipc';
import { Icon, type IconName } from './Icons';

const NEXT: Record<ThemeSetting, ThemeSetting> = { system: 'light', light: 'dark', dark: 'system' };
const LABEL: Record<ThemeSetting, string> = { system: 'System', light: 'Light', dark: 'Dark' };
const ICON: Record<ThemeSetting, IconName> = { system: 'system', light: 'sun', dark: 'moon' };

/** Cycles System, Light, Dark. Web pages follow it too. */
export function ThemeToggle() {
  const api = window.easel.theme;
  const [theme, setTheme] = useState<ThemeSetting>('system');

  useEffect(() => {
    let active = true;
    void api.get().then((saved) => {
      if (active) setTheme(saved);
    });
    return () => {
      active = false;
    };
  }, [api]);

  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      aria-label={`Theme: ${LABEL[theme]}. Switch to ${LABEL[NEXT[theme]]}`}
      title={`Theme: ${LABEL[theme]}`}
      onClick={() => {
        const next = NEXT[theme];
        setTheme(next);
        api.set(next);
      }}
    >
      <Icon name={ICON[theme]} />
    </button>
  );
}
