import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
  GitBranch,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { ensureScoutedGamePgn, TIME_CLASS_LABELS } from '../services/chessComScouting';
import {
  REVIEW_PRESETS,
  analyzeFullGameWithStockfish,
  computeDualPlayerReviewStats,
  parsePgnForReview,
} from '../services/gameReviewAnalyzer';
import {
  askPositionQuestionWithGemini,
  explainMoveWithGemini,
} from '../services/geminiCoach';
import { stockfishService } from '../services/stockfishEngine';
import { findHangingPieces } from '../services/tacticalAnalyzer';
import type {
  BoardArrow,
  CoachChatMessage,
  EngineAnalysis,
  EngineScore,
  GeminiModelId,
  MoveClassification,
  MoveRecord,
  PieceColor,
  PieceType,
} from '../types/chess';
import type { LocalGameReviewAccuracy, ScoutedGame } from '../types/scouting';
import type { MotionEditSource } from '../types/motionEdit';
import {
  CLASSIFICATION_META,
  PIECE_NAMES_ID,
  formatEngineScore,
} from '../utils/chessHelpers';
import { evaluateFideStatus } from '../utils/fideRules';
import { computeMaterialSummary } from '../utils/material';
import { moveRecordsToMotionSource } from '../utils/motionTimeline';
import {
  type ActiveVariationPointer,
  type VariationBranchMap,
  type VariationStep,
  applyVariationMove,
  finalizeVariationStepAnalysis,
  formatVariationMoveLabel,
  stepVariationBack,
  stepVariationForward,
} from '../utils/reviewVariation';
import { AdvantageChart } from './AdvantageChart';
import { ChessBoard, type BoardTheme } from './ChessBoard';
import { EvalBar } from './EvalBar';
import { CapturedPiecesInline } from './MaterialStrip';

interface GameReviewViewProps {
  game: ScoutedGame;
  scoutedDisplayUsername: string;
  boardTheme: BoardTheme;
  engineReady: boolean;
  activeEngineLabel: string;
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  onBack: () => void;
  backLabel?: string;
  onOpenSettings: () => void;
  onReviewCompleted?: (
    game: ScoutedGame,
    entry: Omit<LocalGameReviewAccuracy, 'gameKey'>
  ) => { updated: boolean; keptChessCom: boolean };
  onChessComAccuracyFound?: (
    game: ScoutedGame,
    whiteAccuracy: number,
    blackAccuracy: number
  ) => void;
  onCreateMotionEdit?: (source: MotionEditSource) => void;
}

const SUMMARY_TIERS: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
];

