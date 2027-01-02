import { Chess } from 'chess.js';
import {
  classifyMove,
  computeAverageAccuracy,
  effectiveMoveAccuracyLoss,
} from '../src/utils/chessHelpers.ts';
import {
  detectMoveSacrificeAndRecapture,
  extractTacticalFacts,
  findHangingPieces,
} from '../src/services/tacticalAnalyzer.ts';
import { parsePgnForReview } from '../src/services/gameReviewAnalyzer.ts';

function assertEq(actual: string, expected: string, label: string) {
  if (actual !== expected) {
    console.error(`[FAIL] ${label}: expected "${expected}", got "${actual}"`);
    process.exit(1);
  }
  console.log(`[PASS] ${label} -> ${actual}`);
}

// 1. Book
assertEq(
  classifyMove({
    playedUci: 'e2e4',
    bestMoveUci: 'd2d4',
    winProbLoss: 1.0,
    cpLoss: 15,
    inBook: true,
    evalBeforeWinPct: 54,
    evalAfterWinPct: 53,
  }),
  'book',
  'Book move'
);

// 2. Brilliant (!!) - genuine sacrifice in balanced/tactical position
assertEq(
  classifyMove({
    playedUci: 'g5f7',
    bestMoveUci: 'g5f7',
    winProbLoss: 0,
    cpLoss: 0,
    inBook: false,
    evalBeforeWinPct: 68,
    evalAfterWinPct: 68,
    isSacrifice: true,
    wasInCheckBefore: false,
    secondBestGapWinPct: 18,
    secondBestGapCp: 240,
  }),
  'brilliant',
  'Brilliant piece sacrifice (Fried Liver style)'
);

// 3. Not Brilliant if already completely winning (+10 / 97% EP)
assertEq(
  classifyMove({
    playedUci: 'g5f7',
    bestMoveUci: 'g5f7',
    winProbLoss: 0,
    cpLoss: 0,
    inBook: false,
    evalBeforeWinPct: 97,
    evalAfterWinPct: 97,
    isSacrifice: true,
    wasInCheckBefore: false,
    secondBestGapWinPct: 5,
    secondBestGapCp: 100,
  }),
  'best',
  'Sacrifice when already +10 is Best, not Brilliant'
);

// 4. Great Move (!) - critical only move (PV #2 far worse)
assertEq(
  classifyMove({
    playedUci: 'd1f3',
    bestMoveUci: 'd1f3',
    winProbLoss: 0,
    cpLoss: 0,
    inBook: false,
    evalBeforeWinPct: 55,
    evalAfterWinPct: 55,
    isSacrifice: false,
    secondBestGapWinPct: 22,
    secondBestGapCp: 260,
    legalMoveCount: 15,
  }),
  'great',
  'Great Move (only move saving/winning position)'
);

// 5. Forced single legal move is Best, never Great
assertEq(
  classifyMove({
    playedUci: 'g8h8',
    bestMoveUci: 'g8h8',
    winProbLoss: 0,
    cpLoss: 0,
    inBook: false,
    evalBeforeWinPct: 50,
    evalAfterWinPct: 50,
    secondBestGapWinPct: 50,
    legalMoveCount: 1,
  }),
  'best',
  'Single forced legal move is Best, not Great'
);

// 6. Excellent & Good & Inaccuracy & Mistake
assertEq(
  classifyMove({
    playedUci: 'b1c3',
    bestMoveUci: 'g1f3',
    winProbLoss: 1.4,
    cpLoss: 20,
    inBook: false,
    evalBeforeWinPct: 55,
    evalAfterWinPct: 53.6,
  }),
  'excellent',
  'Excellent (1.4% EP loss)'
);

assertEq(
  classifyMove({
    playedUci: 'd2d3',
    bestMoveUci: 'd2d4',
    winProbLoss: 3.8,
    cpLoss: 50,
    inBook: false,
    evalBeforeWinPct: 55,
    evalAfterWinPct: 51.2,
  }),
  'good',
  'Good (3.8% EP loss)'
);

assertEq(
  classifyMove({
    playedUci: 'a2a3',
    bestMoveUci: 'd2d4',
    winProbLoss: 7.5,
    cpLoss: 95,
    inBook: false,
    evalBeforeWinPct: 55,
    evalAfterWinPct: 47.5,
  }),
  'inaccuracy',
  'Inaccuracy (7.5% EP loss)'
);

assertEq(
  classifyMove({
    playedUci: 'f2f3',
    bestMoveUci: 'g1f3',
    winProbLoss: 15.0,
    cpLoss: 185,
    inBook: false,
    evalBeforeWinPct: 55,
    evalAfterWinPct: 40,
  }),
  'mistake',
  'Mistake (15% EP loss)'
);

// 7. Miss (✕) - missed a winning blow from +3.5 (80% EP) down to equal (52% EP), NOT losing!
assertEq(
  classifyMove({
    playedUci: 'h2h3',
    bestMoveUci: 'd1h5',
    winProbLoss: 28.0,
    cpLoss: 320,
    inBook: false,
    evalBeforeWinPct: 80,
    evalAfterWinPct: 52,
  }),
  'miss',
  'Miss (missed winning blow while staying equal)'
);

