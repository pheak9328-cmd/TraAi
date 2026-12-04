import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Prevents any single page or runtime hiccup from crashing the entire app.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected error' };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[Traspotify ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <p className="type-title-2-emphasized text-primary">
          {this.props.fallbackTitle || 'មានបញ្ហាបន្តិចបន្តួច (Something went wrong)'}
        </p>
        <p className="max-w-md type-callout text-secondary">{this.state.message}</p>
        <div className="mt-2 flex items-center gap-2.5">
          <button
            type="button"
            onClick={this.handleReset}
            className="h-9 rounded-pill bg-key px-4 type-body-emphasized text-white hover:opacity-90"
          >
            សាកល្បងម្តងទៀត (Retry)
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-9 rounded-pill bg-quinary px-4 type-body-emphasized text-primary hover:opacity-90"
          >
            ផ្ទុកឡើងវិញ (Reload)
          </button>
        </div>
      </div>
    );
  }
}
