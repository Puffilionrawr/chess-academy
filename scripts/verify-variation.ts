import { parsePgnForReview } from '../src/services/gameReviewAnalyzer.ts';
import {
  applyVariationMove,
  finalizeVariationStepAnalysis,
  formatVariationMoveLabel,
  stepVariationBack,
  stepVariationForward,
  type VariationBranchMap,
} from '../src/utils/reviewVariation.ts';

function assert(cond: boolean, label: string) {
  if (!cond) {
    console.error(`[FAIL] ${label}`);
    process.exit(1);
  }
  console.log(`[PASS] ${label}`);
}

const samplePgn =
  '1. e4 c5 2. Nc3 e6 3. Nf3 Nc6 4. g3 d6 5. Bg2 Nf6 6. d3 Be7 7. Bg5 h6 8. Bh4 g5 9. Bxg5 hxg5 0-1';
const parsed = parsePgnForReview(samplePgn);
const mainline = parsed.provisionalMoves;
let branches: VariationBranchMap = {};

// 1. Playing the exact mainline move (8.Bh4 at ply 14) advances mainline without creating a branch
const matchMain = applyVariationMove({
  startFen: parsed.startFen,
  mainlineMoves: mainline,
  viewPly: 14,
  branchesByAnchor: branches,
  activeBranch: null,
  from: 'g5',
  to: 'h4',
});
assert(
  matchMain.ok && matchMain.matchedMainlinePly === 15 && matchMain.activeBranch === null && Object.keys(matchMain.branchesByAnchor).length === 0,
  'Playing exact mainline move (8.Bh4) advances viewPly to 15 without creating redundant branch'
);

// 2. Playing a what-if alternative (8.Bf4 instead of 8.Bh4) creates a branch anchored at ply 14
const alt1 = applyVariationMove({
  startFen: parsed.startFen,
  mainlineMoves: mainline,
  viewPly: 14,
  branchesByAnchor: branches,
  activeBranch: null,
  from: 'g5',
  to: 'f4',
});
assert(
  alt1.ok &&
    alt1.matchedMainlinePly === null &&
    alt1.activeBranch?.anchorPly === 14 &&
    alt1.activeBranch?.cursor === 1 &&
    alt1.needsAnalysisStep?.san === 'Bf4' &&
    alt1.needsAnalysisStep?.moveNumber === 8 &&
    alt1.needsAnalysisStep?.color === 'w',
  'Playing alternative 8.Bf4 creates branch anchored at ply 14 with moveNumber=8, san=Bf4'
);
branches = alt1.branchesByAnchor;

// 3. Original mainline moves remain completely untouched
assert(
  mainline[14].san === 'Bh4' && mainline.length === 18,
  'Original mainline array is completely immutable after creating branch'
);

// 4. Extending the branch with Black's response (8...d5) and White's follow-up (9.O-O)
const alt2 = applyVariationMove({
  startFen: parsed.startFen,
  mainlineMoves: mainline,
  viewPly: 14,
  branchesByAnchor: branches,
  activeBranch: alt1.activeBranch,
  from: 'd6',
  to: 'd5',
});
assert(
  alt2.ok &&
    alt2.activeBranch?.anchorPly === 14 &&
    alt2.activeBranch?.cursor === 2 &&
    alt2.branchesByAnchor[14].length === 2 &&
    alt2.needsAnalysisStep?.san === 'd5' &&
    alt2.needsAnalysisStep?.color === 'b',
  'Extending branch with 8...d5 advances cursor to 2'
);
branches = alt2.branchesByAnchor;

const alt3 = applyVariationMove({
  startFen: parsed.startFen,
  mainlineMoves: mainline,
  viewPly: 14,
  branchesByAnchor: branches,
  activeBranch: alt2.activeBranch,
  from: 'e1',
  to: 'g1',
});
assert(
  alt3.ok &&
    alt3.activeBranch?.cursor === 3 &&
    alt3.needsAnalysisStep?.san === 'O-O' &&
    alt3.needsAnalysisStep?.moveNumber === 9,
  'Extending branch with 9.O-O increments fullmove number to 9'
);
branches = alt3.branchesByAnchor;

// 5. Stepping back and forward inside the branch, and stepping out cleanly to anchorPly 14
const back1 = stepVariationBack({ activeBranch: alt3.activeBranch, viewPly: 14 });
assert(back1.activeBranch?.cursor === 2, 'stepVariationBack moves cursor 3 -> 2');

