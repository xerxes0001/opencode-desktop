import { afterEach, describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { PermissionRequest } from '../../../shared/api/types';
import { closeApprovalSheet, getApprovalsSnapshot } from '../../../shared/state/approvals';
import { PermissionCard } from './PermissionCard';

const request: PermissionRequest = {
  id: 'per_1',
  sessionID: 'ses_1',
  action: 'bash',
  resources: ['npm test', 'npm run build'],
  save: ['npm test'],
};

function renderCard(ui: ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('PermissionCard', () => {
  afterEach(() => {
    closeApprovalSheet();
  });

  it('renders the mapped title, resource preview and root testid', () => {
    renderCard(<PermissionCard request={request} testIdPrefix="request-permission" />);
    expect(screen.getByTestId('request-permission-per_1')).toBeInTheDocument();
    expect(screen.getByText('Run `npm test`?')).toBeInTheDocument();
    expect(screen.getByText('+1 more')).toBeInTheDocument();
    expect(screen.getByText('Needs your decision')).toBeInTheDocument();
  });

  it('opens the shared permission sheet from Details', async () => {
    const user = userEvent.setup();
    renderCard(<PermissionCard request={request} />);
    await user.click(screen.getByRole('button', { name: 'Details' }));
    const sheet = getApprovalsSnapshot().sheet;
    expect(sheet?.kind).toBe('permission');
    if (sheet?.kind === 'permission') expect(sheet.request.id).toBe('per_1');
  });

  it('prefers an onOpen override over the shared sheet', async () => {
    const user = userEvent.setup();
    let opened = 0;
    renderCard(<PermissionCard request={request} onOpen={() => (opened += 1)} />);
    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(opened).toBe(1);
    expect(getApprovalsSnapshot().sheet).toBeNull();
  });

  it('asks for confirmation before always-allowing', async () => {
    const user = userEvent.setup();
    renderCard(<PermissionCard request={request} />);
    await user.click(screen.getByRole('button', { name: /Always allow/ }));
    const dialog = screen.getByTestId('permission-always-confirm');
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByTestId('permission-always-confirm-button')).toBeInTheDocument();
    expect(within(dialog).getByTestId('permission-always-cancel')).toBeInTheDocument();
  });
});
