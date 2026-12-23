import { describe, expect, it } from 'vitest';
import type { PermissionRequest } from '../../../shared/api/types';
import {
  permissionActionIcon,
  permissionContextLine,
  permissionResourcePreview,
  permissionTitle,
  truncateResource,
} from './permissionTitle';

function request(partial: Partial<PermissionRequest>): PermissionRequest {
  return { id: 'per_1', sessionID: 'ses_1', action: 'bash', ...partial };
}

describe('permissionTitle', () => {
  it('maps shell actions to a run headline', () => {
    expect(permissionTitle(request({ action: 'bash', resources: ['npm test'] }))).toBe(
      'Run `npm test`?',
    );
    expect(permissionTitle(request({ action: 'shell', resources: [] }))).toBe('Run a command?');
  });

  it('maps read, edit and fetch actions', () => {
    expect(permissionTitle(request({ action: 'read', resources: ['src/a.ts'] }))).toBe(
      'Read `src/a.ts`?',
    );
    expect(permissionTitle(request({ action: 'edit', resources: ['src/a.ts'] }))).toBe(
      'Edit `src/a.ts`?',
    );
    expect(permissionTitle(request({ action: 'webfetch', resources: ['https://example.com'] }))).toBe(
      'Fetch `https://example.com`?',
    );
  });

  it('falls back for unknown actions and empty resources', () => {
    expect(permissionTitle(request({ action: 'mcp_tool', resources: ['thing'] }))).toBe(
      'Use `mcp_tool`?',
    );
    expect(permissionTitle(request({ action: 'read', resources: [] }))).toBe('Allow `read`?');
  });

  it('truncates very long resources', () => {
    const long = 'x'.repeat(200);
    const title = permissionTitle(request({ action: 'bash', resources: [long] }));
    expect(title.length).toBeLessThan(100);
    expect(title.endsWith('?')).toBe(true);
    expect(truncateResource('short', 10)).toBe('short');
  });

  it('keeps the title and context line distinct', () => {
    const withMessage = request({
      action: 'bash',
      resources: ['npm test'],
      message: 'Tests changed since the last run.',
    });
    expect(permissionContextLine(withMessage, permissionTitle(withMessage))).toBe(
      'Tests changed since the last run.',
    );
    const withoutMessage = request({ action: 'bash', resources: ['npm test'] });
    expect(permissionContextLine(withoutMessage, permissionTitle(withoutMessage))).toBe(
      'The agent wants to use `bash`.',
    );
  });

  it('describes resource previews and glyphs', () => {
    const req = request({ resources: ['npm test', 'npm run build'] });
    expect(permissionResourcePreview(req)).toEqual({ first: 'npm test', extra: 1 });
    expect(permissionResourcePreview(request({ resources: [] }))).toBeNull();
    expect(permissionActionIcon('bash')).toBe('terminal');
    expect(permissionActionIcon('read')).toBe('file');
    expect(permissionActionIcon('edit')).toBe('filePen');
    expect(permissionActionIcon('webfetch')).toBe('globe');
    expect(permissionActionIcon('other')).toBe('wrench');
  });
});
