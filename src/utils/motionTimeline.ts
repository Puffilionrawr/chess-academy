import { Chess } from 'chess.js';
import { isMoveInOpeningBook } from '../data/openings';
import type { MoveClassification, MoveRecord, PieceColor, PieceType } from '../types/chess';
import type {
  ExportResolution,
  MotionAspectRatio,
  MotionBadgeType,
  MotionCameraState,
  MotionEditConfig,
  MotionEditMove,
  MotionEditSource,
  MotionFrameSample,
  MotionPace,
  MotionPresetId,
  MotionPresetMeta,
  MotionQualityPreset,
  MotionTimelineEvent,
  MotionTimelinePlan,
} from '../types/motionEdit';

const DEFAULT_START_FEN = new Chess().fen();

export const MOTION_PRESETS: Record<MotionPresetId, MotionPresetMeta> = {
  'monochrome-flash': {
    id: 'monochrome-flash',
    name: 'Monochrome Flash',
    tagline: '2D monokrom bersih -> ink-wash flash -> 2.5D gelap + laser skakmat',
    badgeText: 'Viral Sacrifice',
    accentHex: '#e2e8f0',
    secondaryHex: '#22d3ee',
    referenceStyle: 'Gaya @chessfxs (For Love Sacrifices Are Made)',
    defaultPace: 'balanced',
    defaultShowcaseId: 'opera-game',
  },
  'fiery-trap': {
    id: 'fiery-trap',
    name: 'Fiery Trap',
    tagline: 'Opening vektor bersih -> aura emas 2.5D -> shockwave api & rantai',
    badgeText: 'Opening Trap',
    accentHex: '#fb923c',
    secondaryHex: '#facc15',
    referenceStyle: 'Gaya @sneakmateyt (This Opening Should Be Banned)',
    defaultPace: 'balanced',
    defaultShowcaseId: 'blackburne-shilling',
  },
  'galactic-phonk': {
    id: 'galactic-phonk',
    name: 'Galactic Phonk',
    tagline: 'Grayscale kontras -> drop 2.5D kosmik -> fly-by bidak & papan pecah 3D',
    badgeText: 'Phonk Beat-Drop',
    accentHex: '#38bdf8',
    secondaryHex: '#a855f7',
    referenceStyle: 'Gaya @chessfxs (Most Galactic Knight Fork)',
    defaultPace: 'hype',
    defaultShowcaseId: 'legals-mate',
  },
  'crimson-mist': {
    id: 'crimson-mist',
    name: 'Crimson Mist',
    tagline: 'Kabut merah gelap -> kelopak sakura -> chromatic glitch & slash komet',
    badgeText: 'Knightmare',
    accentHex: '#f43f5e',
    secondaryHex: '#f472b6',
    referenceStyle: 'Gaya @chessfxs (KNIGHTMARE / Skyfall)',
    defaultPace: 'cinematic',
    defaultShowcaseId: 'caro-smother',
  },
};

export const MOTION_PRESET_LIST: MotionPresetMeta[] = [
  MOTION_PRESETS['monochrome-flash'],
  MOTION_PRESETS['fiery-trap'],
  MOTION_PRESETS['galactic-phonk'],
  MOTION_PRESETS['crimson-mist'],
];

export interface ShowcasePgnSeed {
  id: string;
  title: string;
  subtitle: string;
  whiteName: string;
  blackName: string;
  openingName: string;
  result: string;
  recommendedOrientation: PieceColor;
  recommendedStartPly: number;
  recommendedDropPly: number;
  presetHint: MotionPresetId;
  pgn: string;
  overrideBadges?: Record<number, MoveClassification>;
}

