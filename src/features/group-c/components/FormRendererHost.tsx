import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useServerEvents } from '../../../shared/api/events';
import type { FormInfo } from '../../../shared/api/types';
import { openFormSheet, useApprovalsStore } from '../../../shared/state/approvals';
import { FormRenderer } from './FormRenderer';

function sessionFromPath(pathname: string): string | null {
  const match = /^\/session\/([^/]+)/.exec(pathname);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Global presentation host for forms; mounted once at the app root. A new form
 * for the open session auto-presents once when no other sheet is showing.
 */
export function FormRendererHost() {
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
    if (event.type !== 'form.created') return;
    const data = (event.data ?? {}) as Record<string, unknown>;
    const form = (data.form ?? data) as FormInfo | undefined;
    if (!form?.id || !form.sessionID || form.sessionID === 'global') return;
    if (sheetRef.current || autoOpened.current.has(form.id)) return;
    if (sessionFromPath(pathRef.current) !== form.sessionID) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    autoOpened.current.add(form.id);
    const timer = setTimeout(() => {
      if (!sheetRef.current) openFormSheet(form, 'chat');
    }, 150);
    timers.current.push(timer);
  });

  if (!sheet || sheet.kind !== 'form') return null;
  return <FormRenderer key={sheet.form.id} form={sheet.form} />;
}
