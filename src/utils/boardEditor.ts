import { Chess, type Square } from 'chess.js';
import type { PieceColor, PieceType } from '../types/chess';

export interface PlacedPiece {
  type: PieceType;
  color: PieceColor;
}

export type BoardPieceMap = Partial<Record<Square, PlacedPiece>>;

export interface CastlingRights {
  wK: boolean;
  wQ: boolean;
  bK: boolean;
  bQ: boolean;
}

export interface CustomBoardState {
  pieces: BoardPieceMap;
  turn: PieceColor;
  castling: CastlingRights;
  enPassant: Square | '-';
  halfmoveClock: number;
  fullmoveNumber: number;
}

export interface CustomPositionPreset {
  id: string;
  label: string;
  description: string;
  fen: string;
}

export interface CustomPositionValidation {
  valid: boolean;
  fen: string;
  errors: string[];
  warnings: string[];
  /** Suggested one-click fix when the only reason it's illegal is wrong side-to-move */
  canFixByFlippingTurn: boolean;
  isCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isInsufficientMaterial: boolean;
  legalMoveCount: number;
  terminalMessage: string | null;
}

export const EDITOR_FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const EDITOR_RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
export const ONLY_KINGS_FEN = '4k3/8/8/8/8/8/8/4K3 w - - 0 1';
export const EMPTY_BOARD_FEN = '8/8/8/8/8/8/8/8 w - - 0 1';

export const CUSTOM_BOARD_PRESETS: CustomPositionPreset[] = [
  {
    id: 'standard',
    label: 'Posisi Awal',
    description: 'Susunan standar 32 buah catur',
    fen: STANDARD_START_FEN,
  },
  {
    id: 'kings-only',
    label: 'Sisa 2 Raja',
    description: 'Mulai cepat menyusun puzzle / endgame',
    fen: ONLY_KINGS_FEN,
  },
  {
    id: 'empty',
    label: 'Kosongkan',
    description: 'Papan kosong total dari nol',
    fen: EMPTY_BOARD_FEN,
  },
  {
    id: 'kr-vs-k',
    label: 'K+R vs K',
    description: 'Latihan skakmat Benteng dasar',
    fen: '4k3/8/8/8/8/8/1R6/4K3 w - - 0 1',
  },
  {
    id: 'kp-vs-k',
    label: 'K+P vs K',
    description: 'Latihan oposisi & promosi pion',
    fen: '4k3/8/8/8/4P3/8/8/4K3 w - - 0 1',
  },
  {
    id: 'lucena',
    label: 'Posisi Lucena',
    description: 'Endgame Benteng klasik (jembatan)',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
  },
];

const PIECE_TO_CHAR: Record<PieceType, string> = {
  p: 'p',
  n: 'n',
  b: 'b',
  r: 'r',
  q: 'q',
  k: 'k',
};

const CHAR_TO_PIECE: Record<string, PlacedPiece> = {
  P: { type: 'p', color: 'w' },
  N: { type: 'n', color: 'w' },
  B: { type: 'b', color: 'w' },
  R: { type: 'r', color: 'w' },
  Q: { type: 'q', color: 'w' },
  K: { type: 'k', color: 'w' },
  p: { type: 'p', color: 'b' },
  n: { type: 'n', color: 'b' },
  b: { type: 'b', color: 'b' },
  r: { type: 'r', color: 'b' },
  q: { type: 'q', color: 'b' },
  k: { type: 'k', color: 'b' },
};

function coordsToSquare(fileIdx: number, rankIdx: number): Square | null {
  if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) return null;
  return `${EDITOR_FILES[fileIdx]}${rankIdx + 1}` as Square;
}

function squareToCoords(sq: Square): { file: number; rank: number } {
  return {
    file: sq.charCodeAt(0) - 97,
    rank: parseInt(sq[1], 10) - 1,
  };
}

/**
 * Checks which castling rights are structurally possible given current King & Rook placement.
 */