export const CURATED_SHOWCASE_SEEDS: ShowcasePgnSeed[] = [
  {
    id: 'opera-game',
    title: 'For Love, Sacrifices Are Made',
    subtitle: 'Paul Morphy vs Duke Karl (Paris, 1858)',
    whiteName: 'Paul Morphy',
    blackName: 'Duke Karl & Count Isouard',
    openingName: 'Philidor Defense (Opera Game)',
    result: '1-0',
    recommendedOrientation: 'w',
    recommendedStartPly: 18,
    recommendedDropPly: 31,
    presetHint: 'monochrome-flash',
    pgn: `[Event "Opera Game"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl & Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
    overrideBadges: {
      19: 'brilliant',
      25: 'great',
      31: 'brilliant',
      33: 'best',
    },
  },
  {
    id: 'blackburne-shilling',
    title: 'This Opening Should Be Banned',
    subtitle: 'Blackburne Shilling Gambit Trap',
    whiteName: 'Korban Jebakan',
    blackName: 'Blackburne Gambit',
    openingName: 'Italian Game: Blackburne Shilling',
    result: '0-1',
    recommendedOrientation: 'b',
    recommendedStartPly: 1,
    recommendedDropPly: 8,
    presetHint: 'fiery-trap',
    pgn: `[Event "Blackburne Shilling Trap"]
[White "White"]
[Black "Black"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1`,
    overrideBadges: {
      1: 'book',
      2: 'book',
      3: 'book',
      4: 'book',
      5: 'book',
      6: 'great',
      7: 'blunder',
      8: 'brilliant',
      10: 'great',
      12: 'best',
      14: 'brilliant',
    },
  },
  {
    id: 'legals-mate',
    title: 'Galactic Queen Sacrifice',
    subtitle: "Legal's Mate Trap (7 Langkah Skakmat)",
    whiteName: 'Kermur Sire de Legal',
    blackName: 'Saint Brie',
    openingName: "Philidor Defense: Legal's Mate",
    result: '1-0',
    recommendedOrientation: 'w',
    recommendedStartPly: 1,
    recommendedDropPly: 9,
    presetHint: 'galactic-phonk',
    pgn: `[Event "Legal's Mate"]
[White "Legal"]
[Black "Saint Brie"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0`,
    overrideBadges: {
      1: 'book',
      2: 'book',
      3: 'book',
      4: 'book',
      5: 'book',
      8: 'blunder',
      9: 'brilliant',
      10: 'blunder',
      11: 'great',
      13: 'brilliant',
    },
  },
  {
    id: 'caro-smother',
    title: 'KNIGHTMARE',
    subtitle: 'Caro-Kann Smothered Mate (6 Langkah)',
    whiteName: 'Knightmare',
    blackName: 'Caro-Kann',
    openingName: 'Caro-Kann Defense: Smothered Trap',
    result: '1-0',
    recommendedOrientation: 'w',
    recommendedStartPly: 1,
    recommendedDropPly: 9,
    presetHint: 'crimson-mist',
    pgn: `[Event "Caro-Kann Smothered Mate"]
[White "Knightmare"]
[Black "Defender"]
[Result "1-0"]

1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Nd7 5. Qe2 Ngf6 6. Nd6# 1-0`,
    overrideBadges: {
      1: 'book',
      2: 'book',
      3: 'book',
      4: 'book',
      5: 'book',
      6: 'book',
      7: 'book',
      8: 'book',
      9: 'great',
      10: 'blunder',
      11: 'brilliant',
    },
  },
];

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function getExportResolution(
  aspectRatio: MotionAspectRatio,
  quality: MotionQualityPreset
): ExportResolution {
  const isHd = quality === 'hd-1080p60';
  const fps = isHd ? 60 : 30;
  if (aspectRatio === '9:16') {
    return isHd
      ? { width: 1080, height: 1920, fps, videoBitrate: 10_000_000, label: '1080×1920 · 60fps' }
      : { width: 720, height: 1280, fps, videoBitrate: 5_000_000, label: '720×1280 · 30fps' };
  }
  if (aspectRatio === '1:1') {
    return isHd
      ? { width: 1080, height: 1080, fps, videoBitrate: 8_500_000, label: '1080×1080 · 60fps' }
      : { width: 720, height: 720, fps, videoBitrate: 4_500_000, label: '720×720 · 30fps' };
  }
  return isHd
    ? { width: 1920, height: 1080, fps, videoBitrate: 11_000_000, label: '1920×1080 · 60fps' }
    : { width: 1280, height: 720, fps, videoBitrate: 5_500_000, label: '1280×720 · 30fps' };
}

/**
 * Finds the square of the checked/checkmated king from a FEN string (or null).
 */
export function findCheckedKingSquare(fen: string): { square: string | null; isCheckmate: boolean } {
  try {
    const chess = new Chess(fen);
    const inCheck = chess.isCheck();
    const isCheckmate = chess.isCheckmate();
    if (!inCheck && !isCheckmate) {
      return { square: null, isCheckmate: false };
    }
    const turn = chess.turn();
    const board = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const cell = board[r][f];
        if (cell && cell.type === 'k' && cell.color === turn) {
          return { square: cell.square, isCheckmate };
        }
      }
    }
    return { square: null, isCheckmate };
  } catch {
    return { square: null, isCheckmate: false };
  }
}

/**
 * Converts a chess square ('e4') to 3D board local coordinates (-3.5..3.5).
 * File a..h maps along +X (White orientation), Rank 8..1 maps along -Z..+Z.
 */
export function squareToBoardXZ(
  square: string,
  orientation: PieceColor
): { x: number; z: number } {
  const fileIdx = Math.max(0, Math.min(7, square.charCodeAt(0) - 97));
  const rankNum = Math.max(1, Math.min(8, parseInt(square[1] || '1', 10)));
  const rankFromTop = 8 - rankNum; // 0 = rank 8, 7 = rank 1

  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankFromTop : 7 - rankFromTop;

  return {
    x: col - 3.5,
    z: row - 3.5,
  };
}

/**
 * Heuristic highlights for unanalyzed PGNs so badges still feel authentic before
 * a full Stockfish scan is requested.
 */
