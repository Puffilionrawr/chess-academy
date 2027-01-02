import React, { useEffect } from 'react';
import {
  Clapperboard,
  GraduationCap,
  Link2,
  Radar,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import type { AppTabId } from '../hooks/useAppRouter';

interface OnboardingModalProps {
  open: boolean;
  onSelectTrack: (tab: AppTabId) => void;
  onDismiss: () => void;
}

const TRACKS: Array<{
  tab: AppTabId;
  title: string;
  badge: string;
  description: string;
  icon: React.FC<{ className?: string }>;
  accentClass: string;
}> = [
  {
    tab: 'academy',
    title: 'Bermain & Akademi 33 Modul',
    badge: 'Mulai Belajar',
    description:
      'Lawan Stockfish 19 NNUE dengan jam catur & pelatih real-time, atau pelajari 33 modul pembukaan, taktik, strategi, dan endgame.',
    icon: GraduationCap,
    accentClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/40',
  },
  {
    tab: 'review',
    title: 'Review Game Chess.com',
    badge: 'Evaluasi D14',
    description:
      'Tempel tautan partai Chess.com untuk analisis tiap langkah (Brilian, Hebat, Terbaik, Blunder) lengkap dengan cabang eksplorasi What-If.',
    icon: Link2,
    accentClass: 'text-sky-300 bg-sky-500/15 border-sky-500/40',
  },
  {
    tab: 'scouting',
    title: 'Scouting Lawan & Mode Turnamen',
    badge: 'Fair Play & VS Cloning',
    description:
      'Petakan repertoar, kelemahan, Indeks Anomali Fair Play, lawan bot VS Cloning, atau screening massal daftar peserta turnamen.',
    icon: Radar,
    accentClass: 'text-amber-300 bg-amber-500/15 border-amber-500/40',
  },
  {
    tab: 'studio',
    title: 'Motion Chess Edit Studio',
    badge: 'Ekspor MP4 3D',
    description:
      'Ubah partai terbaikmu menjadi video motion edit vertikal 9:16, 1:1, atau 16:9 dengan transisi 3D dan sinkronisasi beat musik.',
    icon: Clapperboard,
    accentClass: 'text-purple-300 bg-purple-500/15 border-purple-500/40',
  },
];

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  onSelectTrack,
  onDismiss,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onDismiss]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="ui-surface-solid border rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                <Sparkles className="w-3.5 h-3.5" />
                Selamat Datang di Karsa Catur
              </div>
              <h2 id="onboarding-title" className="text-lg sm:text-xl font-extrabold text-white">
                Pilih Jalur Latihan atau Analisis Pertamamu
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Berjalan offline langsung di browser dengan Stockfish 19 NNUE WebAssembly. Kamu bisa membuka panduan cepat ini kapan saja dari tombol Bantuan.
              </p>
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Tutup panduan awal"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {TRACKS.map((track) => {
              const Icon = track.icon;
              return (
                <button
                  key={track.tab}
                  type="button"
                  onClick={() => onSelectTrack(track.tab)}
                  className="text-left rounded-2xl ui-surface-deep border border-slate-800 hover:border-accent p-4 transition-all space-y-2.5 group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`w-9 h-9 rounded-xl border inline-flex items-center justify-center ${track.accentClass}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                      {track.badge}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white group-hover:text-accent-light transition-colors">
                      {track.title}
                    </div>
                    <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                      {track.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-800">
            <button
              type="button"
              onClick={() => onSelectTrack('play')}
              className="px-4 py-2 rounded-xl btn-accent text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
            >
              <Swords className="w-4 h-4" />
              Langsung Bermain vs Stockfish
            </button>
            <button
              type="button"
              onClick={onDismiss}
              className="px-3.5 py-2 rounded-xl ui-surface-deep border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-300"
            >
              Lewati
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
