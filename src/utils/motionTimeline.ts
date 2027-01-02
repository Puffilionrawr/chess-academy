import { Chess } from 'chess.js';
import { isMoveInOpeningBook } from '../data/openings';
import type { MoveClassification, MoveRecord, PieceColor, PieceType } from '../types/chess';
import type {
  ExportResolution,
  MotionAspectRatio,
  MotionBadgeType,
  MotionCameraShotId,
  MotionCameraState,
  MotionCaptureBurst,
  MotionEditConfig,
  MotionEditMove,
  MotionEditSource,
  MotionFrameSample,
  MotionKineticCallout,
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
    tagline: '2D monokrom -> GLSL ink-wash cut -> 3D obsidian + Saber laser skakmat',
    badgeText: 'Viral Sacrifice',
    accentHex: '#e2e8f0',
    secondaryHex: '#22d3ee',
    referenceStyle: 'Gaya @chessfxs (For Love Sacrifices Are Made)',
    defaultPace: 'balanced',
    defaultShowcaseId: 'opera-game',
    defaultBpm: 108,
  },
  'fiery-trap': {
    id: 'fiery-trap',
    name: 'Fiery Trap',
    tagline: 'Opening bersih -> 3D marmer emas + bloom api -> rantai 3D & pecahan',
    badgeText: 'Opening Trap',
    accentHex: '#fb923c',
    secondaryHex: '#facc15',
    referenceStyle: 'Gaya @sneakmateyt (This Opening Should Be Banned)',
    defaultPace: 'balanced',
    defaultShowcaseId: 'blackburne-shilling',
    defaultBpm: 118,
  },
  'galactic-phonk': {
    id: 'galactic-phonk',
    name: 'Galactic Phonk',
    tagline: 'Multi-angle low-shot -> fly-by bidak 3D -> papan pecah & petir HDR',
    badgeText: 'Phonk Beat-Drop',
    accentHex: '#38bdf8',
    secondaryHex: '#a855f7',
    referenceStyle: 'Gaya @chessfxs (Most Galactic Knight Fork)',
    defaultPace: 'hype',
    defaultShowcaseId: 'legals-mate',
    defaultBpm: 136,
  },
  'crimson-mist': {
    id: 'crimson-mist',
    name: 'Crimson Mist',
    tagline: 'Kabut merah gelap + DoF bokeh -> sakura 3D + slash komet HDR',
    badgeText: 'Knightmare',
    accentHex: '#f43f5e',
    secondaryHex: '#f472b6',
    referenceStyle: 'Gaya @chessfxs (KNIGHTMARE / Skyfall)',
    defaultPace: 'cinematic',
    defaultShowcaseId: 'caro-smother',
    defaultBpm: 96,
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
      ? { width: 1080, height: 1920, fps, videoBitrate: 11_000_000, label: '1080×1920 · 60fps' }
      : { width: 720, height: 1280, fps, videoBitrate: 5_500_000, label: '720×1280 · 30fps' };
  }
  if (aspectRatio === '1:1') {
    return isHd
      ? { width: 1080, height: 1080, fps, videoBitrate: 9_000_000, label: '1080×1080 · 60fps' }
      : { width: 720, height: 720, fps, videoBitrate: 4_800_000, label: '720×720 · 30fps' };
  }
  return isHd
    ? { width: 1920, height: 1080, fps, videoBitrate: 12_000_000, label: '1920×1080 · 60fps' }
    : { width: 1280, height: 720, fps, videoBitrate: 6_000_000, label: '1280×720 · 30fps' };
}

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