function inferHeuristicClassifications(
  moves: MotionEditMove[],
  isStandardStart: boolean
): void {
  const sanHistory: string[] = [];

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    sanHistory.push(m.san);
    if (m.classification) continue;

    if (m.isCheckmate) {
      m.classification = 'best';
      continue;
    }

    if (isStandardStart && i < 12 && isMoveInOpeningBook(sanHistory, m.fenAfter)) {
      m.classification = 'book';
      continue;
    }

    // Detect tactical sacrifice: moved piece or a valuable ally piece is captured on next ply,
    // yet moving side follows up with check / checkmate within 2 plies.
    const next = moves[i + 1];
    const follow = moves[i + 2];
    const nextCapturesMovedPiece =
      next && next.captured && next.to === m.to && PIECE_VALUES[m.piece] >= 3;
    const nextCapturesQueen = next && next.captured === 'q';
    const hasForcingFollowup =
      Boolean(follow && (follow.isCheck || follow.isCheckmate)) ||
      Boolean(moves[i + 4]?.isCheckmate);

    if ((nextCapturesMovedPiece || nextCapturesQueen) && hasForcingFollowup) {
      m.isSacrifice = true;
      m.classification = 'brilliant';
      continue;
    }

    if (m.isCheck && (m.captured || hasForcingFollowup)) {
      m.classification = 'great';
      continue;
    }
  }
}

function cleanPgnForChessJs(rawPgn: string): string {
  return rawPgn
    .replace(/\r\n/g, '\n')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\$\d+/g, ' ')
    .trim();
}

export function parsePgnToMotionSource(
  rawPgn: string,
  meta?: Partial<{
    id: string;
    title: string;
    subtitle: string;
    openingName: string;
    recommendedOrientation: PieceColor;
    recommendedStartPly: number;
    recommendedEndPly: number;
    recommendedDropPly: number;
    overrideBadges: Record<number, MoveClassification>;
  }>
): MotionEditSource {
  const cleaned = cleanPgnForChessJs(rawPgn);
  if (!cleaned) {
    throw new Error('PGN kosong. Tempelkan notasi PGN yang valid terlebih dahulu.');
  }

  const parser = new Chess();
  try {
    parser.loadPgn(cleaned);
  } catch {
    throw new Error('Format PGN tidak valid atau langkah ilegal terdeteksi.');
  }

  const headers = parser.getHeaders();
  const startFen =
    headers.FEN && headers.SetUp === '1' ? headers.FEN : DEFAULT_START_FEN;
  const isStandardStart = startFen.trim() === DEFAULT_START_FEN;
  const verbose = parser.history({ verbose: true });

  if (verbose.length === 0) {
    throw new Error('PGN tidak memiliki langkah catur yang bisa diputar.');
  }

  const replay = new Chess(startFen);
  const moves: MotionEditMove[] = [];

  for (let i = 0; i < verbose.length; i++) {
    const vm = verbose[i];
    const fenBefore = replay.fen();
    const moved = replay.move({
      from: vm.from,
      to: vm.to,
      promotion: vm.promotion,
    });
    if (!moved) break;
    const fenAfter = replay.fen();
    const ply = i + 1;
    const moveNumber = Math.ceil(ply / 2);
    const isCastling = moved.san.startsWith('O-O');

    moves.push({
      ply,
      moveNumber,
      color: moved.color as PieceColor,
      san: moved.san,
      uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
      from: moved.from,
      to: moved.to,
      piece: moved.piece as PieceType,
      fenBefore,
      fenAfter,
      captured: moved.captured as PieceType | undefined,
      promotion: moved.promotion as PieceType | undefined,
      isCheck: replay.isCheck(),
      isCheckmate: replay.isCheckmate(),
      isCastling,
      classification: meta?.overrideBadges?.[ply],
    });
  }

  inferHeuristicClassifications(moves, isStandardStart);

  const whiteName = headers.White && headers.White !== '?' ? headers.White : 'Putih';
  const blackName = headers.Black && headers.Black !== '?' ? headers.Black : 'Hitam';
  const result = headers.Result && headers.Result !== '*' ? headers.Result : undefined;
  const lastMove = moves[moves.length - 1];
  const winnerOrientation: PieceColor =
    meta?.recommendedOrientation ??
    (result === '0-1' ? 'b' : result === '1-0' ? 'w' : lastMove.color);

  // Recommend highlighting the last 14–18 plies for long games so edits stay punchy (12–28s)
  const defaultStartPly =
    meta?.recommendedStartPly ??
    (moves.length > 20 ? Math.max(1, moves.length - 15) : 1);
  const defaultEndPly = meta?.recommendedEndPly ?? moves.length;

  return {
    id: meta?.id ?? `pgn-${Date.now()}`,
    title: meta?.title ?? `${whiteName} vs ${blackName}`,
    subtitle: meta?.subtitle ?? (headers.Event && headers.Event !== '?' ? headers.Event : undefined),
    whiteName,
    blackName,
    openingName: meta?.openingName ?? headers.Opening ?? undefined,
    result,
    startFen,
    pgn: rawPgn.trim(),
    moves,
    recommendedOrientation: winnerOrientation,
    recommendedStartPly: Math.min(defaultStartPly, moves.length),
    recommendedEndPly: Math.min(defaultEndPly, moves.length),
    recommendedDropPly: meta?.recommendedDropPly,
    hasStockfishAnalysis: Boolean(meta?.overrideBadges),
  };
}

