import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import type { PromptDelivery, PromptFileAttachment } from '../../../shared/api/types';
import { useSettings } from '../../../shared/state/settings';
import { toast } from '../../../shared/state/toast';
import { Button, Icon, Menu, Sheet, Spinner } from '../../../shared/ui';
import { basename } from '../../../shared/utils/basename';
import { cn } from '../../../shared/utils/cn';
import styles from './conversation.module.css';

const MAX_ATTACHMENTS = 5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(file);
  });
}

function attachmentLabel(file: PromptFileAttachment): string {
  if (file.name?.trim()) return file.name.trim();
  if (file.uri.startsWith('data:')) return file.description?.trim() || 'Attachment';
  return basename(file.uri.split('?')[0]) || 'Attachment';
}

function isImageAttachment(file: PromptFileAttachment): boolean {
  if (file.uri.startsWith('data:image/')) return true;
  return /\.(png|jpe?g|gif|webp|svg|bmp|avif)(\?|#|$)/i.test(file.name ?? file.uri);
}

export interface ConversationComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: (delivery?: PromptDelivery) => void;
  busy: boolean;
  onStop: () => void;
  stopping: boolean;
  sending: boolean;
  disabled?: boolean;
  offline?: boolean;
  placeholder?: string;
  attachments: PromptFileAttachment[];
  onAddFiles: (files: PromptFileAttachment[]) => void;
  onRemoveAttachment: (index: number) => void;
  approvalsCount: number;
  modelLabel: string;
  onModelClick: () => void;
  focusRequest?: number;
  autoFocus?: boolean;
}

