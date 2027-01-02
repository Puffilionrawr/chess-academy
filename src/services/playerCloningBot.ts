import { Chess, type Square } from 'chess.js';
import type { EngineLine, PieceColor } from '../types/chess';
import type {
  ChessComTimeClass,
  CloningBookMove,
  CloningStyleMetrics,
  PlayerCloningProfile,
  ScoutedGame,
  Scouting30DaySummary,
  ScoutingPlayerProfile,
  TimeClassAllTimeStat,
} from '../types/scouting';
import { PIECE_VALUES, scoreToSideCp } from '../utils/chessHelpers';
import { stockfishService } from './stockfishEngine';

const MAX_BOOK_PLIES = 18; // Up to 9 full moves deep in player's real repertoire
const MAX_POSITIONS_PER_COLOR = 120;
const MAX_MOVES_PER_POSITION = 4;

export interface CloningMoveDecision {
  uci: string;
  san: string | null;
  source: 'opening_book' | 'style_engine';
  badgeText: string;
  detailText: string;
  bookCount?: number;
  bookTotal?: number;
  candidateRank?: number;
}

/**
 * Normalizes a FEN to its first 4 fields (piece placement, side to move, castling, en passant)
 * so Personal Opening Book lookups automatically handle opening transpositions.
 */
export function normalizeFenBookKey(fen: string): string {
  return fen.trim().split(/\s+/).slice(0, 4).join(' ');
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function stripNestedVariations(text: string): string {
  let out = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') {
      depth += 1;
      continue;
    }
    if (ch === ')') {
      depth = Math.max(0, depth - 1);
      continue;
    }
    if (depth === 0) out += ch;
  }
  return out;
}

function extractFenHeaderFromPgn(pgn: string): string | null {
  const m = pgn.match(/^\s*\[FEN\s+"((?:\\.|[^"\\])*)"\]\s*$/im);
  return m ? m[1].trim() : null;
}

function extractMoveTokensFromPgn(pgn: string): string[] {
  // Properly strip quoted PGN headers even when values contain brackets like [Event "Blitz [U1600]"]
  const withoutHeaders = pgn.replace(/^\s*\[[A-Za-z0-9_]+\s+"(?:\\.|[^"\\])*"\]\s*$/gm, ' ');
  const withoutLineComments = withoutHeaders.replace(/;[^\r\n]*/g, ' ');
  const withoutBraceComments = withoutLineComments.replace(/\{[^}]*\}/g, ' ');
  const withoutVariations = stripNestedVariations(withoutBraceComments);
  const cleaned = withoutVariations
    .replace(/\d+\.{1,3}/g, ' ')
    .replace(/\b(?:1-0|0-1|1\/2-1\/2|\*)\b/g, ' ')
    .replace(/[?!]+/g, '');
  return cleaned
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && /^[KQRBNOa-h]/.test(tok));
}

interface BookBucket {
  uci: string;
  san: string;
  count: number;
  wins: number;
  draws: number;
  losses: number;
  minPly: number;
}

function pruneBookMap(rawMap: Map<string, Map<string, BookBucket>>): Record<string, CloningBookMove[]> {
  const entries: Array<{ fenKey: string; totalCount: number; minPly: number; moves: CloningBookMove[] }> = [];

  for (const [fenKey, moveMap] of rawMap.entries()) {
    const sorted = Array.from(moveMap.values()).sort((a, b) => b.count - a.count);
    const totalCount = sorted.reduce((s, m) => s + m.count, 0);
    const minPly = sorted.reduce((m, item) => Math.min(m, item.minPly), 99);

    // Keep positions played >= 2 times, OR very early positions (ply <= 6) played once
    if (totalCount < 2 && minPly > 6) continue;

    entries.push({
      fenKey,
      totalCount,
      minPly,
      moves: sorted.slice(0, MAX_MOVES_PER_POSITION).map((m) => ({
        uci: m.uci,
        san: m.san,
        count: m.count,
        wins: m.wins,
        draws: m.draws,
        losses: m.losses,
      })),
    });
  }

  // Prioritize frequently reached positions and earlier opening nodes
  entries.sort((a, b) => {
    if (b.totalCount !== a.totalCount) return b.totalCount - a.totalCount;
    return a.minPly - b.minPly;
  });

  const result: Record<string, CloningBookMove[]> = {};
  for (const e of entries.slice(0, MAX_POSITIONS_PER_COLOR)) {
    result[e.fenKey] = e.moves;
  }
  return result;
}

