import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { PermissionRequest } from '../../../shared/api/types';
import {
  closeApprovalSheet,
  openPermissionSheet,
  removePermission,
} from '../../../shared/state/approvals';
import { PermissionSheetHost } from './PermissionSheetHost';

const request: PermissionRequest = {
  id: 'per_sheet_1',
  sessionID: 'ses_1',
  action: 'bash',
  resources: ['npm test'],
  save: ['npm test'],
  message: 'This will run the test suite.',
  source: { type: 'tool', messageID: 'msg_1', id: 'call_1' },
};

const nextRequest: PermissionRequest = {
  id: 'per_sheet_2',
  sessionID: 'ses_1',
  action: 'read',
  resources: ['src/index.ts'],
  message: 'Read the entry point.',
};

describe('PermissionSheet', () => {
  afterEach(() => {
    removePermission(request.id);
    removePermission(nextRequest.id);
    closeApprovalSheet();
  });

  it('renders request details, resources and the source chip', () => {
    openPermissionSheet(request, 'requests');
    render(
      <MemoryRouter initialEntries={['/requests']}>
        <PermissionSheetHost />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('permission-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('permission-title')).toHaveTextContent('Run `npm test`?');
    expect(screen.getByTestId('permission-resources')).toHaveTextContent('npm test');
    expect(screen.getByText('This will run the test suite.')).toBeInTheDocument();
    expect(screen.getByTestId('permission-source-chip')).toBeInTheDocument();
    expect(screen.getByTestId('permission-apply-bar')).toBeInTheDocument();
  });

  it('expands the reject flow and returns to the triad', async () => {
    const user = userEvent.setup();
    openPermissionSheet(request);
    render(
      <MemoryRouter initialEntries={['/requests']}>
        <PermissionSheetHost />
      </MemoryRouter>,
    );
    await user.click(screen.getByTestId('permission-reject'));
    expect(screen.getByTestId('permission-reject-message')).toBeInTheDocument();
    expect(screen.getByTestId('permission-reject-send')).toBeInTheDocument();
    await user.click(screen.getByTestId('permission-reject-back'));
    expect(screen.getByTestId('permission-allow-once')).toBeInTheDocument();
  });

  it('does not carry reject mode or typed text into the next queued request', async () => {
    const user = userEvent.setup();
    openPermissionSheet(request);
    render(
      <MemoryRouter initialEntries={['/requests']}>
        <PermissionSheetHost />
      </MemoryRouter>,
    );
    await user.click(screen.getByTestId('permission-reject'));
    await user.type(screen.getByTestId('permission-reject-message'), 'use pnpm instead');
    expect(screen.getByTestId('permission-reject-send')).toBeInTheDocument();

    // Answering this ask opens the next queued one in the same host.
    act(() => openPermissionSheet(nextRequest));

    expect(screen.getByTestId('permission-title')).toHaveTextContent('Read `src/index.ts`?');
    expect(screen.getByTestId('permission-allow-once')).toBeInTheDocument();
    expect(screen.queryByTestId('permission-reject-message')).not.toBeInTheDocument();
  });

  it('shows the always-allow confirmation dialog', async () => {
    const user = userEvent.setup();
    openPermissionSheet(request);
    render(
      <MemoryRouter initialEntries={['/requests']}>
        <PermissionSheetHost />
      </MemoryRouter>,
    );
    await user.click(screen.getByTestId('permission-allow-always'));
    expect(screen.getByTestId('permission-always-confirm')).toBeInTheDocument();
    expect(screen.getByTestId('permission-always-confirm-button')).toBeInTheDocument();
    await user.click(screen.getByTestId('permission-always-cancel'));
    expect(screen.queryByTestId('permission-always-confirm')).not.toBeInTheDocument();
  });
});
