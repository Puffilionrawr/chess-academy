import {
  DEFAULT_CHESS_COM_API_BASE,
  buildScoutingMarkdown,
  buildScoutingReport,
  classifyChessComAccountStatus,
  countFullMovesFromPgn,
  formatAccountAge,
  normalizeChessComApiBaseUrl,
  normalizeChessComOpeningName,
  parseChessComInput,
  reconcileReportAccuracies,
  rewriteChessComApiUrl,
  selectRelevantArchiveUrls,
  type RawChessComGame,
} from '../src/services/chessComScouting.ts';
import {
  type TournamentBatchAccountRow,
  buildTournamentResultsCsv,
  buildTournamentResultsMarkdown,
  buildTournamentWhatsAppSummary,
  parseTournamentParticipants,
  validateChessComUsernameCandidate,
} from '../src/utils/tournamentBatchParser.ts';
import {
  buildReviewedMoveRecord,
  computeDualPlayerReviewStats,
  parsePgnForReview,
} from '../src/services/gameReviewAnalyzer.ts';
import {
  buildScoutedGameFromPgn,
  parseChessComGameUrl,
} from '../src/services/chessComGameLink.ts';
import {
  pickOpeningBookMove,
  selectStyledCandidateMove,
} from '../src/services/playerCloningBot.ts';
import {
  analyzeGameClockPacingFromPgn,
  analyzeRecaptureClockDelayFromPgn,
  getOpponentAccuracyWeight,
} from '../src/services/fairPlayScreening.ts';
import {
  summarizeDeepFairPlayAudits,
} from '../src/services/fairPlayDeepScanner.ts';

function assert(condition: boolean, label: string) {
  if (!condition) {
    console.error(`[FAIL] ${label}`);
    process.exit(1);
  }
  console.log(`[PASS] ${label}`);
}

// 1. Input parsing (URL variants & plain usernames)
const validInputs: Array<[string, string]> = [
  ['https://www.chess.com/member/thegreattomo', 'thegreattomo'],
  ['https://chess.com/member/TheGreatTomo/', 'thegreattomo'],
  ['http://www.chess.com/member/TheGreatTomo?tab=stats', 'thegreattomo'],
  ['chess.com/member/TheGreatTomo/games', 'thegreattomo'],
  ['https://www.chess.com/stats/live/rapid/TheGreatTomo', 'thegreattomo'],
  ['TheGreatTomo', 'thegreattomo'],
  ['  @TheGreatTomo  ', 'thegreattomo'],
  ['hikaru', 'hikaru'],
];

for (const [input, expected] of validInputs) {
  const res = parseChessComInput(input);
  assert(res.ok && res.username === expected, `parseChessComInput("${input}") -> "${expected}"`);
}

const invalidInputs = [
  '',
  '   ',
  'https://lichess.org/@/hikaru',
  'https://www.chess.com/players/hikaru-nakamura',
  'invalid username with spaces',
];

for (const bad of invalidInputs) {
  const res = parseChessComInput(bad);
  assert(!res.ok, `parseChessComInput rejects "${bad}"`);
}

// 2. Opening name normalization
const op1 = normalizeChessComOpeningName(
  'https://www.chess.com/openings/Ruy-Lopez-Opening-Cozio-Defense-4.O-O-a6-5.Ba4',
  '[ECO "C60"]'
);
assert(
  op1.eco === 'C60' && op1.name === 'Ruy Lopez Opening Cozio Defense',
  `normalizeChessComOpeningName strips move suffix -> "${op1.name}" (${op1.eco})`
);

const op2 = normalizeChessComOpeningName(
  'https://www.chess.com/openings/Caro-Kann-Defense-Advance-Variation-3...Bf5',
  '[ECO "B12"]'
);
assert(
  op2.eco === 'B12' && op2.name === 'Caro Kann Defense Advance Variation',
  `normalizeChessComOpeningName strips black move suffix -> "${op2.name}"`
);

// 3. Move counter from PGN with clock comments
const samplePgn = `[Event "Live Chess"]
[ECO "C60"]

1. e4 {[%clk 0:04:59.8]} 1... e5 {[%clk 0:04:58.3]} 2. Nf3 Nc6 27. Kh1 {[%clk 0:00:13.5]} 1-0`;
assert(countFullMovesFromPgn(samplePgn) === 27, 'countFullMovesFromPgn parses move 27 cleanly');

// 4. Account age formatting
const nowMs = Date.UTC(2026, 11, 31, 8, 0, 0);
const joined2023 = Math.floor(Date.UTC(2023, 5, 16, 0, 0, 0) / 1000);
const age = formatAccountAge(joined2023, nowMs);
assert(age.label.includes('3 tahun'), `formatAccountAge -> "${age.label}"`);

// 5. Relevant archive selection for 30-day window (including Dec 31, mid-month, and Feb boundary)
const archives = [
  'https://api.chess.com/pub/player/thegreattomo/games/2026/09',
  'https://api.chess.com/pub/player/thegreattomo/games/2026/10',
  'https://api.chess.com/pub/player/thegreattomo/games/2026/11',
  'https://api.chess.com/pub/player/thegreattomo/games/2026/12',
];
const pickedDec31 = selectRelevantArchiveUrls(archives, nowMs, 30);
assert(
  pickedDec31.length === 1 && pickedDec31[0].endsWith('2026/12'),
  `selectRelevantArchiveUrls on Dec 31 picks only 2026/12 (${pickedDec31.length})`
);
const dec15Ms = Date.UTC(2026, 11, 15, 8, 0, 0);
const pickedDec15 = selectRelevantArchiveUrls(archives, dec15Ms, 30);
assert(
  pickedDec15.length === 2 &&
    pickedDec15[0].endsWith('2026/11') &&
    pickedDec15[1].endsWith('2026/12'),
  `selectRelevantArchiveUrls on Dec 15 picks 2026/11 and 2026/12 (${pickedDec15.length})`
);
const marArchives = [
  'https://api.chess.com/pub/player/thegreattomo/games/2026/01',
  'https://api.chess.com/pub/player/thegreattomo/games/2026/02',
  'https://api.chess.com/pub/player/thegreattomo/games/2026/03',
];
const mar1Ms = Date.UTC(2026, 2, 1, 8, 0, 0);
const pickedMar1 = selectRelevantArchiveUrls(marArchives, mar1Ms, 30);
assert(
  pickedMar1.length === 3,
  `selectRelevantArchiveUrls on Mar 1 spans Jan/Feb/Mar (${pickedMar1.length})`
);

// 6. Full deterministic report aggregation, weakness detection & Markdown export
const nowUnix = Math.floor(nowMs / 1000);
const mockGames: RawChessComGame[] = [];

// Add 6 timeout losses as Black in Sicilian Defense in rapid succession (triggers opening, color, timeout, short-loss, tilt)
for (let i = 0; i < 6; i++) {
  mockGames.push({
    url: `https://www.chess.com/game/live/loss-${i}`,
    end_time: nowUnix - 10000 + i * 300,
    time_class: 'blitz',
    time_control: '300',
    rated: true,
    rules: 'chess',
    eco: 'https://www.chess.com/openings/Sicilian-Defense-Open-2.Nf3-d6',
    pgn: '[ECO "B20"]\n\n1. e4 c5 2. Nf3 d6 15. Qh5# 1-0',
    accuracies: { white: 84, black: 62 },
    white: { username: `OppW${i}`, rating: 800, result: 'win' },
    black: { username: 'TheGreatTomo', rating: 780 - i * 8, result: 'timeout' },
  });
}

// Add 6 wins as White in Ruy Lopez
for (let i = 0; i < 6; i++) {
  mockGames.push({
    url: `https://www.chess.com/game/live/win-${i}`,
    end_time: nowUnix - 50000 + i * 1800,
    time_class: 'blitz',
    time_control: '300',
    rated: true,
    rules: 'chess',
    eco: 'https://www.chess.com/openings/Ruy-Lopez-Opening-3...a6',
    pgn: '[ECO "C60"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 32. Re8# 1-0',
    accuracies: { white: 88, black: 70 },
    white: { username: 'TheGreatTomo', rating: 760 + i * 8, result: 'win' },
    black: { username: `OppB${i}`, rating: 775, result: 'checkmated' },
  });
}

