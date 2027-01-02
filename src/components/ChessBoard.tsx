import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type {
  BoardArrow,
  BoardSquareHighlight,
  MoveClassification,
  PieceColor,
  PieceType,
  PremoveAction,
} from '../types/chess';
import { CLASSIFICATION_META } from '../utils/chessHelpers';
import { ChessPieceSvg } from './ChessPieces';

export type BoardTheme = 'emerald' | 'walnut' | 'slate';

const BOARD_THEMES: Record<
  BoardTheme,
  {
    light: string;
    dark: string;
    lightCoord: string;
    darkCoord: string;
    lastMoveLight: string;
    lastMoveDark: string;
    selected: string;
  }
> = {
  emerald: {
    light: '#e8eedd',
    dark: '#5d8a66',
    lightCoord: '#466c4e',
    darkCoord: '#e8eedd',
    lastMoveLight: '#e9f08a',
    lastMoveDark: '#a9c956',
    selected: '#facc15',
  },
  walnut: {
    light: '#f0d9b5',
    dark: '#b58863',
    lightCoord: '#8b5e3c',
    darkCoord: '#f0d9b5',
    lastMoveLight: '#f6ea8c',
    lastMoveDark: '#d5b94c',
    selected: '#fbbf24',
  },
  slate: {
    light: '#dbe4ee',
    dark: '#64748b',
    lightCoord: '#475569',
    darkCoord: '#e2e8f0',
    lastMoveLight: '#bfdbfe',
    lastMoveDark: '#60a5fa',
    selected: '#38bdf8',
  },
};

const ARROW_COLORS: Record<BoardArrow['color'], string> = {
  green: '#10b981',
  red: '#f43f5e',
  amber: '#f59e0b',
  blue: '#38bdf8',
};

const HIGHLIGHT_RGBA: Record<BoardSquareHighlight['color'], string> = {
  amber: 'rgba(245, 158, 11, 0.52)',
  red: 'rgba(244, 63, 94, 0.55)',
  green: 'rgba(16, 185, 129, 0.5)',
  blue: 'rgba(56, 189, 248, 0.5)',
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export interface ChessBoardProps {
  fen: string;
  orientation?: PieceColor;
  interactive?: boolean;
  allowedMoveColor?: PieceColor | 'both';
  allowPremove?: boolean;
  premoveColor?: PieceColor;
  queuedPremove?: PremoveAction | null;
  onQueuePremove?: (premove: PremoveAction | null) => void;
  lastMove?: { from: string; to: string } | null;
  moveBadge?: { square: string; classification: MoveClassification } | null;
  arrows?: BoardArrow[];
  theme?: BoardTheme;
  enableRightClickArrows?: boolean;
  onMove?: (from: string, to: string, promotion?: PieceType) => boolean | void;
}

function squareToSvgCenter(square: string, orientation: PieceColor): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - 97;
  const rankIdx = parseInt(square[1], 10) - 1;
  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? 7 - rankIdx : rankIdx;
  return {
    x: col * 100 + 50,
    y: row * 100 + 50,
  };
}

function pickAnnotationColor(e: React.PointerEvent): BoardArrow['color'] {
  if (e.shiftKey) return 'green';
  if (e.ctrlKey || e.metaKey) return 'red';
  if (e.altKey) return 'blue';
  return 'amber';
}

