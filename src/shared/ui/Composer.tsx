import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { PromptDelivery, PromptFileAttachment } from '../api/types';
import { useSettings } from '../state/settings';
import { toast } from '../state/toast';
import { cn } from '../utils/cn';
import { Icon, type IconName } from './Icon';
import { Menu } from './Menu';
import { Spinner } from './Spinner';
import styles from './ui.module.css';

export interface ComposerAttachment {
  id: string;
  name: string;
  icon?: IconName;
  onRemove?: () => void;
}

export interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  /** Called on send; `delivery` is 'steer' while busy and undefined while idle. */
  onSend: (delivery?: PromptDelivery) => void;
  placeholder?: string;
  disabled?: boolean;
  /** True when the current run is busy (shows Stop and queue affordance). */
  busy?: boolean;
  onStop?: () => void;
  stopping?: boolean;
  /** Prompt POST is in flight; prevents double-submits. */
  sending?: boolean;
  attachments?: ComposerAttachment[];
  onAddFiles?: (files: PromptFileAttachment[]) => void;
  onAttach?: () => void;
  maxAttachments?: number;
  above?: ReactNode;
  onApprovals?: () => void;
  approvalsCount?: number;
  modelLabel?: string;
  onModelClick?: () => void;
  onMic?: () => void;
  hint?: ReactNode;
  canSend?: boolean;
  maxLength?: number;
  autoFocus?: boolean;
  sendLabel?: string;
  inputTestId?: string;
  sendTestId?: string;
  stopTestId?: string;
  queueTestId?: string;
  attachTestId?: string;
  micTestId?: string;
  approvalsTestId?: string;
  modelTestId?: string;
  className?: string;
  footerStart?: ReactNode;
}

const MAX_FILE_BYTES = 20 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(file);
  });
}

