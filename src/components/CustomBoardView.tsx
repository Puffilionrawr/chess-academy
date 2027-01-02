import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Eraser,
  Eye,
  EyeOff,
  Hand,
  Lightbulb,
  Loader2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  Undo2,
  Wrench,
} from 'lucide-react';
import { useTouchDevice } from '../hooks/useTouchDevice';
import { stockfishService } from '../services/stockfishEngine';
import type {
  BoardArrow,
  EngineAnalysis,
  EngineScore,
  PieceColor,
  PieceType,
} from '../types/chess';
import {
  CUSTOM_BOARD_PRESETS,
  type CustomBoardState,
  EDITOR_FILES,
  EDITOR_RANKS,
  ONLY_KINGS_FEN,
  type PlacedPiece,
  STANDARD_START_FEN,
  fenToCustomBoardState,
  getAvailableCastlingRights,
  getCandidateEnPassantSquares,
  movePieceOnCustomBoard,
  placePieceOnCustomBoard,
  validateCustomPosition,
} from '../utils/boardEditor';
import { PIECE_NAMES_ID, formatEngineScore } from '../utils/chessHelpers';
import { computeMaterialSummary } from '../utils/material';
import { ChessBoard, type BoardTheme } from './ChessBoard';
import { ChessPieceSvg } from './ChessPieces';
import { EvalBar } from './EvalBar';
import { MaterialStrip } from './MaterialStrip';

interface CustomBoardViewProps {
  boardTheme: BoardTheme;
  engineReady: boolean;
  onPlayAgainstStockfish: (fen: string, playerColor: PieceColor) => void;
}

type EditorTool =
  | { kind: 'move' }
  | { kind: 'erase' }
  | { kind: 'piece'; piece: PlacedPiece };

type WorkspaceMode = 'edit' | 'play';

interface SandboxMoveItem {
  ply: number;
  san: string;
  uci: string;
  from: string;
  to: string;
  color: PieceColor;
  fenAfter: string;
}

const BOARD_PALETTES: Record<
  BoardTheme,
  { light: string; dark: string; lightCoord: string; darkCoord: string }
> = {
  emerald: {
    light: '#e8eedd',
    dark: '#5d8a66',
    lightCoord: '#466c4e',
    darkCoord: '#e8eedd',
  },
  walnut: {
    light: '#f0d9b5',
    dark: '#b58863',
    lightCoord: '#8b5e3c',
    darkCoord: '#f0d9b5',
  },
  slate: {
    light: '#dbe4ee',
    dark: '#64748b',
    lightCoord: '#475569',
    darkCoord: '#e2e8f0',
  },
};

const PALETTE_ORDER: PieceType[] = ['k', 'q', 'r', 'b', 'n', 'p'];

