#!/usr/bin/env node
/*
 * Design-token guard for the OpenCode Desktop frontend.
 *
 * - Raw colour literals (hex / rgb() / hsl()) are allowed only in shared/tokens.css.
 * - Raw font-size values are allowed only in shared/tokens.css; use var(--font-size-*).
 * - Feature CSS must compose with tokens instead of inventing brand colours.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'src');
const tokensFile = path.join(srcDir, 'shared', 'tokens.css');

const TEXT_EXTENSIONS = new Set(['.css', '.ts', '.tsx', '.js', '.jsx']);
const SKIP_FILES = new Set(['tokens.css']);
const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage']);

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.name !== '.') continue;
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (TEXT_EXTENSIONS.has(path.extname(entry.name))) out.push(full);
  }
  return out;
}

function stripBlockCommentsPreserveLines(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment
      .split('\n')
      .map(() => '')
      .join('\n'),
  );
}

function stripCssLineComments(lines) {
  // CSS files don't have line comments; harmless if URLs contain //.
  return lines;
}

function stripJsComments(text) {
  // Remove // line comments and /* */ blocks while keeping line numbers stable.
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.split('\n').map(() => '').join('\n'))
    .replace(/(^|[^:\\])\/\/[^\n]*/g, (match, prefix) => prefix);
}

const COLOR_HEX = /#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?\b/;
const COLOR_FUNC = /\b(?:rgba?|hsla?)\s*\(/i;
const RAW_LENGTH = /\d+(?:\.\d+)?(?:px|rem|em|pt)\b/;

function lintCss(file, rel, text) {
  const problems = [];
  const source = stripCssLineComments(stripBlockCommentsPreserveLines(text)).split('\n');
  source.forEach((line, index) => {
    const lineNo = index + 1;
    if (COLOR_HEX.test(line)) {
      problems.push(`${rel}:${lineNo} raw hex colour "${line.match(COLOR_HEX)?.[0]}"; use a token var`);
    }
    if (COLOR_FUNC.test(line)) {
      problems.push(`${rel}:${lineNo} raw colour function "${line.match(COLOR_FUNC)?.[0]}"; use a token var`);
    }
    const fontSizeMatch = /font-size\s*:\s*([^;]+)/i.exec(line);
    if (fontSizeMatch) {
      const value = fontSizeMatch[1];
      if (RAW_LENGTH.test(value)) {
        problems.push(`${rel}:${lineNo} raw font-size "${value.trim()}"; use var(--font-size-*)`);
      }
    }
  });
  return problems;
}

function lintCode(file, rel, text) {
  const problems = [];
  const source = stripJsComments(text).split('\n');
  const isTest = /\.(test|spec)\.[jt]sx?$/.test(file);
  if (isTest) return problems;
  source.forEach((line, index) => {
    const lineNo = index + 1;
    // Inline styles / string colours in components must use var(--color-*).
    if (/style\s*=|cssText|setProperty\s*\(/.test(line) || /['"`]#[0-9a-fA-F]{3,8}['"`]/.test(line)) {
      const hex = /['"`](#[0-9a-fA-F]{3,8})['"`]/.exec(line);
      if (hex && !line.includes('href=') && !line.includes('to=') && !line.includes('navigate(')) {
        problems.push(`${rel}:${lineNo} raw colour literal "${hex[1]}"; use a token var`);
      }
    }
    const colorFunc = /\b(?:rgba?|hsla?)\s*\(/.exec(line);
    if (colorFunc && (line.includes('style') || line.includes('color'))) {
      problems.push(`${rel}:${lineNo} raw colour function; use a token var`);
    }
    const inlineFont = /fontSize\s*:\s*['"`]([^'"`]+)['"`]/.exec(line);
    if (inlineFont && RAW_LENGTH.test(inlineFont[1])) {
      problems.push(`${rel}:${lineNo} raw inline fontSize "${inlineFont[1]}"; use a CSS module token`);
    }
  });
  return problems;
}

function main() {
  if (!fs.existsSync(tokensFile)) {
    console.error('lint:tokens — src/shared/tokens.css is missing.');
    process.exitCode = 1;
    return;
  }
  const files = walk(srcDir);
  const problems = [];
  let scanned = 0;
  for (const file of files) {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    if (SKIP_FILES.has(path.basename(file)) && path.dirname(file) === path.dirname(tokensFile)) continue;
    if (file === tokensFile) continue;
    const text = fs.readFileSync(file, 'utf8');
    scanned += 1;
    const ext = path.extname(file);
    if (ext === '.css') problems.push(...lintCss(file, rel, text));
    else problems.push(...lintCode(file, rel, text));
  }
  if (problems.length) {
    console.error(`lint:tokens failed — ${problems.length} raw design value(s) outside src/shared/tokens.css:`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exitCode = 1;
    return;
  }
  console.log(`lint:tokens ok — scanned ${scanned} files; colours and font sizes come from tokens.`);
}

main();
