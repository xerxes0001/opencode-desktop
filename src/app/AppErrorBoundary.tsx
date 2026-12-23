import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../shared/ui';
import styles from './app.module.css';

interface State {
  error: Error | null;
}

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env?.DEV) console.error('[app] render error', error, info);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className={styles.errorScreen} role="alert">
        <div className={styles.errorCard}>
          <h1 className={styles.errorTitle}>Something went wrong.</h1>
          <p className={styles.errorBody}>
            An unexpected error stopped this screen from rendering. Your saved servers and settings
            stay on this computer.
          </p>
          <div className={styles.notFoundActions}>
            <Button variant="primary" size="md" onClick={this.handleReload}>
              Reload app
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
