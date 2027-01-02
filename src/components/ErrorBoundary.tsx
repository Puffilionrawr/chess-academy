import React from 'react';
import { AlertTriangle, RefreshCw, Trash2 } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  onResetTab?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : String(error || 'Terjadi galat tak terduga.');
    return { hasError: true, errorMessage: msg };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error(`[Karsa Catur ErrorBoundary${this.props.scopeLabel ? ` · ${this.props.scopeLabel}` : ''}]`, error, info.componentStack);
  }

  private handleReloadTab = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onResetTab) {
      this.props.onResetTab();
    } else if (!this.props.scopeLabel) {
      window.location.reload();
    }
  };

  private handleClearLocalCache = async () => {
    try {
      const keysToClear = [
        'karsa_catur_scouting_cache_v2',
        'karsa_catur_scouting_recent_v1',
        'karsa_catur_local_review_acc_v1',
      ];
      for (const k of keysToClear) {
        try {
          localStorage.removeItem(k);
        } catch {
          // ignore
        }
      }
      if (typeof caches !== 'undefined') {
        const names = await caches.keys();
        await Promise.all(names.map((n) => caches.delete(n)));
      }
    } catch {
      // ignore
    }
    this.setState({ hasError: false, errorMessage: '' });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const scopeText = this.props.scopeLabel ? `Tab ${this.props.scopeLabel}` : 'Aplikasi Karsa Catur';

    return (
      <div className="min-h-[320px] flex items-center justify-center p-6">
        <div className="ui-surface border border-rose-500/40 rounded-2xl max-w-lg w-full p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/40 mx-auto flex items-center justify-center text-rose-300">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-bold text-white">
              {scopeText} Mengalami Kendala
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Terjadi kesalahan saat merender tampilan ini. Data progres Akademi &amp; Riwayat kamu tetap aman.
            </p>
            {this.state.errorMessage && (
              <div className="mt-2 rounded-xl bg-slate-950/80 border border-slate-800 px-3 py-2 text-[11px] font-mono text-rose-200 break-words">
                {this.state.errorMessage}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleReloadTab}
              className="px-4 py-2 rounded-xl btn-accent text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-4 h-4" />
              Muat Ulang Tab
            </button>
            <button
              type="button"
              onClick={() => void this.handleClearLocalCache()}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-rose-600/25 border border-slate-700 hover:border-rose-500/50 text-xs sm:text-sm font-semibold text-slate-200 hover:text-rose-100 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              Bersihkan Cache Lokal
            </button>
          </div>
        </div>
      </div>
    );
  }
}