// Add 1 non-standard variant game (should be counted in excludedVariantGames)
mockGames.push({
  url: 'https://www.chess.com/game/live/chess960-1',
  end_time: nowUnix - 2000,
  time_class: 'blitz',
  rules: 'chess960',
  white: { username: 'TheGreatTomo', rating: 800, result: 'win' },
  black: { username: 'VarOpp', rating: 800, result: 'resigned' },
});

const report = buildScoutingReport({
  username: 'thegreattomo',
  nowMs,
  rawPlayer: {
    username: 'thegreattomo',
    url: 'https://www.chess.com/member/TheGreatTomo',
    country: 'https://api.chess.com/pub/country/ID',
    league: 'Legend',
    joined: joined2023,
    last_online: nowUnix,
    status: 'basic',
    followers: 16,
  },
  rawStats: {
    chess_rapid: { last: { rating: 1416 }, best: { rating: 1416 }, record: { win: 660, loss: 553, draw: 45 } },
    chess_blitz: { last: { rating: 776 }, best: { rating: 781 }, record: { win: 459, loss: 394, draw: 16 } },
    tactics: { highest: { rating: 1330 } },
  },
  rawGames: mockGames,
});

assert(report.profile.displayUsername === 'TheGreatTomo', 'Preserves display username casing');
assert(report.profile.league === 'Legend', 'Extracts league field');
assert(report.profile.countryCode === 'ID', 'Extracts country code');
assert(report.last30Days.totalGames === 12, `Counts 12 standard games (got ${report.last30Days.totalGames})`);
assert(report.last30Days.excludedVariantGames === 1, 'Excludes non-standard variant game cleanly');
assert(report.last30Days.whiteStats.winRate === 100, 'White winrate 100%');
assert(report.last30Days.blackStats.winRate === 0, 'Black winrate 0%');
assert(report.last30Days.tiltClusters >= 1, 'Detects tilt cluster on consecutive quick losses');
assert(
  report.weaknesses.some((w) => w.category === 'time'),
  'Detects time-trouble weakness'
);
assert(
  report.weaknesses.some((w) => w.category === 'opening'),
  'Detects vulnerable opening weakness'
);
assert(
  report.weaknesses.some((w) => w.category === 'color'),
  'Detects color imbalance weakness'
);
assert(
  report.weaknesses.some((w) => w.category === 'rating_gap'),
  'Detects Rapid vs Blitz rating gap'
);

const md = buildScoutingMarkdown(report, '### Profil & Karakter Permainan\nAnalisis uji coba.');
assert(md.includes('# Laporan Scouting Chess.com: TheGreatTomo'), 'Markdown includes title');
assert(md.includes('Liga:** Legend'), 'Markdown includes league');
assert(md.includes('Ruy Lopez Opening'), 'Markdown includes White opening');
assert(md.includes('Sicilian Defense Open'), 'Markdown includes Black opening');
assert(md.includes('Analisis uji coba.'), 'Markdown embeds AI analysis');

// 7. Dual-player PGN Game Review parser & stats
const reviewPgn = `[Event "Live Chess"]
[White "TheGreatTomo"]
[Black "Opponent"]
[Result "1-0"]

1. e4 {[%clk 0:04:59]} 1... e5 {[%clk 0:04:58]} 2. Qh5 {[%clk 0:04:57]} 2... Nc6 {[%clk 0:04:55]} 3. Bc4 {[%clk 0:04:54]} 3... Nf6 {[%clk 0:04:52]} 4. Qxf7# 1-0`;
const parsedReview = parsePgnForReview(reviewPgn);
assert(parsedReview.steps.length === 7, `parsePgnForReview parses 7 plies (got ${parsedReview.steps.length})`);
assert(parsedReview.steps[6].isCheckmate === true, 'parsePgnForReview detects checkmate on final ply');

const evaluatedMoves = parsedReview.steps.map((step, idx) => {
  // Simulate Black blundering mate on ply 6 (3...Nf6 allowing Qxf7#)
  const isBlackBlunder = idx === 5;
  const beforeScore = isBlackBlunder ? { cp: 15, mate: null } : { cp: 20, mate: null };
  const afterScore =
    step.isCheckmate
      ? { cp: null, mate: 1 }
      : isBlackBlunder
      ? { cp: null, mate: 1 }
      : { cp: 20, mate: null };
  return buildReviewedMoveRecord({
    step,
    beforeAnalysis: {
      fen: step.fenBefore,
      depth: 10,
      bestMoveUci: isBlackBlunder ? 'g7g6' : step.uci,
      bestMoveSan: isBlackBlunder ? 'g6' : step.san,
      score: beforeScore,
      lines: [
        {
          multipv: 1,
          depth: 10,
          score: beforeScore,
          pvUci: [isBlackBlunder ? 'g7g6' : step.uci],
          pvSan: [isBlackBlunder ? 'g6' : step.san],
        },
      ],
    },
    afterAnalysis: {
      fen: step.fenAfter,
      depth: 10,
      bestMoveUci: null,
      bestMoveSan: null,
      score: afterScore,
      lines: [],
    },
  });
});

assert(
  evaluatedMoves[5].color === 'b' && evaluatedMoves[5].classification === 'blunder',
  `buildReviewedMoveRecord classifies Black mate blunder as blunder (got ${evaluatedMoves[5].classification})`
);
assert(
  evaluatedMoves[6].color === 'w' && evaluatedMoves[6].classification === 'best',
  `buildReviewedMoveRecord classifies checkmate delivery as best (got ${evaluatedMoves[6].classification})`
);

const dualStats = computeDualPlayerReviewStats(evaluatedMoves, evaluatedMoves.length);
assert(
  dualStats.whiteMoveCount === 4 && dualStats.blackMoveCount === 3,
  `computeDualPlayerReviewStats separates 4 White & 3 Black moves`
);
assert(
  dualStats.whiteAccuracy > dualStats.blackAccuracy && dualStats.blackCounts.blunder === 1,
  `computeDualPlayerReviewStats reflects White (${dualStats.whiteAccuracy}%) > Black (${dualStats.blackAccuracy}%) with 1 Black blunder`
);

