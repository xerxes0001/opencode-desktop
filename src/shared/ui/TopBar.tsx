import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { IconButton } from './IconButton';
import styles from './ui.module.css';

export interface TopBarProps {
  title?: ReactNode;
  onBack?: () => void;
  backLabel?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  titleId?: string;
}

export function TopBar({
  title,
  onBack,
  backLabel = 'Back',
  leading,
  trailing,
  className,
  titleId,
}: TopBarProps) {
  return (
    <header className={cn(styles.topBar, className)}>
      {(onBack || leading) && (
        <div className={styles.topBarLeading}>
          {onBack && <IconButton icon="back" aria-label={backLabel} onClick={onBack} />}
          {leading}
        </div>
      )}
      {title !== undefined ? (
        <h1 id={titleId} className={styles.topBarTitle}>
          {title}
        </h1>
      ) : (
        <div className={styles.topBarSpacer} />
      )}
      {trailing !== undefined && <div className={styles.topBarTrailing}>{trailing}</div>}
    </header>
  );
}
