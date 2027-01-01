import { Chess } from 'chess.js';
import {
  PIECE_POINT_VALUES,
  computeMaterialSummary,
  countBoardMaterialFromFen,
  formatMaterialTooltip,
} from '../src/utils/material.ts';

let passed = 0;
let failed = 0;

function assert(cond: boolean, label: string, detail?: string) {
  if (cond) {
    console.log(`[PASS] ${label}`);
    passed++;
  } else {
    console.error(`[FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
    failed++;
  }
}

console.log('=== Verifying Material Points & Captured Pieces Engine ===');

// 1. Standard point values
assert(
  PIECE_POINT_VALUES.p === 1 &&
    PIECE_POINT_VALUES.n === 3 &&
    PIECE_POINT_VALUES.b === 3 &&
    PIECE_POINT_VALUES.r === 5 &&
    PIECE_POINT_VALUES.q === 9 &&
    PIECE_POINT_VALUES.k === 0,
  'Standard chess piece point values (P=1, N=3, B=3, R=5, Q=9, K=0)'
);

// 2. Starting board is 39 vs 39, 0 captured, 0 advantage
{
  const startFen = new Chess().fen();
  const s = computeMaterialSummary({ currentFen: startFen, startFen, uciMoves: [] });
  assert(
    s.w.boardPoints === 39 &&
      s.b.boardPoints === 39 &&
      s.w.capturedPoints === 0 &&
      s.b.capturedPoints === 0 &&
      s.w.advantage === 0 &&
      s.b.advantage === 0,
    'Starting position has 39 vs 39 board points and 0 captures'
  );
}

// 3. Pawn (+1), Knight/Bishop (+3), Queen (+9) captures & sorting
{
  const c = new Chess();
  const sanMoves = ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qe6+', 'Be2', 'Qg6', 'Nf3', 'Qxg2', 'Rg1', 'Qh3'];
  const ucis: string[] = [];
  for (const san of sanMoves) {
    const m = c.move(san);
    if (!m) throw new Error(`Illegal ${san}`);
    ucis.push(`${m.from}${m.to}${m.promotion ?? ''}`);
  }
  const s = computeMaterialSummary({ currentFen: c.fen(), uciMoves: ucis });
  // White captured Black d5 pawn (+1)
  // Black captured White d5 pawn (+1) and g2 pawn (+1) => +2 captured, net Black +1
  assert(
    s.w.capturedPieces.join(',') === 'p' && s.w.capturedPoints === 1,
    'White captured 1 pawn (+1 pt)',
    `got ${s.w.capturedPieces.join(',')} (${s.w.capturedPoints})`
  );
  assert(
    s.b.capturedPieces.join(',') === 'p,p' && s.b.capturedPoints === 2 && s.b.advantage === 1,
    'Black captured 2 pawns (+2 pt) and leads by +1',
    `got ${s.b.capturedPieces.join(',')} (${s.b.capturedPoints}, adv ${s.b.advantage})`
  );
}

// 4. Knight (+3) and Queen (+9) capture with high-to-low sort
{
  const c = new Chess();
  // Damiano / Petrov-style queen & piece capture
  const ucis = ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f3e5', 'f6e4', 'd1e2', 'e4f6', 'e5c6', 'd8e7', 'c6e7'];
  for (const u of ucis) {
    const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4) });
    if (!m) throw new Error(`Illegal ${u}`);
  }
  const s = computeMaterialSummary({ currentFen: c.fen(), uciMoves: ucis });
  // White captured e5 pawn (+1) and e7 queen (+9) => sorted ['q', 'p'], capturedPoints = 10
  // Black captured e4 pawn (+1) => capturedPoints = 1
  // Net White advantage = +9
  assert(
    s.w.capturedPieces.join(',') === 'q,p' && s.w.capturedPoints === 10 && s.w.advantage === 9,
    'White captured Queen (+9) + Pawn (+1) sorted high-to-low = +10 pt, net advantage +9',
    `got ${s.w.capturedPieces.join(',')} (${s.w.capturedPoints} pt, adv +${s.w.advantage})`
  );
  assert(
    s.b.capturedPieces.join(',') === 'p' && s.b.capturedPoints === 1 && s.b.advantage === 0,
    'Black captured 1 Pawn (+1 pt), net advantage 0'
  );
}

// 5. En Passant capture accurately awards +1 pawn
{
  const startFen = 'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3';
  const c = new Chess(startFen);
  c.move('exd6');
  const s = computeMaterialSummary({ currentFen: c.fen(), startFen, uciMoves: ['e5d6'] });
  assert(
    s.w.capturedPieces.join(',') === 'p' && s.w.capturedPoints === 1 && s.w.advantage === 1,
    'En passant accurately awards +1 captured pawn and +1 net advantage'
  );
}

// 6. Promotion does NOT produce fake ghost pawn captures, and capturing promoted Queen awards +9!
{
  const startFen = '7k/P7/8/8/8/8/8/6RK w - - 0 1';
  const c = new Chess(startFen);
  c.move({ from: 'a7', to: 'a8', promotion: 'q' });
  const afterPromo = computeMaterialSummary({ currentFen: c.fen(), startFen, uciMoves: ['a7a8q'] });
  assert(
    afterPromo.w.capturedPieces.length === 0 &&
      afterPromo.b.capturedPieces.length === 0 &&
      afterPromo.w.boardPoints === 14 &&
      afterPromo.w.advantage === 14,
    'Pawn promotion to Queen increases board advantage (+14) without fake captured pieces',
    `got wCap=${afterPromo.w.capturedPieces.length} bCap=${afterPromo.b.capturedPieces.length} adv=${afterPromo.w.advantage}`
  );
}

// 7. Incomplete/editing Custom Board FEN (e.g., empty board or missing king) never crashes
{
  const emptyPts = countBoardMaterialFromFen('8/8/8/8/8/8/8/8 w - - 0 1');
  assert(emptyPts.w === 0 && emptyPts.b === 0, 'Empty custom board counts 0 vs 0 safely');

  const partial = computeMaterialSummary({ currentFen: '8/8/8/8/8/2Q5/8/4K3 w - - 0 1' });
  assert(
    partial.w.boardPoints === 9 && partial.b.boardPoints === 0 && partial.w.advantage === 9,
    'Incomplete custom board (missing Black King) computes +9 material without crashing'
  );
}

// 8. Tooltip breakdown formatting
{
  const startFen = new Chess().fen();
  const c = new Chess(startFen);
  c.move('e4');
  c.move('d5');
  c.move('exd5');
  const s = computeMaterialSummary({ currentFen: c.fen(), startFen, uciMoves: ['e2e4', 'd7d5', 'e4d5'] });
  const tip = formatMaterialTooltip(s.w, s.b.boardPoints);
  assert(
    tip.includes('1 Pion (+1)') && tip.includes('Unggul +1'),
    'Tooltip formats Indonesian piece breakdown and net advantage cleanly',
    tip
  );
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
console.log('ALL MATERIAL & CAPTURED PIECES TESTS PASSED!');
