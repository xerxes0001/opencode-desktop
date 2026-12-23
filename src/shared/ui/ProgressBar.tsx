import { cn } from '../utils/cn';
import styles from './ui.module.css';

export interface ProgressBarProps {
  /** 0–100. Omit or pass null for an indeterminate bar. */
  value?: number | null;
  label?: string;
  thin?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function ProgressBar({ value, label, thin = false, className, 'data-testid': dataTestId }: ProgressBarProps) {
  const indeterminate = value === null || value === undefined;
  const clamped = indeterminate ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn(styles.progressTrack, thin && styles.progressThin, className)}
      role="progressbar"
      aria-label={label}
      aria-valuemin={indeterminate ? undefined : 0}
      aria-valuemax={indeterminate ? undefined : 100}
      aria-valuenow={indeterminate ? undefined : Math.round(clamped)}
      data-testid={dataTestId}
    >
      {indeterminate ? (
        <div className={styles.progressIndeterminate} />
      ) : (
        <div className={styles.progressFill} style={{ width: `${clamped}%` }} />
      )}
    </div>
  );
}