export function buildShowcaseSource(showcaseId: string): MotionEditSource {
  const seed =
    CURATED_SHOWCASE_SEEDS.find((item) => item.id === showcaseId) ??
    CURATED_SHOWCASE_SEEDS[0];
  return parsePgnToMotionSource(seed.pgn, {
    id: seed.id,
    title: seed.title,
    subtitle: seed.subtitle,
    openingName: seed.openingName,
    recommendedOrientation: seed.recommendedOrientation,
    recommendedStartPly: seed.recommendedStartPly,
    recommendedDropPly: seed.recommendedDropPly,
    overrideBadges: seed.overrideBadges,
  });
}

/**
 * Converts already-analyzed MoveRecords from Post-Game Review or GameReviewView
 * directly into a MotionEditSource, preserving exact 10-tier Stockfish badges!
 */
export function moveRecordsToMotionSource(params: {
  moves: MoveRecord[];
  startFen?: string;
  whiteName: string;
  blackName: string;
  title?: string;
  subtitle?: string;
  openingName?: string;
  result?: string;
  pgn?: string;
  recommendedOrientation?: PieceColor;
}): MotionEditSource {
  const {
    moves: rawMoves,
    startFen = DEFAULT_START_FEN,
    whiteName,
    blackName,
    title,
    subtitle,
    openingName,
    result,
    pgn,
    recommendedOrientation,
  } = params;

  const converted: MotionEditMove[] = [];
  for (let i = 0; i < rawMoves.length; i++) {
    const rec = rawMoves[i];
    let piece: PieceType = 'p';
    let captured: PieceType | undefined = rec.facts.capturedPiece ?? undefined;
    let promotion: PieceType | undefined;
    try {
      const boardBefore = new Chess(rec.fenBefore);
      const cell = boardBefore.get(rec.from as Parameters<Chess['get']>[0]);
      if (cell) piece = cell.type as PieceType;
      if (rec.uci.length >= 5) {
        const p = rec.uci[4].toLowerCase();
        if (p === 'q' || p === 'r' || p === 'b' || p === 'n') {
          promotion = p;
        }
      }
    } catch {
      // Fallback safely to pawn if FEN lookup fails
    }

    converted.push({
      ply: rec.ply,
      moveNumber: rec.moveNumber,
      color: rec.color,
      san: rec.san,
      uci: rec.uci,
      from: rec.from,
      to: rec.to,
      piece,
      fenBefore: rec.fenBefore,
      fenAfter: rec.fenAfter,
      captured,
      promotion,
      isCheck: rec.facts.isCheck,
      isCheckmate: rec.facts.isCheckmate,
      isCastling: rec.facts.isCastling,
      isSacrifice: rec.classification === 'brilliant',
      classification: rec.provisional ? undefined : rec.classification,
    });
  }

  if (converted.length === 0) {
    return buildShowcaseSource('opera-game');
  }

  // Pick a punchy default slice around the latest brilliant move or end of game
  let climaxIdx = converted.length - 1;
  for (let i = converted.length - 1; i >= 0; i--) {
    if (converted[i].isCheckmate || converted[i].classification === 'brilliant') {
      climaxIdx = i;
      break;
    }
  }
  const endPly = Math.min(converted.length, Math.max(climaxIdx + 2, Math.min(converted.length, 16)));
  const startPly = Math.max(1, endPly - 15);
  const lastMove = converted[endPly - 1] ?? converted[converted.length - 1];

  const orientation: PieceColor =
    recommendedOrientation ??
    (result === '0-1' ? 'b' : result === '1-0' ? 'w' : lastMove.color);

  const fallbackPgn =
    pgn && pgn.trim().length > 0
      ? pgn.trim()
      : converted
          .map((m, idx) => (idx % 2 === 0 ? `${m.moveNumber}. ${m.san}` : m.san))
          .join(' ');

  const cleanPlayerName = (name: string | undefined, fallback: string) => {
    const trimmed = (name ?? '').trim();
    if (!trimmed || trimmed === '?' || trimmed.toLowerCase() === 'unknown') return fallback;
    return trimmed;
  };
  const safeWhite = cleanPlayerName(whiteName, 'Putih');
  const safeBlack = cleanPlayerName(blackName, 'Hitam');
  const safeOpening =
    openingName &&
    openingName.trim() !== '?' &&
    !openingName.toLowerCase().includes('tidak teridentifikasi')
      ? openingName.trim()
      : undefined;

  return {
    id: `review-${Date.now()}`,
    title: title ?? `${safeWhite} vs ${safeBlack}`,
    subtitle: subtitle ?? (safeOpening ? safeOpening : undefined),
    whiteName: safeWhite,
    blackName: safeBlack,
    openingName: safeOpening,
    result,
    startFen,
    pgn: fallbackPgn,
    moves: converted,
    recommendedOrientation: orientation,
    recommendedStartPly: startPly,
    recommendedEndPly: endPly,
    hasStockfishAnalysis: rawMoves.some((m) => !m.provisional),
  };
}

