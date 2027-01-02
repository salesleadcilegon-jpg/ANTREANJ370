import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type { AuthSessionUser, PublicQueueSnapshot } from '../types/buddyQueue';
import { apiAskAlisha, type AlishaChatMessage } from '../services/apiClient';
import { formatIdr } from '../utils/wibTime';

interface AlishaChatPageProps {
  snapshot: PublicQueueSnapshot;
  authUser: AuthSessionUser;
  appName: string;
}

const STARTER_PROMPTS = [
  'Strategi terbaik untuk menutup gap target MTD saya bulan ini?',
  'Buatkan skrip WhatsApp follow-up customer yang masih pending survei harga.',
  'Kategori produk mana yang paling potensial untuk saya naikkan Fpro & Comser?',
  'Cara menghadapi customer yang bilang harga lebih mahal dibanding kompetitor?',
  'Rangkum kondisi pencapaian tim toko minggu ini dan saran prioritas hari ini.',
];

function renderPlainFormattedText(text: string) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed whitespace-pre-wrap">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        const isBullet = /^[-•*]\s+/.test(trimmed);
        const content = isBullet ? trimmed.replace(/^[-•*]\s+/, '') : line;
        // Safely highlight **bold** segments using React nodes (no innerHTML)
        const parts = content.split(/(\*\*[^*]+\*\*)/g).map((seg, j) => {
          if (seg.startsWith('**') && seg.endsWith('**')) {
            return (
              <strong key={j} className="font-bold">
                {seg.slice(2, -2)}
              </strong>
            );
          }
          return <span key={j}>{seg}</span>;
        });

        if (isBullet) {
          return (
            <div key={i} className="flex gap-2 pl-1">
              <span className="text-[#FF3B1A] font-bold shrink-0">•</span>
              <span className="flex-1">{parts}</span>
            </div>
          );
        }
        return <p key={i}>{parts}</p>;
      })}
    </div>
  );
}

