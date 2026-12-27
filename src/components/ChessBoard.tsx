import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import type {
  BoardArrow,
  BoardSquareHighlight,
  MoveClassification,
  PieceColor,
  PieceType,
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
  lastMove?: { from: string; to: string } | null;
  moveBadge?: { square: string; classification: MoveClassification } | null;
  arrows?: BoardArrow[];
  theme?: BoardTheme;
  enableRightClickArrows?: boolean;
  onMove?: (from: string, to: string, promotion?: PieceType) => boolean | void;
}

function squareToSvgCenter(square: string, orientation: PieceColor): { x: number; y: number } {
  const fileIdx = square.charCodeAt(0) - 97; // 0..7 (a..h)
  const rankIdx = parseInt(square[1], 10) - 1; // 0..7 (1..8)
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

export const ChessBoard: React.FC<ChessBoardProps> = ({
  fen,
  orientation = 'w',
  interactive = true,
  allowedMoveColor = 'both',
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
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: PieceColor;
  } | null>(null);

  // User right-click calculation arrows & highlights (Chess.com style)
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const [userHighlights, setUserHighlights] = useState<BoardSquareHighlight[]>([]);
  const [rightDrag, setRightDrag] = useState<{
    from: Square;
    current: Square;
    color: BoardArrow['color'];
  } | null>(null);

  // Clear calculation annotations when board position changes
  useEffect(() => {
    setUserArrows([]);
    setUserHighlights([]);
    setRightDrag(null);
  }, [fen]);

  const palette = BOARD_THEMES[theme];

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const activeSelectedSquare = useMemo(() => {
    if (!selectedSquare) return null;
    const p = chess.get(selectedSquare);
    if (!p || p.color !== chess.turn()) return null;
    if (allowedMoveColor !== 'both' && p.color !== allowedMoveColor) return null;
    return selectedSquare;
  }, [selectedSquare, chess, allowedMoveColor]);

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
      // Left click clears calculation annotations cleanly
      if (userArrows.length > 0 || userHighlights.length > 0) {
        setUserArrows([]);
        setUserHighlights([]);
      }
      return;
    }

    if (e.button === 2 && enableRightClickArrows) {
      e.preventDefault();
      const sq = pointToSquare(e.clientX, e.clientY);
      if (!sq) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture unsupported
      }
      setRightDrag({
        from: sq,
        current: sq,
        color: pickAnnotationColor(e),
      });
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
      // Right-click same square -> toggle square highlight
      setUserHighlights((prev) => {
        const exists = prev.some((h) => h.square === from && h.color === color);
        if (exists) return prev.filter((h) => !(h.square === from && h.color === color));
        return [...prev.filter((h) => h.square !== from), { square: from, color }];
      });
    } else {
      // Right-click drag -> toggle calculation arrow
      setUserArrows((prev) => {
        const exists = prev.some((a) => a.from === from && a.to === endSq);
        if (exists) return prev.filter((a) => !(a.from === from && a.to === endSq));
        return [...prev, { from, to: endSq, color, opacity: 0.85 }];
      });
    }
  };

  const canControlPiece = (sq: Square): boolean => {
    if (!interactive) return false;
    const piece = chess.get(sq);
    if (!piece) return false;
    if (piece.color !== chess.turn()) return false;
    if (allowedMoveColor !== 'both' && piece.color !== allowedMoveColor) return false;
    return true;
  };

  const attemptMove = (from: Square, to: Square) => {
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
    if (!interactive || pendingPromotion) return;

    if (activeSelectedSquare && activeSelectedSquare !== sq) {
      if (legalTargets.has(sq)) {
        attemptMove(activeSelectedSquare, sq);
        return;
      }
    }

    if (canControlPiece(sq)) {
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
        if (enableRightClickArrows) e.preventDefault();
      }}
      onPointerDown={handleBoardPointerDown}
      onPointerMove={handleBoardPointerMove}
      onPointerUp={handleBoardPointerUp}
      onPointerCancel={() => setRightDrag(null)}
      className="relative select-none aspect-square w-full rounded-xl overflow-hidden shadow-2xl ring-1 ring-slate-700/80 bg-slate-900"
    >
      {/* 8x8 Square Grid */}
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
            const isKingInCheck = checkedKingSquare === sq;
            const targetMeta = legalTargets.get(sq);
            const isDraggable = canControlPiece(sq);
            const userHighlight = userHighlights.find((h) => h.square === sq);

            let bgColor = isLight ? palette.light : palette.dark;
            if (isLastFrom || isLastTo) {
              bgColor = isLight ? palette.lastMoveLight : palette.lastMoveDark;
            }
            if (isSelected) {
              bgColor = palette.selected;
            }

            const badgeMeta =
              moveBadge && moveBadge.square === sq ? CLASSIFICATION_META[moveBadge.classification] : null;

            return (
              <div
                key={sq}
                data-square={sq}
                onClick={() => handleSquareClick(sq)}
                onDragOver={(e) => {
                  if (dragFrom && legalTargets.has(sq)) {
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
                  interactive ? 'cursor-pointer' : 'cursor-default'
                }`}
              >
                {/* User right-click square highlight */}
                {userHighlight && (
                  <div
                    style={{ backgroundColor: HIGHLIGHT_RGBA[userHighlight.color] }}
                    className="absolute inset-0 pointer-events-none z-0"
                  />
                )}

                {/* Rank coordinate on leftmost column */}
                {colIdx === 0 && (
                  <span
                    style={{ color: isLight ? palette.lightCoord : palette.darkCoord }}
                    className="absolute top-0.5 left-1 text-[10px] sm:text-xs font-bold leading-none pointer-events-none opacity-85 z-10"
                  >
                    {rank}
                  </span>
                )}

                {/* File coordinate on bottom row */}
                {rowIdx === 7 && (
                  <span
                    style={{ color: isLight ? palette.lightCoord : palette.darkCoord }}
                    className="absolute bottom-0.5 right-1 text-[10px] sm:text-xs font-bold leading-none pointer-events-none opacity-85 z-10"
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

                {/* Piece */}
                {piece && (
                  <div
                    draggable={isDraggable}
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
                    className={`w-[88%] h-[88%] z-10 flex items-center justify-center transition-transform duration-100 ${
                      isDraggable ? 'hover:scale-105 active:scale-95 cursor-grab active:cursor-grabbing' : ''
                    }`}
                  >
                    <ChessPieceSvg type={piece.type} color={piece.color} className="w-full h-full drop-shadow-sm" />
                  </div>
                )}

                {/* Move classification badge */}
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

      {/* SVG Arrows Overlay (Engine + Lesson + User Calculation Arrows) */}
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
