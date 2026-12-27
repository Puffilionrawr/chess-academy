import { Chess } from 'chess.js';
import type { PieceColor } from '../types/chess';

export type FideOutcomeType =
  | 'ongoing'
  | 'checkmate'
  | 'stalemate'
  | 'dead-position'
  | 'fivefold-repetition'
  | 'seventyfive-move';

export interface FideDrawClaim {
  canClaimThreefold: boolean;
  canClaimFiftyMove: boolean;
  repetitionCount: number;
  halfmoveClock: number;
  fullMovesWithoutProgress: number;
}

export interface FideGameStatus {
  isAutomaticOver: boolean;
  outcome: FideOutcomeType;
  winner: PieceColor | null;
  reason: string;
  articleRef: string | null;
  claim: FideDrawClaim;
}

/**
 * Computes a FIDE Article 9.2.2 compliant position key:
 * 1. Piece placement
 * 2. Active color
 * 3. Castling availability
 * 4. En passant square ONLY if an en passant capture is actually legal in this position
 */
export function getFideRepetitionKey(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  if (parts.length < 4) return fen;

  const [placement, turn, castling, rawEp] = parts;
  let effectiveEp = '-';

  if (rawEp && rawEp !== '-') {
    try {
      const chess = new Chess(fen);
      const hasLegalEp = chess.moves({ verbose: true }).some((m) => m.isEnPassant());
      if (hasLegalEp) {
        effectiveEp = rawEp;
      }
    } catch {
      effectiveEp = '-';
    }
  }

  return `${placement} ${turn} ${castling} ${effectiveEp}`;
}

/**
 * Parses the FEN halfmove clock (5th field: consecutive plies without pawn move or capture).
 */
export function getHalfmoveClock(fen: string): number {
  const parts = fen.trim().split(/\s+/);
  const val = parts.length >= 5 ? parseInt(parts[4], 10) : 0;
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

/**
 * Checks official FIDE Article 5.2.2 dead positions (insufficient mating material):
 * - K vs K
 * - K+B vs K
 * - K+N vs K
 * - K+B(s) vs K+B(s) where all bishops reside on squares of the same color
 */
function isFideDeadPosition(chess: Chess): boolean {
  if (chess.isInsufficientMaterial()) return true;

  const board = chess.board();
  let bishopSquareColor: number | null = null;
  let bishopCount = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell || cell.type === 'k') continue;
      if (cell.type !== 'b') return false;
      const sqColor = (r + c) % 2;
      if (bishopSquareColor === null) {
        bishopSquareColor = sqColor;
      } else if (bishopSquareColor !== sqColor) {
        return false;
      }
      bishopCount++;
    }
  }

  return bishopCount > 0;
}

/**
 * Evaluates full FIDE Laws of Chess termination & draw-claim status given the complete
 * sequence of FENs from the start of the game (inclusive of the current position as last element).
 */
export function evaluateFideStatus(fenHistory: string[]): FideGameStatus {
  const currentFen = fenHistory.length > 0 ? fenHistory[fenHistory.length - 1] : new Chess().fen();
  const chess = new Chess(currentFen);

  const halfmoveClock = getHalfmoveClock(currentFen);
  const fullMovesWithoutProgress = Math.floor(halfmoveClock / 2);

  // Count exact FIDE repetition occurrences of the current position across history
  const currentKey = getFideRepetitionKey(currentFen);
  let repetitionCount = 0;
  for (const fen of fenHistory) {
    if (getFideRepetitionKey(fen) === currentKey) {
      repetitionCount++;
    }
  }

  const claim: FideDrawClaim = {
    canClaimThreefold: repetitionCount >= 3 && repetitionCount < 5,
    canClaimFiftyMove: halfmoveClock >= 100 && halfmoveClock < 150,
    repetitionCount,
    halfmoveClock,
    fullMovesWithoutProgress,
  };

  // FIDE Art. 5.1 & 9.6: Checkmate ALWAYS takes precedence over 5-fold / 75-move draw
  if (chess.isCheckmate()) {
    const winner: PieceColor = chess.turn() === 'w' ? 'b' : 'w';
    return {
      isAutomaticOver: true,
      outcome: 'checkmate',
      winner,
      reason: `Skakmat! ${winner === 'w' ? 'Putih' : 'Hitam'} memenangkan partai.`,
      articleRef: 'FIDE Pasal 5.1.1',
      claim: { ...claim, canClaimThreefold: false, canClaimFiftyMove: false },
    };
  }

  // FIDE Art. 5.2.1: Stalemate (Pat)
  if (chess.isStalemate()) {
    return {
      isAutomaticOver: true,
      outcome: 'stalemate',
      winner: null,
      reason: 'Remis otomatis karena Pat (Stalemate): tidak ada langkah legal tanpa sedang skak.',
      articleRef: 'FIDE Pasal 5.2.1',
      claim: { ...claim, canClaimThreefold: false, canClaimFiftyMove: false },
    };
  }

  // FIDE Art. 5.2.2: Dead position (insufficient material)
  if (isFideDeadPosition(chess)) {
    return {
      isAutomaticOver: true,
      outcome: 'dead-position',
      winner: null,
      reason: 'Remis otomatis karena Posisi Mati (materi tidak mungkin menghasilkan skakmat).',
      articleRef: 'FIDE Pasal 5.2.2',
      claim: { ...claim, canClaimThreefold: false, canClaimFiftyMove: false },
    };
  }

  // FIDE Art. 9.6.1: Fivefold repetition (automatic mandatory draw)
  if (repetitionCount >= 5) {
    return {
      isAutomaticOver: true,
      outcome: 'fivefold-repetition',
      winner: null,
      reason: 'Remis otomatis karena Pengulangan Posisi 5 Kali (Fivefold Repetition).',
      articleRef: 'FIDE Pasal 9.6.1',
      claim: { ...claim, canClaimThreefold: false, canClaimFiftyMove: false },
    };
  }

  // FIDE Art. 9.6.2: 75-move rule (150 half-moves without pawn move or capture -> automatic mandatory draw)
  if (halfmoveClock >= 150) {
    return {
      isAutomaticOver: true,
      outcome: 'seventyfive-move',
      winner: null,
      reason: 'Remis otomatis karena Aturan 75 Langkah (75 langkah penuh tanpa gerak pion atau penangkapan).',
      articleRef: 'FIDE Pasal 9.6.2',
      claim: { ...claim, canClaimThreefold: false, canClaimFiftyMove: false },
    };
  }

  return {
    isAutomaticOver: false,
    outcome: 'ongoing',
    winner: null,
    reason: '',
    articleRef: null,
    claim,
  };
}
