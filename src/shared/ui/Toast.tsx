import { useToast, type ToastItem, type ToastTone } from '../state/toast';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

const TONE_CLASS: Record<ToastTone, string> = {
  default: '',
  info: styles.toastInfo,
  success: styles.toastSuccess,
  attention: styles.toastAttention,
  progress: styles.toastInfo,
};

const TONE_ICON: Record<ToastTone, IconName> = {
  default: 'info',
  info: 'info',
  success: 'checkCircle',
  attention: 'warning',
  progress: 'loader',
};

export function ToastCard({ item, onDismiss }: { item: ToastItem; onDismiss: () => void }) {
  const tone = item.tone ?? 'default';
  return (
    <div className={cn(styles.toast, TONE_CLASS[tone])} role="status">
      <span className={styles.toastIcon} aria-hidden="true">
        <Icon name={TONE_ICON[tone]} size="sm" />
      </span>
      <div className={styles.toastBody}>
        {item.title && <div className={styles.toastTitle}>{item.title}</div>}
        <div className={styles.toastMessage}>{item.message}</div>
      </div>
      {item.action && (
        <button
          type="button"
          className={styles.toastAction}
          onClick={() => {
            item.action?.onClick();
            onDismiss();
          }}
        >
          {item.action.label}
        </button>
      )}
    </div>
  );
}

export function ToastHost() {
  const { toasts, dismiss } = useToast();
  if (!toasts.length) return null;
  return (
    <div className={styles.toastHost} aria-live="polite" aria-atomic="false" data-testid="toast-host">
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={() => dismiss(item.id)} />
      ))}
    </div>
  );
}