export function getAvailableCastlingRights(pieces: BoardPieceMap): CastlingRights {
  const hasPiece = (sq: Square, color: PieceColor, type: PieceType) => {
    const p = pieces[sq];
    return Boolean(p && p.color === color && p.type === type);
  };

  const wKingHome = hasPiece('e1', 'w', 'k');
  const bKingHome = hasPiece('e8', 'b', 'k');

  return {
    wK: wKingHome && hasPiece('h1', 'w', 'r'),
    wQ: wKingHome && hasPiece('a1', 'w', 'r'),
    bK: bKingHome && hasPiece('h8', 'b', 'r'),
    bQ: bKingHome && hasPiece('a8', 'b', 'r'),
  };
}

export function sanitizeCastlingRights(
  pieces: BoardPieceMap,
  requested: CastlingRights
): CastlingRights {
  const avail = getAvailableCastlingRights(pieces);
  return {
    wK: avail.wK && requested.wK,
    wQ: avail.wQ && requested.wQ,
    bK: avail.bK && requested.bK,
    bQ: avail.bQ && requested.bQ,
  };
}

/**
 * Computes candidate en passant squares structurally consistent with the current board and turn.
 */
export function getCandidateEnPassantSquares(
  pieces: BoardPieceMap,
  turn: PieceColor
): Square[] {
  const candidates: Square[] = [];
  for (let f = 0; f < 8; f++) {
    const file = EDITOR_FILES[f];
    if (turn === 'w') {
      // Black just moved pawn from rank 7 -> rank 5; target is rank 6
      const pawnSq = `${file}5` as Square;
      const targetSq = `${file}6` as Square;
      const originSq = `${file}7` as Square;
      const p = pieces[pawnSq];
      if (p?.color === 'b' && p.type === 'p' && !pieces[targetSq] && !pieces[originSq]) {
        candidates.push(targetSq);
      }
    } else {
      // White just moved pawn from rank 2 -> rank 4; target is rank 3
      const pawnSq = `${file}4` as Square;
      const targetSq = `${file}3` as Square;
      const originSq = `${file}2` as Square;
      const p = pieces[pawnSq];
      if (p?.color === 'w' && p.type === 'p' && !pieces[targetSq] && !pieces[originSq]) {
        candidates.push(targetSq);
      }
    }
  }
  return candidates;
}

/**
 * Parses a FEN string (even an incomplete/illegal editing FEN like empty board) into CustomBoardState.
 */
export function fenToCustomBoardState(rawFen: string): CustomBoardState | null {
  const trimmed = rawFen.trim();
  if (!trimmed) return null;
  const parts = trimmed.split(/\s+/);
  const placement = parts[0];
  const rows = placement.split('/');
  if (rows.length !== 8) return null;

  const pieces: BoardPieceMap = {};
  for (let r = 0; r < 8; r++) {
    const rankChar = EDITOR_RANKS[r];
    let fileIdx = 0;
    for (const ch of rows[r]) {
      if (ch >= '1' && ch <= '8') {
        fileIdx += parseInt(ch, 10);
      } else if (CHAR_TO_PIECE[ch]) {
        if (fileIdx > 7) return null;
        const sq = `${EDITOR_FILES[fileIdx]}${rankChar}` as Square;
        pieces[sq] = { ...CHAR_TO_PIECE[ch] };
        fileIdx += 1;
      } else {
        return null;
      }
    }
    if (fileIdx !== 8) return null;
  }

  const turn: PieceColor = parts[1] === 'b' ? 'b' : 'w';
  const castlingStr = parts[2] ?? '-';
  const rawCastling: CastlingRights = {
    wK: castlingStr.includes('K'),
    wQ: castlingStr.includes('Q'),
    bK: castlingStr.includes('k'),
    bQ: castlingStr.includes('q'),
  };
  const castling = sanitizeCastlingRights(pieces, rawCastling);

  const epRaw = parts[3] ?? '-';
  const candidates = getCandidateEnPassantSquares(pieces, turn);
  const enPassant: Square | '-' =
    epRaw !== '-' && candidates.includes(epRaw as Square) ? (epRaw as Square) : '-';

  const halfmoveClock = Math.max(0, parseInt(parts[4] ?? '0', 10) || 0);
  const fullmoveNumber = Math.max(1, parseInt(parts[5] ?? '1', 10) || 1);

  return {
    pieces,
    turn,
    castling,
    enPassant,
    halfmoveClock,
    fullmoveNumber,
  };
}

