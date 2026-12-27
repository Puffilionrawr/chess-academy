import React, { useEffect, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  BookMarked,
  Compass,
  Cpu,
  Globe2,
  Loader2,
  Play,
  RotateCcw,
  Undo2,
  Users,
} from 'lucide-react';
import { detectOpening } from '../data/openings';
import {
  type ExplorerDatabase,
  type ExplorerMoveStat,
  type ExplorerResponse,
  fetchOpeningExplorer,
} from '../services/lichessExplorer';
import { stockfishService } from '../services/stockfishEngine';
import type { BoardArrow, EngineAnalysis, PieceColor, PieceType } from '../types/chess';
import { formatEngineScore, playBoardSound } from '../utils/chessHelpers';
import { ChessBoard, type BoardTheme } from './ChessBoard';

interface ExplorerStep {
  san: string;
  uci: string;
  from: string;
  to: string;
  fenAfter: string;
}

interface OpeningExplorerViewProps {
  boardTheme: BoardTheme;
  soundEnabled: boolean;
  engineReady: boolean;
  onPracticePosition: (fen: string, sanMoves: string[], orientation: PieceColor) => void;
}

const START_FEN = new Chess().fen();

const POPULAR_STARTERS: { label: string; moves: string[] }[] = [
  { label: 'Pembukaan Italia', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'] },
  { label: 'Ruy Lopez', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'] },
  { label: 'Sisilia Najdorf', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'] },
  { label: 'Prancis Advance', moves: ['e4', 'e6', 'd4', 'd5', 'e5'] },
  { label: 'Caro-Kann', moves: ['e4', 'c6', 'd4', 'd5'] },
  { label: 'Gambit Menteri', moves: ['d4', 'd5', 'c4'] },
  { label: 'Sistem London', moves: ['d4', 'd5', 'Bf4', 'Nf6', 'e3'] },
  { label: 'India Raja (KID)', moves: ['d4', 'Nf6', 'c4', 'g6', 'Nc3', 'Bg7', 'e4', 'd6'] },
];

export const OpeningExplorerView: React.FC<OpeningExplorerViewProps> = ({
  boardTheme,
  soundEnabled,
  engineReady,
  onPracticePosition,
}) => {
  const [steps, setSteps] = useState<ExplorerStep[]>([]);
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [database, setDatabase] = useState<ExplorerDatabase>('masters');
  const [loading, setLoading] = useState(false);
  const [explorerData, setExplorerData] = useState<ExplorerResponse | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [hoveredMove, setHoveredMove] = useState<ExplorerMoveStat | null>(null);

  // Optional Stockfish analysis for current explored line
  const [engineEval, setEngineEval] = useState<EngineAnalysis | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  const currentFen = steps.length > 0 ? steps[steps.length - 1].fenAfter : START_FEN;
  const sanHistory = useMemo(() => steps.map((s) => s.san), [steps]);
  const lastMove = steps.length > 0 ? { from: steps[steps.length - 1].from, to: steps[steps.length - 1].to } : null;
  const localOpening = useMemo(() => detectOpening(sanHistory), [sanHistory]);

  // Fetch Explorer moves whenever position or database changes
  useEffect(() => {
    let active = true;
    setLoading(true);
    setWarning(null);
    setHoveredMove(null);
    setEngineEval(null);

    fetchOpeningExplorer(currentFen, sanHistory, database).then(({ data, warning: warn }) => {
      if (!active) return;
      setExplorerData(data);
      setWarning(warn ?? null);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [currentFen, sanHistory, database]);

  const playMoveFromBoard = (from: string, to: string, promotion?: PieceType): boolean => {
    const chess = new Chess(currentFen);
    const res = chess.move({ from, to, promotion });
    if (!res) return false;
    if (soundEnabled) playBoardSound(res.captured ? 'capture' : 'move');
    setSteps((prev) => [
      ...prev,
      {
        san: res.san,
        uci: `${res.from}${res.to}${res.promotion ?? ''}`,
        from: res.from,
        to: res.to,
        fenAfter: chess.fen(),
      },
    ]);
    return true;
  };

  const playExplorerMove = (move: ExplorerMoveStat) => {
    const from = move.uci.slice(0, 2);
    const to = move.uci.slice(2, 4);
    const promo = move.uci.length >= 5 ? (move.uci[4] as PieceType) : undefined;
    playMoveFromBoard(from, to, promo);
  };

  const loadStarterLine = (sanList: string[]) => {
    const chess = new Chess();
    const next: ExplorerStep[] = [];
    for (const san of sanList) {
      const m = chess.move(san);
      if (!m) break;
      next.push({
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ''}`,
        from: m.from,
        to: m.to,
        fenAfter: chess.fen(),
      });
    }
    setSteps(next);
    if (soundEnabled) playBoardSound('move');
  };

  const runStockfishEval = async () => {
    if (!engineReady || evalLoading) return;
    setEvalLoading(true);
    try {
      const analysis = await stockfishService.analyzePosition(currentFen, {
        depth: 13,
        multiPv: 3,
        moveTimeMs: 750,
      });
      setEngineEval(analysis);
    } finally {
      setEvalLoading(false);
    }
  };

  const previewArrows: BoardArrow[] = useMemo(() => {
    const arrows: BoardArrow[] = [];
    if (hoveredMove) {
      arrows.push({
        from: hoveredMove.uci.slice(0, 2),
        to: hoveredMove.uci.slice(2, 4),
        color: 'blue',
        opacity: 0.88,
      });
    } else if (engineEval?.bestMoveUci) {
      arrows.push({
        from: engineEval.bestMoveUci.slice(0, 2),
        to: engineEval.bestMoveUci.slice(2, 4),
        color: 'green',
        opacity: 0.82,
      });
    }
    return arrows;
  }, [hoveredMove, engineEval]);

  const openingTitle =
    localOpening
      ? `${localOpening.entry.indonesianName} (${localOpening.entry.eco})`
      : explorerData?.opening
      ? `${explorerData.opening.name} (${explorerData.opening.eco})`
      : steps.length === 0
      ? 'Posisi Awal (Jelajahi Pembukaan Apa Saja)'
      : 'Variasi Pembukaan Bebas';

  const totalPosGames = (explorerData?.white ?? 0) + (explorerData?.draws ?? 0) + (explorerData?.black ?? 0);

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="ui-surface border rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
            <Compass className="w-4 h-4" />
            Opening Explorer Dinamis
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-white mt-1">
            Jelajahi Semua Pembukaan & Variasi Dunia
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
            Gerakkan bidak langsung di papan atau klik variasi dari database partai Master Lichess untuk melihat
            statistik menang/remis/kalah setiap jalur, bandingkan dengan Stockfish, lalu latih posisinya langsung.
          </p>
        </div>

        {/* Database Toggle */}
        <div className="inline-flex p-1 rounded-xl ui-surface-deep border border-slate-800 self-start lg:self-center">
          <button
            type="button"
            onClick={() => setDatabase('masters')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              database === 'masters' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Globe2 className="w-3.5 h-3.5" />
            Database Master
          </button>
          <button
            type="button"
            onClick={() => setDatabase('lichess')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all ${
              database === 'lichess' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Klub (1600–2500)
          </button>
        </div>
      </div>

      {/* Quick Starter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-400">Jalur Populer:</span>
        {POPULAR_STARTERS.map((starter) => (
          <button
            key={starter.label}
            type="button"
            onClick={() => loadStarterLine(starter.moves)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold ui-surface border border-slate-800 hover:border-accent text-slate-200 hover:text-white transition-colors"
          >
            {starter.label}
          </button>
        ))}
      </div>

      {/* Main 2-Column Explorer Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Board */}
        <div className="lg:col-span-6 xl:col-span-5 space-y-3">
          <ChessBoard
            fen={currentFen}
            orientation={orientation}
            interactive={true}
            allowedMoveColor="both"
            lastMove={lastMove}
            arrows={previewArrows}
            theme={boardTheme}
            onMove={playMoveFromBoard}
          />

          <div className="ui-surface border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSteps((prev) => prev.slice(0, -1))}
                disabled={steps.length === 0}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Mundur
              </button>
              <button
                type="button"
                onClick={() => setSteps([])}
                disabled={steps.length === 0}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
              >
                Balik Papan
              </button>
            </div>

            <button
              type="button"
              onClick={() => onPracticePosition(currentFen, sanHistory, orientation)}
              className="px-3.5 py-1.5 rounded-lg btn-accent text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Latih Posisi Ini vs Stockfish
            </button>
          </div>

          <p className="text-[11px] text-slate-500 px-1">
            Tip: Klik-kanan dan geser di papan untuk menggambar panah kalkulasi (Shift = hijau, Ctrl = merah, Alt = biru).
          </p>
        </div>

        {/* Right: Variations & Statistics */}
        <div className="lg:col-span-6 xl:col-span-7 space-y-4">
          {/* Current Opening Info + Breadcrumb Trail */}
          <div className="ui-surface border rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                  <BookMarked className="w-3.5 h-3.5" />
                  Pembukaan Aktif
                </span>
                <h3 className="text-base sm:text-lg font-bold text-white mt-0.5">{openingTitle}</h3>
                {localOpening && (
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{localOpening.entry.idea}</p>
                )}
              </div>

              <button
                type="button"
                onClick={runStockfishEval}
                disabled={!engineReady || evalLoading}
                className="px-3 py-1.5 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {evalLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
                Evaluasi Stockfish
              </button>
            </div>

            {/* Interactive Move Breadcrumbs */}
            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => setSteps([])}
                className={`px-2 py-0.5 rounded text-xs font-mono transition-colors ${
                  steps.length === 0 ? 'btn-accent font-bold' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Awal
              </button>
              {steps.map((st, idx) => (
                <button
                  key={`${st.uci}-${idx}`}
                  type="button"
                  onClick={() => setSteps((prev) => prev.slice(0, idx + 1))}
                  className={`px-2 py-0.5 rounded text-xs font-mono transition-colors ${
                    idx === steps.length - 1
                      ? 'btn-accent font-bold'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                  {st.san}
                </button>
              ))}
            </div>

            {/* Optional Live Stockfish Top Lines */}
            {engineEval && engineEval.lines.length > 0 && (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-semibold text-accent">Evaluasi Stockfish (Depth {engineEval.depth})</span>
                  <span className="font-mono font-bold text-white">{formatEngineScore(engineEval.score)}</span>
                </div>
                {engineEval.lines.slice(0, 3).map((line) => (
                  <div key={line.multipv} className="flex items-center gap-2 text-xs font-mono">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-accent min-w-[44px] text-center font-bold text-[11px]">
                      {formatEngineScore(line.score)}
                    </span>
                    <span className="text-slate-300 truncate">{line.pvSan.slice(0, 6).join(' ')}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Warning Banner (Offline / Rate Limit) */}
          {warning && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{warning}</span>
            </div>
          )}

          {/* Candidate Moves Table */}
          <div className="ui-surface border rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between ui-surface-deep">
              <span className="text-xs font-bold text-white">
                Variasi Langkah Populer ({explorerData?.source === 'offline-book' ? 'Buku Lokal' : database === 'masters' ? 'Lichess Masters' : 'Lichess 1600–2500'})
              </span>
              {loading ? (
                <span className="text-xs text-accent inline-flex items-center gap-1.5 font-mono">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Memuat variasi...
                </span>
              ) : totalPosGames > 0 ? (
                <span className="text-[11px] font-mono text-slate-400">
                  {totalPosGames.toLocaleString('id-ID')} partai
                </span>
              ) : null}
            </div>

            {!loading && (!explorerData || explorerData.moves.length === 0) ? (
              <div className="p-8 text-center text-xs text-slate-400">
                Belum ada partai master yang tercatat untuk posisi ini (kemungkinan sudah masuk jalur baru / novelty).
                Gunakan tombol <strong className="text-slate-200">Evaluasi Stockfish</strong> di atas untuk menilai posisi ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70">
                {explorerData?.moves.map((m) => {
                  const wPct = m.total > 0 ? Math.round((m.white / m.total) * 100) : 0;
                  const dPct = m.total > 0 ? Math.round((m.draws / m.total) * 100) : 0;
                  const bPct = Math.max(0, 100 - wPct - dPct);

                  return (
                    <button
                      key={m.uci}
                      type="button"
                      onClick={() => playExplorerMove(m)}
                      onMouseEnter={() => setHoveredMove(m)}
                      onMouseLeave={() => setHoveredMove(null)}
                      className="w-full px-4 py-2.5 hover:bg-slate-800/45 transition-colors grid grid-cols-12 items-center gap-2 text-left"
                    >
                      <span className="col-span-2 font-mono text-sm font-bold text-white">{m.san}</span>
                      <span className="col-span-3 text-[11px] font-mono text-slate-400">
                        {m.total.toLocaleString('id-ID')} game
                        {m.averageRating ? ` • ~${m.averageRating}` : ''}
                      </span>

                      {/* Win / Draw / Loss stacked bar */}
                      <div className="col-span-7 flex items-center gap-2">
                        <div className="flex-1 h-4 rounded-md overflow-hidden flex text-[10px] font-mono font-bold border border-slate-700/70">
                          {wPct > 0 && (
                            <div
                              style={{ width: `${wPct}%` }}
                              className="bg-slate-100 text-slate-900 flex items-center justify-center truncate"
                              title={`Putih Menang: ${wPct}%`}
                            >
                              {wPct >= 14 ? `${wPct}%` : ''}
                            </div>
                          )}
                          {dPct > 0 && (
                            <div
                              style={{ width: `${dPct}%` }}
                              className="bg-slate-500 text-white flex items-center justify-center truncate"
                              title={`Remis: ${dPct}%`}
                            >
                              {dPct >= 14 ? `${dPct}%` : ''}
                            </div>
                          )}
                          {bPct > 0 && (
                            <div
                              style={{ width: `${bPct}%` }}
                              className="bg-slate-900 text-slate-200 flex items-center justify-center truncate"
                              title={`Hitam Menang: ${bPct}%`}
                            >
                              {bPct >= 14 ? `${bPct}%` : ''}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