export function squareToBoardXZ(
  square: string,
  orientation: PieceColor
): { x: number; z: number } {
  const fileIdx = Math.max(0, Math.min(7, square.charCodeAt(0) - 97));
  const rankNum = Math.max(1, Math.min(8, parseInt(square[1] || '1', 10)));
  const rankFromTop = 8 - rankNum;

  const col = orientation === 'w' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'w' ? rankFromTop : 7 - rankFromTop;

  return {
    x: col - 3.5,
    z: row - 3.5,
  };
}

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
    pieceStyle: 'sculpted-3d',
    aspectRatio: '9:16',
    quality: 'hd-1080p60',
    orientation: source.recommendedOrientation,
    pace: meta.defaultPace,
    startPly,
    endPly,
    beatDropSec: null,
    beatSyncEnabled: true,
    audioBeatTimesSec: undefined,
    musicOffsetSec: 0,
    musicVolume: 0.78,
    sfxVolume: 0.85,
    cinematicPostFx: true,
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
        introSec: 0.52,
        preDropMoveSec: 0.4,
        postDropMoveSec: 0.54,
        slideBaseSec: 0.13,
        brilliantHoldBonus: 0.36,
        checkHoldBonus: 0.16,
        climaxOutroSec: 2.2,
      };
    case 'cinematic':
      return {
        introSec: 0.9,
        preDropMoveSec: 0.72,
        postDropMoveSec: 0.94,
        slideBaseSec: 0.21,
        brilliantHoldBonus: 0.52,
        checkHoldBonus: 0.26,
        climaxOutroSec: 2.65,
      };
    case 'balanced':
    default:
      return {
        introSec: 0.72,
        preDropMoveSec: 0.54,
        postDropMoveSec: 0.72,
        slideBaseSec: 0.17,
        brilliantHoldBonus: 0.44,
        checkHoldBonus: 0.22,
        climaxOutroSec: 2.4,
      };
  }
}

function assignCameraShot(
  clipIdx: number,
  dropIdx: number,
  climaxIdx: number,
  move: MotionEditMove
): MotionCameraShotId {
  if (clipIdx < dropIdx) return 'top-2d';
  if (clipIdx === climaxIdx) return 'climax-orbit';
  if (clipIdx === dropIdx) return 'drop-hero';
  if (move.classification === 'brilliant' || move.isSacrifice) return 'low-sweep';
  const postIdx = clipIdx - dropIdx;
  const cycle: MotionCameraShotId[] = ['dutch-left', 'low-sweep', 'dutch-right'];
  return cycle[postIdx % cycle.length];
}

