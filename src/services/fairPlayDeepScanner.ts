import { Chess } from 'chess.js';
import { isMoveInOpeningBook } from '../data/openings';
import type { PieceType } from '../types/chess';
import type {
  DeepFairPlayGameAudit,
  DeepFairPlayMovePoint,
  DeepFairPlayScanResult,
  ScoutedGame,
  ScoutingReport,
} from '../types/scouting';
import { scoreToSideCp, scoreToSideWinPct } from '../utils/chessHelpers';
import { ensureScoutedGamePgn } from './chessComScouting';
import { extractPerPlyThinkTimesFromPgn } from './fairPlayScreening';
import { stockfishService } from './stockfishEngine';

export interface DeepFairPlayScanProgress {
  gameIndex: number;
  totalGames: number;
  currentOpponent: string;
  movesDoneInGame: number;
  totalMovesInGame: number;
  statusMessage: string;
}

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

/**
 * Benchmarks specifically calibrated for a player's TOP 4 cherry-picked games out of 150
 * (compensates for extreme-value selection bias so a clean player's 4 best wins do not false-positive).
 */
export function getExpectedEngineBenchmarks(
  rating: number,
  title: string | null
): { expectedTopGamesAcpl: number; expectedTop1: number; expectedCriticalTop1: number } {
  const hasMasterTitle = Boolean(
    title && /^(GM|IM|FM|WGM|WIM|NM|CM|WFM|WCM)$/i.test(title.trim())
  );
  if (hasMasterTitle || rating >= 2400) {
    return { expectedTopGamesAcpl: 15, expectedTop1: 70, expectedCriticalTop1: 64 };
  }
  if (rating >= 2100) {
    return { expectedTopGamesAcpl: 19, expectedTop1: 65, expectedCriticalTop1: 58 };
  }
  if (rating >= 1800) {
    return { expectedTopGamesAcpl: 24, expectedTop1: 60, expectedCriticalTop1: 52 };
  }
  if (rating >= 1500) {
    return { expectedTopGamesAcpl: 29, expectedTop1: 55, expectedCriticalTop1: 46 };
  }
  if (rating >= 1200) {
    return { expectedTopGamesAcpl: 36, expectedTop1: 50, expectedCriticalTop1: 40 };
  }
  if (rating >= 800) {
    return { expectedTopGamesAcpl: 46, expectedTop1: 46, expectedCriticalTop1: 35 };
  }
  return { expectedTopGamesAcpl: 58, expectedTop1: 42, expectedCriticalTop1: 30 };
}

/**
 * Checks whether the engine's top-1 UCI move in `fenBefore` is a trivial/obvious capture
 * (either immediate recapture on `prevOppCaptureSquare` OR grabbing a strictly higher-value piece).
 */
function isTrivialObviousBestMove(
  fenBefore: string,
  top1Uci: string | null,
  prevOppCaptureSquare: string | null
): boolean {
  if (!top1Uci || top1Uci.length < 4) return false;
  const from = top1Uci.slice(0, 2);
  const to = top1Uci.slice(2, 4);
  if (prevOppCaptureSquare && to === prevOppCaptureSquare) {
    return true;
  }
  try {
    const board = new Chess(fenBefore);
    const mover = board.get(from as Parameters<Chess['get']>[0]);
    const target = board.get(to as Parameters<Chess['get']>[0]);
    if (mover && target) {
      const mVal = PIECE_VALUES[mover.type as PieceType] ?? 0;
      const tVal = PIECE_VALUES[target.type as PieceType] ?? 0;
      // Capturing a strictly more valuable piece (e.g. Pawn/Knight takes hanging Rook/Queen) is trivially obvious
      if (tVal >= 3 && tVal > mVal) return true;
    }
  } catch {
    // ignore
  }
  return false;
}

/**
 * Pure aggregator converting per-game Stockfish audits into a cherry-pick-calibrated
 * Deep Fair-Play summary with Bayesian small-sample shrinkage on critical positions.
 */