export function Composer({
  value,
  onChange,
  onSend,
  placeholder = 'Ask OpenCode…',
  disabled = false,
  busy = false,
  onStop,
  stopping = false,
  sending = false,
  attachments = [],
  onAddFiles,
  onAttach,
  maxAttachments = 5,
  above,
  onApprovals,
  approvalsCount = 0,
  modelLabel,
  onModelClick,
  onMic,
  hint,
  canSend,
  maxLength,
  autoFocus = false,
  sendLabel,
  inputTestId = 'composer-input',
  sendTestId = 'composer-send',
  stopTestId = 'composer-stop',
  queueTestId = 'composer-queue',
  attachTestId = 'composer-attach',
  micTestId = 'composer-mic',
  approvalsTestId = 'composer-approvals',
  modelTestId = 'composer-model',
  className,
  footerStart,
}: ComposerProps) {
  const settings = useSettings();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [queueOpen, setQueueOpen] = useState(false);

  const trimmed = value.trim();
  const hasContent = trimmed.length > 0 || attachments.length > 0;
  const canSubmit =
    canSend !== undefined
      ? canSend && !disabled && !sending
      : hasContent && !disabled && !sending;

  useLayoutEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = 'auto';
    const nextHeight = Math.min(node.scrollHeight || 0, 200);
    if (nextHeight > 0) node.style.height = `${nextHeight}px`;
  }, [value]);

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    if (!busy) setQueueOpen(false);
  }, [busy]);

  const handleSend = (delivery?: PromptDelivery) => {
    if (!canSubmit) return;
    onSend(delivery ?? (busy ? 'steer' : undefined));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    const modifier = event.metaKey || event.ctrlKey;
    const shouldSend = settings.sendWithEnter || modifier;
    if (!shouldSend) return;
    event.preventDefault();
    if (!canSubmit) return;
    handleSend(busy ? 'steer' : undefined);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length || !onAddFiles) return;
    const room = Math.max(0, maxAttachments - attachments.length);
    if (room === 0) {
      toast({ message: `You can attach up to ${maxAttachments} files.`, tone: 'attention' });
      return;
    }
    let accepted = files.slice(0, room);
    let tooMany = files.length > room;
    let tooLarge = false;
    accepted = accepted.filter((file) => {
      if (file.size > MAX_FILE_BYTES) {
        tooLarge = true;
        return false;
      }
      return true;
    });
    if (tooLarge) toast({ message: 'Files can be up to 20 MB each.', tone: 'attention' });
    if (tooMany) {
      toast({ message: `You can attach up to ${maxAttachments} files.`, tone: 'attention' });
    }
    if (!accepted.length) return;
    try {
      const results = await Promise.all(
        accepted.map(async (file) => ({
          uri: await readFileAsDataUrl(file),
          name: file.name,
          description: file.type || undefined,
        })),
      );
      onAddFiles(results.filter((item) => item.uri));
    } catch {
      toast({ message: "Couldn't read that file.", tone: 'attention' });
    }
  };

  const handleAttachClick = () => {
    if (onAddFiles) fileInputRef.current?.click();
    else onAttach?.();
  };

  const handleMicClick = () => {
    if (onMic) {
      onMic();
      return;
    }
    toast({
      message:
        "Voice typing isn't available on this computer yet. Speech capture needs a desktop speech engine.",
      tone: 'info',
    });
  };

  const resolvedHint =
    hint !== undefined
      ? hint
      : busy
        ? settings.sendWithEnter
          ? 'Enter to steer · Stop to interrupt'
          : 'Ctrl+Enter to steer · Stop to interrupt'
        : settings.sendWithEnter
          ? 'Enter to send · Shift+Enter for a new line'
          : 'Ctrl+Enter to send';

  const showApprovals = typeof onApprovals === 'function';
  const showModel = modelLabel !== undefined;
  const sendAccessibleLabel = sendLabel ?? 'Send';

  return (
    <div className={cn(styles.composer, className)}>
      {above !== undefined && <div className={styles.composerAbove}>{above}</div>}
      <div className={cn(styles.composerPanel, busy && styles.composerPanelBusy)}>
        {attachments.length > 0 && (
          <div className={styles.composerAttachments}>
            {attachments.map((attachment) => (
              <span key={attachment.id} className={styles.composerAttachment}>
                <Icon name={attachment.icon ?? 'file'} size="inline" />
                <span className={styles.composerAttachmentLabel}>{attachment.name}</span>
                {attachment.onRemove && (
                  <button
                    type="button"
                    className={styles.composerAttachmentRemove}
                    onClick={attachment.onRemove}
                    aria-label={`Remove ${attachment.name}`}
                  >
                    <Icon name="close" size={12} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
        <textarea
          ref={textareaRef}
          className={styles.composerTextarea}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          rows={1}
          disabled={disabled}
          maxLength={maxLength}
          aria-label={placeholder}
          data-testid={inputTestId}
        />
        <div className={styles.composerActionsRow}>
          <div className={styles.composerLeft}>
            {(onAddFiles || onAttach) && (
              <button
                type="button"
                className={styles.composerAction}
                onClick={handleAttachClick}
                disabled={disabled}
                aria-label="Attach files"
                title="Attach files"
                data-testid={attachTestId}
              >
                <Icon name="plus" size="sm" />
              </button>
            )}
            {onAddFiles && (
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="*/*"
                style={{ display: 'none' }}
                onChange={(event) => void handleFileChange(event)}
                tabIndex={-1}
                aria-hidden="true"
              />
            )}
            {showApprovals && (
              <button
                type="button"
                className={cn(
                  styles.composerModelChip,
                  approvalsCount > 0 && styles.composerModelChipAttention,
                )}
                onClick={onApprovals}
                data-testid={approvalsTestId}
              >
                {approvalsCount > 0 ? (
                  <span className={styles.composerModelChipDot} aria-hidden="true" />
                ) : (
                  <Icon name="shield" size="inline" />
                )}
                {approvalsCount > 0 ? `Approvals · ${approvalsCount}` : 'Approvals'}
              </button>
            )}
            {showModel &&
              (onModelClick ? (
                <button
                  type="button"
                  className={styles.composerModelChip}
                  onClick={onModelClick}
                  disabled={disabled}
                  data-testid={modelTestId}
                >
                  <Icon name="sparkles" size="inline" />
                  <span className={styles.composerAttachmentLabel}>{modelLabel}</span>
                  <Icon name="chevronDown" size={14} />
                </button>
              ) : (
                <span className={styles.composerModelChip} data-testid={modelTestId}>
                  <Icon name="sparkles" size="inline" />
                  <span className={styles.composerAttachmentLabel}>{modelLabel}</span>
                </span>
              ))}
          </div>
          <div className={styles.composerRight}>
            <button
              type="button"
              className={styles.composerAction}
              onClick={handleMicClick}
              disabled={disabled}
              aria-label="Voice typing"
              title="Voice typing"
              data-testid={micTestId}
            >
              <Icon name="mic" size="sm" />
            </button>
            {busy && onStop && (
              <button
                type="button"
                className={cn(styles.composerAction, styles.composerStop)}
                onClick={onStop}
                disabled={stopping}
                aria-label="Stop"
                title="Stop"
                data-testid={stopTestId}
              >
                {stopping ? <Spinner size={18} /> : <Icon name="stop" size="inline" />}
              </button>
            )}
            <button
              type="button"
              className={cn(styles.composerAction, styles.composerSend)}
              onClick={() => handleSend(busy ? 'steer' : undefined)}
              disabled={!canSubmit}
              aria-label={busy ? `${sendAccessibleLabel} (steer)` : sendAccessibleLabel}
              title={busy ? 'Send now — steers the current run' : sendAccessibleLabel}
              data-testid={sendTestId}
            >
              {sending ? <Spinner size={18} /> : <Icon name="arrowUp" size="sm" />}
            </button>
            {busy && (
              <div className={styles.composerMenuWrap}>
                <button
                  type="button"
                  className={styles.composerAction}
                  onClick={() => setQueueOpen((open) => !open)}
                  disabled={disabled || sending}
                  aria-label="Send options"
                  aria-haspopup="menu"
                  aria-expanded={queueOpen}
                  data-testid={queueTestId}
                >
                  <Icon name="chevronDown" size="sm" />
                </button>
                <Menu
                  open={queueOpen}
                  onClose={() => setQueueOpen(false)}
                  placement="above"
                  ariaLabel="Send options"
                  items={[
                    {
                      label: 'Send now — steers the current run',
                      icon: 'send',
                      onSelect: () => handleSend('steer'),
                      disabled: !canSubmit,
                    },
                    {
                      label: 'Queue for after this run',
                      icon: 'hourglass',
                      onSelect: () => handleSend('queue'),
                      disabled: !canSubmit,
                    },
                  ]}
                />
              </div>
            )}
          </div>
        </div>
      </div>
      {(resolvedHint !== null && resolvedHint !== undefined && resolvedHint !== false) ||
      footerStart !== undefined ? (
        <div className={styles.composerFooter}>
          <span className={styles.composerHint}>
            {footerStart}
            {resolvedHint}
          </span>
        </div>
      ) : null}
    </div>
  );
}
