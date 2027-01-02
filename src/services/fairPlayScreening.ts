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

const FAIR_PLAY_DISCLAIMER =
  'Indeks ini adalah alat screening anomali statistik dari data publik Chess.com (bukan probabilitas matematis pasti dan bukan bukti kecurangan). Skor tinggi juga bisa muncul pada pemain OTB/Lichess berpengalaman yang baru membangun rating, dan tidak memiliki akses ke telemetri server Fair Play Chess.com.';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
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

function parseTimeControl(tc: string): { baseSec: number; incSec: number } | null {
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
 * Extracts middlegame think-time uniformity statistics from Chess.com PGN `[%clk H:MM:SS.d]` tags.
 * Only evaluates Rapid/Blitz games (>= 180s base) with >= 12 non-time-trouble middlegame moves
 * to avoid opening-book premoves and endgame time-scramble distortions.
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

  const clkRegex = /\[%clk\s+(\d+:\d{2}:\d{2}(?:\.\d+)?)\]/g;
  const allClocks: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = clkRegex.exec(pgn)) !== null) {
    const sec = parseClockTokenToSec(match[1]);
    if (sec !== null) allClocks.push(sec);
  }

  if (allClocks.length < 36) return null; // need >= 18 full moves with clocks

  const colorParity = playerColor === 'w' ? 0 : 1;
  const playerClocks: { moveNumber: number; remainingSec: number }[] = [];
  for (let plyIdx = colorParity; plyIdx < allClocks.length; plyIdx += 2) {
    playerClocks.push({
      moveNumber: Math.floor(plyIdx / 2) + 1,
      remainingSec: allClocks[plyIdx],
    });
  }

  if (playerClocks.length < 18) return null;

  const timeTroubleFloor = Math.min(45, tc.baseSec * 0.15);
  const maxSaneThink = Math.max(180, tc.baseSec * 0.45);
  const thinkTimes: number[] = [];

  for (let i = 1; i < playerClocks.length; i++) {
    const prev = playerClocks[i - 1];
    const cur = playerClocks[i];
    // Exclude opening book clicks (moves 1..6) and endgame time-trouble
    if (cur.moveNumber < 7) continue;
    if (cur.remainingSec < timeTroubleFloor) continue;

    const delta = prev.remainingSec - cur.remainingSec + tc.incSec;
    if (delta <= 0.05 || delta > maxSaneThink) continue;
    thinkTimes.push(delta);
  }

  if (thinkTimes.length < 12) return null;

  const sorted = [...thinkTimes].sort((a, b) => a - b);
  const n = sorted.length;
  const medianSec =
    n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  const meanSec = thinkTimes.reduce((acc, v) => acc + v, 0) / n;
  const variance =
    thinkTimes.reduce((acc, v) => acc + Math.pow(v - meanSec, 2), 0) / n;
  const stdDevSec = Math.sqrt(variance);
  const cv = stdDevSec / Math.max(0.5, meanSec);
  const minMoveSec = sorted[0];

  const loBand = medianSec * 0.55;
  const hiBand = medianSec * 1.55;
  const inBand = thinkTimes.filter((t) => t >= loBand && t <= hiBand).length;
  const narrowBandRatio = inBand / n;

  // Classic "robotic pacing" signature: consistent multi-second think time (median >= 2.8s),
  // almost no instant recaptures (min >= 1.1s), and unusually flat variance across 12+ middlegame moves.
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
 * Typical Chess.com CAPS2 accuracy expectation and outlier thresholds on LONG games (>= 20 moves)
 * calibrated by rating bracket & official title so masters/strong players do not trigger false positives.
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
 * Computes an honest, transparent Fair-Play Statistical Anomaly Screening report
 * from Chess.com public profile, 150-game sample, accuracy records, and PGN `[%clk]` timestamps.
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

  // Per-game evaluation across the 150-game stats sample
  const longGames = statsGames.filter((g) => g.moveCount >= 20);
  const accuracyLongGames: {
    game: ScoutedGame;
    excess: number;
    isOutlier: boolean;
    isExtreme: boolean;
  }[] = [];
  const clockEvaluations: {
    game: ScoutedGame;
    clock: GameClockPacingMetrics;
  }[] = [];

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

    let accInfo: { excess: number; isOutlier: boolean; isExtreme: boolean } | null = null;
    if (isLong && g.playerAccuracy !== null) {
      const refRating = g.playerRating > 0 ? g.playerRating : allTimeStats[g.timeClass]?.currentRating ?? 1200;
      const bench = getExpectedLongGameAccuracy(refRating, profile.title);
      accInfo = {
        excess: round1(g.playerAccuracy - bench.expected),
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
        if (accInfo.isExtreme) {
          pts += 52;
          reasons.push(
            `Akurasi sangat tinggi ${g.playerAccuracy}% pada partai panjang ${g.moveCount} langkah (Elo ${g.playerRating || '-'})`
          );
        } else if (accInfo.isOutlier) {
          pts += 34;
          reasons.push(
            `Akurasi di atas tipikal kelas rating (${g.playerAccuracy}% · ${g.moveCount} langkah)`
          );
        } else if (accInfo.excess >= 12) {
          pts += 16;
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
          middlegameClockCv: clock?.cv ?? null,
          middlegameMedianSec: clock?.medianSec ?? null,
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
  const accuracyExtremeGamesCount = accuracyLongGames.filter((x) => x.isExtreme).length;

  const sampleSummary = {
    statsGamesAnalyzed: statsGames.length,
    longGamesAnalyzed: longGames.length,
    accuracyGamesAnalyzed: accuracyLongGames.length,
    clockGamesAnalyzed: clockEvaluations.length,
    roboticClockGamesCount,
    accuracyOutlierGamesCount,
  };

  // Build individual transparent signals
  const signals: FairPlaySignalItem[] = [];

  // Signal 0 (if officially banned)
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

    let raw = 0;
    raw += roboticRatio * 125; // 50% robotic games -> 62.5 pts; 80% -> 100 pts
    if (avgMedian >= 2.8 && avgCv < 0.52) {
      raw += (0.52 - avgCv) * 145;
    }
    clockScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'clock_pacing',
      label: 'Pola Waktu Berpikir Middlegame ([%clk])',
      score: clockScore,
      weight: 0.32,
      status: getSignalStatus(clockScore),
      metricText: `CV rata-rata ${round2(avgCv)} · ${roboticClockGamesCount}/${clockEvaluations.length} partai datar`,
      explanation:
        roboticClockGamesCount > 0
          ? `Dari ${clockEvaluations.length} partai Rapid/Blitz panjang (>=20 langkah) bertimestamp, ${roboticClockGamesCount} partai menunjukkan ritme waktu sangat seragam (median >=2.8 dtk tanpa langkah cepat rekap, rata-rata CV ${round2(avgCv)}).`
          : `Dari ${clockEvaluations.length} partai Rapid/Blitz panjang bertimestamp, variasi waktu berpikir terlihat alami seperti ritme manusia (rata-rata CV ${round2(avgCv)}, median ${round1(avgMedian)} dtk).`,
      alternativeNote:
        clockScore >= 30
          ? 'Ritme waktu datar juga bisa terjadi pada pemain yang memang bermain sangat disiplin/stabil, atau terpengaruh koneksi/lag berulang.'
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
        'Membutuhkan minimal 3 partai Rapid/Blitz panjang (>=20 langkah) dengan timestamp [%clk] di PGN. Partai Bullet dan Daily dikecualikan agar tidak bias.',
    });
  }

  // Signal 2: Accuracy vs Elo Expectation on Long Games
  let accScore = 0;
  let accAvailable = false;
  if (accuracyLongGames.length >= 3) {
    accAvailable = true;
    const avgExcess =
      accuracyLongGames.reduce((acc, x) => acc + x.excess, 0) / accuracyLongGames.length;
    const avgLongAcc =
      accuracyLongGames.reduce((acc, x) => acc + (x.game.playerAccuracy ?? 0), 0) /
      accuracyLongGames.length;
    const outlierRate = accuracyOutlierGamesCount / accuracyLongGames.length;
    const extremeRate = accuracyExtremeGamesCount / accuracyLongGames.length;

    let raw = 0;
    if (avgExcess > 3) raw += (avgExcess - 3) * 3.8;
    raw += outlierRate * 68 + extremeRate * 45;
    if (hasMasterTitle) raw *= 0.65;
    accScore = Math.round(clamp(raw, 0, 100));

    signals.push({
      id: 'accuracy_vs_elo',
      label: 'Akurasi Partai Panjang vs Kelas Elo',
      score: accScore,
      weight: 0.32,
      status: getSignalStatus(accScore),
      metricText: `${round1(avgLongAcc)}% rata-rata · ${accuracyOutlierGamesCount}/${accuracyLongGames.length} outlier`,
      explanation:
        accuracyOutlierGamesCount > 0
          ? `Pada ${accuracyLongGames.length} partai panjang (>=20 langkah) yang memiliki data akurasi, rata-rata akurasi ${round1(avgLongAcc)}% (${avgExcess >= 0 ? '+' : ''}${round1(avgExcess)} poin dibanding ekspektasi rating), dengan ${accuracyOutlierGamesCount} partai outlier dan ${accuracyExtremeGamesCount} ekstrem.`
          : `Pada ${accuracyLongGames.length} partai panjang berakurasi, rata-rata ${round1(avgLongAcc)}% berada dalam rentang wajar kelas rating-nya.`,
      alternativeNote:
        accScore >= 30
          ? 'Akurasi tinggi juga wajar jika lawan sering blunder besar di middlegame atau pemain kuat sedang naik rating.'
          : undefined,
    });
  } else {
    signals.push({
      id: 'accuracy_vs_elo',
      label: 'Akurasi Partai Panjang vs Kelas Elo',
      score: 0,
      weight: 0,
      status: 'unavailable',
      metricText: `${accuracyLongGames.length} partai panjang berakurasi`,
      explanation:
        'Baru sedikit partai panjang (>=20 langkah) yang memiliki data akurasi. Review beberapa partai lawan secara lokal di Karsa Catur untuk melengkapi sampel ini.',
    });
  }

  // Signal 3: Rating Velocity & Winrate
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
    weight: 0.15,
    status: getSignalStatus(velocityScore),
    metricText: `WR ${summary.winRate}% · ${deltaLabel}`,
    explanation: `Dalam ${summary.totalGames} game sampel terakhir, rasio menang tercatat ${summary.winRate}% (${summary.wins}M-${summary.draws}S-${summary.losses}K) dengan lonjakan rating terbesar ${deltaLabel}.`,
    alternativeNote:
      velocityScore >= 30
        ? 'Lonjakan Elo & winrate tinggi sangat umum pada pemain OTB/Lichess berpengalaman yang baru membangun rating (climbing) dan bukan bukti engine sendirian.'
        : undefined,
  });

  // Signal 4: Upsets & Streaks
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
    weight: 0.12,
    status: getSignalStatus(upsetScore),
    metricText: `Streak ${summary.longestWinStreak}x · vs +50 Elo: ${
      summary.vsHigherRated.games > 0 ? `${summary.vsHigherRated.winRate}%` : '-'
    }`,
    explanation:
      summary.vsHigherRated.games >= 6
        ? `Rekor menang beruntun maksimal ${summary.longestWinStreak}x dan winrate melawan lawan +50 Elo lebih tinggi sebesar ${summary.vsHigherRated.winRate}% (${summary.vsHigherRated.wins}M/${summary.vsHigherRated.games} game).`
        : `Rekor menang beruntun maksimal ${summary.longestWinStreak}x (sampel melawan lawan +50 Elo masih ${summary.vsHigherRated.games} game).`,
  });

  // Signal 5: Account Age, League & RD (Strictly contextual minor weight!)
  const primaryAllTime = primaryTc ? allTimeStats[primaryTc] : null;
  const highRd = primaryAllTime?.rd !== null && primaryAllTime?.rd !== undefined && primaryAllTime.rd >= 95;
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
    weight: 0.09,
    status: getSignalStatus(contextScore),
    metricText: `${profile.accountAgeLabel} · Liga ${profile.league ?? '-'}`,
    explanation: `Akun berusia ${profile.accountAgeLabel} (${profile.accountAgeDays} hari), liga ${profile.league ?? 'belum aktif'}${
      primaryAllTime?.rd ? `, RD ${primaryAllTime.rd}` : ''
    }. Bobot konteks dijaga kecil agar akun baru milik pemain jujur tidak terkena false positive.`,
  });

  // Override 1: Officially banned for fair play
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

  // Override 2: Insufficient data guard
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

  // Weighted average over active signals
  let weightSum = 0;
  let weightedTotal = 0;
  for (const sig of signals) {
    if (sig.status === 'unavailable' || sig.weight <= 0) continue;
    weightSum += sig.weight;
    weightedTotal += sig.score * sig.weight;
  }

  let anomalyIndex = weightSum > 0 ? Math.round(weightedTotal / weightSum) : 0;

  // Anti-False-Positive Climbing Protection:
  // If NEITHER clock pacing NOR accuracy-vs-Elo shows elevated anomaly (< 35),
  // cap overall index at 44 so a legitimate strong player climbing on a new account is never flagged High/Moderate!
  const hasCoreBehavioralAnomaly =
    (clockAvailable && clockScore >= 35) || (accAvailable && accScore >= 35);
  if (!hasCoreBehavioralAnomaly && anomalyIndex > 44) {
    anomalyIndex = 44;
  }

  // Synergy boost when BOTH robotic clock pacing AND extreme accuracy-vs-Elo fire together
  if (clockAvailable && accAvailable && clockScore >= 55 && accScore >= 55) {
    anomalyIndex = Math.min(100, anomalyIndex + 10);
  }

  anomalyIndex = clamp(anomalyIndex, 0, 100);
  const { level, label: levelLabel } = classifyAnomalyLevel(anomalyIndex);

  let confidence: FairPlayDataConfidence = 'low';
  let confidenceLabel = 'Keyakinan Sampel Rendah';
  if (clockEvaluations.length >= 10 && accuracyLongGames.length >= 8) {
    confidence = 'high';
    confidenceLabel = 'Sampel Kuat ([%clk] + Akurasi)';
  } else if (clockEvaluations.length >= 5 || accuracyLongGames.length >= 5) {
    confidence = 'medium';
    confidenceLabel = 'Sampel Menengah';
  }

  let headlineSummary: string;
  if (level === 'high') {
    headlineSummary = `Terdeteksi beberapa sinyal anomali statistik kuat (indeks ${anomalyIndex}/100), terutama pada kombinasi akurasi partai panjang dan/atau keseragaman waktu berpikir. Periksa manual partai yang ditandai sebelum menarik kesimpulan.`;
  } else if (level === 'moderate') {
    headlineSummary = `Terdeteksi anomali statistik tingkat sedang (indeks ${anomalyIndex}/100). Disarankan meninjau partai unggulan di bawah via Review Stockfish D14 untuk melihat kualitas langkah secara langsung.`;
  } else if (level === 'watch') {
    headlineSummary = `Terdapat beberapa angka di atas rata-rata (indeks ${anomalyIndex}/100), namun masih sangat mungkin merupakan pola pemain kuat yang sedang naik rating (climbing) atau tren positif biasa.`;
  } else {
    headlineSummary = `Pola akurasi, ritme waktu berpikir, dan tren rating akun ini berada dalam rentang wajar (indeks ${anomalyIndex}/100). Tidak ditemukan indikasi anomali statistik menonjol.`;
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
