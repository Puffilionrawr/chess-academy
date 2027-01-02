import { Chess } from 'chess.js';
import type {
  ChessComTimeClass,
  FairPlayDataConfidence,
  FairPlayFlaggedGame,
  FairPlayRiskLevel,
  FairPlayScreeningReport,
  FairPlaySignalItem,
  ScoutedGame,
  Scouting30DaySummary,
  ScoutingPlayerProfile,
  TimeClassAllTimeStat,
} from '../types/scouting';

export interface GameClockPacingMetrics {
  validMiddlegameMoves: number;
  meanSec: number;
  medianSec: number;
  stdDevSec: number;
  /** Coefficient of variation (stdDev / mean); lower values indicate unusually flat/robotic think times */
  cv: number;
  /** Fraction of middlegame moves falling inside [0.55*median, 1.55*median] */
  narrowBandRatio: number;
  /** Fastest single middlegame move in seconds */
  minMoveSec: number;
  isRoboticPattern: boolean;
}

export interface RecaptureDelayGameMetrics {
  obviousTimes: number[];
  normalTimes: number[];
  obviousMedianSec: number | null;
}

const FAIR_PLAY_DISCLAIMER =
  'Indeks ini adalah alat screening anomali statistik dari data publik Chess.com (bukan probabilitas matematis pasti dan bukan bukti kecurangan). Skor tinggi juga bisa muncul pada pemain OTB/Lichess berpengalaman yang baru membangun rating, dan tidak memiliki akses ke telemetri server Fair Play Chess.com.';

const MAX_RECAPTURE_REPLAY_GAMES = 36;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

function parseClockTokenToSec(token: string): number | null {
  const parts = token.trim().split(':');
  if (parts.length !== 3) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  const s = Number(parts[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isFinite(s)) return null;
  return h * 3600 + m * 60 + s;
}

export function parseTimeControl(tc: string): { baseSec: number; incSec: number } | null {
  if (!tc || tc.includes('/')) return null; // skip daily controls like "1/86400"
  const [baseStr, incStr] = tc.split('+');
  const baseSec = Number(baseStr);
  const incSec = incStr ? Number(incStr) : 0;
  if (!Number.isFinite(baseSec) || baseSec <= 0) return null;
  return {
    baseSec,
    incSec: Number.isFinite(incSec) && incSec >= 0 ? incSec : 0,
  };
}

/**
 * Extracts per-ply think times (keyed by 1-based ply index) for the specified player color
 * from Chess.com PGN `[%clk H:MM:SS.d]` annotations.
 */
export function extractPerPlyThinkTimesFromPgn(
  pgn: string | null | undefined,
  playerColor: 'w' | 'b',
  timeControl: string
): Map<number, { thinkSec: number; remainingSec: number }> {
  const result = new Map<number, { thinkSec: number; remainingSec: number }>();
  if (!pgn) return result;
  const tc = parseTimeControl(timeControl);
  if (!tc) return result;

  const clkRegex = /\[%clk\s+(\d+:\d{2}:\d{2}(?:\.\d+)?)\]/g;
  const allClocks: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = clkRegex.exec(pgn)) !== null) {
    const sec = parseClockTokenToSec(match[1]);
    if (sec !== null) allClocks.push(sec);
  }

  const colorParity = playerColor === 'w' ? 0 : 1;
  const maxSaneThink = Math.max(240, tc.baseSec * 0.55);
  let prevRemaining: number | null = null;

  for (let plyIdx = colorParity; plyIdx < allClocks.length; plyIdx += 2) {
    const remainingSec = allClocks[plyIdx];
    const ply = plyIdx + 1; // 1-based
    if (prevRemaining !== null) {
      const thinkSec = Math.max(0.05, prevRemaining - remainingSec + tc.incSec);
      if (thinkSec <= maxSaneThink) {
        result.set(ply, { thinkSec: round1(thinkSec), remainingSec });
      }
    }
    prevRemaining = remainingSec;
  }

  return result;
}

/**
 * Extracts middlegame think-time uniformity statistics from Chess.com PGN `[%clk H:MM:SS.d]` tags.
 * Only evaluates Rapid/Blitz games (>= 180s base) with >= 12 non-time-trouble middlegame moves.
 */
export function analyzeGameClockPacingFromPgn(
  pgn: string | null | undefined,
  playerColor: 'w' | 'b',
  timeClass: ChessComTimeClass,
  timeControl: string
): GameClockPacingMetrics | null {
  if (!pgn) return null;
  if (timeClass !== 'rapid' && timeClass !== 'blitz') return null;

  const tc = parseTimeControl(timeControl);
  if (!tc || tc.baseSec < 180) return null;

  const plyThinkMap = extractPerPlyThinkTimesFromPgn(pgn, playerColor, timeControl);
  if (plyThinkMap.size < 16) return null;

  const timeTroubleFloor = Math.min(45, tc.baseSec * 0.15);
  const thinkTimes: number[] = [];

  for (const [ply, info] of plyThinkMap.entries()) {
    const moveNumber = Math.ceil(ply / 2);
    if (moveNumber < 7) continue;
    if (info.remainingSec < timeTroubleFloor) continue;
    thinkTimes.push(info.thinkSec);
  }

  if (thinkTimes.length < 12) return null;

  const sorted = [...thinkTimes].sort((a, b) => a - b);
  const n = sorted.length;
  const medianSec = computeMedian(sorted);
  const meanSec = thinkTimes.reduce((acc, v) => acc + v, 0) / n;
  const variance = thinkTimes.reduce((acc, v) => acc + Math.pow(v - meanSec, 2), 0) / n;
  const stdDevSec = Math.sqrt(variance);
  const cv = stdDevSec / Math.max(0.5, meanSec);
  const minMoveSec = sorted[0];

  const loBand = medianSec * 0.55;
  const hiBand = medianSec * 1.55;
  const inBand = thinkTimes.filter((t) => t >= loBand && t <= hiBand).length;
  const narrowBandRatio = inBand / n;

  const isRoboticPattern =
    medianSec >= 2.8 &&
    minMoveSec >= 1.1 &&
    (cv <= 0.36 || (cv <= 0.44 && narrowBandRatio >= 0.78));

  return {
    validMiddlegameMoves: n,
    meanSec: round1(meanSec),
    medianSec: round1(medianSec),
    stdDevSec: round1(stdDevSec),
    cv: round2(cv),
    narrowBandRatio: round2(narrowBandRatio),
    minMoveSec: round1(minMoveSec),
    isRoboticPattern,
  };
}

