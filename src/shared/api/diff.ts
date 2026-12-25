import type { FileDiff } from './types';

export type DiffLineKind = 'context' | 'addition' | 'deletion' | 'meta';

export interface DiffLine {
  kind: DiffLineKind;
  oldNo?: number;
  newNo?: number;
  text: string;
  raw: string;
}

export interface DiffHunk {
  header: string;
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface ParsedPatch {
  hunks: DiffHunk[];
  additions: number;
  deletions: number;
  parsed: boolean;
}

export interface ParsedFileDiff extends FileDiff {
  hunks: DiffHunk[];
  parsed: boolean;
  rawFallback: boolean;
}

const HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/;

export function parseUnifiedPatch(patch: string): ParsedPatch {
  const hunks: DiffHunk[] = [];
  let additions = 0;
  let deletions = 0;
  let current: DiffHunk | null = null;
  let oldNo = 0;
  let newNo = 0;
  let parsedAnyHunk = false;
  let consumedOld = 0;
  let consumedNew = 0;
  // `--- ` / `+++ ` lines are file headers only where a header can appear: before any hunk,
  // right after a git header, or once the current hunk has all its declared lines. Inside a
  // hunk the same text is ordinary content — a removed `-- note` line reads as `--- note` and
  // an added `++ i;` reads as `+++ i;` — and treating those as headers dropped the rest of
  // the hunk from the review diff.
  let inHeaderSection = true;

  const hunkComplete = () =>
    current !== null && consumedOld >= current.oldLines && consumedNew >= current.newLines;

  const lines = (patch ?? '').split('\n');
  for (const raw of lines) {
    if (raw.startsWith('diff --git ') || raw.startsWith('index ')) {
      current = null;
      inHeaderSection = true;
      continue;
    }
    if (
      (inHeaderSection || hunkComplete()) &&
      (raw.startsWith('--- ') || raw.startsWith('+++ '))
    ) {
      current = null;
      continue;
    }
    const match = HUNK_RE.exec(raw);
    if (match) {
      oldNo = Number.parseInt(match[1], 10);
      newNo = Number.parseInt(match[3], 10);
      current = {
        header: raw,
        oldStart: oldNo,
        oldLines: match[2] === undefined ? 1 : Number.parseInt(match[2], 10),
        newStart: newNo,
        newLines: match[4] === undefined ? 1 : Number.parseInt(match[4], 10),
        lines: [],
      };
      hunks.push(current);
      parsedAnyHunk = true;
      consumedOld = 0;
      consumedNew = 0;
      inHeaderSection = false;
      continue;
    }
    if (!current) continue;
    inHeaderSection = false;
    if (raw.startsWith('\\')) {
      current.lines.push({ kind: 'meta', text: raw, raw });
      continue;
    }
    if (raw === '') {
      // Blank context line at the end of a patch is often just the trailing newline; only add if
      // we are still inside a hunk with remaining lines.
      if (consumedOld < current.oldLines || consumedNew < current.newLines) {
        current.lines.push({ kind: 'context', oldNo, newNo, text: '', raw: ' ' });
        oldNo++;
        newNo++;
        consumedOld++;
        consumedNew++;
      }
      continue;
    }
    const prefix = raw[0];
    if (prefix === '+') {
      additions++;
      current.lines.push({ kind: 'addition', newNo, text: raw.slice(1), raw });
      newNo++;
      consumedNew++;
    } else if (prefix === '-') {
      deletions++;
      current.lines.push({ kind: 'deletion', oldNo, text: raw.slice(1), raw });
      oldNo++;
      consumedOld++;
    } else if (prefix === ' ') {
      current.lines.push({ kind: 'context', oldNo, newNo, text: raw.slice(1), raw });
      oldNo++;
      newNo++;
      consumedOld++;
      consumedNew++;
    } else {
      // Tolerate malformed lines as meta rather than dropping them.
      current.lines.push({ kind: 'meta', text: raw, raw });
    }
  }

  return {
    hunks,
    additions,
    deletions,
    parsed: parsedAnyHunk,
  };
}

export function parseFileDiff(fileDiff: FileDiff): ParsedFileDiff {
  const patch = typeof fileDiff.patch === 'string' ? fileDiff.patch : '';
  const parsed = parseUnifiedPatch(patch);
  return {
    ...fileDiff,
    hunks: parsed.hunks,
    parsed: parsed.parsed,
    rawFallback: !parsed.parsed,
    additions: Number.isFinite(fileDiff.additions) ? fileDiff.additions : parsed.additions,
    deletions: Number.isFinite(fileDiff.deletions) ? fileDiff.deletions : parsed.deletions,
  };
}

export function parseSessionDiffs(files: FileDiff[]): ParsedFileDiff[] {
  return (files ?? []).map(parseFileDiff);
}

export interface SplitRow {
  oldLine?: DiffLine;
  newLine?: DiffLine;
}

/** Aligns a unified hunk into old/new columns for split view. */
export function toSplitRows(hunk: DiffHunk): SplitRow[] {
  const rows: SplitRow[] = [];
  let i = 0;
  while (i < hunk.lines.length) {
    const line = hunk.lines[i];
    if (line.kind === 'meta') {
      i++;
      continue;
    }
    if (line.kind === 'context') {
      rows.push({ oldLine: line, newLine: line });
      i++;
      continue;
    }
    if (line.kind === 'deletion') {
      const deletions: DiffLine[] = [];
      while (i < hunk.lines.length && hunk.lines[i].kind === 'deletion') {
        deletions.push(hunk.lines[i]);
        i++;
      }
      const additions: DiffLine[] = [];
      while (i < hunk.lines.length && hunk.lines[i].kind === 'addition') {
        additions.push(hunk.lines[i]);
        i++;
      }
      const count = Math.max(deletions.length, additions.length);
      for (let k = 0; k < count; k++) {
        rows.push({ oldLine: deletions[k], newLine: additions[k] });
      }
      continue;
    }
    // Lone additions run without preceding deletions.
    if (line.kind === 'addition') {
      const additions: DiffLine[] = [];
      while (i < hunk.lines.length && hunk.lines[i].kind === 'addition') {
        additions.push(hunk.lines[i]);
        i++;
      }
      for (const addition of additions) rows.push({ newLine: addition });
      continue;
    }
    i++;
  }
  return rows;
}

export function summarizeDiffs(
  files: Array<{ additions?: number; deletions?: number }>,
): { files: number; additions: number; deletions: number } {
  return files.reduce<{ files: number; additions: number; deletions: number }>(
    (acc, file) => ({
      files: acc.files + 1,
      additions: acc.additions + (file.additions ?? 0),
      deletions: acc.deletions + (file.deletions ?? 0),
    }),
    { files: 0, additions: 0, deletions: 0 },
  );
}
