import {
  Component,
  isValidElement,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CopyButton } from '../../../shared/ui';
import { cn } from '../../../shared/utils/cn';
import styles from './markdown.module.css';

function nodeToText(value: ReactNode): string {
  if (value === null || value === undefined || typeof value === 'boolean') return '';
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(nodeToText).join('');
  if (isValidElement(value)) {
    const props = value.props as { children?: ReactNode };
    return nodeToText(props.children);
  }
  return '';
}

const SAFE_URL = /^(https?:|mailto:)/i;

function sanitizeUrl(href: string | undefined): string | null {
  if (!href) return null;
  const trimmed = href.trim();
  if (!SAFE_URL.test(trimmed)) return null;
  return trimmed;
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const label = language?.trim() || 'Code';
  return (
    <div className={styles.codeBlock}>
      <div className={styles.codeHeader}>
        <span className={styles.codeLanguage}>{label}</span>
        <CopyButton
          text={code}
          label="Copy"
          ariaLabel="Copy code"
          className={styles.codeCopy}
          toastMessage="Copied"
        />
      </div>
      <pre className={styles.codePre}>
        <code className={styles.codeContent}>{code}</code>
      </pre>
    </div>
  );
}

function extractCodeBlock(children: ReactNode): { code: string; language?: string } {
  if (isValidElement(children)) {
    const props = children.props as { className?: string; children?: ReactNode };
    const className = typeof props.className === 'string' ? props.className : '';
    const match = /language-([\w+-]+)/.exec(className);
    return {
      code: nodeToText(props.children),
      language: match?.[1],
    };
  }
  return { code: nodeToText(children) };
}

const components: Components = {
  pre: ({ children }) => {
    const { code, language } = extractCodeBlock(children);
    return <CodeBlock code={code} language={language} />;
  },
  code: ({ children, className }) => (
    <code className={className ? cn(styles.inlineCode, className) : styles.inlineCode}>
      {children}
    </code>
  ),
  a: ({ href, title, children }) => {
    const safe = sanitizeUrl(href);
    const label = nodeToText(children);
    if (!safe) {
      return <span className={styles.blockedLink}>{children ?? label}</span>;
    }
    return (
      <a
        className={styles.link}
        href={safe}
        title={title ?? safe}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(event) => {
          event.preventDefault();
          try {
            window.open(safe, '_blank', 'noopener,noreferrer');
          } catch {
            // Opening external links is best-effort in embedded webviews.
          }
        }}
      >
        {children}
      </a>
    );
  },
  table: ({ children }) => (
    <div className={styles.tableScroll}>
      <table className={styles.table}>{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className={styles.tableHead}>{children}</thead>,
  tbody: ({ children }) => <tbody className={styles.tableBody}>{children}</tbody>,
  tr: ({ children }) => <tr className={styles.tableRow}>{children}</tr>,
  th: ({ children }) => (
    <th className={styles.tableHeaderCell} scope="col">
      {children}
    </th>
  ),
  td: ({ children }) => <td className={styles.tableCell}>{children}</td>,
  blockquote: ({ children }) => <blockquote className={styles.blockquote}>{children}</blockquote>,
  hr: () => <hr className={styles.hr} />,
  input: (props) => (
    <input
      {...props}
      className={styles.taskCheckbox}
      disabled
      readOnly
      aria-label={props.checked ? 'Completed task' : 'Incomplete task'}
    />
  ),
};

class MarkdownErrorBoundary extends Component<
  { fallback: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Rendering best-effort markdown falls back to plain text below.
  }

  componentDidUpdate(previous: { fallback: string; children: ReactNode }): void {
    if (previous.fallback !== this.props.fallback && this.state.failed) {
      this.setState({ failed: false });
    }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return <div className={styles.fallback}>{this.props.fallback}</div>;
    }
    return this.props.children;
  }
}

export interface MarkdownProps {
  text: string;
  streaming?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function Markdown({
  text,
  streaming = false,
  className,
  'data-testid': dataTestId,
}: MarkdownProps) {
  const content = text ?? '';
  return (
    <MarkdownErrorBoundary fallback={content}>
      <div
        className={cn(styles.markdown, streaming && styles.streaming, className)}
        data-streaming={streaming ? 'true' : undefined}
        data-testid={dataTestId}
      >
        {content ? (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={components}
            skipHtml
            urlTransform={(url) => sanitizeUrl(url) ?? ''}
          >
            {content}
          </ReactMarkdown>
        ) : null}
      </div>
    </MarkdownErrorBoundary>
  );
}
