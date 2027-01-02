import { Chess, type Square } from 'chess.js';
import type {
  EngineScore,
  HangingPieceInfo,
  MoveClassification,
  PieceColor,
  PieceType,
  TacticalFacts,
} from '../types/chess';
import {
  CLASSIFICATION_META,
  PIECE_NAMES_ID,
  PIECE_VALUES,
  formatEngineScore,
} from '../utils/chessHelpers';
import { detectOpening } from '../data/openings';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const CORE_CENTER = new Set(['d4', 'e4', 'd5', 'e5']);
const EXTENDED_CENTER = new Set(['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6']);

interface SquareCoords {
  file: number; // 0..7
  rank: number; // 0..7 (0 = rank 1, 7 = rank 8)
}

function squareToCoords(sq: string): SquareCoords {
  return {
    file: sq.charCodeAt(0) - 97,
    rank: parseInt(sq[1], 10) - 1,
  };
}

function coordsToSquare(file: number, rank: number): Square | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return `${FILES[file]}${rank + 1}` as Square;
}

/**
 * Computes all pseudo-legal attackers of `targetSquare` by `byColor` directly from the board array.
 * Returns the list of attacking piece types sorted by ascending piece value.
 */
function getAttackers(chess: Chess, targetSquare: Square, byColor: PieceColor): PieceType[] {
  const { file, rank } = squareToCoords(targetSquare);
  const attackers: PieceType[] = [];

  // 1. Pawn attacks (a white pawn attacks rank+1, so a white pawn attacking targetSquare sits on rank-1)
  const pawnRank = byColor === 'w' ? rank - 1 : rank + 1;
  for (const df of [-1, 1]) {
    const sq = coordsToSquare(file + df, pawnRank);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === 'p') {
      attackers.push('p');
    }
  }

  // 2. Knight attacks
  const knightOffsets = [
    [-2, -1], [-2, 1], [-1, -2], [-1, 2],
    [1, -2], [1, 2], [2, -1], [2, 1],
  ];
  for (const [df, dr] of knightOffsets) {
    const sq = coordsToSquare(file + df, rank + dr);
    if (!sq) continue;
    const p = chess.get(sq);
    if (p && p.color === byColor && p.type === 'n') {
      attackers.push('n');
    }
  }

  // 3. King attacks
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const sq = coordsToSquare(file + df, rank + dr);
      if (!sq) continue;
      const p = chess.get(sq);
      if (p && p.color === byColor && p.type === 'k') {
        attackers.push('k');
      }
    }
  }

  // 4. Sliding diagonal (Bishop / Queen)
  const diagDirs = [
    [1, 1], [1, -1], [-1, 1], [-1, -1],
  ];
  for (const [df, dr] of diagDirs) {
    let f = file + df;
    let r = rank + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r)!;
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
          attackers.push(p.type);
        }
        break;
      }
      f += df;
      r += dr;
    }
  }

  // 5. Sliding orthogonal (Rook / Queen)
  const orthoDirs = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];
  for (const [df, dr] of orthoDirs) {
    let f = file + df;
    let r = rank + dr;
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      const sq = coordsToSquare(f, r)!;
      const p = chess.get(sq);
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
          attackers.push(p.type);
        }
        break;
      }
      f += df;
      r += dr;
    }
  }

  attackers.sort((a, b) => PIECE_VALUES[a] - PIECE_VALUES[b]);
  return attackers;
}

/**
 * Detects non-king pieces belonging to `ownerColor` that are either:
 * - Attacked by opponent and completely undefended, OR
 * - Attacked by a strictly lower-value opponent piece (en prise / bad trade).
 */
