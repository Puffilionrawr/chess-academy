import React from 'react';
import type { MoveRecord } from '../types/chess';
import { CLASSIFICATION_META, scoreToWhiteWinPct } from '../utils/chessHelpers';

interface AdvantageChartProps {
  moves: MoveRecord[];
  selectedPly: number;
  onSelectPly: (ply: number) => void;
}

export const AdvantageChart: React.FC<AdvantageChartProps> = ({
  moves,
  selectedPly,
  onSelectPly,
}) => {
  if (moves.length === 0) {
    return (
      <div className="h-28 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-center text-xs text-slate-500">
        Grafik keunggulan akan muncul setelah permainan berjalan.
      </div>
    );
  }

  const width = 560;
  const height = 120;
  const padX = 10;
  const padY = 10;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const points = [
    { ply: 0, whitePct: 50, record: null as MoveRecord | null },
    ...moves.map((m) => ({
      ply: m.ply,
      whitePct: scoreToWhiteWinPct(m.evalAfter),
      record: m,
    })),
  ];

  const maxPly = Math.max(1, points.length - 1);
  const toX = (ply: number) => padX + (ply / maxPly) * innerW;
  const toY = (whitePct: number) => padY + ((100 - whitePct) / 100) * innerH;

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.ply).toFixed(1)} ${toY(pt.whitePct).toFixed(1)}`)
    .join(' ');

  const midY = toY(50);
  const areaPath = `${linePath} L ${toX(points[points.length - 1].ply).toFixed(1)} ${height - padY} L ${toX(0).toFixed(1)} ${height - padY} Z`;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
      <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
        <span className="font-medium text-slate-300">Grafik Keunggulan (Putih di atas, Hitam di bawah)</span>
        <span className="font-mono text-slate-500">Klik titik untuk lompat ke langkah</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-28 overflow-visible">
        <defs>
          <linearGradient id="evalFillGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8fafc" stopOpacity="0.4" />
            <stop offset="50%" stopColor="#94a3b8" stopOpacity="0.15" />
            <stop offset="100%" stopColor="#0f172a" stopOpacity="0.05" />
          </linearGradient>
        </defs>

        {/* Background bands */}
        <rect x={padX} y={padY} width={innerW} height={innerH / 2} fill="#f8fafc" opacity="0.04" />
        <rect x={padX} y={midY} width={innerW} height={innerH / 2} fill="#020617" opacity="0.35" />

        {/* 50% Equal line */}
        <line
          x1={padX}
          y1={midY}
          x2={width - padX}
          y2={midY}
          stroke="#475569"
          strokeDasharray="4 4"
          strokeWidth="1"
        />

        {/* Area & Line */}
        <path d={areaPath} fill="url(#evalFillGrad)" />
        <path d={linePath} fill="none" stroke="#e2e8f0" strokeWidth="2" strokeLinejoin="round" />

        {/* Selected ply vertical indicator */}
        {selectedPly >= 0 && selectedPly <= maxPly && (
          <line
            x1={toX(selectedPly)}
            y1={padY}
            x2={toX(selectedPly)}
            y2={height - padY}
            stroke="#10b981"
            strokeWidth="1.5"
            opacity="0.8"
          />
        )}

        {/* Clickable nodes for player mistakes/blunders/brilliancies and selected ply */}
        {points.slice(1).map((pt) => {
          const rec = pt.record!;
          const isSelected = pt.ply === selectedPly;
          const isNotable =
            rec.isPlayerMove &&
            (rec.classification === 'blunder' ||
              rec.classification === 'mistake' ||
              rec.classification === 'inaccuracy' ||
              rec.classification === 'brilliant');

          const cx = toX(pt.ply);
          const cy = toY(pt.whitePct);
          const dotColor = isNotable ? CLASSIFICATION_META[rec.classification].hex : '#94a3b8';

          return (
            <g key={pt.ply} className="cursor-pointer" onClick={() => onSelectPly(pt.ply)}>
              <circle cx={cx} cy={cy} r={10} fill="transparent" />
              {(isNotable || isSelected) && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 5 : 3.5}
                  fill={dotColor}
                  stroke={isSelected ? '#ffffff' : '#0f172a'}
                  strokeWidth={isSelected ? 2 : 1.2}
                />
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