export function ConversationComposer({
  value,
  onChange,
  onSend,
  busy,
  onStop,
  stopping,
  sending,
  disabled = false,
  offline = false,
  placeholder = 'Ask OpenCode…',
  attachments,
  onAddFiles,
  onRemoveAttachment,
  approvalsCount,
  modelLabel,
  onModelClick,
  focusRequest = 0,
  autoFocus = false,
}: ConversationComposerProps) {
  const navigate = useNavigate();
  const settings = useSettings();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [approvalsInfoOpen, setApprovalsInfoOpen] = useState(false);
  const [voiceInfoOpen, setVoiceInfoOpen] = useState(false);

  const trimmed = value.trim();
  const canSubmit = !disabled && !sending && (trimmed.length > 0 || attachments.length > 0);

  useLayoutEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    if (typeof node.scrollHeight === 'number' && node.scrollHeight > 0) {
      node.style.height = 'auto';
      node.style.height = `${Math.min(node.scrollHeight, 200)}px`;
    }
  }, [value]);

  useEffect(() => {
    if (!busy) setMenuOpen(false);
  }, [busy]);

  useEffect(() => {
    if (autoFocus && !disabled) {
      const timer = setTimeout(() => textareaRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [autoFocus, disabled]);

  useEffect(() => {
    if (focusRequest > 0 && !disabled) {
      const timer = setTimeout(() => textareaRef.current?.focus(), 0);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [focusRequest, disabled]);

  const submit = (delivery?: PromptDelivery) => {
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
    submit(busy ? 'steer' : undefined);
  };

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length || disabled) return;
    const room = Math.max(0, MAX_ATTACHMENTS - attachments.length);
    if (room === 0) {
      toast({ message: `You can attach up to ${MAX_ATTACHMENTS} files.`, tone: 'attention' });
      return;
    }
    const accepted: File[] = [];
    let tooMany = false;
    let tooLarge = false;
    files.forEach((file, index) => {
      if (index >= room) {
        tooMany = true;
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        tooLarge = true;
        return;
      }
      accepted.push(file);
    });
    if (tooMany) {
      toast({ message: `You can attach up to ${MAX_ATTACHMENTS} files.`, tone: 'attention' });
    }
    if (tooLarge) {
      toast({ message: 'Files can be up to 20 MB each.', tone: 'attention' });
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
      const filtered = results.filter((item) => item.uri);
      if (filtered.length) onAddFiles(filtered as PromptFileAttachment[]);
    } catch {
      toast({ message: 'Couldn’t read that file.', tone: 'attention' });
    }
  };

  const handleAttachClick = () => {
    if (disabled) return;
    fileInputRef.current?.click();
  };

  const handleApprovalsClick = () => {
    if (disabled) return;
    if (approvalsCount > 0) {
      navigate('/requests');
      return;
    }
    setApprovalsInfoOpen(true);
  };

  const handleVoiceSettings = () => {
    setVoiceInfoOpen(false);
    navigate('/settings/voice');
  };

  const deliveryClasses = busy ? styles.composerBusy : undefined;

  return (
    <div className={styles.composerDock}>
      <div
        className={cn(styles.composer, deliveryClasses)}
        data-testid="chat-composer"
        data-busy={busy ? 'true' : undefined}
      >
        {attachments.length > 0 && (
          <div className={styles.composerAttachments}>
            {attachments.map((file, index) => {
              const label = attachmentLabel(file);
              const image = isImageAttachment(file);
              return (
                <span
                  key={`${file.uri.slice(0, 40)}-${index}`}
                  className={styles.composerAttachment}
                  title={label}
                >
                  {image ? (
                    <img
                      className={styles.composerAttachmentThumb}
                      src={file.uri}
                      alt={label}
                    />
                  ) : (
                    <Icon name="file" size="inline" />
                  )}
                  <span className={styles.composerAttachmentLabel}>{label}</span>
                  <button
                    type="button"
                    className={styles.composerAttachmentRemove}
                    onClick={() => onRemoveAttachment(index)}
                    aria-label={`Remove ${label}`}
                    disabled={disabled}
                  >
                    <Icon name="close" size={12} />
                  </button>
                </span>
              );
            })}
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
          aria-label={placeholder}
          data-testid="composer-input"
        />

        <div className={styles.composerActionsRow}>
          <div className={styles.composerLeft}>
            <button
              type="button"
              className={styles.composerAction}
              onClick={handleAttachClick}
              disabled={disabled}
              aria-label="Attach files"
              title="Attach files"
              data-testid="composer-attach"
            >
              <Icon name="plus" size="sm" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="*/*"
              className={styles.hiddenFileInput}
              onChange={(event) => void handleFileChange(event)}
              tabIndex={-1}
              aria-hidden="true"
              data-testid="composer-file-input"
            />

            <button
              type="button"
              className={cn(
                styles.composerChip,
                approvalsCount > 0 && styles.composerChipAttention,
              )}
              onClick={handleApprovalsClick}
              disabled={disabled}
              data-testid="composer-approvals"
            >
              {approvalsCount > 0 ? (
                <span className={styles.composerChipDot} aria-hidden="true" />
              ) : (
                <Icon name="shield" size="inline" />
              )}
              <span>
                {approvalsCount > 0 ? `Approvals · ${approvalsCount}` : 'Approvals'}
              </span>
            </button>

            <button
              type="button"
              className={styles.composerChip}
              onClick={onModelClick}
              disabled={disabled}
              title={modelLabel}
              data-testid="composer-model-chip"
            >
              <Icon name="sparkles" size="inline" />
              <span className={styles.composerModelLabel}>{modelLabel}</span>
              <Icon name="chevronDown" size={14} />
            </button>
          </div>

          <div className={styles.composerRight}>
            <button
              type="button"
              className={styles.composerAction}
              onClick={() => {
                if (!disabled) setVoiceInfoOpen(true);
              }}
              disabled={disabled}
              aria-label="Voice typing"
              title="Voice typing"
              data-testid="composer-mic"
            >
              <Icon name="mic" size="sm" />
            </button>

            {busy && (
              <button
                type="button"
                className={cn(styles.composerAction, styles.composerStop)}
                onClick={onStop}
                disabled={disabled || stopping || offline}
                aria-label="Stop"
                title="Stop"
                data-testid="chat-stop-button"
              >
                {stopping ? <Spinner size={18} /> : <Icon name="stop" size="sm" />}
              </button>
            )}

            <button
              type="button"
              className={cn(styles.composerAction, styles.composerSend)}
              onClick={() => submit(busy ? 'steer' : undefined)}
              disabled={!canSubmit}
              aria-label={busy ? 'Send now' : 'Send'}
              title={busy ? 'Send now — steers the current run' : 'Send'}
              data-testid="chat-send-button"
            >
              {sending ? <Spinner size={18} /> : <Icon name="arrowUp" size="sm" />}
            </button>

            {busy && (
              <Menu
                open={menuOpen && !disabled && !sending && !stopping && !offline}
                onClose={() => setMenuOpen(false)}
                placement="above"
                align="end"
                ariaLabel="Send options"
                data-testid="send-delivery-menu-panel"
                items={[
                  {
                    label: 'Send now — steers the current run',
                    icon: 'send',
                    onSelect: () => submit('steer'),
                    disabled: !canSubmit,
                    'data-testid': 'send-delivery-steer',
                  },
                  {
                    label: 'Queue for after this run',
                    icon: 'hourglass',
                    onSelect: () => submit('queue'),
                    disabled: !canSubmit,
                    'data-testid': 'send-delivery-queue',
                  },
                ]}
              >
                <button
                  type="button"
                  className={styles.composerAction}
                  onClick={() => setMenuOpen((open) => !open)}
                  disabled={disabled || sending || stopping || offline}
                  aria-label="Send options"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  data-testid="send-delivery-menu"
                >
                  <Icon name="chevronDown" size="sm" />
                </button>
              </Menu>
            )}
          </div>
        </div>
      </div>

      <Sheet
        open={approvalsInfoOpen}
        onClose={() => setApprovalsInfoOpen(false)}
        title="Approvals"
        data-testid="composer-approvals-sheet"
        footer={
          <div className={styles.sheetActionStack}>
            <Button
              variant="primary"
              size="md"
              fullWidth
              leadingIcon="shield"
              onClick={() => {
                setApprovalsInfoOpen(false);
                navigate('/requests');
              }}
            >
              Open requests
            </Button>
            <Button
              variant="ghost"
              size="md"
              fullWidth
              onClick={() => setApprovalsInfoOpen(false)}
            >
              Close
            </Button>
          </div>
        }
      >
        <p className={styles.sheetCopy}>
          OpenCode asks before running sensitive tools. You can answer requests here or on
          the Requests page.
        </p>
      </Sheet>

      <Sheet
        open={voiceInfoOpen}
        onClose={() => setVoiceInfoOpen(false)}
        title="Voice typing"
        data-testid="composer-voice-sheet"
        footer={
          <div className={styles.sheetActionStack}>
            <Button
              variant="primary"
              size="md"
              fullWidth
              leadingIcon="mic"
              onClick={handleVoiceSettings}
            >
              Voice settings
            </Button>
            <Button
              variant="ghost"
              size="md"
              fullWidth
              onClick={() => setVoiceInfoOpen(false)}
            >
              Close
            </Button>
          </div>
        }
      >
        <p className={styles.sheetCopy}>
          Voice typing isn’t available on this computer yet. Speech capture needs a desktop
          speech engine.
        </p>
      </Sheet>
    </div>
  );
}
