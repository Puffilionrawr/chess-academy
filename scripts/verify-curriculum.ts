import { Chess } from 'chess.js';
import { ACADEMY_LESSONS } from '../src/data/curriculum.ts';
import { OPENING_BOOK } from '../src/data/openings.ts';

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
console.log(`Verified ${OPENING_BOOK.length} opening book entries.`);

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
if (errors > 0) {
  console.error(`\nFAILED with ${errors} errors.`);
  process.exit(1);
}
console.log('\nALL CURRICULUM & OPENING CHECKS PASSED!');
