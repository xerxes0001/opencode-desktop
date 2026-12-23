import { memo, useState } from 'react';
import type {
  NormalizedToolBlock,
  ShellTranscriptItem,
  ToolContentFileView,
} from '../state/projection';
import {
  compactJsonPreview,
  formatErrorDetails,
  isShellLikeTool,
  shellExitStatus,
  toolDisplayTitle,
  toolDuration,
  toolInputSummary,
  toolOutputText,
  toolProgressText,
  toolStatusLabel,
} from '../state/projection';
import { CopyButton, Icon, Spinner } from '../../../shared/ui';
import { cn } from '../../../shared/utils/cn';
import { formatDuration, formatShortTime } from '../../../shared/utils/time';
import styles from './conversation.module.css';

function prettyJson(value: unknown): string {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function toolCommand(block: NormalizedToolBlock): string {
  const input = block.state.input ?? {};
  for (const key of ['command', 'cmd', 'script']) {
    const value = input[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return block.state.rawInput?.trim() ?? '';
}

function ToolStatusIcon({ status }: { status: NormalizedToolBlock['state']['status'] }) {
  if (status === 'completed') {
    return (
      <span className={cn(styles.toolStatusIcon, styles.toolStatusSuccess)} aria-hidden="true">
        <Icon name="check" size="inline" />
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className={cn(styles.toolStatusIcon, styles.toolStatusError)} aria-hidden="true">
        <Icon name="warning" size="inline" />
      </span>
    );
  }
  if (status === 'running') {
    return (
      <span className={cn(styles.toolStatusIcon, styles.toolStatusRunning)} aria-hidden="true">
        <Spinner size={16} />
      </span>
    );
  }
  return (
    <span className={cn(styles.toolStatusIcon, styles.toolStatusStreaming)} aria-hidden="true">
      <Spinner size={16} />
    </span>
  );
}

export interface ToolCardProps {
  block: NormalizedToolBlock;
  now?: number;
}

export const ToolCard = memo(function ToolCard({ block, now }: ToolCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const status = block.state.status;
  const isStreaming = status === 'streaming';
  const shell = isShellLikeTool(block.name);
  const title = toolDisplayTitle(block);
  const command = shell ? toolCommand(block) : '';
  const inputSummary = toolInputSummary(block);
  const progressText = toolProgressText(block.state.metadata);
  const outputText = toolOutputText(block.state.content);
  const fileEntries = (block.state.content ?? []).filter(
    (entry): entry is ToolContentFileView => entry.type === 'file',
  );
  const durationMs = toolDuration(block, now);
  const durationLabel =
    durationMs !== undefined && status !== 'streaming' && durationMs >= 0
      ? formatDuration(durationMs)
      : undefined;
  const statusLabel = toolStatusLabel(block);
  const errorDetails = formatErrorDetails(block.state.error);
  const rawPreview = compactJsonPreview(block.state.rawInput);
  const hasOutput = Boolean(outputText) || fileEntries.length > 0;
  const isLongOutput = outputText.length > 360 || outputText.split('\n').length > 6;
  const displayTitle = shell && expanded && command ? `Shell · ${command}` : title;
  const hasExpandable = !isStreaming;

  return (
    <div
      className={cn(styles.toolCard, status === 'error' && styles.toolCardError)}
      data-testid={`tool-card-${block.callId}`}
      data-tool-id={block.callId}
      data-tool-status={status}
    >
      <button
        type="button"
        className={styles.toolHeader}
        onClick={() => hasExpandable && setExpanded((value) => !value)}
        aria-expanded={hasExpandable ? expanded : undefined}
        disabled={!hasExpandable}
      >
        <ToolStatusIcon status={status} />
        <span className={styles.toolHeading}>
          <span className={styles.toolTitle}>{displayTitle}</span>
          {!isStreaming && shell && command && !expanded && (
            <span className={styles.toolCommandPreview}>{command}</span>
          )}
          {!shell && !expanded && inputSummary && (
            <span className={styles.toolCommandPreview}>{inputSummary}</span>
          )}
        </span>
        <span className={styles.toolMeta}>
          <span
            className={cn(
              styles.toolStatusLabel,
              status === 'error' && styles.toolStatusLabelError,
              status === 'completed' && styles.toolStatusLabelSuccess,
            )}
          >
            {statusLabel}
            {durationLabel ? ` · ${durationLabel}` : ''}
          </span>
          {hasExpandable && (
            <span className={styles.toolChevron} aria-hidden="true">
              <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
            </span>
          )}
        </span>
      </button>

      {isStreaming && (
        <div className={styles.toolStreamingPreview}>
          {rawPreview ? (
            <pre className={styles.toolMonoPreview}>{rawPreview}</pre>
          ) : (
            <span className={styles.toolQuietText}>Waiting for tool input…</span>
          )}
        </div>
      )}

      {status === 'running' && progressText && (
        <div className={styles.toolProgressPreview}>
          <pre className={styles.toolMonoPreview}>{progressText}</pre>
        </div>
      )}

      {status === 'error' && block.state.error && (
        <div className={styles.toolErrorMessage}>{block.state.error.message}</div>
      )}

      {expanded && !isStreaming && (
        <div className={styles.toolBody}>
          {shell && command && (
            <div className={styles.toolSection}>
              <div className={styles.toolSectionLabel}>Command</div>
              <pre className={styles.toolCodeBlock}>{command}</pre>
            </div>
          )}

          <div className={styles.toolSection}>
            <div className={styles.toolSectionLabel}>Input</div>
            {block.state.input ? (
              <pre className={styles.toolCodeBlock}>{prettyJson(block.state.input)}</pre>
            ) : block.state.rawInput ? (
              <pre className={styles.toolCodeBlock}>{block.state.rawInput}</pre>
            ) : (
              <div className={styles.toolQuietText}>No input</div>
            )}
          </div>

          {status === 'error' && errorDetails && (
            <div className={styles.toolSection}>
              <div className={styles.toolSectionLabel}>Error</div>
              <pre className={styles.toolCodeBlock}>{errorDetails}</pre>
            </div>
          )}

          {(status === 'completed' || status === 'error') && (
            <div className={styles.toolSection}>
              <div className={styles.toolOutputHeader}>
                <span className={styles.toolSectionLabel}>Output</span>
                {outputText && (
                  <CopyButton
                    text={outputText}
                    iconOnly
                    ariaLabel="Copy output"
                    label="Copy output"
                    className={styles.toolCopyButton}
                    toastMessage="Copied"
                  />
                )}
              </div>
              {outputText ? (
                <>
                  <pre
                    className={cn(
                      styles.toolOutput,
                      showAll ? styles.toolOutputFull : styles.toolOutputClipped,
                    )}
                  >
                    {outputText}
                  </pre>
                  {isLongOutput && (
                    <button
                      type="button"
                      className={styles.toolTextAction}
                      onClick={() => setShowAll((value) => !value)}
                      aria-expanded={showAll}
                    >
                      {showAll ? 'Show less' : 'Show all'}
                    </button>
                  )}
                </>
              ) : fileEntries.length === 0 ? (
                <div className={styles.toolQuietText}>No output</div>
              ) : null}
              {fileEntries.length > 0 && (
                <div className={styles.toolFiles}>
                  {fileEntries.map((file, index) => (
                    <span key={`${file.uri}-${index}`} className={styles.fileChip}>
                      <Icon name="file" size="inline" />
                      <span className={styles.fileChipLabel}>
                        {file.name || file.uri}
                      </span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {status === 'running' && (
            <div className={styles.toolSection}>
              <div className={styles.toolSectionLabel}>Metadata</div>
              {block.state.metadata ? (
                <pre className={styles.toolCodeBlock}>
                  {prettyJson(block.state.metadata)}
                </pre>
              ) : (
                <div className={styles.toolQuietText}>No metadata yet</div>
              )}
            </div>
          )}

          {status === 'completed' && block.state.metadata && (
            <div className={styles.toolSection}>
              <div className={styles.toolSectionLabel}>Metadata</div>
              <pre className={styles.toolCodeBlock}>
                {prettyJson(block.state.metadata)}
              </pre>
            </div>
          )}

          <div className={styles.toolDetailsFooter}>
            <span className={styles.toolDetailChip}>Tool: {block.name}</span>
            {block.time?.created ? (
              <span className={styles.toolDetailMeta}>
                Started {formatShortTime(block.time.created)}
              </span>
            ) : null}
            {block.state.error?.type ? (
              <span className={styles.toolDetailChip}>{block.state.error.type}</span>
            ) : null}
            {block.state.error?.status !== undefined ? (
              <span className={styles.toolDetailChip}>HTTP {block.state.error.status}</span>
            ) : null}
            {block.state.error?.code ? (
              <span className={styles.toolDetailChip}>{block.state.error.code}</span>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
});

export interface ToolGroupProps {
  id: string;
  blocks: NormalizedToolBlock[];
  now?: number;
}

export const ToolGroup = memo(function ToolGroup({ id, blocks, now }: ToolGroupProps) {
  const active = blocks.some(
    (block) => block.state.status === 'running' || block.state.status === 'streaming',
  );
  const [manualOpen, setManualOpen] = useState<boolean | null>(null);
  const expanded = manualOpen ?? active;
  const firstCommand = blocks[0] ? toolCommand(blocks[0]) : '';
  const durations = blocks
    .map((block) => toolDuration(block, now))
    .filter((value): value is number => value !== undefined);
  const elapsed = durations.length ? Math.max(...durations) : undefined;
  const allComplete = blocks.every((block) => block.state.status === 'completed');
  const hasError = blocks.some((block) => block.state.status === 'error');

  return (
    <div className={styles.toolGroup}>
      <button
        type="button"
        className={styles.toolGroupHeader}
        onClick={() => setManualOpen(!expanded)}
        aria-expanded={expanded}
        data-testid={`tool-group-${id}`}
        data-tool-ids={blocks.map((block) => block.callId).join(' ')}
      >
        <span
          className={cn(
            styles.toolGroupIcon,
            active && styles.toolStatusRunning,
            allComplete && styles.toolStatusSuccess,
            hasError && styles.toolStatusError,
          )}
          aria-hidden="true"
        >
          {active ? (
            <Spinner size={16} />
          ) : hasError ? (
            <Icon name="warning" size="inline" />
          ) : (
            <Icon name="terminalSquare" size="inline" />
          )}
        </span>
        <span className={styles.toolGroupText}>
          <span className={styles.toolGroupTitle}>
            Ran {blocks.length} command{blocks.length === 1 ? '' : 's'}
          </span>
          {firstCommand && !expanded && (
            <span className={styles.toolGroupPreview}>{firstCommand}</span>
          )}
        </span>
        <span className={styles.toolGroupMeta}>
          {elapsed !== undefined && <span>{formatDuration(elapsed)}</span>}
          <span className={styles.toolChevron} aria-hidden="true">
            <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={16} />
          </span>
        </span>
      </button>
      {expanded && (
        <div className={styles.toolGroupBody}>
          {blocks.map((block) => (
            <ToolCard key={block.callId} block={block} now={now} />
          ))}
        </div>
      )}
    </div>
  );
});

export interface ShellCardProps {
  item: ShellTranscriptItem;
}

export const ShellCard = memo(function ShellCard({ item }: ShellCardProps) {
  const [showAll, setShowAll] = useState(false);
  const output = item.output?.output ?? '';
  const state = shellExitStatus(item);
  const isLong = output.length > 360 || output.split('\n').length > 6;

  return (
    <div
      className={cn(
        styles.toolCard,
        styles.shellCard,
        state.tone === 'attention' && styles.toolCardError,
      )}
      data-testid={`shell-card-${item.shellId}`}
      data-shell-status={item.status}
    >
      <div className={styles.toolHeaderStatic}>
        <span
          className={cn(
            styles.toolStatusIcon,
            state.tone === 'running' && styles.toolStatusRunning,
            state.tone === 'success' && styles.toolStatusSuccess,
            state.tone === 'attention' && styles.toolStatusError,
          )}
          aria-hidden="true"
        >
          {state.tone === 'running' ? (
            <Spinner size={16} />
          ) : state.tone === 'success' ? (
            <Icon name="check" size="inline" />
          ) : (
            <Icon name="warning" size="inline" />
          )}
        </span>
        <span className={styles.shellHeading}>
          <span className={styles.shellLabel}>Shell</span>
          <span className={styles.shellCommand} title={item.command}>
            {item.command || 'command'}
          </span>
        </span>
        <span
          className={cn(
            styles.toolStatusLabel,
            state.tone === 'success' && styles.toolStatusLabelSuccess,
            state.tone === 'attention' && styles.toolStatusLabelError,
          )}
        >
          {state.label}
        </span>
      </div>

      {output ? (
        <div className={styles.shellOutputWrap}>
          <div className={styles.toolOutputHeader}>
            <span className={styles.toolSectionLabel}>Output</span>
            <CopyButton
              text={output}
              iconOnly
              ariaLabel="Copy output"
              label="Copy output"
              className={styles.toolCopyButton}
              toastMessage="Copied"
            />
          </div>
          <pre
            className={cn(
              styles.shellOutput,
              showAll ? styles.shellOutputFull : styles.shellOutputClipped,
            )}
          >
            {output}
          </pre>
          <div className={styles.shellOutputFooter}>
            {item.output?.truncated && (
              <span className={styles.toolQuietText}>Output was truncated by the server.</span>
            )}
            {isLong && (
              <button
                type="button"
                className={styles.toolTextAction}
                onClick={() => setShowAll((value) => !value)}
                aria-expanded={showAll}
              >
                {showAll ? 'Show less' : 'Show all'}
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={styles.shellEmptyOutput}>
          {state.tone === 'running' ? 'Waiting for output…' : 'No output'}
        </div>
      )}
    </div>
  );
});
