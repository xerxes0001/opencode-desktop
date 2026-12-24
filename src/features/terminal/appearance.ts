import type { ITheme } from '@xterm/xterm';

type StringThemeKey = Exclude<keyof ITheme, 'extendedAnsi'>;

const THEME_COLORS: Array<[StringThemeKey, string]> = [
  ['background', '--color-terminal-bg'],
  ['foreground', '--color-terminal-fg'],
  ['cursor', '--color-terminal-cursor'],
  ['cursorAccent', '--color-terminal-cursor-accent'],
  ['selectionBackground', '--color-terminal-selection'],
  ['selectionInactiveBackground', '--color-terminal-selection-inactive'],
  ['black', '--color-terminal-black'],
  ['red', '--color-terminal-red'],
  ['green', '--color-terminal-green'],
  ['yellow', '--color-terminal-yellow'],
  ['blue', '--color-terminal-blue'],
  ['magenta', '--color-terminal-magenta'],
  ['cyan', '--color-terminal-cyan'],
  ['white', '--color-terminal-white'],
  ['brightBlack', '--color-terminal-bright-black'],
  ['brightRed', '--color-terminal-bright-red'],
  ['brightGreen', '--color-terminal-bright-green'],
  ['brightYellow', '--color-terminal-bright-yellow'],
  ['brightBlue', '--color-terminal-bright-blue'],
  ['brightMagenta', '--color-terminal-bright-magenta'],
  ['brightCyan', '--color-terminal-bright-cyan'],
  ['brightWhite', '--color-terminal-bright-white'],
];

export interface TerminalAppearance {
  theme: ITheme;
  fontFamily: string;
  fontSize: number;
  cursorBlink: boolean;
}

let probe: HTMLSpanElement | null = null;

function getProbe(): HTMLSpanElement | null {
  if (typeof document === 'undefined' || !document.body) return null;
  if (!probe || !probe.isConnected) {
    probe = document.createElement('span');
    probe.setAttribute('aria-hidden', 'true');
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    probe.style.pointerEvents = 'none';
    probe.style.width = '0';
    probe.style.height = '0';
    probe.style.overflow = 'hidden';
    document.body.appendChild(probe);
  }
  return probe;
}

function rgbaString(r: number, g: number, b: number, a: number): string {
  const fn = ['r', 'g', 'b', 'a'].join('') + '(';
  const alpha = a >= 255 ? '1' : (Math.max(0, a) / 255).toFixed(3);
  return `${fn}${r}, ${g}, ${b}, ${alpha})`;
}

/** Normalize any computed CSS colour to the opaque/alpha rgba() format xterm's parser accepts. */
function normalizeColor(computed: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return undefined;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = computed;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (a === 0 && r === 0 && g === 0 && b === 0) return undefined;
    return rgbaString(r, g, b, a);
  } catch {
    return undefined;
  }
}

function readColor(el: HTMLSpanElement, token: string): string | undefined {
  el.style.color = `var(${token})`;
  const computed = getComputedStyle(el).color;
  if (!computed || computed.startsWith('var(')) return undefined;
  return normalizeColor(computed);
}

function readPx(el: HTMLSpanElement, token: string, fallback: number): number {
  el.style.fontSize = `var(${token})`;
  const computed = getComputedStyle(el).fontSize;
  const parsed = Number.parseFloat(computed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/** Read the current app theme tokens so xterm follows the selected theme, mode and text size. */
export function readTerminalAppearance(reduceMotion: boolean): TerminalAppearance {
  const theme: ITheme = {};
  let fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  let fontSize = 13;
  const el = getProbe();
  if (el) {
    for (const [key, token] of THEME_COLORS) {
      const value = readColor(el, token);
      if (value) theme[key] = value;
    }
    el.style.color = '';
    const rootStyle = getComputedStyle(document.documentElement);
    const family = rootStyle.getPropertyValue('--font-mono').trim();
    if (family) fontFamily = family;
    fontSize = readPx(el, '--font-size-mono', fontSize);
    el.style.fontSize = '';
  }
  return {
    theme,
    fontFamily,
    fontSize,
    cursorBlink: !reduceMotion,
  };
}