function toSquare(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

/**
 * Generates geometrically reachable premove target squares (Chess.com style),
 * allowing premove recaptures on currently occupied squares while excluding the player's own king.
 */
function computePremoveTargets(chess: Chess, fromSq: Square, pieceType: PieceType, color: PieceColor): Set<string> {
  const file = fromSq.charCodeAt(0) - 97;
  const rank = parseInt(fromSq[1], 10) - 1;
  const targets = new Set<string>();

  const addIfValid = (f: number, r: number) => {
    const sq = toSquare(f, r);
    if (!sq) return;
    const occ = chess.get(sq);
    if (occ && occ.color === color && occ.type === 'k') return;
    targets.add(sq);
  };

  if (pieceType === 'p') {
    const dir = color === 'w' ? 1 : -1;
    const startRank = color === 'w' ? 1 : 6;
    addIfValid(file, rank + dir);
    if (rank === startRank) {
      addIfValid(file, rank + dir * 2);
    }
    addIfValid(file - 1, rank + dir);
    addIfValid(file + 1, rank + dir);
  } else if (pieceType === 'n') {
    const jumps = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [df, dr] of jumps) addIfValid(file + df, rank + dr);
  } else if (pieceType === 'b' || pieceType === 'r' || pieceType === 'q') {
    const dirs: [number, number][] = [];
    if (pieceType === 'b' || pieceType === 'q') {
      dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    }
    if (pieceType === 'r' || pieceType === 'q') {
      dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    }
    for (const [df, dr] of dirs) {
      let f = file + df;
      let r = rank + dr;
      while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
        addIfValid(f, r);
        f += df;
        r += dr;
      }
    }
  } else if (pieceType === 'k') {
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        if (df === 0 && dr === 0) continue;
        addIfValid(file + df, rank + dr);
      }
    }
    // Allow premove castling from starting king square
    if (color === 'w' && fromSq === 'e1') {
      addIfValid(6, 0);
      addIfValid(2, 0);
    } else if (color === 'b' && fromSq === 'e8') {
      addIfValid(6, 7);
      addIfValid(2, 7);
    }
  }

  return targets;
}

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'w',
  interactive = true,
  allowedMoveColor = 'both',
  allowPremove = false,
  premoveColor,
  queuedPremove = null,
  onQueuePremove,
  lastMove = null,
  moveBadge = null,
  arrows = [],
  theme = 'emerald',
  enableRightClickArrows = true,
  onMove,
}) => {
  const boardRef = useRef<HTMLDivElement | null>(null);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [dragFrom, setDragFrom] = useState<Square | null>(null);
  const touchDragRef = useRef<{
    pointerId: number;
    from: Square;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PieceColor;
  } | null>(null);

  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<BoardSquareHighlight[]>([]);
  const [rightDrag, setRightDrag] = useState<{
    from: Square;
    current: Square;
    color: BoardArrow['color'];
  } | null>(null);

  useEffect(() => {
    setUserArrows([]);
    setUserHighlights([]);
    setRightDrag(null);
    setSelectedSquare(null);
    setDragFrom(null);
    setPendingPromotion(null);
  }, [fen]);

  useEffect(() => {
    if (!interactive && !allowPremove) {
      setSelectedSquare(null);
      setDragFrom(null);
      setPendingPromotion(null);
    }
  }, [interactive, allowPremove]);

  // Cancel queued premove or promotion chooser on Escape key (only when no modal dialog is open)
  useEffect(() => {
    if (!queuedPremove && !pendingPromotion) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('[role="dialog"]')) return;
      if (pendingPromotion) {
        setPendingPromotion(null);
        setSelectedSquare(null);
        return;
      }
      if (queuedPremove && onQueuePremove) {
        onQueuePremove(null);
        setSelectedSquare(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [queuedPremove, onQueuePremove, pendingPromotion]);

  const palette = BOARD_THEMES[theme];

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const isPremoveModeActive =
    allowPremove && premoveColor !== undefined && chess.turn() !== premoveColor && !interactive;

  const canSelectForNormalMove = (sq: Square): boolean => {
    if (!interactive) return false;
    const piece = chess.get(sq);
    if (!piece) return false;
    if (piece.color !== chess.turn()) return false;
    if (allowedMoveColor !== 'both' && piece.color !== allowedMoveColor) return false;
    return true;
  };

  const canSelectForPremove = (sq: Square): boolean => {
    if (!isPremoveModeActive || !premoveColor) return false;
    const piece = chess.get(sq);
    return Boolean(piece && piece.color === premoveColor);
  };

  const canControlPiece = (sq: Square): boolean => {
    return canSelectForNormalMove(sq) || canSelectForPremove(sq);
  };

  const activeSelectedSquare = useMemo(() => {
    if (!selectedSquare) return null;
    if (interactive) {
      const p = chess.get(selectedSquare);
      if (!p || p.color !== chess.turn()) return null;
      if (allowedMoveColor !== 'both' && p.color !== allowedMoveColor) return null;
      return selectedSquare;
    }
    if (isPremoveModeActive && premoveColor) {
      const p = chess.get(selectedSquare);
      if (!p || p.color !== premoveColor) return null;
      return selectedSquare;
    }
    return null;
  }, [selectedSquare, chess, interactive, allowedMoveColor, isPremoveModeActive, premoveColor]);

  const legalTargets = useMemo(() => {
    const source = dragFrom ?? activeSelectedSquare;
    if (!source || !interactive) return new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    const moves = chess.moves({ square: source, verbose: true });
    const map = new Map<string, { isCapture: boolean; isPromotion: boolean }>();
    for (const m of moves) {
      map.set(m.to, {
        isCapture: m.captured !== undefined || m.isEnPassant(),
        isPromotion: m.isPromotion(),
      });
    }
    return map;
  }, [chess, activeSelectedSquare, dragFrom, interactive]);

  const premoveTargets = useMemo(() => {
    const source = dragFrom ?? activeSelectedSquare;
    if (!source || !isPremoveModeActive || !premoveColor) return new Set<string>();
    const p = chess.get(source);
    if (!p || p.color !== premoveColor) return new Set<string>();
    return computePremoveTargets(chess, source, p.type, premoveColor);
  }, [chess, activeSelectedSquare, dragFrom, isPremoveModeActive, premoveColor]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.isCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const cell = board[r][c];
        if (cell && cell.type === 'k' && cell.color === turn) {
          return cell.square;
        }
      }
    }
    return null;
  }, [chess]);

  const pointToSquare = (clientX: number, clientY: number): Square | null => {
    const el = boardRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const relX = (clientX - rect.left) / rect.width;
    const relY = (clientY - rect.top) / rect.height;
    if (relX < 0 || relX >= 1 || relY < 0 || relY >= 1) return null;
    const col = Math.min(7, Math.max(0, Math.floor(relX * 8)));
    const row = Math.min(7, Math.max(0, Math.floor(relY * 8)));
    const fileIdx = orientation === 'w' ? col : 7 - col;
    const rankIdx = orientation === 'w' ? 7 - row : row;
    return `${FILES[fileIdx]}${rankIdx + 1}` as Square;
  };

  const handleBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 0) {
      if (userArrows.length > 0 || userHighlights.length > 0) {
        setUserArrows([]);
        setUserHighlights([]);
      }
      return;
    }

    if (e.button === 2) {
      // Right-click cancels a queued premove first (Chess.com behavior)
      if (queuedPremove && onQueuePremove) {
        e.preventDefault();
        onQueuePremove(null);
        setSelectedSquare(null);
        return;
      }

      if (enableRightClickArrows) {
        e.preventDefault();
        const sq = pointToSquare(e.clientX, e.clientY);
        if (!sq) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore
        }
        setRightDrag({
          from: sq,
          current: sq,
          color: pickAnnotationColor(e),
        });
      }
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rightDrag) return;
    const sq = pointToSquare(e.clientX, e.clientY);
    if (sq && sq !== rightDrag.current) {
      setRightDrag((prev) => (prev ? { ...prev, current: sq } : null));
    }
  };

  const handleBoardPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rightDrag || e.button !== 2) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const endSq = pointToSquare(e.clientX, e.clientY) ?? rightDrag.current;
    const { from, color } = rightDrag;
    setRightDrag(null);

    if (endSq === from) {
      setUserHighlights((prev) => {
        const exists = prev.some((h) => h.square === from && h.color === color);
        if (exists) return prev.filter((h) => !(h.square === from && h.color === color));
        return [...prev.filter((h) => h.square !== from), { square: from, color }];
      });
    } else {
      setUserArrows((prev) => {
        const exists = prev.some((a) => a.from === from && a.to === endSq);
        if (exists) return prev.filter((a) => !(a.from === from && a.to === endSq));
        return [...prev, { from, to: endSq, color, opacity: 0.85 }];
      });
    }
  };

  const attemptMove = (from: Square, to: Square) => {
    if (isPremoveModeActive) {
      if (premoveTargets.has(to) && onQueuePremove) {
        onQueuePremove({ from, to });
      }
      setSelectedSquare(null);
      setDragFrom(null);
      return;
    }

    if (!interactive || !onMove) return;
    const moves = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (moves.length === 0) return;

    const isPromo = moves.some((m) => m.isPromotion());
    if (isPromo) {
      const piece = chess.get(from);
      if (piece) {
        setPendingPromotion({ from, to, color: piece.color });
        setSelectedSquare(null);
        setDragFrom(null);
        return;
      }
    }

    onMove(from, to);
    setSelectedSquare(null);
    setDragFrom(null);
  };

  const handleSquareClick = (sq: Square) => {
    if (pendingPromotion) return;

    if (isPremoveModeActive) {
      if (activeSelectedSquare && activeSelectedSquare !== sq) {
        if (premoveTargets.has(sq) && onQueuePremove) {
          onQueuePremove({ from: activeSelectedSquare, to: sq });
          setSelectedSquare(null);
          return;
        }
      }
      if (canSelectForPremove(sq)) {
        setSelectedSquare((prev) => (prev === sq ? null : sq));
      } else {
        setSelectedSquare(null);
        if (queuedPremove && onQueuePremove) {
          onQueuePremove(null);
        }
      }
      return;
    }

    if (!interactive) return;

    if (activeSelectedSquare && activeSelectedSquare !== sq) {
      if (legalTargets.has(sq)) {
        attemptMove(activeSelectedSquare, sq);
        return;
      }
    }

    if (canSelectForNormalMove(sq)) {
      setSelectedSquare((prev) => (prev === sq ? null : sq));
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePromotionChoice = (promoPiece: PieceType) => {
    if (!pendingPromotion || !onMove) return;
    onMove(pendingPromotion.from, pendingPromotion.to, promoPiece);
    setPendingPromotion(null);
  };

  const displayRanks = orientation === 'w' ? RANKS : [...RANKS].reverse();
  const displayFiles = orientation === 'w' ? FILES : [...FILES].reverse();

  const combinedArrows: BoardArrow[] = useMemo(() => {
    const list: BoardArrow[] = [...arrows, ...userArrows];
    if (rightDrag && rightDrag.from !== rightDrag.current) {
      list.push({
        from: rightDrag.from,
        to: rightDrag.current,
        color: rightDrag.color,
        opacity: 0.68,
      });
    }
    return list;
  }, [arrows, userArrows, rightDrag]);

  return (
    <div
      ref={boardRef}
      onContextMenu={(e) => {
        if (enableRightClickArrows || queuedPremove) e.preventDefault();
      }}
      onPointerDown={handleBoardPointerDown}
      onPointerMove={handleBoardPointerMove}
      onPointerUp={handleBoardPointerUp}
      onPointerCancel={() => setRightDrag(null)}
      className="relative select-none aspect-square w-full rounded-xl overflow-hidden shadow-2xl ring-1 ring-slate-700/80 bg-slate-900"
    >
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayRanks.map((rank, rowIdx) =>
          displayFiles.map((file, colIdx) => {
            const sq = `${file}${rank}` as Square;
            const fileNum = file.charCodeAt(0) - 97;
            const rankNum = parseInt(rank, 10) - 1;
            const isLight = (fileNum + rankNum) % 2 === 1;

            const piece = chess.get(sq);
            const isSelected = activeSelectedSquare === sq;
            const isLastFrom = lastMove?.from === sq;
            const isLastTo = lastMove?.to === sq;
            const isPremoveSq = queuedPremove?.from === sq || queuedPremove?.to === sq;
            const isKingInCheck = checkedKingSquare === sq;
            const targetMeta = legalTargets.get(sq);
            const isPremoveTarget = premoveTargets.has(sq);
            const isDraggable = canControlPiece(sq);
            const userHighlight = userHighlights.find((h) => h.square === sq);

            let bgColor = isLight ? palette.light : palette.dark;
            if (isLastFrom || isLastTo) {
              bgColor = isLight ? palette.lastMoveLight : palette.lastMoveDark;
            }
            if (isSelected) {
              bgColor = isPremoveModeActive ? '#fb7185' : palette.selected;
            }

            const badgeMeta =
              moveBadge && moveBadge.square === sq ? CLASSIFICATION_META[moveBadge.classification] : null;

            return (
              <div
                key={sq}
                data-square={sq}
                data-premove={isPremoveSq ? 'true' : undefined}
                onClick={() => handleSquareClick(sq)}
                onDragOver={(e) => {
                  if (dragFrom && (legalTargets.has(sq) || premoveTargets.has(sq))) {
                    e.preventDefault();
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (dragFrom) {
                    attemptMove(dragFrom, sq);
                    setDragFrom(null);
                  }
                }}
                style={{
                  backgroundColor: bgColor,
                  boxShadow: isKingInCheck ? 'inset 0 0 22px 6px rgba(225, 29, 72, 0.85)' : undefined,
                }}
                className={`relative flex items-center justify-center chess-square-transition ${
                  interactive || isPremoveModeActive ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {/* Queued Premove Highlight (Chess.com rose-crimson style) */}
                {isPremoveSq && (
                  <div
                    style={{ backgroundColor: 'rgba(244, 63, 94, 0.48)' }}
                    className="absolute inset-0 pointer-events-none z-0"
                  />
                )}

                {/* User right-click square highlight */}
                {userHighlight && (
                  <div
                    style={{ backgroundColor: HIGHLIGHT_RGBA[userHighlight.color] }}
                    className="absolute inset-0 pointer-events-none z-0"
                  />
                )}

                {colIdx === 0 && (
                  <span
                    style={{ color: isLight ? palette.lightCoord : palette.darkCoord }}
                    className="absolute top-[1px] left-[2px] sm:top-0.5 sm:left-1 text-[8px] sm:text-[11px] font-extrabold leading-none pointer-events-none opacity-90 z-10 select-none"
                  >
                    {rank}
                  </span>
                )}

                {rowIdx === 7 && (
                  <span
                    style={{ color: isLight ? palette.lightCoord : palette.darkCoord }}
                    className="absolute bottom-[1px] right-[2px] sm:bottom-0.5 sm:right-1 text-[8px] sm:text-[11px] font-extrabold leading-none pointer-events-none opacity-90 z-10 select-none"
                  >
                    {file}
                  </span>
                )}

                {/* Legal target dot or capture ring */}
                {targetMeta && !targetMeta.isCapture && (
                  <div className="w-[30%] h-[30%] rounded-full bg-slate-900/30 pointer-events-none z-10" />
                )}
                {targetMeta && targetMeta.isCapture && (
                  <div className="absolute inset-1 rounded-full border-[4px] sm:border-[5px] border-slate-900/30 pointer-events-none z-10" />
                )}

                {/* Premove candidate target dot */}
                {!interactive && isPremoveTarget && (
                  <div className="w-[26%] h-[26%] rounded-full bg-rose-600/45 pointer-events-none z-10" />
                )}

                {piece && (
                  <div
                    draggable={isDraggable}
                    onPointerDown={(e) => {
                      if ((e.pointerType !== 'touch' && e.pointerType !== 'pen') || !isDraggable) {
                        return;
                      }
                      touchDragRef.current = {
                        pointerId: e.pointerId,
                        from: sq,
                        startX: e.clientX,
                        startY: e.clientY,
                        moved: false,
                      };
                      try {
                        e.currentTarget.setPointerCapture(e.pointerId);
                      } catch {
                        // Ignore
                      }
                    }}
                    onPointerMove={(e) => {
                      const td = touchDragRef.current;
                      if (!td || td.pointerId !== e.pointerId) return;
                      if (!td.moved) {
                        const dx = e.clientX - td.startX;
                        const dy = e.clientY - td.startY;
                        if (dx * dx + dy * dy >= 64) {
                          td.moved = true;
                          setDragFrom(td.from);
                          setSelectedSquare(td.from);
                        }
                      }
                    }}
                    onPointerUp={(e) => {
                      const td = touchDragRef.current;
                      if (!td || td.pointerId !== e.pointerId) return;
                      touchDragRef.current = null;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // Ignore
                      }
                      if (td.moved) {
                        const targetSq = pointToSquare(e.clientX, e.clientY);
                        setDragFrom(null);
                        if (targetSq && targetSq !== td.from) {
                          attemptMove(td.from, targetSq);
                        }
                      }
                    }}
                    onPointerCancel={(e) => {
                      const td = touchDragRef.current;
                      if (!td || td.pointerId !== e.pointerId) return;
                      touchDragRef.current = null;
                      setDragFrom(null);
                    }}
                    onDragStart={(e) => {
                      if (!isDraggable) {
                        e.preventDefault();
                        return;
                      }
                      setDragFrom(sq);
                      setSelectedSquare(sq);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', sq);
                    }}
                    onDragEnd={() => setDragFrom(null)}
                    className={`w-[82%] h-[82%] sm:w-[87%] sm:h-[87%] z-10 flex items-center justify-center transition-transform duration-100 ${
                      isDraggable ? 'hover:scale-105 active:scale-95 cursor-grab active:cursor-grabbing touch-none' : ''
                    }`}
                  >
                    <ChessPieceSvg type={piece.type} color={piece.color} className="w-full h-full drop-shadow-sm" />
                  </div>
                )}

                {badgeMeta && (
                  <div
                    title={badgeMeta.label}
                    className={`absolute -top-0.5 -right-0.5 z-30 min-w-[20px] h-[20px] sm:min-w-[24px] sm:h-[24px] px-1 rounded-full flex items-center justify-center text-[10px] sm:text-[11px] font-extrabold shadow-md ring-2 ring-slate-950 pointer-events-none ${badgeMeta.badgeBg} ${badgeMeta.badgeText}`}
                  >
                    {badgeMeta.symbol}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Arrows Overlay */}
      {combinedArrows.length > 0 && (
        <svg
          viewBox="0 0 800 800"
          className="absolute inset-0 w-full h-full pointer-events-none z-20"
        >
          {combinedArrows.map((arrow, idx) => {
            const start = squareToSvgCenter(arrow.from, orientation);
            const end = squareToSvgCenter(arrow.to, orientation);
            const dx = end.x - start.x;
            const dy = end.y - start.y;
            const dist = Math.hypot(dx, dy);
            if (dist < 1) return null;

            const ux = dx / dist;
            const uy = dy / dist;
            const headLen = 30;
            const headWidth = 22;
            const shaftWidth = 13;

            const startOffset = 18;
            const endOffset = 14;
            const sx = start.x + ux * startOffset;
            const sy = start.y + uy * startOffset;
            const tipX = end.x - ux * endOffset;
            const tipY = end.y - uy * endOffset;
            const baseX = tipX - ux * headLen;
            const baseY = tipY - uy * headLen;

            const px = -uy;
            const py = ux;

            const leftWingX = baseX + px * headWidth;
            const leftWingY = baseY + py * headWidth;
            const rightWingX = baseX - px * headWidth;
            const rightWingY = baseY - py * headWidth;

            const fillColor = ARROW_COLORS[arrow.color];
            const opacity = arrow.opacity ?? 0.82;

            return (
              <g key={`${arrow.from}-${arrow.to}-${arrow.color}-${idx}`} opacity={opacity}>
                <line
                  x1={sx}
                  y1={sy}
                  x2={baseX}
                  y2={baseY}
                  stroke={fillColor}
                  strokeWidth={shaftWidth}
                  strokeLinecap="round"
                />
                <polygon
                  points={`${tipX},${tipY} ${leftWingX},${leftWingY} ${rightWingX},${rightWingY}`}
                  fill={fillColor}
                />
              </g>
            );
          })}
        </svg>
      )}

      {/* Pawn Promotion Modal Overlay */}
      {pendingPromotion && (
        <div className="absolute inset-0 z-40 bg-slate-950/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-4 shadow-2xl max-w-xs w-full text-center">
            <p className="text-sm font-semibold text-slate-200 mb-3">Pilih Promosi Pion</p>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as PieceType[]).map((pieceType) => (
                <button
                  key={pieceType}
                  type="button"
                  onClick={() => handlePromotionChoice(pieceType)}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-emerald-600/30 border border-slate-700 hover:border-emerald-400 transition-colors flex flex-col items-center gap-1"
                >
                  <div className="w-10 h-10">
                    <ChessPieceSvg type={pieceType} color={pendingPromotion.color} />
                  </div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingPromotion(null)}
              className="mt-3 text-xs text-slate-400 hover:text-slate-200"
            >
              Batal
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
