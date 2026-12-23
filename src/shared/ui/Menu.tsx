import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import styles from './ui.module.css';

export interface MenuItem {
  label: string;
  icon?: IconName;
  onSelect: () => void;
  tone?: 'default' | 'attention';
  disabled?: boolean;
  'data-testid'?: string;
}

export interface MenuProps {
  open: boolean;
  onClose: () => void;
  items: MenuItem[];
  /** Controlled anchor element in the same relatively-positioned wrapper. */
  children?: ReactNode;
  align?: 'start' | 'end';
  placement?: 'below' | 'above';
  ariaLabel?: string;
  className?: string;
  'data-testid'?: string;
}

/**
 * Controlled inline menu. Wrap the trigger and <Menu> in a relatively positioned
 * container (or use MenuTrigger) so the popover anchors below the trigger.
 */
export function Menu({
  open,
  onClose,
  items,
  children,
  align = 'end',
  placement = 'below',
  ariaLabel,
  className,
  'data-testid': dataTestId,
}: MenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    const first = menuRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])');
    first?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  return (
    <div className={cn(styles.menuWrap, className)} ref={wrapRef}>
      {children}
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={ariaLabel}
          className={cn(
            styles.menu,
            align === 'start' && styles.menuAlignStart,
            placement === 'above' && styles.menuAbove,
          )}
          data-testid={dataTestId}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={cn(styles.menuItem, item.tone === 'attention' && styles.menuItemAttention)}
              disabled={item.disabled}
              data-testid={item['data-testid']}
              onClick={() => {
                onClose();
                item.onSelect();
              }}
            >
              {item.icon && (
                <span className={styles.menuItemIcon} aria-hidden="true">
                  <Icon name={item.icon} size="inline" />
                </span>
              )}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
