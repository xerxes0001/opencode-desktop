import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName, type IconSize } from './Icon';
import { Spinner } from './Spinner';
import styles from './ui.module.css';

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName;
  'aria-label': string;
  variant?: 'ghost' | 'secondary';
  selected?: boolean;
  loading?: boolean;
  iconSize?: IconSize;
  badge?: string | number;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    icon,
    variant = 'ghost',
    selected = false,
    loading = false,
    iconSize = 'sm',
    badge,
    className,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  const button = (
    <button
      ref={ref}
      type={type}
      className={cn(
        styles.iconButton,
        variant === 'secondary' && styles.iconButtonSecondary,
        selected && styles.iconButtonSelected,
        className,
      )}
      disabled={disabled || loading}
      aria-pressed={selected || undefined}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner size={18} /> : <Icon name={icon} size={iconSize} />}
    </button>
  );
  if (badge === undefined || badge === null || badge === '' || badge === 0) return button;
  return (
    <span className={styles.iconButtonWrap}>
      {button}
      <span className={styles.iconButtonBadge} aria-hidden="true">
        {badge}
      </span>
    </span>
  );
});
