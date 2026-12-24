/**
 * Theme pack metadata shared by settings and Appearance.
 * Raw palette values live only in shared/tokens.css.
 */
export const THEME_PACKS = [
  { id: 'graphite', label: 'Graphite', main: true },
  { id: 'nord', label: 'Nord', main: true },
  { id: 'catppuccin', label: 'Catppuccin', main: true },
  { id: 'dracula', label: 'Dracula', main: true },
  { id: 'tokyo-night', label: 'Tokyo Night', main: true },
  { id: 'gruvbox', label: 'Gruvbox', main: true },
  { id: 'rose-pine', label: 'Rose Pine', main: true },
  { id: 'solarized', label: 'Solarized', main: true },
  { id: 'one-dark', label: 'One Dark', main: false },
  { id: 'monokai', label: 'Monokai', main: false },
  { id: 'everforest', label: 'Everforest', main: false },
  { id: 'kanagawa', label: 'Kanagawa', main: false },
  { id: 'ayu', label: 'Ayu', main: false },
  { id: 'night-owl', label: 'Night Owl', main: false },
  { id: 'github', label: 'GitHub', main: false },
  { id: 'palenight', label: 'Palenight', main: false },
  { id: 'synthwave', label: 'Synthwave', main: false },
  { id: 'cobalt', label: 'Cobalt', main: false },
  { id: 'midnight', label: 'Midnight', main: false },
  { id: 'paper', label: 'Paper', main: false },
  { id: 'forest', label: 'Forest', main: false },
  { id: 'ocean', label: 'Ocean', main: false },
  { id: 'sunset', label: 'Sunset', main: false },
  { id: 'sakura', label: 'Sakura', main: false },
  { id: 'lavender', label: 'Lavender', main: false },
  { id: 'mint', label: 'Mint', main: false },
  { id: 'coffee', label: 'Coffee', main: false },
  { id: 'slate', label: 'Slate', main: false },
  { id: 'amber', label: 'Amber', main: false },
  { id: 'high-contrast', label: 'High Contrast', main: false },
  { id: 'dynamic', label: 'Dynamic', main: false },
] as const;

export type ThemePack = (typeof THEME_PACKS)[number];
export type ThemeId = ThemePack['id'];

export const DEFAULT_THEME: ThemeId = 'graphite';
export const MAIN_THEMES: readonly ThemePack[] = THEME_PACKS.filter((pack) => pack.main);
export const ALL_THEMES: readonly ThemePack[] = THEME_PACKS;

const THEME_IDS = new Set<string>(THEME_PACKS.map((pack) => pack.id));

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && THEME_IDS.has(value);
}

export function themeLabel(id: ThemeId): string {
  return THEME_PACKS.find((pack) => pack.id === id)?.label ?? id;
}