/**
 * Upgrade #2: Obvious Recapture & Forced Response Delay detector (chess.js + [%clk]).
 * Humans typically play automatic recaptures on the exact square just captured by the opponent
 * (or 1–2 legal check evasions) in 0.4–2.0s, whereas alt-tabbing engine users often pause 4–8s
 * even on trivial recaptures.
 */
export function analyzeRecaptureClockDelayFromPgn(
  pgn: string | null | undefined,
  playerColor: 'w' | 'b',
  timeClass: ChessComTimeClass,
  timeControl: string
): RecaptureDelayGameMetrics | null {
  if (!pgn) return null;
  if (timeClass !== 'rapid' && timeClass !== 'blitz') return null;

  const tc = parseTimeControl(timeControl);
  if (!tc || tc.baseSec < 180) return null;

  const plyThinkMap = extractPerPlyThinkTimesFromPgn(pgn, playerColor, timeControl);
  if (plyThinkMap.size < 10) return null;

  const cleanedPgn = pgn
    .replace(/\r\n/g, '\n')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\$\d+/g, ' ')
    .trim();

  const parser = new Chess();
  try {
    parser.loadPgn(cleanedPgn);
  } catch {
    return null;
  }

  const headers = parser.getHeaders();
  const startFen = headers.FEN && headers.SetUp === '1' ? headers.FEN : undefined;
  const verbose = parser.history({ verbose: true });
  if (verbose.length < 16) return null;

  const replay = startFen ? new Chess(startFen) : new Chess();
  const timeTroubleFloor = Math.min(45, tc.baseSec * 0.15);
  const obviousTimes: number[] = [];
  const normalTimes: number[] = [];

  let prevOppCaptureSquare: string | null = null;

  for (let i = 0; i < verbose.length; i++) {
    const vm = verbose[i];
    const ply = i + 1;
    const moveNumber = Math.ceil(ply / 2);

    if (vm.color === playerColor && moveNumber >= 5) {
      const clockInfo = plyThinkMap.get(ply);
      if (clockInfo && clockInfo.remainingSec >= timeTroubleFloor) {
        const legalCount = replay.moves().length;
        const isImmediateRecapture =
          Boolean(prevOppCaptureSquare) &&
          vm.to === prevOppCaptureSquare &&
          Boolean(vm.captured);
        const isForcedCheckResponse = replay.isCheck() && legalCount <= 2;

        if (isImmediateRecapture || isForcedCheckResponse) {
          obviousTimes.push(clockInfo.thinkSec);
        } else if (moveNumber >= 7) {
          normalTimes.push(clockInfo.thinkSec);
        }
      }
    }

    const moved = replay.move({
      from: vm.from,
      to: vm.to,
      promotion: vm.promotion,
    });
    if (!moved) break;

    if (vm.color !== playerColor) {
      prevOppCaptureSquare = vm.captured ? vm.to : null;
    } else {
      prevOppCaptureSquare = null;
    }
  }

  if (obviousTimes.length === 0 && normalTimes.length === 0) return null;

  return {
    obviousTimes,
    normalTimes,
    obviousMedianSec: obviousTimes.length > 0 ? round1(computeMedian(obviousTimes)) : null,
  };
}

/**
 * Typical Chess.com CAPS2 accuracy expectation and outlier thresholds on LONG games (>= 20 moves)
 * calibrated by rating bracket & official title.
 */
export function getExpectedLongGameAccuracy(
  rating: number,
  title: string | null
): { expected: number; outlier: number; extreme: number } {
  const hasMasterTitle = Boolean(
    title && /^(GM|IM|FM|WGM|WIM|NM|CM|WFM|WCM)$/i.test(title.trim())
  );
  if (hasMasterTitle || rating >= 2400) {
    return { expected: 86.5, outlier: 96.5, extreme: 98.5 };
  }
  if (rating >= 2100) return { expected: 83.5, outlier: 94.5, extreme: 97.0 };
  if (rating >= 1800) return { expected: 80.5, outlier: 93.0, extreme: 96.0 };
  if (rating >= 1500) return { expected: 76.5, outlier: 91.5, extreme: 94.8 };
  if (rating >= 1200) return { expected: 72.5, outlier: 90.0, extreme: 93.8 };
  if (rating >= 800) return { expected: 68.0, outlier: 88.0, extreme: 92.5 };
  return { expected: 62.0, outlier: 86.0, extreme: 91.0 };
}

/**
 * Upgrade #1: Weights accuracy anomaly by opponent quality (`opponentAccuracy`).
 * Beating a blunder-heavy opponent (<58% accuracy) with 93% is far more common than
 * playing 93%+ against a clean opponent (>=78% accuracy).
 */
export function getOpponentAccuracyWeight(opponentAccuracy: number | null | undefined): number {
  if (opponentAccuracy === null || opponentAccuracy === undefined) return 1.0;
  if (opponentAccuracy < 58) return 0.45;
  if (opponentAccuracy < 70) return 0.8;
  if (opponentAccuracy >= 78) return 1.25;
  return 1.0;
}