function formatDateTime(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const GameReviewView: React.FC<GameReviewViewProps> = ({
  game,
  scoutedDisplayUsername,
  boardTheme,
  engineReady,
  activeEngineLabel,
  geminiApiKey,
  geminiModel,
  onBack,
  backLabel = 'Kembali ke Scouting',
  onOpenSettings,
  onReviewCompleted,
  onChessComAccuracyFound,
  onCreateMotionEdit,
}) => {
  const [startFen, setStartFen] = useState<string>(() => new Chess().fen());
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [analyzedCount, setAnalyzedCount] = useState<number>(0);
  const [viewPly, setViewPly] = useState<number>(0);
  const [orientation, setOrientation] = useState<PieceColor>(game.playerColor);
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);

  // Lifecycle state
  const [loadingPgn, setLoadingPgn] = useState<boolean>(true);
  const [pgnError, setPgnError] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisAborted, setAnalysisAborted] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [autoPlaying, setAutoPlaying] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<
    | { kind: 'updated_engine'; accuracy: number; engineLabel: string }
    | { kind: 'kept_chesscom'; officialAccuracy: number }
    | { kind: 'upgraded_chesscom'; officialAccuracy: number }
    | null
  >(null);

  // Persistent "Best Move from Computer" toggle (MultiPV 3 auto-updates on every viewed ply while ON)
  const [bestHintVisible, setBestHintVisible] = useState<boolean>(false);
  const [bestHintLoading, setBestHintLoading] = useState<boolean>(false);
  const [bestHintAnalysis, setBestHintAnalysis] = useState<EngineAnalysis | null>(null);
  const [bestHintError, setBestHintError] = useState<string | null>(null);
  const bestHintCacheRef = useRef<Map<string, EngineAnalysis>>(new Map());
  const bestHintNonceRef = useRef<number>(0);
  const displayedFenRef = useRef<string>(startFen);

  // Interactive "What-If" variation branches (Chess.com style — never mutates original mainline moves)
  const [branchesByAnchor, setBranchesByAnchor] = useState<VariationBranchMap>({});
  const [activeBranch, setActiveBranch] = useState<ActiveVariationPointer | null>(null);
  const [branchAnalyzing, setBranchAnalyzing] = useState<boolean>(false);
  const branchesRef = useRef<VariationBranchMap>({});
  const activeBranchRef = useRef<ActiveVariationPointer | null>(null);
  const viewPlyRef = useRef<number>(0);
  const startFenRef = useRef<string>(startFen);
  const branchEvalNonceRef = useRef<number>(0);

  // Per-move Gemini Q&A
  const [qaMessages, setQaMessages] = useState<CoachChatMessage[]>([]);
  const [qaInput, setQaInput] = useState<string>('');
  const [qaLoading, setQaLoading] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);
  const parsedRef = useRef<ReturnType<typeof parsePgnForReview> | null>(null);
  const movesRef = useRef<MoveRecord[]>([]);
  const runNonceRef = useRef<number>(0);
  const gameRef = useRef<ScoutedGame>(game);
  const activeEngineLabelRef = useRef<string>(activeEngineLabel);
  const onReviewCompletedRef = useRef(onReviewCompleted);
  const onChessComAccuracyFoundRef = useRef(onChessComAccuracyFound);

  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  useEffect(() => {
    activeEngineLabelRef.current = activeEngineLabel;
  }, [activeEngineLabel]);

  useEffect(() => {
    onReviewCompletedRef.current = onReviewCompleted;
  }, [onReviewCompleted]);

  useEffect(() => {
    onChessComAccuracyFoundRef.current = onChessComAccuracyFound;
  }, [onChessComAccuracyFound]);

  useEffect(() => {
    movesRef.current = moves;
  }, [moves]);

  useEffect(() => {
    branchesRef.current = branchesByAnchor;
  }, [branchesByAnchor]);

  useEffect(() => {
    activeBranchRef.current = activeBranch;
  }, [activeBranch]);

  useEffect(() => {
    viewPlyRef.current = viewPly;
  }, [viewPly]);

  useEffect(() => {
    startFenRef.current = startFen;
  }, [startFen]);

  // White & Black display info
  const whitePlayer = useMemo(
    () =>
      game.playerColor === 'w'
        ? {
            name: scoutedDisplayUsername,
            rating: game.playerRating,
            isScouted: true,
          }
        : {
            name: game.opponentUsername,
            rating: game.opponentRating,
            isScouted: false,
          },
    [game, scoutedDisplayUsername]
  );

  const blackPlayer = useMemo(
    () =>
      game.playerColor === 'b'
        ? {
            name: scoutedDisplayUsername,
            rating: game.playerRating,
            isScouted: true,
          }
        : {
            name: game.opponentUsername,
            rating: game.opponentRating,
            isScouted: false,
          },
    [game, scoutedDisplayUsername]
  );

  const startEngineAnalysis = useCallback(async () => {
    const parsed = parsedRef.current;
    if (!parsed || parsed.steps.length === 0 || !engineReady) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    runNonceRef.current += 1;
    const myNonce = runNonceRef.current;

    setIsAnalyzing(true);
    setAnalysisAborted(false);
    setAnalysisError(null);
    setAnalyzedCount(0);
    setSyncNotice(null);
    const localMoves: MoveRecord[] = parsed.provisionalMoves.map((m, idx) => ({
      ...m,
      aiCoach: movesRef.current[idx]?.aiCoach,
    }));
    setMoves(localMoves);

    try {
      await analyzeFullGameWithStockfish({
        parsed,
        preset: 'deep',
        signal: controller.signal,
        onMoveAnalyzed: (idx, record) => {
          if (runNonceRef.current !== myNonce) return;
          localMoves[idx] = record;
          setMoves((prev) => {
            const next = [...prev];
            next[idx] = {
              ...record,
              aiCoach: prev[idx]?.aiCoach,
            };
            return next;
          });
          setAnalyzedCount(idx + 1);
        },
      });

      // Sync completed engine accuracy back into the Scouting report (never overwriting official Chess.com accuracy)
      if (runNonceRef.current === myNonce && localMoves.length > 0) {
        const finalStats = computeDualPlayerReviewStats(localMoves, localMoves.length);
        const curGame = gameRef.current;
        const engineLabel = activeEngineLabelRef.current || 'Stockfish';
        const outcome = onReviewCompletedRef.current?.(curGame, {
          whiteAccuracy: finalStats.whiteAccuracy,
          blackAccuracy: finalStats.blackAccuracy,
          engineLabel,
          preset: 'deep',
          reviewedAtIso: new Date().toISOString(),
        });

        if (outcome?.updated) {
          const targetAcc =
            curGame.playerColor === 'w' ? finalStats.whiteAccuracy : finalStats.blackAccuracy;
          setSyncNotice({
            kind: 'updated_engine',
            accuracy: targetAcc,
            engineLabel,
          });
        } else if (outcome?.keptChessCom && curGame.playerAccuracy !== null) {
          setSyncNotice({
            kind: 'kept_chesscom',
            officialAccuracy: curGame.playerAccuracy,
          });
        }
      }
    } catch (err) {
      if (runNonceRef.current !== myNonce) return;
      if (
        err instanceof Error &&
        (err.message === 'REVIEW_ABORTED' || err.message === 'SEARCH_ABORTED')
      ) {
        setAnalysisAborted(true);
      } else {
        setAnalysisError(
          err instanceof Error ? err.message : 'Gagal menyelesaikan analisis Stockfish.'
        );
      }
    } finally {
      if (runNonceRef.current === myNonce) {
        setIsAnalyzing(false);
      }
    }
  }, [engineReady]);

  // Hydrate PGN & parse game immediately on mount / game change
  useEffect(() => {
    let active = true;
    abortRef.current?.abort();
    runNonceRef.current += 1;
    branchEvalNonceRef.current += 1;
    bestHintNonceRef.current += 1;
    parsedRef.current = null;
    setLoadingPgn(true);
    setPgnError(null);
    setAnalysisError(null);
    setAnalysisAborted(false);
    setAnalyzedCount(0);
    setAutoPlaying(false);
    setQaMessages([]);
    setQaLoading(false);
    setBestHintAnalysis(null);
    setBestHintError(null);
    setBranchesByAnchor({});
    setActiveBranch(null);
    setBranchAnalyzing(false);
    setSyncNotice(null);
    bestHintCacheRef.current.clear();
    const targetGame = gameRef.current;
    setOrientation(targetGame.playerColor);

    ensureScoutedGamePgn(targetGame, scoutedDisplayUsername, {
      onChessComAccuracyFound: (whiteAcc, blackAcc) => {
        if (!active) return;
        const cur = gameRef.current;
        if (cur.accuracySource !== 'chesscom') {
          onChessComAccuracyFoundRef.current?.(cur, whiteAcc, blackAcc);
          const officialAcc =
            Math.round((cur.playerColor === 'w' ? whiteAcc : blackAcc) * 10) / 10;
          setSyncNotice({ kind: 'upgraded_chesscom', officialAccuracy: officialAcc });
        }
      },
    })
      .then((pgnText) => {
        if (!active) return;
        const parsed = parsePgnForReview(pgnText);
        if (parsed.steps.length === 0) {
          throw new Error('Partai ini tidak memiliki notasi langkah untuk direview.');
        }
        parsedRef.current = parsed;
        setStartFen(parsed.startFen);
        setMoves(parsed.provisionalMoves);
        setViewPly(parsed.provisionalMoves.length);
        setLoadingPgn(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadingPgn(false);
        setPgnError(
          err instanceof Error ? err.message : 'Gagal memuat PGN partai dari Chess.com.'
        );
      });

    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, [game.id, game.url, scoutedDisplayUsername]);

  // Clear hint cache when Stockfish restarts / switches variants
  useEffect(() => {
    if (!engineReady) {
      bestHintCacheRef.current.clear();
    }
  }, [engineReady]);

  // Auto-start progressive deep Stockfish review once PGN is parsed and engine is ready
  useEffect(() => {
    if (!loadingPgn && !pgnError && engineReady && parsedRef.current) {
      void startEngineAnalysis();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [loadingPgn, pgnError, engineReady, startEngineAnalysis]);

  // Keyboard navigation (Left / Right / Home / End / Escape to exit variation branch; suppressed while modal open)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape' && activeBranchRef.current) {
        e.preventDefault();
        setAutoPlaying(false);
        const anchor = activeBranchRef.current.anchorPly;
        setActiveBranch(null);
        setViewPly(anchor);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAutoPlaying(false);
        const next = stepVariationBack({
          activeBranch: activeBranchRef.current,
          viewPly: viewPlyRef.current,
        });
        setActiveBranch(next.activeBranch);
        setViewPly(next.viewPly);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAutoPlaying(false);
        const next = stepVariationForward({
          activeBranch: activeBranchRef.current,
          branchesByAnchor: branchesRef.current,
          viewPly: viewPlyRef.current,
          mainlineLength: movesRef.current.length,
        });
        setActiveBranch(next.activeBranch);
        setViewPly(next.viewPly);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setAutoPlaying(false);
        setActiveBranch(null);
        setViewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setAutoPlaying(false);
        if (activeBranchRef.current) {
          const steps = branchesRef.current[activeBranchRef.current.anchorPly] ?? [];
          if (steps.length > 0) {
            setActiveBranch({
              anchorPly: activeBranchRef.current.anchorPly,
              cursor: steps.length,
            });
          }
        } else {
          setViewPly(movesRef.current.length);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-play timer
  useEffect(() => {
    if (!autoPlaying) return;
    if (viewPly >= moves.length) {
      setAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setViewPly((p) => {
        if (p >= moves.length) {
          setAutoPlaying(false);
          return p;
        }
        return p + 1;
      });
    }, 850);
    return () => window.clearTimeout(timer);
  }, [autoPlaying, viewPly, moves.length]);

  const dualStats = useMemo(
    () => computeDualPlayerReviewStats(moves, analyzedCount),
    [moves, analyzedCount]
  );

  const viewedMove = viewPly > 0 ? moves[viewPly - 1] ?? null : null;
  const viewedMoveIsAnalyzed = viewPly > 0 && viewPly <= analyzedCount;
  const activeBranchSteps = useMemo(
    () => (activeBranch ? branchesByAnchor[activeBranch.anchorPly] ?? [] : []),
    [activeBranch, branchesByAnchor]
  );
  const activeVariationStep: VariationStep | null = activeBranch
    ? activeBranchSteps[activeBranch.cursor - 1] ?? null
    : null;
  const replacedMainlineMove: MoveRecord | null = activeBranch
    ? moves[activeBranch.anchorPly] ?? null
    : null;

  const displayedFen = activeVariationStep
    ? activeVariationStep.fenAfter
    : viewPly === 0
    ? startFen
    : viewedMove?.fenAfter ?? startFen;

  const displayedChessInfo = useMemo(() => {
    try {
      const c = new Chess(displayedFen);
      const isViewingFinalMainline = !activeBranch && viewPly === moves.length;
      const prefixFens = activeBranch
        ? [
            startFen,
            ...moves.slice(0, activeBranch.anchorPly).map((m) => m.fenAfter),
            ...activeBranchSteps.slice(0, activeBranch.cursor).map((s) => s.fenAfter),
          ]
        : [startFen, ...moves.slice(0, viewPly).map((m) => m.fenAfter)];
      const fide = evaluateFideStatus(prefixFens);
      const isHardTerminal =
        c.isCheckmate() ||
        c.isStalemate() ||
        c.isInsufficientMaterial() ||
        fide.isAutomaticOver ||
        (isViewingFinalMainline && game.outcome === 'draw');
      return {
        turn: c.turn() as PieceColor,
        isGameOver: isHardTerminal,
        legalMoveCount: c.moves().length,
      };
    } catch {
      return { turn: 'w' as PieceColor, isGameOver: false, legalMoveCount: 0 };
    }
  }, [displayedFen, activeBranch, viewPly, moves, startFen, activeBranchSteps, game.outcome]);
  const displayedIsTerminalRef = useRef<boolean>(false);
  useEffect(() => {
    displayedIsTerminalRef.current = displayedChessInfo.isGameOver;
  }, [displayedChessInfo.isGameOver]);

  const materialSummary = useMemo(
    () =>
      computeMaterialSummary({
        currentFen: displayedFen,
        startFen,
        uciMoves: activeBranch
          ? [
              ...moves.slice(0, activeBranch.anchorPly).map((m) => m.uci),
              ...activeBranchSteps.slice(0, activeBranch.cursor).map((s) => s.uci),
            ]
          : moves.slice(0, viewPly).map((m) => m.uci),
      }),
    [displayedFen, startFen, moves, viewPly, activeBranch, activeBranchSteps]
  );
  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;

  const evaluateVariationStep = useCallback(
    async (anchorPly: number, step: VariationStep, fullBranchSteps: VariationStep[]) => {
      if (!engineReady) return;
      const myNonce = ++branchEvalNonceRef.current;
      setBranchAnalyzing(true);
      try {
        let beforeAnalysis = bestHintCacheRef.current.get(step.fenBefore) ?? null;
        if (!beforeAnalysis) {
          beforeAnalysis = await stockfishService.analyzePosition(step.fenBefore, {
            depth: 12,
            multiPv: 2,
            moveTimeMs: 420,
          });
          bestHintCacheRef.current.set(step.fenBefore, beforeAnalysis);
        }

        let afterAnalysis: EngineAnalysis;
        if (step.isCheckmate) {
          afterAnalysis = {
            fen: step.fenAfter,
            depth: 0,
            bestMoveUci: null,
            bestMoveSan: null,
            score: { cp: null, mate: step.color === 'w' ? 1 : -1 },
            lines: [],
          };
        } else if (step.isDrawAfter) {
          afterAnalysis = {
            fen: step.fenAfter,
            depth: 0,
            bestMoveUci: null,
            bestMoveSan: null,
            score: { cp: 0, mate: null },
            lines: [],
          };
        } else {
          const cachedAfter = bestHintCacheRef.current.get(step.fenAfter);
          if (cachedAfter && cachedAfter.lines.length >= 2) {
            afterAnalysis = cachedAfter;
          } else {
            afterAnalysis = await stockfishService.analyzePosition(step.fenAfter, {
              depth: 14,
              multiPv: 3,
              moveTimeMs: 650,
            });
            bestHintCacheRef.current.set(step.fenAfter, afterAnalysis);
          }
        }

        const sanHistoryUpToStep = [
          ...movesRef.current.slice(0, anchorPly).map((m) => m.san),
          ...fullBranchSteps.slice(0, step.index + 1).map((s) => s.san),
        ];
        const isStandardStart =
          startFenRef.current.split(' ')[0] === 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';

        const evaluated = finalizeVariationStepAnalysis({
          step,
          beforeAnalysis,
          afterAnalysis,
          sanHistoryUpToStep,
          isStandardStart,
        });

        setBranchesByAnchor((prev) => {
          const list = prev[anchorPly];
          if (!list) return prev;
          const target = list[step.index];
          if (!target || target.uci !== step.uci) return prev;
          const nextList = [...list];
          nextList[step.index] = evaluated;
          return { ...prev, [anchorPly]: nextList };
        });
      } catch {
        // Keep step playable even if engine analysis fails
      } finally {
        if (branchEvalNonceRef.current === myNonce) {
          setBranchAnalyzing(false);
        }
      }
    },
    [engineReady]
  );

  const handleBoardVariationMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (loadingPgn || Boolean(pgnError) || displayedIsTerminalRef.current) return false;

      const res = applyVariationMove({
        startFen: startFenRef.current,
        mainlineMoves: movesRef.current,
        viewPly: viewPlyRef.current,
        branchesByAnchor: branchesRef.current,
        activeBranch: activeBranchRef.current,
        from,
        to,
        promotion,
      });

      if (!res.ok) return false;
      setAutoPlaying(false);

      if (res.matchedMainlinePly !== null) {
        setActiveBranch(null);
        setViewPly(res.matchedMainlinePly);
        return true;
      }

      setBranchesByAnchor(res.branchesByAnchor);
      setActiveBranch(res.activeBranch);
      if (res.activeBranch) {
        setViewPly(res.activeBranch.anchorPly);
      }

      if (res.needsAnalysisStep && res.activeBranch && engineReady) {
        const branchList = res.branchesByAnchor[res.activeBranch.anchorPly] ?? [];
        void evaluateVariationStep(res.activeBranch.anchorPly, res.needsAnalysisStep, branchList);
      }

      return true;
    },
    [loadingPgn, pgnError, engineReady, evaluateVariationStep]
  );

  const handlePlayVariationUci = useCallback(
    (uci: string) => {
      if (!uci || uci.length < 4) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = (uci.length >= 5 ? uci[4] : undefined) as PieceType | undefined;
      handleBoardVariationMove(from, to, promo);
    },
    [handleBoardVariationMove]
  );

  const handleExitVariation = useCallback(() => {
    setAutoPlaying(false);
    if (activeBranchRef.current) {
      const anchor = activeBranchRef.current.anchorPly;
      setActiveBranch(null);
      setViewPly(anchor);
    }
  }, []);

  const handleDeleteBranch = useCallback((anchorPly: number) => {
    setBranchesByAnchor((prev) => {
      const next = { ...prev };
      delete next[anchorPly];
      return next;
    });
    if (activeBranchRef.current?.anchorPly === anchorPly) {
      setActiveBranch(null);
      setViewPly(anchorPly);
    }
  }, []);

  const jumpToMainlinePly = useCallback((ply: number) => {
    setAutoPlaying(false);
    setActiveBranch(null);
    setViewPly(ply);
  }, []);

  // Keep displayedFenRef synced and continuously auto-compute Top 3 best moves while toggle is ON
  useEffect(() => {
    displayedFenRef.current = displayedFen;
    const reqNonce = ++bestHintNonceRef.current;

    if (!bestHintVisible || !engineReady || loadingPgn || Boolean(pgnError)) {
      setBestHintLoading(false);
      setBestHintError(null);
      return;
    }

    if (displayedChessInfo.isGameOver) {
      setBestHintAnalysis(null);
      setBestHintLoading(false);
      setBestHintError('Posisi ini sudah berakhir (skakmat atau remis), tidak ada langkah legal.');
      return;
    }

    const targetFen = displayedFen;
    const cached = bestHintCacheRef.current.get(targetFen);
    const minNeededLines = Math.min(3, Math.max(1, displayedChessInfo.legalMoveCount));
    if (cached && cached.depth >= 14 && cached.lines.length >= minNeededLines) {
      setBestHintAnalysis(cached);
      setBestHintError(null);
      setBestHintLoading(false);
      return;
    }

    setBestHintLoading(true);
    setBestHintError(null);

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const result = await stockfishService.analyzePosition(targetFen, {
            depth: 14,
            multiPv: 3,
            moveTimeMs: 700,
          });
          bestHintCacheRef.current.set(targetFen, result);
          if (bestHintNonceRef.current === reqNonce && displayedFenRef.current === targetFen) {
            setBestHintAnalysis(result);
            setBestHintError(null);
          }
        } catch (err) {
          if (bestHintNonceRef.current === reqNonce && displayedFenRef.current === targetFen) {
            setBestHintError(
              err instanceof Error ? err.message : 'Gagal menghitung langkah terbaik Stockfish.'
            );
          }
        } finally {
          if (bestHintNonceRef.current === reqNonce) {
            setBestHintLoading(false);
          }
        }
      })();
    }, 180);

    return () => {
      window.clearTimeout(timer);
    };
  }, [bestHintVisible, engineReady, loadingPgn, pgnError, displayedFen]);

  const handleToggleBestMoveFromComputer = useCallback(() => {
    setBestHintVisible((prev) => {
      if (!prev && !engineReady) return false;
      return !prev;
    });
  }, [engineReady]);

  const evalBarScore: EngineScore = useMemo(() => {
    if (bestHintVisible && bestHintAnalysis?.fen === displayedFen) {
      return bestHintAnalysis.score;
    }
    if (activeVariationStep) {
      if (activeVariationStep.analyzed && activeVariationStep.evalAfter) {
        return activeVariationStep.evalAfter;
      }
      if (activeVariationStep.evalBefore) {
        return activeVariationStep.evalBefore;
      }
    }
    if (viewPly === 0) {
      return moves[0]?.evalBefore && analyzedCount > 0
        ? moves[0].evalBefore
        : { cp: 20, mate: null };
    }
    if (viewedMove && viewedMoveIsAnalyzed) {
      return viewedMove.evalAfter;
    }
    return { cp: 0, mate: null };
  }, [bestHintVisible, bestHintAnalysis, displayedFen, activeVariationStep, viewPly, viewedMove, viewedMoveIsAnalyzed]);

  const boardArrows: BoardArrow[] = useMemo(() => {
    // Priority 1: Explicit user-requested "Best Move from Computer" for the CURRENT displayed position
    if (bestHintVisible && bestHintAnalysis?.fen === displayedFen && bestHintAnalysis.bestMoveUci) {
      const arrows: BoardArrow[] = [
        {
          from: bestHintAnalysis.bestMoveUci.slice(0, 2),
          to: bestHintAnalysis.bestMoveUci.slice(2, 4),
          color: 'green',
          opacity: 0.92,
        },
      ];
      const secondUci = bestHintAnalysis.lines[1]?.pvUci[0];
      if (secondUci && secondUci !== bestHintAnalysis.bestMoveUci) {
        arrows.push({
          from: secondUci.slice(0, 2),
          to: secondUci.slice(2, 4),
          color: 'blue',
          opacity: 0.55,
        });
      }
      return arrows;
    }

    // Priority 2: Inside a What-If variation branch -> automatically show engine's next continuation arrows
    if (activeVariationStep && activeVariationStep.analyzed && activeVariationStep.nextLines.length > 0) {
      const arrows: BoardArrow[] = [];
      const firstUci = activeVariationStep.nextLines[0]?.pvUci[0];
      if (firstUci && firstUci.length >= 4) {
        arrows.push({
          from: firstUci.slice(0, 2),
          to: firstUci.slice(2, 4),
          color: 'green',
          opacity: 0.9,
        });
      }
      const secondUci = activeVariationStep.nextLines[1]?.pvUci[0];
      if (secondUci && secondUci.length >= 4 && secondUci !== firstUci) {
        arrows.push({
          from: secondUci.slice(0, 2),
          to: secondUci.slice(2, 4),
          color: 'blue',
          opacity: 0.55,
        });
      }
      return arrows;
    }

    if (!showBestArrow || !viewedMove || !viewedMoveIsAnalyzed || !viewedMove.bestMoveUci) {
      return [];
    }
    if (viewedMove.bestMoveUci === viewedMove.uci) return [];
    const showForTier =
      viewedMove.classification === 'inaccuracy' ||
      viewedMove.classification === 'mistake' ||
      viewedMove.classification === 'miss' ||
      viewedMove.classification === 'blunder';
    if (!showForTier) return [];
    return [
      {
        from: viewedMove.bestMoveUci.slice(0, 2),
        to: viewedMove.bestMoveUci.slice(2, 4),
        color: 'green',
        opacity: 0.88,
      },
    ];
  }, [
    bestHintVisible,
    bestHintAnalysis,
    displayedFen,
    activeVariationStep,
    showBestArrow,
    viewedMove,
    viewedMoveIsAnalyzed,
  ]);

  const boardMoveBadge = useMemo(() => {
    if (activeVariationStep) {
      if (!activeVariationStep.analyzed || !activeVariationStep.classification) return null;
      return {
        square: activeVariationStep.to,
        classification: activeVariationStep.classification,
      };
    }
    if (!viewedMove || !viewedMoveIsAnalyzed) return null;
    return {
      square: viewedMove.to,
      classification: viewedMove.classification,
    };
  }, [activeVariationStep, viewedMove, viewedMoveIsAnalyzed]);

  const boardLastMove = useMemo(() => {
    if (activeVariationStep) {
      return { from: activeVariationStep.from, to: activeVariationStep.to };
    }
    return viewedMove ? { from: viewedMove.from, to: viewedMove.to } : null;
  }, [activeVariationStep, viewedMove]);

  const keyMoments = useMemo(() => {
    return moves
      .slice(0, analyzedCount)
      .filter(
        (m) =>
          m.classification === 'blunder' ||
          m.classification === 'miss' ||
          m.classification === 'brilliant' ||
          m.classification === 'great'
      );
  }, [moves, analyzedCount]);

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

  const handleAskGeminiMove = async (record: MoveRecord) => {
    if (!geminiApiKey.trim()) {
      onOpenSettings();
      return;
    }
    const myNonce = runNonceRef.current;
    setMoves((prev) =>
      prev.map((m) =>
        m.ply === record.ply ? { ...m, aiLoading: true, aiError: undefined } : m
      )
    );
    try {
      const text = await explainMoveWithGemini({
        apiKey: geminiApiKey,
        model: geminiModel,
        record,
      });
      if (runNonceRef.current !== myNonce) return;
      setMoves((prev) =>
        prev.map((m) =>
          m.ply === record.ply
            ? { ...m, aiCoach: text, aiLoading: false, aiError: undefined }
            : m
        )
      );
    } catch (err) {
      if (runNonceRef.current !== myNonce) return;
      const msg = err instanceof Error ? err.message : 'Gagal meminta penjelasan Gemini.';
      setMoves((prev) =>
        prev.map((m) =>
          m.ply === record.ply ? { ...m, aiLoading: false, aiError: msg } : m
        )
      );
    }
  };

  const handleAskPositionQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = qaInput.trim();
    if (!q || qaLoading) return;

    const myNonce = runNonceRef.current;
    setQaInput('');
    setQaMessages((prev) => [
      ...prev,
      {
        id: `q-${Date.now()}`,
        role: 'user',
        content: q,
        fenAtQuestion: displayedFen,
        timestamp: Date.now(),
        source: 'deterministic',
      },
    ]);
    setQaLoading(true);

    try {
      const chess = new Chess(displayedFen);
      const turn = chess.turn();
      const liveEval =
        engineReady
          ? await stockfishService.analyzePosition(displayedFen, {
              depth: 12,
              multiPv: 3,
              moveTimeMs: 450,
            })
          : null;
      if (runNonceRef.current !== myNonce) return;

      if (geminiApiKey.trim()) {
        const answer = await askPositionQuestionWithGemini({
          apiKey: geminiApiKey,
          model: geminiModel,
          question: q,
          fen: displayedFen,
          turnColor: turn,
          sanHistory: moves.slice(0, viewPly).map((m) => m.san),
          openingName: `${game.openingName} (${game.eco})`,
          analysis: liveEval,
          lastMoveRecord: viewedMoveIsAnalyzed ? viewedMove : null,
        });
        if (runNonceRef.current !== myNonce) return;
        setQaMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: answer,
            fenAtQuestion: displayedFen,
            timestamp: Date.now(),
            source: 'gemini',
          },
        ]);
      } else {
        const hangingSelf = findHangingPieces(chess, turn);
        const hangingOpp = findHangingPieces(chess, turn === 'w' ? 'b' : 'w');
        const linesText =
          liveEval && liveEval.lines.length > 0
            ? liveEval.lines
                .slice(0, 3)
                .map(
                  (l) =>
                    `• Garis #${l.multipv} (${formatEngineScore(l.score)}): ${l.pvSan
                      .slice(0, 5)
                      .join(' ')}`
                )
                .join('\n')
            : '• Evaluasi engine sedang tidak tersedia.';

        const notes: string[] = [];
        if (hangingSelf.length > 0) {
          notes.push(
            `Buah rentan (${turn === 'w' ? 'Putih' : 'Hitam'}): ${hangingSelf
              .map((h) => `${PIECE_NAMES_ID[h.piece]} di ${h.square}`)
              .join(', ')}.`
          );
        }
        if (hangingOpp.length > 0) {
          notes.push(
            `Target rentan lawan: ${hangingOpp
              .map((h) => `${PIECE_NAMES_ID[h.piece]} di ${h.square}`)
              .join(', ')}.`
          );
        }
        setQaMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: [
              `Evaluasi Stockfish (giliran ${turn === 'w' ? 'Putih' : 'Hitam'}): ${
                liveEval ? formatEngineScore(liveEval.score) : '-'
              }`,
              linesText,
              ...notes,
              '(Pasang API Key Gemini di Pengaturan untuk penjelasan pelatih bahasa alami.)',
            ].join('\n'),
            fenAtQuestion: displayedFen,
            timestamp: Date.now(),
            source: 'deterministic',
          },
        ]);
      }
    } catch (err) {
      if (runNonceRef.current !== myNonce) return;
      setQaMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Gagal memproses pertanyaan.',
          fenAtQuestion: displayedFen,
          timestamp: Date.now(),
          source: 'deterministic',
        },
      ]);
    } finally {
      if (runNonceRef.current === myNonce) {
        setQaLoading(false);
      }
    }
  };

  const progressPct =
    moves.length > 0 ? Math.min(100, Math.round((analyzedCount / moves.length) * 100)) : 0;

  const topPlayer = orientation === 'w' ? blackPlayer : whitePlayer;
  const bottomPlayer = orientation === 'w' ? whitePlayer : blackPlayer;
  const topAccuracy =
    orientation === 'w' ? dualStats.blackAccuracy : dualStats.whiteAccuracy;
  const bottomAccuracy =
    orientation === 'w' ? dualStats.whiteAccuracy : dualStats.blackAccuracy;
  const topHasMoves =
    orientation === 'w' ? dualStats.blackMoveCount > 0 : dualStats.whiteMoveCount > 0;
  const bottomHasMoves =
    orientation === 'w' ? dualStats.whiteMoveCount > 0 : dualStats.blackMoveCount > 0;

  return (
    <div className="space-y-4">
      {/* Top Review Header & Engine Controls */}
      <div className="ui-surface border rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                abortRef.current?.abort();
                onBack();
              }}
              className="px-3 py-1.5 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {backLabel}
            </button>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-200">
                  {TIME_CLASS_LABELS[game.timeClass]}
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                    game.outcome === 'win'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : game.outcome === 'loss'
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                      : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  }`}
                >
                  {scoutedDisplayUsername}{' '}
                  {game.outcome === 'win'
                    ? 'Menang'
                    : game.outcome === 'loss'
                    ? 'Kalah'
                    : 'Remis'}{' '}
                  · {game.terminationLabel}
                </span>
                <span className="text-xs text-slate-400 font-mono">
                  {formatDateTime(game.endTimeUnix)}
                </span>
              </div>
              <div className="text-xs text-slate-300 mt-1">
                <span className="font-mono text-accent-light mr-1.5">{game.eco}</span>
                <span className="font-semibold text-white">{game.openingName}</span>
                {game.url && /^https?:\/\//i.test(game.url) && (
                  <a
                    href={game.url}
                    target="_blank"
                    rel="noreferrer"
                    title="Buka halaman sumber di Chess.com"
                    className="ml-2.5 text-[11px] text-slate-400 hover:text-accent inline-flex items-center gap-1"
                  >
                    Sumber
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {/* Deep review badge + Motion Edit handoff + Stop / Re-run */}
          <div className="flex flex-wrap items-center gap-2">
            {onCreateMotionEdit && moves.length > 0 && (
              <button
                type="button"
                data-create-motion-edit="true"
                onClick={() => {
                  abortRef.current?.abort();
                  const resultStr =
                    game.outcome === 'draw'
                      ? '1/2-1/2'
                      : (game.outcome === 'win' && game.playerColor === 'w') ||
                        (game.outcome === 'loss' && game.playerColor === 'b')
                      ? '1-0'
                      : '0-1';
                  const src = moveRecordsToMotionSource({
                    moves,
                    startFen,
                    whiteName: whitePlayer.name,
                    blackName: blackPlayer.name,
                    openingName: game.openingName,
                    result: resultStr,
                    pgn: game.pgn ?? undefined,
                    recommendedOrientation: orientation,
                  });
                  onCreateMotionEdit(src);
                }}
                className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Clapperboard className="w-3.5 h-3.5" />
                Buat Motion Edit
              </button>
            )}

            <span
              title={REVIEW_PRESETS.deep.description}
              className="px-2.5 py-1.5 rounded-xl ui-surface-deep border border-slate-700 text-xs font-semibold text-accent-light inline-flex items-center gap-1.5"
            >
              <Cpu className="w-3.5 h-3.5" />
              Mendalam (D14)
            </span>

            {isAnalyzing ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" />
                Hentikan
              </button>
            ) : (
              <button
                type="button"
                disabled={loadingPgn || !engineReady || moves.length === 0}
                onClick={() => void startEngineAnalysis()}
                className="px-3 py-1.5 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Review Ulang
              </button>
            )}
          </div>
        </div>

        {/* Live Stockfish Progress Bar */}
        {!loadingPgn && !pgnError && moves.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    Stockfish WASM mengevaluasi kedua pemain: langkah {analyzedCount}/{moves.length}...
                  </>
                ) : analysisAborted ? (
                  <span className="text-amber-300">
                    Analisis dijeda pada {analyzedCount}/{moves.length} ply. Klik Review Ulang untuk melengkapi.
                  </span>
                ) : analyzedCount >= moves.length ? (
                  <span className="text-accent-light inline-flex items-center gap-1.5">
                    <Cpu className="w-3.5 h-3.5" />
                    Review penuh selesai ({moves.length} ply dievaluasi untuk Putih & Hitam).
                  </span>
                ) : !engineReady ? (
                  <span className="text-amber-300">Menunggu Stockfish WebAssembly siap...</span>
                ) : (
                  <span>Siap dianalisis</span>
                )}
              </span>
              <span className="text-slate-400">{progressPct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  analyzedCount >= moves.length ? 'bg-emerald-400' : 'bg-sky-400'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {syncNotice && (
              <div
                data-review-sync-status={syncNotice.kind}
                className={`rounded-lg px-3 py-1.5 text-[11px] border flex flex-wrap items-center justify-between gap-2 ${
                  syncNotice.kind === 'updated_engine'
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
                }`}
              >
                <span>
                  {syncNotice.kind === 'updated_engine' ? (
                    <>
                      Akurasi daftar scouting diperbarui otomatis:{' '}
                      <strong className="font-mono text-white">{syncNotice.accuracy}%</strong>{' '}
                      <span className="text-emerald-300">({syncNotice.engineLabel})</span>. Akan otomatis diganti jika nanti direview di Chess.com.
                    </>
                  ) : syncNotice.kind === 'upgraded_chesscom' ? (
                    <>
                      Akurasi resmi Chess.com baru ditemukan di arsip dan langsung menggantikan estimasi lokal:{' '}
                      <strong className="font-mono text-white">{syncNotice.officialAccuracy}%</strong>.
                    </>
                  ) : (
                    <>
                      Partai ini sudah memiliki akurasi resmi Chess.com (
                      <strong className="font-mono text-white">{syncNotice.officialAccuracy}%</strong>
                      ), sehingga nilai resmi tetap dipertahankan di daftar scouting.
                    </>
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {(pgnError || analysisError) && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{pgnError ?? analysisError}</span>
          </div>
        )}
      </div>

      {loadingPgn ? (
        <div className="ui-surface border rounded-2xl p-10 text-center space-y-3">
          <Loader2 className="w-7 h-7 animate-spin text-accent mx-auto" />
          <p className="text-sm text-slate-300">Memuat notasi PGN partai untuk review lokal...</p>
        </div>
      ) : pgnError ? null : (
        /* Main 2-column Review Workspace */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* LEFT: Board + Controls + Advantage Chart + Dual Scorecard */}
          <div className="lg:col-span-7 space-y-3">
            {/* Top Player Strip */}
            <div className="flex items-center justify-between px-3.5 py-2 rounded-xl ui-surface border max-w-[600px] mx-auto lg:mx-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-6 h-6 rounded-md border flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    orientation === 'w'
                      ? 'bg-slate-800 border-slate-600 text-slate-200'
                      : 'bg-slate-100 border-slate-400 text-slate-900'
                  }`}
                >
                  {orientation === 'w' ? 'H' : 'P'}
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 truncate">
                    <span className="truncate">{topPlayer.name}</span>
                    <span className="font-mono text-xs text-slate-400">({topPlayer.rating})</span>
                    {topPlayer.isScouted && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-soft border border-accent text-accent-light font-semibold">
                        Target
                      </span>
                    )}
                  </div>
                  <div className="mt-1">
                    <CapturedPiecesInline
                      side={materialSummary[topColor]}
                      opponentBoardPoints={materialSummary[bottomColor].boardPoints}
                    />
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] text-slate-400 uppercase">Akurasi</div>
                <div className="text-sm font-extrabold font-mono text-accent">
                  {topHasMoves ? `${topAccuracy}%` : '-'}
                </div>
              </div>
            </div>

            {/* Active What-If Variation Banner */}
            {activeVariationStep && activeBranch && (
              <div
                data-variation-banner="review"
                className="rounded-xl bg-cyan-500/15 border border-cyan-400/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-100 max-w-[600px] mx-auto lg:mx-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GitBranch className="w-4 h-4 text-cyan-300 shrink-0" />
                  <div className="min-w-0">
                    <span className="font-bold text-cyan-200">Mode Cabang (What-If)</span>
                    <span className="text-slate-300">
                      {' '}
                      · Langkah {activeBranch.cursor}/{activeBranchSteps.length}
                      {replacedMainlineMove
                        ? ` (menggantikan ${replacedMainlineMove.moveNumber}${
                            replacedMainlineMove.color === 'w' ? '.' : '...'
                          } ${replacedMainlineMove.san})`
                        : ''}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {activeVariationStep.analyzed && activeVariationStep.nextLines[0]?.pvUci[0] && (
                    <button
                      type="button"
                      data-play-engine-reply="review"
                      onClick={() =>
                        handlePlayVariationUci(activeVariationStep.nextLines[0].pvUci[0])
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <Play className="w-3 h-3" />
                      Mainkan {activeVariationStep.nextLines[0].pvSan[0]}
                    </button>
                  )}
                  <button
                    type="button"
                    data-exit-variation="review"
                    onClick={handleExitVariation}
                    className="px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-cyan-400/40 text-cyan-100 font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Kembali ke Partai Utama
                  </button>
                </div>
              </div>
            )}

            {/* EvalBar + ChessBoard */}
            <div className="flex items-stretch gap-2.5 max-w-[600px] mx-auto lg:mx-0">
              <div className="shrink-0">
                <EvalBar
                  score={evalBarScore}
                  orientation={orientation}
                  hidden={false}
                  isAnalyzing={
                    activeVariationStep
                      ? branchAnalyzing && !activeVariationStep.analyzed
                      : isAnalyzing && !viewedMoveIsAnalyzed && viewPly > 0
                  }
                />
              </div>
              <div className="flex-1 min-w-0">
                <ChessBoard
                  fen={displayedFen}
                  orientation={orientation}
                  interactive={!loadingPgn && !pgnError && !displayedChessInfo.isGameOver}
                  allowedMoveColor="both"
                  lastMove={boardLastMove}
                  moveBadge={boardMoveBadge}
                  arrows={boardArrows}
                  theme={boardTheme}
                  onMove={handleBoardVariationMove}
                />
              </div>
            </div>

            {/* Bottom Player Strip */}
            <div className="flex items-center justify-between px-3.5 py-2 rounded-xl ui-surface border max-w-[600px] mx-auto lg:mx-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-6 h-6 rounded-md border flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    orientation === 'w'
                      ? 'bg-slate-100 border-slate-400 text-slate-900'
                      : 'bg-slate-800 border-slate-600 text-slate-200'
                  }`}
                >
                  {orientation === 'w' ? 'P' : 'H'}
                </span>
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 truncate">
                    <span className="truncate">{bottomPlayer.name}</span>
                    <span className="font-mono text-xs text-slate-400">
                      ({bottomPlayer.rating})
                    </span>
                    {bottomPlayer.isScouted && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-accent-soft border border-accent text-accent-light font-semibold">
                        Target
                      </span>
                    )}
                  </div>
                  <div className="mt-1">
                    <CapturedPiecesInline
                      side={materialSummary[bottomColor]}
                      opponentBoardPoints={materialSummary[topColor].boardPoints}
                    />
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] text-slate-400 uppercase">Akurasi</div>
                <div className="text-sm font-extrabold font-mono text-accent">
                  {bottomHasMoves ? `${bottomAccuracy}%` : '-'}
                </div>
              </div>
            </div>

            {/* Playback & Board Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 max-w-[600px] mx-auto lg:mx-0">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => jumpToMainlinePly(0)}
                  disabled={!activeBranch && viewPly === 0}
                  title="Awal partai (Home)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoPlaying(false);
                    const next = stepVariationBack({ activeBranch, viewPly });
                    setActiveBranch(next.activeBranch);
                    setViewPly(next.viewPly);
                  }}
                  disabled={!activeBranch && viewPly === 0}
                  title="Langkah sebelumnya (←)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (activeBranch) setActiveBranch(null);
                    if (viewPly >= moves.length) setViewPly(0);
                    setAutoPlaying((a) => !a);
                  }}
                  className="px-3 py-2 rounded-xl btn-accent text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {autoPlaying ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      Jeda
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      Putar
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoPlaying(false);
                    const next = stepVariationForward({
                      activeBranch,
                      branchesByAnchor,
                      viewPly,
                      mainlineLength: moves.length,
                    });
                    setActiveBranch(next.activeBranch);
                    setViewPly(next.viewPly);
                  }}
                  disabled={
                    activeBranch
                      ? activeBranch.cursor >= activeBranchSteps.length
                      : viewPly >= moves.length
                  }
                  title="Langkah berikutnya (→)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoPlaying(false);
                    if (activeBranch) {
                      if (activeBranchSteps.length > 0) {
                        setActiveBranch({
                          anchorPly: activeBranch.anchorPly,
                          cursor: activeBranchSteps.length,
                        });
                      }
                    } else {
                      setViewPly(moves.length);
                    }
                  }}
                  disabled={
                    activeBranch
                      ? activeBranch.cursor >= activeBranchSteps.length
                      : viewPly >= moves.length
                  }
                  title="Akhir jalur (End)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronLast className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={bestHintVisible}
                  data-hint-toggle="review"
                  disabled={!bestHintVisible && !engineReady}
                  onClick={handleToggleBestMoveFromComputer}
                  title="Aktifkan/matikan bantuan otomatis Stockfish untuk menampilkan 3 langkah terbaik pada setiap langkah yang dibuka"
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors ${
                    bestHintVisible
                      ? 'btn-accent border-transparent shadow'
                      : 'ui-surface hover:border-accent text-amber-300'
                  }`}
                >
                  {bestHintVisible && bestHintLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Lightbulb className="w-3.5 h-3.5" />
                  )}
                  <span>Langkah Terbaik</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      bestHintVisible
                        ? 'bg-slate-950/30 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {bestHintVisible ? 'ON' : 'OFF'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowBestArrow((s) => !s)}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                    showBestArrow
                      ? 'btn-accent-soft border-accent'
                      : 'ui-surface text-slate-300'
                  }`}
                >
                  {showBestArrow ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  Panah Koreksi
                </button>
                <button
                  type="button"
                  onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                  className="px-3 py-2 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Balik
                </button>
              </div>
            </div>

            {/* On-demand Stockfish Top 3 Best Moves Panel */}
            {bestHintVisible && (
              <div className="rounded-xl ui-surface border border-accent p-3.5 space-y-2 max-w-[600px] mx-auto lg:mx-0">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-accent-light inline-flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                    Langkah Terbaik Komputer (Giliran{' '}
                    {displayedChessInfo.turn === 'w' ? 'Putih' : 'Hitam'})
                  </span>
                  {bestHintAnalysis?.fen === displayedFen && (
                    <span className="font-mono text-[11px] text-slate-400">
                      Depth {bestHintAnalysis.depth} · Panah hijau #1, biru #2
                    </span>
                  )}
                </div>

                {bestHintLoading ? (
                  <div className="flex items-center gap-2 text-xs text-slate-300 py-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                    Stockfish sedang menghitung 3 garis terbaik...
                  </div>
                ) : bestHintError ? (
                  <p className="text-xs text-amber-300">{bestHintError}</p>
                ) : bestHintAnalysis?.fen === displayedFen && bestHintAnalysis.lines.length > 0 ? (
                  <div className="space-y-1.5 font-mono text-xs">
                    {bestHintAnalysis.lines.slice(0, 3).map((line) => (
                      <div
                        key={line.multipv}
                        className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 ${
                          line.multipv === 1
                            ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-100'
                            : 'ui-surface-deep border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="min-w-0 truncate">
                          <span className="text-slate-400 mr-2">#{line.multipv}</span>
                          <strong className={line.multipv === 1 ? 'text-emerald-300' : 'text-sky-300'}>
                            {line.pvSan[0] ?? '-'}
                          </strong>{' '}
                          <span className="text-slate-300">
                            {line.pvSan.slice(1, 6).join(' ')}
                          </span>
                        </div>
                        <div className="shrink-0 flex items-center gap-2">
                          <span className="font-bold text-white">
                            {formatEngineScore(line.score)}
                          </span>
                          {line.pvUci[0] && (
                            <button
                              type="button"
                              onClick={() => handlePlayVariationUci(line.pvUci[0])}
                              title={`Coba langkah ${line.pvSan[0]} di cabang variasi`}
                              className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-accent text-[10px] font-sans font-semibold text-slate-200"
                            >
                              Coba
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">Tidak ada variasi langkah legal tersedia.</p>
                )}
              </div>
            )}

            {/* Scrubbable Advantage Chart */}
            <div className="max-w-[600px] mx-auto lg:mx-0">
              <AdvantageChart
                moves={moves.slice(0, analyzedCount)}
                selectedPly={Math.min(viewPly, analyzedCount)}
                onSelectPly={(ply) => jumpToMainlinePly(ply)}
              />
            </div>

            {/* Dual-Player Classification Scorecard (White vs Black) */}
            <div className="ui-surface border rounded-2xl p-4 space-y-3 max-w-[600px] mx-auto lg:mx-0">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">
                  Ringkasan Akurasi & Klasifikasi Langkah (Putih vs Hitam)
                </h3>
                <span className="text-[11px] font-mono text-slate-400">
                  {analyzedCount}/{moves.length} ply
                </span>
              </div>

              <div className="grid grid-cols-3 items-center text-center rounded-xl ui-surface-deep border border-slate-800 p-3">
                <div>
                  <div className="text-[11px] text-slate-400 truncate">{whitePlayer.name}</div>
                  <div className="text-lg font-extrabold font-mono text-white">
                    {dualStats.whiteMoveCount > 0 ? `${dualStats.whiteAccuracy}%` : '-'}
                  </div>
                  <div className="text-[10px] text-slate-500">Putih</div>
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Akurasi
                </div>
                <div>
                  <div className="text-[11px] text-slate-400 truncate">{blackPlayer.name}</div>
                  <div className="text-lg font-extrabold font-mono text-white">
                    {dualStats.blackMoveCount > 0 ? `${dualStats.blackAccuracy}%` : '-'}
                  </div>
                  <div className="text-[10px] text-slate-500">Hitam</div>
                </div>
              </div>

              <div className="space-y-1 text-xs">
                {SUMMARY_TIERS.map((tier) => {
                  const meta = CLASSIFICATION_META[tier];
                  const wCount = dualStats.whiteCounts[tier] ?? 0;
                  const bCount = dualStats.blackCounts[tier] ?? 0;
                  return (
                    <div
                      key={tier}
                      className="grid grid-cols-12 items-center px-2.5 py-1 rounded-lg hover:bg-slate-800/30"
                    >
                      <span className="col-span-3 font-mono font-bold text-center text-slate-100">
                        {wCount}
                      </span>
                      <span className="col-span-6 text-center inline-flex items-center justify-center gap-1.5">
                        <span className={`font-extrabold ${meta.textClass}`}>{meta.symbol}</span>
                        <span className="text-slate-300">{meta.label}</span>
                      </span>
                      <span className="col-span-3 font-mono font-bold text-center text-slate-100">
                        {bCount}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Key Turning Points Quick Jump */}
              {keyMoments.length > 0 && (
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold text-slate-300 inline-flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    Momen Krusial ({keyMoments.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {keyMoments.slice(0, 14).map((m) => {
                      const meta = CLASSIFICATION_META[m.classification];
                      return (
                        <button
                          key={m.ply}
                          type="button"
                          onClick={() => jumpToMainlinePly(m.ply)}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-mono inline-flex items-center gap-1 transition-colors ${
                            !activeBranch && viewPly === m.ply
                              ? 'bg-accent-soft border-accent text-white font-bold'
                              : 'ui-surface-deep border-slate-800 hover:border-slate-600 text-slate-200'
                          }`}
                        >
                          <span className="text-slate-400">
                            {m.moveNumber}
                            {m.color === 'w' ? '.' : '...'}
                          </span>
                          <span>{m.san}</span>
                          <span className={`font-extrabold ${meta.textClass}`}>{meta.symbol}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Move Coach Critique + Q&A + Dual Move Sheet */}
          <div className="lg:col-span-5 space-y-4">
            {/* Selected Move Review Panel (Mainline OR Active What-If Variation) */}
            <div className="ui-surface border rounded-2xl p-4 space-y-3">
              {activeVariationStep && activeBranch ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-cyan-300 font-semibold inline-flex items-center gap-1.5">
                        <GitBranch className="w-3.5 h-3.5" />
                        Cabang Variasi · Langkah ke-{activeVariationStep.moveNumber} (
                        {activeVariationStep.color === 'w' ? 'Putih' : 'Hitam'})
                      </div>
                      <div className="text-lg font-extrabold font-mono text-white mt-0.5 flex flex-wrap items-center gap-2">
                        <span>{activeVariationStep.san}</span>
                        {activeVariationStep.analyzed && activeVariationStep.classification ? (
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                              CLASSIFICATION_META[activeVariationStep.classification].borderClass
                            } ${CLASSIFICATION_META[activeVariationStep.classification].surfaceClass} ${
                              CLASSIFICATION_META[activeVariationStep.classification].textClass
                            }`}
                          >
                            {CLASSIFICATION_META[activeVariationStep.classification].symbol}{' '}
                            {CLASSIFICATION_META[activeVariationStep.classification].label}
                          </span>
                        ) : (
                          <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin text-accent" />
                            Mengevaluasi...
                          </span>
                        )}
                      </div>
                    </div>

                    {activeVariationStep.analyzed &&
                      activeVariationStep.evalBefore &&
                      activeVariationStep.evalAfter && (
                        <div className="text-right font-mono text-xs shrink-0">
                          <div className="text-slate-400 text-[10px]">Evaluasi Cabang</div>
                          <div className="text-slate-200 font-bold">
                            {formatEngineScore(activeVariationStep.evalBefore)} →{' '}
                            <span className="text-cyan-300">
                              {formatEngineScore(activeVariationStep.evalAfter)}
                            </span>
                          </div>
                          {activeVariationStep.winProbLoss > 0.5 && (
                            <div className="text-[10px] text-rose-300">
                              -{activeVariationStep.winProbLoss.toFixed(1)}% EP
                            </div>
                          )}
                        </div>
                      )}
                  </div>

                  {/* Direct comparison against the original mainline move when at branch root */}
                  {activeBranch.cursor === 1 &&
                    replacedMainlineMove &&
                    replacedMainlineMove.ply <= analyzedCount && (
                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 px-3 py-2 text-[11px] text-slate-300 flex flex-wrap items-center justify-between gap-2">
                        <span>
                          Perbandingan di partai asli:{' '}
                          <strong className="font-mono text-white">
                            {replacedMainlineMove.moveNumber}
                            {replacedMainlineMove.color === 'w' ? '.' : '...'}{' '}
                            {replacedMainlineMove.san}
                          </strong>{' '}
                          (
                          <span
                            className={`font-bold ${
                              CLASSIFICATION_META[replacedMainlineMove.classification].textClass
                            }`}
                          >
                            {CLASSIFICATION_META[replacedMainlineMove.classification].label}
                          </span>
                          , eval{' '}
                          <strong className="font-mono text-slate-100">
                            {formatEngineScore(replacedMainlineMove.evalAfter)}
                          </strong>
                          )
                        </span>
                      </div>
                    )}

                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-2 text-xs">
                    <p className="text-slate-200 leading-relaxed">
                      {activeVariationStep.deterministicCoach}
                    </p>
                  </div>

                  {/* Engine Next-Move Directions for the What-If Branch */}
                  <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/30 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-emerald-300 inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                        Arah Lanjutan Engine (Giliran{' '}
                        {displayedChessInfo.turn === 'w' ? 'Putih' : 'Hitam'})
                      </span>
                      {activeVariationStep.nextDepth !== null && activeVariationStep.nextDepth > 0 && (
                        <span className="font-mono text-[10px] text-slate-400">
                          Depth {activeVariationStep.nextDepth}
                        </span>
                      )}
                    </div>

                    {!activeVariationStep.analyzed ? (
                      <div className="flex items-center gap-2 text-xs text-slate-300 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        Stockfish sedang menghitung balasan & lanjutan terbaik...
                      </div>
                    ) : displayedChessInfo.isGameOver ? (
                      <p className="text-xs text-amber-200">
                        Posisi di cabang ini sudah berakhir (skakmat atau remis).
                      </p>
                    ) : activeVariationStep.nextLines.length > 0 ? (
                      <div className="space-y-1.5 font-mono text-xs">
                        {activeVariationStep.nextLines.map((line) => (
                          <div
                            key={line.multipv}
                            className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 ${
                              line.multipv === 1
                                ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-100'
                                : 'ui-surface-deep border-slate-800 text-slate-300'
                            }`}
                          >
                            <div className="min-w-0 truncate">
                              <span className="text-slate-400 mr-1.5">#{line.multipv}</span>
                              <strong
                                className={
                                  line.multipv === 1 ? 'text-emerald-300' : 'text-sky-300'
                                }
                              >
                                {line.pvSan[0] ?? '-'}
                              </strong>{' '}
                              <span className="text-slate-300">
                                {line.pvSan.slice(1, 5).join(' ')}
                              </span>
                            </div>
                            <div className="shrink-0 flex items-center gap-2">
                              <span className="font-bold text-white">
                                {formatEngineScore(line.score)}
                              </span>
                              {line.pvUci[0] && (
                                <button
                                  type="button"
                                  onClick={() => handlePlayVariationUci(line.pvUci[0])}
                                  className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-sans font-semibold transition-colors"
                                >
                                  Mainkan
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        Tidak ada lanjutan langkah legal pada posisi ini.
                      </p>
                    )}

                    <p className="text-[11px] text-slate-400">
                      Kamu juga bisa langsung menggeser buah lain di papan untuk melanjutkan skenario cabang ini.
                    </p>
                  </div>
                </>
              ) : !viewedMove ? (
                <div className="text-xs text-slate-400 py-3 text-center">
                  Posisi awal partai. Klik langkah di daftar notasi, tekan panah kanan (→), atau langsung geser buah di papan untuk mencoba cabang variasi (What-If).
                </div>
              ) : (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] text-slate-400">
                        Langkah ke-{viewedMove.moveNumber} ·{' '}
                        <strong className="text-slate-200">
                          {viewedMove.color === 'w'
                            ? `${whitePlayer.name} (Putih)`
                            : `${blackPlayer.name} (Hitam)`}
                        </strong>
                      </div>
                      <div className="text-lg font-extrabold font-mono text-white mt-0.5 flex items-center gap-2">
                        <span>{viewedMove.san}</span>
                        {viewedMoveIsAnalyzed ? (
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                              CLASSIFICATION_META[viewedMove.classification].borderClass
                            } ${CLASSIFICATION_META[viewedMove.classification].surfaceClass} ${
                              CLASSIFICATION_META[viewedMove.classification].textClass
                            }`}
                          >
                            {CLASSIFICATION_META[viewedMove.classification].symbol}{' '}
                            {CLASSIFICATION_META[viewedMove.classification].label}
                          </span>
                        ) : (
                          <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                            Menunggu Stockfish...
                          </span>
                        )}
                      </div>
                    </div>

                    {viewedMoveIsAnalyzed && (
                      <div className="text-right font-mono text-xs shrink-0">
                        <div className="text-slate-400 text-[10px]">Evaluasi</div>
                        <div className="text-slate-200 font-bold">
                          {formatEngineScore(viewedMove.evalBefore)} →{' '}
                          <span className="text-accent">
                            {formatEngineScore(viewedMove.evalAfter)}
                          </span>
                        </div>
                        {viewedMove.winProbLoss > 0.5 && (
                          <div className="text-[10px] text-rose-300">
                            -{viewedMove.winProbLoss.toFixed(1)}% EP
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Deterministic Stockfish Explanation */}
                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-2 text-xs">
                    <p className="text-slate-200 leading-relaxed">{viewedMove.deterministicCoach}</p>

                    {viewedMoveIsAnalyzed && viewedMove.bestLineSan.length > 0 && (
                      <div className="pt-1.5 border-t border-slate-800/80 space-y-1 font-mono text-[11px]">
                        <div className="text-emerald-300">
                          Terbaik: <span className="text-slate-200">{viewedMove.bestLineSan.join(' ')}</span>
                        </div>
                        {viewedMove.continuationSan.length > 0 && (
                          <div className="text-sky-300">
                            Balasan: <span className="text-slate-300">{viewedMove.continuationSan.join(' ')}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Gemini AI Move Critique (On Demand) */}
                  {viewedMoveIsAnalyzed && (
                    <div className="space-y-2">
                      {viewedMove.aiCoach ? (
                        <div className="rounded-xl bg-accent-soft border border-accent p-3 space-y-1.5">
                          <div className="text-[11px] font-bold text-accent-light inline-flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5" />
                            Penjelasan Pelatih Gemini
                          </div>
                          <p className="text-xs text-slate-100 leading-relaxed whitespace-pre-line">
                            {viewedMove.aiCoach}
                          </p>
                        </div>
                      ) : viewedMove.aiLoading ? (
                        <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 flex items-center gap-2 text-xs text-slate-300">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                          Meminta penjelasan Gemini untuk {viewedMove.san}...
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleAskGeminiMove(viewedMove)}
                          className="w-full px-3 py-2 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                        >
                          {geminiApiKey.trim() ? (
                            <>
                              <Sparkles className="w-3.5 h-3.5" />
                              Jelaskan Langkah {viewedMove.san} dengan Gemini AI
                            </>
                          ) : (
                            <>
                              <Settings className="w-3.5 h-3.5" />
                              Pasang API Key Gemini untuk Penjelasan AI
                            </>
                          )}
                        </button>
                      )}
                      {viewedMove.aiError && (
                        <p className="text-[11px] text-rose-300">{viewedMove.aiError}</p>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Quick Position Q&A */}
              <div className="pt-2 border-t border-slate-800 space-y-2">
                {qaMessages.length > 0 && (
                  <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                    {qaMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-xl px-3 py-2 text-xs leading-relaxed whitespace-pre-line ${
                          msg.role === 'user'
                            ? 'bg-slate-800 text-slate-100 ml-6'
                            : 'ui-surface-deep border border-slate-800 text-slate-200 mr-4'
                        }`}
                      >
                        {msg.content}
                      </div>
                    ))}
                  </div>
                )}
                <form onSubmit={(e) => void handleAskPositionQuestion(e)} className="flex gap-1.5">
                  <input
                    type="text"
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    disabled={qaLoading}
                    placeholder="Tanya posisi ini (mis. kenapa langkah ini blunder?)"
                    className="flex-1 rounded-xl ui-surface-deep border border-slate-700 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={qaLoading || !qaInput.trim()}
                    className="px-3 py-2 rounded-xl btn-accent disabled:opacity-40"
                    title="Kirim pertanyaan"
                  >
                    {qaLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                  </button>
                </form>
              </div>
            </div>

            {/* Dual-Player Move List Sheet */}
            <div className="ui-surface border rounded-2xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-1 ui-surface-deep">
                <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-accent" />
                  Notasi Kedua Pemain ({moves.length} ply)
                </span>
                <span className="text-[11px] text-slate-400">
                  Klik langkah · Geser buah untuk cabang What-If
                </span>
              </div>

              <div className="max-h-[420px] overflow-y-auto p-2">
                <div className="space-y-0.5 font-mono text-xs">
                  {/* Optional variation branching from start position (ply 0) */}
                  {branchesByAnchor[0] && branchesByAnchor[0].length > 0 && (
                    <div
                      data-variation-row="0"
                      className="rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1.5 mb-1 flex flex-wrap items-center justify-between gap-1.5"
                    >
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-[10px] font-sans font-bold text-cyan-300 inline-flex items-center gap-1 mr-1">
                          <GitBranch className="w-3 h-3" />
                          Cabang:
                        </span>
                        {branchesByAnchor[0].map((step, idx) => {
                          const isCurrent =
                            activeBranch?.anchorPly === 0 && activeBranch.cursor === idx + 1;
                          return (
                            <button
                              key={`${step.index}-${step.uci}`}
                              type="button"
                              onClick={() => {
                                setAutoPlaying(false);
                                setViewPly(0);
                                setActiveBranch({ anchorPly: 0, cursor: idx + 1 });
                              }}
                              className={`px-1.5 py-0.5 rounded text-[11px] inline-flex items-center gap-1 transition-colors ${
                                isCurrent
                                  ? 'bg-cyan-500 text-slate-950 font-bold'
                                  : 'bg-slate-900/70 text-cyan-100 hover:bg-slate-800'
                              }`}
                            >
                              <span>{formatVariationMoveLabel(step, idx === 0)}</span>
                              {step.analyzed && step.classification && (
                                <span
                                  className={
                                    isCurrent
                                      ? 'text-slate-950 font-extrabold'
                                      : `font-extrabold ${CLASSIFICATION_META[step.classification].textClass}`
                                  }
                                >
                                  {CLASSIFICATION_META[step.classification].symbol}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteBranch(0)}
                        title="Hapus cabang ini"
                        className="p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {moveRows.map((row) => {
                    const branchAfterWhite = row.white ? branchesByAnchor[row.white.ply] : undefined;
                    const branchAfterBlack = row.black ? branchesByAnchor[row.black.ply] : undefined;

                    const renderBranchSubRow = (anchorPly: number, steps: VariationStep[]) => (
                      <div
                        key={`branch-${anchorPly}`}
                        data-variation-row={anchorPly}
                        className="ml-4 my-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5"
                      >
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-[10px] font-sans font-bold text-cyan-300 inline-flex items-center gap-1 mr-1">
                            <GitBranch className="w-3 h-3" />
                            Cabang:
                          </span>
                          {steps.map((step, idx) => {
                            const isCurrent =
                              activeBranch?.anchorPly === anchorPly &&
                              activeBranch.cursor === idx + 1;
                            return (
                              <button
                                key={`${step.index}-${step.uci}`}
                                type="button"
                                onClick={() => {
                                  setAutoPlaying(false);
                                  setViewPly(anchorPly);
                                  setActiveBranch({ anchorPly, cursor: idx + 1 });
                                }}
                                className={`px-1.5 py-0.5 rounded text-[11px] inline-flex items-center gap-1 transition-colors ${
                                  isCurrent
                                    ? 'bg-cyan-500 text-slate-950 font-bold'
                                    : 'bg-slate-900/70 text-cyan-100 hover:bg-slate-800'
                                }`}
                              >
                                <span>{formatVariationMoveLabel(step, idx === 0)}</span>
                                {step.analyzed && step.classification && (
                                  <span
                                    className={
                                      isCurrent
                                        ? 'text-slate-950 font-extrabold'
                                        : `font-extrabold ${CLASSIFICATION_META[step.classification].textClass}`
                                    }
                                  >
                                    {CLASSIFICATION_META[step.classification].symbol}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteBranch(anchorPly)}
                          title="Hapus cabang ini"
                          className="p-0.5 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-800"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );

                    return (
                      <React.Fragment key={row.moveNumber}>
                        <div className="grid grid-cols-12 items-center rounded-lg px-2 py-1 hover:bg-slate-800/40">
                          <span className="col-span-2 text-slate-500">{row.moveNumber}.</span>

                          {row.white ? (
                            <button
                              type="button"
                              onClick={() => jumpToMainlinePly(row.white!.ply)}
                              className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                                !activeBranch && viewPly === row.white.ply
                                  ? 'bg-accent-soft text-white font-bold'
                                  : 'text-slate-200 hover:bg-slate-800'
                              }`}
                            >
                              <span>{row.white.san}</span>
                              {row.white.ply <= analyzedCount && (
                                <span
                                  className={`text-[10px] font-extrabold ${
                                    CLASSIFICATION_META[row.white.classification].textClass
                                  }`}
                                >
                                  {CLASSIFICATION_META[row.white.classification].symbol}
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="col-span-5" />
                          )}

                          {row.black ? (
                            <button
                              type="button"
                              onClick={() => jumpToMainlinePly(row.black!.ply)}
                              className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                                !activeBranch && viewPly === row.black.ply
                                  ? 'bg-accent-soft text-white font-bold'
                                  : 'text-slate-200 hover:bg-slate-800'
                              }`}
                            >
                              <span>{row.black.san}</span>
                              {row.black.ply <= analyzedCount && (
                                <span
                                  className={`text-[10px] font-extrabold ${
                                    CLASSIFICATION_META[row.black.classification].textClass
                                  }`}
                                >
                                  {CLASSIFICATION_META[row.black.classification].symbol}
                                </span>
                              )}
                            </button>
                          ) : (
                            <span className="col-span-5" />
                          )}
                        </div>
                        {branchAfterWhite &&
                          branchAfterWhite.length > 0 &&
                          renderBranchSubRow(row.white!.ply, branchAfterWhite)}
                        {branchAfterBlack &&
                          branchAfterBlack.length > 0 &&
                          renderBranchSubRow(row.black!.ply, branchAfterBlack)}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