function resolveTargetElo(
  allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>>,
  summary: Scouting30DaySummary
): number {
  const primary = summary.primaryTimeClass;
  if (primary) {
    const trend = summary.trendsByTimeClass[primary];
    if (trend && trend.endRating > 0) return trend.endRating;
    const allTime = allTimeStats[primary];
    if (allTime && allTime.currentRating > 0) return allTime.currentRating;
  }
  for (const tc of ['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]) {
    const st = allTimeStats[tc];
    if (st && st.currentRating > 0) return st.currentRating;
  }
  return 1200;
}

function buildArchetypeAndTags(style: Omit<CloningStyleMetrics, 'archetypeLabel' | 'traitTags'>): {
  archetypeLabel: string;
  traitTags: string[];
} {
  let archetypeLabel = 'Seimbang & Fleksibel';
  if (style.aggression >= 65 && style.tacticalSharpness >= 60) {
    archetypeLabel = 'Penyerang Taktis';
  } else if (style.aggression >= 62 && style.tradeTendency <= 45) {
    archetypeLabel = 'Agresif Inisiatif';
  } else if (style.tradeTendency >= 62 && style.endgameStrength >= 55) {
    archetypeLabel = 'Posisional & Endgame';
  } else if (style.aggression <= 42 && style.tradeTendency >= 52) {
    archetypeLabel = 'Solid & Defensif';
  } else if (style.tacticalSharpness >= 62) {
    archetypeLabel = 'Taktikal Dinamis';
  }

  const tags: string[] = [];
  if (style.aggression >= 62) tags.push('Serangan agresif');
  else if (style.aggression <= 40) tags.push('Tempo tenang');

  if (style.tradeTendency >= 60) tags.push('Suka tukar buah');
  else if (style.tradeTendency <= 40) tags.push('Jaga tensi bidak');

  if (style.castlingTendency === 'queenside') tags.push('Sering rokade panjang');
  else if (style.castlingTendency === 'mixed') tags.push('Rokade fleksibel');
  else if (style.castlingTendency === 'delayed') tags.push('Sering tunda rokade');
  else tags.push('Rokade sayap raja');

  if (style.openingReliability <= 45) tags.push('Rentan di pembukaan');
  else if (style.endgameStrength <= 45) tags.push('Melemah di endgame');
  else if (style.endgameStrength >= 68) tags.push('Tangguh di endgame');

  return {
    archetypeLabel,
    traitTags: tags.slice(0, 4),
  };
}

/**
 * Pure deterministic extractor: parses up to 150 recent standard games to build a compact
 * Personal Opening Book (White & Black FEN tries) and quantitative playstyle profile
 * for VS Cloning.
 */
export function extractPlayerCloningProfile(params: {
  profile: ScoutingPlayerProfile;
  allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>>;
  summary: Scouting30DaySummary;
  statsGames: ScoutedGame[];
  getPgnForGame?: (g: ScoutedGame) => string | null;
}): PlayerCloningProfile {
  const { profile, allTimeStats, summary, statsGames, getPgnForGame } = params;

  const whiteRaw = new Map<string, Map<string, BookBucket>>();
  const blackRaw = new Map<string, Map<string, BookBucket>>();

  let whiteSampleGames = 0;
  let blackSampleGames = 0;
  let pgnParsedGames = 0;
  let kingsideCastles = 0;
  let queensideCastles = 0;
  let totalPlayerMoves = 0;
  let playerChecks = 0;
  let playerCaptures = 0;
  let earlyQueenCaptures = 0;

  for (const g of statsGames) {
    if (g.playerColor === 'w') whiteSampleGames += 1;
    else blackSampleGames += 1;

    const pgn = g.pgn ?? getPgnForGame?.(g) ?? null;
    if (!pgn) continue;

    const tokens = extractMoveTokensFromPgn(pgn);
    if (tokens.length === 0) continue;
    pgnParsedGames += 1;

    const customFenHeader = extractFenHeaderFromPgn(pgn);
    const startsAsBlack =
      customFenHeader !== null && customFenHeader.split(/\s+/)[1] === 'b';

    // 1. Fast token scan across the entire game for quantitative style traits
    let playerCastled = false;
    for (let plyIdx = 0; plyIdx < tokens.length; plyIdx++) {
      const san = tokens[plyIdx];
      const isWhiteMove = startsAsBlack ? plyIdx % 2 === 1 : plyIdx % 2 === 0;
      const isTargetMove = (g.playerColor === 'w') === isWhiteMove;
      if (!isTargetMove) continue;

      totalPlayerMoves += 1;
      if (san.includes('+') || san.includes('#')) playerChecks += 1;
      if (san.includes('x')) playerCaptures += 1;

      if (!playerCastled) {
        if (san.startsWith('O-O-O')) {
          queensideCastles += 1;
          playerCastled = true;
        } else if (san.startsWith('O-O')) {
          kingsideCastles += 1;
          playerCastled = true;
        }
      }

      // Proxy for early queen trade tendency: queen captures before move 20
      if (plyIdx < 40 && /^Q[a-h1-8]?x/.test(san)) {
        earlyQueenCaptures += 1;
      }
    }

    // 2. Replay first MAX_BOOK_PLIES in chess.js for exact FEN-keyed Personal Opening Book
    // Skip custom-FEN/thematic games so non-standard start positions never pollute the opening book
    if (customFenHeader) continue;
    try {
      const replay = new Chess();
      const targetBook = g.playerColor === 'w' ? whiteRaw : blackRaw;
      const maxPlies = Math.min(tokens.length, MAX_BOOK_PLIES);

      for (let plyIdx = 0; plyIdx < maxPlies; plyIdx++) {
        const fenBefore = replay.fen();
        const isWhiteMove = plyIdx % 2 === 0;
        const isTargetMove = (g.playerColor === 'w') === isWhiteMove;

        const move = replay.move(tokens[plyIdx]);
        if (!move) break;

        if (isTargetMove) {
          const fenKey = normalizeFenBookKey(fenBefore);
          const uci = `${move.from}${move.to}${move.promotion ?? ''}`;
          let moveMap = targetBook.get(fenKey);
          if (!moveMap) {
            moveMap = new Map<string, BookBucket>();
            targetBook.set(fenKey, moveMap);
          }
          const existing = moveMap.get(uci) ?? {
            uci,
            san: move.san,
            count: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            minPly: plyIdx + 1,
          };
          existing.count += 1;
          existing.minPly = Math.min(existing.minPly, plyIdx + 1);
          if (g.outcome === 'win') existing.wins += 1;
          else if (g.outcome === 'loss') existing.losses += 1;
          else existing.draws += 1;
          moveMap.set(uci, existing);
        }
      }
    } catch {
      // Skip malformed PGN safely
    }
  }

  const whiteBook = pruneBookMap(whiteRaw);
  const blackBook = pruneBookMap(blackRaw);
  const bookPositionCount = Object.keys(whiteBook).length + Object.keys(blackBook).length;

  // Quantitative style scoring (0..100, calibrated around 50 baseline)
  const sampleCount = Math.max(1, summary.totalGames);
  const pgnBase = Math.max(1, pgnParsedGames);
  const checksPerGame = playerChecks / pgnBase;
  const captureRate = totalPlayerMoves > 0 ? playerCaptures / totalPlayerMoves : 0.22;
  const earlyQueenRate = earlyQueenCaptures / pgnBase;
  const decisiveRate = (summary.wins + summary.losses) / sampleCount;
  const checkmateWinRate = summary.wins > 0 ? summary.winBreakdown.checkmate / summary.wins : 0.3;
  const shortWinBonus = summary.avgMovesOnWin > 0 ? clamp((36 - summary.avgMovesOnWin) * 1.4, -18, 22) : 0;

  const aggression = Math.round(
    clamp(
      34 +
        checksPerGame * 7.5 +
        checkmateWinRate * 26 +
        shortWinBonus +
        (queensideCastles / pgnBase) * 28,
      15,
      95
    )
  );

  const tradeTendency = Math.round(
    clamp(
      30 +
        (captureRate - 0.16) * 180 +
        earlyQueenRate * 16 +
        (summary.draws / sampleCount) * 45 -
        checkmateWinRate * 14,
      15,
      95
    )
  );

  const tacticalSharpness = Math.round(
    clamp(
      28 +
        (captureRate - 0.15) * 140 +
        checksPerGame * 6.0 +
        decisiveRate * 20 +
        (summary.shortLossesCount / sampleCount) * 25,
      15,
      95
    )
  );

  const lossBase = Math.max(1, summary.losses);
  const shortLossRatio = summary.shortLossesCount / lossBase;
  const longLossRatio = summary.longLossesCount / lossBase;

  const openingReliability = Math.round(clamp(78 - shortLossRatio * 75, 20, 95));
  const endgameStrength = Math.round(
    clamp(
      66 -
        longLossRatio * 55 +
        (summary.avgMovesOnWin >= 38 ? 12 : 0) -
        (summary.lossBreakdown.timeout / lossBase) * 15,
      20,
      95
    )
  );

  const castleRate = (kingsideCastles + queensideCastles) / pgnBase;
  let castlingTendency: CloningStyleMetrics['castlingTendency'] = 'kingside';
  if (pgnParsedGames >= 4) {
    if (castleRate < 0.42) {
      castlingTendency = 'delayed';
    } else if (queensideCastles > kingsideCastles * 0.9 && queensideCastles >= 2) {
      castlingTendency = 'queenside';
    } else if (queensideCastles >= Math.max(2, (kingsideCastles + queensideCastles) * 0.25)) {
      castlingTendency = 'mixed';
    }
  }

  const baseStyle = {
    aggression,
    tradeTendency,
    tacticalSharpness,
    endgameStrength,
    openingReliability,
    castlingTendency,
  };
  const { archetypeLabel, traitTags } = buildArchetypeAndTags(baseStyle);

  const dataConfidence: PlayerCloningProfile['dataConfidence'] =
    summary.totalGames >= 60 && bookPositionCount >= 20
      ? 'high'
      : summary.totalGames >= 20
      ? 'medium'
      : 'low';

  return {
    username: profile.username,
    displayUsername: profile.displayUsername,
    avatar: profile.avatar,
    title: profile.title,
    targetElo: resolveTargetElo(allTimeStats, summary),
    primaryTimeClass: summary.primaryTimeClass,
    avgAccuracy: summary.avgAccuracy,
    sampleGames: summary.totalGames,
    whiteSampleGames,
    blackSampleGames,
    dataConfidence,
    style: {
      ...baseStyle,
      archetypeLabel,
      traitTags,
    },
    whiteBook,
    blackBook,
    bookPositionCount,
    signatureWhiteOpenings: summary.whiteOpenings.slice(0, 3).map((o) => o.name),
    signatureBlackOpenings: summary.blackOpenings.slice(0, 3).map((o) => o.name),
  };
}

/**
 * Layer 1: Looks up the current position in the player's Personal Opening Book and picks
 * a legal move probabilistically weighted by the player's actual play frequency.
 */
export function pickOpeningBookMove(params: {
  fen: string;
  botColor: PieceColor;
  profile: PlayerCloningProfile;
  rng?: () => number;
}): CloningMoveDecision | null {
  const { fen, botColor, profile, rng = Math.random } = params;
  const book = botColor === 'w' ? profile.whiteBook : profile.blackBook;
  const key = normalizeFenBookKey(fen);
  const candidates = book[key];
  if (!candidates || candidates.length === 0) return null;

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }

  const legalMoves = chess.moves({ verbose: true });
  const legalUciSet = new Set(legalMoves.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`));
  const valid = candidates.filter((c) => legalUciSet.has(c.uci));
  if (valid.length === 0) return null;

  const totalAtPos = valid.reduce((s, m) => s + m.count, 0);
  const weights = valid.map((m) => Math.pow(m.count, 1.15));
  const totalWeight = weights.reduce((s, w) => s + w, 0);

  let roll = rng() * totalWeight;
  let chosen = valid[0];
  for (let i = 0; i < valid.length; i++) {
    roll -= weights[i];
    if (roll <= 0) {
      chosen = valid[i];
      break;
    }
  }

  const winRate =
    chosen.count > 0 ? Math.round(((chosen.wins + chosen.draws * 0.5) / chosen.count) * 100) : 50;

  return {
    uci: chosen.uci,
    san: chosen.san,
    source: 'opening_book',
    badgeText: `Buku Asli · ${chosen.count}/${totalAtPos}x`,
    detailText: `Langkah ${chosen.san} diambil dari repertoar asli ${profile.displayUsername} (dimainkan ${chosen.count} dari ${totalAtPos} kali di posisi ini, skor ${winRate}%).`,
    bookCount: chosen.count,
    bookTotal: totalAtPos,
  };
}

/**
 * Calibrates Stockfish MultiPV search depth & movetime to balance responsiveness and strength.
 */
export function getCloningSearchConfig(targetElo: number): {
  depth: number;
  multiPv: number;
  moveTimeMs: number;
} {
  if (targetElo < 1000) return { depth: 8, multiPv: 5, moveTimeMs: 360 };
  if (targetElo < 1400) return { depth: 9, multiPv: 5, moveTimeMs: 440 };
  if (targetElo < 1800) return { depth: 10, multiPv: 5, moveTimeMs: 520 };
  if (targetElo < 2200) return { depth: 11, multiPv: 5, moveTimeMs: 600 };
  return { depth: 13, multiPv: 4, moveTimeMs: 680 };
}

function getPieceRingDistance(sqA: string, sqB: string): number {
  const fA = sqA.charCodeAt(0) - 97;
  const rA = parseInt(sqA[1], 10) - 1;
  const fB = sqB.charCodeAt(0) - 97;
  const rB = parseInt(sqB[1], 10) - 1;
  return Math.max(Math.abs(fA - fB), Math.abs(rA - rB));
}

function findKingSquare(chess: Chess, color: PieceColor): Square | null {
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (cell && cell.type === 'k' && cell.color === color) {
        return cell.square;
      }
    }
  }
  return null;
}

/**
 * Layer 3 (Pure & Unit-Testable): Reranks MultiPV Stockfish candidates according to the
 * scouted player's Elo error budget, phase vulnerabilities, and style metrics
 * (aggression, trade tendency, tactical sharpness, castling preference).
 */
export function selectStyledCandidateMove(params: {
  fen: string;
  botColor: PieceColor;
  candidates: EngineLine[];
  profile: PlayerCloningProfile;
  ply: number;
  rng?: () => number;
}): CloningMoveDecision | null {
  const { fen, botColor, candidates, profile, ply, rng = Math.random } = params;
  // Deduplicate MultiPV candidates by UCI (movetime cutoffs can occasionally repeat pvUci[0] across depths)
  const seenUci = new Set<string>();
  const validLines: EngineLine[] = [];
  for (const l of candidates) {
    const first = l.pvUci[0];
    if (!first || first.length < 4 || seenUci.has(first)) continue;
    seenUci.add(first);
    validLines.push(l);
  }
  if (validLines.length === 0) return null;

  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }

  const opponentColor: PieceColor = botColor === 'w' ? 'b' : 'w';
  const oppKingSq = findKingSquare(chess, opponentColor);
  const bestLine = validLines[0];
  const bestCp = scoreToSideCp(bestLine.score, botColor);
  const bestBotMate =
    bestLine.score.mate === null
      ? null
      : botColor === 'w'
      ? bestLine.score.mate
      : -bestLine.score.mate;
  const bestAvoidsGettingMated = !(bestBotMate !== null && bestBotMate < 0);

  // 1. Calibrate acceptable centipawn loss & temperature from targetElo + avgAccuracy + phase weakness
  const elo = clamp(profile.targetElo || 1200, 500, 2900);
  // Calibrated Elo error budget: ~172cp @ 800 Elo -> ~115cp @ 1300 -> ~57cp @ 1800 -> ~12cp @ 2400
  let maxCpLoss = Math.round(clamp(195 - (elo - 600) * 0.115, 10, 185));
  let temperature = clamp(65 - (elo - 600) * 0.034, 4, 62);

  if (profile.avgAccuracy !== null) {
    // Players with lower/higher observed accuracy nudge the error budget slightly
    const accFactor = clamp((84 - profile.avgAccuracy) * 1.2, -18, 24);
    maxCpLoss = Math.round(clamp(maxCpLoss + accFactor, 8, 210));
  }

  // Phase vulnerability scaling: reflect genuine scouting weaknesses in opening/endgame
  const inOpening = ply <= 20;
  const inEndgame = ply >= 60;
  if (inOpening && profile.style.openingReliability <= 48) {
    maxCpLoss = Math.round(maxCpLoss * 1.25);
    temperature *= 1.15;
  } else if (inEndgame && profile.style.endgameStrength <= 48) {
    maxCpLoss = Math.round(maxCpLoss * 1.28);
    temperature *= 1.18;
  }

  // Max style bonus scales inversely with Elo so high-Elo clones never blunder just for style
  const maxStyleCap = clamp(56 - (elo - 800) * 0.025, 14, 56);
  const aggBias = (profile.style.aggression - 50) / 50; // -0.7 .. +0.9
  const tradeBias = (profile.style.tradeTendency - 50) / 50;
  const sharpBias = (profile.style.tacticalSharpness - 50) / 50;

  interface ScoredCandidate {
    line: EngineLine;
    rank: number;
    uci: string;
    san: string;
    cpLoss: number;
    styleBonus: number;
    totalUtility: number;
  }

  const scored: ScoredCandidate[] = [];

  for (let idx = 0; idx < validLines.length; idx++) {
    const line = validLines[idx];
    const uci = line.pvUci[0];
    const candCp = scoreToSideCp(line.score, botColor);
    const cpLoss = Math.max(0, bestCp - candCp);
    const candBotMate =
      line.score.mate === null ? null : botColor === 'w' ? line.score.mate : -line.score.mate;

    // Guardrail 1: never skip an immediate Mate-in-1 when available
    if (idx > 0 && bestBotMate === 1 && candBotMate !== 1) {
      continue;
    }

    // Guardrail 2: avoid allowing forced mate if best move doesn't allow forced mate (for Elo >= 950)
    const allowsForcedMate = candBotMate !== null && candBotMate < 0;
    if (idx > 0 && bestAvoidsGettingMated && allowsForcedMate && elo >= 950) {
      continue;
    }

    // Guardrail 3: when already getting mated, never let style bonuses choose a faster mate-in-1 over delaying it
    if (
      idx > 0 &&
      bestBotMate !== null &&
      bestBotMate < -1 &&
      candBotMate !== null &&
      candBotMate < 0 &&
      Math.abs(candBotMate) < Math.abs(bestBotMate)
    ) {
      continue;
    }

    // Keep candidates inside Elo error budget (always keep #1)
    if (idx > 0 && cpLoss > maxCpLoss) {
      continue;
    }

    const sim = new Chess(fen);
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? uci[4] : undefined;
    let moved;
    try {
      moved = sim.move({ from, to, promotion });
    } catch {
      moved = null;
    }
    if (!moved) continue;

    let styleBonus = 0;

    // Aggression: checks, moves advancing closer to enemy king, pushing forward
    if (sim.isCheck()) {
      styleBonus += aggBias * 24 + sharpBias * 14;
    }
    if (oppKingSq) {
      const distBefore = getPieceRingDistance(from, oppKingSq);
      const distAfter = getPieceRingDistance(to, oppKingSq);
      if (distAfter < distBefore && moved.piece !== 'k') {
        styleBonus += aggBias * 16;
      }
    }

    // Trade tendency: equal captures & queen trades
    if (moved.captured) {
      const movedVal = PIECE_VALUES[moved.piece];
      const capVal = PIECE_VALUES[moved.captured];
      if (moved.piece === 'q' && moved.captured === 'q') {
        styleBonus += tradeBias * 38 - aggBias * 18;
      } else if (Math.abs(movedVal - capVal) <= 1) {
        styleBonus += tradeBias * 20 + sharpBias * 10;
      } else {
        styleBonus += sharpBias * 14;
      }
    }

    // Castling preference (using chess.js flags so O-O+ / O-O# are handled accurately too)
    if (moved.isKingsideCastle()) {
      if (profile.style.castlingTendency === 'kingside') styleBonus += 18;
      else if (profile.style.castlingTendency === 'delayed') styleBonus -= 16;
    } else if (moved.isQueensideCastle()) {
      if (profile.style.castlingTendency === 'queenside') styleBonus += 32;
      else if (profile.style.castlingTendency === 'mixed') styleBonus += 16;
      else if (profile.style.castlingTendency === 'delayed') styleBonus -= 10;
    }

    styleBonus = clamp(styleBonus, -maxStyleCap, maxStyleCap);
    const totalUtility = -cpLoss + styleBonus;

    scored.push({
      line,
      rank: idx + 1,
      uci,
      san: moved.san,
      cpLoss,
      styleBonus,
      totalUtility,
    });
  }

  if (scored.length === 0) {
    return null;
  }

  // Softmax weighted selection over acceptable style-scored candidates
  const maxUtility = Math.max(...scored.map((c) => c.totalUtility));
  const expWeights = scored.map((c) => Math.exp((c.totalUtility - maxUtility) / temperature));
  const sumExp = expWeights.reduce((a, b) => a + b, 0);

  let roll = rng() * sumExp;
  let picked = scored[0];
  for (let i = 0; i < scored.length; i++) {
    roll -= expWeights[i];
    if (roll <= 0) {
      picked = scored[i];
      break;
    }
  }

  return {
    uci: picked.uci,
    san: picked.san,
    source: 'style_engine',
    badgeText: `Simulasi Gaya · ~${profile.targetElo}`,
    detailText: `Kandidat #${picked.rank} disesuaikan gaya ${profile.style.archetypeLabel} (${profile.displayUsername}, target ~${profile.targetElo} Elo).`,
    candidateRank: picked.rank,
  };
}

