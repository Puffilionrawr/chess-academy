import React, { useRef, useState } from 'react';
import type { MoveRecord } from '../types/chess';
import {
  CLASSIFICATION_META,
  formatEngineScore,
  scoreToWhiteWinPct,
} from '../utils/chessHelpers';

interface AdvantageChartProps {
  moves: MoveRecord[];
  selectedPly: number;
  /** Called immediately on click or smoothly during pointer drag (board preview only, no heavy engine spam) */
  onSelectPly: (ply: number) => void;
  /** Called once when pointer scrub finishes so heavy engine work can run safely */
  onScrubEnd?: (ply: number) => void;
}

export const AdvantageChart: React.FC<AdvantageChartProps> = ({
  moves,
  selectedPly,
  onSelectPly,
  onScrubEnd,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const activePointerIdRef = useRef<number | null>(null);
  const lastScrubPlyRef = useRef<number>(selectedPly);

  if (moves.length === 0) {
    return (
      <div className="h-28 rounded-xl border border-slate-800 bg-slate-900/60 flex items-center justify-center text-xs text-slate-500">
        Grafik keunggulan akan muncul setelah permainan berjalan.
      </div>
    );
  }

  const width = 560;
  const height = 120;
  const padX = 12;
  const padY = 10;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const initialWhitePct = moves[0]?.evalBefore
    ? scoreToWhiteWinPct(moves[0].evalBefore)
    : 50;

  const points = [
    { ply: 0, whitePct: initialWhitePct, record: null as MoveRecord | null },
    ...moves.map((m) => ({
      ply: m.ply,
      whitePct: scoreToWhiteWinPct(m.evalAfter),
      record: m,
    })),
  ];

  const maxPly = Math.max(1, points.length - 1);
  const toX = (ply: number) => padX + (ply / maxPly) * innerW;
  const toY = (whitePct: number) => padY + ((100 - whitePct) / 100) * innerH;

  const clientXToPly = (clientX: number): number => {
    const svg = svgRef.current;
    if (!svg) return lastScrubPlyRef.current;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return lastScrubPlyRef.current;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const ratio = (svgX - padX) / innerW;
    const clamped = Math.max(0, Math.min(1, ratio));
    return Math.round(clamped * maxPly);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || activePointerIdRef.current !== null) return;
    activePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if unsupported
    }
    setIsDragging(true);
    const ply = clientXToPly(e.clientX);
    lastScrubPlyRef.current = ply;
    onSelectPly(ply);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const ply = clientXToPly(e.clientX);
    if (ply !== lastScrubPlyRef.current) {
      lastScrubPlyRef.current = ply;
      onSelectPly(ply);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setIsDragging(false);
    const finalPly = clientXToPly(e.clientX);
    lastScrubPlyRef.current = finalPly;
    onSelectPly(finalPly);
    onScrubEnd?.(finalPly);
  };

  const handlePointerCancel = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    activePointerIdRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setIsDragging(false);
    // Commit last valid scrub position without reading unreliable e.clientX === 0 on touch cancel
    const committedPly = lastScrubPlyRef.current;
    onSelectPly(committedPly);
    onScrubEnd?.(committedPly);
  };

  const linePath = points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(pt.ply).toFixed(1)} ${toY(pt.whitePct).toFixed(1)}`)
    .join(' ');

  const midY = toY(50);
  const areaPath = `${linePath} L ${toX(points[points.length - 1].ply).toFixed(1)} ${height - padY} L ${toX(0).toFixed(1)} ${height - padY} Z`;

  const activePoint = points[Math.min(Math.max(0, selectedPly), maxPly)];
  const activeMoveLabel = activePoint?.record
    ? `${activePoint.record.moveNumber}${activePoint.record.color === 'w' ? '.' : '...'} ${activePoint.record.san} (${formatEngineScore(activePoint.record.evalAfter)})`
    : moves[0]?.evalBefore
    ? `Posisi Awal (${formatEngineScore(moves[0].evalBefore)})`
    : 'Posisi Awal (0.0)';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 mb-1.5">
        <span className="font-medium text-slate-300">
          Grafik Keunggulan <span className="text-slate-500">(tekan & geser untuk menelusuri papan)</span>
        </span>
        <span className="font-mono text-xs font-semibold text-accent">{activeMoveLabel}</span>
      </div>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        className={`w-full h-28 overflow-visible touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-ew-resize'
        }`}
      >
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

        {/* Selected ply vertical scrub bar */}
        {selectedPly >= 0 && selectedPly <= maxPly && (
          <g>
            <line
              x1={toX(selectedPly)}
              y1={padY}
              x2={toX(selectedPly)}
              y2={height - padY}
              stroke="var(--accent-400, #34d399)"
              strokeWidth={isDragging ? '2.2' : '1.5'}
              opacity="0.9"
            />
            {activePoint && (
              <circle
                cx={toX(selectedPly)}
                cy={toY(activePoint.whitePct)}
                r={isDragging ? 6 : 5}
                fill="var(--accent-400, #34d399)"
                stroke="#ffffff"
                strokeWidth="2"
              />
            )}
          </g>
        )}

        {/* Notable move markers (blunders, mistakes, inaccuracies, brilliancies) */}
        {points.slice(1).map((pt) => {
          const rec = pt.record!;
          const isSelected = pt.ply === selectedPly;
          const isNotable =
            rec.isPlayerMove &&
            (rec.classification === 'blunder' ||
              rec.classification === 'miss' ||
              rec.classification === 'mistake' ||
              rec.classification === 'inaccuracy' ||
              rec.classification === 'great' ||
              rec.classification === 'brilliant');

          if (!isNotable || isSelected) return null;

          const cx = toX(pt.ply);
          const cy = toY(pt.whitePct);
          const dotColor = CLASSIFICATION_META[rec.classification].hex;

          return (
            <circle
              key={pt.ply}
              cx={cx}
              cy={cy}
              r={3.5}
              fill={dotColor}
              stroke="#0f172a"
              strokeWidth="1.2"
              className="pointer-events-none"
            />
          );
        })}
      </svg>
    </div>
  );
};