function squareToSvgCenter(square: string, orientation: PieceColor): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = parseInt(square[1], 10) - 1;
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? 7 - rankIdx : rankIdx;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export const CustomBoardView: React.FC<CustomBoardViewProps> = ({
  boardTheme,
  engineReady,
  onPlayAgainstStockfish,
}) => {
  const [editorHistory, setEditorHistory] = useState<{
    current: CustomBoardState;
    undoStack: CustomBoardState[];
  }>(() => ({
    current: fenToCustomBoardState(ONLY_KINGS_FEN)!,
    undoStack: [],
  }));
  const boardState = editorHistory.current;
  const undoStack = editorHistory.undoStack;
  const [orientation, setOrientation] = useState<PieceColor>('w');
  const [activeTool, setActiveTool] = useState<EditorTool>({
    kind: 'piece',
    piece: { type: 'q', color: 'w' },
  });
  const [selectedMoveSource, setSelectedMoveSource] = useState<Square | null>(null);
  const [dragHoverSquare, setDragHoverSquare] = useState<Square | null>(null);

  // Workspace mode: 'edit' (place/move/delete pieces freely) vs 'play' (test legal moves on custom position)
  const [mode, setMode] = useState<WorkspaceMode>('edit');
  const [sandboxMoves, setSandboxMoves] = useState<SandboxMoveItem[]>([]);

  // FEN input/copy helpers
  const [fenDraft, setFenDraft] = useState<string>(ONLY_KINGS_FEN);
  const [fenInputError, setFenInputError] = useState<string | null>(null);
  const [copiedFen, setCopiedFen] = useState(false);

  // Engine analysis state
  const [autoAnalyze, setAutoAnalyze] = useState<boolean>(true);
  const [showArrows, setShowArrows] = useState<boolean>(true);
  const [analysis, setAnalysis] = useState<EngineAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [playBotColor, setPlayBotColor] = useState<PieceColor>('w');
  const [mobileHeroExpanded, setMobileHeroExpanded] = useState<boolean>(false);
  const isTouchDevice = useTouchDevice();

  const analysisNonceRef = useRef<number>(0);
  const analysisCacheRef = useRef<Map<string, EngineAnalysis>>(new Map());
  const dragSourceSquareRef = useRef<Square | null>(null);
  const dragCancelledByEscapeRef = useRef<boolean>(false);

  // Clear local engine cache when Stockfish restarts/switches variants
  useEffect(() => {
    if (!engineReady) {
      analysisCacheRef.current.clear();
    }
  }, [engineReady]);

  // Track Escape key so cancelling a piece drag does not delete the dragged piece
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dragSourceSquareRef.current) {
        dragCancelledByEscapeRef.current = true;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const validation = useMemo(() => validateCustomPosition(boardState), [boardState]);
  const availCastling = useMemo(
    () => getAvailableCastlingRights(boardState.pieces),
    [boardState.pieces]
  );
  const epCandidates = useMemo(
    () => getCandidateEnPassantSquares(boardState.pieces, boardState.turn),
    [boardState.pieces, boardState.turn]
  );

  // Active FEN for Stockfish analysis (edited position in 'edit' mode, or latest sandbox position in 'play' mode)
  const activeFen = useMemo(() => {
    if (mode === 'play' && sandboxMoves.length > 0) {
      return sandboxMoves[sandboxMoves.length - 1].fenAfter;
    }
    return validation.fen;
  }, [mode, sandboxMoves, validation.fen]);

  // Sync FEN text box to activeFen (stays accurate in both Edit mode and Uji Langkah sandbox mode)
  useEffect(() => {
    setFenDraft(activeFen);
    setFenInputError(null);
  }, [activeFen]);

  const activeChess = useMemo(() => {
    if (!validation.valid) return null;
    try {
      return new Chess(activeFen);
    } catch {
      return null;
    }
  }, [validation.valid, activeFen]);

  const activeStatus = useMemo(() => {
    if (!validation.valid) {
      return {
        canAnalyze: false,
        turn: boardState.turn,
        terminalMessage: null as string | null,
      };
    }
    if (!activeChess) {
      return {
        canAnalyze: false,
        turn: boardState.turn,
        terminalMessage: null as string | null,
      };
    }
    if (activeChess.isCheckmate()) {
      const winner = activeChess.turn() === 'w' ? 'Hitam' : 'Putih';
      return {
        canAnalyze: false,
        turn: activeChess.turn() as PieceColor,
        terminalMessage: `Skakmat! ${winner} menang — tidak ada langkah legal tersisa.`,
      };
    }
    if (activeChess.isStalemate()) {
      return {
        canAnalyze: false,
        turn: activeChess.turn() as PieceColor,
        terminalMessage: 'Pat (Stalemate / Remis) — tidak ada langkah legal tersisa.',
      };
    }
    if (activeChess.isInsufficientMaterial()) {
      return {
        canAnalyze: false,
        turn: activeChess.turn() as PieceColor,
        terminalMessage:
          'Materi tidak cukup untuk skakmat (Remis teoretis). Tambahkan bidak di papan untuk meminta langkah terbaik Stockfish.',
      };
    }
    if (activeChess.isDrawByFiftyMoves()) {
      return {
        canAnalyze: activeChess.moves().length > 0,
        turn: activeChess.turn() as PieceColor,
        terminalMessage:
          'Jam 50-langkah sudah mencapai 100 ply (klaim remis FIDE Pasal 9.3), permainan masih bisa dilanjutkan.',
      };
    }
    return {
      canAnalyze: true,
      turn: activeChess.turn() as PieceColor,
      terminalMessage: null as string | null,
    };
  }, [validation.valid, activeChess, boardState.turn]);

  // Atomic pure state update (safe under React 19 <StrictMode> double-invocation)
  const commitBoardState = useCallback((next: CustomBoardState) => {
    setEditorHistory((prev) => ({
      current: next,
      undoStack: [...prev.undoStack.slice(-24), prev.current],
    }));
    setSandboxMoves([]);
    setSelectedMoveSource(null);
  }, []);

  const handleUndoEdit = () => {
    setEditorHistory((prev) => {
      if (prev.undoStack.length === 0) return prev;
      return {
        current: prev.undoStack[prev.undoStack.length - 1],
        undoStack: prev.undoStack.slice(0, -1),
      };
    });
    setSandboxMoves([]);
    setSelectedMoveSource(null);
  };

  const runAnalysis = useCallback(
    async (fenToAnalyze: string, options?: { depth?: number; moveTimeMs?: number; force?: boolean }) => {
      if (!engineReady) return;
      const depth = options?.depth ?? 14;
      const moveTimeMs = options?.moveTimeMs ?? 700;
      const cacheKey = `${fenToAnalyze}|d${depth}`;

      if (!options?.force) {
        const cached = analysisCacheRef.current.get(cacheKey);
        if (cached) {
          setAnalysis(cached);
          setAnalysisError(null);
          return;
        }
      }

      const nonce = ++analysisNonceRef.current;
      setAnalyzing(true);
      setAnalysisError(null);

      try {
        const result = await stockfishService.analyzePosition(fenToAnalyze, {
          depth,
          multiPv: 3,
          moveTimeMs,
        });
        if (analysisNonceRef.current !== nonce) return;
        analysisCacheRef.current.set(cacheKey, result);
        setAnalysis(result);
      } catch (err) {
        if (analysisNonceRef.current !== nonce) return;
        setAnalysisError(
          err instanceof Error ? err.message : 'Gagal menghitung langkah terbaik Stockfish.'
        );
      } finally {
        if (analysisNonceRef.current === nonce) {
          setAnalyzing(false);
        }
      }
    },
    [engineReady]
  );

  // Invalidate any stale manual/auto analysis whenever the target FEN or analyzability changes
  useEffect(() => {
    analysisNonceRef.current += 1;
    setAnalyzing(false);
    if (!activeStatus.canAnalyze) {
      setAnalysis(null);
      setAnalysisError(null);
    }
  }, [activeFen, activeStatus.canAnalyze]);

  // Debounced auto-analysis whenever the active valid playable FEN changes
  useEffect(() => {
    if (!engineReady || !autoAnalyze || !activeStatus.canAnalyze) {
      return;
    }

    const cached = analysisCacheRef.current.get(`${activeFen}|d14`);
    if (cached) {
      setAnalysis(cached);
      setAnalysisError(null);
      return;
    }

    const timer = window.setTimeout(() => {
      void runAnalysis(activeFen, { depth: 14, moveTimeMs: 650 });
    }, 240);

    return () => window.clearTimeout(timer);
  }, [engineReady, autoAnalyze, activeStatus.canAnalyze, activeFen, runAnalysis]);

  const evalBarScore: EngineScore = useMemo(() => {
    if (activeChess?.isCheckmate()) {
      return { cp: null, mate: activeChess.turn() === 'w' ? -1 : 1 };
    }
    if (activeChess?.isStalemate()) {
      return { cp: 0, mate: null };
    }
    if (analysis && analysis.fen === activeFen) {
      return analysis.score;
    }
    return { cp: 0, mate: null };
  }, [activeChess, analysis, activeFen]);

  const engineArrows: BoardArrow[] = useMemo(() => {
    if (!showArrows || !activeStatus.canAnalyze || !analysis || analysis.fen !== activeFen) {
      return [];
    }
    const arrows: BoardArrow[] = [];
    if (analysis.bestMoveUci) {
      arrows.push({
        from: analysis.bestMoveUci.slice(0, 2),
        to: analysis.bestMoveUci.slice(2, 4),
        color: 'green',
        opacity: 0.9,
      });
    }
    const secondUci = analysis.lines[1]?.pvUci[0];
    if (secondUci && secondUci !== analysis.bestMoveUci) {
      arrows.push({
        from: secondUci.slice(0, 2),
        to: secondUci.slice(2, 4),
        color: 'blue',
        opacity: 0.55,
      });
    }
    return arrows;
  }, [showArrows, activeStatus.canAnalyze, analysis, activeFen]);

  // Editor board square click handler
  const handleEditorSquareClick = (sq: Square) => {
    if (activeTool.kind === 'erase') {
      if (boardState.pieces[sq]) {
        commitBoardState(placePieceOnCustomBoard(boardState, sq, null));
      }
      return;
    }

    if (activeTool.kind === 'piece') {
      const existing = boardState.pieces[sq];
      if (
        existing &&
        existing.type === activeTool.piece.type &&
        existing.color === activeTool.piece.color
      ) {
        // Clicking the same piece toggles it off for rapid editing
        commitBoardState(placePieceOnCustomBoard(boardState, sq, null));
      } else {
        commitBoardState(placePieceOnCustomBoard(boardState, sq, activeTool.piece));
      }
      return;
    }

    // Move tool: click source piece, then destination square
    if (!selectedMoveSource) {
      if (boardState.pieces[sq]) {
        setSelectedMoveSource(sq);
      }
      return;
    }

    if (selectedMoveSource === sq) {
      setSelectedMoveSource(null);
      return;
    }

    commitBoardState(movePieceOnCustomBoard(boardState, selectedMoveSource, sq));
    setSelectedMoveSource(null);
  };

  // Right-click on any square in editor mode removes the piece immediately
  const handleEditorSquareRightClick = (e: React.MouseEvent, sq: Square) => {
    e.preventDefault();
    if (boardState.pieces[sq]) {
      commitBoardState(placePieceOnCustomBoard(boardState, sq, null));
    }
  };

  // Drag-and-Drop handlers for palette pieces & existing board pieces
  const handlePaletteDragStart = (e: React.DragEvent, piece: PlacedPiece) => {
    dragSourceSquareRef.current = null;
    e.dataTransfer.setData('application/x-karsa-piece', JSON.stringify({ kind: 'palette', piece }));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleBoardPieceDragStart = (e: React.DragEvent, fromSq: Square, piece: PlacedPiece) => {
    dragCancelledByEscapeRef.current = false;
    dragSourceSquareRef.current = fromSq;
    e.dataTransfer.setData(
      'application/x-karsa-piece',
      JSON.stringify({ kind: 'board', fromSq, piece })
    );
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleBoardPieceDragEnd = (e: React.DragEvent, fromSq: Square) => {
    setDragHoverSquare(null);
    const wasEscaped = dragCancelledByEscapeRef.current;
    dragCancelledByEscapeRef.current = false;
    // Dropping a board piece outside the board removes it unless canceled via Escape
    if (!wasEscaped && e.dataTransfer.dropEffect === 'none' && dragSourceSquareRef.current === fromSq) {
      commitBoardState(placePieceOnCustomBoard(boardState, fromSq, null));
    }
    dragSourceSquareRef.current = null;
  };

  const handleSquareDrop = (e: React.DragEvent, targetSq: Square) => {
    e.preventDefault();
    setDragHoverSquare(null);
    const raw = e.dataTransfer.getData('application/x-karsa-piece');
    if (!raw) return;
    try {
      const payload = JSON.parse(raw) as
        | { kind: 'palette'; piece: PlacedPiece }
        | { kind: 'board'; fromSq: Square; piece: PlacedPiece };
      if (payload.kind === 'palette') {
        commitBoardState(placePieceOnCustomBoard(boardState, targetSq, payload.piece));
      } else if (payload.kind === 'board') {
        dragSourceSquareRef.current = null;
        if (payload.fromSq !== targetSq) {
          commitBoardState(movePieceOnCustomBoard(boardState, payload.fromSq, targetSq));
        }
      }
    } catch {
      // Ignore unrelated drag payload
    }
  };

  const handleLoadFenSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = fenToCustomBoardState(fenDraft);
    if (!parsed) {
      setFenInputError('Format FEN tidak valid. Pastikan 8 baris bidak dipisahkan garis miring "/".');
      return;
    }
    setFenInputError(null);
    commitBoardState(parsed);
    setMode('edit');
  };

  const handleCopyFen = async () => {
    try {
      await navigator.clipboard.writeText(activeFen);
      setCopiedFen(true);
      window.setTimeout(() => setCopiedFen(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleApplyPreset = (presetFen: string) => {
    const parsed = fenToCustomBoardState(presetFen);
    if (!parsed) return;
    commitBoardState(parsed);
    setMode('edit');
  };

  // Sandbox play move execution (used both by interactive board and "Coba Langkah" on Stockfish Top-3)
  const executeSandboxMove = useCallback(
    (from: string, to: string, promotion?: PieceType): boolean => {
      if (!validation.valid) return false;
      const baseFen =
        sandboxMoves.length > 0
          ? sandboxMoves[sandboxMoves.length - 1].fenAfter
          : validation.fen;
      try {
        const chess = new Chess(baseFen);
        const moveRes = chess.move({ from, to, promotion });
        if (!moveRes) return false;
        const nextItem: SandboxMoveItem = {
          ply: sandboxMoves.length + 1,
          san: moveRes.san,
          uci: `${moveRes.from}${moveRes.to}${moveRes.promotion ?? ''}`,
          from: moveRes.from,
          to: moveRes.to,
          color: moveRes.color as PieceColor,
          fenAfter: chess.fen(),
        };
        setSandboxMoves((prev) => [...prev, nextItem]);
        return true;
      } catch {
        return false;
      }
    },
    [validation.valid, validation.fen, sandboxMoves]
  );

  const handleTryEngineMove = (uci: string) => {
    if (!validation.valid || uci.length < 4) return;
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? (uci[4] as PieceType) : undefined;
    if (mode !== 'play') {
      setMode('play');
    }
    executeSandboxMove(from, to, promotion);
  };

  const handleSyncSandboxToEditor = () => {
    if (sandboxMoves.length === 0) {
      setMode('edit');
      return;
    }
    const parsed = fenToCustomBoardState(activeFen);
    if (parsed) {
      commitBoardState(parsed);
    }
    setMode('edit');
  };

  const paletteColors = BOARD_PALETTES[boardTheme];
  const displayRanks = orientation === 'w' ? EDITOR_RANKS : [...EDITOR_RANKS].reverse();
  const displayFiles = orientation === 'w' ? EDITOR_FILES : [...EDITOR_FILES].reverse();

  const materialSummary = useMemo(
    () =>
      computeMaterialSummary({
        currentFen: activeFen,
        startFen: validation.valid ? validation.fen : undefined,
        uciMoves: mode === 'play' ? sandboxMoves.map((m) => m.uci) : undefined,
      }),
    [activeFen, validation.valid, validation.fen, mode, sandboxMoves]
  );
  const topColor: PieceColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PieceColor = orientation;

  const isToolActive = (check: EditorTool): boolean => {
    if (activeTool.kind !== check.kind) return false;
    if (activeTool.kind === 'piece' && check.kind === 'piece') {
      return (
        activeTool.piece.type === check.piece.type &&
        activeTool.piece.color === check.piece.color
      );
    }
    return true;
  };

  return (
    <div className="space-y-5">
      {/* Header Banner (collapsible description on mobile to keep board & palette immediately visible) */}
      <div className="ui-surface border rounded-2xl p-3.5 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4">
        <div className="max-w-2xl">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold uppercase tracking-wider text-accent">
              <Wrench className="w-4 h-4 shrink-0" />
              Papan Kustom &amp; Kalkulator Terbaik
            </div>
            <button
              type="button"
              onClick={() => setMobileHeroExpanded((v) => !v)}
              className="lg:hidden px-2 py-1 rounded-lg ui-surface-deep border border-slate-700 text-[11px] font-semibold text-slate-300 inline-flex items-center gap-1"
            >
              {mobileHeroExpanded ? (
                <>
                  Ringkas <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  Info <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
          <h2 className="text-base sm:text-xl font-bold text-white mt-0.5 sm:mt-1">
            Susun Posisi Sesuka Hati, Minta Langkah Terbaik Stockfish
          </h2>
          <p
            className={`${
              mobileHeroExpanded ? 'block' : 'hidden lg:block'
            } text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed`}
          >
            Letakkan, geser, atau hapus buah catur di petak mana pun. Validator legalitas memastikan
            posisi aman sebelum Stockfish menghitung 3 langkah terbaik beserta garis lanjutannya, lalu
            kamu bisa langsung mengujinya atau melawan bot.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          <div className="inline-flex rounded-xl ui-surface-deep border border-slate-700 p-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('edit');
                setSandboxMoves([]);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-all ${
                mode === 'edit' ? 'btn-accent shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              Susun Buah
            </button>
            <button
              type="button"
              disabled={!validation.valid}
              onClick={() => setMode('play')}
              title={
                validation.valid
                  ? 'Mainkan langkah legal Putih & Hitam langsung dari posisi ini'
                  : 'Perbaiki error legalitas posisi terlebih dahulu'
              }
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-all disabled:opacity-40 ${
                mode === 'play' ? 'btn-accent shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              Uji Langkah
            </button>
          </div>
        </div>
      </div>

      {/* Quick Presets Row */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-slate-400">Preset Cepat:</span>
        {CUSTOM_BOARD_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.description}
            onClick={() => handleApplyPreset(preset.fen)}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold ui-surface border border-slate-800 hover:border-accent text-slate-200 hover:text-white transition-colors"
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Piece Palette (in Edit Mode) + EvalBar + Board + Action Strip */}
        <div className="lg:col-span-7 space-y-3">
          {/* Interactive Piece Palette (sticky compact bar near board on mobile; standard card on desktop) */}
          {mode === 'edit' && (
            <div className="sticky top-[52px] z-20 lg:static ui-surface-solid lg:ui-surface border rounded-2xl p-2.5 sm:p-3.5 space-y-2.5 sm:space-y-3 max-w-[600px] mx-auto lg:mx-0 shadow-xl lg:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] sm:text-xs font-bold text-slate-200">
                  {isTouchDevice
                    ? 'Palet Buah (Ketuk buah lalu ketuk petak)'
                    : 'Palet Buah (Klik lalu taruh di papan, atau Drag langsung)'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTool({ kind: 'move' });
                      setSelectedMoveSource(null);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                      isToolActive({ kind: 'move' })
                        ? 'btn-accent border-transparent shadow'
                        : 'ui-surface-deep border-slate-700 text-slate-300 hover:border-accent'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    Pindah
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTool({ kind: 'erase' });
                      setSelectedMoveSource(null);
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const raw = e.dataTransfer.getData('application/x-karsa-piece');
                      if (!raw) return;
                      try {
                        const parsed = JSON.parse(raw) as { kind: string; fromSq?: Square };
                        if (parsed.kind === 'board' && parsed.fromSq) {
                          dragSourceSquareRef.current = null;
                          commitBoardState(placePieceOnCustomBoard(boardState, parsed.fromSq, null));
                        }
                      } catch {
                        // ignore
                      }
                    }}
                    title="Klik petak untuk menghapus buah, atau seret buah dari papan ke tombol ini"
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                      isToolActive({ kind: 'erase' })
                        ? 'bg-rose-600 text-white border-rose-500 shadow'
                        : 'ui-surface-deep border-slate-700 text-rose-300 hover:border-rose-400'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Hapus
                  </button>
                </div>
              </div>

              {/* White & Black piece shelves with high-contrast backing for dark black pieces */}
              <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                {(['w', 'b'] as PieceColor[]).map((color) => (
                  <div
                    key={color}
                    className={`rounded-xl border p-1.5 sm:p-2 space-y-1 sm:space-y-1.5 ${
                      color === 'b'
                        ? 'bg-slate-800/80 border-slate-600/80'
                        : 'ui-surface-deep border-slate-800'
                    }`}
                  >
                    <div
                      className={`text-[10px] font-bold uppercase tracking-wider px-1 ${
                        color === 'b' ? 'text-slate-200' : 'text-slate-400'
                      }`}
                    >
                      Buah {color === 'w' ? 'Putih' : 'Hitam'}
                    </div>
                    <div className="grid grid-cols-6 gap-1">
                      {PALETTE_ORDER.map((type) => {
                        const piece: PlacedPiece = { type, color };
                        const selected = isToolActive({ kind: 'piece', piece });
                        return (
                          <button
                            key={`${color}-${type}`}
                            type="button"
                            draggable
                            onDragStart={(e) => handlePaletteDragStart(e, piece)}
                            onClick={() => {
                              setActiveTool({ kind: 'piece', piece });
                              setSelectedMoveSource(null);
                            }}
                            title={`${PIECE_NAMES_ID[type]} ${color === 'w' ? 'Putih' : 'Hitam'} (klik atau drag ke papan)`}
                            aria-label={`${PIECE_NAMES_ID[type]} ${color === 'w' ? 'Putih' : 'Hitam'}`}
                            className={`aspect-square rounded-lg p-0.5 sm:p-1 border flex items-center justify-center transition-all cursor-grab active:cursor-grabbing ${
                              selected
                                ? color === 'b'
                                  ? 'bg-slate-200 border-amber-400 ring-2 ring-amber-400/80 scale-105'
                                  : 'bg-accent-soft border-accent ring-2 ring-amber-400/70 scale-105'
                                : color === 'b'
                                ? 'bg-slate-300/85 border-slate-400/70 hover:bg-slate-200 hover:border-accent'
                                : 'bg-slate-800/70 border-slate-700/80 hover:border-accent hover:bg-slate-800'
                            }`}
                          >
                            <ChessPieceSvg
                              type={type}
                              color={color}
                              className={`w-full h-full ${
                                color === 'b'
                                  ? 'drop-shadow-[0_1px_1px_rgba(255,255,255,0.65)]'
                                  : 'drop-shadow-xs'
                              }`}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <div className="text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {isTouchDevice ? (
                    <>
                      Tip: Pilih alat <strong className="text-slate-200">Hapus</strong> lalu ketuk
                      petak untuk menghapus buah, atau pilih <strong className="text-slate-200">Pindah</strong> untuk menggeser.
                    </>
                  ) : (
                    <>
                      Tip: <strong className="text-slate-200">Klik-kanan</strong> petak mana saja untuk
                      menghapus buah, atau <strong className="text-slate-200">drag keluar papan</strong>.
                    </>
                  )}
                </span>
                <span className="font-mono text-slate-300">
                  {Object.keys(boardState.pieces).length} buah di papan
                </span>
              </div>
            </div>
          )}

          {/* Validation Alerts (terminal insufficient-material notice lives strictly in Analysis card so it is never duplicated) */}
          {!validation.valid && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/45 p-3.5 space-y-2 max-w-[600px] mx-auto lg:mx-0">
              <div className="flex items-start gap-2 text-xs text-rose-200">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <div className="font-bold text-rose-100">
                    Posisi Belum Legal — Stockfish Menunggu Perbaikan:
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {validation.errors.map((err) => (
                      <li key={err}>{err}</li>
                    ))}
                  </ul>
                </div>
              </div>
              {validation.canFixByFlippingTurn && (
                <button
                  type="button"
                  onClick={() =>
                    commitBoardState({
                      ...boardState,
                      turn: boardState.turn === 'w' ? 'b' : 'w',
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/50 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Perbaiki Otomatis: Ganti Giliran ke {boardState.turn === 'w' ? 'Hitam' : 'Putih'}
                </button>
              )}
            </div>
          )}

          {/* Top Material Strip */}
          <MaterialStrip
            side={materialSummary[topColor]}
            opponentBoardPoints={materialSummary[bottomColor].boardPoints}
            showBoardPointsFallback
            className="max-w-[600px] mx-auto lg:mx-0"
          />

          {/* EvalBar + Board Row */}
          <div className="flex items-stretch gap-2.5 max-w-[600px] mx-auto lg:mx-0">
            <div className="shrink-0">
              <EvalBar
                score={evalBarScore}
                orientation={orientation}
                hidden={!validation.valid}
                isAnalyzing={analyzing}
              />
            </div>

            <div className="flex-1 min-w-0">
              {mode === 'edit' ? (
                <div className="relative w-full aspect-square rounded-xl overflow-hidden shadow-2xl ring-1 ring-slate-700/80 select-none">
                  <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                    {displayRanks.map((rank, rIdx) =>
                      displayFiles.map((file, fIdx) => {
                        const sq = `${file}${rank}` as Square;
                        const isLight = (file.charCodeAt(0) - 97 + parseInt(rank, 10)) % 2 === 1;
                        const bgColor = isLight ? paletteColors.light : paletteColors.dark;
                        const coordColor = isLight
                          ? paletteColors.lightCoord
                          : paletteColors.darkCoord;
                        const piece = boardState.pieces[sq];
                        const isMoveSelected = selectedMoveSource === sq;
                        const isDragHover = dragHoverSquare === sq;

                        return (
                          <div
                            key={sq}
                            data-square={sq}
                            role="button"
                            tabIndex={0}
                            aria-label={
                              piece
                                ? `Petak ${sq}, ${piece.color === 'w' ? 'Putih' : 'Hitam'} ${PIECE_NAMES_ID[piece.type]}`
                                : `Petak ${sq}, kosong`
                            }
                            onClick={() => handleEditorSquareClick(sq)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleEditorSquareClick(sq);
                              }
                            }}
                            onContextMenu={(e) => handleEditorSquareRightClick(e, sq)}
                            onDragOver={(e) => {
                              e.preventDefault();
                              if (dragHoverSquare !== sq) setDragHoverSquare(sq);
                            }}
                            onDragLeave={() => {
                              if (dragHoverSquare === sq) setDragHoverSquare(null);
                            }}
                            onDrop={(e) => handleSquareDrop(e, sq)}
                            style={{ backgroundColor: bgColor }}
                            className={`relative w-full h-full flex items-center justify-center cursor-pointer transition-shadow ${
                              isMoveSelected
                                ? 'ring-inset ring-4 ring-amber-400'
                                : isDragHover
                                ? 'ring-inset ring-4 ring-sky-400'
                                : ''
                            }`}
                          >
                            {fIdx === 0 && (
                              <span
                                style={{ color: coordColor }}
                                className="absolute top-0.5 left-1 text-[10px] font-bold leading-none pointer-events-none"
                              >
                                {rank}
                              </span>
                            )}
                            {rIdx === 7 && (
                              <span
                                style={{ color: coordColor }}
                                className="absolute bottom-0.5 right-1 text-[10px] font-bold leading-none pointer-events-none"
                              >
                                {file}
                              </span>
                            )}
                            {piece && (
                              <div
                                draggable
                                onDragStart={(e) => handleBoardPieceDragStart(e, sq, piece)}
                                onDragEnd={(e) => handleBoardPieceDragEnd(e, sq)}
                                className="w-[86%] h-[86%] flex items-center justify-center cursor-grab active:cursor-grabbing"
                              >
                                <ChessPieceSvg
                                  type={piece.type}
                                  color={piece.color}
                                  className="w-full h-full drop-shadow"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Engine Best-Move SVG Arrows Overlay */}
                  {engineArrows.length > 0 && (
                    <svg
                      viewBox="0 0 800 800"
                      className="absolute inset-0 w-full h-full pointer-events-none z-10"
                    >
                      <defs>
                        <marker
                          id="custom-arrow-green"
                          markerWidth="4.2"
                          markerHeight="4.2"
                          refX="2.4"
                          refY="2.1"
                          orient="auto"
                        >
                          <path d="M0,0.4 L3.5,2.1 L0,3.8 Z" fill="#10b981" />
                        </marker>
                        <marker
                          id="custom-arrow-blue"
                          markerWidth="4.2"
                          markerHeight="4.2"
                          refX="2.4"
                          refY="2.1"
                          orient="auto"
                        >
                          <path d="M0,0.4 L3.5,2.1 L0,3.8 Z" fill="#38bdf8" />
                        </marker>
                      </defs>
                      {engineArrows.map((arrow, idx) => {
                        const start = squareToSvgCenter(arrow.from, orientation);
                        const end = squareToSvgCenter(arrow.to, orientation);
                        const dx = end.x - start.x;
                        const dy = end.y - start.y;
                        const len = Math.hypot(dx, dy);
                        if (len < 1) return null;
                        const ux = dx / len;
                        const uy = dy / len;
                        const sx = start.x + ux * 16;
                        const sy = start.y + uy * 16;
                        const ex = end.x - ux * 22;
                        const ey = end.y - uy * 22;
                        const stroke = arrow.color === 'green' ? '#10b981' : '#38bdf8';
                        const markerId =
                          arrow.color === 'green'
                            ? 'url(#custom-arrow-green)'
                            : 'url(#custom-arrow-blue)';
                        return (
                          <line
                            key={`${arrow.from}-${arrow.to}-${idx}`}
                            x1={sx}
                            y1={sy}
                            x2={ex}
                            y2={ey}
                            stroke={stroke}
                            strokeWidth={arrow.color === 'green' ? 16 : 12}
                            strokeLinecap="round"
                            opacity={arrow.opacity ?? 0.85}
                            markerEnd={markerId}
                          />
                        );
                      })}
                    </svg>
                  )}
                </div>
              ) : (
                <ChessBoard
                  fen={activeFen}
                  orientation={orientation}
                  interactive={activeStatus.canAnalyze}
                  allowedMoveColor="both"
                  lastMove={
                    sandboxMoves.length > 0
                      ? {
                          from: sandboxMoves[sandboxMoves.length - 1].from,
                          to: sandboxMoves[sandboxMoves.length - 1].to,
                        }
                      : null
                  }
                  arrows={engineArrows}
                  theme={boardTheme}
                  onMove={executeSandboxMove}
                />
              )}
            </div>
          </div>

          {/* Bottom Material Strip */}
          <MaterialStrip
            side={materialSummary[bottomColor]}
            opponentBoardPoints={materialSummary[topColor].boardPoints}
            showBoardPointsFallback
            className="max-w-[600px] mx-auto lg:mx-0"
          />

          {/* Board Control Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 max-w-[600px] mx-auto lg:mx-0">
            <div className="flex flex-wrap items-center gap-2">
              {mode === 'edit' ? (
                <>
                  <button
                    type="button"
                    disabled={undoStack.length === 0}
                    onClick={handleUndoEdit}
                    className="px-3 py-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Undo Susunan
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyPreset(ONLY_KINGS_FEN)}
                    className="px-3 py-2 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Sisa 2 Raja
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={sandboxMoves.length === 0}
                    onClick={() => setSandboxMoves((prev) => prev.slice(0, -1))}
                    className="px-3 py-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    Mundur Langkah
                  </button>
                  <button
                    type="button"
                    disabled={sandboxMoves.length === 0}
                    onClick={() => setSandboxMoves([])}
                    className="px-3 py-2 rounded-xl ui-surface hover:border-accent border disabled:opacity-35 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset ke Posisi Awal
                  </button>
                  {sandboxMoves.length > 0 && (
                    <button
                      type="button"
                      onClick={handleSyncSandboxToEditor}
                      className="px-3 py-2 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-accent-light inline-flex items-center gap-1.5"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Edit Posisi Ini
                    </button>
                  )}
                </>
              )}

              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                className="px-3 py-2 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Balik Papan
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowArrows((v) => !v)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                showArrows ? 'btn-accent-soft border-accent' : 'ui-surface text-slate-300'
              }`}
            >
              {showArrows ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              Panah Terbaik
            </button>
          </div>

          {/* Sandbox Move List (when playing in Uji Langkah mode) */}
          {mode === 'play' && (
            <div className="ui-surface border rounded-2xl p-3.5 space-y-2 max-w-[600px] mx-auto lg:mx-0">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-200">
                  Jejak Uji Langkah ({sandboxMoves.length} ply)
                </span>
                <span className="text-[11px] text-slate-400">
                  Giliran:{' '}
                  <strong className="text-white">
                    {activeStatus.turn === 'w' ? 'Putih' : 'Hitam'}
                  </strong>
                </span>
              </div>
              {sandboxMoves.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Gerakkan bidak di papan untuk mencoba langkah Putih &amp; Hitam, atau klik tombol{' '}
                  <strong>Terapkan</strong> pada salah satu rekomendasi Stockfish di sebelah kanan.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 font-mono text-xs">
                  {sandboxMoves.map((m) => (
                    <span
                      key={m.ply}
                      className={`px-2 py-0.5 rounded border ${
                        m.color === 'w'
                          ? 'bg-slate-100/10 border-slate-600 text-slate-100'
                          : 'bg-slate-900 border-slate-700 text-slate-300'
                      }`}
                    >
                      {m.color === 'w' ? `${Math.ceil(m.ply / 2)}.` : `${Math.ceil(m.ply / 2)}...`}
                      {m.san}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Best Move Stockfish Panel + Position Settings + Play vs Bot */}
        <div className="lg:col-span-5 space-y-4">
          {/* Stockfish Best Move Recommendation Panel */}
          <div className="ui-surface border border-accent rounded-2xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-accent inline-flex items-center gap-1.5">
                  <Lightbulb className="w-4 h-4 text-amber-300" />
                  Langkah Terbaik Komputer
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Giliran:{' '}
                  <strong className="text-slate-100">
                    {activeStatus.turn === 'w' ? 'Putih' : 'Hitam'}
                  </strong>
                  {analysis && analysis.fen === activeFen && (
                    <> · Depth {analysis.depth} · Panah hijau #1, biru #2</>
                  )}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setAutoAnalyze((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 transition-colors ${
                  autoAnalyze
                    ? 'btn-accent border-transparent'
                    : 'ui-surface-deep border-slate-700 text-slate-300'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                Auto: {autoAnalyze ? 'Aktif' : 'Mati'}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!engineReady || !activeStatus.canAnalyze || analyzing}
                onClick={() =>
                  void runAnalysis(activeFen, { depth: 15, moveTimeMs: 850, force: true })
                }
                className="flex-1 px-3.5 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 shadow"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menghitung...
                  </>
                ) : (
                  <>
                    <Lightbulb className="w-3.5 h-3.5" />
                    Cari Langkah Terbaik
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={!engineReady || !activeStatus.canAnalyze || analyzing}
                onClick={() =>
                  void runAnalysis(activeFen, { depth: 18, moveTimeMs: 1800, force: true })
                }
                title="Analisis Stockfish lebih dalam hingga Depth 18 (~1,8 detik)"
                className="px-3 py-2 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-slate-200 disabled:opacity-40 inline-flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                Depth 18
              </button>
            </div>

            {!engineReady ? (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
                Menunggu engine Stockfish WebAssembly siap...
              </div>
            ) : !validation.valid ? (
              <div className="rounded-xl ui-surface-deep border border-rose-500/30 p-3.5 text-xs text-rose-200">
                Susun posisi yang legal terlebih dahulu (minimal 1 Raja Putih &amp; 1 Raja Hitam
                yang tidak bersebelahan dan lawan tidak sedang skak) agar Stockfish dapat
                menghitung langkah terbaik.
              </div>
            ) : !activeStatus.canAnalyze ? (
              <div className="rounded-xl ui-surface-deep border border-amber-500/35 p-3.5 text-xs text-amber-200">
                {activeStatus.terminalMessage ?? 'Tidak ada langkah legal pada posisi ini.'}
              </div>
            ) : analysisError ? (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200">
                {analysisError}
              </div>
            ) : analysis && analysis.fen === activeFen && analysis.lines.length > 0 ? (
              <div className="space-y-2">
                {analysis.lines.slice(0, 3).map((line) => {
                  const firstUci = line.pvUci[0];
                  const firstSan = line.pvSan[0] ?? '-';
                  return (
                    <div
                      key={line.multipv}
                      className={`rounded-xl px-3 py-2.5 border flex items-center justify-between gap-2 ${
                        line.multipv === 1
                          ? 'bg-emerald-500/12 border-emerald-500/40 text-emerald-100'
                          : 'ui-surface-deep border-slate-800 text-slate-300'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="text-[11px] font-bold text-slate-400">
                            #{line.multipv}
                          </span>
                          <strong
                            className={`text-sm ${
                              line.multipv === 1 ? 'text-emerald-300' : 'text-sky-300'
                            }`}
                          >
                            {firstSan}
                          </strong>
                          <span className="font-bold text-white px-1.5 py-0.5 rounded bg-slate-950/70 text-[11px]">
                            {formatEngineScore(line.score)}
                          </span>
                        </div>
                        {line.pvSan.length > 1 && (
                          <div className="font-mono text-[11px] text-slate-400 truncate">
                            {line.pvSan.slice(1, 7).join(' ')}
                          </div>
                        )}
                      </div>

                      {firstUci && (
                        <button
                          type="button"
                          onClick={() => handleTryEngineMove(firstUci)}
                          title={`Terapkan langkah ${firstSan} ke papan uji`}
                          className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-accent text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1"
                        >
                          <Play className="w-3 h-3" />
                          Terapkan
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 text-xs text-slate-400">
                Klik <strong>Cari Langkah Terbaik</strong> untuk meminta Stockfish menganalisis
                posisi kustom saat ini.
              </div>
            )}
          </div>

          {/* Position Parameters (Turn, Castling, En Passant, FEN) */}
          <div className="ui-surface border rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
              <SlidersHorizontal className="w-4 h-4 text-accent" />
              Pengaturan Posisi &amp; FEN
            </div>

            {/* Side to Move */}
            <div className="space-y-1.5">
              <p className="block text-xs font-semibold text-slate-300">
                Siapa yang Jalan Duluan?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    commitBoardState({ ...boardState, turn: 'w', enPassant: '-' });
                    setMode('edit');
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    boardState.turn === 'w'
                      ? 'bg-slate-100 text-slate-950 border-white shadow'
                      : 'ui-surface-deep border-slate-700 text-slate-300 hover:border-accent'
                  }`}
                >
                  Putih Jalan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    commitBoardState({ ...boardState, turn: 'b', enPassant: '-' });
                    setMode('edit');
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    boardState.turn === 'b'
                      ? 'bg-slate-700 text-white border-accent shadow'
                      : 'ui-surface-deep border-slate-700 text-slate-300 hover:border-accent'
                  }`}
                >
                  Hitam Jalan
                </button>
              </div>
            </div>

            {/* Castling Rights */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-slate-300">
                Hak Rokade (otomatis aktif jika Raja &amp; Benteng di petak asal)
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                {(
                  [
                    { key: 'wK', label: 'Putih O-O (e1+h1)' },
                    { key: 'wQ', label: 'Putih O-O-O (e1+a1)' },
                    { key: 'bK', label: 'Hitam O-O (e8+h8)' },
                    { key: 'bQ', label: 'Hitam O-O-O (e8+a8)' },
                  ] as const
                ).map((item) => {
                  const possible = availCastling[item.key];
                  const checked = possible && boardState.castling[item.key];
                  return (
                    <label
                      key={item.key}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border transition-colors ${
                        !possible
                          ? 'ui-surface-deep border-slate-800/70 text-slate-500 opacity-60 cursor-not-allowed'
                          : checked
                          ? 'bg-accent-soft border-accent text-white cursor-pointer'
                          : 'ui-surface-deep border-slate-700 text-slate-300 hover:border-accent cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={!possible}
                        checked={checked}
                        onChange={(e) => {
                          commitBoardState({
                            ...boardState,
                            castling: {
                              ...boardState.castling,
                              [item.key]: e.target.checked,
                            },
                          });
                          setMode('edit');
                        }}
                        className="accent-emerald-500"
                      />
                      <span className="truncate">{item.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Optional En Passant selector when structurally possible */}
            {epCandidates.length > 0 && (
              <div className="space-y-1.5">
                <label htmlFor="custom-ep-select" className="block text-xs font-semibold text-slate-300">
                  Target En Passant (Opsional)
                </label>
                <select
                  id="custom-ep-select"
                  value={boardState.enPassant}
                  onChange={(e) => {
                    commitBoardState({
                      ...boardState,
                      enPassant: e.target.value as Square | '-',
                    });
                    setMode('edit');
                  }}
                  className="w-full rounded-xl ui-surface-deep border border-slate-700 px-3 py-2 text-xs font-mono text-slate-100 focus:border-accent focus:outline-none"
                >
                  <option value="-">Tidak ada (-)</option>
                  {epCandidates.map((sq) => (
                    <option key={sq} value={sq}>
                      {sq}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Two-way FEN Box */}
            <form onSubmit={handleLoadFenSubmit} className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="custom-fen-input" className="text-xs font-semibold text-slate-300">
                  Notasi FEN Posisi
                </label>
                <button
                  type="button"
                  onClick={() => void handleCopyFen()}
                  className="text-[11px] font-semibold text-accent hover:underline inline-flex items-center gap-1"
                >
                  {copiedFen ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedFen ? 'Tersalin!' : 'Salin FEN'}
                </button>
              </div>
              <div className="flex gap-2">
                <input
                  id="custom-fen-input"
                  type="text"
                  value={fenDraft}
                  onChange={(e) => {
                    setFenDraft(e.target.value);
                    setFenInputError(null);
                  }}
                  placeholder={STANDARD_START_FEN}
                  className="flex-1 min-w-0 rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-[11px] font-mono text-slate-100"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-slate-200 shrink-0"
                >
                  Muat
                </button>
              </div>
              {fenInputError && <p className="text-xs text-rose-400">{fenInputError}</p>}
            </form>
          </div>

          {/* Launch Full Game vs Stockfish from Custom Position */}
          <div className="ui-surface border rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-200">
              <Swords className="w-4 h-4 text-accent" />
              Lanjutkan Lawan Bot Stockfish
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pindahkan posisi kustom ini ke tab <strong>Bermain</strong> untuk bertanding penuh
              melawan bot Stockfish lengkap dengan Pelatih AI, klasifikasi langkah, dan Review.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl ui-surface-deep border border-slate-700 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPlayBotColor('w')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    playBotColor === 'w'
                      ? 'bg-slate-200 text-slate-950'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Main Putih
                </button>
                <button
                  type="button"
                  onClick={() => setPlayBotColor('b')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                    playBotColor === 'b'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Main Hitam
                </button>
              </div>
              <button
                type="button"
                disabled={!validation.valid || !activeStatus.canAnalyze}
                onClick={() => onPlayAgainstStockfish(activeFen, playBotColor)}
                className="flex-1 px-4 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 shadow"
              >
                <Swords className="w-3.5 h-3.5" />
                Lawan Stockfish dari Posisi Ini
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
