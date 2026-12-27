import React from 'react';
import type { EngineScore, PieceColor } from '../types/chess';
import { formatEngineScore, scoreToWhiteWinPct } from '../utils/chessHelpers';

interface EvalBarProps {
  score: EngineScore;
  orientation: PieceColor;
  hidden?: boolean;
  isAnalyzing?: boolean;
}

export const EvalBar: React.FC<EvalBarProps> = ({
  score,
  orientation,
  hidden = false,
  isAnalyzing = false,
}) => {
  if (hidden) {
    return (
      <div
        title="Mode Ujian: Evaluasi disembunyikan"
        className="w-7 sm:w-8 h-full rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-center select-none"
      >
        <span className="text-[10px] font-mono text-slate-500 -rotate-90 whitespace-nowrap tracking-wider">
          UJIAN
        </span>
      </div>
    );
  }

  const whitePct = Math.max(4, Math.min(96, scoreToWhiteWinPct(score)));
  const label = formatEngineScore(score);
  const whiteAhead = (score.mate !== null ? score.mate > 0 : (score.cp ?? 0) >= 0);

  // When oriented as White, White is at the bottom. When Black, White is at the top.
  const bottomHeightPct = orientation === 'w' ? whitePct : 100 - whitePct;
  const bottomIsWhite = orientation === 'w';

  return (
    <div
      className="relative w-7 sm:w-8 h-full rounded-lg overflow-hidden border border-slate-700/80 bg-slate-950 shadow-inner select-none flex flex-col justify-end"
      title={`Evaluasi Stockfish: ${label}`}
    >
      {/* Top half fill */}
      <div
        className={`absolute inset-0 ${bottomIsWhite ? 'bg-slate-800' : 'bg-slate-100'}`}
      />

      {/* Bottom dynamic fill */}
      <div
        style={{ height: `${bottomHeightPct}%` }}
        className={`relative w-full transition-all duration-500 ease-out ${
          bottomIsWhite ? 'bg-slate-100' : 'bg-slate-800'
        }`}
      />

      {/* Center 50% marker */}
      <div className="absolute left-0 right-0 top-1/2 h-px bg-emerald-500/40 pointer-events-none" />

      {/* Score label positioned on the winning side */}
      <span
        className={`absolute left-0 right-0 text-center text-[9px] sm:text-[10px] font-mono font-bold px-0.5 pointer-events-none ${
          whiteAhead
            ? orientation === 'w'
              ? 'bottom-1.5 text-slate-900'
              : 'top-1.5 text-slate-900'
            : orientation === 'w'
            ? 'top-1.5 text-slate-100'
            : 'bottom-1.5 text-slate-100'
        }`}
      >
        {label}
      </span>

      {/* Subtle pulse indicator while calculating */}
      {isAnalyzing && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-emerald-400 animate-ping opacity-75 pointer-events-none" />
      )}
    </div>
  );
};
