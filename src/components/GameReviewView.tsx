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
  Cpu,
  ExternalLink,
  Eye,
  EyeOff,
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
} from '../types/chess';
import type { LocalGameReviewAccuracy, ScoutedGame } from '../types/scouting';
import {
  CLASSIFICATION_META,
  PIECE_NAMES_ID,
  formatEngineScore,
} from '../utils/chessHelpers';
import { computeMaterialSummary } from '../utils/material';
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
    const localMoves: MoveRecord[] = [...parsed.provisionalMoves];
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
      if (err instanceof Error && err.message === 'REVIEW_ABORTED') {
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
    setLoadingPgn(true);
    setPgnError(null);
    setAnalysisError(null);
    setAnalysisAborted(false);
    setAnalyzedCount(0);
    setAutoPlaying(false);
    setQaMessages([]);
    setBestHintAnalysis(null);
    setBestHintError(null);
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

  // Auto-start progressive deep Stockfish review once PGN is parsed and engine is ready
  useEffect(() => {
    if (!loadingPgn && !pgnError && engineReady && parsedRef.current) {
      void startEngineAnalysis();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [loadingPgn, pgnError, engineReady, startEngineAnalysis]);

  // Keyboard navigation (Left / Right / Home / End)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setAutoPlaying(false);
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setAutoPlaying(false);
        setViewPly((p) => Math.min(movesRef.current.length, p + 1));
      } else if (e.key === 'Home') {
        e.preventDefault();
        setAutoPlaying(false);
        setViewPly(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        setAutoPlaying(false);
        setViewPly(movesRef.current.length);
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
  const displayedFen = viewPly === 0 ? startFen : viewedMove?.fenAfter ?? startFen;

  const materialSummary = useMemo(
    () =>
      computeMaterialSummary({
        currentFen: displayedFen,
        startFen,
        uciMoves: moves.slice(0, viewPly).map((m) => m.uci),
      }),
    [displayedFen, startFen, moves, viewPly]
  );
  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;

  // Keep displayedFenRef synced and continuously auto-compute Top 3 best moves while toggle is ON
  useEffect(() => {
    displayedFenRef.current = displayedFen;
    const reqNonce = ++bestHintNonceRef.current;

    if (!bestHintVisible || !engineReady || loadingPgn || Boolean(pgnError)) {
      setBestHintLoading(false);
      setBestHintError(null);
      return;
    }

    const checkChess = new Chess(displayedFen);
    if (checkChess.isGameOver()) {
      setBestHintAnalysis(null);
      setBestHintLoading(false);
      setBestHintError('Posisi ini sudah berakhir (skakmat atau remis), tidak ada langkah legal.');
      return;
    }

    const targetFen = displayedFen;
    const cached = bestHintCacheRef.current.get(targetFen);
    if (cached) {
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
    if (viewPly === 0) return { cp: 20, mate: null };
    if (viewedMove && viewedMoveIsAnalyzed) {
      return viewedMove.evalAfter;
    }
    return { cp: 0, mate: null };
  }, [bestHintVisible, bestHintAnalysis, displayedFen, viewPly, viewedMove, viewedMoveIsAnalyzed]);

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
  }, [bestHintVisible, bestHintAnalysis, displayedFen, showBestArrow, viewedMove, viewedMoveIsAnalyzed]);

  const boardMoveBadge = useMemo(() => {
    if (!viewedMove || !viewedMoveIsAnalyzed) return null;
    return {
      square: viewedMove.to,
      classification: viewedMove.classification,
    };
  }, [viewedMove, viewedMoveIsAnalyzed]);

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
    for (let i = 0; i < moves.length; i += 2) {
      rows.push({
        moveNumber: Math.floor(i / 2) + 1,
        white: moves[i],
        black: moves[i + 1],
      });
    }
    return rows;
  }, [moves]);

  const handleAskGeminiMove = async (record: MoveRecord) => {
    if (!geminiApiKey.trim()) {
      onOpenSettings();
      return;
    }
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
      setMoves((prev) =>
        prev.map((m) =>
          m.ply === record.ply
            ? { ...m, aiCoach: text, aiLoading: false, aiError: undefined }
            : m
        )
      );
    } catch (err) {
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
      setQaLoading(false);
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
              </div>
            </div>
          </div>

          {/* Deep review badge + Stop / Re-run */}
          <div className="flex flex-wrap items-center gap-2">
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

            {/* EvalBar + ChessBoard */}
            <div className="flex items-stretch gap-2.5 max-w-[600px] mx-auto lg:mx-0">
              <div className="shrink-0">
                <EvalBar
                  score={evalBarScore}
                  orientation={orientation}
                  hidden={false}
                  isAnalyzing={isAnalyzing && !viewedMoveIsAnalyzed && viewPly > 0}
                />
              </div>
              <div className="flex-1 min-w-0">
                <ChessBoard
                  fen={displayedFen}
                  orientation={orientation}
                  interactive={false}
                  lastMove={viewedMove ? { from: viewedMove.from, to: viewedMove.to } : null}
                  moveBadge={boardMoveBadge}
                  arrows={boardArrows}
                  theme={boardTheme}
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
                  onClick={() => {
                    setAutoPlaying(false);
                    setViewPly(0);
                  }}
                  disabled={viewPly === 0}
                  title="Awal partai (Home)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronFirst className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoPlaying(false);
                    setViewPly((p) => Math.max(0, p - 1));
                  }}
                  disabled={viewPly === 0}
                  title="Langkah sebelumnya (←)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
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
                    setViewPly((p) => Math.min(moves.length, p + 1));
                  }}
                  disabled={viewPly >= moves.length}
                  title="Langkah berikutnya (→)"
                  className="p-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-slate-200"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAutoPlaying(false);
                    setViewPly(moves.length);
                  }}
                  disabled={viewPly >= moves.length}
                  title="Akhir partai (End)"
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
                    {new Chess(displayedFen).turn() === 'w' ? 'Putih' : 'Hitam'})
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
                        className={`rounded-lg px-2.5 py-1.5 border flex items-baseline justify-between gap-3 ${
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
                        <span className="shrink-0 font-bold text-white">
                          {formatEngineScore(line.score)}
                        </span>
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
                onSelectPly={(ply) => {
                  setAutoPlaying(false);
                  setViewPly(ply);
                }}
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
                          onClick={() => {
                            setAutoPlaying(false);
                            setViewPly(m.ply);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-mono inline-flex items-center gap-1 transition-colors ${
                            viewPly === m.ply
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
            {/* Selected Move Review Panel */}
            <div className="ui-surface border rounded-2xl p-4 space-y-3">
              {!viewedMove ? (
                <div className="text-xs text-slate-400 py-3 text-center">
                  Posisi awal partai. Klik salah satu langkah di daftar notasi atau tekan panah kanan (→) untuk meninjau evaluasi tiap langkah Putih dan Hitam.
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
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between ui-surface-deep">
                <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-accent" />
                  Notasi Kedua Pemain ({moves.length} ply)
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Klik langkah untuk meninjau
                </span>
              </div>

              <div className="max-h-[420px] overflow-y-auto p-2">
                <div className="space-y-0.5 font-mono text-xs">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-12 items-center rounded-lg px-2 py-1 hover:bg-slate-800/40"
                    >
                      <span className="col-span-2 text-slate-500">{row.moveNumber}.</span>

                      {row.white ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAutoPlaying(false);
                            setViewPly(row.white!.ply);
                          }}
                          className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                            viewPly === row.white.ply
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
                          onClick={() => {
                            setAutoPlaying(false);
                            setViewPly(row.black!.ply);
                          }}
                          className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                            viewPly === row.black.ply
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
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
