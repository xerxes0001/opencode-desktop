import { STORAGE_KEYS, storage } from '../../../shared/state/storage';
import { newId } from '../../../shared/utils/id';

export type ReviewCommentState = 'draft' | 'sent' | 'resolved';
export type ReviewLineSide = 'old' | 'new' | 'context';
export type ReviewDiffMode = 'unified' | 'split';

export interface ReviewComment {
  id: string;
  file: string;
  line: number | null;
  side: ReviewLineSide;
  excerpt: string;
  text: string;
  state: ReviewCommentState;
  createdAt: number;
}

type CommentsBySession = Record<string, ReviewComment[]>;
type ViewedBySession = Record<string, Record<string, boolean>>;
type GuidedBySession = Record<string, boolean>;
type ModeBySession = Record<string, ReviewDiffMode>;

function readMap<T>(key: string): Record<string, T> {
  const value = storage.readJson<Record<string, T>>(key, {});
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function writeMap<T>(key: string, value: Record<string, T>): void {
  try {
    storage.writeJson(key, value);
  } catch {
    // Persistence is best-effort; the in-memory review state keeps working.
  }
}

export function readReviewComments(sessionID: string): ReviewComment[] {
  const all = readMap<ReviewComment[]>(STORAGE_KEYS.reviewComments);
  const list = all[sessionID];
  if (!Array.isArray(list)) return [];
  return list.filter(
    (comment): comment is ReviewComment =>
      Boolean(comment) &&
      typeof comment.id === 'string' &&
      typeof comment.file === 'string' &&
      typeof comment.text === 'string',
  );
}

export function writeReviewComments(sessionID: string, comments: ReviewComment[]): void {
  const all = readMap<ReviewComment[]>(STORAGE_KEYS.reviewComments);
  all[sessionID] = comments;
  writeMap(STORAGE_KEYS.reviewComments, all);
}

export function createReviewComment(input: {
  file: string;
  line: number | null;
  side: ReviewLineSide;
  excerpt: string;
  text: string;
}): ReviewComment {
  return {
    id: newId('revc'),
    file: input.file,
    line: input.line,
    side: input.side,
    excerpt: input.excerpt,
    text: input.text.trim(),
    state: 'draft',
    createdAt: Date.now(),
  };
}

export function readViewedFiles(sessionID: string): Record<string, boolean> {
  const all = readMap<Record<string, boolean>>(STORAGE_KEYS.reviewViewed);
  const viewed = all[sessionID];
  if (!viewed || typeof viewed !== 'object') return {};
  return Object.fromEntries(Object.entries(viewed).filter(([, value]) => value === true));
}

export function writeViewedFiles(sessionID: string, viewed: Record<string, boolean>): void {
  const all = readMap<Record<string, boolean>>(STORAGE_KEYS.reviewViewed);
  all[sessionID] = viewed;
  writeMap(STORAGE_KEYS.reviewViewed, all);
}

export function readGuidedMode(sessionID: string): boolean {
  const all = readMap<boolean>(STORAGE_KEYS.reviewGuided);
  const value = all[sessionID];
  return typeof value === 'boolean' ? value : true;
}

export function writeGuidedMode(sessionID: string, guided: boolean): void {
  const all = readMap<boolean>(STORAGE_KEYS.reviewGuided);
  all[sessionID] = guided;
  writeMap(STORAGE_KEYS.reviewGuided, all);
}

export function readDiffMode(sessionID: string): ReviewDiffMode {
  const all = readMap<ReviewDiffMode>(STORAGE_KEYS.reviewDiffMode);
  return all[sessionID] === 'split' ? 'split' : 'unified';
}

export function writeDiffMode(sessionID: string, mode: ReviewDiffMode): void {
  const all = readMap<ReviewDiffMode>(STORAGE_KEYS.reviewDiffMode);
  all[sessionID] = mode;
  writeMap(STORAGE_KEYS.reviewDiffMode, all);
}

/** Writes the "Ask about file" draft into the drafts map shared with Group B. */
export function writeAskAboutFileDraft(sessionID: string, file: string): void {
  const drafts = storage.readJson<Record<string, string>>(STORAGE_KEYS.drafts, {});
  const existing = typeof drafts[sessionID] === 'string' ? drafts[sessionID] : '';
  drafts[sessionID] = existing
    ? `${existing}\nAbout ${file}: `
    : `About ${file}: `;
  try {
    storage.writeJson(STORAGE_KEYS.drafts, drafts);
  } catch {
    // Navigation still happens; the draft may not persist if storage is unavailable.
  }
}

/** Composes the single steer prompt that carries all unsent review comments. */
export function composeReviewPrompt(comments: ReviewComment[]): string {
  const active = comments.filter((comment) => comment.state === 'draft');
  const lines: string[] = ['Review comments on the changes:'];
  for (const comment of active) {
    const where = comment.line === null ? comment.file : `${comment.file}:${comment.line}`;
    lines.push(`${where} — ${comment.text}`);
    if (comment.excerpt.trim()) {
      lines.push(`> ${comment.excerpt.trim().split('\n')[0]}`);
    }
  }
  return lines.join('\n');
}
