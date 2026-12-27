import { Chess } from 'chess.js';
import { evaluateFideStatus } from '../src/utils/fideRules.ts';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    console.error(`[FAIL] ${msg}`);
    process.exit(1);
  }
  console.log(`[PASS] ${msg}`);
}

// 1. Threefold repetition = claimable, NOT automatic over; Fivefold = automatic over
{
  const chess = new Chess();
  const fens = [chess.fen()];
  const cycle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];

  // 2 cycles -> starting position appeared 3 times
  for (let c = 0; c < 2; c++) {
    for (const san of cycle) {
      chess.move(san);
      fens.push(chess.fen());
    }
  }
  const s3 = evaluateFideStatus(fens);
  assert(!s3.isAutomaticOver, '3-fold repetition is NOT forced automatic draw under FIDE Art. 9.2');
  assert(s3.claim.canClaimThreefold && s3.claim.repetitionCount === 3, '3-fold repetition unlocks draw claim (count=3)');

  // 2 more cycles -> starting position appeared 5 times
  for (let c = 0; c < 2; c++) {
    for (const san of cycle) {
      chess.move(san);
      fens.push(chess.fen());
    }
  }
  const s5 = evaluateFideStatus(fens);
  assert(s5.isAutomaticOver && s5.outcome === 'fivefold-repetition', '5-fold repetition triggers mandatory draw under FIDE Art. 9.6.1');
}

// 2. 50-move rule (halfmove=100) claimable vs 75-move rule (halfmove=150) mandatory
{
  const fen50 = '4k3/8/8/8/8/8/4R3/4K3 w - - 100 70';
  const s50 = evaluateFideStatus([fen50]);
  assert(!s50.isAutomaticOver, '50-move rule (100 plies) is claimable, NOT automatic draw under FIDE Art. 9.3');
  assert(s50.claim.canClaimFiftyMove && s50.claim.fullMovesWithoutProgress === 50, '50-move claim active at halfmoveClock=100');

  const fen75 = '4k3/8/8/8/8/8/4R3/4K3 w - - 150 95';
  const s75 = evaluateFideStatus([fen75]);
  assert(s75.isAutomaticOver && s75.outcome === 'seventyfive-move', '75-move rule (150 plies) triggers mandatory draw under FIDE Art. 9.6.2');
}

// 3. Checkmate takes precedence even at halfmoveClock=150!
{
  const fenMate75 = '4k2R/8/4K3/8/8/8/8/8 b - - 150 95';
  const sMate = evaluateFideStatus([fenMate75]);
  assert(sMate.isAutomaticOver && sMate.outcome === 'checkmate' && sMate.winner === 'w', 'Checkmate overrides 75-move rule per FIDE Art. 9.6');
}

// 4. Stalemate & Dead Position (K+B vs K, same-color bishops)
{
  const fenStale = '7k/5Q2/6K1/8/8/8/8/8 b - - 4 40';
  const sStale = evaluateFideStatus([fenStale]);
  assert(sStale.isAutomaticOver && sStale.outcome === 'stalemate', 'Stalemate triggers automatic draw per FIDE Art. 5.2.1');

  const fenDead = '4k3/8/2b5/8/8/5B2/8/4K3 w - - 0 40'; // c6 (light: 2+5=7 odd) & f3 (light: 5+2=7 odd) -> same color bishops!
  const sDead = evaluateFideStatus([fenDead]);
  assert(sDead.isAutomaticOver && sDead.outcome === 'dead-position', 'Same-color K+B vs K+B triggers FIDE Art. 5.2.2 dead position');
}

console.log('\nALL FIDE RULES VERIFICATION TESTS PASSED!');
