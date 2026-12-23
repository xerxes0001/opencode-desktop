import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';
import type { FormInfo } from '../../../shared/api/types';
import {
  closeApprovalSheet,
  openFormSheet,
  removeForm,
} from '../../../shared/state/approvals';
import { FormRendererHost } from './FormRendererHost';

const form: FormInfo = {
  id: 'frm_1',
  sessionID: 'global',
  title: 'Deploy settings',
  fields: [
    {
      key: 'environment',
      type: 'string',
      title: 'Environment',
      required: true,
      options: [
        { value: 'staging', label: 'Staging' },
        { value: 'production', label: 'Production' },
      ],
    },
    {
      key: 'notes',
      type: 'string',
      title: 'Notes',
      when: [{ key: 'environment', op: 'eq', value: 'production' }],
    },
  ],
};

const wideForm: FormInfo = {
  id: 'frm_wide',
  sessionID: 'ses_1',
  title: 'Long form',
  fields: Array.from({ length: 5 }, (_, index) => ({
    key: `field_${index}`,
    type: 'string' as const,
    title: `Field ${index}`,
  })),
};

describe('FormRenderer', () => {
  afterEach(() => {
    removeForm(form.id);
    removeForm(wideForm.id);
    closeApprovalSheet();
  });

  it('renders a sheet for small forms with title, origin and when logic', async () => {
    const user = userEvent.setup();
    openFormSheet(form);
    render(
      <MemoryRouter initialEntries={['/session/ses_1']}>
        <FormRendererHost />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('form-sheet')).toBeInTheDocument();
    expect(screen.getByTestId('form-title')).toHaveTextContent('Deploy settings');
    expect(screen.getByText('Asked by an MCP server')).toBeInTheDocument();
    expect(screen.getByTestId('form-apply-bar')).toBeInTheDocument();
    expect(screen.getByTestId('form-field-notes')).toHaveAttribute('aria-hidden', 'true');

    await user.click(screen.getByRole('radio', { name: /Production/ }));
    expect(screen.getByTestId('form-field-notes')).not.toHaveAttribute('aria-hidden');
  });

  it('validates locally before contacting the server', async () => {
    const user = userEvent.setup();
    openFormSheet(form);
    render(
      <MemoryRouter initialEntries={['/session/ses_1']}>
        <FormRendererHost />
      </MemoryRouter>,
    );
    await user.click(screen.getByTestId('form-submit'));
    expect(screen.getByText('This field is required.')).toBeInTheDocument();
    expect(screen.getByTestId('form-sheet')).toBeInTheDocument();
  });

  it('uses the full-screen dialog for five or more declared fields', () => {
    openFormSheet(wideForm);
    render(
      <MemoryRouter initialEntries={['/session/ses_1']}>
        <FormRendererHost />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('form-dialog')).toBeInTheDocument();
    expect(screen.queryByTestId('form-sheet')).not.toBeInTheDocument();
    expect(screen.getByTestId('form-title')).toHaveTextContent('Long form');
  });
});
