import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  Cpu,
  Globe2,
  Loader2,
  Play,
  RotateCcw,
  Scale,
  Search,
  Undo2,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import {
  type EcoVolumeFilter,
  detectOpening,
  getOpeningBookStats,
  isMoveInOpeningBook,
  searchEcoOpenings,
} from '../data/openings';
import {
  type ExplorerDatabase,
  type ExplorerMoveStat,
  type ExplorerResponse,
  fetchOpeningExplorer,
} from '../services/lichessExplorer';
import { stockfishService } from '../services/stockfishEngine';
import {
  buildDeterministicCoachText,
  detectMoveSacrificeAndRecapture,
  extractTacticalFacts,
} from '../services/tacticalAnalyzer';
import type {
  BoardArrow,
  EngineAnalysis,
  EngineScore,
  MoveRecord,
  PieceColor,
  PieceType,
} from '../types/chess';
import {
  CLASSIFICATION_META,
  classifyMove,
  computeAverageAccuracy,
  effectiveMoveAccuracyLoss,
  emptyClassificationCounts,
  formatEngineScore,
  scoreToSideCp,
  scoreToSideWinPct,
} from '../utils/chessHelpers';
import { evaluateFideStatus } from '../utils/fideRules';
import { computeMaterialSummary } from '../utils/material';
import { AdvantageChart } from './AdvantageChart';
import { ChessBoard, type BoardTheme } from './ChessBoard';
import { ConfirmModal } from './ConfirmModal';
import { EvalBar } from './EvalBar';
import { MaterialStrip } from './MaterialStrip';

interface OpeningExplorerViewProps {
  boardTheme: BoardTheme;
  engineReady: boolean;
  onPracticePosition: (fen: string, sanMoves: string[], orientation: PieceColor) => void;
  onOpenCustomBoard?: () => void;
}

