import { useState, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import { CopyButton } from './CopyButton';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export type NoticeTone = 'info' | 'progress' | 'success' | 'attention';

export interface NoticeProps {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  message?: ReactNode;
  icon?: IconName;
  action?: ReactNode;
  details?: string;
  copyDetails?: boolean;
  detailsLabel?: string;
  className?: string;
  role?: 'status' | 'alert' | 'note';
  'data-testid'?: string;
}

const TONE_CLASS: Record<NoticeTone, string> = {
  info: styles.noticeInfo,
  progress: styles.noticeProgress,
  success: styles.noticeSuccess,
  attention: styles.noticeAttention,
};

const TONE_ICON: Record<NoticeTone, IconName> = {
  info: 'info',
  progress: 'loader',
  success: 'checkCircle',
  attention: 'warning',
};

export function Notice({
  tone = 'info',
  title,
  children,
  message,
  icon,
  action,
  details,
  copyDetails = false,
  detailsLabel = 'Details',
  className,
  role,
  'data-testid': dataTestId,
}: NoticeProps) {
  const [showDetails, setShowDetails] = useState(false);
  const resolvedRole = role ?? (tone === 'attention' ? 'alert' : 'status');
  const body = children ?? message;
  const iconName = icon ?? TONE_ICON[tone];
  return (
    <div
      className={cn(styles.notice, TONE_CLASS[tone], className)}
      role={resolvedRole}
      data-testid={dataTestId}
    >
      <span className={styles.noticeIcon} aria-hidden="true">
        <Icon name={iconName} size="sm" />
      </span>
      <div className={styles.noticeContent}>
        {title !== undefined && <div className={styles.noticeTitle}>{title}</div>}
        {body !== undefined && <div className={styles.noticeMessage}>{body}</div>}
        {(action || details) && (
          <div className={styles.noticeActions}>
            {action}
            {details && (
              <button
                type="button"
                className={styles.noticeDetailsToggle}
                onClick={() => setShowDetails((value) => !value)}
                aria-expanded={showDetails}
              >
                {showDetails ? 'Hide details' : detailsLabel}
              </button>
            )}
            {details && copyDetails && <CopyButton text={details} label="Copy details" />}
          </div>
        )}
        {details && showDetails && <pre className={styles.noticePre}>{details}</pre>}
      </div>
    </div>
  );
}
