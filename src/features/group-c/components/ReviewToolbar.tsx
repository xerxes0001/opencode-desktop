import type { ParsedFileDiff } from '../../../shared/api/diff';
import { Button, CopyButton, IconButton } from '../../../shared/ui';
import type { ReviewDiffMode } from '../lib/reviewStorage';
import styles from '../styles/review.module.css';

export interface ReviewToolbarProps {
  file: ParsedFileDiff;
  mode: ReviewDiffMode;
  hunkIndex: number;
  hunkCount: number;
  onModeChange: (mode: ReviewDiffMode) => void;
  onHunkPrev: () => void;
  onHunkNext: () => void;
  onCommentAdd: () => void;
  disabled?: boolean;
}

export function ReviewToolbar({
  file,
  mode,
  hunkIndex,
  hunkCount,
  onModeChange,
  onHunkPrev,
  onHunkNext,
  onCommentAdd,
  disabled = false,
}: ReviewToolbarProps) {
  return (
    <div className={styles.toolbar} data-testid="review-diff-toolbar">
      <div className={styles.modeToggle} role="radiogroup" aria-label="Diff mode">
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'unified'}
          className={mode === 'unified' ? styles.modeButtonOn : styles.modeButton}
          data-testid="review-mode-unified"
          onClick={() => onModeChange('unified')}
        >
          Unified
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'split'}
          className={mode === 'split' ? styles.modeButtonOn : styles.modeButton}
          data-testid="review-mode-split"
          onClick={() => onModeChange('split')}
        >
          Split
        </button>
      </div>

      <div className={styles.hunkNav}>
        <IconButton
          icon="chevronLeft"
          aria-label="Previous hunk"
          data-testid="review-hunk-prev"
          disabled={hunkCount === 0 || hunkIndex <= 0}
          onClick={onHunkPrev}
        />
        <span className={styles.hunkLabel}>
          {hunkCount === 0 ? 'No hunks' : `Hunk ${hunkIndex + 1} of ${hunkCount}`}
        </span>
        <IconButton
          icon="chevronRight"
          aria-label="Next hunk"
          data-testid="review-hunk-next"
          disabled={hunkCount === 0 || hunkIndex >= hunkCount - 1}
          onClick={onHunkNext}
        />
      </div>

      <div className={styles.toolbarActions}>
        <CopyButton
          text={file.patch}
          label="Copy patch"
          toastMessage="Patch copied"
          data-testid="review-copy-patch"
        />
        <Button
          variant="ghost"
          size="sm"
          leadingIcon="comment"
          data-testid="review-comment-add"
          onClick={onCommentAdd}
          disabled={disabled}
        >
          Comment
        </Button>
      </div>
    </div>
  );
}
