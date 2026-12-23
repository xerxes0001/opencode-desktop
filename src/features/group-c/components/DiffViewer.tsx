import type { DiffLine, ParsedFileDiff } from '../../../shared/api/diff';
import { toSplitRows } from '../../../shared/api/diff';
import { cn } from '../../../shared/utils/cn';
import { Button, TextArea } from '../../../shared/ui';
import type { ReviewDiffMode, ReviewLineSide } from '../lib/reviewStorage';
import styles from '../styles/review.module.css';

export interface CommentTarget {
  file: string;
  line: number | null;
  side: ReviewLineSide;
  excerpt: string;
}

export interface DiffViewerProps {
  file: ParsedFileDiff;
  mode: ReviewDiffMode;
  selectedTarget: CommentTarget | null;
  composerTarget: CommentTarget | null;
  commentText: string;
  onCommentTextChange: (text: string) => void;
  onSelectLine: (target: CommentTarget) => void;
  onSaveComment: () => void;
  onCancelComment: () => void;
}

function sameTarget(a: CommentTarget | null, b: CommentTarget): boolean {
  if (!a) return false;
  return a.file === b.file && a.line === b.line && a.side === b.side;
}

function lineTarget(file: string, line: DiffLine): CommentTarget {
  return {
    file,
    line: line.newNo ?? line.oldNo ?? null,
    side: line.kind === 'addition' ? 'new' : line.kind === 'deletion' ? 'old' : 'context',
    excerpt: line.text,
  };
}

function lineClass(kind: DiffLine['kind']): string {
  switch (kind) {
    case 'addition':
      return styles.lineAddition;
    case 'deletion':
      return styles.lineDeletion;
    case 'meta':
      return styles.lineMeta;
    default:
      return styles.lineContext;
  }
}

function Composer({
  text,
  onChange,
  onSave,
  onCancel,
}: {
  text: string;
  onChange: (text: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={styles.commentComposer}>
      <TextArea
        aria-label="Review comment"
        placeholder="What should change here? (optional)"
        value={text}
        rows={2}
        onChange={(event) => onChange(event.target.value)}
        data-testid="review-comment-input"
      />
      <div className={styles.composerActions}>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" onClick={onSave} disabled={!text.trim()}>
          Add comment
        </Button>
      </div>
    </div>
  );
}

export function DiffViewer({
  file,
  mode,
  selectedTarget,
  composerTarget,
  commentText,
  onCommentTextChange,
  onSelectLine,
  onSaveComment,
  onCancelComment,
}: DiffViewerProps) {
  const composer = (
    <Composer
      text={commentText}
      onChange={onCommentTextChange}
      onSave={onSaveComment}
      onCancel={onCancelComment}
    />
  );

  if (!file.hunks.length) {
    return (
      <div className={styles.diffEmpty} data-testid={`review-diff-${file.file}`}>
        <p className={styles.mutedText}>
          {file.patch ? 'No textual diff' : 'No diff content for this file.'}
        </p>
        {file.patch && <pre className={styles.rawPatch}>{file.patch}</pre>}
        {composerTarget && composerTarget.file === file.file && composerTarget.line === null && composer}
      </div>
    );
  }

  return (
    <div
      className={cn(styles.diffViewer, mode === 'split' && styles.diffViewerSplit)}
      data-testid={`review-diff-${file.file}`}
    >
      {composerTarget && composerTarget.file === file.file && composerTarget.line === null && composer}
      {file.hunks.map((hunk, hunkIndex) => (
        <div key={hunkIndex} id={`review-hunk-${file.file}-${hunkIndex}`} className={styles.hunk}>
          <div className={styles.hunkHeader}>{hunk.header}</div>
          {mode === 'unified'
            ? hunk.lines.map((line, lineIndex) => {
                const target = lineTarget(file.file, line);
                const selected = sameTarget(selectedTarget, target);
                const showComposer = sameTarget(composerTarget, target);
                return (
                  <div key={lineIndex}>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`Line ${target.line ?? '?'}: ${line.text || 'empty'}`}
                      className={cn(
                        styles.line,
                        lineClass(line.kind),
                        selected && styles.lineSelected,
                      )}
                      onClick={() => onSelectLine(target)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectLine(target);
                        }
                      }}
                    >
                      <span className={styles.lineNoOld}>{line.oldNo ?? ''}</span>
                      <span className={styles.lineNoNew}>{line.newNo ?? ''}</span>
                      <span className={styles.lineGutter} aria-hidden="true">
                        {line.kind === 'addition' ? '+' : line.kind === 'deletion' ? '−' : ' '}
                      </span>
                      <span className={styles.lineText}>{line.text || ' '}</span>
                    </div>
                    {showComposer && composer}
                  </div>
                );
              })
            : toSplitRows(hunk).map((row, rowIndex) => {
                const oldTarget = row.oldLine ? lineTarget(file.file, row.oldLine) : null;
                const newTarget = row.newLine ? lineTarget(file.file, row.newLine) : null;
                const showComposer =
                  (oldTarget && sameTarget(composerTarget, oldTarget)) ||
                  (newTarget && sameTarget(composerTarget, newTarget));
                return (
                  <div key={rowIndex}>
                    <div className={styles.splitRow}>
                      <div
                        role={row.oldLine ? 'button' : undefined}
                        tabIndex={row.oldLine ? 0 : undefined}
                        className={cn(
                          styles.splitCell,
                          row.oldLine && lineClass(row.oldLine.kind),
                          oldTarget && sameTarget(selectedTarget, oldTarget) && styles.lineSelected,
                        )}
                        onClick={() => oldTarget && onSelectLine(oldTarget)}
                        onKeyDown={(event) => {
                          if (!oldTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onSelectLine(oldTarget);
                          }
                        }}
                      >
                        <span className={styles.lineNoOld}>{row.oldLine?.oldNo ?? ''}</span>
                        <span className={styles.lineGutter} aria-hidden="true">
                          {row.oldLine?.kind === 'deletion' ? '−' : ' '}
                        </span>
                        <span className={styles.lineText}>{row.oldLine?.text || ' '}</span>
                      </div>
                      <div
                        role={row.newLine ? 'button' : undefined}
                        tabIndex={row.newLine ? 0 : undefined}
                        className={cn(
                          styles.splitCell,
                          row.newLine && lineClass(row.newLine.kind),
                          newTarget && sameTarget(selectedTarget, newTarget) && styles.lineSelected,
                        )}
                        onClick={() => newTarget && onSelectLine(newTarget)}
                        onKeyDown={(event) => {
                          if (!newTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onSelectLine(newTarget);
                          }
                        }}
                      >
                        <span className={styles.lineNoNew}>{row.newLine?.newNo ?? ''}</span>
                        <span className={styles.lineGutter} aria-hidden="true">
                          {row.newLine?.kind === 'addition' ? '+' : ' '}
                        </span>
                        <span className={styles.lineText}>{row.newLine?.text || ' '}</span>
                      </div>
                    </div>
                    {showComposer && composer}
                  </div>
                );
              })}
        </div>
      ))}
    </div>
  );
}
