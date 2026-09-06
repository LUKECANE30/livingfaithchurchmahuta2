import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { sanitizeErrorMessage } from '../../lib/errorSanitizer';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  safeMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      safeMessage: 'An unexpected application error occurred.'
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    const safe = sanitizeErrorMessage(error, 'An unexpected issue occurred while rendering this page.');
    return {
      hasError: true,
      safeMessage: safe
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log privately to internal developer console only; NEVER show componentStack to end user
    console.error('[ErrorBoundary caught error]', {
      name: error?.name,
      message: error?.message,
      componentStack: errorInfo?.componentStack
    });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleReset = () => {
    this.setState({ hasError: false, safeMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div 
          id="app-error-boundary"
          className="min-h-screen bg-slate-100 flex items-center justify-center p-6"
        >
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xl max-w-lg w-full p-8 text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto shadow-inner">
              <AlertTriangle className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h1 className="text-xl font-black text-slate-900 tracking-tight">
                Living Faith Church Mahuta
              </h1>
              <h2 className="text-base font-bold text-slate-700">
                Notice: Application Reload Recommended
              </h2>
              <p className="text-sm text-slate-500 leading-relaxed">
                {this.state.safeMessage}
              </p>
              <p className="text-xs text-slate-400">
                Your local member database and offline sync entries remain safely intact.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-center gap-3">
              <button
                id="error-boundary-reset-btn"
                onClick={this.handleReset}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-bold shadow-md transition-all active:scale-95 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
              <button
                id="error-boundary-reload-btn"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-sm font-bold border border-slate-300 transition-all active:scale-95 cursor-pointer"
              >
                <span>Reload Page</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
