import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import { Spinner } from './Spinner';
import styles from './ui.module.css';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'tonal'
  | 'ghost'
  | 'tertiary'
  | 'attention'
  | 'attentionFill';

export type ButtonSize = 'lg' | 'md' | 'sm';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leadingIcon?: IconName;
  trailingIcon?: IconName;
  leading?: ReactNode;
  trailing?: ReactNode;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: styles.buttonPrimary,
  secondary: styles.buttonSecondary,
  tonal: styles.buttonTonal,
  ghost: styles.buttonGhost,
  tertiary: styles.buttonTertiary,
  attention: styles.buttonAttention,
  attentionFill: styles.buttonAttentionFill,
};

const SIZE_CLASS: Record<ButtonSize, string> = {
  lg: styles.buttonLg,
  md: styles.buttonMd,
  sm: styles.buttonSm,
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    fullWidth = false,
    leadingIcon,
    trailingIcon,
    leading,
    trailing,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        styles.button,
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        fullWidth && styles.buttonFull,
        className,
      )}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span className={styles.buttonSpinner}>
          <Spinner size={16} />
        </span>
      ) : (
        leading ??
        (leadingIcon ? <Icon name={leadingIcon} size="inline" /> : null)
      )}
      {children}
      {!loading &&
        (trailing ?? (trailingIcon ? <Icon name={trailingIcon} size="inline" /> : null))}
    </button>
  );
});