// 6. Local Engine Accuracy Sync & Chess.com Precedence Reconciliation
{
  const accNow = Date.UTC(2026, 11, 31, 12, 0, 0);
  const accNowSec = Math.floor(accNow / 1000);
  const baseGames: RawChessComGame[] = [
    {
      url: 'https://www.chess.com/game/live/acc-unreviewed',
      end_time: accNowSec - 3600,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      white: { username: 'TheGreatTomo', rating: 1450, result: 'win' },
      black: { username: 'OppA', rating: 1440, result: 'resigned' },
      // No Chess.com accuracies yet!
    },
    {
      url: 'https://www.chess.com/game/live/acc-official',
      end_time: accNowSec - 7200,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      white: { username: 'OppB', rating: 1460, result: 'win' },
      black: { username: 'TheGreatTomo', rating: 1440, result: 'resigned' },
      accuracies: { white: 88.5, black: 74.2 },
    },
  ];

  const initialRep = buildScoutingReport({
    username: 'thegreattomo',
    rawPlayer: { username: 'TheGreatTomo', joined: accNowSec - 86_400 * 100 },
    rawStats: {},
    rawGames: baseGames,
    nowMs: accNow,
  });

  const gUnrev0 = initialRep.last30Days.games.find((g) => g.url.endsWith('acc-unreviewed'))!;
  const gOff0 = initialRep.last30Days.games.find((g) => g.url.endsWith('acc-official'))!;
  assert(
    gUnrev0.playerAccuracy === null && gUnrev0.accuracySource === null,
    'Unreviewed Chess.com game starts with playerAccuracy=null and accuracySource=null'
  );
  assert(
    gOff0.playerAccuracy === 74.2 && gOff0.accuracySource === 'chesscom',
    'Reviewed Chess.com game starts with official accuracy 74.2 and accuracySource="chesscom"'
  );

  // Local engine reviews BOTH games -> should update unreviewed game ONLY, and NEVER overwrite Chess.com game
  const localMap = {
    'https://www.chess.com/game/live/acc-unreviewed': {
      gameKey: 'https://www.chess.com/game/live/acc-unreviewed',
      whiteAccuracy: 83.6,
      blackAccuracy: 69.1,
      engineLabel: 'SF 19 Lite',
      preset: 'deep' as const,
      reviewedAtIso: new Date(accNow).toISOString(),
    },
    'https://www.chess.com/game/live/acc-official': {
      gameKey: 'https://www.chess.com/game/live/acc-official',
      whiteAccuracy: 91.0,
      blackAccuracy: 60.0,
      engineLabel: 'SF 19 Lite',
      preset: 'deep' as const,
      reviewedAtIso: new Date(accNow).toISOString(),
    },
  };

  const step1 = reconcileReportAccuracies(initialRep, localMap);
  const gUnrev1 = step1.report.last30Days.games.find((g) => g.url.endsWith('acc-unreviewed'))!;
  const gOff1 = step1.report.last30Days.games.find((g) => g.url.endsWith('acc-official'))!;

  assert(
    gUnrev1.playerAccuracy === 83.6 &&
      gUnrev1.accuracySource === 'engine' &&
      gUnrev1.accuracyEngineLabel === 'SF 19 Lite',
    'Unreviewed game adopts local engine accuracy (83.6%, SF 19 Lite)'
  );
  assert(
    gOff1.playerAccuracy === 74.2 &&
      gOff1.accuracySource === 'chesscom' &&
      gOff1.accuracyEngineLabel === undefined,
    'Official Chess.com game keeps 74.2% and is NEVER overwritten by local engine accuracy'
  );
  assert(
    step1.supersededKeys.includes('https://www.chess.com/game/live/acc-official'),
    'Official Chess.com game flags superseded local entry for pruning'
  );
  assert(
    step1.report.last30Days.accuracySampleCount === 2 &&
      step1.report.last30Days.chessComAccuracyCount === 1 &&
      step1.report.last30Days.localEngineAccuracyCount === 1 &&
      step1.report.last30Days.avgAccuracy === 78.9,
    `30-day accuracy summary averages Chess.com (74.2) + local engine (83.6) = 78.9% (got ${step1.report.last30Days.avgAccuracy})`
  );

  // Now simulate Chess.com later reviewing the previously unreviewed game (white: 86.4)!
  const refreshedRawGames: RawChessComGame[] = [
    {
      ...baseGames[0],
      accuracies: { white: 86.4, black: 71.0 },
    },
    baseGames[1],
  ];
  const freshReport = buildScoutingReport({
    username: 'thegreattomo',
    rawPlayer: { username: 'TheGreatTomo', joined: accNowSec - 86_400 * 100 },
    rawStats: {},
    rawGames: refreshedRawGames,
    nowMs: accNow,
  });
  const step2 = reconcileReportAccuracies(freshReport, localMap);
  const gUpgraded = step2.report.last30Days.games.find((g) => g.url.endsWith('acc-unreviewed'))!;

  assert(
    gUpgraded.playerAccuracy === 86.4 &&
      gUpgraded.accuracySource === 'chesscom' &&
      gUpgraded.accuracyEngineLabel === undefined &&
      step2.supersededKeys.includes('https://www.chess.com/game/live/acc-unreviewed'),
    'Once reviewed on Chess.com, game automatically upgrades from local engine (83.6%) to official Chess.com (86.4%) and prunes local entry'
  );
}

// 7. Chess.com Game Link URL Parsing & PGN Direct Import
{
  const live1 = parseChessComGameUrl('https://www.chess.com/game/live/191483493482');
  assert(
    live1.ok && live1.data.gameId === '191483493482' && live1.data.gameType === 'live',
    'parseChessComGameUrl parses standard /game/live/{id}'
  );

  const analysis1 = parseChessComGameUrl(
    'https://www.chess.com/analysis/game/live/191483493482?tab=review&username=TheGreatTomo'
  );
  assert(
    analysis1.ok &&
      analysis1.data.gameId === '191483493482' &&
      analysis1.data.gameType === 'live' &&
      analysis1.data.usernameHint === 'thegreattomo',
    'parseChessComGameUrl parses /analysis/game/live/{id} and extracts ?username= hint'
  );

  const daily1 = parseChessComGameUrl('chess.com/daily/game/987654321');
  assert(
    daily1.ok && daily1.data.gameId === '987654321' && daily1.data.gameType === 'daily',
    'parseChessComGameUrl parses schemeless /daily/game/{id}'
  );

  const badProfile = parseChessComGameUrl('https://www.chess.com/member/thegreattomo');
  assert(
    !badProfile.ok && badProfile.isProfileLink === true,
    'parseChessComGameUrl rejects profile link and flags isProfileLink=true'
  );

  const badHost = parseChessComGameUrl('https://lichess.org/abcd1234');
  assert(!badHost.ok, 'parseChessComGameUrl rejects non-chess.com domain cleanly');

  const mobileShare = parseChessComGameUrl(
    'Check out this #chess game: TheGreatTomo vs BestKnightAsia - https://www.chess.com/live/game/191483493482'
  );
  assert(
    mobileShare.ok &&
      mobileShare.data.gameId === '191483493482' &&
      mobileShare.data.extractedFromText === true &&
      mobileShare.data.usernameHints.includes('thegreattomo') &&
      mobileShare.data.usernameHints.includes('bestknightasia'),
    'parseChessComGameUrl extracts URL and both players from Chess.com mobile Share message'
  );

  const noisyChat = parseChessComGameUrl(
    'bang tolong review game ini (https://www.chess.com/game/live/191483493482.) gila blunder parah!'
  );
  assert(
    noisyChat.ok &&
      noisyChat.data.gameId === '191483493482' &&
      noisyChat.data.extractedFromText === true,
    'parseChessComGameUrl extracts valid game link from noisy chat text and strips trailing punctuation'
  );

  const irrelevantText = parseChessComGameUrl('halo bang apa kabar 12345');
  assert(
    !irrelevantText.ok && !irrelevantText.looksLikePgn,
    'parseChessComGameUrl rejects irrelevant random text cleanly'
  );

  const rawPgnInLinkBox = parseChessComGameUrl(
    '[Event "Live Chess"]\n[White "A"]\n[Black "B"]\n\n1. e4 e5 2. Nf3 Nc6'
  );
  assert(
    !rawPgnInLinkBox.ok && rawPgnInLinkBox.looksLikePgn === true,
    'parseChessComGameUrl detects accidentally pasted raw PGN and flags looksLikePgn=true'
  );

  const pgnParsed = buildScoutedGameFromPgn(
    '[White "Alpha"]\n[Black "Beta"]\n[WhiteElo "1500"]\n[BlackElo "1480"]\n[Result "1-0"]\n[ECO "C20"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0'
  );
  assert(
    pgnParsed.ok &&
      pgnParsed.displayUsername === 'Alpha' &&
      pgnParsed.game.opponentUsername === 'Beta' &&
      pgnParsed.game.outcome === 'win' &&
      pgnParsed.game.moveCount === 4,
    'buildScoutedGameFromPgn extracts players, ratings, outcome, and move count cleanly'
  );
}

