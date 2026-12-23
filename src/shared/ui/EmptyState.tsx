import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export interface EmptyStateProps {
  icon?: IconName;
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  className?: string;
  'data-testid'?: string;
}

export function EmptyState({ icon, title, body, action, className, 'data-testid': dataTestId }: EmptyStateProps) {
  return (
    <div className={cn(styles.emptyState, className)} data-testid={dataTestId}>
      {icon && (
        <span className={cn(styles.mark, styles.emptyStateMark)} aria-hidden="true">
          <Icon name={icon} size="mark" />
        </span>
      )}
      <div className={styles.emptyStateTitle}>{title}</div>
      {body !== undefined && <div className={styles.emptyStateBody}>{body}</div>}
      {action !== undefined && <div className={styles.emptyStateAction}>{action}</div>}
    </div>
  );
}
