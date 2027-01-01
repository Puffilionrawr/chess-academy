import React from 'react';
import type { PieceColor } from '../types/chess';
import {
  type CapturablePieceType,
  type SideMaterialInfo,
  formatMaterialTooltip,
} from '../utils/material';
import { ChessPieceSvg } from './ChessPieces';

interface CapturedPiecesInlineProps {
  side: SideMaterialInfo;
  opponentBoardPoints: number;
  /** When true, shows a subtle board-material total when no pieces have been captured yet (e.g. Custom Board) */
  showBoardPointsFallback?: boolean;
}

/**
 * Inline captured opponent pieces + earned capture points + net material advantage (+N) pill.
 * Designed to drop directly inside existing player strips (Bermain, Review) or standalone MaterialStrip bars.
 */
export const CapturedPiecesInline: React.FC<CapturedPiecesInlineProps> = ({
  side,
  opponentBoardPoints,
  showBoardPointsFallback = false,
}) => {
  // Opponent's piece color is what this side captured!
  const capturedColor: PieceColor = side.color === 'w' ? 'b' : 'w';
  const tooltip = formatMaterialTooltip(side, opponentBoardPoints);

  // Group identical consecutive piece types tightly (Chess.com / Lichess style)
  const grouped: { type: CapturablePieceType; count: number }[] = [];
  for (const piece of side.capturedPieces) {
    const last = grouped[grouped.length - 1];
    if (last && last.type === piece) {
      last.count += 1;
    } else {
      grouped.push({ type: piece, count: 1 });
    }
  }

  const hasCaptures = side.capturedPieces.length > 0;
  const hasAdvantage = side.advantage > 0;

  if (!hasCaptures && !hasAdvantage && !showBoardPointsFallback) {
    return null;
  }

  return (
    <div
      title={tooltip}
      data-material-side={side.color}
      className="inline-flex flex-wrap items-center gap-1.5 min-h-[20px]"
    >
      {hasCaptures && (
        <div
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border ${
            capturedColor === 'b'
              ? 'bg-slate-200/12 border-slate-600/70'
              : 'bg-slate-900/75 border-slate-700/80'
          }`}
        >
          {grouped.map((g, gIdx) => (
            <div key={`${g.type}-${gIdx}`} className="inline-flex items-center">
              {Array.from({ length: g.count }).map((_, i) => (
                <span
                  key={`${g.type}-${i}`}
                  className={`inline-block w-4 h-4 shrink-0 ${i > 0 ? '-ml-1.5' : ''}`}
                >
                  <ChessPieceSvg type={g.type} color={capturedColor} className="w-full h-full" />
                </span>
              ))}
            </div>
          ))}
        </div>
      )}

      {hasCaptures && (
        <span
          data-captured-points={side.capturedPoints}
          className="text-[11px] font-mono font-semibold text-slate-300 px-1.5 py-0.5 rounded bg-slate-900/80 border border-slate-700/80"
        >
          +{side.capturedPoints} pt
        </span>
      )}

      {!hasCaptures && showBoardPointsFallback && (
        <span className="text-[11px] font-mono text-slate-400">
          Materi: <strong className="text-slate-200">{side.boardPoints}</strong> pt
        </span>
      )}

      {hasAdvantage && (
        <span
          data-material-advantage={side.advantage}
          className="text-[11px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/45 text-emerald-300"
        >
          Unggul +{side.advantage}
        </span>
      )}
    </div>
  );
};

interface MaterialStripProps {
  side: SideMaterialInfo;
  opponentBoardPoints: number;
  label?: string;
  showBoardPointsFallback?: boolean;
  className?: string;
}

/**
 * Compact standalone player/side bar with captured pieces & material points
 * for views that don't have a dedicated player strip (Explorer, Custom Board, Academy).
 */
export const MaterialStrip: React.FC<MaterialStripProps> = ({
  side,
  opponentBoardPoints,
  label,
  showBoardPointsFallback = false,
  className = '',
}) => {
  const isWhite = side.color === 'w';
  const sideLabel = label ?? (isWhite ? 'Putih' : 'Hitam');
  const tooltip = formatMaterialTooltip(side, opponentBoardPoints);

  return (
    <div
      title={tooltip}
      className={`flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl ui-surface border text-xs ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`w-5 h-5 rounded border flex items-center justify-center text-[10px] font-extrabold shrink-0 ${
            isWhite
              ? 'bg-slate-100 border-slate-300 text-slate-950'
              : 'bg-slate-800 border-slate-600 text-slate-100'
          }`}
        >
          {isWhite ? 'P' : 'H'}
        </span>
        <span className="font-bold text-slate-200 truncate">{sideLabel}</span>
      </div>

      <div className="flex items-center gap-2">
        <CapturedPiecesInline
          side={side}
          opponentBoardPoints={opponentBoardPoints}
          showBoardPointsFallback={showBoardPointsFallback}
        />
        {side.capturedPieces.length === 0 && side.advantage === 0 && !showBoardPointsFallback && (
          <span className="text-[11px] font-mono text-slate-500">0 pt</span>
        )}
      </div>
    </div>
  );
};
