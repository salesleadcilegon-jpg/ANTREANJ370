import { useState } from 'react';
import { Calculator, ExternalLink, Loader2, RefreshCw } from 'lucide-react';

const PROMO_CALCULATOR_URL =
  'https://script.google.com/macros/s/AKfycbze0Hiwf5Oqae4Xj6oaZ8AdVpv_pk9ZtPS6AROZaTDPHLTLBUhH-5rBq_m3vZAMQLvLzg/exec';

export function PromoCalculatorPage({ appName }: { appName: string }) {
  const [iframeKey, setIframeKey] = useState(0);
  const [loading, setLoading] = useState(true);

  const handleReload = () => {
    setLoading(true);
    setIframeKey((k) => k + 1);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-3 lg:h-[100dvh] lg:overflow-hidden flex flex-col gap-2.5">
      {/* Compact Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#233A2B]/15 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#FF3B1A]">
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>{appName}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-[#233A2B] tracking-tight leading-tight">
            Kalkulator Promo
          </h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReload}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 hover:border-[#FF3B1A] text-xs font-bold text-[#233A2B] cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#FF3B1A] ${loading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          <a
            href={PROMO_CALCULATOR_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#233A2B] hover:bg-[#2E4B38] text-xs font-bold text-[#EADBBF] transition-colors"
            title="Cadangan jika browser memblokir frame eksternal"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[#FF3B1A]" />
            <span className="hidden sm:inline">Mode Layar Penuh</span>
          </a>
        </div>
      </div>

      {/* Slim Loading Progress Bar */}
      <div className="h-1 w-full rounded-full bg-[#233A2B]/10 overflow-hidden shrink-0">
        {loading ? (
          <div className="h-full w-2/5 rounded-full bg-[#FF3B1A] animate-progress-slide" />
        ) : (
          <div className="h-full w-full rounded-full bg-[#1E7E4E]/70 transition-all duration-500" />
        )}
      </div>

      {/* Embedded Same-Page Iframe Stage */}
      <div className="relative flex-1 min-h-[72vh] lg:min-h-0 rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 overflow-hidden shadow-sm">
        {loading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#F6EEE0]/95 backdrop-blur-xs gap-3 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-[#233A2B] flex items-center justify-center shadow-lg">
              <Loader2 className="w-6 h-6 text-[#FF3B1A] animate-spin" />
            </div>
            <div>
              <div className="text-sm font-bold text-[#233A2B]">
                Memuat Kalkulator Promo...
              </div>
              <p className="text-xs text-[#233A2B]/65 mt-0.5">
                Menampilkan kalkulator langsung di halaman ini tanpa berpindah tab.
              </p>
            </div>
          </div>
        )}

        <iframe
          key={iframeKey}
          src={PROMO_CALCULATOR_URL}
          title="Kalkulator Promo Informa Cilegon"
          onLoad={() => setLoading(false)}
          className="w-full h-full min-h-[72vh] lg:min-h-0 border-0 bg-white"
          allow="clipboard-write; clipboard-read"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>
    </div>
  );
}
