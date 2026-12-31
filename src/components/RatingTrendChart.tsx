import React, { useMemo, useState } from 'react';
import { ExternalLink, PlayCircle, TrendingDown, TrendingUp } from 'lucide-react';
import type { RatingPoint, TimeClass30DayTrend } from '../types/scouting';
import { TIME_CLASS_LABELS } from '../services/chessComScouting';

interface RatingTrendChartProps {
  trend: TimeClass30DayTrend;
  onReviewGame?: (gameId: string) => void;
}

const OUTCOME_COLORS: Record<RatingPoint['outcome'], string> = {
  win: '#34d399',
  loss: '#fb7185',
  draw: '#fbbf24',
};

const OUTCOME_LABELS: Record<RatingPoint['outcome'], string> = {
  win: 'Menang',
  loss: 'Kalah',
  draw: 'Remis',
};

function formatShortDate(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
  });
}

function formatFullDateTime(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const RatingTrendChart: React.FC<RatingTrendChartProps> = ({
  trend,
  onReviewGame,
}) => {
  const points = trend.points;
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const chartData = useMemo(() => {
    const width = 640;
    const height = 180;
    const padLeft = 44;
    const padRight = 16;
    const padTop = 16;
    const padBottom = 26;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    if (points.length === 0) {
      return null;
    }

    const ratings = points.map((p) => p.rating);
    const rawMin = Math.min(...ratings);
    const rawMax = Math.max(...ratings);
    const padRating = Math.max(15, Math.round((rawMax - rawMin) * 0.12));
    const minY = Math.max(100, rawMin - padRating);
    const maxY = rawMax + padRating;
    const spanY = Math.max(10, maxY - minY);

    const toX = (idx: number) =>
      points.length === 1 ? padLeft + innerW / 2 : padLeft + (idx / (points.length - 1)) * innerW;
    const toY = (rating: number) => padTop + ((maxY - rating) / spanY) * innerH;

    const coords = points.map((p, idx) => ({
      idx,
      x: toX(idx),
      y: toY(p.rating),
      point: p,
    }));

    const linePath = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');

    const baselineY = height - padBottom;
    const areaPath =
      coords.length > 1
        ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`
        : '';

    const yTicks = [
      maxY,
      Math.round((maxY + minY) / 2),
      minY,
    ];

    // Pick sparse x-axis date ticks (start, mid, end)
    const xTickIndices =
      points.length === 1
        ? [0]
        : points.length === 2
        ? [0, 1]
        : [0, Math.floor((points.length - 1) / 2), points.length - 1];

    // Show individual dots when <= 80 games; for larger samples, show sampled dots + peak/low/end
    const dotStep = points.length > 80 ? Math.ceil(points.length / 55) : 1;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      innerW,
      baselineY,
      coords,
      linePath,
      areaPath,
      yTicks,
      xTickIndices,
      dotStep,
      toY,
    };
  }, [points]);

  if (!chartData || points.length === 0) {
    return (
      <div className="h-40 rounded-xl border border-slate-800 ui-surface-deep flex items-center justify-center text-xs text-slate-500">
        Belum ada data rating untuk mode {TIME_CLASS_LABELS[trend.timeClass]} dalam 30 hari terakhir.
      </div>
    );
  }

  const activeIdx =
    selectedIdx !== null && selectedIdx >= 0 && selectedIdx < points.length
      ? selectedIdx
      : points.length - 1;
  const activeCoord = chartData.coords[activeIdx];
  const deltaPositive = trend.ratingDelta >= 0;

  return (
    <div className="rounded-xl border border-slate-800 ui-surface-deep p-3.5 space-y-2.5 print-card">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-slate-100">
            Tren Rating {TIME_CLASS_LABELS[trend.timeClass]} (30 Hari)
          </span>
          <span
            className={`inline-flex items-center gap-1 font-mono font-bold px-2 py-0.5 rounded-full text-[11px] border ${
              deltaPositive
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
            }`}
          >
            {deltaPositive ? (
              <TrendingUp className="w-3 h-3" />
            ) : (
              <TrendingDown className="w-3 h-3" />
            )}
            {deltaPositive ? `+${trend.ratingDelta}` : trend.ratingDelta}
          </span>
        </div>

        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
          <span>
            Awal: <strong className="text-slate-200">{trend.startRating}</strong>
          </span>
          <span>
            Akhir: <strong className="text-white">{trend.endRating}</strong>
          </span>
          <span>
            Rentang:{' '}
            <strong className="text-slate-200">
              {trend.lowRating}–{trend.peakRating}
            </strong>
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${chartData.width} ${chartData.height}`}
        className="w-full h-44 overflow-visible select-none"
        role="img"
        aria-label={`Grafik tren rating ${TIME_CLASS_LABELS[trend.timeClass]} 30 hari terakhir`}
      >
        <defs>
          <linearGradient id={`scoutingGrad-${trend.timeClass}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-400, #34d399)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--accent-400, #34d399)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal Grid & Y Labels */}
        {chartData.yTicks.map((val, i) => {
          const y = chartData.toY(val);
          return (
            <g key={`${val}-${i}`}>
              <line
                x1={chartData.padLeft}
                y1={y}
                x2={chartData.width - chartData.padRight}
                y2={y}
                stroke="#334155"
                strokeDasharray="3 4"
                strokeWidth="1"
                opacity="0.55"
              />
              <text
                x={chartData.padLeft - 6}
                y={y + 3.5}
                textAnchor="end"
                fontSize="10"
                fill="#94a3b8"
                fontFamily="JetBrains Mono, monospace"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Area & Polyline */}
        {chartData.areaPath && (
          <path d={chartData.areaPath} fill={`url(#scoutingGrad-${trend.timeClass})`} />
        )}
        {points.length > 1 && (
          <path
            d={chartData.linePath}
            fill="none"
            stroke="var(--accent-400, #34d399)"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {/* Active Vertical Guide */}
        {activeCoord && (
          <line
            x1={activeCoord.x}
            y1={chartData.padTop}
            x2={activeCoord.x}
            y2={chartData.baselineY}
            stroke="var(--accent-300, #6ee7b7)"
            strokeDasharray="2 3"
            strokeWidth="1.2"
            opacity="0.7"
          />
        )}

        {/* Interactive Point Dots */}
        {chartData.coords.map((c) => {
          const isActive = c.idx === activeIdx;
          const isKeyDot =
            isActive ||
            c.idx === 0 ||
            c.idx === points.length - 1 ||
            c.idx % chartData.dotStep === 0;
          if (!isKeyDot) return null;
          return (
            <g key={c.idx}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isActive ? 5.5 : 3}
                fill={OUTCOME_COLORS[c.point.outcome]}
                stroke={isActive ? '#ffffff' : '#0f172a'}
                strokeWidth={isActive ? 2 : 1.2}
                className="cursor-pointer transition-all"
                onMouseEnter={() => setSelectedIdx(c.idx)}
                onClick={() => setSelectedIdx(c.idx)}
              />
              {/* Larger invisible hit area for comfortable hover/tap */}
              <circle
                cx={c.x}
                cy={c.y}
                r={10}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setSelectedIdx(c.idx)}
                onClick={() => setSelectedIdx(c.idx)}
              />
            </g>
          );
        })}

        {/* X Axis Date Ticks */}
        {chartData.xTickIndices.map((idx) => {
          const c = chartData.coords[idx];
          if (!c) return null;
          const anchor =
            idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle';
          return (
            <text
              key={`x-${idx}`}
              x={c.x}
              y={chartData.height - 6}
              textAnchor={anchor}
              fontSize="10"
              fill="#94a3b8"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatShortDate(c.point.endTimeUnix)}
            </text>
          );
        })}
      </svg>

      {/* Selected Point Inspector Bar */}
      {activeCoord && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px] text-slate-300">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`font-bold px-2 py-0.5 rounded-full border ${
                activeCoord.point.outcome === 'win'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : activeCoord.point.outcome === 'loss'
                  ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              {OUTCOME_LABELS[activeCoord.point.outcome]}
            </span>
            <span className="font-mono font-bold text-white">
              Rating {activeCoord.point.rating}
            </span>
            <span className="text-slate-400">
              vs <strong className="text-slate-200">{activeCoord.point.opponentUsername}</strong> (
              {activeCoord.point.opponentRating})
            </span>
            <span className="text-slate-500 hidden sm:inline">•</span>
            <span className="text-slate-400 truncate max-w-[240px]">
              {activeCoord.point.openingName}
            </span>
          </div>
          <div className="flex items-center gap-2 text-slate-400">
            <span className="font-mono">{formatFullDateTime(activeCoord.point.endTimeUnix)}</span>
            {onReviewGame ? (
              <button
                type="button"
                onClick={() => onReviewGame(activeCoord.point.gameId)}
                className="no-print px-2 py-0.5 rounded-lg btn-accent-soft border text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <PlayCircle className="w-3 h-3" />
                Review
              </button>
            ) : (
              <a
                href={activeCoord.point.gameUrl}
                target="_blank"
                rel="noreferrer"
                className="no-print text-accent hover:underline inline-flex items-center gap-1 font-semibold"
              >
                Partai
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
