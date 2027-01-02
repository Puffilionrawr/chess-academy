import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Compass,
  Copy,
  Cpu,
  Eye,
  EyeOff,
  Flag,
  GitBranch,
  GraduationCap,
  HelpCircle,
  History,
  Lightbulb,
  Link2,
  Loader2,
  Menu,
  Play,
  Radar,
  RefreshCw,
  RotateCcw,
  Scale,
  Settings,
  Star,
  Swords,
  Trophy,
  Undo2,
  Wrench,
  X,
} from 'lucide-react';
import { TOTAL_ACADEMY_DRILLS } from './data/curriculumMeta';
import { detectOpening, isMoveInOpeningBook } from './data/openings';
import { type AppTabId, useAppRouter } from './hooks/useAppRouter';
import {
  TIME_CONTROL_PRESETS,
  formatClockMs,
  useChessClock,
} from './hooks/useChessClock';
import { useEngineLifecycle } from './hooks/useEngineLifecycle';
import { useTouchDevice } from './hooks/useTouchDevice';
import {
  configureChessSfx,
  playChessSfx,
  playMoveSfxFromFlags,
} from './services/chessSfx';
import {
  askPositionQuestionWithGemini,
  explainMoveWithGemini,
} from './services/geminiCoach';
import type { CloningMoveDecision } from './services/playerCloningBot';
import { stockfishService } from './services/stockfishEngine';
import {
  buildDeterministicCoachText,
  detectMoveSacrificeAndRecapture,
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
  PremoveAction,
  SavedGameSummary,
  TimeControlId,
} from './types/chess';
import type { PlayerCloningProfile } from './types/scouting';
import type { MotionEditSource } from './types/motionEdit';
import {
  CLASSIFICATION_META,
  DIFFICULTY_PRESETS,
  PIECE_NAMES_ID,
  classifyMove,
  computeAverageAccuracy,
  effectiveMoveAccuracyLoss,
  emptyClassificationCounts,
  formatEngineScore,
  scoreToSideCp,
  scoreToSideWinPct,
} from './utils/chessHelpers';
import { evaluateFideStatus } from './utils/fideRules';
import { computeMaterialSummary } from './utils/material';
import { moveRecordsToMotionSource } from './utils/motionTimeline';
import { buildLiveGamePgn, copyTextToClipboard } from './utils/pgnExport';
import {
  type ActiveVariationPointer,
  type VariationBranchMap,
  type VariationStep,
  applyVariationMove,
  finalizeVariationStepAnalysis,
  formatVariationMoveLabel,
  stepVariationBack,
  stepVariationForward,
} from './utils/reviewVariation';
import {
  type AcademyProgress,
  deleteSavedGame,
  hydrateSavedGamesFromIndexedDb,
  loadAcademyProgress,
  loadSavedGames,
  loadSettings,
  saveAcademyProgress,
  saveGameSummary,
  saveSettings,
} from './utils/storage';
import { AdvantageChart } from './components/AdvantageChart';
import { ChessBoard } from './components/ChessBoard';
import { CoachPanel } from './components/CoachPanel';
import { ConfirmModal } from './components/ConfirmModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EvalBar } from './components/EvalBar';
import { GameOverModal } from './components/GameOverModal';
import {
  GlobalLegalFooter,
  type LegalDocTab,
  LegalModal,
} from './components/LegalFooterModal';
import { CapturedPiecesInline } from './components/MaterialStrip';
import type { PersistedMotionStudioState } from './components/MotionEditStudioView';
import { OnboardingModal } from './components/OnboardingModal';

