import { api, getApiConnection } from '../api/api';
import { subscribeEvents, subscribeResync } from '../api/events';
import { isAlreadyHandledError, toAppError, type AppError } from '../api/errors';
import type {
  FormAnswer,
  FormInfo,
  PermissionDecision,
  PermissionRequest,
} from '../api/types';
import { createStore } from './createStore';

export type ApprovalSheetOrigin = 'requests' | 'home' | 'chat' | 'review' | 'deep' | string;

export type ApprovalSheetState =
  | { kind: 'permission'; request: PermissionRequest; origin?: ApprovalSheetOrigin }
  | { kind: 'form'; form: FormInfo; origin?: ApprovalSheetOrigin }
  | null;

export interface ApprovalsState {
  permissions: Record<string, PermissionRequest>;
  forms: Record<string, FormInfo>;
  loading: boolean;
  hydrated: boolean;
  error: AppError | null;
  sheet: ApprovalSheetState;
}

const store = createStore<ApprovalsState>({
  permissions: {},
  forms: {},
  loading: false,
  hydrated: false,
  error: null,
  sheet: null,
});

let refreshPromise: Promise<void> | null = null;

function addPermissions(permissions: PermissionRequest[]): void {
  if (!permissions.length) return;
  store.setState((state) => {
    const next = { ...state.permissions };
    let changed = false;
    for (const permission of permissions) {
      if (!permission?.id || !permission.sessionID) continue;
      if (next[permission.id] !== permission) {
        next[permission.id] = permission;
        changed = true;
      }
    }
    return changed ? { permissions: next } : {};
  });
}

function addForms(forms: FormInfo[]): void {
  if (!forms.length) return;
  store.setState((state) => {
    const next = { ...state.forms };
    let changed = false;
    for (const form of forms) {
      if (!form?.id || !form.sessionID) continue;
      if (next[form.id] !== form) {
        next[form.id] = form;
        changed = true;
      }
    }
    return changed ? { forms: next } : {};
  });
}

function removePermissionLocal(id: string): void {
  store.setState((state) => {
    if (!(id in state.permissions)) return {};
    const next = { ...state.permissions };
    delete next[id];
    const sheet = state.sheet?.kind === 'permission' && state.sheet.request.id === id ? null : state.sheet;
    return { permissions: next, sheet };
  });
}

function removeFormLocal(id: string): void {
  store.setState((state) => {
    if (!(id in state.forms)) return {};
    const next = { ...state.forms };
    delete next[id];
    const sheet = state.sheet?.kind === 'form' && state.sheet.form.id === id ? null : state.sheet;
    return { forms: next, sheet };
  });
}

export function upsertPermissions(permissions: PermissionRequest[]): void {
  addPermissions(permissions);
}

export function upsertForms(forms: FormInfo[]): void {
  addForms(forms);
}

export function removePermission(id: string): void {
  removePermissionLocal(id);
}

export function removeForm(id: string): void {
  removeFormLocal(id);
}