/**
 * Serializes CustomBoardState into a canonical 6-field FEN string.
 */
export function customBoardStateToFen(state: CustomBoardState): string {
  const rankStrings: string[] = [];
  for (const rank of EDITOR_RANKS) {
    let row = '';
    let emptyRun = 0;
    for (const file of EDITOR_FILES) {
      const sq = `${file}${rank}` as Square;
      const piece = state.pieces[sq];
      if (!piece) {
        emptyRun += 1;
      } else {
        if (emptyRun > 0) {
          row += String(emptyRun);
          emptyRun = 0;
        }
        const ch = PIECE_TO_CHAR[piece.type];
        row += piece.color === 'w' ? ch.toUpperCase() : ch;
      }
    }
    if (emptyRun > 0) row += String(emptyRun);
    rankStrings.push(row);
  }

  const safeCastling = sanitizeCastlingRights(state.pieces, state.castling);
  let castlingStr = '';
  if (safeCastling.wK) castlingStr += 'K';
  if (safeCastling.wQ) castlingStr += 'Q';
  if (safeCastling.bK) castlingStr += 'k';
  if (safeCastling.bQ) castlingStr += 'q';
  if (!castlingStr) castlingStr = '-';

  const validEpCandidates = getCandidateEnPassantSquares(state.pieces, state.turn);
  const epStr =
    state.enPassant !== '-' && validEpCandidates.includes(state.enPassant)
      ? state.enPassant
      : '-';

  return `${rankStrings.join('/')} ${state.turn} ${castlingStr} ${epStr} ${state.halfmoveClock} ${state.fullmoveNumber}`;
}

/**
 * Pure board-level attack check that works on ANY piece placement without relying on chess.js.
 */
export function isSquareAttackedBy(
  pieces: BoardPieceMap,
  target: Square,
  attackerColor: PieceColor
): boolean {
  const { file: tf, rank: tr } = squareToCoords(target);

  // 1. Pawn attacks
  const pawnOriginRank = attackerColor === 'w' ? tr - 1 : tr + 1;
  for (const df of [-1, 1]) {
    const sq = coordsToSquare(tf + df, pawnOriginRank);
    if (sq) {
      const p = pieces[sq];
      if (p && p.color === attackerColor && p.type === 'p') return true;
    }
  }

  // 2. Knight attacks
  const knightOffsets: [number, number][] = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [df, dr] of knightOffsets) {
    const sq = coordsToSquare(tf + df, tr + dr);
    if (sq) {
      const p = pieces[sq];
      if (p && p.color === attackerColor && p.type === 'n') return true;
    }
  }

  // 3. King attacks
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const sq = coordsToSquare(tf + df, tr + dr);
      if (sq) {
        const p = pieces[sq];
        if (p && p.color === attackerColor && p.type === 'k') return true;
      }
    }
  }

  // 4. Sliding pieces: Bishop / Queen diagonals
  const diagDirs: [number, number][] = [
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  for (const [df, dr] of diagDirs) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r)!;
      const p = pieces[sq];
      if (p) {
        if (p.color === attackerColor && (p.type === 'b' || p.type === 'q')) {
          return true;
        }
        break;
      }
      f += df;
      r += dr;
    }
  }

  // 5. Sliding pieces: Rook / Queen orthogonals
  const orthoDirs: [number, number][] = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];
  for (const [df, dr] of orthoDirs) {
    let f = tf + df;
    let r = tr + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r)!;
      const p = pieces[sq];
      if (p) {
        if (p.color === attackerColor && (p.type === 'r' || p.type === 'q')) {
          return true;
        }
        break;
      }
      f += df;
      r += dr;
    }
  }

  return false;
}

/**
 * Validates a custom board position rigorously BEFORE passing it to Stockfish WASM
 * to guarantee Stockfish never receives an illegal FEN that could crash or trap WASM.
 */
