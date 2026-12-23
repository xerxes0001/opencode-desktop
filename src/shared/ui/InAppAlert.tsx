import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export type InAppAlertTone = 'attention' | 'info' | 'success';

export interface InAppAlertProps {
  tone?: InAppAlertTone;
  title: ReactNode;
  children?: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  icon?: IconName;
  className?: string;
  'data-testid'?: string;
}

const TONE_CLASS: Record<InAppAlertTone, string> = {
  attention: '',
  info: styles.inAppAlertInfo,
  success: styles.inAppAlertSuccess,
};

const TONE_ICON: Record<InAppAlertTone, IconName> = {
  attention: 'warning',
  info: 'info',
  success: 'checkCircle',
};

export function InAppAlert({
  tone = 'attention',
  title,
  children,
  body,
  action,
  onDismiss,
  dismissLabel = 'Dismiss',
  icon,
  className,
  'data-testid': dataTestId,
}: InAppAlertProps) {
  const content = children ?? body;
  return (
    <div
      className={cn(styles.inAppAlert, TONE_CLASS[tone], className)}
      role={tone === 'attention' ? 'alert' : 'status'}
      data-testid={dataTestId}
    >
      <span className={styles.inAppAlertIcon} aria-hidden="true">
        <Icon name={icon ?? TONE_ICON[tone]} size="sm" />
      </span>
      <div className={styles.inAppAlertContent}>
        <div className={styles.inAppAlertTitle}>{title}</div>
        {content !== undefined && <div className={styles.inAppAlertBody}>{content}</div>}
        {action !== undefined && <div className={styles.inAppAlertActions}>{action}</div>}
      </div>
      {onDismiss && (
        <button type="button" className={styles.alertDismiss} aria-label={dismissLabel} onClick={onDismiss}>
          <Icon name="close" size="inline" />
        </button>
      )}
    </div>
  );
}
