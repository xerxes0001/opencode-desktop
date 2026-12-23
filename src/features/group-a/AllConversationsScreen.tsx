import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { errorDetails } from '../../shared/api/errors';
import type { SessionInfo } from '../../shared/api/types';
import { useConnection } from '../../shared/state/connection';
import { useSessionsStore } from '../../shared/state/sessions';
import { Button, Chip, EmptyState, Field, IconButton, Notice, Screen, Skeleton, TopBar } from '../../shared/ui';
import styles from './group-a.module.css';
import { SessionRow } from './SessionRow';
import { handleSessionListKeyDown, useBack } from './utils';

export function AllConversationsScreen() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const goHome = useBack('/home');
  const conn = useConnection();
  const sessionsState = useSessionsStore();
  const { sessions, active, loading, loadingMore, error, cursorNext, hydrated, query } = sessionsState;

  const [input, setInput] = useState('');
  const [runningOnly, setRunningOnly] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const searchRef = useRef<HTMLInputElement | null>(null);
  const focusSearch = searchParams.get('focus') === 'search';

  useEffect(() => {
    if (focusSearch) {
      const t = setTimeout(() => searchRef.current?.focus(), 0);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [focusSearch]);

  // Initial load (shared store may already hold Home data).
  useEffect(() => {
    if (!hydrated && !loading) void sessionsState.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced server search (250ms), whitespace trimmed by the store.
  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === query && hydrated) return undefined;
    if (trimmed === query && !hydrated) return undefined;
    const t = setTimeout(() => {
      void sessionsState.search(trimmed);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const runningCount = useMemo(
    () => sessions.filter((s) => active[s.id] && active[s.id].type !== 'idle').length,
    [sessions, active],
  );

  const visible = useMemo(() => {
    if (!runningOnly) return sessions;
    return sessions.filter((s) => active[s.id] && active[s.id].type !== 'idle');
  }, [sessions, active, runningOnly]);

  const openSession = (session: SessionInfo) =>
    navigate(`/session/${encodeURIComponent(session.id)}`);

  const searching = loading && input.trim() !== query;
  const showInitialSkeleton = loading && sessions.length === 0 && !hydrated;
  const stale = conn.status === 'offline' || conn.status === 'unauthorized' || Boolean(error && sessions.length > 0);

  const clearSearch = () => {
    setInput('');
    void sessionsState.search('');
  };

  return (
    <Screen width="home">
      <div className={styles.stack}>
        <div>
          <TopBar title="All conversations" onBack={goHome} />
          <Field
            ref={searchRef}
            label="Search conversations"
            hideLabel
            placeholder="Search conversations"
            leadingIcon="search"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            autoComplete="off"
            data-testid="conversations-search"
            suffix={
              input ? (
                <IconButton icon="close" aria-label="Clear search" onClick={clearSearch} />
              ) : undefined
            }
          />
          <div className={styles.filterRow} role="group" aria-label="Filter conversations">
            <Chip selected={!runningOnly} onClick={() => setRunningOnly(false)} data-testid="conversations-filter-all">
              All
            </Chip>
            {runningCount > 0 && (
              <Chip
                selected={runningOnly}
                onClick={() => setRunningOnly(true)}
                data-testid="conversations-filter-running"
              >
                Running · {runningCount}
              </Chip>
            )}
            {searching && <span className={styles.secondaryText}>Searching…</span>}
          </div>
        </div>

        {error && sessions.length === 0 && (
          <Notice
            tone="attention"
            title="Couldn’t load conversations."
            details={errorDetails(error)}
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
          {showInitialSkeleton ? (
            <div role="status" aria-label="Loading conversations…">
              <Skeleton rows={4} />
              <span className="sr-only">Loading conversations…</span>
            </div>
          ) : visible.length === 0 && hydrated && !loading ? (
            query ? (
              <div data-testid="conversations-empty">
                <EmptyState
                  icon="search"
                  title={`No conversations match ‘${query}’.`}
                  action={
                    <Button variant="secondary" onClick={clearSearch}>
                      Clear search
                    </Button>
                  }
                />
              </div>
            ) : runningOnly ? (
              <div className={styles.listCard} data-testid="conversations-empty">
                <div className={styles.stackTight}>
                  <span className={styles.choiceTitle}>No running conversations</span>
                  <div className={styles.linkRow}>
                    <Button variant="tertiary" size="sm" onClick={() => setRunningOnly(false)}>
                      Show all
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <div data-testid="conversations-empty">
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
            )
          ) : (
            <>
              <div
                className={styles.sessionGroup}
                data-testid="conversations-list"
                onKeyDown={handleSessionListKeyDown}
              >
                {visible.map((session) => (
                  <SessionRow
                    key={session.id}
                    session={session}
                    active={active[session.id] ?? null}
                    variant="recent"
                    now={now}
                    showOutcome
                    onOpen={openSession}
                  />
                ))}
              </div>

              {cursorNext && !runningOnly && (
                <Button
                  variant="secondary"
                  fullWidth
                  loading={loadingMore}
                  data-testid="conversations-load-more"
                  onClick={() => void sessionsState.loadMore()}
                >
                  Load more
                </Button>
              )}

              {loadingMore && (
                <p className={styles.secondaryText} role="status">
                  Loading more conversations…
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </Screen>
  );
}
