import React, { useEffect } from 'react';
import {
  Flag,
  Gauge,
  Loader2,
  RotateCcw,
  Scale,
  Star,
  Trophy,
  X,
} from 'lucide-react';
import type { MoveClassification, SavedGameSummary } from '../types/chess';

export interface GameOverModalProps {
  open: boolean;
  result: SavedGameSummary['result'];
  reason: string;
  accuracy: number;
  playerMoveCount: number;
  opponentLabel: string;
  counts: Record<MoveClassification, number>;
  isFinalizingAnalysis?: boolean;
  onReview: () => void;
  onRematch: () => void;
  onClose: () => void;
}

function getHeaderMeta(result: SavedGameSummary['result']): {
  title: string;
  iconBg: string;
  iconColor: string;
  accentText: string;
  kind: 'win' | 'loss' | 'draw' | 'unfinished';
} {
  switch (result) {
    case 'win':
      return {
        title: 'Anda Menang!',
        iconBg: 'bg-amber-500/15 border-amber-400/40',
        iconColor: 'text-amber-400',
        accentText: 'text-emerald-400',
        kind: 'win',
      };
    case 'loss':
      return {
        title: 'Anda Kalah',
        iconBg: 'bg-rose-500/15 border-rose-400/40',
        iconColor: 'text-rose-400',
        accentText: 'text-rose-300',
        kind: 'loss',
      };
    case 'draw':
      return {
        title: 'Permainan Remis!',
        iconBg: 'bg-amber-500/15 border-amber-400/40',
        iconColor: 'text-amber-300',
        accentText: 'text-amber-300',
        kind: 'draw',
      };
    default:
      return {
        title: 'Permainan Selesai',
        iconBg: 'bg-sky-500/15 border-sky-400/40',
        iconColor: 'text-sky-300',
        accentText: 'text-sky-300',
        kind: 'unfinished',
      };
  }
}

function formatReadableReason(reason: string): string {
  const clean = reason.trim();
  if (!clean) return 'Permainan telah berakhir';
  return clean;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  open,
  result,
  reason,
  accuracy,
  playerMoveCount,
  opponentLabel,
  counts,
  isFinalizingAnalysis = false,
  onReview,
  onRematch,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const meta = getHeaderMeta(result);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-modal-title"
      data-gameover-modal="true"
      data-gameover-result={result}
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-[380px] rounded-2xl bg-[#262522] border border-slate-700/80 shadow-2xl overflow-hidden text-slate-100">
        {/* Top-right Close Button */}
        <button
          type="button"
          data-gameover-close="true"
          onClick={onClose}
          aria-label="Tutup popup hasil permainan"
          className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="px-6 pt-7 pb-6 space-y-5">
          {/* Header: Result Icon + Title + Reason */}
          <div className="text-center space-y-1.5">
            <div className="inline-flex items-center justify-center gap-2.5">
              <span
                className={`w-10 h-10 rounded-xl border inline-flex items-center justify-center shrink-0 ${meta.iconBg}`}
              >
                {meta.kind === 'win' ? (
                  <Trophy className={`w-5 h-5 ${meta.iconColor}`} />
                ) : meta.kind === 'draw' ? (
                  <Scale className={`w-5 h-5 ${meta.iconColor}`} />
                ) : (
                  <Flag className={`w-5 h-5 ${meta.iconColor}`} />
                )}
              </span>
              <h2
                id="gameover-modal-title"
                className="text-2xl font-black tracking-tight text-white"
              >
                {meta.title}
              </h2>
            </div>
            <p className="text-xs sm:text-sm font-medium text-slate-300 leading-snug px-2">
              {formatReadableReason(reason)}
            </p>
          </div>

          {/* Accuracy & Opponent Highlight (faithful to the metric slot without fictional Elo) */}
          <div className="flex items-center justify-center gap-3.5 py-1">
            <div className="w-11 h-11 rounded-full bg-emerald-500/20 border-2 border-emerald-400/70 flex items-center justify-center shrink-0">
              <Gauge className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="text-left">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black font-mono tracking-tight text-white leading-none">
                  {playerMoveCount > 0 ? `${accuracy}%` : isFinalizingAnalysis ? '...' : '-'}
                </span>
                {isFinalizingAnalysis && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-300">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Menghitung
                  </span>
                )}
              </div>
              <div className="text-xs font-semibold text-slate-400 mt-0.5">
                Akurasi · <span className="text-slate-300">{opponentLabel}</span>
              </div>
            </div>
          </div>

          {/* 3-Column Move Highlight Cards (Hebat / Terbaik / Brilian) */}
          <div className="grid grid-cols-3 gap-2.5" data-gameover-highlights="true">
            <div
              title="Langkah Hebat (!)"
              className="rounded-xl bg-[#312f2c] border border-white/8 py-3 px-2 text-center"
            >
              <div className="inline-flex items-center justify-center gap-1.5">
                <span className="w-6 h-6 rounded-full bg-sky-500 text-slate-950 font-black text-xs inline-flex items-center justify-center">
                  !
                </span>
                <span className="text-lg font-extrabold font-mono text-sky-300 leading-none">
                  {counts.great}
                </span>
              </div>
              <div className="text-xs font-semibold text-sky-300/90 mt-1.5">Hebat</div>
            </div>

            <div
              title="Langkah Terbaik (★)"
              className="rounded-xl bg-[#312f2c] border border-white/8 py-3 px-2 text-center"
            >
              <div className="inline-flex items-center justify-center gap-1.5">
                <span className="w-6 h-6 rounded-full bg-emerald-500 text-slate-950 font-black text-xs inline-flex items-center justify-center">
                  ★
                </span>
                <span className="text-lg font-extrabold font-mono text-emerald-300 leading-none">
                  {counts.best}
                </span>
              </div>
              <div className="text-xs font-semibold text-emerald-300/90 mt-1.5">Terbaik</div>
            </div>

            <div
              title="Langkah Brilian (!!)"
              className="rounded-xl bg-[#312f2c] border border-white/8 py-3 px-2 text-center"
            >
              <div className="inline-flex items-center justify-center gap-1.5">
                <span className="w-6 h-6 rounded-full bg-cyan-500 text-slate-950 font-black text-[11px] inline-flex items-center justify-center">
                  !!
                </span>
                <span className="text-lg font-extrabold font-mono text-cyan-300 leading-none">
                  {counts.brilliant}
                </span>
              </div>
              <div className="text-xs font-semibold text-cyan-300/90 mt-1.5">Brilian</div>
            </div>
          </div>

          {/* Action Buttons: ONLY Ulasan Permainan & Tanding Ulang */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              data-gameover-review="true"
              onClick={onReview}
              className="w-full py-3.5 px-4 rounded-xl bg-[#81b64c] hover:bg-[#8ec555] active:translate-y-[1px] text-white font-extrabold text-base shadow-[0_4px_0_0_#4e7828] inline-flex items-center justify-center gap-2 transition-all"
            >
              <span className="w-5 h-5 rounded-full bg-white text-[#69983a] inline-flex items-center justify-center shrink-0">
                <Star className="w-3.5 h-3.5 fill-current" />
              </span>
              <span>Ulasan Permainan</span>
            </button>

            <button
              type="button"
              data-gameover-rematch="true"
              onClick={onRematch}
              className="w-full py-3 px-4 rounded-xl bg-[#383633] hover:bg-[#44413d] active:translate-y-[1px] border border-white/10 text-slate-100 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4 text-slate-300" />
              <span>Tanding Ulang</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