// 8. Closed / Banned Account Standing Classification, Brief & Markdown Notice
{
  const fp = classifyChessComAccountStatus('closed:fair_play_violations');
  assert(
    fp.kind === 'banned_fair_play' && fp.isClosedOrBanned && fp.severity === 'danger',
    'classifyChessComAccountStatus detects closed:fair_play_violations as banned_fair_play (danger)'
  );

  const abuse = classifyChessComAccountStatus('closed:abuse');
  assert(
    abuse.kind === 'banned_abuse' && abuse.isClosedOrBanned && abuse.severity === 'danger',
    'classifyChessComAccountStatus detects closed:abuse as banned_abuse (danger)'
  );

  const closedPlain = classifyChessComAccountStatus('closed');
  assert(
    closedPlain.kind === 'closed' && closedPlain.isClosedOrBanned && closedPlain.severity === 'warning',
    'classifyChessComAccountStatus detects plain closed as closed (warning)'
  );

  const closedCustom = classifyChessComAccountStatus('closed:inactive');
  assert(
    closedCustom.kind === 'closed' &&
      closedCustom.isClosedOrBanned &&
      closedCustom.title.includes('inactive'),
    'classifyChessComAccountStatus handles unknown closed:* suffix gracefully'
  );

  for (const activeStatus of ['basic', 'premium', 'mod', 'staff', undefined]) {
    const st = classifyChessComAccountStatus(activeStatus);
    assert(
      st.kind === 'active' && !st.isClosedOrBanned && st.severity === 'neutral',
      `classifyChessComAccountStatus treats "${String(activeStatus)}" as active`
    );
  }

  const bannedReport = buildScoutingReport({
    username: 'banned_player',
    nowMs,
    rawPlayer: {
      username: 'banned_player',
      url: 'https://www.chess.com/member/BannedPlayer',
      status: 'closed:fair_play_violations',
      joined: joined2023,
      followers: 3,
    },
    rawStats: {},
    rawGames: [],
  });

  assert(
    bannedReport.deterministicBrief.includes('Pelanggaran Fair Play') &&
      bannedReport.deterministicBrief.includes('closed:fair_play_violations'),
    'buildScoutingReport prepends Fair Play ban warning to deterministicBrief'
  );

  const bannedMd = buildScoutingMarkdown(bannedReport);
  assert(
    bannedMd.includes('Akun Dibanned: Pelanggaran Fair Play') &&
      bannedMd.includes('`closed:fair_play_violations`') &&
      bannedMd.includes('Keterangan Status:'),
    'buildScoutingMarkdown embeds explicit Fair Play ban heading, raw status code, and explanation'
  );
}

// 9. 150-Game Scouting Stats Cap vs 30-Day/150-Game Review History Split + VS Cloning Engine
{
  // Case A: Active player with 180 games in last 30 days -> stats capped to 150 newest, history retains all 180!
  const whiteLines = [
    '[ECO "C60"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 1-0',
    '[ECO "C50"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 1-0',
    '[ECO "C45"]\n\n1. e4 e5 2. Nf3 Nc6 3. d4 exd4 4. Nxd4 Bc5 5. Be3 Qf6 6. c3 Nge7 7. Bc4 Ne5 1-0',
  ];
  const blackLines = [
    '[ECO "B20"]\n\n1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 0-1',
    '[ECO "B10"]\n\n1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7 0-1',
    '[ECO "C00"]\n\n1. e4 e6 2. d4 d5 3. Nc3 Nf6 4. Bg5 Be7 5. e5 Nfd7 6. Bxe7 Qxe7 7. f4 O-O 0-1',
  ];
  const activeGames: RawChessComGame[] = [];
  for (let i = 0; i < 180; i++) {
    const asWhite = i % 2 === 0;
    const variantIdx = i % 10 < 7 ? 0 : i % 10 < 9 ? 1 : 2;
    activeGames.push({
      url: `https://www.chess.com/game/live/active-${i}`,
      end_time: nowUnix - i * 3600, // all within 7.5 days (< 30 days)
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      eco: asWhite
        ? 'https://www.chess.com/openings/Ruy-Lopez-Opening'
        : 'https://www.chess.com/openings/Sicilian-Defense',
      pgn: asWhite ? whiteLines[variantIdx] : blackLines[variantIdx],
      white: asWhite
        ? { username: 'CloneStar', rating: 1520, result: 'win' }
        : { username: `Opp${i}`, rating: 1500, result: 'checkmated' },
      black: asWhite
        ? { username: `Opp${i}`, rating: 1500, result: 'checkmated' }
        : { username: 'CloneStar', rating: 1520, result: 'win' },
    });
  }

  const activeRep = buildScoutingReport({
    username: 'clonestar',
    nowMs,
    rawPlayer: { username: 'CloneStar', joined: joined2023 },
    rawStats: { chess_rapid: { last: { rating: 1520 }, record: { win: 200, loss: 100, draw: 10 } } },
    rawGames: activeGames,
  });

  assert(
    activeRep.last30Days.totalGames === 150 &&
      activeRep.last30Days.games.length === 180 &&
      activeRep.last30Days.historySpansBeyond30Days === false,
    `Active player (180 games in 30d): stats capped to 150 (got ${activeRep.last30Days.totalGames}), history keeps all 180 (got ${activeRep.last30Days.games.length})`
  );

  assert(
    Boolean(activeRep.cloningProfile) &&
      activeRep.cloningProfile!.sampleGames === 150 &&
      activeRep.cloningProfile!.dataConfidence === 'high' &&
      activeRep.cloningProfile!.bookPositionCount >= 6,
    `VS Cloning profile extracts high-confidence style + personal opening book (${activeRep.cloningProfile?.bookPositionCount} positions)`
  );

  // Layer 1 Personal Opening Book lookup: as White from start FEN should pick 1.e4 (e2e4), as Black after 1.e4 should pick 1...c5 (c7c5)!
  const cloneProf = activeRep.cloningProfile!;
  const whiteBookPick = pickOpeningBookMove({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    botColor: 'w',
    profile: cloneProf,
    rng: () => 0.1,
  });
  assert(
    whiteBookPick !== null && whiteBookPick.uci === 'e2e4' && whiteBookPick.source === 'opening_book',
    `VS Cloning White Personal Book picks 1.e4 (${whiteBookPick?.uci}, ${whiteBookPick?.badgeText})`
  );

  const blackBookPick = pickOpeningBookMove({
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    botColor: 'b',
    profile: cloneProf,
    rng: () => 0.1,
  });
  assert(
    blackBookPick !== null && blackBookPick.uci === 'c7c5' && blackBookPick.source === 'opening_book',
    `VS Cloning Black Personal Book picks 1...c5 (${blackBookPick?.uci}, ${blackBookPick?.badgeText})`
  );

  // Layer 3 Style Reranker: out-of-book MultiPV selection respects mate guardrail & style preference
  const rerankPick = selectStyledCandidateMove({
    fen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
    botColor: 'w',
    profile: cloneProf,
    ply: 7,
    rng: () => 0.05,
    candidates: [
      { multipv: 1, depth: 10, score: { cp: 30, mate: null }, pvUci: ['e1g1'], pvSan: ['O-O'] },
      { multipv: 2, depth: 10, score: { cp: 25, mate: null }, pvUci: ['c2c3'], pvSan: ['c3'] },
      { multipv: 3, depth: 10, score: { cp: null, mate: -1 }, pvUci: ['f3g1'], pvSan: ['Ng1'] },
    ],
  });
  assert(
    rerankPick !== null &&
      rerankPick.source === 'style_engine' &&
      rerankPick.uci !== 'f3g1',
    `VS Cloning Style Reranker selects style-aligned legal move (${rerankPick?.uci}) and filters out forced-mate blunder`
  );

  // Case B: Low-activity player (5 games in last 30 days + 35 games from 60-120 days ago) -> stats AND history include all 40!
  const lowActGames: RawChessComGame[] = [];
  for (let i = 0; i < 40; i++) {
    const endTime = i < 5 ? nowUnix - (i + 1) * 86_400 : nowUnix - (45 + i * 2) * 86_400;
    lowActGames.push({
      url: `https://www.chess.com/game/live/lowact-${i}`,
      end_time: endTime,
      time_class: 'blitz',
      time_control: '300',
      rated: true,
      rules: 'chess',
      pgn: '1. d4 d5 2. c4 e6 1-0',
      white: { username: 'CasualUser', rating: 1100, result: 'win' },
      black: { username: `Opp${i}`, rating: 1090, result: 'resigned' },
    });
  }
  const lowActRep = buildScoutingReport({
    username: 'casualuser',
    nowMs,
    rawPlayer: { username: 'CasualUser', joined: joined2023 },
    rawStats: { chess_blitz: { last: { rating: 1100 }, record: { win: 50, loss: 50, draw: 0 } } },
    rawGames: lowActGames,
  });
  assert(
    lowActRep.last30Days.totalGames === 40 &&
      lowActRep.last30Days.games.length === 40 &&
      lowActRep.last30Days.historySpansBeyond30Days === true,
    `Low-activity player (5 in 30d + 35 older): recovers all 40 games for stats & history (got ${lowActRep.last30Days.totalGames}/${lowActRep.last30Days.games.length})`
  );

  // Case C: Audit regression checks (bracketed PGN headers, malformed % ECOUrl, local PGN empty URL, Markdown sanitization)
  const bracketedPgn =
    '[Event "Weekend Blitz [U1600]"]\n[Site "Chess.com"]\n[ECO "B01"]\n\n1. e4 d5 2. exd5 Qxd5 1-0';
  assert(
    countFullMovesFromPgn(bracketedPgn) === 2,
    'countFullMovesFromPgn ignores brackets inside quoted [Event "Weekend Blitz [U1600]"]'
  );
  const malformedPctOpening = normalizeChessComOpeningName(
    'https://www.chess.com/openings/100%-Gambit-2.Nf3'
  );
  assert(
    malformedPctOpening.name.includes('100%'),
    'normalizeChessComOpeningName safely handles malformed % without throwing URIError'
  );
  const localCheckmatePgn = buildScoutedGameFromPgn(
    '[Site "Karsa Catur"]\n[White "Alice"]\n[Black "Bob"]\n[Result "*"]\n\n1. f3 e5 2. g4 Qh4# *'
  );
  assert(
    localCheckmatePgn.ok &&
      localCheckmatePgn.game.url === '' &&
      localCheckmatePgn.game.outcome === 'loss' &&
      localCheckmatePgn.game.terminationCategory === 'checkmate',
    'buildScoutedGameFromPgn keeps url="" for local PGNs (preventing history collision) and derives checkmate outcome'
  );
  const mdInjectionReport = buildScoutingReport({
    username: 'mdtest',
    nowMs,
    rawPlayer: {
      username: 'mdtest',
      name: 'Alice | Admin\n<script>alert(1)</script>',
      joined: joined2023,
    },
    rawStats: {},
    rawGames: [],
  });
  const sanitizedMd = buildScoutingMarkdown(mdInjectionReport);
  assert(
    !sanitizedMd.includes('<script>') && sanitizedMd.includes('Alice \\| Admin'),
    'buildScoutingMarkdown sanitizes pipes, newlines, and HTML angle brackets in untrusted profile fields'
  );
}