export function createDefaultMotionConfig(
  source: MotionEditSource,
  preset: MotionPresetId = 'monochrome-flash'
): MotionEditConfig {
  const totalPlies = Math.max(1, source.moves.length);
  const startPly = Math.max(1, Math.min(source.recommendedStartPly ?? 1, totalPlies));
  const endPly = Math.max(startPly, Math.min(source.recommendedEndPly ?? totalPlies, totalPlies));
  const meta = MOTION_PRESETS[preset];

  return {
    preset,
    aspectRatio: '9:16',
    quality: 'hd-1080p60',
    orientation: source.recommendedOrientation,
    pace: meta.defaultPace,
    startPly,
    endPly,
    beatDropSec: null,
    musicOffsetSec: 0,
    musicVolume: 0.78,
    sfxVolume: 0.85,
    showBadges: true,
    showTitleCard: true,
    customTitle: source.title,
    showWatermark: true,
    enableClimaxFx: true,
  };
}

function classificationToBadge(move: MotionEditMove): MotionBadgeType | null {
  if (move.isCheckmate) return 'checkmate';
  switch (move.classification) {
    case 'brilliant':
      return 'brilliant';
    case 'great':
      return 'great';
    case 'best':
      return move.isCheck || move.captured ? 'best' : null;
    case 'book':
      return 'book';
    case 'blunder':
      return 'blunder';
    default:
      return null;
  }
}

function getPaceTimings(pace: MotionPace) {
  switch (pace) {
    case 'hype':
      return {
        introSec: 0.55,
        preDropMoveSec: 0.42,
        postDropMoveSec: 0.54,
        slideBaseSec: 0.14,
        brilliantHoldBonus: 0.34,
        checkHoldBonus: 0.16,
        climaxOutroSec: 2.1,
      };
    case 'cinematic':
      return {
        introSec: 0.95,
        preDropMoveSec: 0.74,
        postDropMoveSec: 0.92,
        slideBaseSec: 0.22,
        brilliantHoldBonus: 0.5,
        checkHoldBonus: 0.24,
        climaxOutroSec: 2.6,
      };
    case 'balanced':
    default:
      return {
        introSec: 0.75,
        preDropMoveSec: 0.56,
        postDropMoveSec: 0.72,
        slideBaseSec: 0.18,
        brilliantHoldBonus: 0.42,
        checkHoldBonus: 0.2,
        climaxOutroSec: 2.3,
      };
  }
}

/**
 * Builds a deterministic timeline plan for the sliced game clip, choosing the
 * 2D -> 2.5D beat-drop trigger and optionally time-warping pre-drop moves to
 * align cleanly to a user-provided beatDropSec.
 */
