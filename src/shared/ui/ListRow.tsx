import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { Icon } from './Icon';
import styles from './ui.module.css';

export interface ListRowProps {
  leading?: ReactNode;
  title: ReactNode;
  supporting?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  twoLine?: boolean;
  attention?: boolean;
  selected?: boolean;
  chevron?: boolean;
  className?: string;
  id?: string;
  titleAttr?: string;
  'aria-label'?: string;
  'data-testid'?: string;
  'data-session-row'?: string;
}

export function ListRow({
  leading,
  title,
  supporting,
  trailing,
  onClick,
  disabled = false,
  twoLine = false,
  attention = false,
  selected = false,
  chevron = false,
  className,
  id,
  titleAttr,
  'aria-label': ariaLabel,
  'data-testid': dataTestId,
  'data-session-row': dataSessionRow,
}: ListRowProps) {
  const classes = cn(
    styles.listRow,
    twoLine && styles.listRowTwo,
    attention && styles.listRowAttention,
    selected && styles.listRowSelected,
    className,
  );
  const content = (
    <>
      {leading && <span className={styles.listRowLeading}>{leading}</span>}
      <span className={styles.listRowText}>
        <span className={styles.listRowTitle}>{title}</span>
        {supporting !== undefined && supporting !== null && (
          <span className={styles.listRowSupporting}>{supporting}</span>
        )}
      </span>
      {(trailing !== undefined || chevron) && (
        <span className={styles.listRowTrailing}>
          {trailing}
          {chevron && <Icon name="chevronRight" size="sm" />}
        </span>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        id={id}
        className={classes}
        onClick={onClick}
        disabled={disabled}
        title={titleAttr}
        aria-label={ariaLabel}
        data-testid={dataTestId}
        data-session-row={dataSessionRow}
      >
        {content}
      </button>
    );
  }
  return (
    <div
      id={id}
      className={classes}
      title={titleAttr}
      aria-label={ariaLabel}
      data-testid={dataTestId}
      data-session-row={dataSessionRow}
    >
      {content}
    </div>
  );
}