// 10. Fair-Play Statistical Anomaly Screening (PGN [%clk] pacing, anti-false-positive climbing cap, GM protection & Markdown)
{
  const formatClk = (sec: number) => {
    const s = Math.max(0, sec);
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = (s % 60).toFixed(1).padStart(4, '0');
    return `${h}:${String(m).padStart(2, '0')}:${rem}`;
  };

  const buildTimedPgn = (whiteThinkTimes: number[], blackThinkTimes: number[], baseSec = 600) => {
    let wClk = baseSec;
    let bClk = baseSec;
    const parts: string[] = ['[Event "Live Chess"]\n'];
    const totalMoves = Math.min(whiteThinkTimes.length, blackThinkTimes.length);
    for (let m = 0; m < totalMoves; m++) {
      wClk = Math.max(10, wClk - whiteThinkTimes[m]);
      bClk = Math.max(10, bClk - blackThinkTimes[m]);
      parts.push(
        `${m + 1}. Nf3 {[%clk ${formatClk(wClk)}]} ${m + 1}... Nf6 {[%clk ${formatClk(bClk)}]}`
      );
    }
    return parts.join(' ');
  };

  // Robotic flat pacing: every move takes ~6.0s ± 0.4s across 26 moves
  const roboticTimes = Array.from({ length: 26 }, (_, i) => 5.8 + ((i % 3) - 1) * 0.35);
  // Natural human pacing: instant 0.7s recaptures mixed with 22–38s deep middlegame thinks
  const humanTimes = [
    1.2, 1.5, 2.0, 1.8, 3.0, 4.5,
    0.8, 28.0, 1.1, 14.5, 0.9, 34.0, 2.2, 18.0, 0.7, 25.0,
    1.4, 31.0, 1.0, 12.0, 0.9, 22.0, 3.5, 16.0, 1.1, 9.0,
  ];

  const roboticPgn = buildTimedPgn(roboticTimes, humanTimes);
  const humanPgn = buildTimedPgn(humanTimes, humanTimes);

  const roboticMetrics = analyzeGameClockPacingFromPgn(roboticPgn, 'w', 'rapid', '600');
  assert(
    roboticMetrics !== null && roboticMetrics.isRoboticPattern && roboticMetrics.cv < 0.15,
    `analyzeGameClockPacingFromPgn flags uniform 6s middlegame pacing as robotic (CV=${roboticMetrics?.cv})`
  );

  const humanMetrics = analyzeGameClockPacingFromPgn(humanPgn, 'w', 'rapid', '600');
  assert(
    humanMetrics !== null && !humanMetrics.isRoboticPattern && humanMetrics.cv > 0.7,
    `analyzeGameClockPacingFromPgn recognizes varied human pacing as natural (CV=${humanMetrics?.cv})`
  );

  const bulletIgnored = analyzeGameClockPacingFromPgn(roboticPgn, 'w', 'bullet', '60');
  assert(
    bulletIgnored === null,
    'analyzeGameClockPacingFromPgn excludes Bullet games from robotic clock analysis'
  );

  // Case A: Official Fair-Play Ban -> official_ban (100/100)
  const fpBannedRep = buildScoutingReport({
    username: 'fpban',
    nowMs,
    rawPlayer: { username: 'fpban', status: 'closed:fair_play_violations', joined: joined2023 },
    rawStats: {},
    rawGames: [],
  });
  assert(
    fpBannedRep.fairPlay?.level === 'official_ban' &&
      fpBannedRep.fairPlay?.anomalyIndex === 100 &&
      fpBannedRep.fairPlay?.isOfficiallyBannedForFairPlay === true,
    'Fair-Play screening surfaces official closed:fair_play_violations immediately as official_ban'
  );

  // Case B: Anti-False-Positive Climbing Protection (new account, Wood league, 90% WR, +300 Elo, but human clocks & normal 76% accuracy)
  const climbingGames: RawChessComGame[] = [];
  for (let i = 0; i < 16; i++) {
    climbingGames.push({
      url: `https://www.chess.com/game/live/climb-${i}`,
      end_time: nowUnix - (16 - i) * 3600,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      pgn: humanPgn,
      accuracies: { white: 77.5, black: 64.0 },
      white: { username: 'OtbClimber', rating: 1100 + i * 20, result: i === 5 ? 'resigned' : 'win' },
      black: { username: `Opp${i}`, rating: 1150 + i * 20, result: i === 5 ? 'win' : 'resigned' },
    });
  }
  const climbingRep = buildScoutingReport({
    username: 'otbclimber',
    nowMs,
    rawPlayer: {
      username: 'OtbClimber',
      league: 'Wood',
      joined: nowUnix - 10 * 86400, // 10 days old
    },
    rawStats: { chess_rapid: { last: { rating: 1420, rd: 110 }, record: { win: 15, loss: 1, draw: 0 } } },
    rawGames: climbingGames,
  });
  assert(
    climbingRep.fairPlay !== undefined &&
      climbingRep.fairPlay.anomalyIndex !== null &&
      climbingRep.fairPlay.anomalyIndex <= 44 &&
      climbingRep.fairPlay.level !== 'moderate' &&
      climbingRep.fairPlay.level !== 'high',
    `Anti-false-positive climbing cap prevents new strong human account from Moderate/High flag (got ${climbingRep.fairPlay?.anomalyIndex}/100, ${climbingRep.fairPlay?.level})`
  );

  // Case C: High Anomaly Account (1300 Elo untitled + repeated 96% long-game accuracy + robotic 6s flat clocks)
  const suspectGames: RawChessComGame[] = [];
  for (let i = 0; i < 12; i++) {
    suspectGames.push({
      url: `https://www.chess.com/game/live/suspect-${i}`,
      end_time: nowUnix - (12 - i) * 3600,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      pgn: roboticPgn,
      accuracies: { white: 96.4, black: 72.1 },
      white: { username: 'BotSuspect', rating: 1250 + i * 18, result: 'win' },
      black: { username: `Victim${i}`, rating: 1360 + i * 18, result: 'checkmated' },
    });
  }
  const suspectRep = buildScoutingReport({
    username: 'botsuspect',
    nowMs,
    rawPlayer: {
      username: 'BotSuspect',
      league: 'Wood',
      joined: nowUnix - 14 * 86400,
    },
    rawStats: { chess_rapid: { last: { rating: 1460, rd: 105 }, record: { win: 12, loss: 0, draw: 0 } } },
    rawGames: suspectGames,
  });
  assert(
    suspectRep.fairPlay !== undefined &&
      suspectRep.fairPlay.level === 'high' &&
      (suspectRep.fairPlay.anomalyIndex ?? 0) >= 75 &&
      suspectRep.fairPlay.flaggedGames.length > 0,
    `High-anomaly robotic + 96% long-game Elo 1300 profile flags level=high (${suspectRep.fairPlay?.anomalyIndex}/100, ${suspectRep.fairPlay?.flaggedGames.length} flagged games)`
  );

  const suspectMd = buildScoutingMarkdown(suspectRep);
  assert(
    suspectMd.includes('Screening Indeks Anomali Fair Play') &&
      suspectMd.includes('Disclaimer:') &&
      suspectMd.includes('Partai Paling Anomal'),
    'buildScoutingMarkdown exports Fair-Play Screening table, flagged games, and honest disclaimer'
  );

  // Case D: Titled GM protection (2850 GM with 88% accuracy & human clocks stays Normal)
  const gmGames: RawChessComGame[] = [];
  for (let i = 0; i < 12; i++) {
    gmGames.push({
      url: `https://www.chess.com/game/live/gm-${i}`,
      end_time: nowUnix - (12 - i) * 3600,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      pgn: humanPgn,
      accuracies: { white: 88.2, black: 84.5 },
      white: { username: 'SuperGM', rating: 2850, result: i % 4 === 0 ? 'agreed' : 'win' },
      black: { username: `GM${i}`, rating: 2800, result: i % 4 === 0 ? 'agreed' : 'resigned' },
    });
  }
  const gmRep = buildScoutingReport({
    username: 'supergm',
    nowMs,
    rawPlayer: {
      username: 'SuperGM',
      title: 'GM',
      league: 'Legend',
      joined: joined2023,
    },
    rawStats: { chess_rapid: { last: { rating: 2850, rd: 32 }, record: { win: 900, loss: 120, draw: 80 } } },
    rawGames: gmGames,
  });
  assert(
    gmRep.fairPlay !== undefined && gmRep.fairPlay.level === 'normal',
    `Titled GM with 88% accuracy and natural human clock pacing stays Normal (got ${gmRep.fairPlay?.anomalyIndex}/100, ${gmRep.fairPlay?.level})`
  );

  // Case E: Upgrade #1 Opponent Accuracy Weighting (dampens blunder-heavy opponent, boosts strong opponent)
  assert(
    getOpponentAccuracyWeight(48) === 0.45 && getOpponentAccuracyWeight(84) === 1.25,
    'getOpponentAccuracyWeight dampens <58% blunder opponents (0.45x) and boosts >=78% strong opponents (1.25x)'
  );

  // Case F: Upgrade #2 Obvious Recapture Delay Detector (real legal PGN with multiple obvious recaptures!)
  const legalRecapMoves = [
    'e4', 'e5', 'Nf3', 'Nc6', 'd4', 'exd4', 'Nxd4', 'Bc5',
    'Be3', 'Qf6', 'c3', 'Nge7', 'Bc4', 'Ne5', 'Be2', 'd5',
    'exd5', 'Nxd5', 'O-O', 'Nxe3', 'fxe3', 'Qg5', 'Qd2', 'Bh3',
    'Rf2', 'Bxd4', 'cxd4', 'Ng4', 'Bxg4', 'Bxg4', 'Nc3', 'O-O',
    'Raf1', 'Rad8', 'Ne4', 'Qe7', 'Nc5', 'b6', 'Nd3', 'c5',
    'dxc5', 'bxc5', 'Qc3', 'Qxe3', 'Nxc5', 'Qxc3', 'bxc3', 'Rc8',
  ];
  const buildLegalTimedPgn = (whiteObviousSec: number, whiteNormalSec: number) => {
    let wClk = 600;
    let bClk = 600;
    const out: string[] = ['[Event "Live Chess"]\n'];
    let prevBlackCaptured = false;
    for (let i = 0; i < legalRecapMoves.length; i += 2) {
      const wm = legalRecapMoves[i];
      const bm = legalRecapMoves[i + 1];
      const wIsRecap = prevBlackCaptured && wm.includes('x');
      wClk -= wIsRecap ? whiteObviousSec : whiteNormalSec;
      bClk -= 4.0;
      prevBlackCaptured = bm.includes('x');
      out.push(
        `${i / 2 + 1}. ${wm} {[%clk ${formatClk(wClk)}]} ${i / 2 + 1}... ${bm} {[%clk ${formatClk(bClk)}]}`
      );
    }
    return out.join(' ');
  };

  const slowRecapPgn = buildLegalTimedPgn(5.8, 6.2);
  const fastRecapPgn = buildLegalTimedPgn(0.8, 12.0);
  const slowRecap = analyzeRecaptureClockDelayFromPgn(slowRecapPgn, 'w', 'rapid', '600');
  const fastRecap = analyzeRecaptureClockDelayFromPgn(fastRecapPgn, 'w', 'rapid', '600');
  assert(
    slowRecap !== null &&
      slowRecap.obviousTimes.length === 3 &&
      (slowRecap.obviousMedianSec ?? 0) >= 5.0 &&
      fastRecap !== null &&
      fastRecap.obviousTimes.length === 3 &&
      (fastRecap.obviousMedianSec ?? 99) <= 1.2,
    `analyzeRecaptureClockDelayFromPgn separates slow alt-tab recaptures (${slowRecap?.obviousMedianSec}s) from human reflex recaptures (${fastRecap?.obviousMedianSec}s)`
  );

  // Case G: Upgrade #3 Tournament vs Casual Self-Baseline Shift
  const tourneyShiftGames: RawChessComGame[] = [];
  for (let i = 0; i < 16; i++) {
    const isWin = i % 2 === 0;
    tourneyShiftGames.push({
      url: `https://www.chess.com/game/live/casual-${i}`,
      end_time: nowUnix - (30 - i) * 3600,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      pgn: humanPgn,
      accuracies: { white: 69.5, black: 71.0 },
      white: { username: 'TourneyJumper', rating: 1300, result: isWin ? 'win' : 'resigned' },
      black: { username: `Cas${i}`, rating: 1310, result: isWin ? 'resigned' : 'win' },
    });
  }
  for (let i = 0; i < 6; i++) {
    tourneyShiftGames.push({
      url: `https://www.chess.com/game/live/tourney-${i}`,
      end_time: nowUnix - (6 - i) * 1800,
      time_class: 'rapid',
      time_control: '600',
      rated: true,
      rules: 'chess',
      tournament: 'https://api.chess.com/pub/tournament/campus-open',
      pgn: `[Tournament "https://www.chess.com/tournament/campus-open"]\n${roboticPgn}`,
      accuracies: { white: 95.8, black: 81.4 },
      white: { username: 'TourneyJumper', rating: 1340 + i * 15, result: 'win' },
      black: { username: `TournOpp${i}`, rating: 1420 + i * 15, result: 'checkmated' },
    });
  }
  const tourneyRep = buildScoutingReport({
    username: 'tourneyjumper',
    nowMs,
    rawPlayer: { username: 'TourneyJumper', joined: joined2023 },
    rawStats: { chess_rapid: { last: { rating: 1430 }, record: { win: 50, loss: 45, draw: 5 } } },
    rawGames: tourneyShiftGames,
  });
  const shiftSig = tourneyRep.fairPlay?.signals.find((s) => s.id === 'tournament_shift');
  assert(
    tourneyRep.fairPlay?.sampleSummary.tournamentGamesCount === 6 &&
      shiftSig !== undefined &&
      shiftSig.score >= 70 &&
      tourneyRep.last30Days.games[0].opponentAccuracy === 81.4,
    `Tournament vs Casual self-baseline shift detects sudden tournament spike (shiftScore=${shiftSig?.score}/100, oppAcc=${tourneyRep.last30Days.games[0].opponentAccuracy}%)`
  );

  // Case H: Upgrade #4 Deep Fair-Play Stockfish Audit Aggregator (Smart Cheater vs Normal Human)
  const smartCheaterAudit = summarizeDeepFairPlayAudits({
    playerRating: 1350,
    title: null,
    gameAudits: [
      {
        gameId: 'g1',
        url: 'https://www.chess.com/game/live/g1',
        opponentUsername: 'Rival',
        opponentRating: 1400,
        playerRating: 1350,
        timeClass: 'rapid',
        moveCount: 32,
        endTimeUnix: nowUnix,
        movesAnalyzed: 12,
        acpl: 12,
        top1Rate: 83.3,
        top2Rate: 91.7,
        criticalMovesCount: 6,
        criticalTop1Rate: 83.3,
        criticalTop2Rate: 100,
        behindMovesCount: 6,
        behindAcpl: 10,
        normalAcpl: 48,
        comebackShiftDetected: true,
        pauseBeforeCriticalTopCount: 3,
        movePoints: Array.from({ length: 12 }, (_, idx) => ({
          ply: idx * 2 + 11,
          moveNumber: idx + 6,
          san: 'Nf3',
          thinkSec: idx < 6 ? 14.5 : 4.2,
          cpLoss: idx < 10 ? 6 : 42,
          winProbLoss: 1,
          isCriticalPosition: idx < 6,
          matchedTop1: idx < 10,
          matchedTop2: idx < 11,
          wasBehindBefore: idx < 6,
        })),
      },
    ],
  });
  const normalHumanAudit = summarizeDeepFairPlayAudits({
    playerRating: 1350,
    title: null,
    gameAudits: [
      {
        gameId: 'g2',
        url: 'https://www.chess.com/game/live/g2',
        opponentUsername: 'Friend',
        opponentRating: 1340,
        playerRating: 1350,
        timeClass: 'rapid',
        moveCount: 30,
        endTimeUnix: nowUnix,
        movesAnalyzed: 12,
        acpl: 68,
        top1Rate: 41.7,
        top2Rate: 58.3,
        criticalMovesCount: 5,
        criticalTop1Rate: 20,
        criticalTop2Rate: 40,
        behindMovesCount: 2,
        behindAcpl: null,
        normalAcpl: 68,
        comebackShiftDetected: false,
        pauseBeforeCriticalTopCount: 0,
        movePoints: Array.from({ length: 12 }, (_, idx) => ({
          ply: idx * 2 + 11,
          moveNumber: idx + 6,
          san: 'Nf3',
          thinkSec: idx % 2 === 0 ? 1.5 : 18.0,
          cpLoss: idx < 5 ? 0 : 116,
          winProbLoss: 6,
          isCriticalPosition: idx < 5,
          matchedTop1: idx === 0 || idx > 7,
          matchedTop2: idx < 7,
          wasBehindBefore: false,
        })),
      },
    ],
  });
  assert(
    smartCheaterAudit.deepLevel === 'high' &&
      smartCheaterAudit.deepAnomalyScore >= 75 &&
      normalHumanAudit.deepLevel === 'normal' &&
      normalHumanAudit.deepAnomalyScore < 30,
    `Deep Fair-Play Stockfish aggregator flags smart cheater (${smartCheaterAudit.deepAnomalyScore}/100, ${smartCheaterAudit.deepLevel}) while keeping normal human clean (${normalHumanAudit.deepAnomalyScore}/100)`
  );

  // Cherry-pick protection: a clean 1350 human's 4 best wins (~39 ACPL, 48% Top-1, 5/5 small-sample critical hits) must NOT false-positive!
  const cherryPickedHumanAudit = summarizeDeepFairPlayAudits({
    playerRating: 1350,
    title: null,
    gameAudits: [
      {
        gameId: 'g3',
        url: 'https://www.chess.com/game/live/g3',
        opponentUsername: 'SolidOpp',
        opponentRating: 1355,
        playerRating: 1350,
        timeClass: 'rapid',
        moveCount: 35,
        endTimeUnix: nowUnix,
        movesAnalyzed: 20,
        acpl: 39.4,
        top1Rate: 48,
        top2Rate: 65,
        criticalMovesCount: 5,
        criticalTop1Rate: 100,
        criticalTop2Rate: 100,
        behindMovesCount: 0,
        behindAcpl: null,
        normalAcpl: 39.4,
        comebackShiftDetected: false,
        pauseBeforeCriticalTopCount: 1,
        movePoints: Array.from({ length: 20 }, (_, idx) => ({
          ply: idx * 2 + 11,
          moveNumber: idx + 6,
          san: 'Nf3',
          thinkSec: idx % 3 === 0 ? 12.0 : 2.5,
          cpLoss: idx < 10 ? 0 : 79,
          winProbLoss: idx < 10 ? 0 : 5,
          isCriticalPosition: idx < 5,
          matchedTop1: idx < 10,
          matchedTop2: idx < 13,
          wasBehindBefore: false,
        })),
      },
    ],
  });
  assert(
    cherryPickedHumanAudit.deepLevel === 'normal' && cherryPickedHumanAudit.deepAnomalyScore < 30,
    `Deep Fair-Play cherry-pick calibration keeps clean 1350 top-4 wins Normal (got ${cherryPickedHumanAudit.deepAnomalyScore}/100, ${cherryPickedHumanAudit.deepLevel})`
  );

  const deepMd = buildScoutingMarkdown(tourneyRep, null, null, smartCheaterAudit);
  assert(
    deepMd.includes('Deep Fair-Play Scan (Stockfish WASM)') &&
      deepMd.includes('Posisi Kritis'),
    'buildScoutingMarkdown exports Deep Fair-Play Stockfish Scan metrics cleanly'
  );
}

