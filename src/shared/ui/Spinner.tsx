import { cn } from '../utils/cn';
import { Icon } from './Icon';
import styles from './ui.module.css';

export interface SpinnerProps {
  size?: number;
  label?: string;
  className?: string;
}

export function Spinner({ size = 20, label, className }: SpinnerProps) {
  if (!label) {
    return (
      <span className={cn(styles.spinnerWrap, className)} aria-hidden="true">
        <Icon name="loader" size={size} className={styles.spinnerIcon} />
      </span>
    );
  }
  return (
    <span className={cn(styles.spinnerWrap, className)} role="status">
      <Icon name="loader" size={size} className={styles.spinnerIcon} />
      <span className={styles.spinnerLabel}>{label}</span>
    </span>
  );
}