export function summarizeDeepFairPlayAudits(params: {
  gameAudits: DeepFairPlayGameAudit[];
  playerRating: number;
  title: string | null;
}): DeepFairPlayScanResult {
  const { gameAudits, playerRating, title } = params;
  const allPoints = gameAudits.flatMap((g) => g.movePoints);
  const totalMoves = allPoints.length;

  if (gameAudits.length === 0 || totalMoves === 0) {
    return {
      gamesScanned: 0,
      totalMovesAnalyzed: 0,
      overallAcpl: 0,
      overallTop1Rate: 0,
      overallTop2Rate: 0,
      criticalMovesTotal: 0,
      criticalTop1Rate: null,
      criticalTop2Rate: null,
      comebackShiftGamesCount: 0,
      pauseSpikeHitsTotal: 0,
      deepAnomalyScore: 0,
      deepLevel: 'normal',
      deepLevelLabel: 'Data Kosong',
      summaryText: 'Tidak ada langkah non-buku yang berhasil dianalisis.',
      gameAudits: [],
    };
  }

  const overallAcpl = round1(
    allPoints.reduce((acc, p) => acc + p.cpLoss, 0) / totalMoves
  );
  const overallTop1Rate = round1(
    (allPoints.filter((p) => p.matchedTop1).length / totalMoves) * 100
  );
  const overallTop2Rate = round1(
    (allPoints.filter((p) => p.matchedTop2).length / totalMoves) * 100
  );

  const criticalPoints = allPoints.filter((p) => p.isCriticalPosition);
  const criticalMovesTotal = criticalPoints.length;
  const criticalTop1Hits = criticalPoints.filter((p) => p.matchedTop1).length;
  const criticalTop1Rate =
    criticalMovesTotal >= 3
      ? round1((criticalTop1Hits / criticalMovesTotal) * 100)
      : null;
  const criticalTop2Rate =
    criticalMovesTotal >= 3
      ? round1((criticalPoints.filter((p) => p.matchedTop2).length / criticalMovesTotal) * 100)
      : null;

  const comebackShiftGamesCount = gameAudits.filter((g) => g.comebackShiftDetected).length;
  const pauseSpikeHitsTotal = gameAudits.reduce(
    (acc, g) => acc + g.pauseBeforeCriticalTopCount,
    0
  );

  const bench = getExpectedEngineBenchmarks(playerRating, title);
  const hasMasterTitle = Boolean(
    title && /^(GM|IM|FM|WGM|WIM|NM|CM|WFM|WCM)$/i.test(title.trim())
  );

  let rawScore = 0;

  // 1. ACPL vs top-4 cherry-picked expectation (only fires when noticeably cleaner than even best-4 baseline!)
  const acplRatio = overallAcpl / Math.max(12, bench.expectedTopGamesAcpl);
  if (acplRatio < 0.85) {
    rawScore += (0.85 - acplRatio) * 95;
  }

  // 2. Overall Top-1 Match Rate excess above top-4 expectation (+6% buffer)
  const top1Excess = overallTop1Rate - bench.expectedTop1;
  if (top1Excess > 6) {
    rawScore += (top1Excess - 6) * 1.15;
  }

  // 3. Non-Trivial Critical-Position Top-1 Match Rate with Bayesian shrinkage (priorWeight = 6)
  // Prevents small samples (e.g. 5/5 or 7/7 lucky tactics) from exploding into a false positive!
  if (criticalMovesTotal >= 4) {
    const priorWeight = 6;
    const expectedFrac = bench.expectedCriticalTop1 / 100;
    const shrunkCritPct =
      ((criticalTop1Hits + priorWeight * expectedFrac) / (criticalMovesTotal + priorWeight)) *
      100;
    const shrunkExcess = shrunkCritPct - bench.expectedCriticalTop1;
    if (shrunkExcess > 8) {
      rawScore += Math.min(36, (shrunkExcess - 8) * 1.35);
    }
  }

  // 4. Comeback "Engine Turn-On" Shift (suddenly dropping to <= 22 ACPL while down >= 2.2 pawns)
  if (comebackShiftGamesCount > 0) {
    rawScore += Math.min(32, comebackShiftGamesCount * 18);
  }

  // 5. Pause-before-critical-top1 spikes (long pause >=10s right before nailing non-trivial #1 move)
  if (pauseSpikeHitsTotal >= 2) {
    rawScore += Math.min(20, (pauseSpikeHitsTotal - 1) * 7);
  }

  if (hasMasterTitle) rawScore *= 0.65;
  const deepAnomalyScore = Math.round(clamp(rawScore, 0, 100));

  const deepLevel: DeepFairPlayScanResult['deepLevel'] =
    deepAnomalyScore >= 70
      ? 'high'
      : deepAnomalyScore >= 50
      ? 'moderate'
      : deepAnomalyScore >= 30
      ? 'watch'
      : 'normal';

  const deepLevelLabel =
    deepLevel === 'high'
      ? 'Anomali Engine Tinggi'
      : deepLevel === 'moderate'
      ? 'Anomali Engine Sedang'
      : deepLevel === 'watch'
      ? 'Pantauan Ringan'
      : 'Wajar Sesuai Elo';

  const parts: string[] = [
    `Rata-rata kehilangan evaluasi (ACPL) ${overallAcpl} cp pada 4 partai teratas (patokan partai terbaik kelas rating ~${bench.expectedTopGamesAcpl} cp) dengan kecocokan Top-1 ${overallTop1Rate}% dan Top-2 ${overallTop2Rate}%.`,
  ];
  if (criticalTop1Rate !== null) {
    parts.push(
      `Pada ${criticalMovesTotal} posisi kritis non-rekap (selisih #1 vs #2 >= 1.5 pion), kecocokan langkah terbaik ${criticalTop1Rate}% Top-1 (${criticalTop2Rate}% Top-2).`
    );
  }
  if (comebackShiftGamesCount > 0) {
    parts.push(
      `Terdeteksi pola "Comeback Shift" pada ${comebackShiftGamesCount} partai (presisi melonjak tajam tepat saat tertinggal >= 2.2 pion).`
    );
  }
  if (pauseSpikeHitsTotal > 0) {
    parts.push(
      `Tercatat ${pauseSpikeHitsTotal} kali jeda berpikir panjang (>=10 dtk & >=1.8x median) tepat sebelum menemukan langkah Top-1 kritis.`
    );
  }

  return {
    gamesScanned: gameAudits.length,
    totalMovesAnalyzed: totalMoves,
    overallAcpl,
    overallTop1Rate,
    overallTop2Rate,
    criticalMovesTotal,
    criticalTop1Rate,
    criticalTop2Rate,
    comebackShiftGamesCount,
    pauseSpikeHitsTotal,
    deepAnomalyScore,
    deepLevel,
    deepLevelLabel,
    summaryText: parts.join(' '),
    gameAudits,
  };
}

