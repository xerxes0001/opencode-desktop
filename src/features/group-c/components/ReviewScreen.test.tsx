import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { api } from '../../../shared/api/api';
import type { FileDiff, SessionInfo } from '../../../shared/api/types';
import { ReviewScreen } from './ReviewScreen';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ReviewScreen route', () => {
  it('loads the diff using the :id route parameter', async () => {
    const file: FileDiff = {
      file: 'src/demo.ts',
      status: 'modified',
      additions: 1,
      deletions: 0,
      patch: [
        'diff --git a/src/demo.ts b/src/demo.ts',
        '@@ -1 +1,2 @@',
        ' const a = 1;',
        '+const b = 2;',
      ].join('\n'),
    };
    const getSession = vi
      .spyOn(api, 'getSession')
      .mockResolvedValue({ id: 'ses_route', title: 'Route check' } as unknown as SessionInfo);
    const getSessionDiff = vi.spyOn(api, 'getSessionDiff').mockResolvedValue([file]);

    render(
      <MemoryRouter initialEntries={['/session/ses_route/changes']}>
        <Routes>
          <Route path="/session/:id/changes" element={<ReviewScreen />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByTestId('review-summary')).toBeInTheDocument());
    expect(getSession).toHaveBeenCalledWith('ses_route');
    expect(getSessionDiff).toHaveBeenCalledWith('ses_route');
    expect(screen.getByTestId('review-file-row-src/demo.ts')).toBeInTheDocument();
  });
});