export function validateCustomPosition(state: CustomBoardState): CustomPositionValidation {
  const fen = customBoardStateToFen(state);
  const errors: string[] = [];
  const warnings: string[] = [];

  const whiteKings: Square[] = [];
  const blackKings: Square[] = [];
  const badPawns: Square[] = [];
  let whitePawns = 0;
  let blackPawns = 0;
  let whiteTotal = 0;
  let blackTotal = 0;

  for (const [sqKey, piece] of Object.entries(state.pieces) as [Square, PlacedPiece | undefined][]) {
    if (!piece) continue;
    if (piece.color === 'w') {
      whiteTotal += 1;
      if (piece.type === 'k') whiteKings.push(sqKey);
      if (piece.type === 'p') {
        whitePawns += 1;
        if (sqKey[1] === '1' || sqKey[1] === '8') badPawns.push(sqKey);
      }
    } else {
      blackTotal += 1;
      if (piece.type === 'k') blackKings.push(sqKey);
      if (piece.type === 'p') {
        blackPawns += 1;
        if (sqKey[1] === '1' || sqKey[1] === '8') badPawns.push(sqKey);
      }
    }
  }

  if (whiteKings.length !== 1) {
    errors.push(
      `Posisi wajib memiliki tepat 1 Raja Putih (saat ini: ${whiteKings.length}).`
    );
  }
  if (blackKings.length !== 1) {
    errors.push(
      `Posisi wajib memiliki tepat 1 Raja Hitam (saat ini: ${blackKings.length}).`
    );
  }

  if (whiteKings.length === 1 && blackKings.length === 1) {
    const wk = squareToCoords(whiteKings[0]);
    const bk = squareToCoords(blackKings[0]);
    if (Math.max(Math.abs(wk.file - bk.file), Math.abs(wk.rank - bk.rank)) <= 1) {
      errors.push('Raja Putih dan Raja Hitam tidak boleh bersebelahan.');
    }
  }

  if (badPawns.length > 0) {
    errors.push(
      `Pion tidak boleh diletakkan di baris 1 atau baris 8 (ditemukan di: ${badPawns.join(', ')}).`
    );
  }

  if (whitePawns > 8) {
    errors.push(`Maksimal 8 pion Putih (saat ini: ${whitePawns}).`);
  }
  if (blackPawns > 8) {
    errors.push(`Maksimal 8 pion Hitam (saat ini: ${blackPawns}).`);
  }
  if (whiteTotal > 16) {
    errors.push(`Maksimal 16 buah Putih (saat ini: ${whiteTotal}).`);
  }
  if (blackTotal > 16) {
    errors.push(`Maksimal 16 buah Hitam (saat ini: ${blackTotal}).`);
  }

  // Critical Stockfish safety check: side NOT to move cannot already be in check!
  let onlyOpponentInCheckError = false;
  if (whiteKings.length === 1 && blackKings.length === 1) {
    const opponentColor: PieceColor = state.turn === 'w' ? 'b' : 'w';
    const opponentKingSq = opponentColor === 'w' ? whiteKings[0] : blackKings[0];
    const sideToMoveKingSq = state.turn === 'w' ? whiteKings[0] : blackKings[0];

    const opponentInCheck = isSquareAttackedBy(state.pieces, opponentKingSq, state.turn);
    const sideToMoveInCheck = isSquareAttackedBy(state.pieces, sideToMoveKingSq, opponentColor);

    if (opponentInCheck) {
      const oppLabel = opponentColor === 'w' ? 'Putih' : 'Hitam';
      const turnLabel = state.turn === 'w' ? 'Putih' : 'Hitam';
      errors.push(
        `Raja ${oppLabel} sudah dalam posisi skak padahal sekarang giliran ${turnLabel} jalan. Ganti giliran ke ${oppLabel} atau pindahkan buah penyerang.`
      );
      if (errors.length === 1 && !sideToMoveInCheck) {
        onlyOpponentInCheckError = true;
      }
    }
  }

  if (errors.length > 0) {
    return {
      valid: false,
      fen,
      errors,
      warnings,
      canFixByFlippingTurn: onlyOpponentInCheckError,
      isCheck: false,
      isCheckmate: false,
      isStalemate: false,
      isInsufficientMaterial: false,
      legalMoveCount: 0,
      terminalMessage: null,
    };
  }

  // Final authoritative check through chess.js
  try {
    const chess = new Chess(fen);
    const legalMoveCount = chess.moves().length;
    const isCheck = chess.isCheck();
    const isCheckmate = chess.isCheckmate();
    const isStalemate = chess.isStalemate();
    const isInsufficientMaterial = chess.isInsufficientMaterial();

    let terminalMessage: string | null = null;
    if (isCheckmate) {
      const winner = state.turn === 'w' ? 'Hitam' : 'Putih';
      terminalMessage = `Posisi ini sudah Skakmat — ${winner} menang! Tidak ada langkah legal tersisa.`;
    } else if (isStalemate) {
      terminalMessage = 'Posisi ini sudah Pat (Stalemate / Remis) — tidak ada langkah legal tersisa.';
    } else if (isInsufficientMaterial) {
      warnings.push('Materi tidak cukup untuk skakmat (Remis teoretis menurut FIDE Pasal 5.2.2).');
    }

    return {
      valid: true,
      fen: chess.fen(),
      errors: [],
      warnings,
      canFixByFlippingTurn: false,
      isCheck,
      isCheckmate,
      isStalemate,
      isInsufficientMaterial,
      legalMoveCount,
      terminalMessage,
    };
  } catch (err) {
    return {
      valid: false,
      fen,
      errors: [
        err instanceof Error
          ? `FEN tidak valid menurut aturan catur: ${err.message}`
          : 'Posisi papan tidak valid menurut aturan catur.',
      ],
      warnings,
      canFixByFlippingTurn: false,
      isCheck: false,
      isCheckmate: false,
      isStalemate: false,
      isInsufficientMaterial: false,
      legalMoveCount: 0,
      terminalMessage: null,
    };
  }
}

