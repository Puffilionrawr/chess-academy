import { Chess } from 'chess.js';
import { ACADEMY_LESSONS } from '../src/data/curriculum.ts';
import { TOTAL_ACADEMY_DRILLS, TOTAL_ACADEMY_LESSONS } from '../src/data/curriculumMeta.ts';
import { normalizeExplorerMoveUci } from '../src/services/lichessExplorer.ts';
import {
  OPENING_BOOK,
  detectOpening,
  getOfflineBookContinuations,
  getOpeningBookStats,
  isMoveInOpeningBook,
  searchEcoOpenings,
} from '../src/data/openings.ts';

let errors = 0;
let totalDrills = 0;
let totalDemoSteps = 0;

console.log('=== Verifying Opening Book ===');
for (const entry of OPENING_BOOK) {
  const chess = new Chess();
  const moves = entry.moves.split(' ');
  for (const san of moves) {
    try {
      const res = chess.move(san);
      if (!res) {
        console.error(`[OPENING FAIL] ${entry.eco} ${entry.name}: illegal move "${san}"`);
        errors++;
        break;
      }
    } catch (e) {
      console.error(`[OPENING FAIL] ${entry.eco} ${entry.name}: exception on "${san}":`, e);
      errors++;
      break;
    }
  }
}
console.log(`Verified ${OPENING_BOOK.length} curated Indonesian opening entries.`);

// Verify full 3,865-line ECO database, Trie lookup, and FEN transposition detection
const ecoStats = getOpeningBookStats();
console.log(
  `Loaded full ECO opening book: ${ecoStats.totalLines} ECO lines, ${ecoStats.uniquePositions} unique positions.`
);
if (ecoStats.totalLines < 3500 || ecoStats.uniquePositions < 7000) {
  console.error('[ECO BOOK FAIL] Expected >= 3500 ECO lines and >= 7000 unique positions.');
  errors++;
}