// 8. Blunder (??) - threw equal game (52% EP) into lost game (18% EP)
assertEq(
  classifyMove({
    playedUci: 'd1f3',
    bestMoveUci: 'e1g1',
    winProbLoss: 34.0,
    cpLoss: 450,
    inBook: false,
    evalBeforeWinPct: 52,
    evalAfterWinPct: 18,
  }),
  'blunder',
  'Blunder (dropped from equal into lost)'
);

// 9. Game 190323796252 regression suite (passive sacrifice, active sacrifice at -6.5, obvious recaptures, equal trades)
const regPgn =
  '1. e4 c5 2. Nc3 e6 3. Nf3 Nc6 4. g3 d6 5. Bg2 Nf6 6. d3 Be7 7. Bg5 h6 8. Bh4 g5 9. Bxg5 hxg5 10. Nxg5 Rg8 11. Nf3 Bd7 12. Qe2 Qb6 13. O-O-O Nd4 14. Nxd4 cxd4 15. Nb1 Rc8 16. Na3 d5 17. e5 Ng4 18. Bh3 Bxa3 19. bxa3 Ba4 20. Rd2 Qc5 21. Kd1 Ne3+ 22. fxe3 dxe3 23. d4 Qc3 24. Rd3 Qa1# 0-1';
const parsedReg = parsePgnForReview(regPgn);

function analyzeStep(ply: number, bestMoveUci: string, afterBestMoveUci: string | null = null) {
  const step = parsedReg.steps[ply - 1];
  const facts = extractTacticalFacts({
    fenBefore: step.fenBefore,
    fenAfter: step.fenAfter,
    moveSan: step.san,
    moveUci: step.uci,
    movingColor: step.color,
    ply: step.ply,
    sanHistoryIncludingCurrent: step.sanHistory,
    previousPieceMovesInOpening: step.previousPieceTargetsInOpening,
    evalBefore: { cp: 0, mate: null },
    evalAfter: { cp: 0, mate: null },
    bestMoveSan: null,
  });
  return {
    step,
    facts,
    sac: detectMoveSacrificeAndRecapture({
      fenBefore: step.fenBefore,
      toSquare: step.to,
      capturedPiece: facts.capturedPiece,
      playerHangingPiecesAfter: facts.playerHangingPiecesAfter,
      bestMoveUci,
      afterBestMoveUci,
      previousMoveToSquare: step.previousMoveToSquare,
    }),
  };
}

// 9...hxg5 (ply 18) & 14...cxd4 (ply 28) are obvious recaptures -> Best, NEVER Great!
const ply18 = analyzeStep(18, 'h6g5', 'f3g5');
assertEq(String(ply18.sac.isObviousRecapture), 'true', '9...hxg5 flagged as obvious recapture');
assertEq(
  classifyMove({
    playedUci: ply18.step.uci,
    bestMoveUci: 'h6g5',
    winProbLoss: 0.7,
    cpLoss: 10,
    inBook: false,
    evalBeforeWinPct: 82,
    evalAfterWinPct: 81.3,
    isSacrifice: ply18.sac.isSacrifice,
    isObviousRecapture: ply18.sac.isObviousRecapture,
    secondBestGapWinPct: 30,
    secondBestGapCp: 350,
  }),
  'best',
  '9...hxg5 obvious recapture is Best, not Great'
);

const ply28 = analyzeStep(28, 'c5d4', 'c3b1');
assertEq(String(ply28.sac.isObviousRecapture), 'true', '14...cxd4 flagged as obvious recapture');
assertEq(
  classifyMove({
    playedUci: ply28.step.uci,
    bestMoveUci: 'c5d4',
    winProbLoss: 0,
    cpLoss: 0,
    inBook: false,
    evalBeforeWinPct: 88,
    evalAfterWinPct: 89,
    isSacrifice: ply28.sac.isSacrifice,
    isObviousRecapture: ply28.sac.isObviousRecapture,
    secondBestGapWinPct: 35,
    secondBestGapCp: 400,
  }),
  'best',
  '14...cxd4 obvious recapture is Best, not Great'
);

// 18...Bxa3 (ply 36): equal 3-for-3 Knight trade is NOT a sacrifice
const ply36 = analyzeStep(36, 'e7a3', 'b2a3');
assertEq(String(ply36.sac.isSacrifice), 'false', '18...Bxa3 equal piece trade is NOT a sacrifice');