/** Refetches all pending permissions and forms. Keeps stale items on failure. */
export async function refreshApprovals(): Promise<void> {
  if (!getApiConnection()) return;
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    store.setState({ loading: true });
    try {
      const [permissions, forms] = await Promise.all([api.listPermissions(), api.listForms()]);
      const permissionMap: Record<string, PermissionRequest> = {};
      for (const permission of permissions) {
        if (permission?.id) permissionMap[permission.id] = permission;
      }
      const formMap: Record<string, FormInfo> = {};
      for (const form of forms) {
        if (form?.id) formMap[form.id] = form;
      }
      store.setState((state) => {
        const sheet =
          state.sheet?.kind === 'permission'
            ? permissionMap[state.sheet.request.id]
              ? { ...state.sheet, request: permissionMap[state.sheet.request.id] }
              : null
            : state.sheet?.kind === 'form'
              ? formMap[state.sheet.form.id]
                ? { ...state.sheet, form: formMap[state.sheet.form.id] }
                : null
              : null;
        return {
          permissions: permissionMap,
          forms: formMap,
          loading: false,
          hydrated: true,
          error: null,
          sheet,
        };
      });
    } catch (error) {
      store.setState({ loading: false, error: toAppError(error) });
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function answerPermission(
  requestOrId: PermissionRequest | string,
  decision: PermissionDecision,
  message?: string,
): Promise<void> {
  const id = typeof requestOrId === 'string' ? requestOrId : requestOrId.id;
  const request =
    typeof requestOrId === 'string' ? store.getState().permissions[id] : requestOrId;
  if (!request) {
    removePermissionLocal(id);
    return;
  }
  try {
    await api.replyPermission(request.sessionID, request.id, decision, message);
    removePermissionLocal(request.id);
  } catch (error) {
    if (isAlreadyHandledError(error)) {
      removePermissionLocal(request.id);
    }
    throw error;
  }
}

export async function answerForm(formOrId: FormInfo | string, answer: FormAnswer): Promise<void> {
  const id = typeof formOrId === 'string' ? formOrId : formOrId.id;
  const form = typeof formOrId === 'string' ? store.getState().forms[id] : formOrId;
  if (!form) {
    removeFormLocal(id);
    return;
  }
  try {
    await api.replyForm(form.sessionID, form.id, answer);
    removeFormLocal(form.id);
  } catch (error) {
    if (isAlreadyHandledError(error)) {
      removeFormLocal(form.id);
    }
    throw error;
  }
}

export async function cancelForm(formOrId: FormInfo | string): Promise<void> {
  const id = typeof formOrId === 'string' ? formOrId : formOrId.id;
  const form = typeof formOrId === 'string' ? store.getState().forms[id] : formOrId;
  if (!form) {
    removeFormLocal(id);
    return;
  }
  try {
    await api.cancelForm(form.sessionID, form.id);
    removeFormLocal(form.id);
  } catch (error) {
    if (isAlreadyHandledError(error)) {
      removeFormLocal(form.id);
    }
    throw error;
  }
}

export function openPermissionSheet(
  request: PermissionRequest,
  origin?: ApprovalSheetOrigin,
): void {
  store.setState({ sheet: { kind: 'permission', request, origin } });
}

export function openFormSheet(form: FormInfo, origin?: ApprovalSheetOrigin): void {
  store.setState({ sheet: { kind: 'form', form, origin } });
}

export function closeApprovalSheet(): void {
  store.setState({ sheet: null });
}

export function getApprovalsSnapshot(): ApprovalsState {
  return store.getState();
}

export function useApprovalsStore() {
  const state = store.useStore();
  return {
    ...state,
    refresh: refreshApprovals,
    answerPermission,
    answerForm,
    cancelForm,
    openPermissionSheet,
    openFormSheet,
    closeSheet: closeApprovalSheet,
    upsertPermissions,
    upsertForms,
    removePermission,
    removeForm,
  };
}

export const useApprovals = useApprovalsStore;

// Global SSE wiring: asks are ephemeral, so reconnect resync polls the pending lists.
subscribeEvents((event) => {
  const data = (event.data ?? {}) as Record<string, unknown>;
  switch (event.type) {
    case 'permission.asked': {
      const request = data as unknown as PermissionRequest;
      if (request && typeof request.id === 'string' && typeof request.sessionID === 'string') {
        addPermissions([request]);
      }
      break;
    }
    case 'permission.replied': {
      const requestID = typeof data.requestID === 'string' ? data.requestID : typeof data.id === 'string' ? data.id : null;
      if (requestID) removePermissionLocal(requestID);
      break;
    }
    case 'form.created': {
      const candidate = (data.form ?? data) as unknown as FormInfo;
      if (candidate && typeof candidate.id === 'string' && typeof candidate.sessionID === 'string') {
        addForms([candidate]);
      }
      break;
    }
    case 'form.replied':
    case 'form.cancelled': {
      const id = typeof data.id === 'string' ? data.id : typeof data.formID === 'string' ? data.formID : null;
      if (id) removeFormLocal(id);
      break;
    }
    default:
      break;
  }
});

subscribeResync(() => {
  void refreshApprovals();
});
