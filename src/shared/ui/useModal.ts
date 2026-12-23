import { useEffect, useRef, type RefObject } from 'react';

interface ModalEntry {
  id: string;
  onClose: () => void;
  panelRef: RefObject<HTMLElement | null>;
  dismissible: boolean;
}

const stack: ModalEntry[] = [];
let listenerInstalled = false;
let savedBodyOverflow: string | null = null;
let modalCounter = 0;

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function getFocusable(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.getAttribute('aria-hidden') !== 'true' &&
      element.getAttribute('tabindex') !== '-1' &&
      !element.hasAttribute('disabled'),
  );
}

function onKeyDown(event: KeyboardEvent): void {
  const top = stack[stack.length - 1];
  if (!top) return;
  if (event.key === 'Escape') {
    if (top.dismissible) {
      event.preventDefault();
      event.stopPropagation();
      top.onClose();
    }
    return;
  }
  if (event.key !== 'Tab') return;
  const panel = top.panelRef.current;
  if (!panel) return;
  const focusable = getFocusable(panel);
  if (focusable.length === 0) {
    event.preventDefault();
    panel.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (event.shiftKey) {
    if (!panel.contains(active) || active === first) {
      event.preventDefault();
      last.focus();
    }
  } else if (!panel.contains(active) || active === last) {
    event.preventDefault();
    first.focus();
  }
}

function installListener(): void {
  if (listenerInstalled || typeof document === 'undefined') return;
  document.addEventListener('keydown', onKeyDown, true);
  listenerInstalled = true;
}

function removeListener(): void {
  if (!listenerInstalled || typeof document === 'undefined') return;
  document.removeEventListener('keydown', onKeyDown, true);
  listenerInstalled = false;
}

function syncBodyLock(): void {
  if (typeof document === 'undefined') return;
  if (stack.length > 0) {
    if (savedBodyOverflow === null) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
  } else if (savedBodyOverflow !== null) {
    document.body.style.overflow = savedBodyOverflow;
    savedBodyOverflow = null;
  }
}

export function useModal(options: {
  open: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLElement | null>;
  dismissible?: boolean;
}): void {
  const { open, onClose, panelRef, dismissible = true } = options;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const idRef = useRef<string>('');

  useEffect(() => {
    if (!open) return;
    if (typeof document === 'undefined') return;
    modalCounter += 1;
    const id = `modal-${modalCounter}`;
    idRef.current = id;
    const previousActive = document.activeElement as HTMLElement | null;
    const entry: ModalEntry = {
      id,
      onClose: () => onCloseRef.current(),
      panelRef,
      dismissible,
    };
    stack.push(entry);
    installListener();
    syncBodyLock();
    const focusTimer = setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = getFocusable(panel);
      if (focusable.length > 0) focusable[0].focus();
      else panel.focus();
    }, 0);
    return () => {
      clearTimeout(focusTimer);
      const index = stack.findIndex((item) => item.id === id);
      if (index !== -1) stack.splice(index, 1);
      if (stack.length === 0) removeListener();
      syncBodyLock();
      if (previousActive && previousActive.isConnected) {
        try {
          previousActive.focus();
        } catch {
          // Focus restoration is best-effort.
        }
      }
    };
  }, [open, panelRef, dismissible]);
}
