import { useState, type ReactNode } from 'react';
import type { PromptFileAttachment } from '../../../shared/api/types';
import { Button, CopyButton, Dialog, Icon, Notice, Spinner } from '../../../shared/ui';
import { basename } from '../../../shared/utils/basename';
import { cn } from '../../../shared/utils/cn';
import { formatDuration, formatShortTime } from '../../../shared/utils/time';
import type {
  AssistantTranscriptItem,
  IdleTranscriptItem,
  NormalizedError,
  NormalizedToolBlock,
  ReasoningBlockView,
  TextBlockView,
  ToolContentFileView,
  UserTranscriptItem,
} from '../state/projection';
import {
  assistantFailureError,
  formatErrorDetails,
  isContentFiltered,
  isShellLikeTool,
  isStreamCutError,
} from '../state/projection';
import { Markdown } from './Markdown';
import { ToolCard, ToolGroup } from './ToolCards';
import styles from './conversation.module.css';

export interface FailedReplyActions {
  retrying: boolean;
  continuing: boolean;
  onRetry: () => void;
  onContinue: () => void;
  onSwitchModel: () => void;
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

export function UserMessageView({ item }: { item: UserTranscriptItem }) {
  const [preview, setPreview] = useState<PromptFileAttachment | null>(null);
  const time = item.time > 0 ? formatShortTime(item.time) : '';

  return (
    <>
      <div className={styles.userRow}>
        <div className={styles.userBubble}>
          {item.files.length > 0 && (
            <div className={styles.userAttachments}>
              {item.files.map((file, index) => {
                const label = attachmentLabel(file);
                const image = isImageAttachment(file);
                if (image) {
                  return (
                    <button
                      key={`${file.uri.slice(0, 48)}-${index}`}
                      type="button"
                      className={styles.imageAttachment}
                      onClick={() => setPreview(file)}
                      aria-label={`View ${label}`}
                      title={label}
                    >
                      <img className={styles.imageThumb} src={file.uri} alt={label} />
                    </button>
                  );
                }
                return (
                  <span
                    key={`${file.uri.slice(0, 48)}-${index}`}
                    className={styles.userFileChip}
                    title={label}
                  >
                    <Icon name="file" size="inline" />
                    <span className={styles.userFileChipLabel}>{label}</span>
                  </span>
                );
              })}
            </div>
          )}
          {item.text && <div className={styles.userText}>{item.text}</div>}
          <div className={styles.userFooter}>
            {time && <span className={styles.userTime}>{time}</span>}
            {item.text && (
              <CopyButton
                text={item.text}
                iconOnly
                ariaLabel="Copy message"
                label="Copy message"
                className={styles.userCopy}
                toastMessage="Copied"
              />
            )}
          </div>
        </div>
      </div>
      <Dialog
        open={preview !== null}
        onClose={() => setPreview(null)}
        title={preview ? attachmentLabel(preview) : 'Image preview'}
        data-testid="image-lightbox"
      >
        {preview && (
          <img
            className={styles.lightboxImage}
            src={preview.uri}
            alt={attachmentLabel(preview)}
          />
        )}
      </Dialog>
    </>
  );
}

function ReasoningBlock({
  messageId,
  block,
}: {
  messageId: string;
  block: ReasoningBlockView;
}) {
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const expanded = manualOpen ?? Boolean(block.streaming);
  const durationMs =
    block.time?.created !== undefined && block.time?.completed !== undefined
      ? Math.max(0, block.time.completed - block.time.created)
      : undefined;
  const previewOnly = Boolean(block.streaming) && manualOpen === null;

  return (
    <div className={styles.reasoningBlock}>
      <button
        type="button"
        className={styles.reasoningToggle}
        onClick={() => setManualOpen(!expanded)}
        aria-expanded={expanded}
        data-testid={`chat-reasoning-${messageId}-${block.ordinal}`}
      >
        <span
          className={cn(styles.reasoningIcon, block.streaming && styles.reasoningIconLive)}
          aria-hidden="true"
        >
          <Icon name="sparkles" size="inline" />
        </span>
        <span className={styles.reasoningLabel}>
          {block.streaming ? 'Thinking…' : 'Thought'}
        </span>
        {durationMs !== undefined && (
          <span className={styles.reasoningDuration}>{formatDuration(durationMs)}</span>
        )}
        <span className={styles.reasoningChevron} aria-hidden="true">
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
        </span>
      </button>
      {expanded && (
        <div
          className={cn(
            styles.reasoningBody,
            previewOnly && styles.reasoningPreviewOnly,
          )}
        >
          <Markdown text={block.text} streaming={block.streaming} />
        </div>
      )}
    </div>
  );
}

function TextBlock({
  messageId,
  block,
  messageStreaming,
}: {
  messageId: string;
  block: TextBlockView;
  messageStreaming: boolean;
}) {
  const streaming = Boolean(block.streaming) || (messageStreaming && false);
  return (
    <div
      className={styles.textBlock}
      data-testid={`chat-text-block-${messageId}-${block.ordinal}`}
    >
      <Markdown text={block.text} streaming={streaming} />
      {block.text && !streaming && (
        <div className={styles.textBlockFooter}>
          <CopyButton
            text={block.text}
            iconOnly
            ariaLabel="Copy message"
            label="Copy message"
            className={styles.textCopy}
            toastMessage="Copied"
          />
        </div>
      )}
    </div>
  );
}

function renderToolBlocks(blocks: NormalizedToolBlock[], now: number): ReactNode[] {
  const nodes: ReactNode[] = [];
  let index = 0;
  while (index < blocks.length) {
    const block = blocks[index];
    if (isShellLikeTool(block.name)) {
      let end = index + 1;
      while (end < blocks.length && isShellLikeTool(blocks[end].name)) end += 1;
      const run = blocks.slice(index, end);
      if (run.length >= 2) {
        nodes.push(<ToolGroup key={`group-${run[0].callId}`} id={run[0].callId} blocks={run} now={now} />);
      } else {
        nodes.push(<ToolCard key={run[0].callId} block={run[0]} now={now} />);
      }
      index = end;
      continue;
    }
    nodes.push(<ToolCard key={block.callId} block={block} now={now} />);
    index += 1;
  }
  return nodes;
}

export interface AssistantMessageViewProps {
  item: AssistantTranscriptItem;
  now: number;
}

export function AssistantMessageView({ item, now }: AssistantMessageViewProps) {
  const hasContent = item.blocks.length > 0;
  const toolBlocks = item.blocks.filter(
    (block): block is NormalizedToolBlock => block.kind === 'tool',
  );

  const rendered: ReactNode[] = [];
  let blockIndex = 0;
  while (blockIndex < item.blocks.length) {
    const block = item.blocks[blockIndex];
    if (block.kind === 'reasoning') {
      rendered.push(
        <ReasoningBlock
          key={`reasoning-${block.ordinal}`}
          messageId={item.id}
          block={block}
        />,
      );
      blockIndex += 1;
      continue;
    }
    if (block.kind === 'text') {
      rendered.push(
        <TextBlock
          key={`text-${block.ordinal}`}
          messageId={item.id}
          block={block}
          messageStreaming={item.streaming}
        />,
      );
      blockIndex += 1;
      continue;
    }
    if (block.kind === 'tool' && isShellLikeTool(block.name)) {
      const run: NormalizedToolBlock[] = [];
      let end = blockIndex;
      while (
        end < item.blocks.length &&
        item.blocks[end].kind === 'tool' &&
        isShellLikeTool((item.blocks[end] as NormalizedToolBlock).name)
      ) {
        run.push(item.blocks[end] as NormalizedToolBlock);
        end += 1;
      }
      if (run.length >= 2) {
        rendered.push(
          <ToolGroup
            key={`group-${run[0].callId}`}
            id={run[0].callId}
            blocks={run}
            now={now}
          />,
        );
      } else {
        rendered.push(<ToolCard key={run[0].callId} block={run[0]} now={now} />);
      }
      blockIndex = end;
      continue;
    }
    if (block.kind === 'tool') {
      rendered.push(<ToolCard key={block.callId} block={block} now={now} />);
    }
    blockIndex += 1;
  }

  return (
    <div
      className={styles.assistantStep}
      data-testid={`assistant-step-${item.id}`}
      data-streaming={item.streaming ? 'true' : undefined}
    >
      {!hasContent && item.streaming && (
        <div className={styles.workingRow} role="status" data-testid={`assistant-working-${item.id}`}>
          <Spinner size={16} />
          <span>Working…</span>
        </div>
      )}
      {rendered}
      {toolBlocks.length === 0 && item.streaming && hasContent && rendered.length === 0 && (
        <div className={styles.workingRow} role="status">
          <Spinner size={16} />
          <span>Working…</span>
        </div>
      )}
    </div>
  );
}

function hasMeaningfulDetails(error: NormalizedError): boolean {
  return Boolean(
    error.type ||
      error.status !== undefined ||
      error.code ||
      (error.raw !== undefined && typeof error.raw !== 'string'),
  );
}

export interface FailedReplyNoticeProps {
  itemId: string;
  error: NormalizedError;
  actionable: boolean;
  canContinue: boolean;
  actions: FailedReplyActions;
}

export function FailedReplyNotice({
  itemId,
  error,
  actionable,
  canContinue,
  actions,
}: FailedReplyNoticeProps) {
  const details = hasMeaningfulDetails(error) ? formatErrorDetails(error) : undefined;
  const actionNode = actionable ? (
    <div className={styles.failedActions}>
      <Button
        variant="secondary"
        size="sm"
        onClick={actions.onRetry}
        loading={actions.retrying}
        disabled={actions.retrying || actions.continuing}
        data-testid="chat-retry"
      >
        Try again
      </Button>
      {canContinue && (
        <Button
          variant="secondary"
          size="sm"
          onClick={actions.onContinue}
          loading={actions.continuing}
          disabled={actions.retrying || actions.continuing}
          data-testid="chat-continue"
        >
          Continue
        </Button>
      )}
      <Button
        variant="ghost"
        size="sm"
        onClick={actions.onSwitchModel}
        disabled={actions.retrying || actions.continuing}
        data-testid="chat-switch-model"
      >
        Switch model
      </Button>
    </div>
  ) : undefined;

  if (!actionable) {
    return (
      <div
        className={styles.failedCompact}
        role="note"
        data-testid={`chat-failed-history-${itemId}`}
      >
        <span className={styles.failedCompactIcon} aria-hidden="true">
          <Icon name="warning" size="inline" />
        </span>
        <span className={styles.failedCompactText}>Reply failed · {error.message}</span>
      </div>
    );
  }

  return (
    <Notice
      tone="attention"
      title="Reply failed"
      message={error.message}
      details={details}
      action={actionNode}
      className={styles.failedNotice}
      data-testid="chat-failed-notice"
    />
  );
}

export function AssistantFailureContent({
  item,
  actionable,
  actions,
}: {
  item: AssistantTranscriptItem;
  actionable: boolean;
  actions: FailedReplyActions;
}) {
  if (isContentFiltered(item)) {
    return (
      <div
        className={styles.contentFilterNotice}
        role="status"
        data-testid={`chat-content-filter-${item.id}`}
      >
        <Icon name="info" size="inline" />
        <span>Reply stopped by the provider.</span>
      </div>
    );
  }
  const error = assistantFailureError(item);
  if (!error) return null;
  const canContinue =
    item.finish === 'length' ||
    isStreamCutError(error) ||
    isStreamCutError(item.retry?.error);
  return (
    <FailedReplyNotice
      itemId={item.id}
      error={error}
      actionable={actionable}
      canContinue={canContinue}
      actions={actions}
    />
  );
}

export function IdleFailureNotice({
  item,
  actionable,
  actions,
}: {
  item: IdleTranscriptItem;
  actionable: boolean;
  actions: FailedReplyActions;
}) {
  const error: NormalizedError = item.error ?? { message: 'The reply failed.' };
  const canContinue = isStreamCutError(error);
  return (
    <FailedReplyNotice
      itemId={item.id}
      error={error}
      actionable={actionable}
      canContinue={canContinue}
      actions={actions}
    />
  );
}

export function ToolBlockFallback({ block, now }: { block: NormalizedToolBlock; now: number }) {
  return <ToolCard block={block} now={now} />;
}
