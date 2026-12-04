import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
  details?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = 'Something went wrong while running the store app.';
    let details = error.message;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed === 'object' && 'operationType' in parsed) {
        message =
          'Cloud sync access was blocked or interrupted. Your local IndexedDB data remains safe.';
        details = `${String(parsed.operationType).toUpperCase()} on ${
          parsed.path || 'Firestore'
        }: ${parsed.error}`;
      }
    } catch {
      // Plain error message
    }

    return {
      hasError: true,
      message,
      details,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full flex items-center justify-center bg-slate-200 dark:bg-slate-950 p-4">
          <div className="w-full max-w-[390px] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-xl space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  SHAJAHAN MINI SUPER STORE
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  {this.state.message}
                </p>
              </div>
            </div>

            {this.state.details && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-[11px] font-mono text-slate-600 dark:text-slate-400 break-words">
                {this.state.details}
              </div>
            )}

            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 text-white text-xs font-bold"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Store POS
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
