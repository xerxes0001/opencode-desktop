import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../shared/api/api';
import { errorDetails, toAppError } from '../../shared/api/errors';
import type { PtyInfo } from '../../shared/api/types';
import { useConnection } from '../../shared/state/connection';
import {
  Button,
  Chip,
  Dialog,
  EmptyState,
  IconButton,
  Notice,
  Screen,
  Skeleton,
  Spinner,
  TopBar,
} from '../../shared/ui';
import { cn } from '../../shared/utils/cn';
import { isPtyNotFound, ptyStatusLabel } from './protocol';
import { TerminalSession } from './TerminalSession';
import styles from './terminal.module.css';

interface ScreenFailure {
  title?: string;
  message: string;
  details?: string;
}

function useBack(fallback: string): () => void {
  const navigate = useNavigate();
  return useCallback(() => {
    if (typeof window !== 'undefined' && window.history.length > 1) navigate(-1);
    else navigate(fallback);
  }, [navigate, fallback]);
}

export function TerminalScreen() {
  const navigate = useNavigate();
  const onBack = useBack('/home');
  const connection = useConnection();
  const online = connection.status === 'online';
  const profile = connection.profile;
  const profileId = profile?.id ?? null;

  const [ptys, setPtys] = useState<PtyInfo[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<ScreenFailure | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState<ScreenFailure | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PtyInfo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<ScreenFailure | null>(null);
  const listSeqRef = useRef(0);

  const load = useCallback(
    async (mode: 'initial' | 'refresh' = 'initial') => {
      if (!online) return;
      const seq = ++listSeqRef.current;
      if (mode === 'initial') setLoading(true);
      else setRefreshing(true);
      setLoadError(null);
      try {
        const list = await api.listPtys();
        if (seq !== listSeqRef.current) return;
        setPtys(list);
        setActiveId((current) => {
          if (current && list.some((pty) => pty.id === current)) return current;
          const fallback = list.find((pty) => pty.status === 'running') ?? list[0];
          return fallback?.id ?? null;
        });
        setLoaded(true);
      } catch (cause) {
        if (seq !== listSeqRef.current) return;
        const app = toAppError(cause);
        setLoadError({ message: app.message, details: errorDetails(cause) });
        setLoaded(true);
      } finally {
        if (seq === listSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [online],
  );

  useEffect(() => {
    listSeqRef.current += 1;
    setPtys([]);
    setActiveId(null);
    setLoaded(false);
    setLoading(false);
    setRefreshing(false);
    setLoadError(null);
    setActionError(null);
    setDeleteTarget(null);
    setDeleteError(null);
    if (!online) return undefined;
    void load('initial');
    return () => {
      listSeqRef.current += 1;
    };
  }, [online, profileId, load]);

  useEffect(() => {
    if (ptys.length === 0) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (!activeId || !ptys.some((pty) => pty.id === activeId)) {
      const fallback = ptys.find((pty) => pty.status === 'running') ?? ptys[0];
      setActiveId(fallback?.id ?? null);
    }
  }, [ptys, activeId]);

  const handlePtyUpdate = useCallback((updated: PtyInfo) => {
    setPtys((current) => current.map((pty) => (pty.id === updated.id ? updated : pty)));
  }, []);

  const handlePtyGone = useCallback((ptyId: string) => {
    setPtys((current) => current.filter((pty) => pty.id !== ptyId));
    setActiveId((current) => (current === ptyId ? null : current));
  }, []);

  const handleCreate = async () => {
    if (creating || !online) return;
    setCreating(true);
    setActionError(null);
    try {
      const created = await api.createPty({});
      setPtys((current) => [...current.filter((pty) => pty.id !== created.id), created]);
      setActiveId(created.id);
      setLoaded(true);
    } catch (cause) {
      const app = toAppError(cause);
      setActionError({
        title: 'Couldn’t start a terminal.',
        message: app.message,
        details: errorDetails(cause),
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async () => {
    const target = deleteTarget;
    if (!target || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deletePty(target.id);
      handlePtyGone(target.id);
      setDeleteTarget(null);
    } catch (cause) {
      if (isPtyNotFound(cause)) {
        handlePtyGone(target.id);
        setDeleteTarget(null);
      } else {
        const app = toAppError(cause);
        setDeleteError({ message: app.message, details: errorDetails(cause) });
      }
    } finally {
      setDeleting(false);
    }
  };

  if (!online) {
    const isUnauthorized = connection.status === 'unauthorized';
    const isOffline = connection.status === 'offline';
    return (
      <Screen width="review" data-testid="terminal-screen">
        <TopBar onBack={onBack} title="Terminal" />
        <div className={styles.offlineState} data-testid="terminal-offline">
          {isUnauthorized ? (
            <Notice
              tone="attention"
              title="Server password changed — reconnect"
              message="Enter the current password printed by OpenCode to use terminals on this server."
              details={connection.errorDetail ?? connection.error ?? undefined}
              action={
                profile ? (
                  <Button
                    variant="attention"
                    size="sm"
                    onClick={() =>
                      navigate(`/servers/${encodeURIComponent(profile.id)}?focus=password`)
                    }
                  >
                    Update password
                  </Button>
                ) : undefined
              }
            />
          ) : isOffline ? (
            <Notice
              tone="attention"
              title={`Can’t reach ${profile?.name ?? 'the server'}.`}
              message="Terminals need a live server connection."
              details={connection.errorDetail ?? connection.error ?? undefined}
              action={
                <Button variant="secondary" size="sm" onClick={() => connection.retryNow()}>
                  Retry
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon="terminalSquare"
              title="Terminal unavailable"
              body="Waiting for the server connection…"
              action={
                connection.status === 'connecting' ? (
                  <Spinner label="Connecting to server…" />
                ) : undefined
              }
            />
          )}
        </div>
      </Screen>
    );
  }

  const activePty = ptys.find((pty) => pty.id === activeId) ?? null;
  const listBusy = loading || refreshing || creating;
  const baseUrl = profile?.url ?? '';

  return (
    <Screen
      width="review"
      scroll={false}
      innerClassName={styles.screenInner}
      data-testid="terminal-screen"
    >
      <TopBar
        onBack={onBack}
        title="Terminal"
        trailing={
          <>
            <IconButton
              icon="refresh"
              aria-label="Refresh terminals"
              loading={refreshing}
              disabled={loading || creating}
              onClick={() => void load('refresh')}
              data-testid="terminal-refresh"
            />
            <Button
              variant="tonal"
              size="sm"
              leadingIcon="plus"
              loading={creating}
              disabled={loading || refreshing}
              onClick={() => void handleCreate()}
              data-testid="terminal-new"
            >
              New terminal
            </Button>
          </>
        }
      />

      <div className={styles.body}>
        {actionError && (
          <Notice
            tone="attention"
            title={actionError.title}
            message={actionError.message}
            details={actionError.details}
            data-testid="terminal-action-error"
          />
        )}
        {loadError && ptys.length > 0 && (
          <Notice
            tone="attention"
            title="Couldn’t refresh terminals."
            message="Showing the last loaded list."
            details={loadError.details}
            action={
              <Button variant="secondary" size="sm" onClick={() => void load('refresh')}>
                Retry
              </Button>
            }
            data-testid="terminal-refresh-error"
          />
        )}

        {loading && !loaded ? (
          <div className={styles.statePanel} role="status" aria-label="Loading terminals…">
            <Skeleton rows={3} />
            <span className="sr-only">Loading terminals…</span>
          </div>
        ) : loadError && ptys.length === 0 ? (
          <div className={styles.statePanel}>
            <Notice
              tone="attention"
              title="Couldn’t load terminals."
              message={loadError.message}
              details={loadError.details}
              action={
                <Button variant="secondary" size="sm" onClick={() => void load('initial')}>
                  Retry
                </Button>
              }
              data-testid="terminal-load-error"
            />
          </div>
        ) : ptys.length === 0 ? (
          <div className={styles.statePanel}>
            <EmptyState
              icon="terminalSquare"
              title="No terminals yet"
              body={`Start a shell on ${profile?.name ?? 'this server'}. Terminals keep running on the server while you use the rest of the app.`}
              action={
                <Button
                  variant="primary"
                  leadingIcon="plus"
                  loading={creating}
                  disabled={listBusy}
                  onClick={() => void handleCreate()}
                  data-testid="terminal-empty-new"
                >
                  New terminal
                </Button>
              }
              data-testid="terminal-empty"
            />
          </div>
        ) : (
          <>
            <div className={styles.tabsRow} role="tablist" aria-label="Open terminals">
              {ptys.map((pty) => (
                <button
                  key={pty.id}
                  type="button"
                  role="tab"
                  aria-selected={pty.id === activeId}
                  className={cn(styles.tab, pty.id === activeId && styles.tabSelected)}
                  onClick={() => setActiveId(pty.id)}
                  data-testid={`terminal-tab-${pty.id}`}
                >
                  <span
                    className={cn(
                      styles.statusDot,
                      pty.status === 'running' ? styles.statusRunning : styles.statusExited,
                    )}
                    aria-hidden="true"
                  />
                  <span className={styles.tabLabel}>{pty.title || 'Terminal'}</span>
                </button>
              ))}
            </div>

            {activePty && (
              <>
                <div className={styles.toolbar}>
                  <div className={styles.meta}>
                    <span className={styles.metaTitle}>{activePty.title || 'Terminal'}</span>
                    <span className={styles.metaCwd} title={activePty.cwd}>
                      {activePty.cwd || activePty.command}
                    </span>
                  </div>
                  <div className={styles.toolbarActions}>
                    <Chip
                      tone={activePty.status === 'running' ? 'success' : 'neutral'}
                      data-testid="terminal-status"
                    >
                      {ptyStatusLabel(activePty)}
                    </Chip>
                    <Button
                      variant="ghost"
                      size="sm"
                      leadingIcon="trash"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(activePty);
                      }}
                      data-testid="terminal-close"
                    >
                      Close
                    </Button>
                  </div>
                </div>
                <div className={styles.frame}>
                  <TerminalSession
                    key={activePty.id}
                    pty={activePty}
                    baseUrl={baseUrl}
                    onPtyUpdate={handlePtyUpdate}
                    onPtyGone={handlePtyGone}
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>

      <Dialog
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title={deleteTarget ? `Close ${deleteTarget.title || 'terminal'}?` : 'Close terminal?'}
        description="This ends the shell process and removes its retained output from the server."
        dismissible={!deleting}
        showClose={!deleting}
        data-testid="terminal-close-dialog"
        footer={
          <>
            <Button variant="ghost" disabled={deleting} onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="attentionFill"
              loading={deleting}
              onClick={() => void handleDelete()}
              data-testid="terminal-close-confirm"
            >
              Close terminal
            </Button>
          </>
        }
      >
        {deleteError && (
          <Notice
            tone="attention"
            title="Couldn’t close the terminal."
            message={deleteError.message}
            details={deleteError.details}
            data-testid="terminal-close-error"
          />
        )}
      </Dialog>
    </Screen>
  );
}