// 19...Ba4 (ply 38): passive sacrifice leaving Ng4 en prise; even when beforeBestMove flips to Nh6 (g4h6),
// White's best reply after 19...Ba4 is 20.Bxg4 (h3g4), proving Ng4 is genuinely sacrificed in PV -> Brilliant!
const ply38 = analyzeStep(38, 'g4h6', 'h3g4');
assertEq(String(ply38.sac.isPassiveSacrifice), 'true', '19...Ba4 detected as passive sacrifice of Ng4 (PV accepts via 20.Bxg4)');
assertEq(
  classifyMove({
    playedUci: ply38.step.uci,
    bestMoveUci: 'g4h6',
    winProbLoss: 1.5,
    cpLoss: 40,
    inBook: false,
    evalBeforeWinPct: 90.8,
    evalAfterWinPct: 89.3,
    isSacrifice: ply38.sac.isSacrifice,
    isObviousRecapture: ply38.sac.isObviousRecapture,
    wasInCheckBefore: false,
    secondBestGapWinPct: 1,
    secondBestGapCp: 30,
  }),
  'brilliant',
  '19...Ba4 passive sacrifice classifies as Brilliant (!!)'
);

// 20...Qc5 (ply 40): Ng4 was already hanging before move 20 and White's best reply is 21.Kd1 (c1d1), NOT taking g4 -> NOT duplicate Brilliant spam!
const ply40 = analyzeStep(40, 'g4e3', 'c1d1');
assertEq(String(ply40.sac.isSacrifice), 'false', '20...Qc5 NOT flagged as duplicate passive sacrifice when PV reply is Kd1');

// 21...Ne3+ (ply 42): active Knight sacrifice at -7.0 (92.9% EP) -> Brilliant!
const ply42 = analyzeStep(42, 'g4e3', 'f2e3');
assertEq(String(ply42.sac.isSacrifice), 'true', '21...Ne3+ detected as active sacrifice');
assertEq(
  classifyMove({
    playedUci: ply42.step.uci,
    bestMoveUci: 'g4e3',
    winProbLoss: 0.6,
    cpLoss: 20,
    inBook: false,
    evalBeforeWinPct: 91.6,
    evalAfterWinPct: 91.0,
    isSacrifice: ply42.sac.isSacrifice,
    isObviousRecapture: ply42.sac.isObviousRecapture,
    wasInCheckBefore: false,
    secondBestGapWinPct: 2,
    secondBestGapCp: 40,
  }),
  'brilliant',
  '21...Ne3+ active sacrifice classifies as Brilliant (!!)'
);

// 10. Accuracy penalty for allowedMate & harmonic blending
const mateEffLoss = effectiveMoveAccuracyLoss({ winProbLoss: 6.2, allowedMate: true });
assertEq(String(mateEffLoss >= 55), 'true', 'allowedMate boosts effective accuracy loss to >= 55');
const whiteAcc = computeAverageAccuracy([
  0, 0, 0, 4.5, 0.7, 1.5, 2.1, 24.5, 5.7, 0, 2.8, 1.0, 2.2, 3.9, 0, 3.0, 0, 0, 1.0, 2.1, 1.6, 1.3, 1.7, mateEffLoss,
]);
assertEq(
  String(whiteAcc >= 65 && whiteAcc <= 78),
  'true',
  `Blended accuracy with mate-in-1 blunder lands realistically near Chess.com 71% (got ${whiteAcc}%)`
);

// 11. Audit regression: walking into forced mate from an already-losing position (<= 5% EP) is ALWAYS Blunder unless exact best
assertEq(
  classifyMove({
    playedUci: 'g1h1',
    bestMoveUci: 'g1f1',
    winProbLoss: 2.5,
    cpLoss: 300,
    inBook: false,
    evalBeforeWinPct: 2.5,
    evalAfterWinPct: 0,
    allowedMate: true,
  }),
  'blunder',
  'allowedMate at <= 5% EP classifies as Blunder (not Good/Excellent)'
);

// 12. Audit regression: opponent King cannot legally capture a defended piece and must not shadow cheaper attackers
{
  // White Knight on e5 defended by pawn d4, attacked by Black King on e6 + Black Bishop on g7 (1 legal attacker vs 1 defender, equal value)
  const defendedFromKingChess = new Chess('8/6b1/4k3/4N3/3P4/8/8/4K3 w - - 0 1');
  const hanging = findHangingPieces(defendedFromKingChess, 'w');
  assertEq(
    String(hanging.some((h) => h.square === 'e5')),
    'false',
    'Defended Knight attacked by opponent King + equal Bishop is NOT falsely flagged as outnumbered/hanging'
  );

  // White Queen on e5 defended by Rook e1, attacked by Black King on e6 + Black Pawn on d6 (cheaper attacker = pawn!)
  const queenVsKingPawn = new Chess('8/8/3pk3/4Q3/8/8/8/4R1K1 w - - 0 1');
  const qHanging = findHangingPieces(queenVsKingPawn, 'w');
  assertEq(
    String(qHanging.some((h) => h.square === 'e5')),
    'true',
    'Defended Queen attacked by opponent King + Pawn detects Pawn as cheaper attacker (King does not shadow)'
  );
}

console.log('\nALL 10-TIER CHESS.COM-STYLE CLASSIFIER TESTS PASSED!');
