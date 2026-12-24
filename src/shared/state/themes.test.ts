import { afterEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS, storage } from './storage';
import {
  DEFAULT_THEME,
  MAIN_THEMES,
  THEME_PACKS,
  isThemeId,
  themeLabel,
} from './themes';
import { getSettingsSnapshot, setTheme, updateSettings } from './settings';

afterEach(() => {
  updateSettings({ mode: 'auto', theme: DEFAULT_THEME, textSize: 'default', reduceMotion: false });
  storage.remove(STORAGE_KEYS.settings);
});

describe('theme metadata', () => {
  it('defines 31 unique packs with the eight main packs first', () => {
    expect(THEME_PACKS).toHaveLength(31);
    expect(new Set(THEME_PACKS.map((pack) => pack.id)).size).toBe(31);
    expect(MAIN_THEMES.map((pack) => pack.label)).toEqual([
      'Graphite',
      'Nord',
      'Catppuccin',
      'Dracula',
      'Tokyo Night',
      'Gruvbox',
      'Rose Pine',
      'Solarized',
    ]);
    expect(themeLabel('high-contrast')).toBe('High Contrast');
    expect(isThemeId('graphite')).toBe(true);
    expect(isThemeId('nord')).toBe(true);
    expect(isThemeId('not-a-theme')).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });
});

describe('theme selection', () => {
  it('applies data-theme, persists the selected pack, and ignores unknown values', () => {
    setTheme('rose-pine');
    expect(getSettingsSnapshot().theme).toBe('rose-pine');
    expect(document.documentElement.dataset.theme).toBe('rose-pine');
    expect(storage.readJson<{ theme?: string }>(STORAGE_KEYS.settings, {}).theme).toBe('rose-pine');

    setTheme('bogus' as never);
    expect(getSettingsSnapshot().theme).toBe('rose-pine');
  });
});