/**
 * Full 3-layer VS Cloning move selector:
 * 1. Personal Opening Book (from real scouted PGNs)
 * 2. Stockfish MultiPV candidate generation on opponent worker
 * 3. Style Reranker + Elo/phase error calibration
 */
export async function chooseCloningBotMove(params: {
  fen: string;
  botColor: PieceColor;
  profile: PlayerCloningProfile;
  ply: number;
}): Promise<CloningMoveDecision | null> {
  const { fen, botColor, profile, ply } = params;

  // Layer 1: Personal Opening Book
  const bookDecision = pickOpeningBookMove({ fen, botColor, profile });
  if (bookDecision) {
    return bookDecision;
  }

  // Layer 2: MultiPV candidates on dedicated opponent worker
  const cfg = getCloningSearchConfig(profile.targetElo);
  const analysis = await stockfishService.analyzeOpponentCandidates(fen, cfg);
  if (!analysis.bestMoveUci && analysis.lines.length === 0) {
    return null;
  }

  // Layer 3: Style-weighted selection
  const styled = selectStyledCandidateMove({
    fen,
    botColor,
    candidates: analysis.lines,
    profile,
    ply,
  });

  if (styled) return styled;

  if (analysis.bestMoveUci) {
    return {
      uci: analysis.bestMoveUci,
      san: analysis.bestMoveSan,
      source: 'style_engine',
      badgeText: `Simulasi Gaya · ~${profile.targetElo}`,
      detailText: `Dipilih oleh simulasi gaya ${profile.displayUsername}.`,
      candidateRank: 1,
    };
  }

  return null;
}
