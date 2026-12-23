import type { ParsedFileDiff } from '../../../shared/api/diff';
import { Button, CopyButton } from '../../../shared/ui';
import styles from '../styles/review.module.css';

export interface ReviewFileHeaderProps {
  file: ParsedFileDiff;
  viewed: boolean;
  commentCount: number;
  disabled?: boolean;
  onToggleViewed: () => void;
  onAskAboutFile: () => void;
  onCommentFile: () => void;
}

export function statusLetter(status: string): string {
  if (status === 'added') return 'A';
  if (status === 'deleted') return 'D';
  return 'M';
}

export function statusLabel(status: string): string {
  if (status === 'added') return 'Added';
  if (status === 'deleted') return 'Deleted';
  return 'Modified';
}

export function ReviewFileHeader({
  file,
  viewed,
  commentCount,
  disabled = false,
  onToggleViewed,
  onAskAboutFile,
  onCommentFile,
}: ReviewFileHeaderProps) {
  return (
    <header className={styles.fileHeader} data-testid="review-file-header">
      <span className={styles.statusBadge} data-status={file.status} aria-label={statusLabel(file.status)}>
        {statusLetter(file.status)}
      </span>
      <span className={styles.filePath} title={file.file}>
        {file.file}
      </span>
      <CopyButton iconOnly text={file.file} ariaLabel="Copy file path" toastMessage="Path copied" />
      <span className={styles.fileStats}>
        <span className={styles.addedText}>+{file.additions}</span>
        <span className={styles.removedText}>−{file.deletions}</span>
      </span>
      {commentCount > 0 && <span className={styles.commentCount}>{commentCount}</span>}
      <div className={styles.fileHeaderActions}>
        <Button
          variant={viewed ? 'tonal' : 'ghost'}
          size="sm"
          leadingIcon={viewed ? 'check' : undefined}
          data-testid="review-viewed-toggle"
          aria-pressed={viewed}
          onClick={onToggleViewed}
        >
          {viewed ? 'Viewed' : 'Mark viewed'}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          data-testid="review-ask-file"
          onClick={onAskAboutFile}
          disabled={disabled}
        >
          Ask about file
        </Button>
        <Button
          variant="ghost"
          size="sm"
          leadingIcon="comment"
          onClick={onCommentFile}
          disabled={disabled}
        >
          Comment
        </Button>
      </div>
    </header>
  );
}
