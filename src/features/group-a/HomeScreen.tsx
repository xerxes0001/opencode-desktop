import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FormInfo, PermissionRequest, SessionInfo } from '../../shared/api/types';
import { errorDetails } from '../../shared/api/errors';
import { useApprovalsStore } from '../../shared/state/approvals';
import { useConnection } from '../../shared/state/connection';
import { useSessionsStore } from '../../shared/state/sessions';
import { Button, Chip, EmptyState, Icon, IconButton, Mark, Notice, Screen, SectionLabel, Skeleton } from '../../shared/ui';
import { FormRequestCard, PermissionCard } from '../group-c';
import styles from './group-a.module.css';
import { ServerSwitchSheet } from './ServerSwitchSheet';
import { SessionRow } from './SessionRow';
import { handleSessionListKeyDown } from './utils';

let preservedRunningOnly = false;

type DecisionItem =
  | { kind: 'permission'; item: PermissionRequest }
  | { kind: 'form'; item: FormInfo };

export function HomeScreen() {
  const navigate = useNavigate();
  const conn = useConnection();
  const sessionsState = useSessionsStore();
  const approvals = useApprovalsStore();
  const [runningOnly, setRunningOnlyState] = useState(preservedRunningOnly);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const { sessions, active, loading, loadingMore, error, cursorNext, hydrated } = sessionsState;
  const profile = conn.profile;
  const offlineOrUnauth = conn.status === 'offline' || conn.status === 'unauthorized';

  const setRunningOnly = (value: boolean) => {
    preservedRunningOnly = value;
    setRunningOnlyState(value);
  };

  // Load / reload when the active profile changes; clear any All-conversations
  // search query left in the shared store so Home always shows all projects.
  useEffect(() => {
    if (!profile) return;
    if (sessionsState.query) {
      void sessionsState.search('');
    } else {
      void sessionsState.refresh();
    }
    void sessionsState.refreshActive();
    void approvals.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  const runningSessions = useMemo(
    () => sessions.filter((s) => active[s.id] && active[s.id].type !== 'idle'),
    [sessions, active],
  );
  const runningCount = runningSessions.length;
  const hasRunning = runningCount > 0;

  useEffect(() => {
    const delay = hasRunning ? 1000 : 60_000;
    const t = setInterval(() => setNow(Date.now()), delay);
    return () => clearInterval(t);
  }, [hasRunning]);

  const permissions = useMemo(() => Object.values(approvals.permissions), [approvals.permissions]);
  const forms = useMemo(() => Object.values(approvals.forms), [approvals.forms]);
  const pendingCount = permissions.length + forms.length;

  const decisionItems: DecisionItem[] = useMemo(() => {
    const items: DecisionItem[] = [
      ...permissions.map((item) => ({ kind: 'permission' as const, item })),
      ...forms.map((item) => ({ kind: 'form' as const, item })),
    ];
    return items.slice(0, 3);
  }, [permissions, forms]);

  const decisionSessionIds = useMemo(
    () => new Set(decisionItems.map((d) => d.item.sessionID)),
    [decisionItems],
  );

  const rightNowRunning = runningSessions.filter((s) => !decisionSessionIds.has(s.id));

  const recentSessions = useMemo(() => {
    if (runningOnly) return [];
    return sessions.filter((s) => !(active[s.id] && active[s.id].type !== 'idle'));
  }, [sessions, active, runningOnly]);

  const openSession = (session: SessionInfo) => navigate(`/session/${encodeURIComponent(session.id)}`);

  const isLoadingFirst = loading && sessions.length === 0 && !hydrated;
  const isMainEmpty =
    !isLoadingFirst && hydrated && sessions.length === 0 && pendingCount === 0 && !error;

  const statusDotClass =
    conn.status === 'online'
      ? styles.dotOnline
      : conn.status === 'offline' || conn.status === 'unauthorized'
        ? styles.dotOffline
        : conn.status === 'connecting'
          ? styles.dotConnecting
          : styles.dotIdle;
  const statusLabel =
    conn.status === 'online'
      ? 'Connected'
      : conn.status === 'offline'
        ? 'Offline'
        : conn.status === 'unauthorized'
          ? 'Password changed'
          : conn.status === 'connecting'
            ? 'Connecting'
            : 'Not checked';

  const stale = offlineOrUnauth || Boolean(error && sessions.length > 0);

  return (
    <Screen width="home">
      <div className={styles.stack} onKeyDown={handleSessionListKeyDown}>
        <header className={styles.homeHeader} data-testid="home-header">
          <div className={styles.homeTitleRow}>
            <div className={styles.brandLeft}>
              <Mark icon="terminalSquare" tone="accent" size="sm" />
              <h1 className={styles.brandTitle}>Conversations</h1>
            </div>
            <div className={styles.headerActions}>
              <IconButton
                icon="search"
                aria-label="Search conversations"
                data-testid="home-search"
                onClick={() => navigate('/conversations?focus=search')}
              />
              <IconButton
                icon="terminalSquare"
                aria-label="Terminal"
                data-testid="home-terminal"
                onClick={() => navigate('/terminal')}
              />
              <IconButton
                icon="settings"
                aria-label="Settings"
                data-testid="home-settings"
                onClick={() => navigate('/settings')}
              />
            </div>
          </div>

          <div className={styles.filterRow}>
            <button
              type="button"
              className={styles.serverChip}
              data-testid="home-server-chip"
              aria-label={`Server ${profile?.name ?? ''}, ${statusLabel}. Switch server`}
              onClick={() => setSwitchOpen(true)}
            >
              <Icon name="laptop" size="inline" />
              <span className={styles.truncate}>{profile?.name ?? 'No server'}</span>
              <span className={`${styles.statusDot} ${statusDotClass}`} aria-hidden="true" />
              <Icon name="chevronDown" size="inline" />
            </button>
            {pendingCount > 0 && (
              <Chip tone="attention" icon="shield" title="Requests waiting for your decision">
                Requests · {pendingCount}
              </Chip>
            )}
          </div>

          <div className={styles.filterRow} role="group" aria-label="Filter conversations">
            <Chip
              selected={!runningOnly}
              onClick={() => setRunningOnly(false)}
              data-testid="home-filter-all"
            >
              All projects
            </Chip>
            {runningCount > 0 && (
              <Chip
                selected={runningOnly}
                onClick={() => setRunningOnly(true)}
                data-testid="home-filter-running"
              >
                Running · {runningCount}
              </Chip>
            )}
          </div>
        </header>

        {(error || isLoadingFirst) && sessions.length === 0 && !isLoadingFirst && (
          <Notice
            tone="attention"
            title="Couldn’t load conversations."
            details={error ? errorDetails(error) : undefined}
            action={
              <Button variant="secondary" size="sm" onClick={() => void sessionsState.refresh()}>
                Retry
              </Button>
            }
          />
        )}

        {error && sessions.length > 0 && (
          <Notice
            tone="attention"
            title="Couldn’t load conversations."
            message="Showing the last loaded list."
            details={errorDetails(error)}
            action={
              <Button variant="secondary" size="sm" onClick={() => void sessionsState.refresh()}>
                Retry
              </Button>
            }
          />
        )}

        <div className={stale ? styles.stale : undefined}>
          {isLoadingFirst ? (
            <div role="status" aria-label="Loading conversations…">
              <Skeleton rows={4} />
              <span className="sr-only">Loading conversations…</span>
            </div>
          ) : isMainEmpty ? (
            <div data-testid="home-empty">
              <EmptyState
                icon="message"
                title="No conversations yet"
                body="Start a conversation and it will show up here."
                action={
                  <Button variant="primary" onClick={() => navigate('/new')}>
                    Start a conversation
                  </Button>
                }
              />
            </div>
          ) : (
            <>
              {(pendingCount > 0 || runningSessions.length > 0) && (
                <section data-testid="home-right-now" aria-label="Right now" className={styles.stack}>
                  <SectionLabel
                    trailing={
                      pendingCount > 0 ? (
                        <Button variant="ghost" size="sm" onClick={() => navigate('/requests')}>
                          Requests
                        </Button>
                      ) : undefined
                    }
                  >
                    Right now
                  </SectionLabel>

                  {decisionItems.length > 0 && (
                    <div className={styles.stackTight}>
                      {decisionItems.map((d) =>
                        d.kind === 'permission' ? (
                          <PermissionCard
                            key={d.item.id}
                            request={d.item}
                            variant="compact"
                            context="home"
                            testIdPrefix="needs-decision-card"
                          />
                        ) : (
                          <FormRequestCard
                            key={d.item.id}
                            form={d.item}
                            testIdPrefix="needs-decision-card"
                          />
                        ),
                      )}
                      {pendingCount > decisionItems.length && (
                        <div className={styles.linkRow}>
                          <Button variant="tertiary" size="sm" onClick={() => navigate('/requests')}>
                            View all
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {rightNowRunning.length > 0 && (
                    <div className={styles.sessionGroup}>
                      {rightNowRunning.map((session) => {
                        const pendingHere = permissions.some((p) => p.sessionID === session.id);
                        return (
                          <div key={session.id}>
                            <SessionRow
                              session={session}
                              active={active[session.id]}
                              variant="running"
                              now={now}
                              testId={`home-session-row-${session.id}`}
                              onOpen={openSession}
                            />
                            {pendingHere && (
                              <span className="sr-only">Waiting for you…</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {runningOnly && runningSessions.length === 0 && (
                <div className={styles.listCard}>
                  <div className={styles.stackTight}>
                    <span className={styles.choiceTitle}>No running conversations</span>
                    <div className={styles.linkRow}>
                      <Button variant="tertiary" size="sm" onClick={() => setRunningOnly(false)}>
                        Show all
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {!runningOnly && recentSessions.length > 0 && (
                <section aria-label="Recent" className={styles.stack}>
                  <SectionLabel>Recent</SectionLabel>
                  <div className={styles.sessionGroup}>
                    {recentSessions.map((session) => (
                      <SessionRow
                        key={session.id}
                        session={session}
                        active={active[session.id] ?? null}
                        variant="recent"
                        now={now}
                        testId={`home-session-row-${session.id}`}
                        onOpen={openSession}
                      />
                    ))}
                  </div>
                </section>
              )}

              {cursorNext && (
                <Button
                  variant="secondary"
                  fullWidth
                  loading={loadingMore}
                  data-testid="home-load-more"
                  onClick={() => void sessionsState.loadMore()}
                >
                  Load more
                </Button>
              )}

              <button
                type="button"
                className={styles.footerBar}
                data-testid="home-all-conversations"
                onClick={() => navigate('/conversations')}
              >
                <span>
                  All conversations <span className={styles.secondaryText}>{sessions.length}</span>
                </span>
                <Icon name="chevronRight" size="sm" />
              </button>
            </>
          )}
        </div>
      </div>

      <button
        type="button"
        className={styles.fab}
        aria-label="New conversation"
        title={offlineOrUnauth ? 'New conversation unavailable while offline' : 'New conversation'}
        data-testid="home-fab-new"
        disabled={offlineOrUnauth}
        onClick={() => navigate('/new')}
      >
        <Icon name="plus" size="md" />
      </button>

      <ServerSwitchSheet
        open={switchOpen}
        onClose={() => setSwitchOpen(false)}
        onSwitched={() => {
          void sessionsState.refresh();
          void sessionsState.refreshActive();
          void approvals.refresh();
        }}
      />
    </Screen>
  );
}