export function findHangingPieces(chess: Chess, ownerColor: PieceColor): HangingPieceInfo[] {
  const opponent: PieceColor = ownerColor === 'w' ? 'b' : 'w';
  const hanging: HangingPieceInfo[] = [];

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const sq = coordsToSquare(file, rank)!;
      const piece = chess.get(sq);
      if (!piece || piece.color !== ownerColor || piece.type === 'k') continue;

      const attackers = getAttackers(chess, sq, opponent);
      if (attackers.length === 0) continue;

      const defenders = getAttackers(chess, sq, ownerColor);
      const isUndefended = defenders.length === 0;
      // A king cannot legally capture a defended piece, and PIECE_VALUES.k === 0 must not shadow cheaper attackers
      const effectiveAttackers = isUndefended
        ? attackers
        : attackers.filter((p) => p !== 'k');
      if (!isUndefended && effectiveAttackers.length === 0) continue;

      const lowestAttackerVal =
        effectiveAttackers.length > 0 ? PIECE_VALUES[effectiveAttackers[0]] : 0;
      const pieceVal = PIECE_VALUES[piece.type];

      const isAttackedByCheaper = lowestAttackerVal > 0 && lowestAttackerVal < pieceVal;
      const isOutnumbered = effectiveAttackers.length > defenders.length && pieceVal >= 3;

      if (isUndefended || isAttackedByCheaper || isOutnumbered) {
        hanging.push({
          square: sq,
          piece: piece.type,
          color: ownerColor,
          value: pieceVal,
        });
      }
    }
  }

  hanging.sort((a, b) => b.value - a.value);
  return hanging;
}

export function computeMaterialDiffWhite(chess: Chess): number {
  let diff = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k') continue;
      const val = PIECE_VALUES[cell.type];
      diff += cell.color === 'w' ? val : -val;
    }
  }
  return diff;
}

export function detectGamePhase(chess: Chess, ply: number): 'opening' | 'middlegame' | 'endgame' {
  let minorAndMajorMaterial = 0;
  let queensCount = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (!cell || cell.type === 'k' || cell.type === 'p') continue;
      minorAndMajorMaterial += PIECE_VALUES[cell.type];
      if (cell.type === 'q') queensCount++;
    }
  }

  if (minorAndMajorMaterial <= 26 || (queensCount === 0 && minorAndMajorMaterial <= 32)) {
    return 'endgame';
  }
  if (ply <= 18) {
    return 'opening';
  }
  return 'middlegame';
}

function computeCenterControl(chess: Chess, color: PieceColor): number {
  let score = 0;
  for (const sq of CORE_CENTER) {
    const square = sq as Square;
    const p = chess.get(square);
    if (p && p.color === color) score += p.type === 'p' ? 2.5 : 1.5;
    score += getAttackers(chess, square, color).length * 1.0;
  }
  for (const sq of EXTENDED_CENTER) {
    const square = sq as Square;
    const p = chess.get(square);
    if (p && p.color === color && p.type !== 'k') score += 0.5;
    score += getAttackers(chess, square, color).length * 0.25;
  }
  return score;
}

/**
 * Safely converts an array of UCI moves (e.g. ['e2e4', 'e7e5']) from `startFen` into SAN strings.
 */
