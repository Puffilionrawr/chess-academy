import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  EyeOff,
  Flag,
  GraduationCap,
  History,
  Lightbulb,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings,
  Swords,
  Undo2,
} from 'lucide-react';
import { ACADEMY_LESSONS } from './data/curriculum';
import { detectOpening, isMoveInOpeningBook } from './data/openings';
import {
  askPositionQuestionWithGemini,
  explainMoveWithGemini,
} from './services/geminiCoach';
import { stockfishService } from './services/stockfishEngine';
import {
  buildDeterministicCoachText,
  extractTacticalFacts,
  findHangingPieces,
} from './services/tacticalAnalyzer';
import type {
  AppSettings,
  BoardArrow,
  CoachChatMessage,
  DifficultyPreset,
  EngineAnalysis,
  EngineScore,
  MoveClassification,
  MoveRecord,
  PieceColor,
  PieceType,
  SavedGameSummary,
} from './types/chess';
import {
  CLASSIFICATION_META,
  DIFFICULTY_PRESETS,
  PIECE_NAMES_ID,
  classifyMove,
  computeAverageAccuracy,
  formatEngineScore,
  playBoardSound,
  scoreToSideCp,
  scoreToSideWinPct,
} from './utils/chessHelpers';
import {
  type AcademyProgress,
  deleteSavedGame,
  loadAcademyProgress,
  loadSavedGames,
  loadSettings,
  saveAcademyProgress,
  saveGameSummary,
  saveSettings,
} from './utils/storage';
import { AcademyView } from './components/AcademyView';
import { AdvantageChart } from './components/AdvantageChart';
import { ChessBoard } from './components/ChessBoard';
import { CoachPanel } from './components/CoachPanel';
import { EvalBar } from './components/EvalBar';
import { ReviewHistoryView } from './components/ReviewHistoryView';
import { SettingsModal } from './components/SettingsModal';

const START_FEN = new Chess().fen();

type NavTab = 'play' | 'academy' | 'history';