const DEFAULT_START_FEN = new Chess().fen();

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
  engineReady,
  onPracticePosition,
  onOpenCustomBoard,
}) => {
  const [rootFen, setRootFen] = useState<string>(DEFAULT_START_FEN);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [autoAnalyze, setAutoAnalyze] = useState<boolean>(true);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);

  // Custom FEN loader & Reset confirmation
  const [fenInputOpen, setFenInputOpen] = useState(false);
  const [fenDraft, setFenDraft] = useState('');
  const [fenError, setFenError] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Full 3,911-line ECO Catalog search (deferred & skipped while collapsed)
  const [catalogExpanded, setCatalogExpanded] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const deferredCatalogQuery = useDeferredValue(catalogQuery);
  const [catalogVolume, setCatalogVolume] = useState<EcoVolumeFilter>('all');
  const ecoStats = useMemo(() => getOpeningBookStats(), []);
  const catalogResults = useMemo(
    () => (catalogExpanded ? searchEcoOpenings(deferredCatalogQuery, catalogVolume, 36) : []),
    [catalogExpanded, deferredCatalogQuery, catalogVolume]
  );

  // Explorer API state
  const [database, setDatabase] = useState<ExplorerDatabase>('masters');
  const [explorerLoading, setExplorerLoading] = useState(false);
  const [explorerData, setExplorerData] = useState<ExplorerResponse | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [hoveredMove, setHoveredMove] = useState<ExplorerMoveStat | null>(null);

  // Live Stockfish MultiPV analysis for the viewed position
  const [engineEval, setEngineEval] = useState<EngineAnalysis | null>(null);
  const [evalLoading, setEvalLoading] = useState(false);

  const sessionNonceRef = useRef<number>(1);
  const evalNonceRef = useRef<number>(1);
  const inFlightMoveFenRef = useRef<string | null>(null);
  const evalCacheRef = useRef<Map<string, EngineAnalysis>>(new Map());
  const movesRef = useRef<MoveRecord[]>([]);

  useEffect(() => {
    movesRef.current = moves;
  }, [moves]);

  // Clear cached evaluations whenever Stockfish switches variants
  useEffect(() => {
    if (!engineReady) {
      evalCacheRef.current.clear();
    }
  }, [engineReady]);

  const currentFen = viewPly === 0 ? rootFen : moves[viewPly - 1]?.fenAfter ?? rootFen;
  const sanHistoryToView = useMemo(() => moves.slice(0, viewPly).map((m) => m.san), [moves, viewPly]);
  const viewedMove = viewPly > 0 ? moves[viewPly - 1] ?? null : null;
  const localOpening = useMemo(
    () => (rootFen === DEFAULT_START_FEN ? detectOpening(sanHistoryToView, currentFen) : null),
    [rootFen, sanHistoryToView, currentFen]
  );

  // Full FIDE status for self-play board
  const fideStatus = useMemo(() => {
    const fens = [rootFen, ...moves.slice(0, viewPly).map((m) => m.fenAfter)];
    return evaluateFideStatus(fens);
  }, [rootFen, moves, viewPly]);

  const materialSummary = useMemo(
    () =>
      computeMaterialSummary({
        currentFen,
        startFen: rootFen,
        uciMoves: moves.slice(0, viewPly).map((m) => m.uci),
      }),
    [currentFen, rootFen, moves, viewPly]
  );
  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;

  // Accuracy & counts for BOTH White and Black!
  const dualStats = useMemo(() => {
    const whiteCounts = emptyClassificationCounts();
    const blackCounts = emptyClassificationCounts();
    const whiteLosses: number[] = [];
    const blackLosses: number[] = [];

    for (const m of moves) {
      if (m.provisional) continue;
      const effLoss = effectiveMoveAccuracyLoss({
        winProbLoss: m.winProbLoss,
        allowedMate: m.facts.allowedMate,
        missedMate: m.facts.missedMate,
        isExactBest: m.bestMoveUci !== null && m.uci === m.bestMoveUci,
      });
      if (m.color === 'w') {
        whiteCounts[m.classification] = (whiteCounts[m.classification] ?? 0) + 1;
        whiteLosses.push(effLoss);
      } else {
        blackCounts[m.classification] = (blackCounts[m.classification] ?? 0) + 1;
        blackLosses.push(effLoss);
      }
    }

    return {
      whiteAccuracy: computeAverageAccuracy(whiteLosses),
      blackAccuracy: computeAverageAccuracy(blackLosses),
      whiteMoveCount: whiteLosses.length,
      blackMoveCount: blackLosses.length,
      whiteCounts,
      blackCounts,
    };
  }, [moves]);

  const analyzeFen = useCallback(
    async (fen: string) => {
      if (!engineReady) return null;
      const cached = evalCacheRef.current.get(fen);
      if (cached) {
        setEngineEval(cached);
        setEvalLoading(false);
        return cached;
      }
      const myEvalNonce = ++evalNonceRef.current;
      setEvalLoading(true);
      try {
        const res = await stockfishService.analyzePosition(fen, {
          depth: 12,
          multiPv: 3,
          moveTimeMs: 600,
        });
        if (evalNonceRef.current !== myEvalNonce) return null;
        evalCacheRef.current.set(fen, res);
        setEngineEval(res);
        return res;
      } catch {
        return null;
      } finally {
        if (evalNonceRef.current === myEvalNonce) {
          setEvalLoading(false);
        }
      }
    },
    [engineReady]
  );

  // Debounced auto-evaluate current position (skips duplicate work when move IIFE is already evaluating currentFen)
  useEffect(() => {
    if (!engineReady || !autoAnalyze) return;
    const cached = evalCacheRef.current.get(currentFen);
    if (cached) {
      setEngineEval(cached);
      return;
    }
    if (inFlightMoveFenRef.current === currentFen) return;

    const timer = window.setTimeout(() => {
      if (inFlightMoveFenRef.current === currentFen) return;
      void analyzeFen(currentFen);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [engineReady, autoAnalyze, currentFen, analyzeFen]);

  // Debounced & cancellable Lichess Opening Explorer fetch for viewed FEN
  useEffect(() => {
    const controller = new AbortController();
    setExplorerLoading(true);
    setWarning(null);
    setHoveredMove(null);

    const timer = window.setTimeout(() => {
      fetchOpeningExplorer(currentFen, sanHistoryToView, database, {
        signal: controller.signal,
      })
        .then(({ data, warning: warn }) => {
          if (controller.signal.aborted) return;
          setExplorerData(data);
          setWarning(warn ?? null);
          setExplorerLoading(false);
        })
        .catch(() => {
          // Aborted cleanly on rapid stepping/scrubbing
        });
    }, 140);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [currentFen, sanHistoryToView, database]);

  // Play a move for either White or Black (branches cleanly if user was inspecting an earlier ply)
  const playMoveFromBoard = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      const baseMoves = movesRef.current.slice(0, viewPly);
      const isBranching = viewPly < movesRef.current.length;
      const fenBefore = viewPly === 0 ? rootFen : baseMoves[baseMoves.length - 1]?.fenAfter ?? rootFen;

      let chess: Chess;
      try {
        chess = new Chess(fenBefore);
      } catch {
        return false;
      }
      const wasInCheckBefore = chess.isCheck();
      const legalMoveCount = chess.moves().length;
      const fenParts = fenBefore.trim().split(/\s+/);
      const parsedFullMove = fenParts.length >= 6 ? parseInt(fenParts[5], 10) : NaN;

      let res;
      try {
        res = chess.move({ from, to, promotion });
      } catch {
        res = null;
      }
      if (!res) return false;

      if (isBranching) {
        sessionNonceRef.current += 1;
      }
      const fenAfter = chess.fen();
      const movingColor = res.color as PieceColor;
      const ply = baseMoves.length + 1;
      const moveNumber =
        Number.isFinite(parsedFullMove) && parsedFullMove >= 1 ? parsedFullMove : Math.ceil(ply / 2);
      const uci = `${res.from}${res.to}${res.promotion ?? ''}`;
      const sanHistory = [...baseMoves.map((m) => m.san), res.san];
      const nonce = sessionNonceRef.current;

      const cachedBefore = evalCacheRef.current.get(fenBefore) ?? null;
      const provisionalEvalBefore: EngineScore =
        cachedBefore?.score ??
        (baseMoves.length > 0 ? baseMoves[baseMoves.length - 1].evalAfter : { cp: 20, mate: null });

      const isStandardStart = rootFen === DEFAULT_START_FEN;
      const inBook = isStandardStart && isMoveInOpeningBook(sanHistory, fenAfter);

      const provisionalFacts = extractTacticalFacts({
        fenBefore,
        fenAfter,
        moveSan: res.san,
        moveUci: uci,
        movingColor,
        ply,
        sanHistoryIncludingCurrent: sanHistory,
        previousPieceMovesInOpening: [],
        evalBefore: provisionalEvalBefore,
        evalAfter: provisionalEvalBefore,
        bestMoveSan: cachedBefore?.bestMoveSan ?? null,
        isStandardStart,
      });

      const provisionalRecord: MoveRecord = {
        ply,
        moveNumber,
        color: movingColor,
        san: res.san,
        uci,
        from: res.from,
        to: res.to,
        fenBefore,
        fenAfter,
        isPlayerMove: true,
        evalBefore: provisionalEvalBefore,
        evalAfter: provisionalEvalBefore,
        bestMoveUci: cachedBefore?.bestMoveUci ?? null,
        bestMoveSan: cachedBefore?.bestMoveSan ?? null,
        bestLineSan: cachedBefore?.lines[0]?.pvSan ?? [],
        continuationSan: [],
        winProbLoss: 0,
        cpLoss: 0,
        classification: inBook ? 'book' : 'good',
        facts: provisionalFacts,
        provisional: true,
        deterministicCoach: !autoAnalyze
          ? 'Auto-Eval dimatikan; aktifkan Auto-Eval untuk menilai akurasi langkah ini.'
          : engineReady
          ? 'Stockfish sedang menghitung akurasi langkah ini...'
          : 'Engine sedang dimuat...',
      };

      const nextList = [...baseMoves, provisionalRecord];
      setMoves(nextList);
      setViewPly(ply);

      // Evaluate move accurately with Stockfish for White OR Black
      if (engineReady && autoAnalyze) {
        inFlightMoveFenRef.current = fenAfter;
        const myEvalNonce = ++evalNonceRef.current;
        (async () => {
          setEvalLoading(true);
          try {
            let beforeAnalysis = cachedBefore;
            if (!beforeAnalysis) {
              beforeAnalysis = await stockfishService.analyzePosition(fenBefore, {
                depth: 12,
                multiPv: 3,
                moveTimeMs: 550,
              });
              if (sessionNonceRef.current !== nonce) return;
              evalCacheRef.current.set(fenBefore, beforeAnalysis);
            }

            let afterAnalysis: EngineAnalysis;
            if (chess.isCheckmate()) {
              afterAnalysis = {
                fen: fenAfter,
                depth: 0,
                bestMoveUci: null,
                bestMoveSan: null,
                score: { cp: null, mate: movingColor === 'w' ? 1 : -1 },
                lines: [],
              };
            } else if (chess.isGameOver()) {
              afterAnalysis = {
                fen: fenAfter,
                depth: 0,
                bestMoveUci: null,
                bestMoveSan: null,
                score: { cp: 0, mate: null },
                lines: [],
              };
            } else {
              afterAnalysis = await stockfishService.analyzePosition(fenAfter, {
                depth: 12,
                multiPv: 3,
                moveTimeMs: 600,
              });
            }
            if (sessionNonceRef.current !== nonce) return;
            evalCacheRef.current.set(fenAfter, afterAnalysis);
            setEngineEval(afterAnalysis);

            const evalBefore = beforeAnalysis.score;
            const evalAfter = afterAnalysis.score;

            const winBefore = scoreToSideWinPct(evalBefore, movingColor);
            const winAfter = chess.isCheckmate() ? 100 : scoreToSideWinPct(evalAfter, movingColor);
            const winProbLoss = Math.max(0, winBefore - winAfter);

            const cpBefore = scoreToSideCp(evalBefore, movingColor);
            const cpAfter = chess.isCheckmate() ? 10000 : scoreToSideCp(evalAfter, movingColor);
            const cpLoss = Math.max(0, cpBefore - cpAfter);

            const secondBestGapCp =
              beforeAnalysis.lines.length >= 2
                ? Math.max(
                    0,
                    scoreToSideCp(beforeAnalysis.lines[0].score, movingColor) -
                      scoreToSideCp(beforeAnalysis.lines[1].score, movingColor)
                  )
                : 0;

            const secondBestGapWinPct =
              beforeAnalysis.lines.length >= 2
                ? Math.max(
                    0,
                    scoreToSideWinPct(beforeAnalysis.lines[0].score, movingColor) -
                      scoreToSideWinPct(beforeAnalysis.lines[1].score, movingColor)
                  )
                : 0;

            const facts = extractTacticalFacts({
              fenBefore,
              fenAfter,
              moveSan: res.san,
              moveUci: uci,
              movingColor,
              ply,
              sanHistoryIncludingCurrent: sanHistory,
              previousPieceMovesInOpening: [],
              evalBefore,
              evalAfter,
              bestMoveSan: beforeAnalysis.bestMoveSan,
            });

            const { isSacrifice, isObviousRecapture } = detectMoveSacrificeAndRecapture({
              fenBefore,
              toSquare: res.to,
              capturedPiece: facts.capturedPiece,
              playerHangingPiecesAfter: facts.playerHangingPiecesAfter,
              bestMoveUci: beforeAnalysis.bestMoveUci,
              afterBestMoveUci: afterAnalysis.bestMoveUci,
              previousMoveToSquare:
                baseMoves.length > 0 ? baseMoves[baseMoves.length - 1].to : null,
            });

            const classification = chess.isCheckmate()
              ? 'best'
              : classifyMove({
                  playedUci: uci,
                  bestMoveUci: beforeAnalysis.bestMoveUci,
                  winProbLoss,
                  cpLoss,
                  inBook,
                  evalBeforeWinPct: winBefore,
                  evalAfterWinPct: winAfter,
                  isSacrifice,
                  isObviousRecapture,
                  wasInCheckBefore,
                  secondBestGapWinPct,
                  secondBestGapCp,
                  missedMate: facts.missedMate,
                  allowedMate: facts.allowedMate,
                  legalMoveCount,
                });

            const bestLineSan =
              beforeAnalysis.lines[0]?.pvSan ?? (beforeAnalysis.bestMoveSan ? [beforeAnalysis.bestMoveSan] : []);
            const continuationSan = afterAnalysis.lines[0]?.pvSan ?? [];

            const deterministicCoach = buildDeterministicCoachText({
              san: res.san,
              classification,
              evalBefore,
              evalAfter,
              bestMoveSan: beforeAnalysis.bestMoveSan,
              bestLineSan,
              continuationSan,
              facts,
              cpLoss,
            });

            const finalized: MoveRecord = {
              ...provisionalRecord,
              evalBefore,
              evalAfter,
              bestMoveUci: beforeAnalysis.bestMoveUci,
              bestMoveSan: beforeAnalysis.bestMoveSan,
              bestLineSan,
              continuationSan,
              winProbLoss,
              cpLoss,
              classification,
              facts,
              deterministicCoach,
              provisional: false,
            };

            setMoves((prev) =>
              prev.map((m) =>
                m.ply === ply && m.uci === uci && m.fenAfter === fenAfter ? finalized : m
              )
            );
          } finally {
            if (inFlightMoveFenRef.current === fenAfter) {
              inFlightMoveFenRef.current = null;
            }
            if (evalNonceRef.current === myEvalNonce) {
              setEvalLoading(false);
            }
          }
        })();
      }

      return true;
    },
    [viewPly, rootFen, engineReady, autoAnalyze]
  );

  const playExplorerMove = (move: ExplorerMoveStat) => {
    const from = move.uci.slice(0, 2);
    const to = move.uci.slice(2, 4);
    const promo = move.uci.length >= 5 ? (move.uci[4] as PieceType) : undefined;
    playMoveFromBoard(from, to, promo);
  };

  const loadStarterLine = (sanList: string[]) => {
    sessionNonceRef.current += 1;
    const chess = new Chess();
    const seeded: MoveRecord[] = [];
    const runningSan: string[] = [];

    for (let i = 0; i < sanList.length; i++) {
      const fenBefore = chess.fen();
      const m = chess.move(sanList[i]);
      if (!m) break;
      const fenAfter = chess.fen();
      runningSan.push(m.san);
      const ply = i + 1;
      const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
      const facts = extractTacticalFacts({
        fenBefore,
        fenAfter,
        moveSan: m.san,
        moveUci: uci,
        movingColor: m.color as PieceColor,
        ply,
        sanHistoryIncludingCurrent: [...runningSan],
        previousPieceMovesInOpening: [],
        evalBefore: { cp: 20, mate: null },
        evalAfter: { cp: 20, mate: null },
        bestMoveSan: m.san,
      });

      seeded.push({
        ply,
        moveNumber: Math.ceil(ply / 2),
        color: m.color as PieceColor,
        san: m.san,
        uci,
        from: m.from,
        to: m.to,
        fenBefore,
        fenAfter,
        isPlayerMove: true,
        evalBefore: { cp: 20, mate: null },
        evalAfter: { cp: 20, mate: null },
        bestMoveUci: uci,
        bestMoveSan: m.san,
        bestLineSan: [m.san],
        continuationSan: [],
        winProbLoss: 0,
        cpLoss: 0,
        classification: 'book',
        facts,
        deterministicCoach: `Langkah pembukaan teori (${m.san}).`,
      });
    }

    evalNonceRef.current += 1;
    inFlightMoveFenRef.current = null;
    setEngineEval(null);
    setEvalLoading(false);
    setRootFen(DEFAULT_START_FEN);
    setMoves(seeded);
    setViewPly(seeded.length);
  };

  const handleLoadCustomFen = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fenDraft.trim();
    try {
      const validated = new Chess(trimmed);
      sessionNonceRef.current += 1;
      evalNonceRef.current += 1;
      inFlightMoveFenRef.current = null;
      setEngineEval(null);
      setEvalLoading(false);
      setRootFen(validated.fen());
      setMoves([]);
      setViewPly(0);
      setFenError(null);
      setFenInputOpen(false);
    } catch {
      setFenError('Format FEN tidak valid. Periksa ulang string FEN yang ditempel.');
    }
  };

  const handleResetBoard = () => {
    sessionNonceRef.current += 1;
    evalNonceRef.current += 1;
    inFlightMoveFenRef.current = null;
    setEngineEval(null);
    setEvalLoading(false);
    setRootFen(DEFAULT_START_FEN);
    setMoves([]);
    setViewPly(0);
    setFenError(null);
  };

  const evalBarScore: EngineScore = useMemo(() => {
    if (engineEval && engineEval.fen === currentFen) return engineEval.score;
    if (viewedMove) return viewedMove.evalAfter;
    return { cp: 20, mate: null };
  }, [engineEval, currentFen, viewedMove]);

  const previewArrows: BoardArrow[] = useMemo(() => {
    const arrows: BoardArrow[] = [];
    if (hoveredMove) {
      arrows.push({
        from: hoveredMove.uci.slice(0, 2),
        to: hoveredMove.uci.slice(2, 4),
        color: 'blue',
        opacity: 0.88,
      });
      return arrows;
    }

    if (showBestArrow) {
      // Show best move recommendation on the board
      if (engineEval && engineEval.fen === currentFen && engineEval.bestMoveUci) {
        arrows.push({
          from: engineEval.bestMoveUci.slice(0, 2),
          to: engineEval.bestMoveUci.slice(2, 4),
          color: 'green',
          opacity: 0.78,
        });
      }
    }
    return arrows;
  }, [hoveredMove, showBestArrow, engineEval, currentFen]);

  const boardMoveBadge = useMemo(() => {
    if (!viewedMove) return null;
    return {
      square: viewedMove.to,
      classification: viewedMove.classification,
    };
  }, [viewedMove]);

  const moveRows = useMemo(() => {
    const rows: { moveNumber: number; white?: MoveRecord; black?: MoveRecord }[] = [];
    for (const m of moves) {
      if (m.color === 'w') {
        rows.push({ moveNumber: m.moveNumber, white: m });
      } else {
        const last = rows[rows.length - 1];
        if (last && !last.black && last.moveNumber === m.moveNumber) {
          last.black = m;
        } else {
          rows.push({ moveNumber: m.moveNumber, black: m });
        }
      }
    }
    return rows;
  }, [moves]);

  const openingTitle = localOpening
    ? `${localOpening.entry.indonesianName} (${localOpening.entry.eco})`
    : explorerData?.opening
    ? `${explorerData.opening.name} (${explorerData.opening.eco})`
    : rootFen !== DEFAULT_START_FEN
    ? 'Posisi Kustom (FEN)'
    : moves.length === 0
    ? 'Posisi Awal (Main Sendiri atau Jelajahi Pembukaan)'
    : 'Variasi Analisis Bebas';

  const totalPosGames = (explorerData?.white ?? 0) + (explorerData?.draws ?? 0) + (explorerData?.black ?? 0);

  return (
    <div className="space-y-3">
      {/* Compact Header + Starter Strip so Board & Move List fit above the fold on 1280x800 */}
      <div className="ui-surface border rounded-2xl p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                <Compass className="w-3.5 h-3.5" />
                Opening Explorer &amp; Analisis Mandiri
              </span>
              <span className="hidden sm:inline text-slate-600">·</span>
              <span className="text-xs text-slate-400 truncate">
                Mainkan kedua pihak, cek database Master Lichess &amp; {ecoStats.totalLines.toLocaleString('id-ID')} jalur ECO.
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setAutoAnalyze((v) => !v)}
              className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                autoAnalyze ? 'btn-accent border-transparent' : 'ui-surface-deep border-slate-700 text-slate-300'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              Auto-Eval: {autoAnalyze ? 'Aktif' : 'Mati'}
            </button>

            <button
              type="button"
              onClick={() => setFenInputOpen((o) => !o)}
              className="px-2.5 py-1.5 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5" />
              Muat FEN
            </button>

            {onOpenCustomBoard && (
              <button
                type="button"
                onClick={onOpenCustomBoard}
                className="px-2.5 py-1.5 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-accent-light inline-flex items-center gap-1.5"
              >
                <Wrench className="w-3.5 h-3.5" />
                Susun Papan
              </button>
            )}
          </div>
        </div>

        {/* Inline ECO Search + Popular Starters Row */}
        <div className="flex flex-col md:flex-row gap-2 items-stretch md:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => {
                setCatalogQuery(e.target.value);
                if (e.target.value.trim()) setCatalogExpanded(true);
              }}
              placeholder={`Cari ${ecoStats.totalLines.toLocaleString('id-ID')} jalur ECO (mis. Najdorf, Budapest, C62, e4 c5)...`}
              className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none pl-8 pr-8 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
            {catalogQuery && (
              <button
                type="button"
                onClick={() => setCatalogQuery('')}
                aria-label="Hapus pencarian ECO"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setCatalogExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-1 shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-accent" />
            {catalogExpanded ? (
              <>
                Tutup Katalog
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                Katalog ECO
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {/* Compact Quick Starter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[11px] font-semibold text-slate-400 shrink-0">Cepat:</span>
          {POPULAR_STARTERS.map((starter) => (
            <button
              key={starter.label}
              type="button"
              onClick={() => loadStarterLine(starter.moves)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold ui-surface-deep border border-slate-800 hover:border-accent text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>

      {/* Optional FEN Import Form */}
      {fenInputOpen && (
        <form onSubmit={handleLoadCustomFen} className="ui-surface border rounded-2xl p-3.5 space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            Tempel FEN posisi yang ingin dianalisis:
          </label>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={fenDraft}
              onChange={(e) => {
                setFenDraft(e.target.value);
                setFenError(null);
              }}
              placeholder="Contoh: r1bqkb1r/ppp2ppp/2n5/3np1N1/2B5/8/PPPP1PPP/RNBQK2R w KQkq - 0 6"
              className="flex-1 min-w-[240px] rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-xs font-mono text-slate-100"
            />
            <button type="submit" className="px-4 py-2 rounded-xl btn-accent text-xs font-semibold">
              Terapkan FEN
            </button>
          </div>
          {fenError && <p className="text-xs text-rose-400">{fenError}</p>}
        </form>
      )}

      {/* Expandable 3,911-Line ECO Opening Catalog Panel */}
      {catalogExpanded && (
        <div className="ui-surface border rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-200">
              Katalog Buku Teori ECO ({ecoStats.totalLines.toLocaleString('id-ID')} Jalur •{' '}
              {ecoStats.uniquePositions.toLocaleString('id-ID')} Posisi)
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua (A-E)' },
                { id: 'A', label: 'A · Sayap & Inggris' },
                { id: 'B', label: 'B · Semi-Terbuka' },
                { id: 'C', label: 'C · 1.e4 e5 & Prancis' },
                { id: 'D', label: 'D · 1.d4 d5 & Slavia' },
                { id: 'E', label: 'E · India & Catalan' },
              ] as { id: EcoVolumeFilter; label: string }[]
            ).map((vol) => (
              <button
                key={vol.id}
                type="button"
                onClick={() => setCatalogVolume(vol.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  catalogVolume === vol.id
                    ? 'btn-accent border-transparent'
                    : 'ui-surface-deep border-slate-800 text-slate-300 hover:border-accent'
                }`}
              >
                {vol.label}
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Menampilkan <strong className="text-slate-200">{catalogResults.length}</strong> jalur
                {catalogQuery.trim() ? ` untuk "${catalogQuery.trim()}"` : ' teratas'} (klik kartu untuk memuat langsung ke papan)
              </span>
              {(catalogQuery || catalogVolume !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setCatalogQuery('');
                    setCatalogVolume('all');
                  }}
                  className="text-accent hover:underline font-semibold"
                >
                  Reset Filter
                </button>
              )}
            </div>

            {catalogResults.length === 0 ? (
              <div className="rounded-xl ui-surface-deep border border-slate-800 px-4 py-6 text-center text-xs text-slate-400">
                Tidak ada pembukaan ECO yang cocok dengan kata kunci tersebut. Coba nama Inggris/Indonesia, kode ECO (A00-E99), atau notasi SAN.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 max-h-[300px] overflow-y-auto pr-1">
                {catalogResults.map((entry) => (
                  <button
                    key={`${entry.eco}-${entry.moves}`}
                    type="button"
                    onClick={() => loadStarterLine(entry.moves.split(' '))}
                    className="text-left rounded-xl ui-surface-deep border border-slate-800 hover:border-accent px-3 py-2.5 transition-colors space-y-1 group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-accent-soft border border-accent text-accent-light">
                        {entry.eco}
                      </span>
                      <span className="text-[10px] font-semibold text-accent opacity-80 group-hover:opacity-100">
                        Muat ke Papan →
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white leading-snug line-clamp-1">
                      {entry.indonesianName}
                    </div>
                    {entry.indonesianName !== entry.name && (
                      <div className="text-[10px] text-slate-400 line-clamp-1">{entry.name}</div>
                    )}
                    <div className="font-mono text-[10px] text-slate-300 bg-slate-950/60 rounded px-2 py-1 truncate">
                      {entry.moves}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dual-Side Accuracy Summary Strip (compact inline only once moves exist) */}
      {moves.length > 0 && (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="ui-surface border rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Akurasi Putih ({dualStats.whiteMoveCount} langkah)
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400 mt-1">
              <span className="text-cyan-300" title="Brilian">!! {dualStats.whiteCounts.brilliant}</span>
              <span className="text-sky-300" title="Hebat">! {dualStats.whiteCounts.great}</span>
              <span className="text-emerald-300" title="Terbaik">★ {dualStats.whiteCounts.best}</span>
              <span className="text-yellow-300" title="Kurang Akurat">?! {dualStats.whiteCounts.inaccuracy}</span>
              <span className="text-orange-300" title="Kesalahan">? {dualStats.whiteCounts.mistake}</span>
              <span className="text-rose-300" title="Peluang Terlewat">✕ {dualStats.whiteCounts.miss}</span>
              <span className="text-rose-400" title="Blunder">?? {dualStats.whiteCounts.blunder}</span>
            </div>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-950 font-mono text-lg font-extrabold">
            {dualStats.whiteMoveCount > 0 ? `${dualStats.whiteAccuracy}%` : '-'}
          </div>
        </div>

        <div className="ui-surface border rounded-2xl p-3.5 flex items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Akurasi Hitam ({dualStats.blackMoveCount} langkah)
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400 mt-1">
              <span className="text-cyan-300" title="Brilian">!! {dualStats.blackCounts.brilliant}</span>
              <span className="text-sky-300" title="Hebat">! {dualStats.blackCounts.great}</span>
              <span className="text-emerald-300" title="Terbaik">★ {dualStats.blackCounts.best}</span>
              <span className="text-yellow-300" title="Kurang Akurat">?! {dualStats.blackCounts.inaccuracy}</span>
              <span className="text-orange-300" title="Kesalahan">? {dualStats.blackCounts.mistake}</span>
              <span className="text-rose-300" title="Peluang Terlewat">✕ {dualStats.blackCounts.miss}</span>
              <span className="text-rose-400" title="Blunder">?? {dualStats.blackCounts.blunder}</span>
            </div>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-100 border border-slate-700 font-mono text-lg font-extrabold">
            {dualStats.blackMoveCount > 0 ? `${dualStats.blackAccuracy}%` : '-'}
          </div>
        </div>
      </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: EvalBar + Board + Controls + Scrubbable Chart */}
        <div className="lg:col-span-6 xl:col-span-6 space-y-3">
          {/* FIDE Status Banner if automatic end or draw claimable */}
          {(fideStatus.isAutomaticOver ||
            fideStatus.claim.canClaimThreefold ||
            fideStatus.claim.canClaimFiftyMove) && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <Scale className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                {fideStatus.isAutomaticOver
                  ? `${fideStatus.reason} (${fideStatus.articleRef})`
                  : fideStatus.claim.canClaimThreefold
                  ? `Pengulangan posisi 3x terdeteksi (${fideStatus.claim.repetitionCount}x), berhak klaim remis (FIDE Pasal 9.2).`
                  : `Aturan 50 langkah tercapai (${fideStatus.claim.fullMovesWithoutProgress} langkah tanpa gerak pion/tangkapan), berhak klaim remis (FIDE Pasal 9.3).`}
              </span>
            </div>
          )}

          {/* Top Material Strip */}
          <MaterialStrip
            side={materialSummary[topColor]}
            opponentBoardPoints={materialSummary[bottomColor].boardPoints}
            showBoardPointsFallback={rootFen !== DEFAULT_START_FEN}
          />

          {/* EvalBar + Board */}
          <div className="flex items-stretch gap-2.5">
            <div className="shrink-0">
              <EvalBar
                score={evalBarScore}
                orientation={orientation}
                isAnalyzing={evalLoading}
              />
            </div>
            <div className="flex-1 min-w-0">
              <ChessBoard
                fen={currentFen}
                orientation={orientation}
                interactive={!fideStatus.isAutomaticOver}
                allowedMoveColor="both"
                lastMove={viewedMove ? { from: viewedMove.from, to: viewedMove.to } : null}
                moveBadge={boardMoveBadge}
                arrows={previewArrows}
                theme={boardTheme}
                onMove={playMoveFromBoard}
              />
            </div>
          </div>

          {/* Bottom Material Strip */}
          <MaterialStrip
            side={materialSummary[bottomColor]}
            opponentBoardPoints={materialSummary[topColor].boardPoints}
            showBoardPointsFallback={rootFen !== DEFAULT_START_FEN}
          />

          {/* Board Controls */}
          <div className="ui-surface border rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  sessionNonceRef.current += 1;
                  evalNonceRef.current += 1;
                  inFlightMoveFenRef.current = null;
                  setEvalLoading(false);
                  const next = moves.slice(0, -1);
                  setMoves(next);
                  setViewPly(next.length);
                }}
                disabled={moves.length === 0}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Undo2 className="w-3.5 h-3.5" />
                Hapus Langkah
              </button>
              <button
                type="button"
                onClick={() => {
                  if (moves.length >= 2) {
                    setConfirmResetOpen(true);
                  } else {
                    handleResetBoard();
                  }
                }}
                disabled={moves.length === 0 && rootFen === DEFAULT_START_FEN}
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
              <button
                type="button"
                onClick={() => setShowBestArrow((s) => !s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                  showBestArrow
                    ? 'btn-accent-soft border-accent'
                    : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                Panah Terbaik: {showBestArrow ? 'On' : 'Off'}
              </button>
            </div>

            {rootFen === DEFAULT_START_FEN && (
              <button
                type="button"
                disabled={fideStatus.isAutomaticOver}
                onClick={() => onPracticePosition(currentFen, sanHistoryToView, orientation)}
                className="px-3.5 py-1.5 rounded-lg btn-accent disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                Latih vs Stockfish
              </button>
            )}
          </div>

          {/* Scrubbable Advantage Chart for Self-Play */}
          <AdvantageChart
            moves={moves}
            selectedPly={viewPly}
            onSelectPly={(ply) => setViewPly(ply)}
          />
        </div>

        {/* Right: Engine Eval + Move Critique + Notation + Lichess Explorer */}
        <div className="lg:col-span-6 xl:col-span-6 space-y-4">
          {/* Opening & Live Stockfish Engine Card */}
          <div className="ui-surface border rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
                  <BookMarked className="w-3.5 h-3.5" />
                  Analisis Engine & Pembukaan
                </span>
                <h3 className="text-base font-bold text-white mt-0.5">{openingTitle}</h3>
                {localOpening && (
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">{localOpening.entry.idea}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => void analyzeFen(currentFen)}
                disabled={!engineReady || evalLoading}
                className="px-3 py-1.5 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                {evalLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
                Evaluasi Ulang
              </button>
            </div>

            {/* Active Move Classification & Critique */}
            {viewedMove && (
              <div
                className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                  CLASSIFICATION_META[viewedMove.classification].borderClass
                } ${CLASSIFICATION_META[viewedMove.classification].surfaceClass}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-1.5 py-0.5 rounded font-extrabold text-[11px] ${
                        CLASSIFICATION_META[viewedMove.classification].badgeBg
                      } ${CLASSIFICATION_META[viewedMove.classification].badgeText}`}
                    >
                      {CLASSIFICATION_META[viewedMove.classification].symbol}
                    </span>
                    <span className="font-mono font-bold text-white">
                      {viewedMove.moveNumber}
                      {viewedMove.color === 'w' ? '.' : '...'} {viewedMove.san}
                    </span>
                    <span className={`font-bold ${CLASSIFICATION_META[viewedMove.classification].textClass}`}>
                      {CLASSIFICATION_META[viewedMove.classification].label}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-300">
                    {formatEngineScore(viewedMove.evalBefore)} → {formatEngineScore(viewedMove.evalAfter)}
                  </span>
                </div>
                <p className="text-slate-200 leading-relaxed">{viewedMove.deterministicCoach}</p>
              </div>
            )}

            {/* Top 3 Stockfish MultiPV Lines */}
            <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-semibold text-accent">
                  Garis Teratas Stockfish{' '}
                  {engineEval && engineEval.fen === currentFen ? `(Depth ${engineEval.depth})` : ''}
                </span>
                {evalLoading ? (
                  <span className="font-mono text-accent inline-flex items-center gap-1">
                    <Loader2 className="w-3 h-3 animate-spin" /> Menghitung...
                  </span>
                ) : (
                  <span className="font-mono font-bold text-white">{formatEngineScore(evalBarScore)}</span>
                )}
              </div>
              {engineEval && engineEval.fen === currentFen && engineEval.lines.length > 0 ? (
                engineEval.lines.slice(0, 3).map((line) => (
                  <div key={line.multipv} className="flex items-center gap-2 text-xs font-mono">
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-accent-light min-w-[44px] text-center font-bold text-[11px]">
                      {formatEngineScore(line.score)}
                    </span>
                    <span className="text-slate-300 truncate">{line.pvSan.slice(0, 6).join(' ')}</span>
                  </div>
                ))
              ) : (
                <p className="text-[11px] text-slate-500">
                  {autoAnalyze ? 'Menunggu hasil evaluasi engine...' : 'Auto-Eval dimatikan. Klik "Evaluasi Ulang" untuk menghitung.'}
                </p>
              )}
            </div>
          </div>

          {/* 2-Column Notation Sheet (Both Sides with Classification Badges) */}
          <div className="ui-surface border rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between ui-surface-deep">
              <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-accent" />
                Notasi Analisis ({moves.length} ply)
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setViewPly(0)}
                  disabled={viewPly === 0}
                  aria-label="Ke posisi awal"
                  title="Ke posisi awal"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                >
                  <ChevronFirst className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                  disabled={viewPly === 0}
                  aria-label="Langkah sebelumnya"
                  title="Langkah sebelumnya"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewPly((p) => Math.min(moves.length, p + 1))}
                  disabled={viewPly >= moves.length}
                  aria-label="Langkah berikutnya"
                  title="Langkah berikutnya"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewPly(moves.length)}
                  disabled={viewPly >= moves.length}
                  aria-label="Ke langkah terakhir"
                  title="Ke langkah terakhir"
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                >
                  <ChevronLast className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="max-h-40 overflow-y-auto p-2">
              {moveRows.length === 0 ? (
                <div className="py-4 text-center text-xs text-slate-500">
                  Gerakkan bidak Putih atau Hitam di papan untuk mulai bermain sendiri.
                </div>
              ) : (
                <div className="space-y-0.5 font-mono text-xs">
                  {moveRows.map((row) => (
                    <div key={row.moveNumber} className="grid grid-cols-12 items-center px-2 py-0.5">
                      <span className="col-span-2 text-slate-500">{row.moveNumber}.</span>
                      {row.white ? (
                        <button
                          type="button"
                          onClick={() => setViewPly(row.white!.ply)}
                          className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between ${
                            viewPly === row.white.ply
                              ? 'bg-accent-soft text-white font-bold'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>{row.white.san}</span>
                          <span className={`text-[10px] font-extrabold ${CLASSIFICATION_META[row.white.classification].textClass}`}>
                            {CLASSIFICATION_META[row.white.classification].symbol}
                          </span>
                        </button>
                      ) : (
                        <span className="col-span-5" />
                      )}

                      {row.black ? (
                        <button
                          type="button"
                          onClick={() => setViewPly(row.black!.ply)}
                          className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between ${
                            viewPly === row.black.ply
                              ? 'bg-accent-soft text-white font-bold'
                              : 'text-slate-200 hover:bg-slate-800'
                          }`}
                        >
                          <span>{row.black.san}</span>
                          <span className={`text-[10px] font-extrabold ${CLASSIFICATION_META[row.black.classification].textClass}`}>
                            {CLASSIFICATION_META[row.black.classification].symbol}
                          </span>
                        </button>
                      ) : (
                        <span className="col-span-5" />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Lichess Opening Explorer Database Table */}
          {warning && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>{warning}</span>
            </div>
          )}

          <div className="ui-surface border rounded-2xl overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 ui-surface-deep">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white">Opening Explorer</span>
                <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDatabase('masters')}
                    className={`px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 ${
                      database === 'masters' ? 'btn-accent' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Globe2 className="w-3 h-3" />
                    Master
                  </button>
                  <button
                    type="button"
                    onClick={() => setDatabase('lichess')}
                    className={`px-2 py-0.5 rounded font-semibold inline-flex items-center gap-1 ${
                      database === 'lichess' ? 'btn-accent' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <Users className="w-3 h-3" />
                    Klub
                  </button>
                </div>
              </div>

              {explorerLoading ? (
                <span className="text-xs text-accent inline-flex items-center gap-1 font-mono">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Memuat...
                </span>
              ) : totalPosGames > 0 ? (
                <span className="text-[11px] font-mono text-slate-400">
                  {totalPosGames.toLocaleString('id-ID')} partai
                </span>
              ) : null}
            </div>

            {!explorerLoading && (!explorerData || explorerData.moves.length === 0) ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada catatan partai master pada posisi ini (jalur baru / middlegame). Lanjutkan bermain sendiri di
                papan dengan panduan Stockfish di atas.
              </div>
            ) : (
              <div className="divide-y divide-slate-800/70 max-h-64 overflow-y-auto">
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
                      className="w-full px-4 py-2 hover:bg-slate-800/45 transition-colors grid grid-cols-12 items-center gap-2 text-left"
                    >
                      <span className="col-span-2 font-mono text-sm font-bold text-white">{m.san}</span>
                      <span className="col-span-3 text-[11px] font-mono text-slate-400 truncate">
                        {m.total.toLocaleString('id-ID')}
                      </span>
                      <div className="col-span-7">
                        <div className="h-4 rounded-md overflow-hidden flex text-[10px] font-mono font-bold border border-slate-700/70">
                          {wPct > 0 && (
                            <div
                              style={{ width: `${wPct}%` }}
                              className="bg-slate-100 text-slate-900 flex items-center justify-center"
                              title={`Putih Menang: ${wPct}%`}
                            >
                              {wPct >= 14 ? `${wPct}%` : ''}
                            </div>
                          )}
                          {dPct > 0 && (
                            <div
                              style={{ width: `${dPct}%` }}
                              className="bg-slate-500 text-white flex items-center justify-center"
                              title={`Remis: ${dPct}%`}
                            >
                              {dPct >= 14 ? `${dPct}%` : ''}
                            </div>
                          )}
                          {bPct > 0 && (
                            <div
                              style={{ width: `${bPct}%` }}
                              className="bg-slate-900 text-slate-200 flex items-center justify-center"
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
      <ConfirmModal
        open={confirmResetOpen}
        tone="warning"
        title="Reset Papan Analisis?"
        message="Seluruh langkah dan hasil evaluasi pada papan analisis mandiri saat ini akan dihapus dan dikembalikan ke posisi awal."
        confirmLabel="Ya, Reset Papan"
        cancelLabel="Batal"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          handleResetBoard();
          setConfirmResetOpen(false);
        }}
      />
    </div>
  );
};