/**
 * Builds a deterministic timeline plan with Multi-Angle Camera choreography
 * and optional Bass-Onset Beat-Grid quantization for uploaded music tracks.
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
      beatGridSec: [],
    };
  }

  const startFen = sliced[0].fenBefore;
  const timing = getPaceTimings(config.pace);

  let climaxClipIndex = sliced.length - 1;
  for (let i = sliced.length - 1; i >= 0; i--) {
    if (sliced[i].isCheckmate) {
      climaxClipIndex = i;
      break;
    }
  }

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
    for (let i = 0; i < sliced.length; i++) {
      if (sliced[i].classification === 'brilliant' || sliced[i].isSacrifice) {
        if (i >= 1 || sliced.length <= 2) {
          dropClipIndex = i;
          break;
        }
      }
    }
  }

  dropClipIndex = Math.min(dropClipIndex, climaxClipIndex);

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

  // Shift track-relative audio beats into timeline coordinates
  const timelineAudioBeats =
    config.beatSyncEnabled && config.audioBeatTimesSec && config.audioBeatTimesSec.length > 0
      ? config.audioBeatTimesSec
          .map((t) => t - config.musicOffsetSec)
          .filter((t) => t >= 0.05)
      : [];

  let introSec = timing.introSec;
  const dropSlideNominal = Math.min(timing.slideBaseSec, rawDurations[dropClipIndex] * 0.45);
  let preDropMovesSum = 0;
  for (let i = 0; i < dropClipIndex; i++) {
    preDropMovesSum += rawDurations[i];
  }
  const nominalDropTime = introSec + preDropMovesSum + dropSlideNominal;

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
      const clampedRatio = Math.max(0.38, Math.min(2.6, targetPreSpan / rawPreSpan));
      introSec = Math.max(0.25, introSec * clampedRatio);
      for (let i = 0; i < dropClipIndex; i++) {
        rawDurations[i] = Math.max(0.18, Math.min(1.65, rawDurations[i] * clampedRatio));
      }
      const achieved =
        introSec +
        rawDurations.slice(0, dropClipIndex).reduce((a, b) => a + b, 0) +
        dropSlideNominal;
      const residual = targetDrop - achieved;
      if (introSec + residual >= 0.2) {
        introSec += residual;
      }
    }
  }

  // Assemble events, optionally snapping post-drop move impacts to nearest detected bass beats!
  const events: MotionTimelineEvent[] = [];
  let cursor = introSec;

  for (let i = 0; i < sliced.length; i++) {
    const move = sliced[i];
    let dur = rawDurations[i];
    const isDropMove = i === dropClipIndex;
    const isClimaxMove = i === climaxClipIndex;
    const slideDurSec = Math.min(
      isClimaxMove ? timing.slideBaseSec * 1.15 : timing.slideBaseSec,
      dur * 0.42
    );

    const startSec = cursor;
    let impactSec = startSec + slideDurSec;

    // Beat-grid quantization for post-drop moves (when audio beats exist)
    if (i > dropClipIndex && timelineAudioBeats.length > 0 && !isDropMove) {
      const minImpact = startSec + Math.max(0.08, slideDurSec * 0.65);
      const maxImpact = startSec + Math.min(dur * 0.72, slideDurSec + 0.34);
      let snapped: number | null = null;
      let bestDist = 0.26;
      for (const bt of timelineAudioBeats) {
        if (bt >= minImpact && bt <= maxImpact) {
          const dist = Math.abs(bt - impactSec);
          if (dist < bestDist) {
            bestDist = dist;
            snapped = bt;
          }
        }
      }
      if (snapped !== null) {
        impactSec = snapped;
        dur = Math.max(dur, impactSec - startSec + (isClimaxMove ? timing.climaxOutroSec : 0.32));
      }
    }

    const endSec = Math.max(impactSec + 0.14, startSec + dur);

    let impactIntensity = i >= dropClipIndex ? 0.6 : 0.24;
    if (move.captured) impactIntensity = Math.max(impactIntensity, 0.74);
    if (move.isCheck) impactIntensity = Math.max(impactIntensity, 0.84);
    if (move.classification === 'brilliant' || isDropMove) {
      impactIntensity = Math.max(impactIntensity, 0.94);
    }
    if (isClimaxMove) impactIntensity = 1.0;

    events.push({
      clipIndex: i,
      move,
      startSec,
      impactSec,
      endSec,
      slideDurSec: Math.max(0.05, impactSec - startSec),
      isDropMove,
      isClimaxMove,
      impactIntensity,
      badge: classificationToBadge(move),
      cameraShot: assignCameraShot(i, dropClipIndex, climaxClipIndex, move),
    });

    cursor = endSec;
  }

  const dropEvent = events[dropClipIndex] ?? events[0];
  const climaxEvent = events[climaxClipIndex] ?? events[events.length - 1];
  const totalDurationSec = Math.max(cursor, climaxEvent.impactSec + timing.climaxOutroSec);

  // Build final beat grid for live Bloom/FOV pumping: use detected audio beats if present,
  // otherwise generate a crisp synthetic BPM pulse locked exactly to `dropEvent.impactSec`!
  let beatGridSec: number[];
  if (timelineAudioBeats.length >= 3) {
    beatGridSec = timelineAudioBeats.filter((t) => t <= totalDurationSec + 0.1);
  } else {
    const bpm = MOTION_PRESETS[config.preset].defaultBpm;
    const period = 60 / bpm;
    beatGridSec = [];
    for (let t = dropEvent.impactSec; t <= totalDurationSec; t += period) {
      beatGridSec.push(Number(t.toFixed(3)));
    }
  }

  return {
    startFen,
    events,
    introEndSec: introSec,
    dropTimeSec: dropEvent.impactSec,
    climaxTimeSec: climaxEvent.impactSec,
    totalDurationSec,
    dropClipIndex,
    climaxClipIndex,
    beatGridSec,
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

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function deterministicShake(t: number, seed: number): number {
  return (
    Math.sin(t * 81.3 + seed * 11.7) * 0.55 +
    Math.sin(t * 149.7 + seed * 23.3) * 0.3 +
    Math.cos(t * 227.1 + seed * 5.9) * 0.15
  );
}

function getShotPose(
  shotId: MotionCameraShotId,
  preset: MotionPresetId,
  localTime: number,
  climaxProgress: number
): {
  pitch: number;
  yaw: number;
  roll: number;
  zoom: number;
  fov: number;
  dof: number;
} {
  const sign = preset === 'fiery-trap' || preset === 'crimson-mist' ? -1 : 1;

  switch (shotId) {
    case 'top-2d':
      return { pitch: 0.002, yaw: 0, roll: 0, zoom: 1.0, fov: 36, dof: 0 };

    case 'drop-hero':
      // Dramatic low-angle hero close-up right over the polished board!
      return {
        pitch: preset === 'galactic-phonk' ? 1.04 : 0.94,
        yaw: sign * (0.34 + Math.sin(localTime * 1.4) * 0.08),
        roll: -sign * 0.15,
        zoom: 1.32,
        fov: 32,
        dof: 0.72,
      };

    case 'dutch-left':
      return {
        pitch: 0.84,
        yaw: -0.44 + Math.sin(localTime * 1.1) * 0.07,
        roll: 0.12,
        zoom: 1.24,
        fov: 34,
        dof: 0.56,
      };

    case 'dutch-right':
      return {
        pitch: 0.86,
        yaw: 0.46 - Math.sin(localTime * 1.1) * 0.07,
        roll: -0.13,
        zoom: 1.26,
        fov: 33,
        dof: 0.58,
      };

    case 'low-sweep':
      return {
        pitch: 1.02,
        yaw: sign * (0.18 - localTime * 0.22),
        roll: -sign * 0.11,
        zoom: 1.34,
        fov: 30,
        dof: 0.78,
      };

    case 'climax-orbit': {
      // Sweeping dramatic orbit with pull-in punch -> epic shatter reveal!
      const sweep = easeOutExpo(Math.min(1, climaxProgress * 1.25));
      const orbitYaw = sign * (-0.36 + sweep * 0.88);
      const orbitPitch = lerp(1.06, preset === 'galactic-phonk' ? 0.72 : 0.86, sweep);
      const orbitZoom =
        preset === 'galactic-phonk'
          ? lerp(1.42, 1.06, sweep) // pull back slightly so shattering 3D tiles fill frame!
          : lerp(1.38, 1.22, sweep);
      return {
        pitch: orbitPitch,
        yaw: orbitYaw,
        roll: -sign * (0.16 * (1 - sweep * 0.55)),
        zoom: orbitZoom,
        fov: lerp(29, 38, sweep),
        dof: lerp(0.82, 0.52, sweep),
      };
    }
  }
}

function sampleBeatPump(beatGridSec: number[], timeSec: number): number {
  let maxPump = 0;
  for (let i = 0; i < beatGridSec.length; i++) {
    const dt = timeSec - beatGridSec[i];
    if (dt >= 0 && dt < 0.22) {
      const p = Math.pow(1 - dt / 0.22, 2.4);
      if (p > maxPump) maxPump = p;
    }
  }
  return maxPump;
}

/**
 * Pure deterministic sampler returning exact 3D camera, post-processing shader uniforms,
 * capture shatter bursts, kinetic typography, and badge state at `timeSec`.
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
      inkWashProgress: 0,
      shockwaveWave: 0,
      preDropTension: 0,
      impactPulse: 0,
      beatPump: 0,
      climaxProgress: 0,
      flybyProgress: 0,
      flybyPiece: null,
      captureBurst: null,
      camera: {
        shotId: 'top-2d',
        perspectiveMix: 0,
        pitchRad: 0.002,
        rollRad: 0,
        yawRad: 0,
        zoom: 1,
        fov: 36,
        focusX: 0,
        focusZ: 0,
        shakeX: 0,
        shakeY: 0,
        dofStrength: 0,
        motionBlur: 0,
      },
      activeBadge: null,
      kineticCallout: null,
      checkedKingSquare: null,
      isCheckmatedFrame: false,
    };
  }

  let activeEvent: MotionTimelineEvent | null = null;
  let lastLandedEvent: MotionTimelineEvent | null = null;
  let prevLandedEvent: MotionTimelineEvent | null = null;

  for (let i = 0; i < plan.events.length; i++) {
    const ev = plan.events[i];
    if (timeSec >= ev.startSec) {
      activeEvent = ev;
    }
    if (timeSec >= ev.impactSec) {
      prevLandedEvent = lastLandedEvent;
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

  let phase: MotionFrameSample['phase'] = 'intro';
  if (timeSec >= plan.climaxTimeSec) {
    phase = 'climax';
  } else if (timeSec >= plan.dropTimeSec) {
    phase = 'drop-3d';
  } else if (timeSec >= plan.introEndSec) {
    phase = 'buildup-2d';
  }

  const preDropWindow = 0.7;
  const distToDrop = plan.dropTimeSec - timeSec;
  const preDropTension =
    distToDrop > 0 && distToDrop < preDropWindow
      ? Math.pow(1 - distToDrop / preDropWindow, 2.2)
      : 0;

  const sinceDrop = timeSec - plan.dropTimeSec;
  const dropFlash =
    sinceDrop >= 0 && sinceDrop < 0.48
      ? Math.pow(1 - sinceDrop / 0.48, 2.4)
      : 0;

  // GLSL organic ink-wash transition wave sweeps around the beat drop (-0.12s .. +0.52s)
  const inkWashProgress =
    sinceDrop >= -0.12 && sinceDrop <= 0.56
      ? clamp01((sinceDrop + 0.12) / 0.68)
      : 0;

  const impactPulse =
    sinceImpactSec >= 0 && sinceImpactSec < 0.42 && activeEvent
      ? Math.pow(1 - sinceImpactSec / 0.42, 2.2) * activeEvent.impactIntensity
      : 0;

  const sinceClimax = timeSec - plan.climaxTimeSec;
  const climaxProgress =
    config.enableClimaxFx && sinceClimax >= 0 ? clamp01(sinceClimax / 1.95) : 0;

  // Shockwave lens/3D ring wave on drop, capture/check impact, or climax
  let shockwaveWave = 0;
  if (sinceClimax >= 0 && sinceClimax < 1.15) {
    shockwaveWave = clamp01(sinceClimax / 1.15);
  } else if (sinceDrop >= 0 && sinceDrop < 0.75) {
    shockwaveWave = clamp01(sinceDrop / 0.75);
  } else if (lastLandedEvent && sinceDrop >= 0 && sinceImpactSec >= 0 && sinceImpactSec < 0.58) {
    shockwaveWave = clamp01(sinceImpactSec / 0.58);
  }

  // Rhythmic bass beat pump (post-drop)
  const beatPump = sinceDrop >= -0.02 ? sampleBeatPump(plan.beatGridSec, timeSec) : 0;

  // Foreground 3D piece fly-by right on the beat drop
  const flybyDuration = 0.58;
  const flybyActive =
    (config.preset === 'galactic-phonk' || config.preset === 'crimson-mist') &&
    sinceDrop >= -0.06 &&
    sinceDrop <= flybyDuration;
  const flybyProgress = flybyActive ? clamp01((sinceDrop + 0.06) / flybyDuration) : 0;
  const dropEvent = plan.events[plan.dropClipIndex] ?? plan.events[0];
  const flybyPiece = flybyActive
    ? { type: dropEvent.move.piece, color: dropEvent.move.color }
    : null;

  // 3D Capture & Checkmate Shatter Shards burst
  let captureBurst: MotionCaptureBurst | null = null;
  if (lastLandedEvent && sinceDrop >= -0.02) {
    const burstAge = timeSec - lastLandedEvent.impactSec;
    const isClimaxBurst = lastLandedEvent.isClimaxMove && config.enableClimaxFx;
    if ((lastLandedEvent.move.captured || isClimaxBurst) && burstAge >= 0 && burstAge < 1.35) {
      const victimColor: PieceColor = lastLandedEvent.move.color === 'w' ? 'b' : 'w';
      captureBurst = {
        square: lastLandedEvent.move.to,
        ageSec: burstAge,
        seed: lastLandedEvent.clipIndex * 17 + 5,
        color: victimColor,
        isClimax: isClimaxBurst,
      };
    }
  }

  // Multi-angle Camera Director with smooth fast whip-cuts between shots!
  const currentShot: MotionCameraShotId =
    sinceDrop < 0
      ? 'top-2d'
      : lastLandedEvent?.cameraShot ?? dropEvent.cameraShot;
  const prevShot: MotionCameraShotId =
    sinceDrop < 0
      ? 'top-2d'
      : prevLandedEvent?.cameraShot ?? 'top-2d';

  const shotElapsed = lastLandedEvent ? Math.max(0, timeSec - lastLandedEvent.impactSec) : 0;
  const cutBlendSec =
    currentShot === 'drop-hero'
      ? config.preset === 'galactic-phonk'
        ? 0.22
        : 0.34
      : 0.28;
  const shotBlendT =
    currentShot === prevShot ? 1 : easeOutExpo(clamp01(shotElapsed / cutBlendSec));

  const targetPose = getShotPose(currentShot, config.preset, shotElapsed, climaxProgress);
  const fromPose = getShotPose(prevShot, config.preset, 0.5, 0);

  const perspectiveMix =
    sinceDrop < 0
      ? preDropTension * 0.06
      : clamp01(easeOutBack(clamp01(sinceDrop / (config.preset === 'galactic-phonk' ? 0.26 : 0.42))));

  const introZoom =
    timeSec < plan.introEndSec
      ? 1.07 - smoothstep(timeSec / Math.max(0.1, plan.introEndSec)) * 0.07
      : 1.0;

  // Camera recoil on impact + rhythmic beat-pump on FOV & zoom!
  const impactRecoil =
    sinceDrop >= 0 && impactPulse > 0
      ? Math.sin(clamp01(1 - sinceImpactSec / 0.28) * Math.PI) *
        (config.preset === 'galactic-phonk' ? 0.14 : 0.08)
      : 0;
  const beatZoomPunch = beatPump * (config.preset === 'galactic-phonk' ? 0.075 : 0.042);

  const blendedPitch = lerp(fromPose.pitch, targetPose.pitch, shotBlendT) * perspectiveMix;
  const blendedYaw = lerp(fromPose.yaw, targetPose.yaw, shotBlendT) * perspectiveMix;
  const blendedRoll = lerp(fromPose.roll, targetPose.roll, shotBlendT) * perspectiveMix;
  const blendedZoom =
    sinceDrop < 0
      ? introZoom + preDropTension * 0.14
      : lerp(fromPose.zoom, targetPose.zoom, shotBlendT) + impactRecoil + beatZoomPunch;
  const blendedFov =
    sinceDrop < 0
      ? 36 - preDropTension * 3.5
      : lerp(fromPose.fov, targetPose.fov, shotBlendT) - beatPump * 2.2 - impactPulse * 3.0;
  const blendedDof =
    sinceDrop < 0
      ? 0
      : lerp(fromPose.dof, targetPose.dof, shotBlendT) * perspectiveMix;

  // Whip / Zoom radial motion blur spikes on cuts, drop, fly-by, and impacts
  const cutBlur = currentShot !== prevShot && shotElapsed < 0.24 ? (1 - shotElapsed / 0.24) * 0.78 : 0;
  const motionBlur = clamp01(
    Math.max(
      cutBlur,
      dropFlash * 0.92,
      preDropTension * 0.35,
      impactPulse * (config.preset === 'galactic-phonk' ? 0.65 : 0.38),
      flybyActive ? Math.sin(flybyProgress * Math.PI) * 0.55 : 0
    )
  );

  // Smoothly track focus target toward active piece
  let focusX = 0;
  let focusZ = 0;
  const focusEvent = lastLandedEvent ?? activeEvent;
  if (focusEvent && perspectiveMix > 0.05) {
    const dest = squareToBoardXZ(focusEvent.move.to, config.orientation);
    const weight = perspectiveMix * (phase === 'climax' ? 0.62 : 0.44);
    focusX = dest.x * weight;
    focusZ = dest.z * weight;
  }

  let shakeMag = 0;
  if (sinceDrop >= 0 && sinceDrop < 0.36) {
    shakeMag = Math.max(shakeMag, (1 - sinceDrop / 0.36) * 0.18);
  }
  if (sinceDrop >= 0 && impactPulse > 0.05) {
    shakeMag = Math.max(
      shakeMag,
      impactPulse * (config.preset === 'galactic-phonk' ? 0.15 : 0.08)
    );
  }
  if (sinceClimax >= 0 && sinceClimax < 0.6) {
    shakeMag = Math.max(shakeMag, (1 - sinceClimax / 0.6) * 0.22);
  }

  const camera: MotionCameraState = {
    shotId: currentShot,
    perspectiveMix,
    pitchRad: Math.max(0.0015, blendedPitch),
    rollRad: blendedRoll,
    yawRad: blendedYaw,
    zoom: blendedZoom,
    fov: Math.max(22, Math.min(54, blendedFov)),
    focusX,
    focusZ,
    shakeX: shakeMag > 0 ? deterministicShake(timeSec, 1) * shakeMag : 0,
    shakeY: shakeMag > 0 ? deterministicShake(timeSec, 2) * shakeMag : 0,
    dofStrength: clamp01(blendedDof),
    motionBlur,
  };

  // Active Chess.com-style badge overlay
  let activeBadge: MotionFrameSample['activeBadge'] = null;
  if (config.showBadges && lastLandedEvent && lastLandedEvent.badge) {
    const badgeAge = timeSec - lastLandedEvent.impactSec;
    const maxBadgeAge = lastLandedEvent.isClimaxMove ? 2.4 : 1.1;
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

  // Kinetic Typography Callout Burst (replaces generic static web UI pills!)
  let kineticCallout: MotionKineticCallout | null = null;
  if (config.showTitleCard && lastLandedEvent) {
    const age = timeSec - lastLandedEvent.impactSec;
    const moveLabel =
      lastLandedEvent.move.color === 'w'
        ? `${lastLandedEvent.move.moveNumber}. ${lastLandedEvent.move.san}`
        : `${lastLandedEvent.move.moveNumber}... ${lastLandedEvent.move.san}`;

    if (lastLandedEvent.isClimaxMove && age >= 0 && age < 2.5) {
      kineticCallout = {
        word: lastLandedEvent.move.isCheckmate ? 'CHECKMATE' : 'FINISH',
        sub: moveLabel,
        ageSec: age,
        durationSec: 2.5,
        accent:
          config.preset === 'fiery-trap'
            ? 'amber'
            : config.preset === 'crimson-mist'
            ? 'rose'
            : config.preset === 'galactic-phonk'
            ? 'cyan'
            : 'white',
      };
    } else if (
      (lastLandedEvent.move.classification === 'brilliant' || lastLandedEvent.isDropMove) &&
      age >= 0 &&
      age < 0.95
    ) {
      kineticCallout = {
        word: lastLandedEvent.move.isSacrifice ? 'SACRIFICE' : 'BRILLIANT',
        sub: `${moveLabel} !!`,
        ageSec: age,
        durationSec: 0.95,
        accent: 'cyan',
      };
    } else if (lastLandedEvent.move.classification === 'great' && age >= 0 && age < 0.78) {
      kineticCallout = {
        word: 'GREAT MOVE',
        sub: `${moveLabel} !`,
        ageSec: age,
        durationSec: 0.78,
        accent: 'white',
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
    inkWashProgress,
    shockwaveWave,
    preDropTension,
    impactPulse,
    beatPump,
    climaxProgress,
    flybyProgress,
    flybyPiece,
    captureBurst,
    camera,
    activeBadge,
    kineticCallout,
    checkedKingSquare: kingCheck.square,
    isCheckmatedFrame: kingCheck.isCheckmate,
  };
}