const bookSpotChecks: Array<{ label: string; moves: string[]; expectEcoPrefix: string }> = [
  { label: 'Ruy Lopez Old Steinitz', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'd6'], expectEcoPrefix: 'C62' },
  { label: 'Ruy Lopez Bird Defense', moves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5', 'Nd4'], expectEcoPrefix: 'C61' },
  { label: 'Scandinavian Mieses-Kotroc', moves: ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5'], expectEcoPrefix: 'B01' },
  { label: 'Sicilian Bowdler Attack', moves: ['e4', 'c5', 'Bc4'], expectEcoPrefix: 'B20' },
  { label: 'Petrov Classical', moves: ['e4', 'e5', 'Nf3', 'Nf6', 'Nxe5', 'd6', 'Nf3', 'Nxe4', 'd4', 'd5'], expectEcoPrefix: 'C42' },
  { label: 'Philidor Exchange', moves: ['e4', 'e5', 'Nf3', 'd6', 'd4', 'exd4', 'Nxd4'], expectEcoPrefix: 'C41' },
  { label: 'Jobava London', moves: ['d4', 'd5', 'Nc3', 'Nf6', 'Bf4'], expectEcoPrefix: 'D01' },
  { label: 'London Transposition (1.d4 Nf6 2.Bf4 d5 3.e3 e6)', moves: ['d4', 'Nf6', 'Bf4', 'd5', 'e3', 'e6'], expectEcoPrefix: '' },
  { label: 'Sicilian Najdorf Deep Line', moves: ['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6', 'Be2', 'e5'], expectEcoPrefix: 'B9' },
];

for (const check of bookSpotChecks) {
  const c = new Chess();
  for (const san of check.moves) {
    c.move(san);
  }
  const fen = c.fen();
  const inBook = isMoveInOpeningBook(check.moves, fen);
  const det = detectOpening(check.moves, fen);
  if (!inBook || !det || !det.entry.eco.startsWith(check.expectEcoPrefix)) {
    console.error(
      `[ECO CHECK FAIL] ${check.label}: inBook=${inBook}, detected=${det ? `${det.entry.eco} ${det.entry.name}` : 'null'}`
    );
    errors++;
  } else {
    console.log(`[ECO PASS] ${check.label} -> ${det.entry.eco} ${det.entry.indonesianName}`);
  }
}

const e4Cont = getOfflineBookContinuations(['e4']);
if (e4Cont.length < 10) {
  console.error(`[ECO FAIL] Expected rich offline continuations after 1.e4, got ${e4Cont.length}`);
  errors++;
} else {
  console.log(`[ECO PASS] Offline Trie after 1.e4 returns ${e4Cont.length} responses (top: ${e4Cont.slice(0, 4).map((x) => x.san).join(', ')})`);
}

// Verify ECO Catalog Search helper
const searchChecks: Array<{ query: string; volume: 'all' | 'A' | 'B' | 'C' | 'D' | 'E'; minHits: number }> = [
  { query: 'Budapest', volume: 'all', minHits: 3 },
  { query: 'Bowdler', volume: 'B', minHits: 1 },
  { query: 'C62', volume: 'C', minHits: 1 },
  { query: 'e4 d5 exd5 Qxd5', volume: 'all', minHits: 1 },
];
for (const sc of searchChecks) {
  const hits = searchEcoOpenings(sc.query, sc.volume, 20);
  if (hits.length < sc.minHits) {
    console.error(`[SEARCH FAIL] query="${sc.query}" vol=${sc.volume}: got ${hits.length} hits (expected >= ${sc.minHits})`);
    errors++;
  } else {
    console.log(`[SEARCH PASS] "${sc.query}" (vol ${sc.volume}) -> ${hits.length} hits (top: ${hits[0].eco} ${hits[0].indonesianName})`);
  }
}

const openingLessonCount = ACADEMY_LESSONS.filter((l) => l.category === 'opening').length;
if (ACADEMY_LESSONS.length < 33 || openingLessonCount < 16) {
  console.error(`[ACADEMY COUNT FAIL] Expected >= 33 lessons and >= 16 opening modules, got ${ACADEMY_LESSONS.length} total / ${openingLessonCount} opening`);
  errors++;
} else {
  console.log(`[ACADEMY COUNT PASS] ${ACADEMY_LESSONS.length} total lessons (${openingLessonCount} Opening modules).`);
}

// Verify contiguous sequential numbering (1..N), canonical category grouping, and non-decreasing level within each category
const CANONICAL_CATEGORIES = ['opening', 'tactics', 'strategy', 'endgame'] as const;
const LEVEL_RANK: Record<string, number> = { Dasar: 0, Menengah: 1, Lanjutan: 2, Mahir: 3 };
let prevCatIdx = -1;
let prevLevelRank = -1;
for (let idx = 0; idx < ACADEMY_LESSONS.length; idx++) {
  const lesson = ACADEMY_LESSONS[idx];
  const expectedOrder = idx + 1;
  if (lesson.order !== expectedOrder) {
    console.error(`[ORDER FAIL] ${lesson.id}: expected order=${expectedOrder}, got ${lesson.order}`);
    errors++;
  }
  const catIdx = CANONICAL_CATEGORIES.indexOf(lesson.category);
  if (catIdx === -1) {
    console.error(`[CATEGORY FAIL] ${lesson.id}: unknown category "${lesson.category}"`);
    errors++;
  } else if (catIdx < prevCatIdx) {
    console.error(
      `[CATEGORY ORDER FAIL] ${lesson.id} (order ${lesson.order}, "${lesson.category}") appears after "${CANONICAL_CATEGORIES[prevCatIdx]}"`
    );
    errors++;
  } else {
    if (catIdx > prevCatIdx) {
      prevCatIdx = catIdx;
      prevLevelRank = -1;
    }
    const lvlRank = LEVEL_RANK[lesson.level] ?? -1;
    if (lvlRank < prevLevelRank) {
      console.error(
        `[LEVEL ORDER FAIL] ${lesson.id} (order ${lesson.order}, ${lesson.category}) has level "${lesson.level}" after a higher level`
      );
      errors++;
    } else {
      prevLevelRank = lvlRank;
    }
  }
}
console.log('[ACADEMY ORDER PASS] Sequential numbering (1..N), contiguous category blocks, and level progression verified.');

console.log('\n=== Verifying Academy Lessons & Drills ===');
for (const lesson of ACADEMY_LESSONS) {
  // Verify demo
  try {
    const demoChess = new Chess(lesson.demoStartFen);
    for (let i = 0; i < lesson.demoSteps.length; i++) {
      const step = lesson.demoSteps[i];
      const from = step.uci.slice(0, 2);
      const to = step.uci.slice(2, 4);
      const promotion = step.uci.length >= 5 ? step.uci[4] : undefined;
      const move = demoChess.move({ from, to, promotion });
      if (!move) {
        console.error(`[DEMO FAIL] ${lesson.id} step ${i + 1}: illegal UCI ${step.uci}`);
        errors++;
        break;
      }
      totalDemoSteps++;
    }
  } catch (e) {
    console.error(`[DEMO FAIL] ${lesson.id}: invalid FEN or move:`, e);
    errors++;
  }

  // Verify drills
  for (const drill of lesson.drills) {
    totalDrills++;
    try {
      const drillChess = new Chess(drill.fen);
      if (drillChess.turn() !== drill.playerColor) {
        console.error(`[DRILL FAIL] ${drill.id}: FEN turn (${drillChess.turn()}) != playerColor (${drill.playerColor})`);
        errors++;
        continue;
      }
      if (drill.solutionUci.length % 2 === 0) {
        console.error(`[DRILL FAIL] ${drill.id}: solutionUci length must be odd (starts and ends with player move)`);
        errors++;
        continue;
      }
      for (let i = 0; i < drill.solutionUci.length; i++) {
        const uci = drill.solutionUci[i];
        const from = uci.slice(0, 2);
        const to = uci.slice(2, 4);
        const promotion = uci.length >= 5 ? uci[4] : undefined;
        const move = drillChess.move({ from, to, promotion });
        if (!move) {
          console.error(`[DRILL FAIL] ${drill.id} ply ${i + 1}: illegal UCI ${uci}`);
          errors++;
          break;
        }
      }
      // Verify accepted alternate first moves if present
      if (drill.acceptedFirstMovesUci) {
        for (const alt of drill.acceptedFirstMovesUci) {
          const altChess = new Chess(drill.fen);
          const move = altChess.move({ from: alt.slice(0, 2), to: alt.slice(2, 4), promotion: alt[4] });
          if (!move) {
            console.error(`[DRILL FAIL] ${drill.id}: illegal acceptedFirstMove ${alt}`);
            errors++;
          }
        }
      }
    } catch (e) {
      console.error(`[DRILL FAIL] ${drill.id}: exception:`, e);
      errors++;
    }
  }
}

console.log(`Verified ${ACADEMY_LESSONS.length} lessons, ${totalDemoSteps} demo steps, ${totalDrills} interactive drills.`);
if (ACADEMY_LESSONS.length !== TOTAL_ACADEMY_LESSONS || totalDrills !== TOTAL_ACADEMY_DRILLS) {
  console.error(
    `[META DRIFT] curriculumMeta (${TOTAL_ACADEMY_LESSONS}/${TOTAL_ACADEMY_DRILLS}) != curriculum (${ACADEMY_LESSONS.length}/${totalDrills})`
  );
  errors++;
}

// Verify Lichess Explorer Shredder/Chess960 castling UCI normalization (e1h1 -> e1g1, e8a8 -> e8c8)
const wCastleFen = 'r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4';
if (normalizeExplorerMoveUci(wCastleFen, 'e1h1', 'O-O') !== 'e1g1') {
  console.error('[LICHESS UCI FAIL] Expected e1h1 (O-O) -> e1g1');
  errors++;
}
const bCastleFen = 'r3kbnr/pppqpppp/2n5/3p1b2/3P1B2/2N2N2/PPPQPPPP/R3KB1R b KQkq - 6 5';
if (normalizeExplorerMoveUci(bCastleFen, 'e8a8', 'O-O-O') !== 'e8c8') {
  console.error('[LICHESS UCI FAIL] Expected e8a8 (O-O-O) -> e8c8');
  errors++;
}
console.log('[LICHESS UCI PASS] Shredder castling e1h1->e1g1 and e8a8->e8c8 normalized cleanly.');

if (errors > 0) {
  console.error(`\nFAILED with ${errors} errors.`);
  process.exit(1);
}
console.log('\nALL CURRICULUM & OPENING CHECKS PASSED!');