const fwd1 = stepVariationForward({
  activeBranch: back1.activeBranch,
  branchesByAnchor: branches,
  viewPly: 14,
  mainlineLength: mainline.length,
});
assert(fwd1.activeBranch?.cursor === 3, 'stepVariationForward moves cursor 2 -> 3');

const backTo1 = stepVariationBack({ activeBranch: back1.activeBranch, viewPly: 14 });
assert(backTo1.activeBranch?.cursor === 1, 'stepVariationBack moves cursor 2 -> 1');

const backToMain = stepVariationBack({ activeBranch: backTo1.activeBranch, viewPly: 14 });
assert(
  backToMain.activeBranch === null && backToMain.viewPly === 14,
  'stepVariationBack from cursor 1 exits cleanly back to mainline anchorPly 14'
);

// 6. Forking from mid-branch (at cursor 1, playing 8...g5 instead of 8...d5) truncates old tail
const rebranch = applyVariationMove({
  startFen: parsed.startFen,
  mainlineMoves: mainline,
  viewPly: 14,
  branchesByAnchor: branches,
  activeBranch: { anchorPly: 14, cursor: 1 },
  from: 'g7',
  to: 'g5',
});
assert(
  rebranch.ok &&
    rebranch.activeBranch?.cursor === 2 &&
    rebranch.branchesByAnchor[14].length === 2 &&
    rebranch.branchesByAnchor[14][1].san === 'g5',
  'Playing different move mid-branch truncates old tail and appends new move (8...g5)'
);

// 7. Evaluating a branch step populates classification, evalAfter, and nextLines
const evaluated = finalizeVariationStepAnalysis({
  step: alt1.needsAnalysisStep!,
  beforeAnalysis: {
    fen: alt1.needsAnalysisStep!.fenBefore,
    depth: 12,
    bestMoveUci: 'g5f4',
    bestMoveSan: 'Bf4',
    score: { cp: -10, mate: null },
    lines: [
      { multipv: 1, depth: 12, score: { cp: -10, mate: null }, pvUci: ['g5f4', 'd6d5'], pvSan: ['Bf4', 'd5'] },
      { multipv: 2, depth: 12, score: { cp: -15, mate: null }, pvUci: ['g5e3', 'd6d5'], pvSan: ['Be3', 'd5'] },
    ],
  },
  afterAnalysis: {
    fen: alt1.needsAnalysisStep!.fenAfter,
    depth: 14,
    bestMoveUci: 'd6d5',
    bestMoveSan: 'd5',
    score: { cp: -10, mate: null },
    lines: [
      { multipv: 1, depth: 14, score: { cp: -10, mate: null }, pvUci: ['d6d5', 'e1g1'], pvSan: ['d5', 'O-O'] },
      { multipv: 2, depth: 14, score: { cp: 5, mate: null }, pvUci: ['e6e5', 'f4e3'], pvSan: ['e5', 'Be3'] },
    ],
  },
  sanHistoryUpToStep: [...mainline.slice(0, 14).map((m) => m.san), 'Bf4'],
  isStandardStart: true,
});
assert(
  evaluated.analyzed &&
    evaluated.classification === 'best' &&
    evaluated.nextLines.length === 2 &&
    evaluated.nextLines[0].pvSan[0] === 'd5',
  `finalizeVariationStepAnalysis classifies 8.Bf4 as best with top engine continuation d5`
);

// 8. Formatting inline variation labels
assert(
  formatVariationMoveLabel(branches[14][0], true) === '8. Bf4' &&
    formatVariationMoveLabel(branches[14][1], false) === 'd5' &&
    formatVariationMoveLabel(branches[14][1], true) === '8... d5',
  'formatVariationMoveLabel formats White, continuation Black, and leading Black labels cleanly'
);

// 9. Illegal move rejected safely
const illegal = applyVariationMove({
  startFen: parsed.startFen,
  mainlineMoves: mainline,
  viewPly: 14,
  branchesByAnchor: branches,
  activeBranch: null,
  from: 'e1',
  to: 'e8',
});
assert(!illegal.ok, 'Illegal move on review board is rejected safely');

console.log('\nALL WHAT-IF REVIEW VARIATION BRANCHING TESTS PASSED!');