export function AlishaChatPage({ snapshot, authUser, appName }: AlishaChatPageProps) {
  const isSmt = authUser.role === 'SMT' && Boolean(authUser.employeeId);
  const firstName = isSmt ? authUser.displayName.split(' ')[0] : 'Tim';

  const makeWelcome = (): AlishaChatMessage => ({
    role: 'assistant',
    text: isSmt
      ? `Halo ${firstName}! Saya **Alisha**, AI Sales Analyst kamu di ${appName}. Aku sudah membaca data pencapaian MTD dan aktivitas Buddy 7 hari terbarumu. Mau bahas strategi kejar target, cara closing, atau skrip follow-up customer pending hari ini?`
      : `Halo! Saya **Alisha**, AI Sales Analyst untuk ${appName}. Aku siap bantu analisis pencapaian sales toko, ide strategi closing, attach Fpro & Comser, sampai skrip follow-up customer. Apa yang mau kamu tanyakan?`,
    timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
  });

  const [messages, setMessages] = useState<AlishaChatMessage[]>(() => [makeWelcome()]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const myMtd = isSmt
    ? snapshot.smtSalesMtd.find(
        (m) => m.employeeId.toUpperCase() === (authUser.employeeId ?? '').toUpperCase(),
      )
    : undefined;

  const storeTotalActual = snapshot.smtSalesMtd.reduce((s, m) => s + m.actualMtd, 0);
  const storeTotalTarget = snapshot.smtSalesMtd.reduce((s, m) => s + m.targetMtd, 0);

  const sendQuestion = async (rawText: string) => {
    const question = rawText.trim();
    if (!question || sending) return;
    setError(null);
    setInput('');

    const timeLabel = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    const userMsg: AlishaChatMessage = {
      role: 'user',
      text: question,
      timestamp: timeLabel,
    };

    const historyForApi = messages
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setSending(true);

    try {
      const res = await apiAskAlisha({
        question,
        history: historyForApi,
      });
      const replyMsg: AlishaChatMessage = {
        role: 'assistant',
        text: res.reply,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };
      setMessages((prev) => [...prev, replyMsg]);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Gagal menghubungi Alisha. Coba lagi sebentar.';
      setError(message);
    } finally {
      setSending(false);
    }
  };

  const handleReset = () => {
    setMessages([makeWelcome()]);
    setError(null);
    setInput('');
  };

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-5 py-3 lg:h-[100dvh] lg:overflow-hidden flex flex-col gap-3">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#233A2B]/15 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="relative w-10 h-10 rounded-2xl bg-[#233A2B] border border-[#EADBBF]/30 flex items-center justify-center shrink-0 shadow-sm">
            <Sparkles className="w-5 h-5 text-[#FF3B1A]" />
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#1E7E4E] border-2 border-[#EADBBF]" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#FF3B1A]">
              <span>Alisha · Live AI Sales Analyst</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#1E7E4E]">Online</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-[#233A2B] tracking-tight truncate leading-tight">
              Tanya Strategi Penjualan &amp; Capaian
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[#F6EEE0] border border-[#233A2B]/20 hover:border-[#FF3B1A] text-xs font-bold text-[#233A2B] cursor-pointer transition-colors shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#FF3B1A]" />
          <span>Chat Baru</span>
        </button>
      </div>

      {/* Main Split Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:flex-1 lg:min-h-0">
        {/* Left: Live Data Context Card & Quick Prompts */}
        <aside className="lg:col-span-4 rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 p-4 flex flex-col gap-3 lg:min-h-0 lg:overflow-y-auto">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#233A2B]">
            <TrendingUp className="w-4 h-4 text-[#FF3B1A]" />
            <span>Data yang Dibaca Alisha</span>
          </div>

          <div className="rounded-xl bg-[#233A2B] text-[#EADBBF] p-3.5 space-y-2">
            <div className="text-[11px] text-[#EADBBF]/70">
              {myMtd ? `Performa MTD · ${myMtd.smtName}` : `Ringkasan MTD · ${appName}`}
            </div>
            {myMtd ? (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Aktual MTD</div>
                  <div className="font-mono-tabular font-bold text-white">{formatIdr(myMtd.actualMtd)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Pencapaian</div>
                  <div className="font-mono-tabular font-bold text-[#FF3B1A]">{myMtd.achievementPercent}%</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Target</div>
                  <div className="font-mono-tabular font-semibold">{formatIdr(myMtd.targetMtd)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Kategori</div>
                  <div className="font-bold text-[#EADBBF]">{myMtd.category}</div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Aktual Toko</div>
                  <div className="font-mono-tabular font-bold text-white">{formatIdr(storeTotalActual)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Target Toko</div>
                  <div className="font-mono-tabular font-semibold">{formatIdr(storeTotalTarget)}</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">SMT Aktif</div>
                  <div className="font-mono-tabular font-bold text-[#FF3B1A]">{snapshot.smtMaster.length} SMT</div>
                </div>
                <div>
                  <div className="text-[10px] text-[#EADBBF]/65">Tanggal</div>
                  <div className="font-mono-tabular font-semibold">{snapshot.settings.operationalDate}</div>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-[11px] font-bold text-[#233A2B]/70">
              Pertanyaan Cepat (Klik untuk Kirim)
            </div>
            <div className="flex flex-col gap-1.5">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendQuestion(prompt)}
                  className="text-left px-3 py-2 rounded-xl bg-white/80 hover:bg-white border border-[#233A2B]/14 hover:border-[#FF3B1A] text-xs font-medium text-[#233A2B] transition-all cursor-pointer disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        </aside>

        {/* Right: Chat Stream & Input */}
        <section className="lg:col-span-8 rounded-2xl bg-[#F6EEE0] border border-[#233A2B]/15 flex flex-col min-h-[60vh] lg:min-h-0 overflow-hidden">
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <AnimatePresence initial={false}>
              {messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <motion.div
                    key={`${idx}-${msg.timestamp}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25 }}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 shadow-xs ${
                        isUser
                          ? 'bg-[#233A2B] text-[#EADBBF] rounded-br-sm'
                          : 'bg-white border border-[#233A2B]/14 text-[#233A2B] rounded-bl-sm'
                      }`}
                    >
                      <div className="flex items-center gap-2 mb-1">
                        <span
                          className={`text-[10px] font-bold uppercase tracking-wider ${
                            isUser ? 'text-[#FF3B1A]' : 'text-[#FF3B1A]'
                          }`}
                        >
                          {isUser ? (isSmt ? firstName : 'Anda') : 'Alisha AI'}
                        </span>
                        <span
                          className={`text-[10px] font-mono-tabular ${
                            isUser ? 'text-[#EADBBF]/60' : 'text-[#233A2B]/50'
                          }`}
                        >
                          {msg.timestamp}
                        </span>
                      </div>
                      {renderPlainFormattedText(msg.text)}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {sending && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex justify-start"
              >
                <div className="rounded-2xl rounded-bl-sm bg-white border border-[#233A2B]/14 px-4 py-3 flex items-center gap-2.5 text-xs text-[#233A2B]/80">
                  <Loader2 className="w-4 h-4 text-[#FF3B1A] animate-spin shrink-0" />
                  <span>Alisha sedang menganalisis data &amp; menyiapkan solusi...</span>
                </div>
              </motion.div>
            )}

            {error && (
              <div className="rounded-xl bg-[#FFE4DE] border border-[#FF3B1A]/50 px-3.5 py-2.5 text-xs text-[#7A1806] font-medium">
                {error}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Slim Activity Progress Bar */}
          {sending && (
            <div className="h-1 w-full bg-[#233A2B]/10 overflow-hidden shrink-0">
              <div className="h-full w-2/5 bg-[#FF3B1A] animate-progress-slide" />
            </div>
          )}

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="p-3 border-t border-[#233A2B]/14 bg-[#EFE5D1]/70 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
              placeholder="Tanyakan apa saja ke Alisha (contoh: cara closing sofa 15 jt)..."
              className="flex-1 h-11 px-4 rounded-xl bg-white border border-[#233A2B]/20 text-sm text-[#233A2B] placeholder:text-[#233A2B]/45 focus:outline-none focus:border-[#FF3B1A] disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              aria-label="Kirim pertanyaan ke Alisha"
              className="h-11 px-4 sm:px-5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#FF3B1A] hover:bg-[#E23012] text-white text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors shrink-0"
            >
              {sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">Kirim</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