function emptyClassificationCounts(): Record<MoveClassification, number> {
  return {
    book: 0,
    brilliant: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

function getGameOverInfo(chess: Chess, playerColor: PieceColor): {
  over: boolean;
  result: SavedGameSummary['result'];
  reason: string;
} {
  if (!chess.isGameOver()) {
    return { over: false, result: 'unfinished', reason: '' };
  }
  if (chess.isCheckmate()) {
    const winner: PieceColor = chess.turn() === 'w' ? 'b' : 'w';
    const playerWon = winner === playerColor;
    return {
      over: true,
      result: playerWon ? 'win' : 'loss',
      reason: playerWon ? 'Skakmat! Kamu memenangkan partai.' : 'Skakmat oleh Stockfish.',
    };
  }
  if (chess.isStalemate()) {
    return { over: true, result: 'draw', reason: 'Remis karena Pat (Stalemate).' };
  }
  if (chess.isThreefoldRepetition()) {
    return { over: true, result: 'draw', reason: 'Remis karena pengulangan posisi 3 kali.' };
  }
  if (chess.isInsufficientMaterial()) {
    return { over: true, result: 'draw', reason: 'Remis karena materi tidak mencukupi untuk skakmat.' };
  }
  return { over: true, result: 'draw', reason: 'Remis (aturan 50 langkah / posisi seri).' };
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('play');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedGames, setSavedGames] = useState<SavedGameSummary[]>(() => loadSavedGames());
  const [academyProgress, setAcademyProgress] = useState<AcademyProgress>(() => loadAcademyProgress());

  // Engine readiness
  const [engineStatus, setEngineStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [engineError, setEngineError] = useState<string | null>(null);

  // Active game setup
  const [difficulty, setDifficulty] = useState<DifficultyPreset>(DIFFICULTY_PRESETS[2]); // Klub 1450 default
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [boardOrientation, setBoardOrientation] = useState<PieceColor>('w');

  // Game state
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [viewPly, setViewPly] = useState<number>(0); // 0 = startpos, N = after moves[N-1]
  const [focusedMovePly, setFocusedMovePly] = useState<number | null>(null);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [liveAnalysis, setLiveAnalysis] = useState<EngineAnalysis | null>(null);
  const [showHintArrow, setShowHintArrow] = useState(false);

  // Post-game / Review state
  const [gameOverState, setGameOverState] = useState<{
    result: SavedGameSummary['result'];
    reason: string;
  } | null>(null);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewMetaLabel, setReviewMetaLabel] = useState<string | null>(null);

  // Coach Q&A chat
  const [chatMessages, setChatMessages] = useState<CoachChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  // Refs to prevent stale async callbacks across New Game / Undo / Review
  const sessionNonceRef = useRef<number>(1);
  const preMoveAnalysisCacheRef = useRef<Map<string, EngineAnalysis>>(new Map());
  const movesRef = useRef<MoveRecord[]>([]);
  const settingsRef = useRef<AppSettings>(settings);
  const currentGameIdRef = useRef<string>(`game-${Date.now()}`);

  useEffect(() => {
    movesRef.current = moves;
  }, [moves]);

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  // Initialize Stockfish WebAssembly workers on mount
  useEffect(() => {
    let active = true;
    stockfishService
      .ensureReady()
      .then(async () => {
        if (!active) return;
        setEngineStatus('ready');
        // Pre-analyze initial starting position
        setIsAnalyzing(true);
        try {
          const initial = await stockfishService.analyzePosition(START_FEN, {
            depth: 12,
            multiPv: 3,
            moveTimeMs: 650,
          });
          if (!active) return;
          preMoveAnalysisCacheRef.current.set(START_FEN, initial);
          setLiveAnalysis(initial);
        } finally {
          if (active) setIsAnalyzing(false);
        }
      })
      .catch((err) => {
        if (!active) return;
        setEngineStatus('error');
        setEngineError(err instanceof Error ? err.message : 'Gagal memuat Stockfish WebAssembly.');
      });

    return () => {
      active = false;
    };
  }, []);

  // Keyboard navigation for moves (Left/Right arrow)
  useEffect(() => {
    if (activeTab !== 'play') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setViewPly((p) => {
          const next = Math.max(0, p - 1);
          setFocusedMovePly(next > 0 ? next : null);
          return next;
        });
      } else if (e.key === 'ArrowRight') {
        setViewPly((p) => {
          const next = Math.min(movesRef.current.length, p + 1);
          setFocusedMovePly(next > 0 ? next : null);
          return next;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  // Derived board state at `viewPly`
  const currentLiveFen = moves.length > 0 ? moves[moves.length - 1].fenAfter : START_FEN;
  const displayedFen = viewPly === 0 ? START_FEN : moves[viewPly - 1]?.fenAfter ?? currentLiveFen;
  const isViewingLatest = viewPly === moves.length;

  const displayedChess = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  const sanHistoryUpToView = useMemo(
    () => moves.slice(0, viewPly).map((m) => m.san),
    [moves, viewPly]
  );

  const detectedOpening = useMemo(
    () => detectOpening(sanHistoryUpToView),
    [sanHistoryUpToView]
  );

  // Selected move shown in CoachPanel
  const selectedCoachMove = useMemo(() => {
    if (moves.length === 0) return null;
    if (focusedMovePly !== null) {
      const found = moves.find((m) => m.ply === focusedMovePly);
      if (found) return found;
    }
    // Default to latest player move so user always sees critique of their own move
    for (let i = moves.length - 1; i >= 0; i--) {
      if (moves[i].isPlayerMove) return moves[i];
    }
    return moves[moves.length - 1];
  }, [moves, focusedMovePly]);

  // Evaluation bar score
  const evalBarScore: EngineScore = useMemo(() => {
    if (viewPly === 0) return { cp: 20, mate: null };
    const m = moves[viewPly - 1];
    if (m) return m.evalAfter;
    return liveAnalysis?.score ?? { cp: 0, mate: null };
  }, [viewPly, moves, liveAnalysis]);

  // Accuracy & breakdown for player moves
  const playerStats = useMemo(() => {
    const counts = emptyClassificationCounts();
    const losses: number[] = [];
    for (const m of moves) {
      if (!m.isPlayerMove) continue;
      counts[m.classification] = (counts[m.classification] ?? 0) + 1;
      losses.push(m.winProbLoss);
    }
    return {
      accuracy: computeAverageAccuracy(losses),
      counts,
      playerMoveCount: losses.length,
    };
  }, [moves]);

  // Persist finished/reviewed game to localStorage
  const persistGame = useCallback(
    (finalMoves: MoveRecord[], result: SavedGameSummary['result'], reason: string, pColor: PieceColor, diff: DifficultyPreset) => {
      if (finalMoves.length === 0) return;
      const counts = emptyClassificationCounts();
      const losses: number[] = [];
      for (const m of finalMoves) {
        if (!m.isPlayerMove) continue;
        counts[m.classification] = (counts[m.classification] ?? 0) + 1;
        losses.push(m.winProbLoss);
      }
      const op = detectOpening(finalMoves.map((m) => m.san));
      const summary: SavedGameSummary = {
        id: currentGameIdRef.current,
        dateIso: new Date().toISOString(),
        playerColor: pColor,
        difficultyName: diff.name,
        difficultyElo: diff.elo,
        result,
        resultReason: reason,
        openingName: op ? `${op.entry.indonesianName} (${op.entry.eco})` : 'Permainan Bebas',
        playerAccuracy: computeAverageAccuracy(losses),
        totalMoves: Math.ceil(finalMoves.length / 2),
        counts,
        moves: finalMoves,
      };
      setSavedGames(saveGameSummary(summary));
    },
    []
  );

  // Trigger Gemini explanation for a specific MoveRecord
  const requestGeminiForMove = useCallback(async (record: MoveRecord, sessionNonce?: number) => {
    const activeSettings = settingsRef.current;
    if (!activeSettings.geminiApiKey.trim()) return;

    setMoves((prev) =>
      prev.map((m) =>
        m.ply === record.ply ? { ...m, aiLoading: true, aiError: undefined } : m
      )
    );

    try {
      const text = await explainMoveWithGemini({
        apiKey: activeSettings.geminiApiKey,
        model: activeSettings.geminiModel,
        record,
      });
      if (sessionNonce !== undefined && sessionNonceRef.current !== sessionNonce) return;
      setMoves((prev) =>
        prev.map((m) =>
          m.ply === record.ply ? { ...m, aiCoach: text, aiLoading: false, aiError: undefined } : m
        )
      );
    } catch (err) {
      if (sessionNonce !== undefined && sessionNonceRef.current !== sessionNonce) return;
      const msg = err instanceof Error ? err.message : 'Gagal memuat penjelasan Gemini.';
      setMoves((prev) =>
        prev.map((m) =>
          m.ply === record.ply ? { ...m, aiLoading: false, aiError: msg } : m
        )
      );
    }
  }, []);

  // Pre-analyze a position on the Analyzer worker so hints, MultiPV, and next move eval are instant
  const preAnalyzePosition = useCallback(async (fen: string, sessionNonce: number) => {
    setIsAnalyzing(true);
    try {
      const analysis = await stockfishService.analyzePosition(fen, {
        depth: 12,
        multiPv: 3,
        moveTimeMs: 650,
      });
      if (sessionNonceRef.current !== sessionNonce) return;
      preMoveAnalysisCacheRef.current.set(fen, analysis);
      setLiveAnalysis(analysis);
    } catch {
      // Ignore transient errors on cancelled sessions
    } finally {
      if (sessionNonceRef.current === sessionNonce) {
        setIsAnalyzing(false);
      }
    }
  }, []);

  // Run Stockfish opponent move for a given FEN
  const playBotTurn = useCallback(
    async (fenForBot: string, currentMovesSnapshot: MoveRecord[], activeDiff: DifficultyPreset, pColor: PieceColor, sessionNonce: number) => {
      setIsBotThinking(true);
      const startedAt = Date.now();

      try {
        const botUci = await stockfishService.pickOpponentMove(fenForBot, activeDiff);
        if (sessionNonceRef.current !== sessionNonce) return;
        if (!botUci) {
          setIsBotThinking(false);
          return;
        }

        // Ensure subtle natural pacing (~320ms minimum) so move isn't jarring
        const elapsed = Date.now() - startedAt;
        if (elapsed < 320) {
          await new Promise((r) => window.setTimeout(r, 320 - elapsed));
          if (sessionNonceRef.current !== sessionNonce) return;
        }

        const chess = new Chess(fenForBot);
        const from = botUci.slice(0, 2);
        const to = botUci.slice(2, 4);
        const promotion = botUci.length >= 5 ? (botUci[4] as PieceType) : undefined;
        const botMove = chess.move({ from, to, promotion });
        if (!botMove) {
          setIsBotThinking(false);
          return;
        }

        const fenAfterBot = chess.fen();
        const botPly = currentMovesSnapshot.length + 1;
        const moveNumber = Math.ceil(botPly / 2);
        const botColor: PieceColor = pColor === 'w' ? 'b' : 'w';
        const sanHistory = [...currentMovesSnapshot.map((m) => m.san), botMove.san];

        // Estimate quick post-bot eval using pre-analysis next
        const prevEval =
          currentMovesSnapshot.length > 0
            ? currentMovesSnapshot[currentMovesSnapshot.length - 1].evalAfter
            : { cp: 20, mate: null };

        const facts = extractTacticalFacts({
          fenBefore: fenForBot,
          fenAfter: fenAfterBot,
          moveSan: botMove.san,
          moveUci: botUci,
          movingColor: botColor,
          ply: botPly,
          sanHistoryIncludingCurrent: sanHistory,
          previousPieceMovesInOpening: [],
          evalBefore: prevEval,
          evalAfter: prevEval,
          bestMoveSan: botMove.san,
        });

        const botRecord: MoveRecord = {
          ply: botPly,
          moveNumber,
          color: botColor,
          san: botMove.san,
          uci: botUci,
          from: botMove.from,
          to: botMove.to,
          fenBefore: fenForBot,
          fenAfter: fenAfterBot,
          isPlayerMove: false,
          evalBefore: prevEval,
          evalAfter: prevEval,
          bestMoveUci: botUci,
          bestMoveSan: botMove.san,
          bestLineSan: [botMove.san],
          continuationSan: [],
          winProbLoss: 0,
          cpLoss: 0,
          classification: isMoveInOpeningBook(sanHistory) ? 'book' : 'good',
          facts,
          deterministicCoach: `Stockfish (${activeDiff.name}) merespons dengan ${botMove.san}.`,
        };

        if (settingsRef.current.soundEnabled) {
          if (chess.isCheck()) playBoardSound('check');
          else if (botMove.san === 'O-O' || botMove.san === 'O-O-O') playBoardSound('castle');
          else if (botMove.captured) playBoardSound('capture');
          else playBoardSound('move');
        }

        setMoves((prev) => {
          const updated = [...prev, botRecord];
          return updated;
        });
        setViewPly(botPly);
        setIsBotThinking(false);

        const over = getGameOverInfo(chess, pColor);
        if (over.over) {
          setGameOverState({ result: over.result, reason: over.reason });
          setIsReviewMode(true);
          // Persist after state settles
          window.setTimeout(() => {
            persistGame(movesRef.current, over.result, over.reason, pColor, activeDiff);
          }, 500);
          return;
        }

        // Kick off MultiPV-3 pre-analysis for the player's upcoming turn and update botRecord's evalAfter
        setIsAnalyzing(true);
        const postBotAnalysis = await stockfishService.analyzePosition(fenAfterBot, {
          depth: 12,
          multiPv: 3,
          moveTimeMs: 650,
        });
        if (sessionNonceRef.current !== sessionNonce) return;
        preMoveAnalysisCacheRef.current.set(fenAfterBot, postBotAnalysis);
        setLiveAnalysis(postBotAnalysis);
        setMoves((prev) =>
          prev.map((m) =>
            m.ply === botPly
              ? {
                  ...m,
                  evalAfter: postBotAnalysis.score,
                  continuationSan: postBotAnalysis.lines[0]?.pvSan ?? [],
                }
              : m
          )
        );
        setIsAnalyzing(false);
      } catch {
        if (sessionNonceRef.current === sessionNonce) {
          setIsBotThinking(false);
          setIsAnalyzing(false);
        }
      }
    },
    [persistGame]
  );

  // Start a brand-new game
  const startNewGame = useCallback(
    async (customColor?: PieceColor, customDiff?: DifficultyPreset) => {
      const nextColor = customColor ?? playerColor;
      const nextDiff = customDiff ?? difficulty;

      sessionNonceRef.current += 1;
      const nonce = sessionNonceRef.current;
      currentGameIdRef.current = `game-${Date.now()}`;

      setPlayerColor(nextColor);
      setDifficulty(nextDiff);
      setBoardOrientation(nextColor);
      setMoves([]);
      setViewPly(0);
      setFocusedMovePly(null);
      setGameOverState(null);
      setIsReviewMode(false);
      setReviewMetaLabel(null);
      setShowHintArrow(false);
      setChatMessages([]);
      setIsBotThinking(false);
      preMoveAnalysisCacheRef.current.clear();

      await stockfishService.newGame();
      if (sessionNonceRef.current !== nonce) return;

      if (nextColor === 'b') {
        // Stockfish plays White first
        void playBotTurn(START_FEN, [], nextDiff, nextColor, nonce);
      } else {
        void preAnalyzePosition(START_FEN, nonce);
      }
    },
    [playerColor, difficulty, playBotTurn, preAnalyzePosition]
  );

  // Handle player move on the chessboard
  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (engineStatus !== 'ready' || isBotThinking || gameOverState || isReviewMode || !isViewingLatest) {
        return false;
      }

      const fenBefore = currentLiveFen;
      const chess = new Chess(fenBefore);
      if (chess.turn() !== playerColor) return false;

      const moveResult = chess.move({ from, to, promotion });
      if (!moveResult) return false;

      const fenAfter = chess.fen();
      const playedUci = `${from}${to}${promotion ?? ''}`;
      const currentSnapshot = movesRef.current;
      const playerPly = currentSnapshot.length + 1;
      const moveNumber = Math.ceil(playerPly / 2);
      const sanHistory = [...currentSnapshot.map((m) => m.san), moveResult.san];
      const nonce = sessionNonceRef.current;

      setShowHintArrow(false);

      if (settingsRef.current.soundEnabled) {
        if (chess.isCheck()) playBoardSound('check');
        else if (moveResult.san === 'O-O' || moveResult.san === 'O-O-O') playBoardSound('castle');
        else if (moveResult.captured) playBoardSound('capture');
        else playBoardSound('move');
      }

      const cachedBefore = preMoveAnalysisCacheRef.current.get(fenBefore) ?? null;
      const provisionalEvalBefore = cachedBefore?.score ?? (currentSnapshot[currentSnapshot.length - 1]?.evalAfter ?? { cp: 20, mate: null });

      const prevPieceTargetsInOpening = currentSnapshot
        .filter((m) => m.color === playerColor && m.ply <= 16)
        .map((m) => m.to);

      const provisionalFacts = extractTacticalFacts({
        fenBefore,
        fenAfter,
        moveSan: moveResult.san,
        moveUci: playedUci,
        movingColor: playerColor,
        ply: playerPly,
        sanHistoryIncludingCurrent: sanHistory,
        previousPieceMovesInOpening: prevPieceTargetsInOpening,
        evalBefore: provisionalEvalBefore,
        evalAfter: provisionalEvalBefore,
        bestMoveSan: cachedBefore?.bestMoveSan ?? null,
      });

      const provisionalRecord: MoveRecord = {
        ply: playerPly,
        moveNumber,
        color: playerColor,
        san: moveResult.san,
        uci: playedUci,
        from: moveResult.from,
        to: moveResult.to,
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
        classification: isMoveInOpeningBook(sanHistory) ? 'book' : 'good',
        facts: provisionalFacts,
        deterministicCoach: 'Stockfish sedang menghitung akurasi langkah ini...',
      };

      const nextSnapshot = [...currentSnapshot, provisionalRecord];
      setMoves(nextSnapshot);
      setViewPly(playerPly);
      setFocusedMovePly(playerPly);

      const over = getGameOverInfo(chess, playerColor);

      // Async evaluation of player's move on Analyzer Worker
      (async () => {
        setIsAnalyzing(true);
        try {
          let beforeAnalysis = cachedBefore;
          if (!beforeAnalysis) {
            beforeAnalysis = await stockfishService.analyzePosition(fenBefore, {
              depth: 12,
              multiPv: 1,
              moveTimeMs: 500,
            });
            if (sessionNonceRef.current !== nonce) return;
            preMoveAnalysisCacheRef.current.set(fenBefore, beforeAnalysis);
          }

          let afterAnalysis: EngineAnalysis;
          if (chess.isCheckmate()) {
            afterAnalysis = {
              fen: fenAfter,
              depth: 0,
              bestMoveUci: null,
              bestMoveSan: null,
              score: { cp: null, mate: playerColor === 'w' ? 0 : -0 },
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
              multiPv: 1,
              moveTimeMs: 550,
            });
          }
          if (sessionNonceRef.current !== nonce) return;

          const evalBefore = beforeAnalysis.score;
          const evalAfter = chess.isCheckmate()
            ? { cp: null, mate: playerColor === 'w' ? 1 : -1 }
            : afterAnalysis.score;

          const winBefore = scoreToSideWinPct(evalBefore, playerColor);
          const winAfter = chess.isCheckmate() ? 100 : scoreToSideWinPct(evalAfter, playerColor);
          const winProbLoss = Math.max(0, winBefore - winAfter);

          const cpBefore = scoreToSideCp(evalBefore, playerColor);
          const cpAfter = chess.isCheckmate() ? 10000 : scoreToSideCp(evalAfter, playerColor);
          const cpLoss = Math.max(0, cpBefore - cpAfter);

          const inBook = isMoveInOpeningBook(sanHistory);
          const facts = extractTacticalFacts({
            fenBefore,
            fenAfter,
            moveSan: moveResult.san,
            moveUci: playedUci,
            movingColor: playerColor,
            ply: playerPly,
            sanHistoryIncludingCurrent: sanHistory,
            previousPieceMovesInOpening: prevPieceTargetsInOpening,
            evalBefore,
            evalAfter,
            bestMoveSan: beforeAnalysis.bestMoveSan,
          });

          const isPotentialSacrifice =
            facts.playerHangingPiecesAfter.some((h) => h.square === to && h.value >= 3) &&
            winProbLoss <= 1.5;

          const classification = chess.isCheckmate()
            ? 'best'
            : classifyMove({
                playedUci,
                bestMoveUci: beforeAnalysis.bestMoveUci,
                winProbLoss,
                cpLoss,
                inBook,
                isSacrifice: isPotentialSacrifice,
                evalAfterSideCp: cpAfter,
              });

          const bestLineSan = beforeAnalysis.lines[0]?.pvSan ?? (beforeAnalysis.bestMoveSan ? [beforeAnalysis.bestMoveSan] : []);
          const continuationSan = afterAnalysis.lines[0]?.pvSan ?? [];

          const deterministicCoach = buildDeterministicCoachText({
            san: moveResult.san,
            classification,
            evalBefore,
            evalAfter,
            bestMoveSan: beforeAnalysis.bestMoveSan,
            bestLineSan,
            continuationSan,
            facts,
            cpLoss,
          });

          const finalizedRecord: MoveRecord = {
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
          };

          setMoves((prev) => prev.map((m) => (m.ply === playerPly ? finalizedRecord : m)));

          if (over.over) {
            setGameOverState({ result: over.result, reason: over.reason });
            setIsReviewMode(true);
            window.setTimeout(() => {
              persistGame(movesRef.current, over.result, over.reason, playerColor, difficulty);
            }, 250);
          }

          // Automatically enrich with Gemini when in realtime mode + API key set + auto enabled
          const curSettings = settingsRef.current;
          if (
            curSettings.coachMode === 'realtime' &&
            curSettings.geminiApiKey.trim() &&
            curSettings.autoAskGeminiOnMove
          ) {
            void requestGeminiForMove(finalizedRecord, nonce);
          }
        } finally {
          if (sessionNonceRef.current === nonce) {
            setIsAnalyzing(false);
          }
        }
      })();

      // In parallel, let Opponent Worker play its response if game is not over
      if (!over.over) {
        void playBotTurn(fenAfter, nextSnapshot, difficulty, playerColor, nonce);
      }

      return true;
    },
    [
      engineStatus,
      isBotThinking,
      gameOverState,
      isReviewMode,
      isViewingLatest,
      currentLiveFen,
      playerColor,
      difficulty,
      playBotTurn,
      persistGame,
      requestGeminiForMove,
    ]
  );

  // Undo last player turn (only allowed in realtime mode while active)
  const handleUndo = () => {
    if (moves.length === 0 || isReviewMode || settings.coachMode === 'exam') return;
    sessionNonceRef.current += 1;
    const nonce = sessionNonceRef.current;
    setIsBotThinking(false);
    setShowHintArrow(false);

    // Pop back to player's turn
    const nextMoves = [...moves];
    if (nextMoves.length > 0 && !nextMoves[nextMoves.length - 1].isPlayerMove) {
      nextMoves.pop();
    }
    if (nextMoves.length > 0 && nextMoves[nextMoves.length - 1].isPlayerMove) {
      nextMoves.pop();
    }

    setMoves(nextMoves);
    setViewPly(nextMoves.length);
    setFocusedMovePly(nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].ply : null);
    setGameOverState(null);

    const nextFen = nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].fenAfter : START_FEN;
    void preAnalyzePosition(nextFen, nonce);
  };

  // End game early & jump directly to Post-Game Review
  const handleEndAndReview = () => {
    if (moves.length === 0) return;
    sessionNonceRef.current += 1;
    setIsBotThinking(false);
    setIsReviewMode(true);
    const finalRes = gameOverState ?? {
      result: 'unfinished' as const,
      reason: 'Diakhiri untuk Review Pasca-Pertandingan.',
    };
    setGameOverState(finalRes);
    persistGame(moves, finalRes.result, finalRes.reason, playerColor, difficulty);
  };

  // Load a saved game from History tab into full interactive Review Mode
  const handleOpenSavedReview = (game: SavedGameSummary) => {
    sessionNonceRef.current += 1;
    currentGameIdRef.current = game.id;
    setMoves(game.moves);
    setPlayerColor(game.playerColor);
    setBoardOrientation(game.playerColor);
    setViewPly(game.moves.length);
    setFocusedMovePly(game.moves.length > 0 ? game.moves[game.moves.length - 1].ply : null);
    setGameOverState({ result: game.result, reason: game.resultReason });
    setIsReviewMode(true);
    setReviewMetaLabel(`Review Partai: vs Stockfish ${game.difficultyName} (${game.difficultyElo})`);
    setChatMessages([]);
    setActiveTab('play');
    if (game.moves.length > 0) {
      void preAnalyzePosition(game.moves[game.moves.length - 1].fenAfter, sessionNonceRef.current);
    }
  };

  // Interactive Coach Q&A handler
  const handleAskCoachQuestion = async (question: string) => {
    const userMsg: CoachChatMessage = {
      id: `q-${Date.now()}`,
      role: 'user',
      content: question,
      fenAtQuestion: displayedFen,
      timestamp: Date.now(),
      source: 'deterministic',
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);

    try {
      // Ensure we have fresh MultiPV-3 analysis for the currently viewed FEN
      let analysis = preMoveAnalysisCacheRef.current.get(displayedFen) ?? null;
      if (!analysis || analysis.fen !== displayedFen) {
        analysis = await stockfishService.analyzePosition(displayedFen, {
          depth: 12,
          multiPv: 3,
          moveTimeMs: 650,
        });
        preMoveAnalysisCacheRef.current.set(displayedFen, analysis);
        setLiveAnalysis(analysis);
      }

      if (settings.geminiApiKey.trim()) {
        const answer = await askPositionQuestionWithGemini({
          apiKey: settings.geminiApiKey,
          model: settings.geminiModel,
          question,
          fen: displayedFen,
          turnColor: displayedChess.turn(),
          sanHistory: sanHistoryUpToView,
          openingName: detectedOpening ? `${detectedOpening.entry.indonesianName} (${detectedOpening.entry.eco})` : null,
          analysis,
          lastMoveRecord: selectedCoachMove,
        });
        setChatMessages((prev) => [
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
        // Offline Stockfish-grounded deterministic summary
        const chess = new Chess(displayedFen);
        const turn = chess.turn();
        const hangingSelf = findHangingPieces(chess, turn);
        const hangingOpp = findHangingPieces(chess, turn === 'w' ? 'b' : 'w');

        const linesSummary =
          analysis.lines.length > 0
            ? analysis.lines
                .slice(0, 3)
                .map((l) => `• Opsi #${l.multipv} (${formatEngineScore(l.score)}): ${l.pvSan.slice(0, 5).join(' ')}`)
                .join('\n')
            : '• Tidak ada variasi lanjutan (posisi selesai).';

        const threats: string[] = [];
        if (hangingSelf.length > 0) {
          threats.push(
            `Buah yang perlu dijaga: ${hangingSelf.map((h) => `${PIECE_NAMES_ID[h.piece]} di ${h.square}`).join(', ')}.`
          );
        }
        if (hangingOpp.length > 0) {
          threats.push(
            `Target rentan milik lawan: ${hangingOpp.map((h) => `${PIECE_NAMES_ID[h.piece]} di ${h.square}`).join(', ')}.`
          );
        }

        const offlineAnswer = [
          `Evaluasi Stockfish (giliran ${turn === 'w' ? 'Putih' : 'Hitam'}): ${formatEngineScore(analysis.score)}`,
          linesSummary,
          ...threats,
          '(Isi Gemini API Key di Pengaturan untuk penjelasan bahasa alami yang menjawab pertanyaan spesifikmu.)',
        ].join('\n');

        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: offlineAnswer,
            fenAtQuestion: displayedFen,
            timestamp: Date.now(),
            source: 'deterministic',
          },
        ]);
      }
    } catch (err) {
      setChatMessages((prev) => [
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
      setChatLoading(false);
    }
  };

  // Board arrows & move badge for currently viewed ply
  const viewedMove = viewPly > 0 ? moves[viewPly - 1] ?? null : null;
  const hideCoachVisuals = settings.coachMode === 'exam' && !isReviewMode;

  const boardArrows: BoardArrow[] = useMemo(() => {
    if (hideCoachVisuals) return [];
    const arrows: BoardArrow[] = [];

    // 1. Live Hint arrow when user clicks "Petunjuk"
    if (showHintArrow && isViewingLatest && liveAnalysis?.bestMoveUci) {
      arrows.push({
        from: liveAnalysis.bestMoveUci.slice(0, 2),
        to: liveAnalysis.bestMoveUci.slice(2, 4),
        color: 'green',
        opacity: 0.9,
      });
      return arrows;
    }

    // 2. When reviewing or viewing a suboptimal player move, draw the missed Best Move arrow!
    if (
      settings.showBestMoveArrow &&
      viewedMove &&
      viewedMove.isPlayerMove &&
      viewedMove.bestMoveUci &&
      viewedMove.bestMoveUci !== viewedMove.uci &&
      (viewedMove.classification === 'inaccuracy' ||
        viewedMove.classification === 'mistake' ||
        viewedMove.classification === 'blunder')
    ) {
      arrows.push({
        from: viewedMove.bestMoveUci.slice(0, 2),
        to: viewedMove.bestMoveUci.slice(2, 4),
        color: 'green',
        opacity: 0.85,
      });
    }

    return arrows;
  }, [hideCoachVisuals, showHintArrow, isViewingLatest, liveAnalysis, settings.showBestMoveArrow, viewedMove]);

  const boardMoveBadge = useMemo(() => {
    if (hideCoachVisuals || !viewedMove || !viewedMove.isPlayerMove) return null;
    return {
      square: viewedMove.to,
      classification: viewedMove.classification,
    };
  }, [hideCoachVisuals, viewedMove]);

  // Academy progress handlers
  const handleMarkDrillSolved = (drillId: string, lessonId: string) => {
    setAcademyProgress((prev) => {
      const nextSolved = prev.solvedDrillIds.includes(drillId)
        ? prev.solvedDrillIds
        : [...prev.solvedDrillIds, drillId];

      const lesson = ACADEMY_LESSONS.find((l) => l.id === lessonId);
      const allDrillsDone = lesson
        ? lesson.drills.every((d) => nextSolved.includes(d.id))
        : false;
      const nextCompleted =
        allDrillsDone && !prev.completedLessonIds.includes(lessonId)
          ? [...prev.completedLessonIds, lessonId]
          : prev.completedLessonIds;

      const updated: AcademyProgress = {
        solvedDrillIds: nextSolved,
        completedLessonIds: nextCompleted,
      };
      saveAcademyProgress(updated);
      return updated;
    });
  };

  const handleMarkLessonCompleted = (lessonId: string) => {
    setAcademyProgress((prev) => {
      if (prev.completedLessonIds.includes(lessonId)) return prev;
      const updated: AcademyProgress = {
        ...prev,
        completedLessonIds: [...prev.completedLessonIds, lessonId],
      };
      saveAcademyProgress(updated);
      return updated;
    });
  };

  // Group moves into pairs (White + Black) for clean algebraic move sheet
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

  const totalDrills = useMemo(
    () => ACADEMY_LESSONS.reduce((sum, l) => sum + l.drills.length, 0),
    []
  );

  // Also preview missed best move from selectedCoachMove cleanly
  const jumpToMovePly = (ply: number) => {
    setViewPly(ply);
    setFocusedMovePly(ply > 0 ? ply : null);
    setShowHintArrow(false);
    const fen = ply === 0 ? START_FEN : moves[ply - 1]?.fenAfter ?? START_FEN;
    const cached = preMoveAnalysisCacheRef.current.get(fen);
    if (cached) {
      setLiveAnalysis(cached);
    } else if (engineStatus === 'ready') {
      void preAnalyzePosition(fen, sessionNonceRef.current);
    }
  };

  const canInteractWithBoard =
    engineStatus === 'ready' &&
    !isBotThinking &&
    !gameOverState &&
    !isReviewMode &&
    isViewingLatest &&
    displayedChess.turn() === playerColor;

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100 flex flex-col">
      {/* Top Navigation Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-950/50 text-white font-black text-lg">
              ♞
            </div>
            <div className="leading-tight">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white">Karsa Catur</h1>
              <p className="text-[11px] text-slate-400 hidden sm:block">Stockfish WASM + Hybrid AI Coach</p>
            </div>
          </div>

          {/* Center Tabs */}
          <nav className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('play')}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all ${
                activeTab === 'play'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Swords className="w-4 h-4" />
              <span>Bermain</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('academy')}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all ${
                activeTab === 'academy'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <GraduationCap className="w-4 h-4" />
              <span>Akademi</span>
              <span className="hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-slate-950/60 text-emerald-300">
                {academyProgress.solvedDrillIds.length}/{totalDrills}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-3 sm:px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-all ${
                activeTab === 'history'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <History className="w-4 h-4" />
              <span className="hidden sm:inline">Riwayat</span>
              {savedGames.length > 0 && (
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-slate-950/60 text-slate-300">
                  {savedGames.length}
                </span>
              )}
            </button>
          </nav>

          {/* Right Status + Settings */}
          <div className="flex items-center gap-2">
            <div
              className={`hidden md:inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1.5 rounded-lg border ${
                engineStatus === 'ready'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : engineStatus === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-slate-900 border-slate-800 text-slate-400'
              }`}
            >
              {engineStatus === 'loading' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : engineStatus === 'ready' ? (
                <Cpu className="w-3.5 h-3.5" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5" />
              )}
              <span>
                {engineStatus === 'ready'
                  ? 'Stockfish Siap'
                  : engineStatus === 'error'
                  ? 'Engine Gagal'
                  : 'Memuat WASM...'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="relative px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">Pengaturan</span>
              <span
                title={settings.geminiApiKey.trim() ? 'Gemini API terhubung' : 'Mode offline (belum ada API Key)'}
                className={`w-2 h-2 rounded-full ${
                  settings.geminiApiKey.trim() ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-5">
        {engineError && activeTab === 'play' && (
          <div className="mb-4 rounded-xl bg-rose-500/15 border border-rose-500/40 p-3.5 text-sm text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{engineError}</span>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 1: BERMAIN & PELATIH                                              */}
        {/* ===================================================================== */}
        {activeTab === 'play' && (
          <div className="space-y-4">
            {/* Compact Game Setup & Mode Toolbar */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {/* Difficulty */}
                <div className="flex items-center gap-2">
                  <label htmlFor="difficulty-select" className="text-xs font-semibold text-slate-400">
                    Level:
                  </label>
                  <select
                    id="difficulty-select"
                    value={difficulty.id}
                    onChange={(e) => {
                      const found = DIFFICULTY_PRESETS.find((d) => d.id === e.target.value);
                      if (found) setDifficulty(found);
                    }}
                    className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-emerald-500 focus:outline-none"
                  >
                    {DIFFICULTY_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name} (~{preset.elo} Elo)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Color Picker */}
                <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => startNewGame('w', difficulty)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      playerColor === 'w' ? 'bg-slate-200 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Putih
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewGame('b', difficulty)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      playerColor === 'b' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hitam
                  </button>
                </div>

                {/* Coach Mode Switcher */}
                <div className="inline-flex rounded-lg bg-slate-950 border border-slate-800 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, coachMode: 'realtime' }))}
                    className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors ${
                      settings.coachMode === 'realtime'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Evaluasi dan penjelasan AI tampil langsung di setiap langkah"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Mode Latihan
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, coachMode: 'exam' }))}
                    className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors ${
                      settings.coachMode === 'exam'
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Sembunyikan evaluasi saat bermain, buka analisis lengkap saat Review"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    Mode Ujian
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => startNewGame(playerColor, difficulty)}
                  className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Permainan Baru
                </button>
              </div>
            </div>

            {reviewMetaLabel && (
              <div className="rounded-xl bg-sky-500/10 border border-sky-500/30 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-sky-200">
                <span className="font-semibold">{reviewMetaLabel}</span>
                <button
                  type="button"
                  onClick={() => startNewGame(playerColor, difficulty)}
                  className="font-semibold text-emerald-300 hover:text-emerald-200 underline"
                >
                  Keluar Review & Main Partai Baru
                </button>
              </div>
            )}

            {/* Main 2-column Chess + Coach Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT: Board Column */}
              <div className="lg:col-span-7 xl:col-span-7 space-y-3">
                {/* Top Player Strip (Opponent) */}
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-emerald-400">
                      <Cpu className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-white">
                        Stockfish {difficulty.name}{' '}
                        <span className="text-slate-400 font-mono text-xs">(~{difficulty.elo})</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {isBotThinking ? (
                          <span className="text-emerald-400 inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            Sedang menghitung langkah...
                          </span>
                        ) : (
                          difficulty.description
                        )}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300">
                    {playerColor === 'w' ? 'Hitam' : 'Putih'}
                  </span>
                </div>

                {/* History Inspection Notice */}
                {!isViewingLatest && (
                  <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-200">
                    <span>
                      Meninjau langkah ke-{Math.ceil(viewPly / 2)} (ply {viewPly} dari {moves.length}).
                    </span>
                    <button
                      type="button"
                      onClick={() => jumpToMovePly(moves.length)}
                      className="font-bold text-amber-300 hover:text-white underline"
                    >
                      Kembali ke posisi terkini
                    </button>
                  </div>
                )}

                {/* EvalBar + Board Row */}
                <div className="flex items-stretch gap-2.5 max-w-[600px] mx-auto lg:mx-0">
                  {settings.showEvalBar && (
                    <div className="shrink-0">
                      <EvalBar
                        score={evalBarScore}
                        orientation={boardOrientation}
                        hidden={hideCoachVisuals}
                        isAnalyzing={isAnalyzing}
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <ChessBoard
                      fen={displayedFen}
                      orientation={boardOrientation}
                      interactive={canInteractWithBoard}
                      allowedMoveColor={playerColor}
                      lastMove={viewedMove ? { from: viewedMove.from, to: viewedMove.to } : null}
                      moveBadge={boardMoveBadge}
                      arrows={boardArrows}
                      theme={settings.boardTheme}
                      onMove={handlePlayerMove}
                    />
                  </div>
                </div>

                {/* Bottom Player Strip (User) */}
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/80 border border-slate-800 max-w-[600px] mx-auto lg:mx-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300 font-bold text-xs">
                      ANDA
                    </div>
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-white">
                        Pemain ({playerColor === 'w' ? 'Putih' : 'Hitam'})
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {gameOverState
                          ? gameOverState.reason
                          : canInteractWithBoard
                          ? 'Giliran kamu melangkah'
                          : isBotThinking
                          ? 'Menunggu balasan Stockfish...'
                          : isReviewMode
                          ? 'Mode Review Pasca-Pertandingan'
                          : 'Sedang meninjau riwayat langkah'}
                      </div>
                    </div>
                  </div>
                  {!hideCoachVisuals && playerStats.playerMoveCount > 0 && (
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400 uppercase tracking-wider">Akurasi</div>
                      <div className="text-sm font-extrabold font-mono text-emerald-400">
                        {playerStats.accuracy}%
                      </div>
                    </div>
                  )}
                </div>

                {/* Board Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 max-w-[600px] mx-auto lg:mx-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={moves.length === 0 || isReviewMode || settings.coachMode === 'exam'}
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 disabled:opacity-35 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                      title={
                        settings.coachMode === 'exam'
                          ? 'Mundur dinonaktifkan pada Mode Ujian'
                          : 'Mundur satu giliran untuk mencoba langkah lebih baik'
                      }
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Mundur
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowHintArrow((s) => !s)}
                      disabled={hideCoachVisuals || !isViewingLatest || Boolean(gameOverState) || !liveAnalysis?.bestMoveUci}
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-35 transition-colors ${
                        showHintArrow
                          ? 'bg-emerald-600/25 border-emerald-500 text-emerald-200'
                          : 'bg-slate-900 hover:bg-slate-800 border-slate-800 text-amber-300'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      Petunjuk
                    </button>

                    <button
                      type="button"
                      onClick={() => setBoardOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                      className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Balik Papan
                    </button>
                  </div>

                  {!isReviewMode && moves.length > 0 && (
                    <button
                      type="button"
                      onClick={handleEndAndReview}
                      className="px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      Akhiri & Review
                    </button>
                  )}
                </div>

                {/* Post-Game Review Summary & Advantage Chart */}
                {(isReviewMode || gameOverState) && (
                  <div className="bg-slate-900/90 border border-emerald-500/30 rounded-2xl p-4 space-y-4 max-w-[600px] mx-auto lg:mx-0">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                          <CheckCircle2 className="w-4 h-4" />
                          Laporan Review Pasca-Pertandingan
                        </span>
                        <h3 className="text-base font-bold text-white mt-0.5">
                          {gameOverState?.reason ?? 'Ringkasan Evaluasi Partai'}
                        </h3>
                      </div>
                      <div className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-center">
                        <div className="text-[10px] text-slate-400 uppercase">Akurasi Kamu</div>
                        <div className="text-lg font-extrabold font-mono text-emerald-400">
                          {playerStats.accuracy}%
                        </div>
                      </div>
                    </div>

                    {/* Move Quality Breakdown */}
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {(
                        [
                          { cls: 'brilliant', short: 'Brilian' },
                          { cls: 'best', short: 'Terbaik' },
                          { cls: 'excellent', short: 'S. Bagus' },
                          { cls: 'inaccuracy', short: 'Inakurasi' },
                          { cls: 'mistake', short: 'Kesalahan' },
                          { cls: 'blunder', short: 'Blunder' },
                        ] as { cls: MoveClassification; short: string }[]
                      ).map(({ cls, short }) => {
                        const meta = CLASSIFICATION_META[cls];
                        return (
                          <div
                            key={cls}
                            title={meta.label}
                            className="rounded-xl bg-slate-950/80 border border-slate-800 px-2 py-2 text-center"
                          >
                            <div className={`text-xs font-extrabold ${meta.textClass}`}>{meta.symbol}</div>
                            <div className="text-base font-mono font-bold text-white mt-0.5">
                              {playerStats.counts[cls]}
                            </div>
                            <div className="text-[10px] text-slate-400">{short}</div>
                          </div>
                        );
                      })}
                    </div>

                    <AdvantageChart
                      moves={moves}
                      selectedPly={viewPly}
                      onSelectPly={(ply) => jumpToMovePly(ply)}
                    />
                  </div>
                )}
              </div>

              {/* RIGHT: AI Coach + Move List Column */}
              <div className="lg:col-span-5 xl:col-span-5 space-y-4">
                <CoachPanel
                  coachMode={settings.coachMode}
                  isReviewActive={isReviewMode}
                  hasGeminiKey={Boolean(settings.geminiApiKey.trim())}
                  selectedMove={selectedCoachMove}
                  liveAnalysis={liveAnalysis}
                  isAnalyzing={isAnalyzing}
                  openingLabel={
                    detectedOpening
                      ? `${detectedOpening.entry.indonesianName} (${detectedOpening.entry.eco})`
                      : null
                  }
                  openingIdea={detectedOpening?.entry.idea ?? null}
                  chatMessages={chatMessages}
                  chatLoading={chatLoading}
                  onRequestGeminiForMove={(rec) => void requestGeminiForMove(rec)}
                  onAskQuestion={(q) => void handleAskCoachQuestion(q)}
                  onOpenSettings={() => setSettingsOpen(true)}
                />

                {/* Move History Sheet & Navigation */}
                <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
                    <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-emerald-400" />
                      Notasi Langkah ({moves.length} ply)
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => jumpToMovePly(0)}
                        disabled={viewPly === 0}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                        title="Awal partai"
                      >
                        <ChevronFirst className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToMovePly(Math.max(0, viewPly - 1))}
                        disabled={viewPly === 0}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                        title="Langkah sebelumnya (Panah Kiri)"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToMovePly(Math.min(moves.length, viewPly + 1))}
                        disabled={viewPly >= moves.length}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                        title="Langkah berikutnya (Panah Kanan)"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => jumpToMovePly(moves.length)}
                        disabled={viewPly >= moves.length}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                        title="Posisi terkini"
                      >
                        <ChevronLast className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="max-h-56 overflow-y-auto p-2">
                    {moveRows.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        Belum ada langkah. Mulai dengan menggerakkan buah di papan.
                      </div>
                    ) : (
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
                                onClick={() => jumpToMovePly(row.white!.ply)}
                                className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                                  viewPly === row.white.ply
                                    ? 'bg-emerald-600/30 text-white font-bold'
                                    : 'text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                <span>{row.white.san}</span>
                                {!hideCoachVisuals && row.white.isPlayerMove && (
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
                                onClick={() => jumpToMovePly(row.black!.ply)}
                                className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                                  viewPly === row.black.ply
                                    ? 'bg-emerald-600/30 text-white font-bold'
                                    : 'text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                <span>{row.black.san}</span>
                                {!hideCoachVisuals && row.black.isPlayerMove && (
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
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: AKADEMI TEORI & LATIHAN INTERAKTIF                             */}
        {/* ===================================================================== */}
        {activeTab === 'academy' && (
          <AcademyView
            progress={academyProgress}
            boardTheme={settings.boardTheme}
            soundEnabled={settings.soundEnabled}
            onMarkDrillSolved={handleMarkDrillSolved}
            onMarkLessonCompleted={handleMarkLessonCompleted}
          />
        )}

        {/* ===================================================================== */}
        {/* TAB 3: RIWAYAT & PROGRES                                              */}
        {/* ===================================================================== */}
        {activeTab === 'history' && (
          <ReviewHistoryView
            games={savedGames}
            academyProgress={academyProgress}
            onOpenReview={handleOpenSavedReview}
            onDeleteGame={(id) => setSavedGames(deleteSavedGame(id))}
            onGoToAcademy={() => setActiveTab('academy')}
            onGoToPlay={() => setActiveTab('play')}
          />
        )}
      </main>

      {/* Settings Modal */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onUpdate={(next) => setSettings(next)}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}

export default App;