/**
 * Selects up to `maxGames` highest-priority games from the scouting report for Deep Stockfish Audit.
 */
export function selectTargetGamesForDeepFairPlayScan(
  report: ScoutingReport,
  maxGames = 4
): ScoutedGame[] {
  const byId = new Map(report.last30Days.games.map((g) => [g.id, g]));
  const picked: ScoutedGame[] = [];
  const seen = new Set<string>();

  for (const fg of report.fairPlay?.flaggedGames ?? []) {
    const found = byId.get(fg.gameId);
    if (found && !seen.has(found.id)) {
      picked.push(found);
      seen.add(found.id);
      if (picked.length >= maxGames) return picked;
    }
  }

  const fallbackPool = report.last30Days.games
    .filter((g) => !seen.has(g.id) && g.moveCount >= 20 && g.outcome !== 'loss')
    .sort((a, b) => {
      const aRb = a.timeClass === 'rapid' || a.timeClass === 'blitz' ? 1 : 0;
      const bRb = b.timeClass === 'rapid' || b.timeClass === 'blitz' ? 1 : 0;
      if (aRb !== bRb) return bRb - aRb;
      return (b.playerAccuracy ?? 0) - (a.playerAccuracy ?? 0) || b.endTimeUnix - a.endTimeUnix;
    });

  for (const g of fallbackPool) {
    picked.push(g);
    if (picked.length >= maxGames) break;
  }

  return picked;
}

