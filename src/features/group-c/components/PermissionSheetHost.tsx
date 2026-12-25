import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useServerEvents } from '../../../shared/api/events';
import type { PermissionRequest } from '../../../shared/api/types';
import { openPermissionSheet, useApprovalsStore } from '../../../shared/state/approvals';
import { PermissionSheet } from './PermissionSheet';

function sessionFromPath(pathname: string): string | null {
  const match = /^\/session\/([^/]+)/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Global presentation host; mounted once at the app root. It also auto-presents
 * a new ask once when the matching session is open and no other sheet is up.
 */
export function PermissionSheetHost() {
  const { sheet } = useApprovalsStore();
  const location = useLocation();
  const pathRef = useRef(location.pathname);
  pathRef.current = location.pathname;
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const autoOpened = useRef(new Set<string>());
  const timers = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  useEffect(
    () => () => {
      for (const timer of timers.current) clearTimeout(timer);
      timers.current = [];
    },
    [],
  );

  useServerEvents((event) => {
    if (event.type !== 'permission.asked') return;
    const request = event.data as PermissionRequest | undefined;
    if (!request?.id || !request.sessionID) return;
    if (sheetRef.current || autoOpened.current.has(request.id)) return;
    if (sessionFromPath(pathRef.current) !== request.sessionID) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    autoOpened.current.add(request.id);
    const timer = setTimeout(() => {
      if (!sheetRef.current) openPermissionSheet(request, 'chat');
    }, 150);
    timers.current.push(timer);
  });

  if (!sheet || sheet.kind !== 'permission') return null;
  // Keyed by request so answering one ask never carries its sheet state (reject mode,
  // typed message, last attempt) into the next queued request.
  return (
    <PermissionSheet key={sheet.request.id} request={sheet.request} origin={sheet.origin} />
  );
}