export function buildMotionTimeline(
  source: MotionEditSource,
  config: MotionEditConfig
): MotionTimelinePlan {
  const totalPlies = source.moves.length;
  const safeStart = Math.max(1, Math.min(config.startPly, totalPlies));
  const safeEnd = Math.max(safeStart, Math.min(config.endPly, totalPlies));
  const sliced = source.moves.slice(safeStart - 1, safeEnd);

  if (sliced.length === 0) {
    return {
      startFen: source.startFen,
      events: [],
      introEndSec: 0.5,
      dropTimeSec: 0.5,
      climaxTimeSec: 0.5,
      totalDurationSec: 2.0,
      dropClipIndex: 0,
      climaxClipIndex: 0,
    };
  }

  const startFen = sliced[0].fenBefore;
  const timing = getPaceTimings(config.pace);

  // Pick climax index (prefer checkmate, else latest brilliant/check, else final move)
  let climaxClipIndex = sliced.length - 1;
  for (let i = sliced.length - 1; i >= 0; i--) {
    if (sliced[i].isCheckmate) {
      climaxClipIndex = i;
      break;
    }
  }

  // Pick beat-drop move index where 2D snaps into 2.5D/3D
  let dropClipIndex = Math.min(
    sliced.length - 1,
    Math.max(0, Math.floor(sliced.length * 0.42))
  );

  if (
    source.recommendedDropPly &&
    source.recommendedDropPly >= safeStart &&
    source.recommendedDropPly <= safeEnd
  ) {
    dropClipIndex = source.recommendedDropPly - safeStart;
  } else {
    // Prefer the most dramatic brilliant / sacrifice move that leaves room for post-drop action
    for (let i = 0; i < sliced.length; i++) {
      if (sliced[i].classification === 'brilliant' || sliced[i].isSacrifice) {
        if (i >= 1 || sliced.length <= 2) {
          dropClipIndex = i;
          break;
        }
      }
    }
  }

  // Ensure drop never occurs after climax
  dropClipIndex = Math.min(dropClipIndex, climaxClipIndex);

  // First pass: nominal per-move durations
  const rawDurations: number[] = sliced.map((move, idx) => {
    const isPostDrop = idx >= dropClipIndex;
    let dur = isPostDrop ? timing.postDropMoveSec : timing.preDropMoveSec;
    if (move.classification === 'brilliant' || move.isSacrifice) {
      dur += timing.brilliantHoldBonus;
    } else if (move.isCheck) {
      dur += timing.checkHoldBonus;
    } else if (move.captured) {
      dur += 0.08;
    }
    if (idx === climaxClipIndex) {
      dur = Math.max(dur, timing.slideBaseSec + timing.climaxOutroSec);
    }
    return dur;
  });

  // Compute nominal pre-drop span (intro + all moves before dropClipIndex + drop move slide)
  let introSec = timing.introSec;
  const dropSlideNominal = Math.min(timing.slideBaseSec, rawDurations[dropClipIndex] * 0.45);
  let preDropMovesSum = 0;
  for (let i = 0; i < dropClipIndex; i++) {
    preDropMovesSum += rawDurations[i];
  }
  const nominalDropTime = introSec + preDropMovesSum + dropSlideNominal;

  // Optional beat-drop alignment scaling
  if (
    typeof config.beatDropSec === 'number' &&
    Number.isFinite(config.beatDropSec) &&
    config.beatDropSec >= 0.4
  ) {
    const targetDrop = Math.min(30, Math.max(0.4, config.beatDropSec));
    if (dropClipIndex === 0) {
      introSec = Math.max(0.25, targetDrop - dropSlideNominal);
    } else if (nominalDropTime > 0.05) {
      const targetPreSpan = Math.max(0.3, targetDrop - dropSlideNominal);
      const rawPreSpan = introSec + preDropMovesSum;
      const ratio = targetPreSpan / rawPreSpan;
      // Scale intro + pre-drop moves cleanly while clamping extreme speeds
      const clampedRatio = Math.max(0.38, Math.min(2.6, ratio));
      introSec = Math.max(0.25, introSec * clampedRatio);
      for (let i = 0; i < dropClipIndex; i++) {
        rawDurations[i] = Math.max(0.18, Math.min(1.65, rawDurations[i] * clampedRatio));
      }
      // Absorb remaining small delta into introSec so drop lands right on targetDrop
      const achieved = introSec + rawDurations.slice(0, dropClipIndex).reduce((a, b) => a + b, 0) + dropSlideNominal;
      const residual = targetDrop - achieved;
      if (introSec + residual >= 0.2) {
        introSec += residual;
      }
    }
  }

  // Second pass: assemble monotonic timeline events
  const events: MotionTimelineEvent[] = [];
  let cursor = introSec;

  for (let i = 0; i < sliced.length; i++) {
    const move = sliced[i];
    const dur = rawDurations[i];
    const isDropMove = i === dropClipIndex;
    const isClimaxMove = i === climaxClipIndex;
    const slideDurSec = Math.min(
      isClimaxMove ? timing.slideBaseSec * 1.15 : timing.slideBaseSec,
      dur * 0.42
    );
    const startSec = cursor;
    const impactSec = startSec + slideDurSec;
    const endSec = startSec + dur;

    let impactIntensity = i >= dropClipIndex ? 0.55 : 0.24;
    if (move.captured) impactIntensity = Math.max(impactIntensity, 0.68);
    if (move.isCheck) impactIntensity = Math.max(impactIntensity, 0.8);
    if (move.classification === 'brilliant' || isDropMove) {
      impactIntensity = Math.max(impactIntensity, 0.92);
    }
    if (isClimaxMove) impactIntensity = 1.0;

    events.push({
      clipIndex: i,
      move,
      startSec,
      impactSec,
      endSec,
      slideDurSec,
      isDropMove,
      isClimaxMove,
      impactIntensity,
      badge: classificationToBadge(move),
    });

    cursor = endSec;
  }

  const dropEvent = events[dropClipIndex] ?? events[0];
  const climaxEvent = events[climaxClipIndex] ?? events[events.length - 1];
  const totalDurationSec = Math.max(cursor, climaxEvent.impactSec + timing.climaxOutroSec);

  return {
    startFen,
    events,
    introEndSec: introSec,
    dropTimeSec: dropEvent.impactSec,
    climaxTimeSec: climaxEvent.impactSec,
    totalDurationSec,
    dropClipIndex,
    climaxClipIndex,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(t: number): number {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

function easeOutExpo(t: number): number {
  const x = clamp01(t);
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** Deterministic pseudo-noise for repeatable frame-by-frame camera shake */
function deterministicShake(t: number, seed: number): number {
  return (
    Math.sin(t * 73.1 + seed * 11.7) * 0.55 +
    Math.sin(t * 139.7 + seed * 23.3) * 0.3 +
    Math.cos(t * 211.3 + seed * 5.9) * 0.15
  );
}

/**
 * Pure deterministic sampler returning exact visual, camera, and VFX state at `timeSec`.
 * Guarantees identical output in real-time preview and offline WebCodecs MP4 export.
 */
export function sampleTimelineAtTime(
  plan: MotionTimelinePlan,
  config: MotionEditConfig,
  rawTimeSec: number
): MotionFrameSample {
  const timeSec = Math.max(0, Math.min(plan.totalDurationSec, rawTimeSec));
  const progress = plan.totalDurationSec > 0 ? clamp01(timeSec / plan.totalDurationSec) : 0;

  if (plan.events.length === 0) {
    return {
      timeSec,
      progress,
      phase: 'intro',
      boardFen: plan.startFen,
      activeEvent: null,
      moveTravelT: 1,
      sinceImpactSec: 0,
      lastLandedEvent: null,
      dropFlash: 0,
      preDropTension: 0,
      impactPulse: 0,
      climaxProgress: 0,
      flybyProgress: 0,
      flybyPiece: null,
      camera: {
        perspectiveMix: 0,
        pitchRad: 0,
        rollRad: 0,
        yawRad: 0,
        zoom: 1,
        focusX: 0,
        focusZ: 0,
        shakeX: 0,
        shakeY: 0,
      },
      activeBadge: null,
      checkedKingSquare: null,
      isCheckmatedFrame: false,
    };
  }

  // Locate active & last-landed event
  let activeEvent: MotionTimelineEvent | null = null;
  let lastLandedEvent: MotionTimelineEvent | null = null;

  for (let i = 0; i < plan.events.length; i++) {
    const ev = plan.events[i];
    if (timeSec >= ev.startSec) {
      activeEvent = ev;
    }
    if (timeSec >= ev.impactSec) {
      lastLandedEvent = ev;
    }
  }

  let moveTravelT = 1;
  let sinceImpactSec = 999;
  let boardFen = plan.startFen;

  if (activeEvent) {
    if (timeSec < activeEvent.impactSec) {
      moveTravelT =
        activeEvent.slideDurSec > 0
          ? clamp01((timeSec - activeEvent.startSec) / activeEvent.slideDurSec)
          : 1;
      sinceImpactSec = timeSec - activeEvent.impactSec;
      boardFen = activeEvent.move.fenBefore;
    } else {
      moveTravelT = 1;
      sinceImpactSec = timeSec - activeEvent.impactSec;
      boardFen = activeEvent.move.fenAfter;
    }
  }

  // Phase classification
  let phase: MotionFrameSample['phase'] = 'intro';
  if (timeSec >= plan.climaxTimeSec) {
    phase = 'climax';
  } else if (timeSec >= plan.dropTimeSec) {
    phase = 'drop-3d';
  } else if (timeSec >= plan.introEndSec) {
    phase = 'buildup-2d';
  }

  // Pre-drop tension riser (last 0.65s leading into beat drop)
  const preDropWindow = 0.65;
  const distToDrop = plan.dropTimeSec - timeSec;
  const preDropTension =
    distToDrop > 0 && distToDrop < preDropWindow
      ? Math.pow(1 - distToDrop / preDropWindow, 2)
      : 0;

  // Beat-drop ink-wash / flash burst
  const sinceDrop = timeSec - plan.dropTimeSec;
  const dropFlash =
    sinceDrop >= 0 && sinceDrop < 0.55
      ? Math.pow(1 - sinceDrop / 0.55, 2.2)
      : 0;

  // Per-move impact pulse
  const impactPulse =
    sinceImpactSec >= 0 && sinceImpactSec < 0.42 && activeEvent
      ? Math.pow(1 - sinceImpactSec / 0.42, 2) * activeEvent.impactIntensity
      : 0;

  // Climax progression (0..1 over 1.85s after climax impact)
  const sinceClimax = timeSec - plan.climaxTimeSec;
  const climaxProgress =
    config.enableClimaxFx && sinceClimax >= 0 ? clamp01(sinceClimax / 1.85) : 0;

  // Foreground oversized piece fly-by (primarily galactic-phonk, subtle in crimson-mist)
  const flybyDuration = 0.62;
  const flybyActive =
    (config.preset === 'galactic-phonk' || config.preset === 'crimson-mist') &&
    sinceDrop >= -0.05 &&
    sinceDrop <= flybyDuration;
  const flybyProgress = flybyActive ? clamp01((sinceDrop + 0.05) / flybyDuration) : 0;
  const dropEvent = plan.events[plan.dropClipIndex] ?? plan.events[0];
  const flybyPiece = flybyActive
    ? { type: dropEvent.move.piece, color: dropEvent.move.color }
    : null;

  // Camera rig choreography per preset
  const perspectiveTransitionSec = config.preset === 'galactic-phonk' ? 0.28 : 0.48;
  const perspectiveMix =
    sinceDrop < 0
      ? preDropTension * 0.08
      : easeOutBack(clamp01(sinceDrop / perspectiveTransitionSec));
  const clampedPersp = clamp01(perspectiveMix);

  let targetPitch = 0.56;
  let targetRoll = -0.08;
  let targetYaw = 0.14;
  let baseZoom3d = 1.12;

  switch (config.preset) {
    case 'monochrome-flash':
      targetPitch = 0.54;
      targetRoll = -0.07;
      targetYaw = 0.14 + Math.sin(Math.max(0, sinceDrop) * 0.85) * 0.09;
      baseZoom3d = 1.1;
      break;
    case 'fiery-trap':
      targetPitch = 0.62;
      targetRoll = 0.06;
      targetYaw = -0.16 + Math.sin(Math.max(0, sinceDrop) * 0.7) * 0.11;
      baseZoom3d = 1.15;
      break;
    case 'galactic-phonk':
      targetPitch = 0.66;
      targetRoll = -0.12 + Math.sin(Math.max(0, sinceDrop) * 2.4) * 0.05;
      targetYaw = 0.22 * Math.cos(Math.max(0, sinceDrop) * 0.95);
      baseZoom3d = 1.18;
      break;
    case 'crimson-mist':
      targetPitch = 0.58;
      targetRoll = 0.09;
      targetYaw = -0.12 + Math.sin(Math.max(0, sinceDrop) * 0.6) * 0.12;
      baseZoom3d = 1.14;
      break;
  }

  // Smoothly track focus toward the active square post-drop
  let focusX = 0;
  let focusZ = 0;
  const focusEvent = lastLandedEvent ?? activeEvent;
  if (focusEvent && clampedPersp > 0.05) {
    const dest = squareToBoardXZ(focusEvent.move.to, config.orientation);
    const weight = clampedPersp * (phase === 'climax' ? 0.52 : 0.34);
    focusX = dest.x * weight;
    focusZ = dest.z * weight;
  }

  // Dynamic zoom: intro settle -> tension creep -> drop punch -> climax push
  const introZoom = timeSec < plan.introEndSec ? 1.06 - smoothstep(timeSec / Math.max(0.1, plan.introEndSec)) * 0.06 : 1.0;
  const preDropZoom = preDropTension * 0.09;
  const postDropZoom = clampedPersp * (baseZoom3d - 1);
  const punchZoom =
    impactPulse * (config.preset === 'galactic-phonk' ? 0.14 : 0.075);
  const climaxZoom =
    climaxProgress > 0
      ? easeOutExpo(Math.min(1, climaxProgress * 1.4)) *
        (config.preset === 'galactic-phonk' ? 0.16 : 0.12)
      : 0;

  const zoom = introZoom + preDropZoom + postDropZoom + punchZoom + climaxZoom;

  // Deterministic camera shake on drop / heavy impacts / checkmate
  let shakeMag = 0;
  if (sinceDrop >= 0 && sinceDrop < 0.35) {
    shakeMag = Math.max(shakeMag, (1 - sinceDrop / 0.35) * 0.14);
  }
  if (sinceDrop >= 0 && impactPulse > 0.05) {
    shakeMag = Math.max(
      shakeMag,
      impactPulse * (config.preset === 'galactic-phonk' ? 0.13 : 0.07)
    );
  }
  if (sinceClimax >= 0 && sinceClimax < 0.55) {
    shakeMag = Math.max(shakeMag, (1 - sinceClimax / 0.55) * 0.18);
  }

  const camera: MotionCameraState = {
    perspectiveMix: clampedPersp,
    pitchRad: clampedPersp * targetPitch,
    rollRad: clampedPersp * targetRoll,
    yawRad: clampedPersp * targetYaw,
    zoom,
    focusX,
    focusZ,
    shakeX: shakeMag > 0 ? deterministicShake(timeSec, 1) * shakeMag : 0,
    shakeY: shakeMag > 0 ? deterministicShake(timeSec, 2) * shakeMag : 0,
  };

  // Active Chess.com-style badge overlay
  let activeBadge: MotionFrameSample['activeBadge'] = null;
  if (config.showBadges && lastLandedEvent && lastLandedEvent.badge) {
    const badgeAge = timeSec - lastLandedEvent.impactSec;
    const maxBadgeAge = lastLandedEvent.isClimaxMove ? 2.4 : 1.15;
    if (badgeAge >= 0 && badgeAge < maxBadgeAge) {
      const fadeOut =
        badgeAge > maxBadgeAge - 0.25
          ? clamp01((maxBadgeAge - badgeAge) / 0.25)
          : 1;
      activeBadge = {
        type: lastLandedEvent.badge,
        square: lastLandedEvent.move.to,
        ageSec: badgeAge,
        opacity: fadeOut,
      };
    }
  }

  const kingCheck = findCheckedKingSquare(boardFen);

  return {
    timeSec,
    progress,
    phase,
    boardFen,
    activeEvent,
    moveTravelT,
    sinceImpactSec,
    lastLandedEvent,
    dropFlash,
    preDropTension,
    impactPulse,
    climaxProgress,
    flybyProgress,
    flybyPiece,
    camera,
    activeBadge,
    checkedKingSquare: kingCheck.square,
    isCheckmatedFrame: kingCheck.isCheckmate,
  };
}