// 13. Tournament Batch Mode: Smart Auto-Parser, WhatsApp Summary, CSV Formula Protection & Proxy Config
{
  const rawWaList = [
    'DAFTAR PESERTA TURNAMEN CATUR',
    '========================',
    '1. Nama : Ridwanchess✅',
    'No hp : 0812-3456-7890',
    '2. Nama :Thezack99✅',
    'No WA : +62 813-9876-5432',
    '3. Nama :   Hikaru🔥  ',
    '6285712345678',
    '4. Nama : Christiano Alexander',
    '5. Nama : ridwanchess☑️',
    '6. Nama : ab',
    '123. Nama :',
    '124.',
    '125. -',
    '7. https://www.chess.com/member/MagnusCarlsen?tab=stats',
    '8. Nama : Player_One-99 / 081900112233',
    '9,GothamChess,082112345678',
    'Username,No HP',
    '10. @DanielNaroditsky',
  ].join('\n');

  const parsed = parseTournamentParticipants(rawWaList);
  const validNames = parsed.valid.map((v) => v.username);

  assert(
    validNames.length === 7 &&
      validNames[0] === 'Ridwanchess' &&
      validNames[1] === 'Thezack99' &&
      validNames[2] === 'Hikaru' &&
      validNames[3] === 'MagnusCarlsen' &&
      validNames[4] === 'Player_One-99' &&
      validNames[5] === 'GothamChess' &&
      validNames[6] === 'DanielNaroditsky',
    `parseTournamentParticipants extracts 7 clean valid usernames from WA/URL/CSV mix (got: ${validNames.join(', ')})`
  );

  // Case-insensitive duplicate detection ("ridwanchess☑️" duplicates "Ridwanchess✅")
  assert(
    parsed.duplicates.length === 1 &&
      parsed.duplicates[0].normalized === 'ridwanchess' &&
      parsed.duplicates[0].firstLineNumber === 3,
    `parseTournamentParticipants detects case-insensitive duplicate ridwanchess (count=${parsed.duplicates.length})`
  );

  // Invalid format detection (spaces in "Christiano Alexander" + too short "ab")
  assert(
    parsed.invalid.length === 2 &&
      parsed.invalid[0].rawCandidate === 'Christiano Alexander' &&
      parsed.invalid[0].reason.toLowerCase().includes('spasi') &&
      parsed.invalid[1].rawCandidate === 'ab',
    `parseTournamentParticipants flags space-containing & too-short usernames (${parsed.invalid
      .map((i) => i.rawCandidate)
      .join(' | ')})`
  );

  // Privacy guard: phone lines & inline phones stripped, NEVER leaked into valid/invalid/duplicates
  const allParsedStrings = [
    ...parsed.valid.map((v) => v.username),
    ...parsed.duplicates.map((d) => d.username),
    ...parsed.invalid.map((i) => i.rawCandidate),
  ].join(' ');
  assert(
    parsed.strippedPhoneLinesCount >= 5 &&
      !allParsedStrings.includes('0812') &&
      !allParsedStrings.includes('813') &&
      !allParsedStrings.includes('0819') &&
      !allParsedStrings.includes('0821') &&
      !allParsedStrings.includes('62857'),
    `parseTournamentParticipants strips all phone numbers strictly in RAM (stripped=${parsed.strippedPhoneLinesCount})`
  );

  // Empty slots skipped cleanly ("123. Nama :", "124.", "125. -")
  assert(
    parsed.skippedEmptySlotsCount === 3,
    `parseTournamentParticipants skips empty registration slots cleanly (skipped=${parsed.skippedEmptySlotsCount})`
  );

  // Validator edge cases
  assert(
    validateChessComUsernameCandidate('Valid_User-123').valid &&
      !validateChessComUsernameCandidate('Has Space').valid &&
      !validateChessComUsernameCandidate('a'.repeat(26)).valid &&
      !validateChessComUsernameCandidate('bad$char').valid,
    'validateChessComUsernameCandidate enforces ^[a-zA-Z0-9_-]{3,25}$ accurately'
  );

  // WhatsApp Summary & CSV Formula Injection protection
  const sampleBatchRows: TournamentBatchAccountRow[] = [
    {
      id: '1',
      username: 'SuspectAlpha',
      normalized: 'suspectalpha',
      status: 'done',
      fromCache: false,
      anomalyIndex: 74,
      fairPlayLevel: 'high',
      fairPlayLevelLabel: 'Anomali Tinggi',
      isOfficiallyBanned: false,
      eloRapid: 1820,
      gamesCount: 42,
      statusNote: 'Anomali Tinggi',
    },
    {
      id: '2',
      username: 'CleanPlayer',
      normalized: 'cleanplayer',
      status: 'done',
      fromCache: true,
      anomalyIndex: 18,
      fairPlayLevel: 'normal',
      fairPlayLevelLabel: 'Normal',
      isOfficiallyBanned: false,
      eloRapid: 1450,
      gamesCount: 60,
      statusNote: 'Normal · Cache',
    },
    {
      id: '3',
      username: 'GhostUser404',
      normalized: 'ghostuser404',
      status: 'not_found_404',
      fromCache: false,
      anomalyIndex: null,
      fairPlayLevel: null,
      fairPlayLevelLabel: null,
      isOfficiallyBanned: false,
      eloRapid: null,
      gamesCount: 0,
      statusNote: 'Tidak ditemukan (404)',
    },
  ];

  const waText = buildTournamentWhatsAppSummary({
    rows: sampleBatchRows,
    invalidItems: [
      { id: 'inv-1', rawCandidate: '=CMD|"/C calc"!A0', reason: 'Karakter tidak valid', lineNumber: 4 },
    ],
    threshold: 50,
  });
  assert(
    waText.includes('1. SuspectAlpha — 74%') &&
      !waText.includes('CleanPlayer') &&
      waText.includes('GhostUser404 (Tidak ditemukan (404))') &&
      waText.includes('Perlu Cek Manual'),
    'buildTournamentWhatsAppSummary filters >= threshold and lists manual-check items separately'
  );

  const csvOut = buildTournamentResultsCsv({
    rows: sampleBatchRows,
    invalidItems: [
      { id: 'inv-1', rawCandidate: '=CMD("calc")', reason: 'Karakter tidak valid', lineNumber: 4 },
    ],
  });
  assert(
    csvOut.startsWith('username,anomaly_index,status,elo_rapid,games_count,note') &&
      csvOut.includes('SuspectAlpha,74,Anomali Tinggi,1820,42,Anomali Tinggi') &&
      csvOut.includes(`"'=CMD(""calc"")"`),
    'buildTournamentResultsCsv generates RFC-4180 CSV with Excel formula-injection neutralization'
  );

  const mdOut = buildTournamentResultsMarkdown({
    rows: sampleBatchRows,
    invalidItems: [
      { id: 'inv-1', rawCandidate: 'Bad|Name<script>', reason: 'Karakter tidak valid', lineNumber: 4 },
    ],
    threshold: 50,
    generatedAtIso: '2027-01-03T00:45:00Z',
  });
  assert(
    mdOut.includes('# Laporan Screening Turnamen Chess.com — Karsa Catur') &&
      mdOut.includes('## 1. Akun Terdeteksi (Indeks Anomali >= 50%)') &&
      mdOut.includes('| 1 | SuspectAlpha | **74%** | Anomali Tinggi | 1820 | 42 |') &&
      mdOut.includes('## 2. Daftar Lengkap Hasil Screening') &&
      mdOut.includes('## 3. Gagal Diproses / Perlu Cek Manual') &&
      mdOut.includes('GhostUser404') &&
      mdOut.includes('Bad\\|Namescript') &&
      !mdOut.includes('<script>') &&
      mdOut.includes('Catatan Fair Play'),
    'buildTournamentResultsMarkdown exports clean sanitized Markdown tables, manual checks, and disclaimer'
  );

  // Proxy URL validation & rewriting
  assert(
    normalizeChessComApiBaseUrl('https://proxy.karsa.workers.dev/pub/') ===
      'https://proxy.karsa.workers.dev/pub' &&
      normalizeChessComApiBaseUrl('http://localhost:8787/pub') === 'http://localhost:8787/pub' &&
      normalizeChessComApiBaseUrl('http://evil.example.com/pub') === null &&
      normalizeChessComApiBaseUrl('javascript:alert(1)') === null,
    'normalizeChessComApiBaseUrl permits only https:// and local dev http://localhost'
  );

  const rewritten = rewriteChessComApiUrl(
    `${DEFAULT_CHESS_COM_API_BASE}/player/thegreattomo/games/2026/12`,
    'https://proxy.karsa.workers.dev/pub'
  );
  assert(
    rewritten === 'https://proxy.karsa.workers.dev/pub/player/thegreattomo/games/2026/12',
    'rewriteChessComApiUrl rewrites monthly archive URLs to optional proxy base cleanly'
  );
}

console.log('\nAll scouting, dual-player review & tournament batch verification checks passed!');