const AcademyView = lazy(() =>
  import('./components/AcademyView').then((m) => ({ default: m.AcademyView }))
);
const CustomBoardView = lazy(() =>
  import('./components/CustomBoardView').then((m) => ({ default: m.CustomBoardView }))
);
const LinkGameReviewView = lazy(() =>
  import('./components/LinkGameReviewView').then((m) => ({ default: m.LinkGameReviewView }))
);
const MotionEditStudioView = lazy(() =>
  import('./components/MotionEditStudioView').then((m) => ({ default: m.MotionEditStudioView }))
);
const OpeningExplorerView = lazy(() =>
  import('./components/OpeningExplorerView').then((m) => ({ default: m.OpeningExplorerView }))
);
const ReviewHistoryView = lazy(() =>
  import('./components/ReviewHistoryView').then((m) => ({ default: m.ReviewHistoryView }))
);
const ScoutingView = lazy(() =>
  import('./components/ScoutingView').then((m) => ({ default: m.ScoutingView }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

function TabLoadingFallback({ label }: { label: string }) {
  return (
    <div className="ui-surface border rounded-2xl p-10 text-center space-y-2.5">
      <Loader2 className="w-6 h-6 animate-spin text-accent mx-auto" />
      <p className="text-xs text-slate-400">Memuat {label}...</p>
    </div>
  );
}

const START_FEN = new Chess().fen();

type NavTab = AppTabId;

const TOOLS_TABS: ReadonlySet<AppTabId> = new Set(['studio', 'custom', 'explorer']);

interface PendingConfirm {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'warning';
  action: () => void;
}

export function App() {
  const { activeTab, scoutingUsername, navigate } = useAppRouter();
  const isTouchDevice = useTouchDevice();
  const setActiveTab = useCallback(
    (tab: NavTab) => {
      navigate(tab);
    },
    [navigate]
  );

  const [visitedTabs, setVisitedTabs] = useState<Partial<Record<NavTab, boolean>>>(() => ({
    [activeTab]: true,
  }));
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [legalDocTab, setLegalDocTab] = useState<LegalDocTab | null>(null);
  const [persistedStudioState, setPersistedStudioState] =
    useState<PersistedMotionStudioState | null>(null);
  const [motionEditSource, setMotionEditSource] = useState<MotionEditSource | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => !loadSettings().onboardingDismissed
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [savedGames, setSavedGames] = useState<SavedGameSummary[]>(() => loadSavedGames());
  const [academyProgress, setAcademyProgress] = useState<AcademyProgress>(() => loadAcademyProgress());
  const [tabResetNonce, setTabResetNonce] = useState<Record<string, number>>({});
  const toolsDropdownRef = useRef<HTMLDivElement | null>(null);

  // Track visited tabs so heavy non-WebGL tabs (Kustom, Scouting) stay mounted once opened
  useEffect(() => {
    setVisitedTabs((prev) => (prev[activeTab] ? prev : { ...prev, [activeTab]: true }));
    setToolsMenuOpen(false);
    setMobileMoreOpen(false);
  }, [activeTab]);

  // Close desktop "Alat" dropdown on outside click or Escape
  useEffect(() => {
    if (!toolsMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (toolsDropdownRef.current && !toolsDropdownRef.current.contains(e.target as Node)) {
        setToolsMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [toolsMenuOpen]);

  // Hydrate IndexedDB histories & scouting caches automatically on startup
  useEffect(() => {
    let mounted = true;
    void hydrateSavedGamesFromIndexedDb().then((games) => {
      if (mounted) setSavedGames(games);
    });
    void import('./services/chessComScouting')
      .then((m) => m.hydrateScoutingCacheFromIndexedDb())
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Active game setup
  const [difficulty, setDifficulty] = useState<DifficultyPreset>(DIFFICULTY_PRESETS[2]);
  const [timeControlId, setTimeControlId] = useState<TimeControlId>(
    () => loadSettings().timeControlId ?? 'none'
  );
  const [cloningOpponent, setCloningOpponent] = useState<PlayerCloningProfile | null>(null);
  const [cloningLastDecision, setCloningLastDecision] = useState<CloningMoveDecision | null>(null);
  const [playerColor, setPlayerColor] = useState<PieceColor>('w');
  const [boardOrientation, setBoardOrientation] = useState<PieceColor>('w');

  // Game state
  const [gameStartFen, setGameStartFen] = useState<string>(START_FEN);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);
  const [focusedMovePly, setFocusedMovePly] = useState<number | null>(null);
  const [isBotThinking, setIsBotThinking] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [liveAnalysis, setLiveAnalysis] = useState<EngineAnalysis | null>(null);
  const [showHintArrow, setShowHintArrow] = useState(false);
  const [hintLoading, setHintLoading] = useState(false);
  const [hintError, setHintError] = useState<string | null>(null);

  // Premove queue (#1) & Confirmation modal (#8)
  const [queuedPremove, setQueuedPremove] = useState<PremoveAction | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);

  // Post-game / Review state
  const [gameOverState, setGameOverState] = useState<{
    result: SavedGameSummary['result'];
    reason: string;
  } | null>(null);
  const [gameOverModalOpen, setGameOverModalOpen] = useState(false);
  const [isReviewMode, setIsReviewMode] = useState(false);
  const [reviewMetaLabel, setReviewMetaLabel] = useState<string | null>(null);
  const [reviewOpponentLabel, setReviewOpponentLabel] = useState<string | null>(null);
  const [pgnCopied, setPgnCopied] = useState(false);
  // Interactive What-If variation branches during Post-Game / History review
  const [reviewBranches, setReviewBranches] = useState<VariationBranchMap>({});
  const [activeReviewBranch, setActiveReviewBranch] = useState<ActiveVariationPointer | null>(null);
  const [reviewBranchAnalyzing, setReviewBranchAnalyzing] = useState(false);

  // Coach Q&A chat
  const [chatMessages, setChatMessages] = useState<CoachChatMessage[]>([]);
  const [chatLoading, setChatLoading] = useState(false);

  // Refs to prevent stale async callbacks
  const sessionNonceRef = useRef<number>(1);
  const liveAnalysisNonceRef = useRef<number>(0);
  const activeAnalysisCountRef = useRef<number>(0);
  const gameStartFenRef = useRef<string>(START_FEN);
  const preMoveAnalysisCacheRef = useRef<Map<string, EngineAnalysis>>(new Map());
  const hintRequestNonceRef = useRef<number>(0);
  const movesRef = useRef<MoveRecord[]>([]);
  const viewPlyRef = useRef<number>(0);
  const isReviewModeRef = useRef<boolean>(false);
  const isDisplayedPositionTerminalRef = useRef<boolean>(false);
  const reviewBranchesRef = useRef<VariationBranchMap>({});
  const activeReviewBranchRef = useRef<ActiveVariationPointer | null>(null);
  const reviewBranchNonceRef = useRef<number>(0);
  const cloningOpponentRef = useRef<PlayerCloningProfile | null>(null);
  const settingsRef = useRef<AppSettings>(settings);
  const timeControlIdRef = useRef<TimeControlId>(timeControlId);
  const currentGameIdRef = useRef<string>(`game-${Date.now()}`);
  const queuedPremoveRef = useRef<PremoveAction | null>(null);
  const pgnCopyTimerRef = useRef<number | null>(null);
  const postGameReviewRef = useRef<HTMLDivElement | null>(null);
  const executePlayerMoveRef = useRef<
    ((from: string, to: string, promotion?: PieceType) => boolean) | null
  >(null);
  const applyClockIncrementRef = useRef<((movedColor: PieceColor) => void) | null>(null);
  const resetClockRef = useRef<((nextId?: TimeControlId) => void) | null>(null);

  useEffect(() => {
    movesRef.current = moves;
  }, [moves]);

  useEffect(() => {
    viewPlyRef.current = viewPly;
  }, [viewPly]);

  useEffect(() => {
    isReviewModeRef.current = isReviewMode;
  }, [isReviewMode]);

  useEffect(() => {
    return () => {
      if (pgnCopyTimerRef.current !== null) {
        window.clearTimeout(pgnCopyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    reviewBranchesRef.current = reviewBranches;
  }, [reviewBranches]);

  useEffect(() => {
    activeReviewBranchRef.current = activeReviewBranch;
  }, [activeReviewBranch]);

  useEffect(() => {
    cloningOpponentRef.current = cloningOpponent;
  }, [cloningOpponent]);

  /**
   * Race-safe moves updater that preserves concurrent updates (e.g. player Stockfish analysis,
   * bot replies, and Gemini explanations) without ever clobbering finalized records with stale snapshots.
   */
  const updateMovesSafe = useCallback((updater: (prev: MoveRecord[]) => MoveRecord[]) => {
    movesRef.current = updater(movesRef.current);
    setMoves((prev) => {
      const next = updater(prev);
      movesRef.current = next;
      return next;
    });
  }, []);

  useEffect(() => {
    gameStartFenRef.current = gameStartFen;
  }, [gameStartFen]);

  useEffect(() => {
    queuedPremoveRef.current = queuedPremove;
  }, [queuedPremove]);

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
    configureChessSfx({
      enabled: settings.soundEnabled ?? true,
      volume: typeof settings.soundVolume === 'number' ? settings.soundVolume : 0.7,
    });
  }, [settings]);

  useEffect(() => {
    timeControlIdRef.current = timeControlId;
  }, [timeControlId]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.boardTheme;
  }, [settings.boardTheme]);

  const beginAnalysis = useCallback(() => {
    activeAnalysisCountRef.current += 1;
    setIsAnalyzing(true);
  }, []);

  const endAnalysis = useCallback(() => {
    activeAnalysisCountRef.current = Math.max(0, activeAnalysisCountRef.current - 1);
    if (activeAnalysisCountRef.current === 0) {
      setIsAnalyzing(false);
    }
  }, []);

  const resetAnalysisState = useCallback(() => {
    liveAnalysisNonceRef.current += 1;
    activeAnalysisCountRef.current = 0;
    setIsAnalyzing(false);
  }, []);

  const handleEngineReadyAfterBoot = useCallback(() => {
    preMoveAnalysisCacheRef.current.clear();
    const targetFen =
      movesRef.current.length > 0
        ? movesRef.current[movesRef.current.length - 1].fenAfter
        : gameStartFenRef.current;

    const myLiveNonce = ++liveAnalysisNonceRef.current;
    beginAnalysis();
    void stockfishService
      .analyzePosition(targetFen, {
        depth: 12,
        multiPv: 3,
        moveTimeMs: 650,
      })
      .then((initial) => {
        preMoveAnalysisCacheRef.current.set(targetFen, initial);
        if (liveAnalysisNonceRef.current === myLiveNonce && displayedFenRef.current === targetFen) {
          setLiveAnalysis(initial);
        }
      })
      .catch(() => {
        // Ignore superseded boot analysis
      })
      .finally(() => {
        endAnalysis();
      });
  }, [beginAnalysis, endAnalysis]);

  const {
    engineStatus,
    engineError,
    activeEngineName,
    activeEngineVariant,
    engineFallbackNotice,
    downloadProgress: engineDownloadProgress,
  } = useEngineLifecycle({
    desiredVariant: settings.engineVariant,
    onEngineReady: handleEngineReadyAfterBoot,
  });

  // Keyboard navigation for moves & What-If variation branches (suppressed while any dialog is open)
  useEffect(() => {
    if (activeTab !== 'play') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Escape' && activeReviewBranchRef.current) {
        e.preventDefault();
        const anchor = activeReviewBranchRef.current.anchorPly;
        setActiveReviewBranch(null);
        setViewPly(anchor);
        setFocusedMovePly(anchor > 0 ? anchor : null);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const next = stepVariationBack({
          activeBranch: activeReviewBranchRef.current,
          viewPly: viewPlyRef.current,
        });
        setActiveReviewBranch(next.activeBranch);
        if (!next.activeBranch) {
          setViewPly(next.viewPly);
          setFocusedMovePly(next.viewPly > 0 ? next.viewPly : null);
          if (next.viewPly < movesRef.current.length) setQueuedPremove(null);
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const next = stepVariationForward({
          activeBranch: activeReviewBranchRef.current,
          branchesByAnchor: reviewBranchesRef.current,
          viewPly: viewPlyRef.current,
          mainlineLength: movesRef.current.length,
        });
        setActiveReviewBranch(next.activeBranch);
        if (!next.activeBranch) {
          setViewPly(next.viewPly);
          setFocusedMovePly(next.viewPly > 0 ? next.viewPly : null);
        }
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveReviewBranch(null);
        setViewPly(0);
        setFocusedMovePly(null);
        if (movesRef.current.length > 0) setQueuedPremove(null);
      } else if (e.key === 'End') {
        e.preventDefault();
        if (activeReviewBranchRef.current) {
          const steps = reviewBranchesRef.current[activeReviewBranchRef.current.anchorPly] ?? [];
          if (steps.length > 0) {
            setActiveReviewBranch({
              anchorPly: activeReviewBranchRef.current.anchorPly,
              cursor: steps.length,
            });
          }
        } else {
          const lastPly = movesRef.current.length;
          setViewPly(lastPly);
          setFocusedMovePly(lastPly > 0 ? lastPly : null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab]);

  const currentLiveFen = moves.length > 0 ? moves[moves.length - 1].fenAfter : gameStartFen;
  const activeReviewBranchSteps = useMemo(
    () => (activeReviewBranch ? reviewBranches[activeReviewBranch.anchorPly] ?? [] : []),
    [activeReviewBranch, reviewBranches]
  );
  const activeReviewStep: VariationStep | null = activeReviewBranch
    ? activeReviewBranchSteps[activeReviewBranch.cursor - 1] ?? null
    : null;
  const replacedReviewMainlineMove: MoveRecord | null = activeReviewBranch
    ? moves[activeReviewBranch.anchorPly] ?? null
    : null;

  const displayedFen = activeReviewStep
    ? activeReviewStep.fenAfter
    : viewPly === 0
    ? gameStartFen
    : moves[viewPly - 1]?.fenAfter ?? currentLiveFen;
  const isViewingLatest = !activeReviewBranch && viewPly === moves.length;
  const displayedFenRef = useRef<string>(START_FEN);

  useEffect(() => {
    displayedFenRef.current = displayedFen;
    setHintError(null);
    const cached = preMoveAnalysisCacheRef.current.get(displayedFen);
    if (cached) {
      setLiveAnalysis(cached);
    }
  }, [displayedFen]);

  const displayedChess = useMemo(() => {
    try {
      return new Chess(displayedFen);
    } catch {
      return new Chess();
    }
  }, [displayedFen]);

  // Full official FIDE status across complete game FEN history (#2)
  const liveFideStatus = useMemo(() => {
    const fens = [gameStartFen, ...moves.map((m) => m.fenAfter)];
    return evaluateFideStatus(fens);
  }, [gameStartFen, moves]);

  const sanHistoryUpToView = useMemo(
    () => moves.slice(0, viewPly).map((m) => m.san),
    [moves, viewPly]
  );

  const detectedOpening = useMemo(
    () => (gameStartFen === START_FEN ? detectOpening(sanHistoryUpToView, displayedFen) : null),
    [gameStartFen, sanHistoryUpToView, displayedFen]
  );

  const materialSummary = useMemo(
    () =>
      computeMaterialSummary({
        currentFen: displayedFen,
        startFen: gameStartFen,
        uciMoves: activeReviewBranch
          ? [
              ...moves.slice(0, activeReviewBranch.anchorPly).map((m) => m.uci),
              ...activeReviewBranchSteps.slice(0, activeReviewBranch.cursor).map((s) => s.uci),
            ]
          : moves.slice(0, viewPly).map((m) => m.uci),
      }),
    [displayedFen, gameStartFen, moves, viewPly, activeReviewBranch, activeReviewBranchSteps]
  );
  const opponentColor: PieceColor = playerColor === 'w' ? 'b' : 'w';

  const selectedCoachMove = useMemo(() => {
    if (moves.length === 0) return null;
    if (focusedMovePly !== null) {
      const found = moves.find((m) => m.ply === focusedMovePly);
      if (found) return found;
    }
    for (let i = moves.length - 1; i >= 0; i--) {
      if (moves[i].isPlayerMove) return moves[i];
    }
    return moves[moves.length - 1];
  }, [moves, focusedMovePly]);

  const evalBarScore: EngineScore = useMemo(() => {
    if (showHintArrow && liveAnalysis?.fen === displayedFen) {
      return liveAnalysis.score;
    }
    if (activeReviewStep) {
      if (activeReviewStep.analyzed && activeReviewStep.evalAfter) {
        return activeReviewStep.evalAfter;
      }
      if (activeReviewStep.evalBefore) {
        return activeReviewStep.evalBefore;
      }
    }
    if (viewPly === 0) {
      if (gameStartFen !== START_FEN && liveAnalysis?.fen === displayedFen) {
        return liveAnalysis.score;
      }
      return { cp: 20, mate: null };
    }
    const m = moves[viewPly - 1];
    if (m) return m.evalAfter;
    return liveAnalysis?.score ?? { cp: 0, mate: null };
  }, [showHintArrow, liveAnalysis, displayedFen, activeReviewStep, viewPly, gameStartFen, moves]);

  const playerStats = useMemo(() => {
    const counts = emptyClassificationCounts();
    const losses: number[] = [];
    let hasProvisionalPlayerMoves = false;
    for (const m of moves) {
      if (!m.isPlayerMove) continue;
      if (m.provisional) {
        hasProvisionalPlayerMoves = true;
        continue;
      }
      counts[m.classification] = (counts[m.classification] ?? 0) + 1;
      losses.push(
        effectiveMoveAccuracyLoss({
          winProbLoss: m.winProbLoss,
          allowedMate: m.facts.allowedMate,
          missedMate: m.facts.missedMate,
          isExactBest: m.bestMoveUci !== null && m.uci === m.bestMoveUci,
        })
      );
    }
    return {
      accuracy: computeAverageAccuracy(losses),
      counts,
      playerMoveCount: losses.length,
      hasProvisionalPlayerMoves,
    };
  }, [moves]);

  const persistGame = useCallback(
    (
      finalMoves: MoveRecord[],
      result: SavedGameSummary['result'],
      reason: string,
      pColor: PieceColor,
      diff: DifficultyPreset
    ) => {
      if (finalMoves.length === 0) return;
      const counts = emptyClassificationCounts();
      const losses: number[] = [];
      for (const m of finalMoves) {
        if (!m.isPlayerMove || m.provisional) continue;
        counts[m.classification] = (counts[m.classification] ?? 0) + 1;
        losses.push(
          effectiveMoveAccuracyLoss({
            winProbLoss: m.winProbLoss,
            allowedMate: m.facts.allowedMate,
            missedMate: m.facts.missedMate,
          })
        );
      }
      const isCustomStart = gameStartFenRef.current !== START_FEN;
      const op = !isCustomStart ? detectOpening(finalMoves.map((m) => m.san)) : null;
      const activeClone = cloningOpponentRef.current;
      const activeTc = TIME_CONTROL_PRESETS.find((p) => p.id === timeControlIdRef.current);
      const summary: SavedGameSummary = {
        id: currentGameIdRef.current,
        dateIso: new Date().toISOString(),
        startFen: isCustomStart ? gameStartFenRef.current : undefined,
        timeControlLabel: activeTc && activeTc.id !== 'none' ? activeTc.label : undefined,
        playerColor: pColor,
        difficultyName: activeClone ? `VS Cloning · ${activeClone.displayUsername}` : diff.name,
        difficultyElo: activeClone ? activeClone.targetElo : diff.elo,
        result,
        resultReason: reason,
        openingName: isCustomStart
          ? 'Posisi Kustom'
          : op
          ? `${op.entry.indonesianName} (${op.entry.eco})`
          : 'Permainan Bebas',
        playerAccuracy: computeAverageAccuracy(losses),
        totalMoves: Math.ceil(finalMoves.length / 2),
        counts,
        moves: finalMoves,
      };
      setSavedGames(saveGameSummary(summary));
    },
    []
  );

  const requestGeminiForMove = useCallback(
    async (record: MoveRecord, sessionNonce?: number) => {
      const activeSettings = settingsRef.current;
      if (!activeSettings.geminiApiKey.trim()) return;

      updateMovesSafe((prev) =>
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
        updateMovesSafe((prev) =>
          prev.map((m) =>
            m.ply === record.ply ? { ...m, aiCoach: text, aiLoading: false, aiError: undefined } : m
          )
        );
      } catch (err) {
        if (sessionNonce !== undefined && sessionNonceRef.current !== sessionNonce) return;
        const msg = err instanceof Error ? err.message : 'Gagal memuat penjelasan Gemini.';
        updateMovesSafe((prev) =>
          prev.map((m) =>
            m.ply === record.ply ? { ...m, aiLoading: false, aiError: msg } : m
          )
        );
      }
    },
    [updateMovesSafe]
  );

  const preAnalyzePosition = useCallback(
    async (fen: string, sessionNonce: number) => {
      const myLiveNonce = ++liveAnalysisNonceRef.current;
      beginAnalysis();
      try {
        const analysis = await stockfishService.analyzePosition(fen, {
          depth: 12,
          multiPv: 3,
          moveTimeMs: 650,
        });
        if (sessionNonceRef.current !== sessionNonce) return;
        preMoveAnalysisCacheRef.current.set(fen, analysis);
        if (liveAnalysisNonceRef.current === myLiveNonce && displayedFenRef.current === fen) {
          setLiveAnalysis(analysis);
        }
      } catch {
        // Ignore cancelled sessions
      } finally {
        endAnalysis();
      }
    },
    [beginAnalysis, endAnalysis]
  );

  const playBotTurn = useCallback(
    async (
      fenForBot: string,
      currentMovesSnapshot: MoveRecord[],
      activeDiff: DifficultyPreset,
      pColor: PieceColor,
      sessionNonce: number
    ) => {
      setIsBotThinking(true);
      const startedAt = Date.now();

      try {
        const activeClone = cloningOpponentRef.current;
        const botSide: PieceColor = pColor === 'w' ? 'b' : 'w';
        let botUci: string | null = null;
        let cloneDecision: CloningMoveDecision | null = null;
        if (activeClone) {
          const { chooseCloningBotMove } = await import('./services/playerCloningBot');
          if (sessionNonceRef.current !== sessionNonce) return;
          const decision = await chooseCloningBotMove({
            fen: fenForBot,
            botColor: botSide,
            profile: activeClone,
            ply: currentMovesSnapshot.length + 1,
          });
          if (sessionNonceRef.current !== sessionNonce) return;
          if (decision) {
            botUci = decision.uci;
            cloneDecision = decision;
            setCloningLastDecision(decision);
          }
        } else {
          botUci = await stockfishService.pickOpponentMove(fenForBot, activeDiff);
        }
        if (sessionNonceRef.current !== sessionNonce) return;
        if (!botUci) {
          setIsBotThinking(false);
          return;
        }

        const elapsed = Date.now() - startedAt;
        if (elapsed < 300) {
          await new Promise((r) => window.setTimeout(r, 300 - elapsed));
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

        const liveSnapshot =
          movesRef.current.length >= currentMovesSnapshot.length
            ? movesRef.current
            : currentMovesSnapshot;
        const fenAfterBot = chess.fen();
        const botPly = liveSnapshot.length + 1;
        const botFenParts = fenForBot.trim().split(/\s+/);
        const parsedBotMoveNo = botFenParts.length >= 6 ? parseInt(botFenParts[5], 10) : NaN;
        const moveNumber =
          Number.isFinite(parsedBotMoveNo) && parsedBotMoveNo >= 1
            ? parsedBotMoveNo
            : Math.ceil(botPly / 2);
        const botColor: PieceColor = pColor === 'w' ? 'b' : 'w';
        const sanHistory = [...liveSnapshot.map((m) => m.san), botMove.san];
        const isStandardStart = gameStartFenRef.current === START_FEN;

        const prevEval =
          liveSnapshot.length > 0
            ? liveSnapshot[liveSnapshot.length - 1].evalAfter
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
          isStandardStart,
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
          classification:
            isStandardStart && isMoveInOpeningBook(sanHistory, fenAfterBot) ? 'book' : 'good',
          facts,
          deterministicCoach: activeClone
            ? `VS Cloning · ${activeClone.displayUsername} merespons dengan ${botMove.san}${
                cloneDecision?.detailText ? ` (${cloneDecision.detailText})` : ''
              }.`
            : `Stockfish (${activeDiff.name}) merespons dengan ${botMove.san}.`,
        };

        // Append bot move via functional merge so finalized player analysis is NEVER overwritten
        updateMovesSafe((prev) => (prev.some((m) => m.ply === botPly) ? prev : [...prev, botRecord]));
        applyClockIncrementRef.current?.(botColor);
        playMoveSfxFromFlags({
          isCheckmate: facts.isCheckmate,
          isCheck: facts.isCheck,
          isPromotion: facts.isPromotion,
          isCastling: facts.isCastling,
          isCapture: facts.isCapture,
        });
        setViewPly(botPly);
        setIsBotThinking(false);

        // Official FIDE termination check across complete FEN history (#2)
        const allFens = [gameStartFenRef.current, ...movesRef.current.map((m) => m.fenAfter)];
        const fide = evaluateFideStatus(allFens);
        if (fide.isAutomaticOver) {
          setQueuedPremove(null);
          const result: SavedGameSummary['result'] =
            fide.outcome === 'checkmate'
              ? fide.winner === pColor
                ? 'win'
                : 'loss'
              : 'draw';
          const fullReason = fide.articleRef ? `${fide.reason} (${fide.articleRef})` : fide.reason;
          setGameOverState({ result, reason: fullReason });
          setIsReviewMode(false);
          setGameOverModalOpen(true);
          window.setTimeout(() => {
            if (sessionNonceRef.current !== sessionNonce) return;
            persistGame(movesRef.current, result, fullReason, pColor, activeDiff);
          }, 400);
          return;
        }

        // Execute queued premove immediately if legal on the resulting board (#1)
        const pendingPm = queuedPremoveRef.current;
        if (pendingPm) {
          setQueuedPremove(null);
          queuedPremoveRef.current = null;

          const checkChess = new Chess(fenAfterBot);
          const legalMatch = checkChess
            .moves({ square: pendingPm.from as never, verbose: true })
            .find((m) => m.to === pendingPm.to);

          if (legalMatch) {
            const autoPromo: PieceType | undefined = legalMatch.isPromotion() ? 'q' : undefined;
            window.setTimeout(() => {
              if (sessionNonceRef.current !== sessionNonce) return;
              const executed = executePlayerMoveRef.current?.(pendingPm.from, pendingPm.to, autoPromo);
              if (!executed && sessionNonceRef.current === sessionNonce) {
                void preAnalyzePosition(fenAfterBot, sessionNonce);
              }
            }, 35);
            return;
          }
        }

        // No premove executed -> pre-analyze player's upcoming turn
        const myLiveNonce = ++liveAnalysisNonceRef.current;
        beginAnalysis();
        try {
          const postBotAnalysis = await stockfishService.analyzePosition(fenAfterBot, {
            depth: 12,
            multiPv: 3,
            moveTimeMs: 650,
          });
          if (sessionNonceRef.current !== sessionNonce) return;
          preMoveAnalysisCacheRef.current.set(fenAfterBot, postBotAnalysis);
          if (
            liveAnalysisNonceRef.current === myLiveNonce &&
            displayedFenRef.current === fenAfterBot
          ) {
            setLiveAnalysis(postBotAnalysis);
          }
          updateMovesSafe((prev) =>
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
        } finally {
          endAnalysis();
        }
      } catch {
        if (sessionNonceRef.current === sessionNonce) {
          setIsBotThinking(false);
        }
      }
    },
    [persistGame, updateMovesSafe, beginAnalysis, endAnalysis, preAnalyzePosition]
  );

  const startNewGame = useCallback(
    async (customColor?: PieceColor, customDiff?: DifficultyPreset) => {
      const nextColor = customColor ?? playerColor;
      const nextDiff = customDiff ?? difficulty;

      sessionNonceRef.current += 1;
      const nonce = sessionNonceRef.current;
      currentGameIdRef.current = `game-${Date.now()}`;

      gameStartFenRef.current = START_FEN;
      setGameStartFen(START_FEN);
      setPlayerColor(nextColor);
      setDifficulty(nextDiff);
      setBoardOrientation(nextColor);
      setMoves([]);
      movesRef.current = [];
      setViewPly(0);
      setFocusedMovePly(null);
      setQueuedPremove(null);
      setGameOverState(null);
      setGameOverModalOpen(false);
      setIsReviewMode(false);
      setReviewMetaLabel(null);
      setReviewOpponentLabel(null);
      setPgnCopied(false);
      setReviewBranches({});
      setActiveReviewBranch(null);
      setReviewBranchAnalyzing(false);
      setCloningLastDecision(null);
      setChatMessages([]);
      setChatLoading(false);
      setIsBotThinking(false);
      resetAnalysisState();
      resetClockRef.current?.(timeControlIdRef.current);
      preMoveAnalysisCacheRef.current.clear();

      await stockfishService.newGame();
      if (sessionNonceRef.current !== nonce) return;

      if (nextColor === 'b') {
        void playBotTurn(START_FEN, [], nextDiff, nextColor, nonce);
      } else {
        void preAnalyzePosition(START_FEN, nonce);
      }
    },
    [playerColor, difficulty, playBotTurn, preAnalyzePosition]
  );

  const startVsCloningGame = useCallback(
    async (profile: PlayerCloningProfile, chosenColor: PieceColor) => {
      cloningOpponentRef.current = profile;
      setCloningOpponent(profile);
      setCloningLastDecision(null);
      setActiveTab('play');
      await startNewGame(chosenColor, difficulty);
    },
    [startNewGame, difficulty]
  );

  const requestStartVsCloning = useCallback(
    (profile: PlayerCloningProfile, chosenColor: PieceColor) => {
      const hasOngoingGame = movesRef.current.length > 0 && !gameOverState && !isReviewMode;
      if (hasOngoingGame) {
        setPendingConfirm({
          title: `Mulai VS Cloning (${profile.displayUsername})?`,
          message:
            'Permainan yang sedang berlangsung di tab Bermain akan diakhiri dan diganti dengan partai baru melawan VS Cloning.',
          confirmLabel: 'Mulai VS Cloning',
          tone: 'warning',
          action: () => void startVsCloningGame(profile, chosenColor),
        });
        return;
      }
      void startVsCloningGame(profile, chosenColor);
    },
    [gameOverState, isReviewMode, startVsCloningGame]
  );

  const handleExitVsCloning = useCallback(() => {
    cloningOpponentRef.current = null;
    setCloningOpponent(null);
    setCloningLastDecision(null);
    void startNewGame(playerColor, difficulty);
  }, [startNewGame, playerColor, difficulty]);

  const handlePracticeCustomFen = useCallback(
    async (customFen: string, chosenPlayerColor: PieceColor, label?: string) => {
      cloningOpponentRef.current = null;
      setCloningOpponent(null);
      setCloningLastDecision(null);
      sessionNonceRef.current += 1;
      const nonce = sessionNonceRef.current;
      currentGameIdRef.current = `game-${Date.now()}`;

      let chess: Chess;
      try {
        chess = new Chess(customFen);
      } catch {
        return;
      }
      const canonicalFen = chess.fen();

      gameStartFenRef.current = canonicalFen;
      setGameStartFen(canonicalFen);
      setPlayerColor(chosenPlayerColor);
      setBoardOrientation(chosenPlayerColor);
      movesRef.current = [];
      setMoves([]);
      setViewPly(0);
      setFocusedMovePly(null);
      setQueuedPremove(null);
      setGameOverState(null);
      setGameOverModalOpen(false);
      setIsReviewMode(false);
      setReviewMetaLabel(label ?? 'Permainan Posisi Kustom (Board Editor)');
      setReviewOpponentLabel(null);
      setPgnCopied(false);
      setReviewBranches({});
      setActiveReviewBranch(null);
      setReviewBranchAnalyzing(false);
      setCloningLastDecision(null);
      setChatMessages([]);
      setChatLoading(false);
      setIsBotThinking(false);
      resetAnalysisState();
      resetClockRef.current?.(timeControlIdRef.current);
      preMoveAnalysisCacheRef.current.clear();
      setActiveTab('play');

      await stockfishService.newGame();
      if (sessionNonceRef.current !== nonce) return;

      const fide = evaluateFideStatus([canonicalFen]);
      if (fide.isAutomaticOver) {
        const result: SavedGameSummary['result'] =
          fide.outcome === 'checkmate'
            ? fide.winner === chosenPlayerColor
              ? 'win'
              : 'loss'
            : 'draw';
        setGameOverState({
          result,
          reason: fide.articleRef ? `${fide.reason} (${fide.articleRef})` : fide.reason,
        });
        setIsReviewMode(false);
        setGameOverModalOpen(true);
        return;
      }

      if (chess.turn() !== chosenPlayerColor) {
        void playBotTurn(canonicalFen, [], difficulty, chosenPlayerColor, nonce);
      } else {
        void preAnalyzePosition(canonicalFen, nonce);
      }
    },
    [difficulty, playBotTurn, preAnalyzePosition]
  );

  const handlePracticeFromExplorer = useCallback(
    async (targetFen: string, sanMoves: string[], preferredOrientation: PieceColor) => {
      if (sanMoves.length === 0 && targetFen && targetFen !== START_FEN) {
        await handlePracticeCustomFen(
          targetFen,
          preferredOrientation,
          'Latihan Posisi Kustom (FEN Explorer)'
        );
        return;
      }

      cloningOpponentRef.current = null;
      setCloningOpponent(null);
      setCloningLastDecision(null);

      sessionNonceRef.current += 1;
      const nonce = sessionNonceRef.current;
      currentGameIdRef.current = `game-${Date.now()}`;
      gameStartFenRef.current = START_FEN;
      setGameStartFen(START_FEN);

      const chess = new Chess();
      const seededMoves: MoveRecord[] = [];
      const runningSan: string[] = [];

      for (let i = 0; i < sanMoves.length; i++) {
        const fenBefore = chess.fen();
        const m = chess.move(sanMoves[i]);
        if (!m) break;
        const fenAfter = chess.fen();
        runningSan.push(m.san);
        const ply = i + 1;
        const moveColor = m.color as PieceColor;
        const uci = `${m.from}${m.to}${m.promotion ?? ''}`;
        const facts = extractTacticalFacts({
          fenBefore,
          fenAfter,
          moveSan: m.san,
          moveUci: uci,
          movingColor: moveColor,
          ply,
          sanHistoryIncludingCurrent: [...runningSan],
          previousPieceMovesInOpening: [],
          evalBefore: { cp: 20, mate: null },
          evalAfter: { cp: 20, mate: null },
          bestMoveSan: m.san,
        });

        seededMoves.push({
          ply,
          moveNumber: Math.ceil(ply / 2),
          color: moveColor,
          san: m.san,
          uci,
          from: m.from,
          to: m.to,
          fenBefore,
          fenAfter,
          isPlayerMove: false,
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
          deterministicCoach: `Posisi pembukaan awal dari Explorer (${m.san}).`,
        });
      }

      const openingInfo = detectOpening(runningSan);
      setPlayerColor(preferredOrientation);
      setBoardOrientation(preferredOrientation);
      movesRef.current = seededMoves;
      setMoves(seededMoves);
      setViewPly(seededMoves.length);
      setFocusedMovePly(seededMoves.length > 0 ? seededMoves.length : null);
      setQueuedPremove(null);
      setGameOverState(null);
      setGameOverModalOpen(false);
      setIsReviewMode(false);
      setReviewOpponentLabel(null);
      setPgnCopied(false);
      setReviewMetaLabel(
        openingInfo
          ? `Latihan Pembukaan: ${openingInfo.entry.indonesianName} (${openingInfo.entry.eco})`
          : seededMoves.length > 0
          ? `Latihan Posisi dari Opening Explorer (${seededMoves.length} ply awal)`
          : null
      );
      setReviewBranches({});
      setActiveReviewBranch(null);
      setReviewBranchAnalyzing(false);
      setCloningLastDecision(null);
      setChatMessages([]);
      setChatLoading(false);
      setIsBotThinking(false);
      resetAnalysisState();
      resetClockRef.current?.(timeControlIdRef.current);
      preMoveAnalysisCacheRef.current.clear();
      setActiveTab('play');

      await stockfishService.newGame();
      if (sessionNonceRef.current !== nonce) return;

      const allFens = [START_FEN, ...seededMoves.map((m) => m.fenAfter)];
      const fide = evaluateFideStatus(allFens);
      if (fide.isAutomaticOver) {
        const result: SavedGameSummary['result'] =
          fide.outcome === 'checkmate'
            ? fide.winner === preferredOrientation
              ? 'win'
              : 'loss'
            : 'draw';
        setGameOverState({
          result,
          reason: fide.articleRef ? `${fide.reason} (${fide.articleRef})` : fide.reason,
        });
        setIsReviewMode(false);
        setGameOverModalOpen(true);
        return;
      }

      const finalFen = chess.fen();
      if (chess.turn() !== preferredOrientation) {
        void playBotTurn(finalFen, seededMoves, difficulty, preferredOrientation, nonce);
      } else {
        void preAnalyzePosition(finalFen, nonce);
      }
    },
    [difficulty, playBotTurn, preAnalyzePosition, handlePracticeCustomFen]
  );

  const handlePlayerMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (engineStatus !== 'ready' || isBotThinking || gameOverState || isReviewMode || !isViewingLatest) {
        return false;
      }

      const currentSnapshot = movesRef.current;
      const fensBeforePlayer = [gameStartFenRef.current, ...currentSnapshot.map((m) => m.fenAfter)];
      if (evaluateFideStatus(fensBeforePlayer).isAutomaticOver) {
        return false;
      }

      const fenBefore =
        currentSnapshot.length > 0
          ? currentSnapshot[currentSnapshot.length - 1].fenAfter
          : gameStartFenRef.current;
      const chess = new Chess(fenBefore);
      if (chess.turn() !== playerColor) return false;

      const wasInCheckBefore = chess.isCheck();
      const legalMoveCount = chess.moves().length;
      const moveResult = chess.move({ from, to, promotion });
      if (!moveResult) return false;

      const fenAfter = chess.fen();
      const playedUci = `${from}${to}${promotion ?? ''}`;
      const playerPly = currentSnapshot.length + 1;
      const pFenParts = fenBefore.trim().split(/\s+/);
      const parsedPlayerMoveNo = pFenParts.length >= 6 ? parseInt(pFenParts[5], 10) : NaN;
      const moveNumber =
        Number.isFinite(parsedPlayerMoveNo) && parsedPlayerMoveNo >= 1
          ? parsedPlayerMoveNo
          : Math.ceil(playerPly / 2);
      const sanHistory = [...currentSnapshot.map((m) => m.san), moveResult.san];
      const nonce = sessionNonceRef.current;
      const isStandardStart = gameStartFenRef.current === START_FEN;

      setQueuedPremove(null);

      const cachedBefore = preMoveAnalysisCacheRef.current.get(fenBefore) ?? null;
      const provisionalEvalBefore =
        cachedBefore?.score ??
        (currentSnapshot[currentSnapshot.length - 1]?.evalAfter ?? { cp: 20, mate: null });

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
        isStandardStart,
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
        classification:
          isStandardStart && isMoveInOpeningBook(sanHistory, fenAfter)
            ? 'book'
            : 'good',
        facts: provisionalFacts,
        deterministicCoach: 'Stockfish sedang menghitung akurasi langkah ini...',
        provisional: true,
      };

      const nextSnapshot = [...currentSnapshot, provisionalRecord];
      updateMovesSafe((prev) =>
        prev.some((m) => m.ply === playerPly) ? prev : [...prev, provisionalRecord]
      );
      applyClockIncrementRef.current?.(playerColor);
      playMoveSfxFromFlags({
        isCheckmate: provisionalFacts.isCheckmate,
        isCheck: provisionalFacts.isCheck,
        isPromotion: provisionalFacts.isPromotion,
        isCastling: provisionalFacts.isCastling,
        isCapture: provisionalFacts.isCapture,
      });
      setViewPly(playerPly);
      setFocusedMovePly(playerPly);

      // Official FIDE termination check across complete FEN history (#2)
      const allFensAfterPlayer = [gameStartFenRef.current, ...nextSnapshot.map((m) => m.fenAfter)];
      const fideAfterPlayer = evaluateFideStatus(allFensAfterPlayer);
      const immediateAutoOverMeta = fideAfterPlayer.isAutomaticOver
        ? {
            result: (fideAfterPlayer.outcome === 'checkmate'
              ? fideAfterPlayer.winner === playerColor
                ? 'win'
                : 'loss'
              : 'draw') as SavedGameSummary['result'],
            fullReason: fideAfterPlayer.articleRef
              ? `${fideAfterPlayer.reason} (${fideAfterPlayer.articleRef})`
              : fideAfterPlayer.reason,
          }
        : null;

      if (immediateAutoOverMeta) {
        // Lock board & present Game Over popup immediately (zero race window during final analysis)
        setQueuedPremove(null);
        setGameOverState({
          result: immediateAutoOverMeta.result,
          reason: immediateAutoOverMeta.fullReason,
        });
        setIsReviewMode(false);
        setGameOverModalOpen(true);
      }

      (async () => {
        beginAnalysis();
        try {
          let beforeAnalysis = cachedBefore;
          if (!beforeAnalysis) {
            beforeAnalysis = await stockfishService.analyzePosition(fenBefore, {
              depth: 12,
              multiPv: 3,
              moveTimeMs: 550,
            });
            if (sessionNonceRef.current !== nonce) return;
            preMoveAnalysisCacheRef.current.set(fenBefore, beforeAnalysis);
            // Backfill previous bot move's evalAfter if a premove bypassed postBotAnalysis
            if (playerPly > 1) {
              const prevPly = playerPly - 1;
              updateMovesSafe((prev) =>
                prev.map((m) =>
                  m.ply === prevPly && !m.isPlayerMove
                    ? {
                        ...m,
                        evalAfter: beforeAnalysis!.score,
                        continuationSan: beforeAnalysis!.lines[0]?.pvSan ?? m.continuationSan,
                      }
                    : m
                )
              );
            }
          }

          let afterAnalysis: EngineAnalysis;
          if (chess.isCheckmate()) {
            afterAnalysis = {
              fen: fenAfter,
              depth: 0,
              bestMoveUci: null,
              bestMoveSan: null,
              score: { cp: null, mate: playerColor === 'w' ? 1 : -1 },
              lines: [],
            };
          } else if (fideAfterPlayer.isAutomaticOver) {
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
          const evalAfter = afterAnalysis.score;

          const winBefore = scoreToSideWinPct(evalBefore, playerColor);
          const winAfter = chess.isCheckmate() ? 100 : scoreToSideWinPct(evalAfter, playerColor);
          const winProbLoss = Math.max(0, winBefore - winAfter);

          const cpBefore = scoreToSideCp(evalBefore, playerColor);
          const cpAfter = chess.isCheckmate() ? 10000 : scoreToSideCp(evalAfter, playerColor);
          const cpLoss = Math.max(0, cpBefore - cpAfter);

          const secondBestGapCp =
            beforeAnalysis.lines.length >= 2
              ? Math.max(
                  0,
                  scoreToSideCp(beforeAnalysis.lines[0].score, playerColor) -
                    scoreToSideCp(beforeAnalysis.lines[1].score, playerColor)
                )
              : 0;

          const secondBestGapWinPct =
            beforeAnalysis.lines.length >= 2
              ? Math.max(
                  0,
                  scoreToSideWinPct(beforeAnalysis.lines[0].score, playerColor) -
                    scoreToSideWinPct(beforeAnalysis.lines[1].score, playerColor)
                )
              : 0;

          const inBook = isStandardStart && isMoveInOpeningBook(sanHistory, fenAfter);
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
            isStandardStart,
          });

          const { isSacrifice, isObviousRecapture } = detectMoveSacrificeAndRecapture({
            fenBefore,
            toSquare: to,
            capturedPiece: facts.capturedPiece,
            playerHangingPiecesAfter: facts.playerHangingPiecesAfter,
            bestMoveUci: beforeAnalysis.bestMoveUci,
            afterBestMoveUci: afterAnalysis.bestMoveUci,
            previousMoveToSquare:
              currentSnapshot.length > 0 ? currentSnapshot[currentSnapshot.length - 1].to : null,
          });

          const classification = chess.isCheckmate()
            ? 'best'
            : classifyMove({
                playedUci,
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
            provisional: false,
          };

          updateMovesSafe((prev) =>
            prev.map((m) => (m.ply === playerPly ? finalizedRecord : m))
          );

          if (immediateAutoOverMeta) {
            window.setTimeout(() => {
              if (sessionNonceRef.current !== nonce) return;
              persistGame(
                movesRef.current,
                immediateAutoOverMeta.result,
                immediateAutoOverMeta.fullReason,
                playerColor,
                difficulty
              );
            }, 200);
          }

          const curSettings = settingsRef.current;
          if (
            curSettings.coachMode === 'realtime' &&
            Boolean(curSettings.geminiApiKey.trim()) &&
            curSettings.autoAskGeminiOnMove
          ) {
            void requestGeminiForMove(finalizedRecord, nonce);
          }
        } finally {
          endAnalysis();
        }
      })();

      if (!fideAfterPlayer.isAutomaticOver) {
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
      playerColor,
      difficulty,
      playBotTurn,
      persistGame,
      requestGeminiForMove,
      updateMovesSafe,
    ]
  );

  // Keep latest player move callback accessible for premove execution
  useEffect(() => {
    executePlayerMoveRef.current = handlePlayerMove;
  }, [handlePlayerMove]);

  // Claim FIDE Draw (3-fold repetition Art. 9.2 or 50-move rule Art. 9.3) (#2)
  const handleClaimFideDraw = (kind: 'threefold' | 'fifty-move') => {
    if (gameOverState || isReviewMode) return;
    sessionNonceRef.current += 1;
    setIsBotThinking(false);
    setQueuedPremove(null);
    resetAnalysisState();
    const cleanedMoves = movesRef.current.map((m) => (m.provisional ? { ...m, provisional: false } : m));
    movesRef.current = cleanedMoves;
    setMoves(cleanedMoves);
    const reason =
      kind === 'threefold'
        ? `Remis diklaim: Pengulangan Posisi ${liveFideStatus.claim.repetitionCount} Kali (FIDE Pasal 9.2).`
        : `Remis diklaim: Aturan 50 Langkah (${liveFideStatus.claim.fullMovesWithoutProgress} langkah tanpa gerak pion atau penangkapan, FIDE Pasal 9.3).`;
    setGameOverState({ result: 'draw', reason });
    setIsReviewMode(false);
    setGameOverModalOpen(true);
    persistGame(cleanedMoves, 'draw', reason, playerColor, difficulty);
  };

  const handleUndo = () => {
    if (
      engineStatus !== 'ready' ||
      movesRef.current.length === 0 ||
      isReviewMode ||
      gameOverState ||
      settings.coachMode === 'exam'
    ) {
      return;
    }
    sessionNonceRef.current += 1;
    const nonce = sessionNonceRef.current;
    setIsBotThinking(false);
    setQueuedPremove(null);
    setCloningLastDecision(null);
    resetAnalysisState();

    const nextMoves = [...movesRef.current];
    if (nextMoves.length > 0 && !nextMoves[nextMoves.length - 1].isPlayerMove) {
      nextMoves.pop();
    }
    if (nextMoves.length > 0 && nextMoves[nextMoves.length - 1].isPlayerMove) {
      nextMoves.pop();
    }

    movesRef.current = nextMoves;
    setMoves(nextMoves);
    setViewPly(nextMoves.length);
    setFocusedMovePly(nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].ply : null);
    setGameOverState(null);

    const nextFen =
      nextMoves.length > 0 ? nextMoves[nextMoves.length - 1].fenAfter : gameStartFenRef.current;
    const turnAfterUndo = new Chess(nextFen).turn();
    if (turnAfterUndo !== playerColor) {
      void playBotTurn(nextFen, nextMoves, difficulty, playerColor, nonce);
    } else {
      void preAnalyzePosition(nextFen, nonce);
    }
  };

  const hasActiveUnfinishedGame = moves.length > 0 && !gameOverState && !isReviewMode;

  const requestStartNewGame = (customColor?: PieceColor, customDiff?: DifficultyPreset) => {
    const nextColor = customColor ?? playerColor;
    const isColorSwitch = customColor !== undefined && customColor !== playerColor;
    if (hasActiveUnfinishedGame) {
      setPendingConfirm({
        title: isColorSwitch ? 'Ganti Warna & Mulai Ulang?' : 'Mulai Permainan Baru?',
        message: isColorSwitch
          ? `Kamu sedang berada di tengah partai (${moves.length} ply). Mengganti warna ke ${nextColor === 'w' ? 'Putih' : 'Hitam'} akan mereset partai yang sedang berjalan.`
          : `Partai yang sedang berlangsung (${moves.length} ply) belum selesai dan akan direset. Gunakan "Selesaikan Permainan" jika ingin menyimpannya ke Riwayat terlebih dahulu.`,
        confirmLabel: isColorSwitch ? 'Ya, Ganti & Reset' : 'Ya, Mulai Baru',
        tone: 'warning',
        action: () => void startNewGame(customColor, customDiff),
      });
      return;
    }
    void startNewGame(customColor, customDiff);
  };

  const requestEndAndReview = () => {
    if (moves.length === 0 || gameOverState) return;
    setPendingConfirm({
      title: 'Selesaikan Permainan?',
      message:
        'Partai aktif akan dihentikan sekarang dan disimpan ke Riwayat, lalu ringkasan hasil serta opsi Ulasan Permainan & Tanding Ulang akan ditampilkan.',
      confirmLabel: 'Ya, Selesaikan',
      tone: 'danger',
      action: () => handleEndAndReview(),
    });
  };

  const requestPracticeFromExplorer = (fen: string, sanMoves: string[], orient: PieceColor) => {
    if (hasActiveUnfinishedGame) {
      setPendingConfirm({
        title: 'Ganti Partai Aktif dengan Posisi Explorer?',
        message:
          'Kamu masih memiliki partai yang belum selesai di tab Bermain. Memulai latihan dari posisi Explorer akan menggantikan partai tersebut.',
        confirmLabel: 'Ya, Latih Posisi Ini',
        tone: 'warning',
        action: () => void handlePracticeFromExplorer(fen, sanMoves, orient),
      });
      return;
    }
    void handlePracticeFromExplorer(fen, sanMoves, orient);
  };

  const requestPracticeCustomFen = (fen: string, chosenColor: PieceColor) => {
    if (hasActiveUnfinishedGame) {
      setPendingConfirm({
        title: 'Ganti Partai Aktif dengan Posisi Kustom?',
        message:
          'Kamu masih memiliki partai yang belum selesai di tab Bermain. Memulai permainan dari posisi Papan Kustom akan menggantikan partai tersebut.',
        confirmLabel: 'Ya, Mulai dari Posisi Kustom',
        tone: 'warning',
        action: () => void handlePracticeCustomFen(fen, chosenColor),
      });
      return;
    }
    void handlePracticeCustomFen(fen, chosenColor);
  };

  const handleEndAndReview = () => {
    const latestMoves = movesRef.current;
    if (latestMoves.length === 0) return;
    sessionNonceRef.current += 1;
    setIsBotThinking(false);
    setQueuedPremove(null);
    resetAnalysisState();

    // Clear provisional flag on any still-pending final move so GameOverModal & accuracy never hang
    const finalizedMoves = latestMoves.map((m) =>
      m.provisional
        ? {
            ...m,
            provisional: false,
            deterministicCoach:
              m.deterministicCoach.includes('sedang menghitung')
                ? `Langkah ${m.san} dicatat saat permainan dihentikan.`
                : m.deterministicCoach,
          }
        : m
    );
    movesRef.current = finalizedMoves;
    setMoves(finalizedMoves);

    const finalRes = gameOverState ?? {
      result: 'unfinished' as const,
      reason: 'Permainan diselesaikan oleh pemain.',
    };
    setGameOverState(finalRes);
    setIsReviewMode(false);
    setGameOverModalOpen(true);
    persistGame(finalizedMoves, finalRes.result, finalRes.reason, playerColor, difficulty);
  };

  const handleEnterPostGameReview = useCallback(() => {
    setGameOverModalOpen(false);
    setIsReviewMode(true);
    window.requestAnimationFrame(() => {
      postGameReviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, []);

  const handleRematchFromGameOver = useCallback(() => {
    setGameOverModalOpen(false);
    void startNewGame(playerColor, difficulty);
  }, [startNewGame, playerColor, difficulty]);

  const handleCopyLivePgn = useCallback(async () => {
    if (moves.length === 0) return;
    const opponentName =
      reviewOpponentLabel ??
      (cloningOpponent
        ? `VS Cloning · ${cloningOpponent.displayUsername} (~${cloningOpponent.targetElo})`
        : `Stockfish ${difficulty.name} (~${difficulty.elo})`);
    const whiteName = playerColor === 'w' ? 'Pemain' : opponentName;
    const blackName = playerColor === 'b' ? 'Pemain' : opponentName;
    const fullOpening =
      gameStartFen === START_FEN
        ? detectOpening(
            moves.map((m) => m.san),
            moves[moves.length - 1]?.fenAfter
          )
        : null;
    const pgn = buildLiveGamePgn({
      moves,
      startFen: gameStartFen,
      whiteName,
      blackName,
      result: gameOverState?.result ?? null,
      playerColor,
      terminationReason: gameOverState?.reason ?? null,
      openingName: fullOpening?.entry.indonesianName ?? null,
      openingEco: fullOpening?.entry.eco ?? null,
    });
    const ok = await copyTextToClipboard(pgn);
    if (ok) {
      setPgnCopied(true);
      if (pgnCopyTimerRef.current !== null) {
        window.clearTimeout(pgnCopyTimerRef.current);
      }
      pgnCopyTimerRef.current = window.setTimeout(() => {
        setPgnCopied(false);
        pgnCopyTimerRef.current = null;
      }, 2200);
    }
  }, [moves, reviewOpponentLabel, cloningOpponent, difficulty, playerColor, gameStartFen, gameOverState]);

  const handleOpenSavedReview = (game: SavedGameSummary) => {
    cloningOpponentRef.current = null;
    setCloningOpponent(null);
    setCloningLastDecision(null);
    sessionNonceRef.current += 1;
    reviewBranchNonceRef.current += 1;
    currentGameIdRef.current = game.id;
    const savedStart = game.startFen ?? START_FEN;
    gameStartFenRef.current = savedStart;
    setGameStartFen(savedStart);
    movesRef.current = game.moves;
    setMoves(game.moves);
    setPlayerColor(game.playerColor);
    setBoardOrientation(game.playerColor);
    setViewPly(game.moves.length);
    setFocusedMovePly(game.moves.length > 0 ? game.moves[game.moves.length - 1].ply : null);
    setQueuedPremove(null);
    setGameOverState({ result: game.result, reason: game.resultReason });
    setGameOverModalOpen(false);
    setIsReviewMode(true);
    setPgnCopied(false);
    setReviewBranches({});
    setActiveReviewBranch(null);
    setReviewBranchAnalyzing(false);
    setIsBotThinking(false);
    setChatLoading(false);
    resetAnalysisState();
    const oppLabel = game.difficultyName.startsWith('VS Cloning')
      ? `${game.difficultyName} (~${game.difficultyElo})`
      : `Stockfish ${game.difficultyName} (~${game.difficultyElo})`;
    setReviewOpponentLabel(oppLabel);
    setReviewMetaLabel(
      game.difficultyName.startsWith('VS Cloning')
        ? `Review Partai: ${oppLabel}`
        : `Review Partai: vs ${oppLabel}`
    );
    setChatMessages([]);
    setActiveTab('play');
    if (game.moves.length > 0) {
      void preAnalyzePosition(game.moves[game.moves.length - 1].fenAfter, sessionNonceRef.current);
    }
  };

  const handleAskCoachQuestion = async (question: string) => {
    const myNonce = sessionNonceRef.current;
    const targetFen = displayedFen;
    const userMsg: CoachChatMessage = {
      id: `q-${Date.now()}`,
      role: 'user',
      content: question,
      fenAtQuestion: targetFen,
      timestamp: Date.now(),
      source: 'deterministic',
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatLoading(true);

    try {
      let analysis = preMoveAnalysisCacheRef.current.get(targetFen) ?? null;
      if (!analysis || analysis.fen !== targetFen) {
        analysis = await stockfishService.analyzePosition(targetFen, {
          depth: 12,
          multiPv: 3,
          moveTimeMs: 650,
        });
        if (sessionNonceRef.current !== myNonce) return;
        preMoveAnalysisCacheRef.current.set(targetFen, analysis);
        if (displayedFenRef.current === targetFen) {
          setLiveAnalysis(analysis);
        }
      }

      if (settings.geminiApiKey.trim()) {
        const answer = await askPositionQuestionWithGemini({
          apiKey: settings.geminiApiKey,
          model: settings.geminiModel,
          question,
          fen: targetFen,
          turnColor: displayedChess.turn(),
          sanHistory: sanHistoryUpToView,
          openingName: detectedOpening
            ? `${detectedOpening.entry.indonesianName} (${detectedOpening.entry.eco})`
            : null,
          analysis,
          lastMoveRecord: selectedCoachMove,
        });
        if (sessionNonceRef.current !== myNonce) return;
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: answer,
            fenAtQuestion: targetFen,
            timestamp: Date.now(),
            source: 'gemini',
          },
        ]);
      } else {
        const chess = new Chess(targetFen);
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

        if (sessionNonceRef.current !== myNonce) return;
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            content: offlineAnswer,
            fenAtQuestion: targetFen,
            timestamp: Date.now(),
            source: 'deterministic',
          },
        ]);
      }
    } catch (err) {
      if (sessionNonceRef.current !== myNonce) return;
      setChatMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Gagal memproses pertanyaan.',
          fenAtQuestion: targetFen,
          timestamp: Date.now(),
          source: 'deterministic',
        },
      ]);
    } finally {
      if (sessionNonceRef.current === myNonce) {
        setChatLoading(false);
      }
    }
  };

  const viewedMove = viewPly > 0 ? moves[viewPly - 1] ?? null : null;
  const hideCoachVisuals = settings.coachMode === 'exam' && !isReviewMode;
  const isReviewContext = isReviewMode || !isViewingLatest || Boolean(gameOverState);
  const waitingForHintTurn =
    !isReviewContext && (isBotThinking || displayedChess.turn() !== playerColor);

  const handleToggleBestMoveHint = useCallback(() => {
    if (hideCoachVisuals) return;
    setShowHintArrow((prev) => {
      if (!prev && engineStatus !== 'ready') return false;
      return !prev;
    });
  }, [hideCoachVisuals, engineStatus]);

  // Persistent auto-hint: whenever toggle is ON, automatically compute & show Top 3 moves for every new position
  useEffect(() => {
    const reqNonce = ++hintRequestNonceRef.current;

    if (!showHintArrow || hideCoachVisuals || engineStatus !== 'ready') {
      setHintLoading(false);
      setHintError(null);
      return;
    }

    if (waitingForHintTurn) {
      setHintLoading(false);
      setHintError(null);
      return;
    }

    if (displayedChess.isGameOver()) {
      setHintLoading(false);
      setHintError('Posisi ini sudah berakhir (skakmat atau remis), tidak ada langkah legal.');
      return;
    }

    const targetFen = displayedFen;
    const legalCount = displayedChess.moves().length;
    const minNeededLines = Math.min(3, Math.max(1, legalCount));
    const cached = preMoveAnalysisCacheRef.current.get(targetFen);
    if (cached && cached.depth >= 12 && cached.lines.length >= minNeededLines) {
      setLiveAnalysis(cached);
      setHintError(null);
      setHintLoading(false);
      return;
    }

    // If background post-bot/boot analysis is already running for live play, wait for it instead of duplicating engine work
    if (isAnalyzing) {
      setHintError(null);
      return;
    }

    setHintError(null);
    setHintLoading(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        const cachedNow = preMoveAnalysisCacheRef.current.get(targetFen);
        if (cachedNow && cachedNow.depth >= 12 && cachedNow.lines.length >= minNeededLines) {
          if (hintRequestNonceRef.current === reqNonce && displayedFenRef.current === targetFen) {
            setLiveAnalysis(cachedNow);
            setHintLoading(false);
          }
          return;
        }
        try {
          const result = await stockfishService.analyzePosition(targetFen, {
            depth: 14,
            multiPv: 3,
            moveTimeMs: 700,
          });
          preMoveAnalysisCacheRef.current.set(targetFen, result);
          if (hintRequestNonceRef.current === reqNonce && displayedFenRef.current === targetFen) {
            setLiveAnalysis(result);
            setHintError(null);
          }
        } catch (err) {
          if (hintRequestNonceRef.current === reqNonce && displayedFenRef.current === targetFen) {
            setHintError(
              err instanceof Error ? err.message : 'Gagal menghitung langkah terbaik Stockfish.'
            );
          }
        } finally {
          if (hintRequestNonceRef.current === reqNonce) {
            setHintLoading(false);
          }
        }
      })();
    }, 160);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    showHintArrow,
    hideCoachVisuals,
    engineStatus,
    waitingForHintTurn,
    displayedFen,
    displayedChess,
    isAnalyzing,
    liveAnalysis?.fen,
  ]);

  const boardArrows: BoardArrow[] = useMemo(() => {
    if (hideCoachVisuals) return [];
    const arrows: BoardArrow[] = [];

    if (
      showHintArrow &&
      !waitingForHintTurn &&
      liveAnalysis?.fen === displayedFen &&
      liveAnalysis.bestMoveUci
    ) {
      arrows.push({
        from: liveAnalysis.bestMoveUci.slice(0, 2),
        to: liveAnalysis.bestMoveUci.slice(2, 4),
        color: 'green',
        opacity: 0.92,
      });
      const secondUci = liveAnalysis.lines[1]?.pvUci[0];
      if (secondUci && secondUci !== liveAnalysis.bestMoveUci) {
        arrows.push({
          from: secondUci.slice(0, 2),
          to: secondUci.slice(2, 4),
          color: 'blue',
          opacity: 0.55,
        });
      }
      return arrows;
    }

    // Automatic engine guidance inside a Post-Game / History What-If branch
    if (activeReviewStep && activeReviewStep.analyzed && activeReviewStep.nextLines.length > 0) {
      const firstUci = activeReviewStep.nextLines[0]?.pvUci[0];
      if (firstUci && firstUci.length >= 4) {
        arrows.push({
          from: firstUci.slice(0, 2),
          to: firstUci.slice(2, 4),
          color: 'green',
          opacity: 0.9,
        });
      }
      const secondUci = activeReviewStep.nextLines[1]?.pvUci[0];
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

    if (
      settings.showBestMoveArrow &&
      viewedMove &&
      viewedMove.isPlayerMove &&
      viewedMove.bestMoveUci &&
      viewedMove.bestMoveUci !== viewedMove.uci &&
      (viewedMove.classification === 'inaccuracy' ||
        viewedMove.classification === 'mistake' ||
        viewedMove.classification === 'miss' ||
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
  }, [hideCoachVisuals, showHintArrow, waitingForHintTurn, liveAnalysis, displayedFen, activeReviewStep, settings.showBestMoveArrow, viewedMove]);

  const boardMoveBadge = useMemo(() => {
    if (hideCoachVisuals) return null;
    if (activeReviewStep) {
      if (!activeReviewStep.analyzed || !activeReviewStep.classification) return null;
      return {
        square: activeReviewStep.to,
        classification: activeReviewStep.classification,
      };
    }
    if (!viewedMove || !viewedMove.isPlayerMove) return null;
    return {
      square: viewedMove.to,
      classification: viewedMove.classification,
    };
  }, [hideCoachVisuals, activeReviewStep, viewedMove]);

  const evaluateReviewBranchStep = useCallback(
    async (anchorPly: number, step: VariationStep, fullBranchSteps: VariationStep[]) => {
      if (engineStatus !== 'ready') return;
      const myNonce = ++reviewBranchNonceRef.current;
      setReviewBranchAnalyzing(true);
      try {
        let beforeAnalysis = preMoveAnalysisCacheRef.current.get(step.fenBefore) ?? null;
        if (!beforeAnalysis) {
          beforeAnalysis = await stockfishService.analyzePosition(step.fenBefore, {
            depth: 12,
            multiPv: 2,
            moveTimeMs: 420,
          });
          preMoveAnalysisCacheRef.current.set(step.fenBefore, beforeAnalysis);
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
          const cachedAfter = preMoveAnalysisCacheRef.current.get(step.fenAfter);
          if (cachedAfter && cachedAfter.lines.length >= 2) {
            afterAnalysis = cachedAfter;
          } else {
            afterAnalysis = await stockfishService.analyzePosition(step.fenAfter, {
              depth: 14,
              multiPv: 3,
              moveTimeMs: 650,
            });
            preMoveAnalysisCacheRef.current.set(step.fenAfter, afterAnalysis);
          }
        }

        const sanHistoryUpToStep = [
          ...movesRef.current.slice(0, anchorPly).map((m) => m.san),
          ...fullBranchSteps.slice(0, step.index + 1).map((s) => s.san),
        ];

        const evaluated = finalizeVariationStepAnalysis({
          step,
          beforeAnalysis,
          afterAnalysis,
          sanHistoryUpToStep,
          isStandardStart: gameStartFenRef.current === START_FEN,
        });

        setReviewBranches((prev) => {
          const list = prev[anchorPly];
          if (!list) return prev;
          const target = list[step.index];
          if (!target || target.uci !== step.uci) return prev;
          const nextList = [...list];
          nextList[step.index] = evaluated;
          return { ...prev, [anchorPly]: nextList };
        });
      } catch {
        // Keep branch playable even if engine analysis fails
      } finally {
        if (reviewBranchNonceRef.current === myNonce) {
          setReviewBranchAnalyzing(false);
        }
      }
    },
    [engineStatus]
  );

  const handleReviewBranchMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (!isReviewModeRef.current || isDisplayedPositionTerminalRef.current) {
        return false;
      }

      const res = applyVariationMove({
        startFen: gameStartFenRef.current,
        mainlineMoves: movesRef.current,
        viewPly: viewPlyRef.current,
        branchesByAnchor: reviewBranchesRef.current,
        activeBranch: activeReviewBranchRef.current,
        from,
        to,
        promotion,
      });

      if (!res.ok) return false;

      if (res.matchedMainlinePly !== null) {
        setActiveReviewBranch(null);
        setViewPly(res.matchedMainlinePly);
        setFocusedMovePly(res.matchedMainlinePly > 0 ? res.matchedMainlinePly : null);
        return true;
      }

      setReviewBranches(res.branchesByAnchor);
      setActiveReviewBranch(res.activeBranch);
      if (res.activeBranch) {
        setViewPly(res.activeBranch.anchorPly);
      }

      if (res.needsAnalysisStep && res.activeBranch && engineStatus === 'ready') {
        const branchList = res.branchesByAnchor[res.activeBranch.anchorPly] ?? [];
        void evaluateReviewBranchStep(res.activeBranch.anchorPly, res.needsAnalysisStep, branchList);
      }

      return true;
    },
    [engineStatus, evaluateReviewBranchStep]
  );

  const handlePlayReviewBranchUci = useCallback(
    (uci: string) => {
      if (!uci || uci.length < 4) return;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promo = (uci.length >= 5 ? uci[4] : undefined) as PieceType | undefined;
      handleReviewBranchMove(from, to, promo);
    },
    [handleReviewBranchMove]
  );

  const handleExitReviewBranch = useCallback(() => {
    if (activeReviewBranchRef.current) {
      const anchor = activeReviewBranchRef.current.anchorPly;
      setActiveReviewBranch(null);
      setViewPly(anchor);
      setFocusedMovePly(anchor > 0 ? anchor : null);
    }
  }, []);

  const handleDeleteReviewBranch = useCallback((anchorPly: number) => {
    setReviewBranches((prev) => {
      const next = { ...prev };
      delete next[anchorPly];
      return next;
    });
    if (activeReviewBranchRef.current?.anchorPly === anchorPly) {
      setActiveReviewBranch(null);
      setViewPly(anchorPly);
      setFocusedMovePly(anchorPly > 0 ? anchorPly : null);
    }
  }, []);

  const handleMarkDrillSolved = (
    drillId: string,
    lessonId: string,
    lessonDrillIds?: string[]
  ) => {
    setAcademyProgress((prev) => {
      const nextSolved = prev.solvedDrillIds.includes(drillId)
        ? prev.solvedDrillIds
        : [...prev.solvedDrillIds, drillId];

      const allDrillsDone =
        lessonDrillIds && lessonDrillIds.length > 0
          ? lessonDrillIds.every((id) => nextSolved.includes(id))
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

  const totalDrills = TOTAL_ACADEMY_DRILLS;

  const previewPlyOnly = useCallback((ply: number) => {
    setActiveReviewBranch(null);
    setViewPly(ply);
    setFocusedMovePly(ply > 0 ? ply : null);
    const rootFen = gameStartFenRef.current;
    const fen = ply === 0 ? rootFen : movesRef.current[ply - 1]?.fenAfter ?? rootFen;
    const cached = preMoveAnalysisCacheRef.current.get(fen);
    if (cached) {
      setLiveAnalysis(cached);
    }
  }, []);

  const jumpToMovePly = useCallback(
    (ply: number) => {
      previewPlyOnly(ply);
      const rootFen = gameStartFenRef.current;
      const fen = ply === 0 ? rootFen : movesRef.current[ply - 1]?.fenAfter ?? rootFen;
      const cached = preMoveAnalysisCacheRef.current.get(fen);
      if (!cached && engineStatus === 'ready') {
        void preAnalyzePosition(fen, sessionNonceRef.current);
      }
    },
    [previewPlyOnly, engineStatus, preAnalyzePosition]
  );

  const isViewingFinalMainlinePly = !activeReviewBranch && viewPly === moves.length;

  const displayedBranchFideStatus = useMemo(() => {
    if (!activeReviewBranch) return null;
    const prefixFens = [
      gameStartFen,
      ...moves.slice(0, activeReviewBranch.anchorPly).map((m) => m.fenAfter),
      ...activeReviewBranchSteps.slice(0, activeReviewBranch.cursor).map((s) => s.fenAfter),
    ];
    return evaluateFideStatus(prefixFens);
  }, [activeReviewBranch, gameStartFen, moves, activeReviewBranchSteps]);

  const isDisplayedPositionTerminal =
    displayedChess.isGameOver() ||
    (displayedBranchFideStatus?.isAutomaticOver ?? false) ||
    (isViewingFinalMainlinePly &&
      (liveFideStatus.isAutomaticOver || gameOverState?.result === 'draw'));

  useEffect(() => {
    isDisplayedPositionTerminalRef.current = isDisplayedPositionTerminal;
  }, [isDisplayedPositionTerminal]);

  const canBranchInPostGame = isReviewMode && !isDisplayedPositionTerminal;

  const canInteractWithBoard =
    engineStatus === 'ready' &&
    !isBotThinking &&
    !gameOverState &&
    !liveFideStatus.isAutomaticOver &&
    !isReviewMode &&
    isViewingLatest &&
    displayedChess.turn() === playerColor;

  const canPremoveNow =
    engineStatus === 'ready' &&
    !gameOverState &&
    !liveFideStatus.isAutomaticOver &&
    !isReviewMode &&
    isViewingLatest &&
    displayedChess.turn() !== playerColor;

  const handleClockTimeout = useCallback(
    (flaggedColor: PieceColor) => {
      if (gameOverState || isReviewModeRef.current) return;
      sessionNonceRef.current += 1;
      setQueuedPremove(null);
      setIsBotThinking(false);
      const result: SavedGameSummary['result'] = flaggedColor === playerColor ? 'loss' : 'win';
      const reason =
        flaggedColor === playerColor
          ? 'Waktu kamu habis (Kalah waktu / Flag)'
          : 'Waktu lawan habis (Menang waktu)';
      playChessSfx('gameEnd');
      setGameOverState({ result, reason });
      setIsReviewMode(false);
      setGameOverModalOpen(true);
      persistGame(movesRef.current, result, reason, playerColor, difficulty);
    },
    [gameOverState, playerColor, difficulty, persistGame]
  );

  const liveActiveTurn: PieceColor = useMemo(() => {
    try {
      return new Chess(currentLiveFen).turn() as PieceColor;
    } catch {
      return 'w';
    }
  }, [currentLiveFen]);

  const chessClock = useChessClock({
    presetId: timeControlId,
    running:
      activeTab === 'play' &&
      !gameOverState &&
      !isReviewMode &&
      !liveFideStatus.isAutomaticOver &&
      moves.length > 0,
    activeTurn: liveActiveTurn,
    onTimeout: handleClockTimeout,
    onLowTime: () => playChessSfx('clockLow'),
  });

  useEffect(() => {
    applyClockIncrementRef.current = chessClock.applyIncrementForSide;
    resetClockRef.current = chessClock.resetClock;
  }, [chessClock.applyIncrementForSide, chessClock.resetClock]);

  const opponentClockMs = opponentColor === 'w' ? chessClock.whiteMs : chessClock.blackMs;
  const playerClockMs = playerColor === 'w' ? chessClock.whiteMs : chessClock.blackMs;
  const isOpponentClockLow = opponentColor === 'w' ? chessClock.isWhiteLow : chessClock.isBlackLow;
  const isPlayerClockLow = playerColor === 'w' ? chessClock.isWhiteLow : chessClock.isBlackLow;

  const isToolsTabActive = TOOLS_TABS.has(activeTab);

  const engineBadgeLabel =
    engineStatus === 'loading'
      ? settings.engineVariant === 'sf19-full'
        ? engineDownloadProgress.status === 'downloading' && engineDownloadProgress.percent !== null
          ? `SF 19 Full ${engineDownloadProgress.percent}%`
          : 'Unduh SF 19 Full...'
        : 'Memuat WASM...'
      : engineStatus === 'error'
      ? 'Engine Gagal'
      : activeEngineVariant === 'sf19-full'
      ? 'SF 19 Full'
      : activeEngineVariant === 'sf19-nnue'
      ? 'SF 19 Lite'
      : 'SF 10';

  const handleDismissOnboarding = () => {
    setOnboardingOpen(false);
    if (!settings.onboardingDismissed) {
      setSettings((s) => ({ ...s, onboardingDismissed: true }));
    }
  };

  return (
    <div className="min-h-screen ui-canvas text-slate-100 flex flex-col">
      {/* Compact Sticky Header: <= 52px on Mobile, 64px on Desktop with 0 horizontal overflow at 1280px */}
      <header className="sticky top-0 z-30 border-b ui-header backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-[52px] lg:h-16 flex items-center justify-between gap-2 lg:gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab('play')}
            className="flex items-center gap-2 shrink-0 text-left group"
          >
            <div className="w-8 h-8 lg:w-9 lg:h-9 rounded-xl ui-brand-badge flex items-center justify-center shadow-lg text-white font-black text-base lg:text-lg shrink-0">
              ♞
            </div>
            <div className="leading-tight">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap group-hover:text-accent-light transition-colors">
                Karsa Catur
              </h1>
              <p className="text-[11px] text-slate-400 hidden 2xl:block whitespace-nowrap">
                Stockfish WASM + Hybrid AI Coach
              </p>
            </div>
          </button>

          {/* Desktop Navigation: 5 Primary Tabs + "Alat" Dropdown (Zero Overflow at 1280x800) */}
          <nav
            aria-label="Navigasi Utama"
            className="hidden lg:flex items-center gap-1 ui-surface border p-1 rounded-xl shrink-0"
          >
            <button
              type="button"
              onClick={() => setActiveTab('play')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'play' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Swords className="w-4 h-4 shrink-0" />
              <span>Bermain</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('review')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'review' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Link2 className="w-4 h-4 shrink-0" />
              <span>Review</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('academy')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'academy' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <GraduationCap className="w-4 h-4 shrink-0" />
              <span>Akademi</span>
              <span className="hidden xl:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-slate-950/60 text-accent-light">
                {academyProgress.solvedDrillIds.length}/{totalDrills}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('scouting')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'scouting' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <Radar className="w-4 h-4 shrink-0" />
              <span>Scouting</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                activeTab === 'history' ? 'btn-accent shadow' : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>Riwayat</span>
              {savedGames.length > 0 && (
                <span className="hidden xl:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-slate-950/60 text-slate-300">
                  {savedGames.length}
                </span>
              )}
            </button>

            {/* Dropdown "Alat" (Studio, Kustom, Explorer) */}
            <div ref={toolsDropdownRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={toolsMenuOpen}
                onClick={() => setToolsMenuOpen((o) => !o)}
                className={`px-2.5 xl:px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all whitespace-nowrap ${
                  isToolsTabActive ? 'btn-accent shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Wrench className="w-4 h-4 shrink-0" />
                <span>
                  {activeTab === 'studio'
                    ? 'Alat · Studio'
                    : activeTab === 'custom'
                    ? 'Alat · Kustom'
                    : activeTab === 'explorer'
                    ? 'Alat · Explorer'
                    : 'Alat'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${toolsMenuOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {toolsMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-2xl ui-surface-solid border border-slate-700/90 shadow-2xl p-1.5 space-y-1 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setActiveTab('studio')}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${
                      activeTab === 'studio'
                        ? 'bg-accent-soft text-accent-light border border-accent'
                        : 'text-slate-200 hover:bg-slate-800/80'
                    }`}
                  >
                    <Clapperboard className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <div>Motion Studio</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        Generator Video 3D MP4
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setActiveTab('custom')}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${
                      activeTab === 'custom'
                        ? 'bg-accent-soft text-accent-light border border-accent'
                        : 'text-slate-200 hover:bg-slate-800/80'
                    }`}
                  >
                    <Wrench className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <div>Papan Kustom</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        Susun Posisi &amp; Langkah Terbaik
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setActiveTab('explorer')}
                    className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2.5 transition-colors ${
                      activeTab === 'explorer'
                        ? 'bg-accent-soft text-accent-light border border-accent'
                        : 'text-slate-200 hover:bg-slate-800/80'
                    }`}
                  >
                    <Compass className="w-4 h-4 text-accent shrink-0" />
                    <div>
                      <div>Opening Explorer</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        3.911 Teori ECO &amp; Master DB
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </nav>

          {/* Right Action Controls (Engine badge + Help + Settings with explicit aria-label) */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              title={activeEngineName}
              className={`inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-mono px-2 sm:px-2.5 py-1.5 rounded-lg border whitespace-nowrap ${
                engineStatus === 'ready'
                  ? 'bg-accent-soft border-accent text-accent-light'
                  : engineStatus === 'error'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'ui-surface text-slate-400'
              }`}
            >
              {engineStatus === 'loading' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : engineStatus === 'ready' ? (
                <Cpu className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{engineBadgeLabel}</span>
            </div>

            <button
              type="button"
              onClick={() => setOnboardingOpen(true)}
              aria-label="Panduan Cepat"
              title="Panduan Cepat"
              className="p-2 rounded-xl ui-surface hover:border-accent border text-slate-300 hover:text-white transition-colors"
            >
              <HelpCircle className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Pengaturan"
              title="Pengaturan"
              className="relative px-2.5 sm:px-3 py-2 rounded-xl ui-surface hover:border-accent border text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">Pengaturan</span>
              <span
                title={
                  settings.geminiApiKey.trim()
                    ? 'Gemini API terhubung'
                    : 'Mode offline (belum ada API Key)'
                }
                className={`w-2 h-2 rounded-full ${
                  settings.geminiApiKey.trim() ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-4 sm:py-5">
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
            <div className="ui-surface border rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                {cloningOpponent ? (
                  <div
                    data-active-cloning-toolbar="true"
                    className="inline-flex flex-wrap items-center gap-2 rounded-xl bg-cyan-500/15 border border-cyan-400/45 px-3 py-1.5 text-xs"
                  >
                    <Swords className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    <span className="font-bold text-cyan-100">
                      VS Cloning: {cloningOpponent.displayUsername}
                    </span>
                    <span className="font-mono text-[11px] text-cyan-200/90">
                      (~{cloningOpponent.targetElo} Elo · {cloningOpponent.style.archetypeLabel})
                    </span>
                    <button
                      type="button"
                      data-exit-vs-cloning="true"
                      onClick={handleExitVsCloning}
                      className="ml-1 px-2 py-0.5 rounded-md bg-slate-900/80 hover:bg-slate-800 border border-cyan-400/40 text-[11px] font-semibold text-cyan-100"
                    >
                      Keluar
                    </button>
                  </div>
                ) : (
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
                      className="rounded-lg ui-surface-deep border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-accent focus:outline-none"
                    >
                      {DIFFICULTY_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.name} (~{preset.elo} Elo)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Time Control Selector */}
                <div className="flex items-center gap-1.5">
                  <label htmlFor="time-control-select" className="text-xs font-semibold text-slate-400 inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-accent" />
                    <span className="hidden sm:inline">Waktu:</span>
                  </label>
                  <select
                    id="time-control-select"
                    aria-label="Kontrol waktu permainan"
                    value={timeControlId}
                    onChange={(e) => {
                      const nextId = e.target.value as TimeControlId;
                      setTimeControlId(nextId);
                      setSettings((s) => ({ ...s, timeControlId: nextId }));
                    }}
                    className="rounded-lg ui-surface-deep border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-100 focus:border-accent focus:outline-none"
                  >
                    {TIME_CONTROL_PRESETS.map((tc) => (
                      <option key={tc.id} value={tc.id}>
                        {tc.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="inline-flex rounded-lg ui-surface-deep border border-slate-800 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => requestStartNewGame('w', difficulty)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      playerColor === 'w' ? 'bg-slate-200 text-slate-950' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Putih
                  </button>
                  <button
                    type="button"
                    onClick={() => requestStartNewGame('b', difficulty)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                      playerColor === 'b' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    Hitam
                  </button>
                </div>

                <div className="inline-flex rounded-lg ui-surface-deep border border-slate-800 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setSettings((s) => ({ ...s, coachMode: 'realtime' }))}
                    className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition-colors ${
                      settings.coachMode === 'realtime'
                        ? 'btn-accent'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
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
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    Mode Ujian
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => requestStartNewGame(playerColor, difficulty)}
                  className="px-3.5 py-1.5 rounded-xl btn-accent text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Permainan Baru
                </button>
              </div>
            </div>

            {reviewMetaLabel && (
              <div className="rounded-xl bg-accent-soft border border-accent px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-100">
                <span className="font-semibold">{reviewMetaLabel}</span>
                <button
                  type="button"
                  onClick={() => requestStartNewGame(playerColor, difficulty)}
                  className="font-semibold text-accent-light hover:text-white underline"
                >
                  Mulai Partai Standar Baru
                </button>
              </div>
            )}

            {/* Main 2-column Chess + Coach Workspace */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT: Board Column */}
              <div className="lg:col-span-7 xl:col-span-7 space-y-3">
                {/* Top Player Strip (Opponent) */}
                <div
                  className={`flex items-center justify-between px-3 py-2 rounded-xl ui-surface border max-w-[600px] mx-auto lg:mx-0 ${
                    cloningOpponent ? 'border-cyan-500/45' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {cloningOpponent?.avatar ? (
                      <img
                        src={cloningOpponent.avatar}
                        alt={cloningOpponent.displayUsername}
                        className="w-8 h-8 rounded-lg object-cover border border-cyan-400/50 shrink-0"
                      />
                    ) : (
                      <div
                        className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                          cloningOpponent
                            ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-300 font-extrabold text-xs'
                            : 'bg-slate-800 border-slate-700 text-accent'
                        }`}
                      >
                        {cloningOpponent ? (
                          cloningOpponent.displayUsername.slice(0, 2).toUpperCase()
                        ) : (
                          <Cpu className="w-4 h-4" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-1.5">
                        {cloningOpponent ? (
                          <>
                            <span className="truncate">
                              VS Cloning · {cloningOpponent.displayUsername}
                            </span>
                            <span className="text-cyan-300 font-mono text-xs">
                              (~{cloningOpponent.targetElo})
                            </span>
                            {cloningLastDecision && (
                              <span
                                data-cloning-move-source={cloningLastDecision.source}
                                title={cloningLastDecision.detailText}
                                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                                  cloningLastDecision.source === 'opening_book'
                                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                                    : 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                                }`}
                              >
                                {cloningLastDecision.badgeText}
                              </span>
                            )}
                          </>
                        ) : reviewOpponentLabel ? (
                          <span className="truncate">{reviewOpponentLabel}</span>
                        ) : (
                          <>
                            Stockfish {difficulty.name}{' '}
                            <span className="text-slate-400 font-mono text-xs">
                              (~{difficulty.elo})
                            </span>
                          </>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                        {isBotThinking ? (
                          <span className="text-accent inline-flex items-center gap-1">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            {cloningOpponent
                              ? `${cloningOpponent.displayUsername} (Clone) sedang memilih langkah...`
                              : 'Sedang berpikir (kamu bisa pasang premove sekarang)...'}
                          </span>
                        ) : cloningOpponent ? (
                          cloningLastDecision?.detailText ??
                          `${cloningOpponent.style.archetypeLabel} · Sampel ${cloningOpponent.sampleGames} game (${cloningOpponent.bookPositionCount} posisi buku asli)`
                        ) : (
                          difficulty.description
                        )}
                      </div>
                      <div className="mt-1">
                        <CapturedPiecesInline
                          side={materialSummary[opponentColor]}
                          opponentBoardPoints={materialSummary[playerColor].boardPoints}
                          showBoardPointsFallback={gameStartFen !== START_FEN}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {chessClock.isTimed && !isReviewMode && (
                      <div
                        data-chess-clock="opponent"
                        className={`px-2.5 py-1 rounded-lg font-mono text-sm font-extrabold border tabular-nums transition-colors ${
                          isOpponentClockLow
                            ? 'bg-rose-600/25 border-rose-500 text-rose-200 animate-pulse'
                            : liveActiveTurn === opponentColor && moves.length > 0 && !gameOverState
                            ? 'bg-accent-soft border-accent text-white'
                            : 'ui-surface-deep border-slate-700 text-slate-300'
                        }`}
                      >
                        {formatClockMs(opponentClockMs)}
                      </div>
                    )}
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded ui-surface-deep border border-slate-800 text-slate-300">
                      {playerColor === 'w' ? 'Hitam' : 'Putih'}
                    </span>
                  </div>
                </div>

                {/* Official FIDE Draw Claim Banner (#2) */}
                {!gameOverState &&
                  !isReviewMode &&
                  (liveFideStatus.claim.canClaimThreefold || liveFideStatus.claim.canClaimFiftyMove) && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-500/45 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100 max-w-[600px] mx-auto lg:mx-0">
                      <span className="inline-flex items-center gap-2 font-medium">
                        <Scale className="w-4 h-4 text-amber-400 shrink-0" />
                        {liveFideStatus.claim.canClaimThreefold
                          ? `Posisi identik terulang ${liveFideStatus.claim.repetitionCount}x (FIDE Pasal 9.2).`
                          : `Sudah ${liveFideStatus.claim.fullMovesWithoutProgress} langkah tanpa gerak pion/tangkapan (FIDE Pasal 9.3).`}
                      </span>
                      <div className="flex items-center gap-2">
                        {liveFideStatus.claim.canClaimThreefold && (
                          <button
                            type="button"
                            onClick={() => handleClaimFideDraw('threefold')}
                            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                          >
                            Klaim Remis (3x)
                          </button>
                        )}
                        {liveFideStatus.claim.canClaimFiftyMove && (
                          <button
                            type="button"
                            onClick={() => handleClaimFideDraw('fifty-move')}
                            className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                          >
                            Klaim Remis (50 Langkah)
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                {/* Queued Premove Status Banner (#1) */}
                {queuedPremove && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-500/45 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-rose-200 max-w-[600px] mx-auto lg:mx-0">
                    <span>
                      Premove terjadwal:{' '}
                      <strong className="font-mono text-white">
                        {queuedPremove.from} → {queuedPremove.to}
                      </strong>{' '}
                      (otomatis dieksekusi jika legal setelah lawan melangkah).
                    </span>
                    <button
                      type="button"
                      onClick={() => setQueuedPremove(null)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600/30 hover:bg-rose-600/50 text-rose-100 font-semibold"
                    >
                      <X className="w-3.5 h-3.5" />
                      Batal
                    </button>
                  </div>
                )}

                {activeReviewStep && activeReviewBranch ? (
                  <div
                    data-variation-banner="play-review"
                    className="rounded-xl bg-cyan-500/15 border border-cyan-400/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-100 max-w-[600px] mx-auto lg:mx-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <GitBranch className="w-4 h-4 text-cyan-300 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-bold text-cyan-200">Mode Cabang (What-If)</span>
                        <span className="text-slate-300">
                          {' '}
                          · Langkah {activeReviewBranch.cursor}/{activeReviewBranchSteps.length}
                          {replacedReviewMainlineMove
                            ? ` (menggantikan ${replacedReviewMainlineMove.moveNumber}${
                                replacedReviewMainlineMove.color === 'w' ? '.' : '...'
                              } ${replacedReviewMainlineMove.san})`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeReviewStep.analyzed && activeReviewStep.nextLines[0]?.pvUci[0] && (
                        <button
                          type="button"
                          onClick={() =>
                            handlePlayReviewBranchUci(activeReviewStep.nextLines[0].pvUci[0])
                          }
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1 transition-colors"
                        >
                          <Play className="w-3 h-3" />
                          Mainkan {activeReviewStep.nextLines[0].pvSan[0]}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleExitReviewBranch}
                        className="px-2.5 py-1 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-cyan-400/40 text-cyan-100 font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Kembali ke Partai Utama
                      </button>
                    </div>
                  </div>
                ) : (
                  !isViewingLatest && (
                    <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3.5 py-2 flex items-center justify-between gap-2 text-xs text-amber-200 max-w-[600px] mx-auto lg:mx-0">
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
                  )
                )}

                {/* EvalBar + Board Row */}
                <div className="flex items-stretch gap-2.5 max-w-[600px] mx-auto lg:mx-0">
                  {settings.showEvalBar && (
                    <div className="shrink-0">
                      <EvalBar
                        score={evalBarScore}
                        orientation={boardOrientation}
                        hidden={hideCoachVisuals}
                        isAnalyzing={
                          activeReviewStep
                            ? reviewBranchAnalyzing && !activeReviewStep.analyzed
                            : isAnalyzing
                        }
                      />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <ChessBoard
                      fen={displayedFen}
                      orientation={boardOrientation}
                      interactive={canBranchInPostGame || canInteractWithBoard}
                      allowedMoveColor={canBranchInPostGame ? 'both' : playerColor}
                      allowPremove={!isReviewMode && !gameOverState && canPremoveNow}
                      premoveColor={playerColor}
                      queuedPremove={queuedPremove}
                      onQueuePremove={setQueuedPremove}
                      lastMove={
                        activeReviewStep
                          ? { from: activeReviewStep.from, to: activeReviewStep.to }
                          : viewedMove
                          ? { from: viewedMove.from, to: viewedMove.to }
                          : null
                      }
                      moveBadge={boardMoveBadge}
                      arrows={boardArrows}
                      theme={settings.boardTheme}
                      onMove={canBranchInPostGame ? handleReviewBranchMove : handlePlayerMove}
                    />
                  </div>
                </div>

                {/* Bottom Player Strip (User) + FIDE 50-move clock indicator */}
                <div className="flex items-center justify-between px-3 py-2 rounded-xl ui-surface border max-w-[600px] mx-auto lg:mx-0">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-accent-soft border border-accent flex items-center justify-center text-accent-light font-bold text-xs">
                      ANDA
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-white flex flex-wrap items-center gap-2">
                        <span>Pemain ({playerColor === 'w' ? 'Putih' : 'Hitam'})</span>
                        {!gameOverState && liveFideStatus.claim.fullMovesWithoutProgress >= 10 && (
                          <span
                            title="Aturan 50 langkah FIDE (Pasal 9.3): klaim remis di 50, remis otomatis di 75"
                            className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700"
                          >
                            Jam 50-Langkah: {liveFideStatus.claim.fullMovesWithoutProgress}/50
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {gameOverState && !isReviewMode
                          ? 'Permainan berakhir • papan terkunci. Klik "Ulasan Permainan" untuk meninjau.'
                          : isReviewMode && isDisplayedPositionTerminal
                          ? 'Posisi akhir permainan terkunci • kembali ke langkah sebelumnya untuk coba variasi.'
                          : canBranchInPostGame
                          ? 'Mode Review • geser buah di papan untuk coba cabang variasi (What-If)'
                          : canInteractWithBoard
                          ? isTouchDevice
                            ? 'Giliran kamu • ketuk atau geser bidak untuk melangkah'
                            : 'Giliran kamu • klik-kanan & geser untuk panah kalkulasi'
                          : isBotThinking
                          ? 'Menunggu balasan • gerakkan buahmu sekarang untuk premove'
                          : 'Sedang meninjau riwayat langkah'}
                      </div>
                      <div className="mt-1">
                        <CapturedPiecesInline
                          side={materialSummary[playerColor]}
                          opponentBoardPoints={materialSummary[opponentColor].boardPoints}
                          showBoardPointsFallback={gameStartFen !== START_FEN}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    {chessClock.isTimed && !isReviewMode && (
                      <div
                        data-chess-clock="player"
                        className={`px-2.5 py-1 rounded-lg font-mono text-sm font-extrabold border tabular-nums transition-colors ${
                          isPlayerClockLow
                            ? 'bg-rose-600/25 border-rose-500 text-rose-200 animate-pulse'
                            : liveActiveTurn === playerColor && moves.length > 0 && !gameOverState
                            ? 'bg-accent-soft border-accent text-white'
                            : 'ui-surface-deep border-slate-700 text-slate-300'
                        }`}
                      >
                        {formatClockMs(playerClockMs)}
                      </div>
                    )}
                    {!hideCoachVisuals && playerStats.playerMoveCount > 0 && (
                      <div className="text-right">
                        <div className="text-[10px] text-slate-400 uppercase tracking-wider">Akurasi</div>
                        <div className="text-sm font-extrabold font-mono text-accent">
                          {playerStats.accuracy}%
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Board Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-2 max-w-[600px] mx-auto lg:mx-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleUndo}
                      disabled={
                        moves.length === 0 ||
                        isReviewMode ||
                        Boolean(gameOverState) ||
                        settings.coachMode === 'exam'
                      }
                      className="px-3 py-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                      Mundur
                    </button>

                    <button
                      type="button"
                      onClick={handleToggleBestMoveHint}
                      aria-pressed={showHintArrow}
                      data-hint-toggle="play"
                      disabled={hideCoachVisuals || (!showHintArrow && engineStatus !== 'ready')}
                      title="Aktifkan/matikan bantuan otomatis Stockfish untuk menampilkan 3 langkah terbaik setiap kali posisi berubah"
                      className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-35 transition-colors ${
                        showHintArrow
                          ? 'btn-accent border-transparent shadow'
                          : 'ui-surface hover:border-accent text-amber-300'
                      }`}
                    >
                      {showHintArrow &&
                      !waitingForHintTurn &&
                      (hintLoading || (isAnalyzing && liveAnalysis?.fen !== displayedFen)) ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Lightbulb className="w-3.5 h-3.5" />
                      )}
                      <span>{isReviewContext ? 'Langkah Terbaik' : 'Petunjuk'}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                          showHintArrow
                            ? 'bg-slate-950/30 text-white'
                            : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {showHintArrow ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setBoardOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                      className="px-3 py-2 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Balik Papan
                    </button>
                  </div>

                  {!isReviewMode && !gameOverState && (
                    <button
                      type="button"
                      data-finish-game="true"
                      onClick={requestEndAndReview}
                      disabled={moves.length === 0}
                      title={
                        moves.length === 0
                          ? 'Mainkan minimal 1 langkah untuk menyelesaikan permainan'
                          : 'Selesaikan permainan dan buka popup hasil serta opsi Ulasan Permainan'
                      }
                      className="px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 disabled:opacity-35 disabled:cursor-not-allowed text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      Selesaikan Permainan
                    </button>
                  )}

                  {gameOverState && !isReviewMode && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        data-reopen-gameover="true"
                        onClick={() => setGameOverModalOpen(true)}
                        className="px-3 py-2 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                      >
                        <Trophy className="w-3.5 h-3.5 text-amber-400" />
                        Lihat Hasil
                      </button>
                      <button
                        type="button"
                        data-enter-review="true"
                        onClick={handleEnterPostGameReview}
                        className="px-3.5 py-2 rounded-xl bg-[#81b64c] hover:bg-[#8ec555] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow"
                      >
                        <Star className="w-3.5 h-3.5 fill-current" />
                        Ulasan Permainan
                      </button>
                    </div>
                  )}
                </div>

                {/* On-demand Stockfish Top 3 Best Moves Panel (works in Live Play & Review Mode) */}
                {showHintArrow && !hideCoachVisuals && (
                  <div className="rounded-xl ui-surface border border-accent p-3.5 space-y-2 max-w-[600px] mx-auto lg:mx-0">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-accent-light inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                        Langkah Terbaik Komputer (Giliran{' '}
                        {displayedChess.turn() === 'w' ? 'Putih' : 'Hitam'})
                      </span>
                      {liveAnalysis?.fen === displayedFen && (
                        <span className="font-mono text-[11px] text-slate-400">
                          Depth {liveAnalysis.depth} · Panah hijau #1, biru #2
                        </span>
                      )}
                    </div>

                    {waitingForHintTurn ? (
                      <div className="flex items-center gap-2 text-xs text-slate-300 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        Menunggu giliranmu... Bantuan otomatis tetap aktif dan akan langsung menghitung langkah terbaik.
                      </div>
                    ) : hintLoading || (isAnalyzing && liveAnalysis?.fen !== displayedFen) ? (
                      <div className="flex items-center gap-2 text-xs text-slate-300 py-1">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        Stockfish sedang menghitung 3 garis terbaik...
                      </div>
                    ) : hintError ? (
                      <p className="text-xs text-amber-300">{hintError}</p>
                    ) : liveAnalysis?.fen === displayedFen && liveAnalysis.lines.length > 0 ? (
                      <div className="space-y-1.5 font-mono text-xs">
                        {liveAnalysis.lines.slice(0, 3).map((line) => (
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
                      <p className="text-xs text-slate-400">
                        Tidak ada variasi langkah legal tersedia.
                      </p>
                    )}
                  </div>
                )}

                {/* Post-Game Compact Banner (when game ended and popup was closed before entering Review) */}
                {gameOverState && !isReviewMode && (
                  <div
                    data-postgame-locked-banner="true"
                    className="ui-surface border border-slate-700 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 max-w-[600px] mx-auto lg:mx-0"
                  >
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                        <Trophy className="w-3.5 h-3.5" />
                        {gameOverState.result === 'win'
                          ? 'Anda Menang!'
                          : gameOverState.result === 'loss'
                          ? 'Anda Kalah'
                          : gameOverState.result === 'draw'
                          ? 'Permainan Remis!'
                          : 'Permainan Selesai'}
                      </span>
                      <p className="text-xs sm:text-sm text-slate-200 mt-0.5">{gameOverState.reason}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={handleEnterPostGameReview}
                        className="px-3.5 py-2 rounded-xl bg-[#81b64c] hover:bg-[#8ec555] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <Star className="w-3.5 h-3.5 fill-current" />
                        Ulasan Permainan
                      </button>
                      <button
                        type="button"
                        onClick={handleRematchFromGameOver}
                        className="px-3 py-2 rounded-xl ui-surface-deep hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Tanding Ulang
                      </button>
                    </div>
                  </div>
                )}

                {/* Post-Game Review Summary & Scrubbable Advantage Chart */}
                {isReviewMode && (
                  <div
                    ref={postGameReviewRef}
                    data-postgame-review-panel="true"
                    className="ui-surface border border-accent rounded-2xl p-4 space-y-4 max-w-[600px] mx-auto lg:mx-0"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
                          <CheckCircle2 className="w-4 h-4" />
                          Laporan Review Pasca-Pertandingan
                        </span>
                        <h3 className="text-base font-bold text-white mt-0.5">
                          {gameOverState?.reason ?? 'Ringkasan Evaluasi Partai'}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="px-3.5 py-2 rounded-xl ui-surface-deep border border-slate-800 text-center">
                          <div className="text-[10px] text-slate-400 uppercase">Akurasi Kamu</div>
                          <div className="text-lg font-extrabold font-mono text-accent">
                            {playerStats.accuracy}%
                          </div>
                        </div>
                        {moves.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const oppLabel =
                                reviewOpponentLabel ??
                                (cloningOpponent
                                  ? `Clone ${cloningOpponent.displayUsername}`
                                  : `Stockfish ${difficulty.name}`);
                              const whiteName = playerColor === 'w' ? 'Kamu' : oppLabel;
                              const blackName = playerColor === 'b' ? 'Kamu' : oppLabel;
                              const resStr =
                                gameOverState?.result === 'draw'
                                  ? '1/2-1/2'
                                  : gameOverState?.result === 'win'
                                  ? playerColor === 'w'
                                    ? '1-0'
                                    : '0-1'
                                  : gameOverState?.result === 'loss'
                                  ? playerColor === 'w'
                                    ? '0-1'
                                    : '1-0'
                                  : undefined;
                              const src = moveRecordsToMotionSource({
                                moves,
                                startFen: gameStartFen,
                                whiteName,
                                blackName,
                                result: resStr,
                                recommendedOrientation: playerColor,
                              });
                              setMotionEditSource(src);
                              setActiveTab('studio');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="px-3 py-2 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-200 text-xs font-semibold inline-flex items-center gap-1.5"
                          >
                            <Clapperboard className="w-3.5 h-3.5" />
                            Buat Motion Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleRematchFromGameOver}
                          className="px-3 py-2 rounded-xl ui-surface-deep hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Tanding Ulang
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                      {(
                        [
                          'brilliant',
                          'great',
                          'best',
                          'inaccuracy',
                          'mistake',
                          'miss',
                          'blunder',
                        ] as MoveClassification[]
                      ).map((cls) => {
                        const meta = CLASSIFICATION_META[cls];
                        return (
                          <div
                            key={cls}
                            title={meta.label}
                            className="rounded-xl ui-surface-deep border border-slate-800 px-1.5 py-2 text-center"
                          >
                            <div className={`text-xs font-extrabold ${meta.textClass}`}>{meta.symbol}</div>
                            <div className="text-base font-mono font-bold text-white mt-0.5">
                              {playerStats.counts[cls]}
                            </div>
                            <div className="text-[10px] text-slate-400">{meta.shortLabel}</div>
                          </div>
                        );
                      })}
                    </div>

                    <AdvantageChart
                      moves={moves}
                      selectedPly={viewPly}
                      onSelectPly={previewPlyOnly}
                      onScrubEnd={jumpToMovePly}
                    />
                  </div>
                )}
              </div>

              {/* RIGHT: AI Coach + Move List Column */}
              <div className="lg:col-span-5 xl:col-span-5 space-y-4">
                {activeReviewStep && activeReviewBranch && (
                  <div className="ui-surface border border-cyan-500/45 rounded-2xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] text-cyan-300 font-semibold inline-flex items-center gap-1.5">
                          <GitBranch className="w-3.5 h-3.5" />
                          Cabang Variasi · Langkah ke-{activeReviewStep.moveNumber} (
                          {activeReviewStep.color === 'w' ? 'Putih' : 'Hitam'})
                        </div>
                        <div className="text-lg font-extrabold font-mono text-white mt-0.5 flex flex-wrap items-center gap-2">
                          <span>{activeReviewStep.san}</span>
                          {activeReviewStep.analyzed && activeReviewStep.classification ? (
                            <span
                              className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                                CLASSIFICATION_META[activeReviewStep.classification].borderClass
                              } ${CLASSIFICATION_META[activeReviewStep.classification].surfaceClass} ${
                                CLASSIFICATION_META[activeReviewStep.classification].textClass
                              }`}
                            >
                              {CLASSIFICATION_META[activeReviewStep.classification].symbol}{' '}
                              {CLASSIFICATION_META[activeReviewStep.classification].label}
                            </span>
                          ) : (
                            <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 inline-flex items-center gap-1">
                              <Loader2 className="w-3 h-3 animate-spin text-accent" />
                              Mengevaluasi...
                            </span>
                          )}
                        </div>
                      </div>
                      {activeReviewStep.analyzed &&
                        activeReviewStep.evalBefore &&
                        activeReviewStep.evalAfter && (
                          <div className="text-right font-mono text-xs shrink-0">
                            <div className="text-slate-400 text-[10px]">Evaluasi Cabang</div>
                            <div className="text-slate-200 font-bold">
                              {formatEngineScore(activeReviewStep.evalBefore)} →{' '}
                              <span className="text-cyan-300">
                                {formatEngineScore(activeReviewStep.evalAfter)}
                              </span>
                            </div>
                          </div>
                        )}
                    </div>

                    <p className="text-xs text-slate-200 leading-relaxed rounded-xl ui-surface-deep border border-slate-800 p-3">
                      {activeReviewStep.deterministicCoach}
                    </p>

                    <div className="rounded-xl bg-emerald-500/8 border border-emerald-500/30 p-3 space-y-2">
                      <div className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5">
                        <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                        Arah Lanjutan Engine (Giliran{' '}
                        {displayedChess.turn() === 'w' ? 'Putih' : 'Hitam'})
                      </div>
                      {!activeReviewStep.analyzed ? (
                        <div className="flex items-center gap-2 text-xs text-slate-300">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                          Stockfish sedang menghitung lanjutan terbaik...
                        </div>
                      ) : activeReviewStep.nextLines.length > 0 ? (
                        <div className="space-y-1.5 font-mono text-xs">
                          {activeReviewStep.nextLines.map((line) => (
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
                                    onClick={() => handlePlayReviewBranchUci(line.pvUci[0])}
                                    className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-sans font-semibold"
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
                          Posisi di cabang ini sudah berakhir.
                        </p>
                      )}
                    </div>
                  </div>
                )}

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
                  onRequestGeminiForMove={(rec) =>
                    void requestGeminiForMove(rec, sessionNonceRef.current)
                  }
                  onAskQuestion={(q) => void handleAskCoachQuestion(q)}
                  onOpenSettings={() => setSettingsOpen(true)}
                />

                {/* Move History Sheet & Navigation */}
                <div className="ui-surface border rounded-2xl overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 ui-surface-deep">
                    <span className="text-xs font-bold text-slate-200 inline-flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-accent" />
                      Notasi Langkah ({moves.length} ply)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-copy-pgn="true"
                        onClick={() => void handleCopyLivePgn()}
                        disabled={moves.length === 0}
                        title={
                          moves.length === 0
                            ? 'Mainkan minimal 1 langkah untuk menyalin PGN'
                            : 'Salin notasi PGN lengkap ke clipboard'
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-35 disabled:cursor-not-allowed transition-colors ${
                          pgnCopied
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
                        }`}
                      >
                        {pgnCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span>PGN Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin PGN</span>
                          </>
                        )}
                      </button>

                      <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => jumpToMovePly(0)}
                        disabled={!activeReviewBranch && viewPly === 0}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                      >
                        <ChevronFirst className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = stepVariationBack({
                            activeBranch: activeReviewBranch,
                            viewPly,
                          });
                          setActiveReviewBranch(next.activeBranch);
                          if (!next.activeBranch) {
                            jumpToMovePly(next.viewPly);
                          }
                        }}
                        disabled={!activeReviewBranch && viewPly === 0}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const next = stepVariationForward({
                            activeBranch: activeReviewBranch,
                            branchesByAnchor: reviewBranches,
                            viewPly,
                            mainlineLength: moves.length,
                          });
                          setActiveReviewBranch(next.activeBranch);
                          if (!next.activeBranch) {
                            jumpToMovePly(next.viewPly);
                          }
                        }}
                        disabled={
                          activeReviewBranch
                            ? activeReviewBranch.cursor >= activeReviewBranchSteps.length
                            : viewPly >= moves.length
                        }
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (activeReviewBranch && activeReviewBranchSteps.length > 0) {
                            setActiveReviewBranch({
                              anchorPly: activeReviewBranch.anchorPly,
                              cursor: activeReviewBranchSteps.length,
                            });
                          } else {
                            jumpToMovePly(moves.length);
                          }
                        }}
                        disabled={
                          activeReviewBranch
                            ? activeReviewBranch.cursor >= activeReviewBranchSteps.length
                            : viewPly >= moves.length
                        }
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 text-slate-200"
                      >
                        <ChevronLast className="w-3.5 h-3.5" />
                      </button>
                      </div>
                    </div>
                  </div>

                    <div className="max-h-56 overflow-y-auto p-2">
                    {reviewBranches[0] && reviewBranches[0].length > 0 && (
                      <div className="mb-1.5 font-mono text-xs">
                        <div
                          key="play-branch-0"
                          className="my-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2 py-1 flex flex-wrap items-center justify-between gap-1"
                        >
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[10px] font-sans font-bold text-cyan-300 inline-flex items-center gap-1 mr-1">
                              <GitBranch className="w-3 h-3" />
                              Cabang Awal:
                            </span>
                            {reviewBranches[0].map((step, idx) => {
                              const isCur =
                                activeReviewBranch?.anchorPly === 0 &&
                                activeReviewBranch.cursor === idx + 1;
                              return (
                                <button
                                  key={`${step.index}-${step.uci}`}
                                  type="button"
                                  onClick={() => {
                                    setViewPly(0);
                                    setActiveReviewBranch({ anchorPly: 0, cursor: idx + 1 });
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[11px] inline-flex items-center gap-1 ${
                                    isCur
                                      ? 'bg-cyan-500 text-slate-950 font-bold'
                                      : 'bg-slate-900/70 text-cyan-100 hover:bg-slate-800'
                                  }`}
                                >
                                  <span>{formatVariationMoveLabel(step, idx === 0)}</span>
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteReviewBranch(0)}
                            title="Hapus cabang awal"
                            aria-label="Hapus cabang awal"
                            className="p-0.5 rounded text-slate-400 hover:text-rose-300"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                    {moveRows.length === 0 ? (
                      <div className="py-6 text-center text-xs text-slate-500">
                        Belum ada langkah. Mulai dengan menggerakkan buah di papan.
                      </div>
                    ) : (
                      <div className="space-y-0.5 font-mono text-xs">
                        {moveRows.map((row) => {
                          const branchW = row.white ? reviewBranches[row.white.ply] : undefined;
                          const branchB = row.black ? reviewBranches[row.black.ply] : undefined;
                          const renderBranchRow = (anchorPly: number, steps: VariationStep[]) => (
                            <div
                              key={`play-branch-${anchorPly}`}
                              className="ml-4 my-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 px-2 py-1 flex flex-wrap items-center justify-between gap-1"
                            >
                              <div className="flex flex-wrap items-center gap-1">
                                <span className="text-[10px] font-sans font-bold text-cyan-300 inline-flex items-center gap-1 mr-1">
                                  <GitBranch className="w-3 h-3" />
                                  Cabang:
                                </span>
                                {steps.map((step, idx) => {
                                  const isCur =
                                    activeReviewBranch?.anchorPly === anchorPly &&
                                    activeReviewBranch.cursor === idx + 1;
                                  return (
                                    <button
                                      key={`${step.index}-${step.uci}`}
                                      type="button"
                                      onClick={() => {
                                        setViewPly(anchorPly);
                                        setActiveReviewBranch({ anchorPly, cursor: idx + 1 });
                                      }}
                                      className={`px-1.5 py-0.5 rounded text-[11px] inline-flex items-center gap-1 ${
                                        isCur
                                          ? 'bg-cyan-500 text-slate-950 font-bold'
                                          : 'bg-slate-900/70 text-cyan-100 hover:bg-slate-800'
                                      }`}
                                    >
                                      <span>{formatVariationMoveLabel(step, idx === 0)}</span>
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeleteReviewBranch(anchorPly)}
                                title="Hapus cabang ini"
                                className="p-0.5 rounded text-slate-400 hover:text-rose-300"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );

                          return (
                            <div key={row.moveNumber}>
                              <div className="grid grid-cols-12 items-center rounded-lg px-2 py-1 hover:bg-slate-800/40">
                                <span className="col-span-2 text-slate-500">{row.moveNumber}.</span>
                                {row.white ? (
                                  <button
                                    type="button"
                                    onClick={() => jumpToMovePly(row.white!.ply)}
                                    className={`col-span-5 text-left px-2 py-0.5 rounded flex items-center justify-between gap-1 transition-colors ${
                                      !activeReviewBranch && viewPly === row.white.ply
                                        ? 'bg-accent-soft text-white font-bold'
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
                                      !activeReviewBranch && viewPly === row.black.ply
                                        ? 'bg-accent-soft text-white font-bold'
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
                              {branchW && branchW.length > 0 && renderBranchRow(row.white!.ply, branchW)}
                              {branchB && branchB.length > 0 && renderBranchRow(row.black!.ply, branchB)}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: REVIEW GAME DARI LINK CHESS.COM / PGN                          */}
        {/* ===================================================================== */}
        {activeTab === 'review' && (
          <ErrorBoundary
            key={`err-review-${tabResetNonce.review ?? 0}`}
            scopeLabel="Review Game"
            onResetTab={() => setTabResetNonce((p) => ({ ...p, review: (p.review ?? 0) + 1 }))}
          >
            <Suspense fallback={<TabLoadingFallback label="Review Game" />}>
              <LinkGameReviewView
                boardTheme={settings.boardTheme}
                engineReady={engineStatus === 'ready'}
                activeEngineLabel={engineBadgeLabel}
                geminiApiKey={settings.geminiApiKey}
                geminiModel={settings.geminiModel}
                onOpenSettings={() => setSettingsOpen(true)}
                onCreateMotionEdit={(src) => {
                  setMotionEditSource(src);
                  setActiveTab('studio');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* ===================================================================== */}
        {/* TAB 3: MOTION CHESS EDIT STUDIO (persisted state, releases WebGL when hidden) */}
        {/* ===================================================================== */}
        {activeTab === 'studio' && (
          <ErrorBoundary
            key={`err-studio-${tabResetNonce.studio ?? 0}`}
            scopeLabel="Motion Studio"
            onResetTab={() => setTabResetNonce((p) => ({ ...p, studio: (p.studio ?? 0) + 1 }))}
          >
            <Suspense fallback={<TabLoadingFallback label="Motion Chess Edit Studio" />}>
              <MotionEditStudioView
                initialSource={motionEditSource}
                engineReady={engineStatus === 'ready'}
                persistedState={persistedStudioState}
                onPersistState={setPersistedStudioState}
                onClearInitialSource={() => setMotionEditSource(null)}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* ===================================================================== */}
        {/* TAB 4: PAPAN KUSTOM (Mount-once CSS hidden to preserve edited positions) */}
        {/* ===================================================================== */}
        {visitedTabs.custom && (
          <div className={activeTab === 'custom' ? '' : 'hidden'}>
            <ErrorBoundary
              key={`err-custom-${tabResetNonce.custom ?? 0}`}
              scopeLabel="Papan Kustom"
              onResetTab={() => setTabResetNonce((p) => ({ ...p, custom: (p.custom ?? 0) + 1 }))}
            >
              <Suspense fallback={<TabLoadingFallback label="Papan Kustom" />}>
                <CustomBoardView
                  boardTheme={settings.boardTheme}
                  engineReady={engineStatus === 'ready'}
                  onPlayAgainstStockfish={(fen, chosenColor) =>
                    requestPracticeCustomFen(fen, chosenColor)
                  }
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 5: AKADEMI TEORI & LATIHAN INTERAKTIF                             */}
        {/* ===================================================================== */}
        {activeTab === 'academy' && (
          <ErrorBoundary
            key={`err-academy-${tabResetNonce.academy ?? 0}`}
            scopeLabel="Akademi Catur"
            onResetTab={() => setTabResetNonce((p) => ({ ...p, academy: (p.academy ?? 0) + 1 }))}
          >
            <Suspense fallback={<TabLoadingFallback label="Akademi Catur" />}>
              <AcademyView
                progress={academyProgress}
                boardTheme={settings.boardTheme}
                onMarkDrillSolved={handleMarkDrillSolved}
                onMarkLessonCompleted={handleMarkLessonCompleted}
                onOpenExplorer={() => setActiveTab('explorer')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* ===================================================================== */}
        {/* TAB 6: ANALISIS MANDIRI & OPENING EXPLORER                            */}
        {/* ===================================================================== */}
        {activeTab === 'explorer' && (
          <ErrorBoundary
            key={`err-explorer-${tabResetNonce.explorer ?? 0}`}
            scopeLabel="Opening Explorer"
            onResetTab={() => setTabResetNonce((p) => ({ ...p, explorer: (p.explorer ?? 0) + 1 }))}
          >
            <Suspense fallback={<TabLoadingFallback label="Opening Explorer" />}>
              <OpeningExplorerView
                boardTheme={settings.boardTheme}
                engineReady={engineStatus === 'ready'}
                onPracticePosition={(fen, sanMoves, orient) =>
                  requestPracticeFromExplorer(fen, sanMoves, orient)
                }
                onOpenCustomBoard={() => setActiveTab('custom')}
              />
            </Suspense>
          </ErrorBoundary>
        )}

        {/* ===================================================================== */}
        {/* TAB 7: SCOUTING AKUN CHESS.COM (Mount-once CSS hidden to preserve results) */}
        {/* ===================================================================== */}
        {visitedTabs.scouting && (
          <div className={activeTab === 'scouting' ? '' : 'hidden'}>
            <ErrorBoundary
              key={`err-scouting-${tabResetNonce.scouting ?? 0}`}
              scopeLabel="Scouting"
              onResetTab={() => setTabResetNonce((p) => ({ ...p, scouting: (p.scouting ?? 0) + 1 }))}
            >
              <Suspense fallback={<TabLoadingFallback label="Scouting Chess.com" />}>
                <ScoutingView
                  boardTheme={settings.boardTheme}
                  geminiApiKey={settings.geminiApiKey}
                  geminiModel={settings.geminiModel}
                  engineReady={engineStatus === 'ready'}
                  activeEngineLabel={engineBadgeLabel}
                  initialUsername={scoutingUsername}
                  onUsernameChange={(user) =>
                    navigate('scouting', { scoutingUsername: user, replace: false })
                  }
                  onOpenSettings={() => setSettingsOpen(true)}
                  onStartVsCloning={requestStartVsCloning}
                  onCreateMotionEdit={(src) => {
                    setMotionEditSource(src);
                    setActiveTab('studio');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 8: RIWAYAT & PROGRES                                              */}
        {/* ===================================================================== */}
        {activeTab === 'history' && (
          <ErrorBoundary
            key={`err-history-${tabResetNonce.history ?? 0}`}
            scopeLabel="Riwayat Partai"
            onResetTab={() => setTabResetNonce((p) => ({ ...p, history: (p.history ?? 0) + 1 }))}
          >
            <Suspense fallback={<TabLoadingFallback label="Riwayat Partai" />}>
              <ReviewHistoryView
                games={savedGames}
                academyProgress={academyProgress}
                onOpenReview={handleOpenSavedReview}
                onDeleteGame={(id) => setSavedGames(deleteSavedGame(id))}
                onGoToAcademy={() => setActiveTab('academy')}
                onGoToPlay={() => setActiveTab('play')}
              />
            </Suspense>
          </ErrorBoundary>
        )}
      </main>

      {/* Global Legal & Open-Source Attribution Footer */}
      <GlobalLegalFooter
        onOpenDoc={(tab) => setLegalDocTab(tab)}
        onOpenOnboarding={() => setOnboardingOpen(true)}
      />

      {/* Mobile "Lainnya" Drawer Sheet */}
      {mobileMoreOpen && (
        <div
          className="no-print fixed inset-0 z-40 lg:hidden bg-slate-950/70 backdrop-blur-xs flex items-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMoreOpen(false);
          }}
        >
          <div className="w-full ui-surface-solid border-t border-slate-700 rounded-t-2xl p-4 pb-20 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Menu Alat &amp; Lainnya
              </span>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                aria-label="Tutup menu lainnya"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: 'studio' as NavTab, label: 'Motion Studio', sub: 'Video 3D MP4', icon: Clapperboard },
                  { id: 'custom' as NavTab, label: 'Papan Kustom', sub: 'Editor & Engine', icon: Wrench },
                  { id: 'explorer' as NavTab, label: 'Opening Explorer', sub: '3.911 Teori ECO', icon: Compass },
                  {
                    id: 'history' as NavTab,
                    label: `Riwayat (${savedGames.length})`,
                    sub: 'Progres & Review',
                    icon: History,
                  },
                ]
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`p-3 rounded-xl border text-left flex items-center gap-2.5 min-h-[54px] transition-colors ${
                      active
                        ? 'bg-accent-soft border-accent text-accent-light'
                        : 'ui-surface-deep border-slate-800 text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0 text-accent" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{item.label}</div>
                      <div className="text-[10px] text-slate-400 truncate">{item.sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi Bawah Mobile"
        className="no-print fixed bottom-0 inset-x-0 z-30 lg:hidden ui-header border-t backdrop-blur-md"
      >
        <div className="grid grid-cols-5 h-14 max-w-lg mx-auto">
          {(
            [
              { id: 'play' as NavTab, label: 'Bermain', icon: Swords },
              { id: 'academy' as NavTab, label: 'Akademi', icon: GraduationCap },
              { id: 'scouting' as NavTab, label: 'Scouting', icon: Radar },
              { id: 'review' as NavTab, label: 'Review', icon: Link2 },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
                  active ? 'text-accent-light' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMoreOpen((o) => !o)}
            aria-expanded={mobileMoreOpen}
            className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold transition-colors ${
              mobileMoreOpen || isToolsTabActive || activeTab === 'history'
                ? 'text-accent-light'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Menu className="w-4 h-4" />
            <span>Lainnya</span>
          </button>
        </div>
      </nav>

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            activeEngineName={activeEngineName}
            engineFallbackNotice={engineFallbackNotice}
            onUpdate={(next) => setSettings(next)}
            onBackupRestored={(restored) => {
              setSettings(restored.settings);
              setAcademyProgress(restored.academyProgress);
              setSavedGames(restored.savedGames);
            }}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      <OnboardingModal
        open={onboardingOpen}
        onSelectTrack={(tab) => {
          handleDismissOnboarding();
          setActiveTab(tab);
        }}
        onDismiss={handleDismissOnboarding}
      />

      <LegalModal
        activeTab={legalDocTab}
        onSelectTab={(tab) => setLegalDocTab(tab)}
        onClose={() => setLegalDocTab(null)}
      />

      <ConfirmModal
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        message={pendingConfirm?.message ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel}
        tone={pendingConfirm?.tone}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const fn = pendingConfirm?.action;
          setPendingConfirm(null);
          fn?.();
        }}
      />

      <GameOverModal
        open={gameOverModalOpen && Boolean(gameOverState)}
        result={gameOverState?.result ?? 'unfinished'}
        reason={gameOverState?.reason ?? ''}
        accuracy={playerStats.accuracy}
        playerMoveCount={playerStats.playerMoveCount}
        opponentLabel={
          reviewOpponentLabel ??
          (cloningOpponent
            ? `VS Cloning · ${cloningOpponent.displayUsername} (~${cloningOpponent.targetElo})`
            : `Stockfish ${difficulty.name} (~${difficulty.elo})`)
        }
        counts={playerStats.counts}
        isFinalizingAnalysis={playerStats.hasProvisionalPlayerMoves}
        onReview={handleEnterPostGameReview}
        onRematch={handleRematchFromGameOver}
        onClose={() => setGameOverModalOpen(false)}
      />
    </div>
  );
}

export default App;
