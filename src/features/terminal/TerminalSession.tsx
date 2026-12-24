import { useEffect, useRef, useState } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { api } from '../../shared/api/api';
import { errorDetails, toAppError } from '../../shared/api/errors';
import type { PtyInfo } from '../../shared/api/types';
import { useSettings } from '../../shared/state/settings';
import { Button, EmptyState, Notice, Spinner } from '../../shared/ui';
import { readTerminalAppearance } from './appearance';
import {
  advancePtyCursor,
  buildPtyWebSocketUrl,
  isPtyNotFound,
  parsePtyFrame,
  ptyStatusLabel,
} from './protocol';
import styles from './terminal.module.css';

type ConnectionPhase = 'connecting' | 'live' | 'reconnecting' | 'exited' | 'error';

interface SessionFailure {
  message: string;
  details?: string;
}

interface TerminalSessionProps {
  pty: PtyInfo;
  baseUrl: string;
  onPtyUpdate: (pty: PtyInfo) => void;
  onPtyGone: (ptyId: string) => void;
}

const MAX_RECONNECT_ATTEMPTS = 3;

function reconnectDelay(attempt: number): number {
  return [600, 1500, 3000][Math.min(Math.max(attempt - 1, 0), 2)] ?? 3000;
}

function failureFrom(cause: unknown): SessionFailure {
  return { message: toAppError(cause).message, details: errorDetails(cause) };
}

/** Re-render when mode/theme attributes change, including OS Auto updates that bypass the settings store. */
function useThemeRevision(): number {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return undefined;
    const observer = new MutationObserver(() => setRevision((value) => value + 1));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-mode', 'data-text-size', 'data-reduce-motion'],
    });
    return () => observer.disconnect();
  }, []);
  return revision;
}

