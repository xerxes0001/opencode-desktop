import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../shared/api';
import { errorDetails, toAppError } from '../shared/api/errors';
import type { SessionInfo } from '../shared/api/types';
import {
  Dialog,
  Field,
  ListRow,
  Mark,
  Notice,
  Skeleton,
} from '../shared/ui';
import { basename, sessionDisplayTitle } from '../shared/utils/basename';
import styles from './app.module.css';

function isTextFieldTarget(target: EventTarget | null): boolean {
  const element = target instanceof HTMLElement ? target : null;
  if (!element) return false;
  if (element.isContentEditable) return true;
  if (element.closest('[contenteditable="true"], [contenteditable=""]')) return true;
  if (element.tagName === 'TEXTAREA' || element.tagName === 'SELECT') return true;
  if (element.tagName === 'INPUT') {
    const type = (element.getAttribute('type') ?? 'text').toLowerCase();
    return ![
      'checkbox',
      'radio',
      'button',
      'submit',
      'reset',
      'file',
      'range',
      'color',
      'image',
      'hidden',
    ].includes(type);
  }
  return false;
}

function isInsideXterm(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('.xterm'));
}

function hasOpenOverlay(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(document.querySelector('[role="dialog"][aria-modal="true"], [role="menu"]'));
}

interface JumpToSessionDialogProps {
  open: boolean;
  onClose: () => void;
}

function JumpToSessionDialog({ open, onClose }: JumpToSessionDialogProps) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SessionInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ message: string; details?: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestTokenRef = useRef(0);

  useEffect(() => {
    if (open) return;
    requestTokenRef.current += 1;
    setQuery('');
    setResults([]);
    setLoading(false);
    setError(null);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const trimmed = query.trim();
    const token = ++requestTokenRef.current;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void api
        .listSessions({
          limit: 12,
          order: 'desc',
          archived: false,
          parentID: null,
          ...(trimmed ? { search: trimmed } : {}),
        })
        .then((response) => {
          if (requestTokenRef.current !== token) return;
          setResults(Array.isArray(response.data) ? response.data : []);
          setLoading(false);
        })
        .catch((cause) => {
          if (requestTokenRef.current !== token) return;
          setResults([]);
          setLoading(false);
          setError({ message: toAppError(cause).message, details: errorDetails(cause) });
        });
    }, trimmed ? 150 : 0);
    return () => window.clearTimeout(timer);
  }, [open, query]);

  const selectSession = (session: SessionInfo) => {
    onClose();
    navigate(`/session/${encodeURIComponent(session.id)}`);
  };

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (results.length > 0) {
      event.preventDefault();
      selectSession(results[0]);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Jump to a conversation"
      description="Search sessions on this server and open one."
      data-testid="jump-session-dialog"
    >
      <div className={styles.jumpSearch}>
        <Field
          ref={inputRef}
          label="Find a conversation"
          hideLabel
          leadingIcon="search"
          placeholder="Search conversations"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          autoComplete="off"
          data-testid="jump-session-search"
        />
        {error ? (
          <Notice
            tone="attention"
            title="Couldn’t search conversations."
            message={error.message}
            details={error.details}
            data-testid="jump-session-error"
          />
        ) : loading && results.length === 0 ? (
          <div role="status" aria-label="Searching conversations…">
            <Skeleton rows={4} />
          </div>
        ) : results.length === 0 ? (
          <p className="text-secondary" role="status" data-testid="jump-session-empty">
            {query.trim()
              ? `No conversations match ‘${query.trim()}’.`
              : 'No conversations yet.'}
          </p>
        ) : (
          <div className={styles.jumpResults} role="list" data-testid="jump-session-results">
            {results.map((session) => {
              const project = basename(session.location?.directory);
              return (
                <ListRow
                  key={session.id}
                  leading={<Mark icon="message" tone="neutral" size="sm" />}
                  title={<span className={styles.jumpTitle}>{sessionDisplayTitle(session.title)}</span>}
                  supporting={project || undefined}
                  twoLine
                  onClick={() => selectSession(session)}
                  data-testid={`jump-session-${session.id}`}
                />
              );
            })}
          </div>
        )}
        {loading && results.length > 0 && (
          <p className="text-secondary" role="status">
            Searching…
          </p>
        )}
      </div>
    </Dialog>
  );
}

/**
 * Desktop keyboard shortcuts that apply across routes: jump-to-session,
 * search focus on the conversation lists, and Escape focus clearing.
 */
export function AppShortcuts() {
  const navigate = useNavigate();
  const location = useLocation();
  const [jumpOpen, setJumpOpen] = useState(false);
  const jumpOpenRef = useRef(false);
  jumpOpenRef.current = jumpOpen;

  const closeJump = () => {
    jumpOpenRef.current = false;
    setJumpOpen(false);
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key;
      const active = document.activeElement;
      // xterm owns all keys while focused (including Ctrl/Cmd+K, / and Escape).
      if (isInsideXterm(event.target) || isInsideXterm(active)) return;
      if ((event.metaKey || event.ctrlKey) && !event.altKey && key.toLowerCase() === 'k') {
        event.preventDefault();
        if (!jumpOpenRef.current) {
          jumpOpenRef.current = true;
          setJumpOpen(true);
        }
        return;
      }

      if (key === 'Escape') {
        if (event.defaultPrevented || hasOpenOverlay()) return;
        if (
          active instanceof HTMLElement &&
          active !== document.body &&
          active !== document.documentElement
        ) {
          event.preventDefault();
          active.blur();
        }
        return;
      }

      if (
        key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTextFieldTarget(event.target) &&
        !hasOpenOverlay()
      ) {
        if (location.pathname === '/home') {
          event.preventDefault();
          navigate('/conversations?focus=search');
        } else if (location.pathname === '/conversations') {
          const input = document.querySelector<HTMLInputElement>(
            '[data-testid="conversations-search"]',
          );
          if (input) {
            event.preventDefault();
            input.focus();
          }
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [location.pathname, navigate]);

  return <JumpToSessionDialog open={jumpOpen} onClose={closeJump} />;
}
