import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils/cn';
import { IconButton } from './IconButton';
import { useModal } from './useModal';
import styles from './ui.module.css';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  dismissible?: boolean;
  showClose?: boolean;
  className?: string;
  bodyClassName?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
  showClose = true,
  className,
  bodyClassName,
  'aria-label': ariaLabel,
  'data-testid': dataTestId,
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useModal({ open, onClose, panelRef, dismissible });

  if (!open || typeof document === 'undefined') return null;

  const hasHeader = title !== undefined || description !== undefined || showClose;

  return createPortal(
    <div
      className={cn(styles.scrim, styles.scrimDialog)}
      onMouseDown={(event) => {
        if (dismissible && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title === undefined ? ariaLabel : undefined}
        aria-labelledby={title !== undefined ? titleId : undefined}
        aria-describedby={description !== undefined ? descriptionId : undefined}
        tabIndex={-1}
        className={cn(styles.dialogPanel, className)}
        data-testid={dataTestId}
      >
        {hasHeader && (
          <div className={styles.dialogHeader}>
            <div className={styles.dialogHeading}>
              {title !== undefined && (
                <h2 id={titleId} className={styles.dialogTitle}>
                  {title}
                </h2>
              )}
              {description !== undefined && (
                <p id={descriptionId} className={styles.dialogDescription}>
                  {description}
                </p>
              )}
            </div>
            {showClose && <IconButton icon="close" aria-label="Close" onClick={onClose} />}
          </div>
        )}
        {children !== undefined && <div className={cn(styles.dialogBody, bodyClassName)}>{children}</div>}
        {footer !== undefined && <div className={styles.dialogActions}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
