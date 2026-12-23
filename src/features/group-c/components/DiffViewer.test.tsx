import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { parseFileDiff } from '../../../shared/api/diff';
import { DiffViewer, type CommentTarget } from './DiffViewer';

const file = parseFileDiff({
  file: 'src/a.ts',
  status: 'modified',
  additions: 2,
  deletions: 1,
  patch: [
    'diff --git a/src/a.ts b/src/a.ts',
    'index 1111111..2222222 100644',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -1,3 +1,4 @@',
    ' context line',
    '-old line',
    '+new line',
    '+extra line',
    ' trailing context',
  ].join('\n'),
});

function renderViewer(overrides: Partial<Parameters<typeof DiffViewer>[0]> = {}) {
  const onSelectLine = vi.fn();
  const props = {
    file,
    mode: 'unified' as const,
    selectedTarget: null as CommentTarget | null,
    composerTarget: null as CommentTarget | null,
    commentText: '',
    onCommentTextChange: vi.fn(),
    onSelectLine,
    onSaveComment: vi.fn(),
    onCancelComment: vi.fn(),
    ...overrides,
  };
  render(<DiffViewer {...props} />);
  return { onSelectLine };
}

describe('DiffViewer', () => {
  it('renders unified lines with old/new numbers and a hunk header', () => {
    renderViewer();
    expect(screen.getByTestId('review-diff-src/a.ts')).toBeInTheDocument();
    expect(screen.getByText('@@ -1,3 +1,4 @@')).toBeInTheDocument();
    expect(screen.getByText('new line')).toBeInTheDocument();
    expect(screen.getByText('old line')).toBeInTheDocument();
  });

  it('selects a line with its side and number', () => {
    const { onSelectLine } = renderViewer();
    fireEvent.click(screen.getByText('new line'));
    expect(onSelectLine).toHaveBeenCalledWith(
      expect.objectContaining({ file: 'src/a.ts', line: 2, side: 'new', excerpt: 'new line' }),
    );
    fireEvent.click(screen.getByText('old line'));
    expect(onSelectLine).toHaveBeenLastCalledWith(
      expect.objectContaining({ line: 2, side: 'old' }),
    );
  });

  it('renders split rows and the inline comment composer for the matching line', () => {
    renderViewer({
      mode: 'split',
      composerTarget: { file: 'src/a.ts', line: 2, side: 'new', excerpt: 'new line' },
    });
    expect(screen.getByTestId('review-comment-input')).toBeInTheDocument();
  });

  it('falls back to the raw patch when nothing can be parsed', () => {
    const raw = parseFileDiff({
      file: 'bin.dat',
      status: 'modified',
      additions: 0,
      deletions: 0,
      patch: 'Binary files differ',
    });
    renderViewer({ file: raw });
    expect(screen.getByText('No textual diff')).toBeInTheDocument();
    expect(screen.getByText('Binary files differ')).toBeInTheDocument();
  });
});
