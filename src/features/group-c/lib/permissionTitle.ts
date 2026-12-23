import type { PermissionRequest } from '../../../shared/api/types';
import type { IconName } from '../../../shared/ui';

const SHELL_ACTIONS = new Set(['bash', 'shell', 'sh', 'zsh', 'execute', 'exec', 'command', 'terminal', 'run']);
const READ_ACTIONS = new Set(['read', 'cat', 'open']);
const EDIT_ACTIONS = new Set(['edit', 'write', 'patch', 'apply', 'multiedit', 'create']);
const FETCH_ACTIONS = new Set(['webfetch', 'fetch', 'web', 'http']);

export function truncateResource(resource: string, max = 72): string {
  const text = resource.trim().replace(/\s+/g, ' ');
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1))}…`;
}

export function permissionActionKind(action: string): 'shell' | 'read' | 'edit' | 'fetch' | 'other' {
  const normalized = (action || '').toLowerCase();
  if (SHELL_ACTIONS.has(normalized)) return 'shell';
  if (READ_ACTIONS.has(normalized)) return 'read';
  if (EDIT_ACTIONS.has(normalized)) return 'edit';
  if (FETCH_ACTIONS.has(normalized)) return 'fetch';
  return 'other';
}

/** Maps a permission request to the short headline used by cards and the sheet. */
export function permissionTitle(
  request: Pick<PermissionRequest, 'action' | 'resources'>,
): string {
  const action = (request.action ?? '').trim() || 'tool';
  const resource = request.resources?.find((item) => typeof item === 'string' && item.trim())?.trim();
  const kind = permissionActionKind(action);
  if (!resource) {
    return kind === 'shell' ? 'Run a command?' : `Allow \`${truncateResource(action, 40)}\`?`;
  }
  const quoted = `\`${truncateResource(resource)}\``;
  switch (kind) {
    case 'shell':
      return `Run ${quoted}?`;
    case 'read':
      return `Read ${quoted}?`;
    case 'edit':
      return `Edit ${quoted}?`;
    case 'fetch':
      return `Fetch ${quoted}?`;
    default:
      return `Use \`${truncateResource(action, 40)}\`?`;
  }
}

export function permissionActionIcon(action: string): IconName {
  switch (permissionActionKind(action)) {
    case 'shell':
      return 'terminal';
    case 'read':
      return 'file';
    case 'edit':
      return 'filePen';
    case 'fetch':
      return 'globe';
    default:
      return 'wrench';
  }
}

/** One-line context shown under the title; never repeats the title itself. */
export function permissionContextLine(request: PermissionRequest, title: string): string | null {
  const message = request.message?.trim();
  if (message && message !== title) return message;
  const action = request.action?.trim();
  if (!action) return null;
  const line = `The agent wants to use \`${action}\`.`;
  return line === title ? null : line;
}

export function permissionResourcePreview(request: PermissionRequest): {
  first: string;
  extra: number;
} | null {
  const resources = (request.resources ?? []).filter(
    (item): item is string => typeof item === 'string' && item.length > 0,
  );
  if (!resources.length) return null;
  return { first: resources[0], extra: resources.length - 1 };
}
