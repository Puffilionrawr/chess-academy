import { classifyMove } from '../src/utils/chessHelpers.ts';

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

console.log('\nALL 10-TIER CHESS.COM-STYLE CLASSIFIER TESTS PASSED!');