/**
 * Helper: sets or clears a piece on a square, enforcing single-King replacement convenience
 * when placing a King (moves existing King of same color instead of creating duplicates!).
 */
export function placePieceOnCustomBoard(
  state: CustomBoardState,
  square: Square,
  piece: PlacedPiece | null,
  options?: { moveExistingKing?: boolean }
): CustomBoardState {
  const nextPieces: BoardPieceMap = { ...state.pieces };

  if (piece === null) {
    delete nextPieces[square];
  } else {
    // Convenience: if user places a White/Black King, relocate the existing King of that color
    // so the board always stays valid without forcing the user to manually delete the old King!
    if (piece.type === 'k' && options?.moveExistingKing !== false) {
      for (const [sqKey, existing] of Object.entries(nextPieces) as [Square, PlacedPiece | undefined][]) {
        if (existing && existing.color === piece.color && existing.type === 'k' && sqKey !== square) {
          delete nextPieces[sqKey];
        }
      }
    }
    nextPieces[square] = { ...piece };
  }

  const nextCastling = sanitizeCastlingRights(nextPieces, state.castling);
  const validEp = getCandidateEnPassantSquares(nextPieces, state.turn);
  const nextEp =
    state.enPassant !== '-' && validEp.includes(state.enPassant) ? state.enPassant : '-';

  return {
    ...state,
    pieces: nextPieces,
    castling: nextCastling,
    enPassant: nextEp,
  };
}

/**
 * Moves a piece from `from` to `to` in editor mode (overwriting any piece on `to`).
 */
export function movePieceOnCustomBoard(
  state: CustomBoardState,
  from: Square,
  to: Square
): CustomBoardState {
  if (from === to) return state;
  const moving = state.pieces[from];
  if (!moving) return state;

  const nextPieces: BoardPieceMap = { ...state.pieces };
  delete nextPieces[from];
  nextPieces[to] = { ...moving };

  const nextCastling = sanitizeCastlingRights(nextPieces, state.castling);
  const validEp = getCandidateEnPassantSquares(nextPieces, state.turn);
  const nextEp =
    state.enPassant !== '-' && validEp.includes(state.enPassant) ? state.enPassant : '-';

  return {
    ...state,
    pieces: nextPieces,
    castling: nextCastling,
    enPassant: nextEp,
  };
}