/**
 * On-demand Deep Fair-Play Stockfish WASM Scanner:
 * Evaluates non-book player moves at MultiPV 2 Depth 12 across up to 4 priority games,
 * excluding trivial recaptures from critical-position counting and correlating think times vs CP loss.
 */
export async function runDeepFairPlayStockfishScan(params: {
  report: ScoutingReport;
  maxGames?: number;
  depth?: number;
  signal?: AbortSignal;
  onProgress?: (progress: DeepFairPlayScanProgress) => void;
}): Promise<DeepFairPlayScanResult> {
  const { report, maxGames = 4, depth = 12, signal, onProgress } = params;
  const targets = selectTargetGamesForDeepFairPlayScan(report, maxGames);

  if (targets.length === 0) {
    throw new Error(
      'Tidak ditemukan partai panjang (>=20 langkah) untuk diaudit oleh Deep Fair-Play Scan.'
    );
  }

  const gameAudits: DeepFairPlayGameAudit[] = [];
  let ratingSum = 0;
  let ratingCount = 0;

  for (let gi = 0; gi < targets.length; gi++) {
    if (signal?.aborted) throw new Error('DEEP_SCAN_ABORTED');
    const game = targets[gi];

    onProgress?.({
      gameIndex: gi,
      totalGames: targets.length,
      currentOpponent: game.opponentUsername,
      movesDoneInGame: 0,
      totalMovesInGame: Math.max(1, game.moveCount),
      statusMessage: `Mengambil PGN partai ${gi + 1}/${targets.length} (vs ${game.opponentUsername})...`,
    });

    let pgn: string;
    try {
      pgn = await ensureScoutedGamePgn(game, report.profile.username);
    } catch {
      continue;
    }
    if (signal?.aborted) throw new Error('DEEP_SCAN_ABORTED');

    const cleanedPgn = pgn
      .replace(/\r\n/g, '\n')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\$\d+/g, ' ')
      .trim();

    const parser = new Chess();
    try {
      parser.loadPgn(cleanedPgn);
    } catch {
      continue;
    }

    const headers = parser.getHeaders();
    const startFen = headers.FEN && headers.SetUp === '1' ? headers.FEN : undefined;
    const isStandardStart = !startFen;
    const verbose = parser.history({ verbose: true });
    if (verbose.length < 16) continue;

    const plyThinkMap = extractPerPlyThinkTimesFromPgn(
      pgn,
      game.playerColor,
      game.timeControl
    );

    const replay = startFen ? new Chess(startFen) : new Chess();
    const sanHistory: string[] = [];

    interface CandidatePly {
      ply: number;
      moveNumber: number;
      san: string;
      uci: string;
      fenBefore: string;
      fenAfter: string;
      legalCount: number;
      prevOppCaptureSquare: string | null;
      thinkSec: number | null;
      isCheckmate: boolean;
    }
    const candidates: CandidatePly[] = [];
    let prevOppCaptureSquare: string | null = null;

    for (let i = 0; i < verbose.length; i++) {
      const vm = verbose[i];
      const fenBefore = replay.fen();
      const legalCount = replay.moves().length;
      const moved = replay.move({
        from: vm.from,
        to: vm.to,
        promotion: vm.promotion,
      });
      if (!moved) break;

      const fenAfter = replay.fen();
      const ply = i + 1;
      const moveNumber = Math.ceil(ply / 2);
      sanHistory.push(moved.san);

      if (moved.color === game.playerColor) {
        const inBook = isStandardStart && ply <= 16 && isMoveInOpeningBook(sanHistory, fenAfter);
        if (!inBook && legalCount > 1 && candidates.length < 34) {
          candidates.push({
            ply,
            moveNumber,
            san: moved.san,
            uci: `${moved.from}${moved.to}${moved.promotion ?? ''}`,
            fenBefore,
            fenAfter,
            legalCount,
            prevOppCaptureSquare,
            thinkSec: plyThinkMap.get(ply)?.thinkSec ?? null,
            isCheckmate: replay.isCheckmate(),
          });
        }
        prevOppCaptureSquare = null;
      } else {
        prevOppCaptureSquare = moved.captured ? moved.to : null;
      }
    }

    if (candidates.length < 5) continue;

    await stockfishService.newGame();
    const movePoints: DeepFairPlayMovePoint[] = [];

    for (let ci = 0; ci < candidates.length; ci++) {
      if (signal?.aborted) throw new Error('DEEP_SCAN_ABORTED');
      const cand = candidates[ci];

      onProgress?.({
        gameIndex: gi,
        totalGames: targets.length,
        currentOpponent: game.opponentUsername,
        movesDoneInGame: ci + 1,
        totalMovesInGame: candidates.length,
        statusMessage: `Partai ${gi + 1}/${targets.length} (vs ${game.opponentUsername}) · langkah ${ci + 1}/${candidates.length} (D${depth})`,
      });

      const beforeAnalysis = await stockfishService.analyzePosition(cand.fenBefore, {
        depth,
        multiPv: 2,
        moveTimeMs: 210,
        signal,
      });
      if (signal?.aborted) throw new Error('DEEP_SCAN_ABORTED');

      const top1Uci = beforeAnalysis.lines[0]?.pvUci[0] ?? beforeAnalysis.bestMoveUci;
      const top2Uci = beforeAnalysis.lines[1]?.pvUci[0] ?? null;
      const matchedTop1 = Boolean(top1Uci && cand.uci === top1Uci);
      const matchedTop2 = matchedTop1 || Boolean(top2Uci && cand.uci === top2Uci);

      const beforeCp = scoreToSideCp(beforeAnalysis.score, game.playerColor);
      const beforeWin = scoreToSideWinPct(beforeAnalysis.score, game.playerColor);

      const secondBestGapCp =
        beforeAnalysis.lines.length >= 2
          ? Math.max(
              0,
              scoreToSideCp(beforeAnalysis.lines[0].score, game.playerColor) -
                scoreToSideCp(beforeAnalysis.lines[1].score, game.playerColor)
            )
          : 0;

      // Only count truly NON-TRIVIAL critical positions (exclude obvious recaptures & free-piece grabs!)
      const isTrivial = isTrivialObviousBestMove(
        cand.fenBefore,
        top1Uci,
        cand.prevOppCaptureSquare
      );
      const isCriticalPosition =
        !isTrivial &&
        cand.legalCount >= 4 &&
        secondBestGapCp >= 150 &&
        Math.abs(beforeCp) <= 550;
      const wasBehindBefore = beforeCp <= -220;

      let cpLoss = 0;
      let winProbLoss = 0;
      if (!matchedTop1 && !cand.isCheckmate) {
        const afterAnalysis = await stockfishService.analyzePosition(cand.fenAfter, {
          depth: Math.max(10, depth - 1),
          multiPv: 1,
          moveTimeMs: 170,
          signal,
        });
        if (signal?.aborted) throw new Error('DEEP_SCAN_ABORTED');

        const afterCp = scoreToSideCp(afterAnalysis.score, game.playerColor);
        const afterWin = scoreToSideWinPct(afterAnalysis.score, game.playerColor);
        cpLoss = Math.round(clamp(beforeCp - afterCp, 0, 300));
        winProbLoss = round1(clamp(beforeWin - afterWin, 0, 100));
      }

      movePoints.push({
        ply: cand.ply,
        moveNumber: cand.moveNumber,
        san: cand.san,
        thinkSec: cand.thinkSec,
        cpLoss,
        winProbLoss,
        isCriticalPosition,
        matchedTop1,
        matchedTop2,
        wasBehindBefore,
      });
    }

    const acpl = round1(
      movePoints.reduce((acc, p) => acc + p.cpLoss, 0) / movePoints.length
    );
    const top1Rate = round1(
      (movePoints.filter((p) => p.matchedTop1).length / movePoints.length) * 100
    );
    const top2Rate = round1(
      (movePoints.filter((p) => p.matchedTop2).length / movePoints.length) * 100
    );

    const critPts = movePoints.filter((p) => p.isCriticalPosition);
    const criticalTop1Rate =
      critPts.length >= 2
        ? round1((critPts.filter((p) => p.matchedTop1).length / critPts.length) * 100)
        : null;
    const criticalTop2Rate =
      critPts.length >= 2
        ? round1((critPts.filter((p) => p.matchedTop2).length / critPts.length) * 100)
        : null;

    const behindPts = movePoints.filter((p) => p.wasBehindBefore);
    const normalPts = movePoints.filter((p) => !p.wasBehindBefore);
    const behindAcpl =
      behindPts.length >= 4
        ? round1(behindPts.reduce((a, p) => a + p.cpLoss, 0) / behindPts.length)
        : null;
    const normalAcpl =
      normalPts.length >= 4
        ? round1(normalPts.reduce((a, p) => a + p.cpLoss, 0) / normalPts.length)
        : null;
    const comebackShiftDetected = Boolean(
      behindAcpl !== null &&
        normalAcpl !== null &&
        behindPts.length >= 5 &&
        behindAcpl <= 22 &&
        normalAcpl - behindAcpl >= 28
    );

    const validThinks = movePoints
      .map((p) => p.thinkSec)
      .filter((t): t is number => t !== null);
    const gameMedianThink = validThinks.length >= 5 ? computeMedian(validThinks) : 5;
    const pauseBeforeCriticalTopCount = movePoints.filter(
      (p) =>
        p.isCriticalPosition &&
        p.matchedTop1 &&
        p.thinkSec !== null &&
        p.thinkSec >= 10 &&
        p.thinkSec >= gameMedianThink * 1.8
    ).length;

    if (game.playerRating > 0) {
      ratingSum += game.playerRating;
      ratingCount += 1;
    }

    gameAudits.push({
      gameId: game.id,
      url: game.url,
      opponentUsername: game.opponentUsername,
      opponentRating: game.opponentRating,
      playerRating: game.playerRating,
      timeClass: game.timeClass,
      moveCount: game.moveCount,
      endTimeUnix: game.endTimeUnix,
      movesAnalyzed: movePoints.length,
      acpl,
      top1Rate,
      top2Rate,
      criticalMovesCount: critPts.length,
      criticalTop1Rate,
      criticalTop2Rate,
      behindMovesCount: behindPts.length,
      behindAcpl,
      normalAcpl,
      comebackShiftDetected,
      pauseBeforeCriticalTopCount,
      movePoints,
    });
  }

  const primaryTc = report.last30Days.primaryTimeClass;
  const fallbackRating =
    (primaryTc ? report.allTimeStats[primaryTc]?.currentRating : null) ?? 1300;
  const avgRating = ratingCount > 0 ? Math.round(ratingSum / ratingCount) : fallbackRating;

  return summarizeDeepFairPlayAudits({
    gameAudits,
    playerRating: avgRating,
    title: report.profile.title,
  });
}
