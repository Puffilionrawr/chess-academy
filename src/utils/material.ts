import { Chess } from 'chess.js';
import type { PieceColor, PieceType } from '../types/chess';

export type CapturablePieceType = Exclude<PieceType, 'k'>;

/** Standard classical chess piece point values */
export const PIECE_POINT_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const CAPTURABLE_ORDER: CapturablePieceType[] = ['q', 'r', 'b', 'n', 'p'];

export const PIECE_LABEL_ID: Record<CapturablePieceType, string> = {
  q: 'Menteri',
  r: 'Benteng',
  b: 'Gajah',
  n: 'Kuda',
  p: 'Pion',
};

export interface SideMaterialInfo {
  color: PieceColor;
  /** Opponent piece types captured by this side, sorted high-to-low (q, r, b, n, p) */
  capturedPieces: CapturablePieceType[];
  /** Sum of point values of all opponent pieces captured by this side */
  capturedPoints: number;
  /** Sum of point values of this side's pieces remaining on the board */
  boardPoints: number;
  /** Positive net material advantage over opponent on the board (0 if even or behind) */
  advantage: number;
}

export interface MaterialSummary {
  w: SideMaterialInfo;
  b: SideMaterialInfo;
  /** Positive means White leads, negative means Black leads, 0 means equal */
  balance: number;
}

const CHAR_TO_BOARD_PIECE: Record<string, { color: PieceColor; type: PieceType }> = {
  P: { color: 'w', type: 'p' },
  N: { color: 'w', type: 'n' },
  B: { color: 'w', type: 'b' },
  R: { color: 'w', type: 'r' },
  Q: { color: 'w', type: 'q' },
  K: { color: 'w', type: 'k' },
  p: { color: 'b', type: 'p' },
  n: { color: 'b', type: 'n' },
  b: { color: 'b', type: 'b' },
  r: { color: 'b', type: 'r' },
  q: { color: 'b', type: 'q' },
  k: { color: 'b', type: 'k' },
};

/**
 * Counts material points currently on the board directly from the FEN placement field.
 * Works safely even on incomplete/editing FENs (e.g., empty board or missing king in Custom Board Editor).
 */
export function countBoardMaterialFromFen(fen: string): { w: number; b: number } {
  const placement = (fen ?? '').trim().split(/\s+/)[0] ?? '';
  let w = 0;
  let b = 0;
  for (const ch of placement) {
    const info = CHAR_TO_BOARD_PIECE[ch];
    if (!info) continue;
    const pts = PIECE_POINT_VALUES[info.type];
    if (info.color === 'w') w += pts;
    else b += pts;
  }
  return { w, b };
}

function sortCaptured(list: CapturablePieceType[]): CapturablePieceType[] {
  return [...list].sort(
    (a, b) => CAPTURABLE_ORDER.indexOf(a) - CAPTURABLE_ORDER.indexOf(b)
  );
}

/**
 * Computes exact captured opponent pieces, earned capture points, remaining board points,
 * and net material advantage for both White and Black.
 *
 * When `startFen` and `uciMoves` (or `sanMoves`) are provided, captures are replayed accurately
 * through `chess.js` so en passant and promoted-piece captures never produce false ghost pawns.
 */
export function computeMaterialSummary(params: {
  currentFen: string;
  startFen?: string;
  uciMoves?: string[];
  sanMoves?: string[];
}): MaterialSummary {
  const { currentFen, startFen, uciMoves, sanMoves } = params;
  const boardPts = countBoardMaterialFromFen(currentFen);

  const capturedByW: CapturablePieceType[] = [];
  const capturedByB: CapturablePieceType[] = [];

  const hasUci = Boolean(uciMoves && uciMoves.length > 0);
  const hasSan = Boolean(sanMoves && sanMoves.length > 0);

  if (hasUci || hasSan) {
    try {
      const chess = startFen ? new Chess(startFen) : new Chess();
      if (hasUci && uciMoves) {
        for (const uci of uciMoves) {
          if (!uci || uci.length < 4) break;
          const from = uci.slice(0, 2);
          const to = uci.slice(2, 4);
          const promotion = uci.length >= 5 ? uci[4] : undefined;
          const res = chess.move({ from, to, promotion });
          if (!res) break;
          if (res.captured && res.captured !== 'k') {
            if (res.color === 'w') {
              capturedByW.push(res.captured as CapturablePieceType);
            } else {
              capturedByB.push(res.captured as CapturablePieceType);
            }
          }
        }
      } else if (hasSan && sanMoves) {
        for (const san of sanMoves) {
          const res = chess.move(san);
          if (!res) break;
          if (res.captured && res.captured !== 'k') {
            if (res.color === 'w') {
              capturedByW.push(res.captured as CapturablePieceType);
            } else {
              capturedByB.push(res.captured as CapturablePieceType);
            }
          }
        }
      }
    } catch {
      // Keep board material calculation intact even if replay fails
    }
  }

  const sortedW = sortCaptured(capturedByW);
  const sortedB = sortCaptured(capturedByB);

  const capturedPointsW = sortedW.reduce((sum, t) => sum + PIECE_POINT_VALUES[t], 0);
  const capturedPointsB = sortedB.reduce((sum, t) => sum + PIECE_POINT_VALUES[t], 0);

  const balance = boardPts.w - boardPts.b;

  return {
    w: {
      color: 'w',
      capturedPieces: sortedW,
      capturedPoints: capturedPointsW,
      boardPoints: boardPts.w,
      advantage: balance > 0 ? balance : 0,
    },
    b: {
      color: 'b',
      capturedPieces: sortedB,
      capturedPoints: capturedPointsB,
      boardPoints: boardPts.b,
      advantage: balance < 0 ? -balance : 0,
    },
    balance,
  };
}

/**
 * Builds a concise human-readable Indonesian tooltip breakdown of captured pieces & points.
 */
export function formatMaterialTooltip(side: SideMaterialInfo, opponentBoardPoints: number): string {
  const counts: Partial<Record<CapturablePieceType, number>> = {};
  for (const p of side.capturedPieces) {
    counts[p] = (counts[p] ?? 0) + 1;
  }

  const parts: string[] = [];
  for (const p of CAPTURABLE_ORDER) {
    const n = counts[p];
    if (n) {
      parts.push(`${n} ${PIECE_LABEL_ID[p]} (+${PIECE_POINT_VALUES[p] * n})`);
    }
  }

  const sideName = side.color === 'w' ? 'Putih' : 'Hitam';
  const capturedStr =
    parts.length > 0
      ? `Bidak lawan didapat ${sideName}: ${parts.join(', ')} = +${side.capturedPoints} poin.`
      : `Belum ada bidak lawan yang didapat ${sideName}.`;

  const boardStr = `Total materi di papan: ${side.boardPoints} vs ${opponentBoardPoints}${
    side.advantage > 0 ? ` (Unggul +${side.advantage})` : ''
  }.`;

  return `${capturedStr} ${boardStr}`;
}
