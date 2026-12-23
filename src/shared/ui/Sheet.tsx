import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../utils/cn';
import { IconButton } from './IconButton';
import { useModal } from './useModal';
import styles from './ui.module.css';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  dismissible?: boolean;
  showHandle?: boolean;
  showClose?: boolean;
  maxWidth?: number | string;
  className?: string;
  bodyClassName?: string;
  footerClassName?: string;
  'aria-label'?: string;
  'data-testid'?: string;
}

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  dismissible = true,
  showHandle = true,
  showClose = true,
  maxWidth,
  className,
  bodyClassName,
  footerClassName,
  'aria-label': ariaLabel,
  'data-testid': dataTestId,
}: SheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useModal({ open, onClose, panelRef, dismissible });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={cn(styles.scrim, styles.scrimSheet)}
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
        tabIndex={-1}
        className={cn(styles.sheetPanel, className)}
        style={maxWidth !== undefined ? { maxWidth } : undefined}
        data-testid={dataTestId}
      >
        {showHandle && (
          <div className={styles.sheetHandleBand} aria-hidden="true">
            <span className={styles.sheetHandle} />
          </div>
        )}
        {(title !== undefined || showClose) && (
          <div className={styles.sheetHeader}>
            {title !== undefined ? (
              <h2 id={titleId} className={styles.sheetTitle}>
                {title}
              </h2>
            ) : (
              <span className={styles.sheetTitle} aria-hidden="true" />
            )}
            {showClose && <IconButton icon="close" aria-label="Close" onClick={onClose} />}
          </div>
        )}
        <div className={cn(styles.sheetBody, bodyClassName)}>{children}</div>
        {footer !== undefined && (
          <div className={cn(styles.sheetFooter, footerClassName)}>{footer}</div>
        )}
      </div>
    </div>,
    document.body,
  );
}