export function TerminalSession({
  pty,
  baseUrl,
  onPtyUpdate,
  onPtyGone,
}: TerminalSessionProps) {
  const settings = useSettings();
  const themeRevision = useThemeRevision();
  const initialExitedRef = useRef(pty.status === 'exited');
  const ptyRef = useRef(pty);
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitNowRef = useRef<() => void>(() => {});
  const connectNowRef = useRef<() => void>(() => {});
  const onPtyUpdateRef = useRef(onPtyUpdate);
  const onPtyGoneRef = useRef(onPtyGone);
  const [phase, setPhase] = useState<ConnectionPhase>(
    initialExitedRef.current ? 'exited' : 'connecting',
  );
  const [failure, setFailure] = useState<SessionFailure | null>(null);
  const [exitPty, setExitPty] = useState<PtyInfo | null>(null);

  ptyRef.current = pty;
  onPtyUpdateRef.current = onPtyUpdate;
  onPtyGoneRef.current = onPtyGone;

  // One terminal/WebSocket lifecycle per PTY id.
  useEffect(() => {
    if (initialExitedRef.current) {
      setPhase('exited');
      return undefined;
    }
    const host = hostRef.current;
    if (!host) return undefined;

    let disposed = false;
    let socket: WebSocket | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let reconnectTimer: number | null = null;
    let resizeTimer: number | null = null;
    let frameRequest: number | null = null;
    let attempts = 0;
    let cursor = -1;
    let lastCause: unknown;
    let lastSentSize = '';

    const appearance = readTerminalAppearance(settings.reduceMotion);
    const terminal = new Terminal({
      cursorBlink: appearance.cursorBlink,
      fontFamily: appearance.fontFamily,
      fontSize: appearance.fontSize,
      theme: appearance.theme,
      scrollback: 5000,
      convertEol: false,
      allowTransparency: false,
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.open(host);
    termRef.current = terminal;

    const setSessionFailure = (cause: unknown) => {
      setPhase('error');
      setFailure(cause === undefined ? { message: 'Lost connection to this terminal.' } : failureFrom(cause));
    };

    const detachSocket = (target: WebSocket) => {
      target.onopen = null;
      target.onmessage = null;
      target.onerror = null;
      target.onclose = null;
    };

    const queueRestResize = () => {
      if (disposed) return;
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resizeTimer = null;
        if (disposed) return;
        const { cols, rows } = terminal;
        if (cols <= 0 || rows <= 0) return;
        const key = `${cols}x${rows}`;
        if (key === lastSentSize) return;
        lastSentSize = key;
        void api
          .updatePty(pty.id, { size: { rows, cols } })
          .then((updated) => {
            if (!disposed && updated) onPtyUpdateRef.current(updated);
          })
          .catch(() => {
            // Resizing an exited or removed terminal is harmless to ignore.
          });
      }, 120);
    };

    const fitNow = () => {
      if (disposed) return;
      try {
        fitAddon.fit();
      } catch {
        // Hidden or not-yet-laid-out host; the next resize retries.
      }
      queueRestResize();
    };
    fitNowRef.current = fitNow;

    const scheduleReconnect = () => {
      if (disposed) return;
      if (attempts >= MAX_RECONNECT_ATTEMPTS) {
        setSessionFailure(lastCause);
        return;
      }
      attempts += 1;
      setPhase('reconnecting');
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        void connectSocket(true);
      }, reconnectDelay(attempts));
    };

    const handleSocketClosed = async (event: CloseEvent) => {
      if (disposed) return;
      setPhase('reconnecting');
      try {
        const latest = await api.getPty(pty.id);
        if (disposed) return;
        onPtyUpdateRef.current(latest);
        if (latest.status === 'exited') {
          setExitPty(latest);
          setFailure(null);
          setPhase('exited');
          return;
        }
      } catch (cause) {
        if (disposed) return;
        if (isPtyNotFound(cause)) {
          onPtyGoneRef.current(pty.id);
          setPhase('exited');
          return;
        }
        const app = toAppError(cause);
        if (app.kind === 'unauthorized') {
          setFailure(failureFrom(cause));
          setPhase('error');
          return;
        }
        if (event.code === 4404 || /\bexited\b/i.test(event.reason ?? '')) {
          const exited = { ...ptyRef.current, status: 'exited' as const };
          onPtyUpdateRef.current(exited);
          setExitPty(exited);
          setFailure(null);
          setPhase('exited');
          return;
        }
        lastCause = cause;
      }
      scheduleReconnect();
    };

    async function connectSocket(isReconnect: boolean) {
      if (disposed) return;
      setFailure(null);
      setPhase(isReconnect ? 'reconnecting' : 'connecting');
      try {
        const token = await api.createPtyConnectToken(pty.id);
        if (disposed) return;
        const nextSocket = new WebSocket(
          buildPtyWebSocketUrl(
            { baseUrl },
            pty.id,
            token.ticket,
            cursor >= 0 ? cursor : -1,
          ),
        );
        socket = nextSocket;
        nextSocket.binaryType = 'arraybuffer';
        nextSocket.onopen = () => {
          if (disposed || socket !== nextSocket) return;
          attempts = 0;
          lastCause = undefined;
          setFailure(null);
          setPhase('live');
          queueRestResize();
        };
        nextSocket.onmessage = (event) => {
          if (disposed || socket !== nextSocket) return;
          const data = event.data as string | ArrayBuffer | ArrayBufferView;
          const frame = parsePtyFrame(data);
          if (frame.kind === 'meta') {
            cursor = frame.cursor;
          } else {
            terminal.write(frame.data);
            cursor = advancePtyCursor(cursor, frame);
          }
        };
        nextSocket.onerror = () => {
          // The close handler decides whether to reconnect.
        };
        nextSocket.onclose = (event) => {
          if (disposed || socket !== nextSocket) return;
          socket = null;
          void handleSocketClosed(event);
        };
      } catch (cause) {
        if (disposed) return;
        lastCause = cause;
        if (isPtyNotFound(cause)) {
          onPtyGoneRef.current(pty.id);
          setPhase('exited');
          return;
        }
        const app = toAppError(cause);
        if (app.kind === 'unauthorized') {
          setFailure(failureFrom(cause));
          setPhase('error');
          return;
        }
        if (app.retryable) {
          scheduleReconnect();
        } else {
          setFailure(failureFrom(cause));
          setPhase('error');
        }
      }
    }

    connectNowRef.current = () => {
      if (disposed) return;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (socket) {
        const old = socket;
        socket = null;
        detachSocket(old);
        try {
          old.close();
        } catch {
          // Ignore close failures on stale sockets.
        }
      }
      attempts = 0;
      lastCause = undefined;
      setFailure(null);
      setPhase('connecting');
      void connectSocket(false);
    };

    terminal.onData((data) => {
      if (socket && socket.readyState === 1) socket.send(data);
    });
    terminal.onResize(() => queueRestResize());

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => fitNow());
      resizeObserver.observe(host);
    }
    window.addEventListener('resize', fitNow);
    fitNow();
    if (typeof window.requestAnimationFrame === 'function') {
      frameRequest = window.requestAnimationFrame(fitNow);
    }
    void connectSocket(false);

    return () => {
      disposed = true;
      fitNowRef.current = () => {};
      connectNowRef.current = () => {};
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      if (frameRequest !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(frameRequest);
      }
      if (socket) {
        const old = socket;
        socket = null;
        detachSocket(old);
        try {
          old.close();
        } catch {
          // Ignore close failures during teardown.
        }
      }
      resizeObserver?.disconnect();
      window.removeEventListener('resize', fitNow);
      terminal.dispose();
      termRef.current = null;
    };
    // The PTY id owns the terminal instance; theme/text changes are applied below without reconnecting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pty.id]);

  useEffect(() => {
    const terminal = termRef.current;
    if (!terminal) return;
    const next = readTerminalAppearance(settings.reduceMotion);
    terminal.options.theme = next.theme;
    terminal.options.fontFamily = next.fontFamily;
    terminal.options.fontSize = next.fontSize;
    terminal.options.cursorBlink = next.cursorBlink;
    fitNowRef.current();
  }, [
    settings.theme,
    settings.resolvedMode,
    settings.textSize,
    settings.reduceMotion,
    themeRevision,
  ]);

  if (initialExitedRef.current) {
    return (
      <div className={styles.exitedPane} data-testid="terminal-exited-state">
        <EmptyState
          icon="terminalSquare"
          title="Terminal exited"
          body={`${ptyStatusLabel(pty)}. Start a new terminal to run commands again.`}
        />
      </div>
    );
  }

  return (
    <div className={styles.session} data-testid="terminal-session" data-phase={phase}>
      <div ref={hostRef} className={styles.xtermHost} data-testid="terminal-xterm" />
      {phase === 'connecting' && (
        <div className={styles.sessionOverlay} role="status" data-testid="terminal-connecting">
          <div className={styles.overlayCard}>
            <Spinner label="Connecting to terminal…" />
          </div>
        </div>
      )}
      {phase === 'reconnecting' && (
        <div className={styles.sessionBanner} role="status" data-testid="terminal-reconnecting">
          <Spinner size={16} /> Reconnecting terminal…
        </div>
      )}
      {phase === 'error' && failure && (
        <div className={styles.sessionOverlay}>
          <div className={styles.overlayCard} data-testid="terminal-error">
            <Notice
              tone="attention"
              title="Terminal disconnected"
              message={failure.message}
              details={failure.details}
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => connectNowRef.current()}
                  data-testid="terminal-retry"
                >
                  Retry
                </Button>
              }
            />
          </div>
        </div>
      )}
      {phase === 'exited' && (
        <div className={styles.sessionBanner} role="status" data-testid="terminal-exited-banner">
          {ptyStatusLabel(exitPty ?? pty)}. Output is read-only.
        </div>
      )}
    </div>
  );
}