function getSignalStatus(score: number): FairPlaySignalItem['status'] {
  if (score >= 70) return 'critical';
  if (score >= 50) return 'elevated';
  if (score >= 30) return 'watch';
  return 'normal';
}

function classifyAnomalyLevel(score: number): {
  level: FairPlayRiskLevel;
  label: string;
} {
  if (score >= 70) return { level: 'high', label: 'Anomali Tinggi' };
  if (score >= 50) return { level: 'moderate', label: 'Anomali Sedang' };
  if (score >= 30) return { level: 'watch', label: 'Pantauan Ringan' };
  return { level: 'normal', label: 'Normal' };
}

/**
 * Computes an honest, transparent Fair-Play Statistical Anomaly Screening report (v2)
 * integrating:
 *   1. Opponent-accuracy-weighted long-game accuracy vs Elo
 *   2. Middlegame [%clk] pacing CV
 *   3. Obvious Recapture & Forced Response Delay (chess.js + [%clk])
 *   4. Self-Baseline Shift & Tournament vs Casual performance split
 *   5. Rating Velocity, Streaks, and minor Account Context
 */
export function computeFairPlayScreening(params: {
  profile: ScoutingPlayerProfile;
  allTimeStats: Partial<Record<ChessComTimeClass, TimeClassAllTimeStat>>;
  summary: Scouting30DaySummary;
  statsGames: ScoutedGame[];
  getPgnForGame?: (game: Pick<ScoutedGame, 'id' | 'url' | 'pgn'>) => string | null;
}): FairPlayScreeningReport {
  const { profile, allTimeStats, summary, statsGames, getPgnForGame } = params;
  const rawStatus = (profile.status || '').trim().toLowerCase();
  const isOfficiallyBanned = rawStatus === 'closed:fair_play_violations';
  const hasMasterTitle = Boolean(
    profile.title && /^(GM|IM|FM|WGM|WIM|NM|CM|WFM|WCM)$/i.test(profile.title.trim())
  );

  const longGames = statsGames.filter((g) => g.moveCount >= 20);
  const accuracyLongGames: {
    game: ScoutedGame;
    excess: number;
    oppWeight: number;
    isOutlier: boolean;
    isExtreme: boolean;
  }[] = [];
  const clockEvaluations: {
    game: ScoutedGame;
    clock: GameClockPacingMetrics;
  }[] = [];

  const allObviousRecaptureTimes: number[] = [];
  const allNormalMiddlegameTimes: number[] = [];
  let recaptureGamesReplayed = 0;

  const flaggedCandidates: FairPlayFlaggedGame[] = [];

  for (const g of statsGames) {
    const isLong = g.moveCount >= 20;
    const pgnText = g.pgn ?? getPgnForGame?.(g) ?? null;
    const clock = isLong
      ? analyzeGameClockPacingFromPgn(pgnText, g.playerColor, g.timeClass, g.timeControl)
      : null;

    if (clock) {
      clockEvaluations.push({ game: g, clock });
    }

    // Upgrade #2: Obvious recapture delay replay (capped to newest 36 Rapid/Blitz timed games for snappy speed)
    let gameRecaptureMedian: number | null = null;
    if (
      isLong &&
      clock &&
      pgnText &&
      recaptureGamesReplayed < MAX_RECAPTURE_REPLAY_GAMES
    ) {
      recaptureGamesReplayed += 1;
      const recap = analyzeRecaptureClockDelayFromPgn(
        pgnText,
        g.playerColor,
        g.timeClass,
        g.timeControl
      );
      if (recap) {
        allObviousRecaptureTimes.push(...recap.obviousTimes);
        allNormalMiddlegameTimes.push(...recap.normalTimes);
        gameRecaptureMedian = recap.obviousMedianSec;
      }
    }

    let accInfo: {
      excess: number;
      oppWeight: number;
      isOutlier: boolean;
      isExtreme: boolean;
    } | null = null;
    if (isLong && g.playerAccuracy !== null) {
      const refRating =
        g.playerRating > 0 ? g.playerRating : allTimeStats[g.timeClass]?.currentRating ?? 1200;
      const bench = getExpectedLongGameAccuracy(refRating, profile.title);
      const oppWeight = getOpponentAccuracyWeight(g.opponentAccuracy);
      accInfo = {
        excess: round1(g.playerAccuracy - bench.expected),
        oppWeight,
        isOutlier: g.playerAccuracy >= bench.outlier,
        isExtreme: g.playerAccuracy >= bench.extreme,
      };
      accuracyLongGames.push({ game: g, ...accInfo });
    }

    // Score per-game anomaly to surface top reviewable suspect games
    if (isLong && g.outcome !== 'loss') {
      let pts = 0;
      const reasons: string[] = [];

      if (accInfo && g.playerAccuracy !== null) {
        const oppAccSuffix =
          g.opponentAccuracy !== null && g.opponentAccuracy !== undefined
            ? `, lawan ${g.opponentAccuracy}%`
            : '';

        if (accInfo.isExtreme) {
          pts += Math.round(52 * accInfo.oppWeight);
          reasons.push(
            `Akurasi sangat tinggi ${g.playerAccuracy}% (${g.moveCount} langkah, Elo ${g.playerRating || '-'}${oppAccSuffix})`
          );
        } else if (accInfo.isOutlier) {
          pts += Math.round(34 * accInfo.oppWeight);
          reasons.push(
            `Akurasi di atas tipikal rating (${g.playerAccuracy}% · ${g.moveCount} langkah${oppAccSuffix})`
          );
        } else if (accInfo.excess >= 12) {
          pts += Math.round(16 * accInfo.oppWeight);
        }
      }

      if (clock) {
        if (clock.isRoboticPattern) {
          pts += 46;
          reasons.push(
            `Ritme waktu middlegame sangat seragam (CV ${clock.cv}, median ${clock.medianSec} dtk, min ${clock.minMoveSec} dtk)`
          );
        } else if (clock.medianSec >= 2.8 && clock.cv <= 0.48 && clock.narrowBandRatio >= 0.72) {
          pts += 22;
          reasons.push(
            `Variasi waktu middlegame cukup datar (CV ${clock.cv}, median ${clock.medianSec} dtk)`
          );
        }
      }

      if (
        gameRecaptureMedian !== null &&
        clock &&
        gameRecaptureMedian >= 3.8 &&
        gameRecaptureMedian >= clock.medianSec * 0.72
      ) {
        pts += 18;
        reasons.push(
          `Jeda rekap paksa lambat (median rekap ${gameRecaptureMedian} dtk)`
        );
      }

      if (g.isTournament && pts >= 25) {
        pts += 8;
        reasons.push('Partai Turnamen');
      }

      if (
        g.outcome === 'win' &&
        g.opponentRating > 0 &&
        g.playerRating > 0 &&
        g.opponentRating - g.playerRating >= 100 &&
        pts >= 20
      ) {
        pts += 12;
        reasons.push(`Menang melawan lawan +${g.opponentRating - g.playerRating} Elo lebih tinggi`);
      }

      if (pts >= 34 && reasons.length > 0) {
        flaggedCandidates.push({
          gameId: g.id,
          url: g.url,
          endTimeUnix: g.endTimeUnix,
          timeClass: g.timeClass,
          playerColor: g.playerColor,
          playerRating: g.playerRating,
          opponentUsername: g.opponentUsername,
          opponentRating: g.opponentRating,
          outcome: g.outcome,
          moveCount: g.moveCount,
          playerAccuracy: g.playerAccuracy,
          opponentAccuracy: g.opponentAccuracy ?? null,
          isTournament: Boolean(g.isTournament),
          middlegameClockCv: clock?.cv ?? null,
          middlegameMedianSec: clock?.medianSec ?? null,
          recaptureMedianSec: gameRecaptureMedian,
          anomalyPoints: Math.min(100, Math.round(pts)),
          reasons,
        });
      }
    }
  }

  flaggedCandidates.sort(
    (a, b) =>
      b.anomalyPoints - a.anomalyPoints ||
      (b.playerAccuracy ?? 0) - (a.playerAccuracy ?? 0) ||
      b.endTimeUnix - a.endTimeUnix
  );
  const flaggedGames = flaggedCandidates.slice(0, 5);

  const roboticClockGamesCount = clockEvaluations.filter((x) => x.clock.isRoboticPattern).length;
  const accuracyOutlierGamesCount = accuracyLongGames.filter((x) => x.isOutlier).length;
  const tournamentGames = statsGames.filter((g) => Boolean(g.isTournament));

  const sampleSummary = {
    statsGamesAnalyzed: statsGames.length,
    longGamesAnalyzed: longGames.length,
    accuracyGamesAnalyzed: accuracyLongGames.length,
    clockGamesAnalyzed: clockEvaluations.length,
    roboticClockGamesCount,
    accuracyOutlierGamesCount,
    recaptureMovesAnalyzed: allObviousRecaptureTimes.length,
    tournamentGamesCount: tournamentGames.length,
  };

  const signals: FairPlaySignalItem[] = [];

  if (isOfficiallyBanned) {
    signals.push({
      id: 'official_status',
      label: 'Status Resmi Fair Play Chess.com',
      score: 100,
      weight: 1,
      status: 'critical',
      metricText: 'closed:fair_play_violations',
      explanation:
        'Akun ini telah ditutup secara resmi oleh tim Fair Play Chess.com karena pelanggaran kebijakan Fair Play.',
    });
  }

  // Signal 1: PGN Clock Pacing (Robotic Rhythm)
  let clockScore = 0;
  let clockAvailable = false;
  if (clockEvaluations.length >= 3) {
    clockAvailable = true;
    const roboticRatio = roboticClockGamesCount / clockEvaluations.length;
    const avgCv =
      clockEvaluations.reduce((acc, x) => acc + x.clock.cv, 0) / clockEvaluations.length;
    const avgMedian =
      clockEvaluations.reduce((acc, x) => acc + x.clock.medianSec, 0) / clockEvaluations.length;

    let raw = roboticRatio * 125;
    if (avgMedian >= 2.8 && avgCv < 0.52) {
      raw += (0.52 - avgCv) * 145;
    }
    clockScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'clock_pacing',
      label: 'Pola Waktu Berpikir Middlegame ([%clk])',
      score: clockScore,
      weight: 0.24,
      status: getSignalStatus(clockScore),
      metricText: `CV rata-rata ${round2(avgCv)} · ${roboticClockGamesCount}/${clockEvaluations.length} partai datar`,
      explanation:
        roboticClockGamesCount > 0
          ? `Dari ${clockEvaluations.length} partai Rapid/Blitz panjang (>=20 langkah), ${roboticClockGamesCount} partai menunjukkan ritme waktu sangat seragam (median >=2.8 dtk tanpa langkah cepat rekap, rata-rata CV ${round2(avgCv)}).`
          : `Dari ${clockEvaluations.length} partai Rapid/Blitz panjang bertimestamp, variasi waktu berpikir terlihat alami seperti ritme manusia (rata-rata CV ${round2(avgCv)}, median ${round1(avgMedian)} dtk).`,
      alternativeNote:
        clockScore >= 30
          ? 'Ritme waktu datar juga bisa terjadi pada pemain yang bermain sangat stabil atau terdampak latensi/lag jaringan.'
          : undefined,
    });
  } else {
    signals.push({
      id: 'clock_pacing',
      label: 'Pola Waktu Berpikir Middlegame ([%clk])',
      score: 0,
      weight: 0,
      status: 'unavailable',
      metricText: `${clockEvaluations.length} partai Rapid/Blitz valid`,
      explanation:
        'Membutuhkan minimal 3 partai Rapid/Blitz panjang (>=20 langkah) dengan timestamp [%clk] di PGN.',
    });
  }

  // Signal 2 (Upgrade #2): Obvious Recapture & Forced Response Delay
  let recaptureScore = 0;
  let recaptureAvailable = false;
  if (allObviousRecaptureTimes.length >= 6 && allNormalMiddlegameTimes.length >= 20) {
    recaptureAvailable = true;
    const obviousMedian = round1(computeMedian(allObviousRecaptureTimes));
    const normalMedian = round1(computeMedian(allNormalMiddlegameTimes));
    const ratio = round2(obviousMedian / Math.max(0.8, normalMedian));
    const slowObviousCount = allObviousRecaptureTimes.filter((t) => t >= 3.5).length;
    const slowObviousRate = slowObviousCount / allObviousRecaptureTimes.length;

    let raw = 0;
    // Only flag when obvious recaptures are genuinely slow (>= 3.0s) AND close to normal think time
    if (obviousMedian >= 2.8) {
      raw += (obviousMedian - 2.6) * 16;
      if (ratio >= 0.55) raw += (ratio - 0.55) * 90;
      if (slowObviousRate >= 0.4) raw += (slowObviousRate - 0.35) * 65;
    }
    recaptureScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'recapture_delay',
      label: 'Jeda Rekap Paksa vs Langkah Biasa',
      score: recaptureScore,
      weight: 0.18,
      status: getSignalStatus(recaptureScore),
      metricText: `Rekap ${obviousMedian} dtk vs Biasa ${normalMedian} dtk (${allObviousRecaptureTimes.length} posisi)`,
      explanation:
        recaptureScore >= 40
          ? `Pada ${allObviousRecaptureTimes.length} posisi rekap otomatis/paksa, median waktu ${obviousMedian} dtk (${Math.round(slowObviousRate * 100)}% memakan >=3.5 dtk, rasio ${ratio}x langkah normal). Pola jeda konsisten pada rekap mudah sering muncul saat perpindahan jendela/alt-tab.`
          : `Pada ${allObviousRecaptureTimes.length} posisi rekap otomatis/paksa, pemain merespons cepat (median ${obviousMedian} dtk vs langkah normal ${normalMedian} dtk), selaras dengan refleks manusia.`,
      alternativeNote:
        recaptureScore >= 30
          ? 'Pemain yang sangat berhati-hati menghitung *zwischenzug* (langkah antara) sebelum merekap atau bermain lewat perangkat lambat juga bisa mencatat jeda rekap lebih lama.'
          : undefined,
    });
  } else {
    signals.push({
      id: 'recapture_delay',
      label: 'Jeda Rekap Paksa vs Langkah Biasa',
      score: 0,
      weight: 0,
      status: 'unavailable',
      metricText: `${allObviousRecaptureTimes.length} posisi rekap terdeteksi`,
      explanation:
        'Membutuhkan minimal 6 posisi rekap paksa/otomatis pada partai Rapid/Blitz bertimestamp [%clk].',
    });
  }

  // Signal 3 (Upgrade #1): Opponent-Accuracy-Weighted Accuracy vs Elo
  let accScore = 0;
  let accAvailable = false;
  if (accuracyLongGames.length >= 3) {
    accAvailable = true;
    const totalWeight = accuracyLongGames.reduce((acc, x) => acc + x.oppWeight, 0);
    const weightedExcess =
      accuracyLongGames.reduce((acc, x) => acc + x.excess * x.oppWeight, 0) /
      Math.max(0.1, totalWeight);
    const avgLongAcc =
      accuracyLongGames.reduce((acc, x) => acc + (x.game.playerAccuracy ?? 0), 0) /
      accuracyLongGames.length;
    const weightedOutliers = accuracyLongGames.reduce(
      (acc, x) => acc + (x.isOutlier ? x.oppWeight : 0),
      0
    );
    const weightedExtremes = accuracyLongGames.reduce(
      (acc, x) => acc + (x.isExtreme ? x.oppWeight : 0),
      0
    );
    const outlierRate = weightedOutliers / Math.max(0.1, totalWeight);
    const extremeRate = weightedExtremes / Math.max(0.1, totalWeight);

    const withOppAcc = accuracyLongGames.filter(
      (x) => x.game.opponentAccuracy !== null && x.game.opponentAccuracy !== undefined
    );
    const avgOppAcc =
      withOppAcc.length > 0
        ? round1(
            withOppAcc.reduce((acc, x) => acc + (x.game.opponentAccuracy ?? 0), 0) /
              withOppAcc.length
          )
        : null;

    let raw = 0;
    if (weightedExcess > 3) raw += (weightedExcess - 3) * 3.8;
    raw += outlierRate * 68 + extremeRate * 45;
    if (hasMasterTitle) raw *= 0.65;
    accScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'accuracy_vs_elo',
      label: 'Akurasi Partai Panjang (Terbobot Akurasi Lawan)',
      score: accScore,
      weight: 0.26,
      status: getSignalStatus(accScore),
      metricText: `${round1(avgLongAcc)}%${avgOppAcc !== null ? ` (lawan ${avgOppAcc}%)` : ''} · ${accuracyOutlierGamesCount}/${accuracyLongGames.length} outlier`,
      explanation:
        accuracyOutlierGamesCount > 0
          ? `Pada ${accuracyLongGames.length} partai panjang (>=20 langkah), rata-rata akurasi ${round1(avgLongAcc)}%${avgOppAcc !== null ? ` melawan lawan berakurasi rata-rata ${avgOppAcc}%` : ''}. Partai di mana lawan blunder parah (<58%) otomatis diturunkan bobotnya untuk menekan false positive.`
          : `Pada ${accuracyLongGames.length} partai panjang berakurasi, rata-rata ${round1(avgLongAcc)}% berada dalam rentang wajar kelas rating-nya.`,
      alternativeNote:
        accScore >= 30
          ? 'Akurasi tinggi tetap mungkin dicapai pemain kuat yang sedang naik rating atau pada struktur pembukaan yang sangat dikuasainya.'
          : undefined,
    });
  } else {
    signals.push({
      id: 'accuracy_vs_elo',
      label: 'Akurasi Partai Panjang (Terbobot Akurasi Lawan)',
      score: 0,
      weight: 0,
      status: 'unavailable',
      metricText: `${accuracyLongGames.length} partai panjang berakurasi`,
      explanation:
        'Baru sedikit partai panjang (>=20 langkah) yang memiliki data akurasi. Review beberapa partai lawan secara lokal di Karsa Catur untuk melengkapi sampel.',
    });
  }

  // Signal 4 (Upgrade #3): Self-Baseline Shift & Tournament vs Casual Split
  let shiftScore = 0;
  let shiftAvailable = false;
  const nonTournamentGames = statsGames.filter((g) => !g.isTournament);

  if (tournamentGames.length >= 4 && nonTournamentGames.length >= 8) {
    shiftAvailable = true;
    const tWins = tournamentGames.filter((g) => g.outcome === 'win').length;
    const cWins = nonTournamentGames.filter((g) => g.outcome === 'win').length;
    const tWr = round1((tWins / tournamentGames.length) * 100);
    const cWr = round1((cWins / nonTournamentGames.length) * 100);
    const wrJump = round1(tWr - cWr);

    const tAccs = tournamentGames
      .filter((g) => g.moveCount >= 20 && g.playerAccuracy !== null)
      .map((g) => g.playerAccuracy!);
    const cAccs = nonTournamentGames
      .filter((g) => g.moveCount >= 20 && g.playerAccuracy !== null)
      .map((g) => g.playerAccuracy!);
    const tAvgAcc = tAccs.length >= 2 ? round1(tAccs.reduce((a, b) => a + b, 0) / tAccs.length) : null;
    const cAvgAcc = cAccs.length >= 3 ? round1(cAccs.reduce((a, b) => a + b, 0) / cAccs.length) : null;
    const accJump = tAvgAcc !== null && cAvgAcc !== null ? round1(tAvgAcc - cAvgAcc) : null;

    let raw = 0;
    if (wrJump > 18) raw += (wrJump - 18) * 1.45;
    if (accJump !== null && accJump > 6) raw += (accJump - 6) * 4.5;
    shiftScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'tournament_shift',
      label: 'Pergeseran Performa Turnamen vs Kasual',
      score: shiftScore,
      weight: 0.12,
      status: getSignalStatus(shiftScore),
      metricText: `Turnamen WR ${tWr}% vs Biasa ${cWr}%${accJump !== null ? ` · Acc ${accJump >= 0 ? '+' : ''}${accJump}%` : ''}`,
      explanation: `Membandingkan ${tournamentGames.length} partai turnamen (WR ${tWr}%${tAvgAcc !== null ? `, akurasi ${tAvgAcc}%` : ''}) terhadap baseline ${nonTournamentGames.length} partai non-turnamen akun ini sendiri (WR ${cWr}%${cAvgAcc !== null ? `, akurasi ${cAvgAcc}%` : ''}).`,
      alternativeNote:
        shiftScore >= 30
          ? 'Sebagian pemain memang bermain jauh lebih fokus di turnamen dibanding partai santai, namun lonjakan akurasi ekstrem (>+12%) patut diperiksa.'
          : undefined,
    });
  } else if (statsGames.length >= 24) {
    // Fallback self-baseline: newest 10 games vs older historical baseline (games 11..150)
    shiftAvailable = true;
    const recentSlice = statsGames.slice(0, 10);
    const baseSlice = statsGames.slice(10);
    const rWr = round1((recentSlice.filter((g) => g.outcome === 'win').length / recentSlice.length) * 100);
    const bWr = round1((baseSlice.filter((g) => g.outcome === 'win').length / baseSlice.length) * 100);
    const wrJump = round1(rWr - bWr);

    const rAccs = recentSlice
      .filter((g) => g.moveCount >= 20 && g.playerAccuracy !== null)
      .map((g) => g.playerAccuracy!);
    const bAccs = baseSlice
      .filter((g) => g.moveCount >= 20 && g.playerAccuracy !== null)
      .map((g) => g.playerAccuracy!);
    const rAvgAcc = rAccs.length >= 3 ? round1(rAccs.reduce((a, b) => a + b, 0) / rAccs.length) : null;
    const bAvgAcc = bAccs.length >= 5 ? round1(bAccs.reduce((a, b) => a + b, 0) / bAccs.length) : null;
    const accJump = rAvgAcc !== null && bAvgAcc !== null ? round1(rAvgAcc - bAvgAcc) : null;

    let raw = 0;
    if (wrJump > 22) raw += (wrJump - 22) * 1.3;
    if (accJump !== null && accJump > 7) raw += (accJump - 7) * 4.4;
    shiftScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'tournament_shift',
      label: 'Pergeseran 10 Game Terbaru vs Baseline Diri',
      score: shiftScore,
      weight: 0.12,
      status: getSignalStatus(shiftScore),
      metricText: `10 terbaru WR ${rWr}% vs Baseline ${bWr}%${accJump !== null ? ` · Acc ${accJump >= 0 ? '+' : ''}${accJump}%` : ''}`,
      explanation: `Membandingkan performa 10 partai terakhir terhadap ${baseSlice.length} partai historis akun ini sendiri untuk menangkap lonjakan mendadak pada sesi terbaru.`,
      alternativeNote:
        shiftScore >= 30
          ? 'Lonjakan singkat pada 10 game terakhir juga bisa terjadi saat performa sedang panas (*hot streak*) atau lawan sedang lebih lemah.'
          : undefined,
    });
  } else {
    signals.push({
      id: 'tournament_shift',
      label: 'Pergeseran Performa Turnamen / Baseline Diri',
      score: 0,
      weight: 0,
      status: 'unavailable',
      metricText: `${tournamentGames.length} turnamen · ${statsGames.length} total`,
      explanation:
        'Membutuhkan minimal 4 partai turnamen + 8 kasual, atau minimal 24 total game untuk perbandingan baseline terhadap diri sendiri.',
    });
  }

  // Signal 5: Rating Velocity & Winrate
  const primaryTc = summary.primaryTimeClass;
  const primaryTrend = primaryTc ? summary.trendsByTimeClass[primaryTc] : null;
  let maxPositiveDelta = 0;
  let bestDeltaMode: ChessComTimeClass | null = primaryTc;
  for (const tc of ['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]) {
    const tr = summary.trendsByTimeClass[tc];
    if (tr && tr.gamesCount >= 8 && tr.ratingDelta > maxPositiveDelta) {
      maxPositiveDelta = tr.ratingDelta;
      bestDeltaMode = tc;
    }
  }

  let velRaw = 0;
  if (summary.totalGames >= 10) {
    if (summary.winRate > 64) velRaw += (summary.winRate - 64) * 2.2;
    if (maxPositiveDelta > 120) velRaw += (maxPositiveDelta - 120) * 0.16;
  }
  if (hasMasterTitle) velRaw *= 0.55;
  const velocityScore = Math.round(clamp(velRaw, 0, 100));
  const deltaLabel =
    maxPositiveDelta > 0
      ? `+${maxPositiveDelta} Elo (${(bestDeltaMode ?? 'rapid').toUpperCase()})`
      : primaryTrend
      ? `${primaryTrend.ratingDelta >= 0 ? '+' : ''}${primaryTrend.ratingDelta} Elo`
      : 'Stabil';

  signals.push({
    id: 'rating_velocity',
    label: 'Lonjakan Rating & Rasio Menang',
    score: velocityScore,
    weight: 0.08,
    status: getSignalStatus(velocityScore),
    metricText: `WR ${summary.winRate}% · ${deltaLabel}`,
    explanation: `Dalam ${summary.totalGames} game sampel terakhir, rasio menang ${summary.winRate}% (${summary.wins}M-${summary.draws}S-${summary.losses}K) dengan lonjakan rating terbesar ${deltaLabel}.`,
    alternativeNote:
      velocityScore >= 30
        ? 'Lonjakan Elo & winrate tinggi sangat umum pada pemain OTB/Lichess berpengalaman yang sedang naik rating (climbing).'
        : undefined,
  });

  // Signal 6: Upsets & Streaks
  let upsetRaw = 0;
  if (summary.longestWinStreak >= 7) {
    upsetRaw += (summary.longestWinStreak - 6) * 7.5;
  }
  if (summary.vsHigherRated.games >= 6 && summary.vsHigherRated.winRate > 55) {
    upsetRaw += (summary.vsHigherRated.winRate - 55) * 1.65;
  }
  if (hasMasterTitle) upsetRaw *= 0.6;
  const upsetScore = Math.round(clamp(upsetRaw, 0, 100));

  signals.push({
    id: 'upset_streaks',
    label: 'Win Streak & Upset Lawan Lebih Tinggi',
    score: upsetScore,
    weight: 0.07,
    status: getSignalStatus(upsetScore),
    metricText: `Streak ${summary.longestWinStreak}x · vs +50 Elo: ${
      summary.vsHigherRated.games > 0 ? `${summary.vsHigherRated.winRate}%` : '-'
    }`,
    explanation:
      summary.vsHigherRated.games >= 6
        ? `Rekor menang beruntun maksimal ${summary.longestWinStreak}x dan winrate melawan lawan +50 Elo sebesar ${summary.vsHigherRated.winRate}% (${summary.vsHigherRated.wins}M/${summary.vsHigherRated.games} game).`
        : `Rekor menang beruntun maksimal ${summary.longestWinStreak}x (sampel melawan lawan +50 Elo masih ${summary.vsHigherRated.games} game).`,
  });

  // Signal 7: Account Context (minor weight 0.05)
  const primaryAllTime = primaryTc ? allTimeStats[primaryTc] : null;
  const highRd =
    primaryAllTime?.rd !== null && primaryAllTime?.rd !== undefined && primaryAllTime.rd >= 95;
  const lowLeague = Boolean(
    !profile.league || /^(Wood|Stone|Bronze)$/i.test(profile.league.trim())
  );
  let ctxRaw = 0;
  if (profile.accountAgeDays < 30) ctxRaw += 58;
  else if (profile.accountAgeDays < 90) ctxRaw += 34;
  else if (profile.accountAgeDays < 180) ctxRaw += 15;
  if (lowLeague && (primaryAllTime?.currentRating ?? 0) >= 1400) ctxRaw += 22;
  if (highRd) ctxRaw += 18;
  if (hasMasterTitle) ctxRaw = 0;
  const contextScore = Math.round(clamp(ctxRaw, 0, 100));

  signals.push({
    id: 'account_context',
    label: 'Konteks Usia Akun, Liga & RD',
    score: contextScore,
    weight: 0.05,
    status: getSignalStatus(contextScore),
    metricText: `${profile.accountAgeLabel} · Liga ${profile.league ?? '-'}`,
    explanation: `Akun berusia ${profile.accountAgeLabel} (${profile.accountAgeDays} hari), liga ${profile.league ?? 'belum aktif'}${
      primaryAllTime?.rd ? `, RD ${primaryAllTime.rd}` : ''
    }. Bobot dijaga kecil (5%) agar akun baru pemain jujur tidak kena false positive.`,
  });

  if (isOfficiallyBanned) {
    return {
      anomalyIndex: 100,
      level: 'official_ban',
      levelLabel: 'Ditutup Resmi (Fair Play)',
      confidence: 'high',
      confidenceLabel: 'Terkonfirmasi Resmi Chess.com',
      isOfficiallyBannedForFairPlay: true,
      sampleSummary,
      signals,
      flaggedGames,
      headlineSummary:
        'Akun ini sudah ditutup secara resmi oleh tim Fair Play Chess.com karena pelanggaran Fair Play (bukan estimasi lokal).',
      disclaimer: FAIR_PLAY_DISCLAIMER,
    };
  }

  if (statsGames.length < 6 || (!clockAvailable && !accAvailable)) {
    return {
      anomalyIndex: null,
      level: 'insufficient_data',
      levelLabel: 'Data Belum Cukup',
      confidence: 'low',
      confidenceLabel: 'Sampel Terbatas',
      isOfficiallyBannedForFairPlay: false,
      sampleSummary,
      signals,
      flaggedGames,
      headlineSummary:
        'Sampel partai Rapid/Blitz bertimestamp ([%clk]) maupun partai panjang berakurasi belum cukup untuk menghitung indeks anomali secara adil.',
      disclaimer: FAIR_PLAY_DISCLAIMER,
    };
  }

  let weightSum = 0;
  let weightedTotal = 0;
  for (const sig of signals) {
    if (sig.status === 'unavailable' || sig.weight <= 0) continue;
    weightSum += sig.weight;
    weightedTotal += sig.score * sig.weight;
  }

  let anomalyIndex = weightSum > 0 ? Math.round(weightedTotal / weightSum) : 0;

  // Anti-False-Positive Climbing Protection:
  // If NONE of the core behavioral signals (clock pacing, recapture delay, accuracy vs Elo, or sharp self-baseline shift)
  // show elevation, cap total index at 44 (Pantauan Ringan)!
  const hasCoreBehavioralAnomaly =
    (clockAvailable && clockScore >= 35) ||
    (recaptureAvailable && recaptureScore >= 40) ||
    (accAvailable && accScore >= 35) ||
    (shiftAvailable && shiftScore >= 55);
  if (!hasCoreBehavioralAnomaly && anomalyIndex > 44) {
    anomalyIndex = 44;
  }

  // Synergy boosts when multiple independent behavioral signals align
  const highBehavioralCount = [
    clockAvailable && clockScore >= 55,
    recaptureAvailable && recaptureScore >= 55,
    accAvailable && accScore >= 55,
    shiftAvailable && shiftScore >= 55,
  ].filter(Boolean).length;

  if (highBehavioralCount >= 2) {
    anomalyIndex = Math.min(100, anomalyIndex + 10 + (highBehavioralCount - 2) * 5);
  }

  anomalyIndex = clamp(anomalyIndex, 0, 100);
  const { level, label: levelLabel } = classifyAnomalyLevel(anomalyIndex);

  let confidence: FairPlayDataConfidence = 'low';
  let confidenceLabel = 'Keyakinan Sampel Rendah';
  if (clockEvaluations.length >= 10 && accuracyLongGames.length >= 8 && recaptureAvailable) {
    confidence = 'high';
    confidenceLabel = 'Sampel Kuat ([%clk] + Rekap + Akurasi)';
  } else if (clockEvaluations.length >= 8 && accuracyLongGames.length >= 6) {
    confidence = 'high';
    confidenceLabel = 'Sampel Kuat ([%clk] + Akurasi)';
  } else if (clockEvaluations.length >= 5 || accuracyLongGames.length >= 5) {
    confidence = 'medium';
    confidenceLabel = 'Sampel Menengah';
  }

  let headlineSummary: string;
  if (level === 'high') {
    headlineSummary = `Terdeteksi beberapa sinyal anomali statistik kuat (indeks ${anomalyIndex}/100), termasuk kombinasi akurasi partai panjang, ritme waktu/rekap, atau lonjakan mendadak. Jalankan Deep Fair-Play Scan atau periksa manual partai yang ditandai sebelum menarik kesimpulan.`;
  } else if (level === 'moderate') {
    headlineSummary = `Terdeteksi anomali statistik tingkat sedang (indeks ${anomalyIndex}/100). Gunakan tombol Deep Fair-Play Scan (Stockfish) atau Review Partai di bawah untuk menguji ketepatan langkah kritisnya.`;
  } else if (level === 'watch') {
    headlineSummary = `Terdapat beberapa angka di atas rata-rata (indeks ${anomalyIndex}/100), namun masih sangat mungkin merupakan pola pemain kuat yang sedang naik rating (climbing) atau tren positif biasa.`;
  } else {
    headlineSummary = `Pola akurasi, ritme waktu berpikir, jeda rekap paksa, dan konsistensi baseline akun ini berada dalam rentang wajar (indeks ${anomalyIndex}/100).`;
  }

  return {
    anomalyIndex,
    level,
    levelLabel,
    confidence,
    confidenceLabel,
    isOfficiallyBannedForFairPlay: false,
    sampleSummary,
    signals,
    flaggedGames,
    headlineSummary,
    disclaimer: FAIR_PLAY_DISCLAIMER,
  };
}
