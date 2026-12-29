import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi gangguan saat memuat antarmuka aplikasi.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[BUDDY QUEUE UI Error]', error, info.componentStack);
  }

  private handleReload = () => {
    try {
      sessionStorage.setItem('buddy_queue_intro_seen', '1');
    } catch {
      // Ignore storage errors
    }
    window.location.replace(`${window.location.origin}/?autostart=1`);
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen w-full bg-[#EADBBF] text-[#233A2B] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-3xl bg-[#FAF4E9] border border-[#233A2B]/18 shadow-xl p-6 text-center space-y-4">
          <div className="text-[11px] font-bold uppercase tracking-widest text-[#FF3B1A]">
            BUDDY QUEUE · Informa Cilegon
          </div>
          <h1 className="text-xl font-extrabold text-[#233A2B]">
            Tampilan Perlu Dimuat Ulang
          </h1>
          <p className="text-sm text-[#233A2B]/80 leading-relaxed">
            Perangkat sempat membatasi grafis 3D atau koneksi halaman. Ketuk tombol di bawah untuk
            membuka tampilan antrian secara langsung.
          </p>
          {this.state.errorMessage && (
            <div className="rounded-xl bg-[#233A2B]/6 border border-[#233A2B]/12 px-3 py-2 text-[11px] font-mono text-[#233A2B]/70 break-words">
              {this.state.errorMessage}
            </div>
          )}
          <button
            type="button"
            onClick={this.handleReload}
            className="w-full py-3 px-4 rounded-xl bg-[#FF3B1A] hover:bg-[#e13214] text-white text-sm font-bold cursor-pointer transition-colors"
          >
            Muat Ulang Aplikasi
          </button>
        </div>
      </div>
    );
  }
}