export function uciLineToSan(startFen: string, uciMoves: string[], maxPlies = 6): string[] {
  const result: string[] = [];
  try {
    const temp = new Chess(startFen);
    for (const uci of uciMoves.slice(0, maxPlies)) {
      if (!uci || uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length >= 5 ? uci[4] : undefined;
      const move = temp.move({ from, to, promotion });
      if (!move) break;
      result.push(move.san);
    }
  } catch {
    // Return partial conversion if invalid sequence encountered
  }
  return result;
}

/**
 * Extracts strictly verifiable board facts comparing state before and after a move.
 */
export function extractTacticalFacts(params: {
  fenBefore: string;
  fenAfter: string;
  moveSan: string;
  moveUci: string;
  movingColor: PieceColor;
  ply: number;
  sanHistoryIncludingCurrent: string[];
  previousPieceMovesInOpening: string[];
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  bestMoveSan: string | null;
  isStandardStart?: boolean;
}): TacticalFacts {
  const {
    fenBefore,
    fenAfter,
    moveSan,
    moveUci,
    movingColor,
    ply,
    sanHistoryIncludingCurrent,
    previousPieceMovesInOpening,
    evalBefore,
    evalAfter,
    bestMoveSan,
    isStandardStart = true,
  } = params;

  const beforeChess = new Chess(fenBefore);
  const afterChess = new Chess(fenAfter);
  const opponent: PieceColor = movingColor === 'w' ? 'b' : 'w';

  const fromSq = moveUci.slice(0, 2) as Square;
  const toSq = moveUci.slice(2, 4) as Square;
  const movedPiece = beforeChess.get(fromSq);
  const targetBefore = beforeChess.get(toSq);

  const isCapture = moveSan.includes('x');
  const capturedPiece = targetBefore ? targetBefore.type : isCapture ? 'p' : null;
  const isCheck = afterChess.isCheck();
  const isCheckmate = afterChess.isCheckmate();
  const isCastling = moveSan === 'O-O' || moveSan === 'O-O-O';
  const isPromotion = moveSan.includes('=');

  const gamePhase = detectGamePhase(afterChess, ply);
  const opening = isStandardStart ? detectOpening(sanHistoryIncludingCurrent, fenAfter) : null;

  const playerHangingPiecesAfter = findHangingPieces(afterChess, movingColor);
  const opponentHangingPiecesAfter = findHangingPieces(afterChess, opponent);

  const materialDiffWhiteBefore = computeMaterialDiffWhite(beforeChess);
  const materialDiffWhiteAfter = computeMaterialDiffWhite(afterChess);

  const centerBefore = computeCenterControl(beforeChess, movingColor);
  const centerAfter = computeCenterControl(afterChess, movingColor);

  const startRank = movingColor === 'w' ? '1' : '8';
  const developedMinorPiece =
    gamePhase === 'opening' &&
    movedPiece !== undefined &&
    (movedPiece.type === 'n' || movedPiece.type === 'b') &&
    fromSq[1] === startRank;

  const movedSamePieceTwiceInOpening =
    gamePhase === 'opening' &&
    !isCapture &&
    !isCheck &&
    !isCastling &&
    movedPiece !== undefined &&
    movedPiece.type !== 'p' &&
    previousPieceMovesInOpening.includes(fromSq);

  const missedTacticCapture =
    bestMoveSan !== null && bestMoveSan !== moveSan && bestMoveSan.includes('x');

  const hadForcedMate =
    evalBefore.mate !== null &&
    ((movingColor === 'w' && evalBefore.mate > 0) || (movingColor === 'b' && evalBefore.mate < 0));
  const stillHasForcedMate =
    evalAfter.mate !== null &&
    ((movingColor === 'w' && evalAfter.mate > 0) || (movingColor === 'b' && evalAfter.mate < 0));
  const missedMate = hadForcedMate && !stillHasForcedMate && !isCheckmate;

  const opponentHadMateBefore =
    evalBefore.mate !== null &&
    ((movingColor === 'w' && evalBefore.mate < 0) || (movingColor === 'b' && evalBefore.mate > 0));
  const opponentHasMateAfter =
    evalAfter.mate !== null &&
    ((movingColor === 'w' && evalAfter.mate < 0) || (movingColor === 'b' && evalAfter.mate > 0));
  const allowedMate = !opponentHadMateBefore && opponentHasMateAfter;

  return {
    gamePhase,
    openingName: opening ? opening.entry.indonesianName : null,
    openingEco: opening ? opening.entry.eco : null,
    isCapture,
    capturedPiece,
    isCheck,
    isCheckmate,
    isCastling,
    isPromotion,
    playerHangingPiecesAfter,
    opponentHangingPiecesAfter,
    missedTacticCapture,
    missedMate,
    allowedMate,
    materialDiffWhiteBefore,
    materialDiffWhiteAfter,
    centerControlDelta: Math.round((centerAfter - centerBefore) * 10) / 10,
    developedMinorPiece,
    movedSamePieceTwiceInOpening,
  };
}

export interface MoveSacrificeAnalysis {
  /** Direct recapture on the square the opponent just moved to (excluded from Great Move false positives) */
  isObviousRecapture: boolean;
  /** Genuine active OR passive piece sacrifice (offering >= 2 points of net material) */
  isSacrifice: boolean;
  /** Whether the sacrifice is a passive/counter-attack sacrifice on another square */
  isPassiveSacrifice: boolean;
}

/**
 * Determines whether a played move is an obvious recapture or a genuine piece sacrifice:
 * - Active sacrifice: moving a piece onto a hanging square with net material risk >= 2
 *   (e.g. Ne3+, Nxf7, Bxh7+, Rxc3, but NOT an equal 3-for-3 trade like Bxa3).
 * - Passive / counter-attack sacrifice: leaving another mobile piece worth >= 3 hanging
 *   without capturing equal/higher material when EITHER:
 *   (P1) the opponent's best engine reply (`afterBestMoveUci`) actually captures that hanging
 *        piece (proving the piece is genuinely sacrificed in the PV, e.g. 19...Ba4 -> 20.Bxg4), OR
 *   (P2) the piece newly became hanging on THIS move (e.g. moving a defender away for a deadly
 *        counter-threat that forces the opponent to decline the sacrifice).
 */
export function detectMoveSacrificeAndRecapture(params: {
  fenBefore: string;
  toSquare: string;
  capturedPiece: PieceType | null;
  playerHangingPiecesAfter: HangingPieceInfo[];
  bestMoveUci: string | null;
  afterBestMoveUci?: string | null;
  previousMoveToSquare?: string | null;
}): MoveSacrificeAnalysis {
  const {
    fenBefore,
    toSquare,
    capturedPiece,
    playerHangingPiecesAfter,
    bestMoveUci,
    afterBestMoveUci = null,
    previousMoveToSquare = null,
  } = params;

  const capturedVal = capturedPiece ? PIECE_VALUES[capturedPiece] : 0;
  const hangingOnDest = playerHangingPiecesAfter.find((h) => h.square === toSquare);

  const isActiveSacrifice =
    hangingOnDest !== undefined &&
    hangingOnDest.value >= 3 &&
    hangingOnDest.value - capturedVal >= 2;

  let isPassiveSacrifice = false;
  if (!isActiveSacrifice) {
    const candidates = playerHangingPiecesAfter.filter(
      (h) => h.square !== toSquare && h.value >= 3 && h.value - capturedVal >= 2
    );
    if (candidates.length > 0) {
      const beforeChess = new Chess(fenBefore);
      const movingColor = beforeChess.turn();
      const beforeHangingSquares = new Set(
        findHangingPieces(beforeChess, movingColor).map((h) => h.square)
      );
      const oppBestTarget =
        afterBestMoveUci && afterBestMoveUci.length >= 4 ? afterBestMoveUci.slice(2, 4) : null;

      isPassiveSacrifice = candidates.some((h) => {
        const wasMobile = beforeChess.moves({ square: h.square as Square }).length > 0;
        if (!wasMobile) return false;
        const acceptedInPv = oppBestTarget === h.square;
        const newlyExposedAndEndorsed =
          !beforeHangingSquares.has(h.square) &&
          !(bestMoveUci && bestMoveUci.startsWith(h.square));
        return acceptedInPv || newlyExposedAndEndorsed;
      });
    }
  }

  const isSacrifice = isActiveSacrifice || isPassiveSacrifice;

  let isObviousRecapture = false;
  if (capturedPiece !== null && !isSacrifice) {
    if (previousMoveToSquare) {
      isObviousRecapture = previousMoveToSquare === toSquare;
    } else {
      isObviousRecapture = hangingOnDest === undefined && capturedVal >= 3;
    }
  }

  return {
    isObviousRecapture,
    isSacrifice,
    isPassiveSacrifice,
  };
}

/**
 * Generates an accurate, grounded Indonesian explanation directly from Stockfish evaluation and TacticalFacts.
 * Works 100% offline with zero hallucination and serves as immediate feedback before/without Gemini API.
 */
export function buildDeterministicCoachText(params: {
  san: string;
  classification: MoveClassification;
  evalBefore: EngineScore;
  evalAfter: EngineScore;
  bestMoveSan: string | null;
  bestLineSan: string[];
  continuationSan: string[];
  facts: TacticalFacts;
  cpLoss: number;
}): string {
  const {
    san,
    classification,
    evalBefore,
    evalAfter,
    bestMoveSan,
    bestLineSan,
    continuationSan,
    facts,
    cpLoss,
  } = params;

  const meta = CLASSIFICATION_META[classification];
  const scoreBeforeStr = formatEngineScore(evalBefore);
  const scoreAfterStr = formatEngineScore(evalAfter);
  const parts: string[] = [];

  if (facts.isCheckmate) {
    return `Skakmat dengan ${san}! Kamu menutup permainan secara sempurna.`;
  }

  if (classification === 'book') {
    const opName = facts.openingName ? `${facts.openingName} (${facts.openingEco})` : 'teori pembukaan standar';
    parts.push(`${san} merupakan langkah teori yang solid dalam ${opName}.`);
    if (facts.developedMinorPiece) {
      parts.push('Perwira ringan aktif dikembangkan menuju kendali petak penting.');
    } else if (facts.isCastling) {
      parts.push('Rokade mengamankan raja sekaligus mengaktifkan benteng menuju pusat.');
    }
    return parts.join(' ');
  }

  if (classification === 'brilliant') {
    const sacLabel =
      bestMoveSan && bestMoveSan !== san ? 'pengorbanan taktis tajam' : 'pengorbanan terbaik';
    parts.push(`Langkah brilian ${san}! Kamu menemukan ${sacLabel} yang menjaga atau meningkatkan keunggulan posisi (${scoreBeforeStr} -> ${scoreAfterStr}).`);
  } else if (classification === 'great') {
    parts.push(`Langkah hebat (${san})! Ini adalah satu-satunya langkah kritis yang mempertahankan atau memenangkan posisi (${scoreBeforeStr} -> ${scoreAfterStr}).`);
  } else if (classification === 'best' || classification === 'excellent') {
    parts.push(`${meta.label} (${san}). Evaluasi tetap terjaga di ${scoreAfterStr}.`);
    if (facts.isCastling) {
      parts.push('Raja berhasil diamankan tepat waktu dan koneksi benteng mulai terbuka.');
    } else if (facts.developedMinorPiece) {
      parts.push('Pengembangan perwira ringan membantu menguasai ruang pusat.');
    } else if (facts.isCapture && facts.capturedPiece) {
      parts.push(`Penangkapan ${PIECE_NAMES_ID[facts.capturedPiece]} lawan dilakukan pada momen yang tepat.`);
    } else if (facts.centerControlDelta >= 1.5) {
      parts.push('Langkah ini memperkuat dominasi di petak-petak pusat papan.');
    }
  } else if (classification === 'good') {
    parts.push(`${san} adalah langkah yang cukup solid (${scoreBeforeStr} -> ${scoreAfterStr}).`);
    if (bestMoveSan && bestMoveSan !== san) {
      parts.push(`Alternatif sedikit lebih tajam menurut Stockfish adalah ${bestMoveSan}.`);
    }
  } else if (classification === 'miss') {
    parts.push(`Peluang terlewat (${san}): kamu memiliki kesempatan menang besar di ${scoreBeforeStr}, tetapi langkah ini membuat keunggulan menyusut ke ${scoreAfterStr} meski posisi belum kalah.`);
    if (facts.missedMate && bestMoveSan) {
      parts.push(`Ada peluang skakmat paksa yang dimulai dengan ${bestMoveSan}.`);
    } else if (bestMoveSan && bestMoveSan !== san) {
      const lineSuffix = bestLineSan.length > 1 ? ` (kelanjutan: ${bestLineSan.slice(0, 4).join(' ')})` : '';
      parts.push(`Seharusnya hukum lawan dengan ${bestMoveSan}${lineSuffix}.`);
    }
  } else {
    // Inaccuracy, Mistake, or Blunder
    const pawnLoss = (cpLoss / 100).toFixed(1);
    parts.push(`${meta.label}: ${san} menurunkan evaluasi dari ${scoreBeforeStr} menjadi ${scoreAfterStr} (selisih ~${pawnLoss} pion).`);

    if (facts.allowedMate) {
      parts.push('Bahaya kritis: langkah ini membuka ancaman skakmat paksa bagi lawan!');
    } else if (facts.missedMate) {
      parts.push(`Kamu melewatkan peluang skakmat paksa yang seharusnya dimulai dengan ${bestMoveSan ?? 'langkah terbaik'}.`);
    }

    if (facts.playerHangingPiecesAfter.length > 0) {
      const topHanging = facts.playerHangingPiecesAfter[0];
      parts.push(
        `Perhatikan ${PIECE_NAMES_ID[topHanging.piece]} di petak ${topHanging.square} yang kini rentan atau tidak terlindungi memadai.`
      );
    } else if (facts.missedTacticCapture && bestMoveSan) {
      parts.push(`Kamu melewatkan peluang penangkapan taktis melalui ${bestMoveSan}.`);
    } else if (facts.movedSamePieceTwiceInOpening) {
      parts.push('Di fase pembukaan, menggerakkan perwira yang sama berulang kali membuang tempo pengembangan.');
    }

    if (continuationSan.length > 0) {
      parts.push(`Balasan terkuat lawan: ${continuationSan.slice(0, 4).join(' ')}.`);
    }

    if (bestMoveSan && bestMoveSan !== san) {
      const lineSuffix = bestLineSan.length > 1 ? ` (kelanjutan: ${bestLineSan.slice(0, 4).join(' ')})` : '';
      parts.push(`Rekomendasi Stockfish: mainkan ${bestMoveSan}${lineSuffix}.`);
    }
  }

  return parts.join(' ');
}
