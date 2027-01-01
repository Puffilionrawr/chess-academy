import {
  CUSTOM_BOARD_PRESETS,
  EMPTY_BOARD_FEN,
  ONLY_KINGS_FEN,
  STANDARD_START_FEN,
  customBoardStateToFen,
  fenToCustomBoardState,
  movePieceOnCustomBoard,
  placePieceOnCustomBoard,
  validateCustomPosition,
} from '../src/utils/boardEditor.ts';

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

console.log('=== Verifying Custom Board Editor & Legality Validator ===');

// 1. All presets parse cleanly & round-trip FEN
for (const preset of CUSTOM_BOARD_PRESETS) {
  const parsed = fenToCustomBoardState(preset.fen);
  assert(parsed !== null, `Preset "${preset.label}" parses cleanly`);
  if (!parsed) continue;
  const serialized = customBoardStateToFen(parsed);
  assert(
    serialized === preset.fen,
    `Preset "${preset.label}" round-trips exact FEN`,
    `got "${serialized}"`
  );
  const val = validateCustomPosition(parsed);
  if (preset.id === 'empty') {
    assert(!val.valid && val.errors.length >= 2, 'Empty board is rejected (missing both kings)');
  } else {
    assert(val.valid, `Preset "${preset.label}" passes full legality validation`, val.errors.join('; '));
  }
}

// 2. Missing one king rejected
{
  const s = fenToCustomBoardState('8/8/8/8/8/8/8/4K3 w - - 0 1')!;
  const v = validateCustomPosition(s);
  assert(!v.valid && v.errors.some((e) => e.includes('Raja Hitam')), 'Missing Black King rejected');
}

// 3. Adjacent kings rejected
{
  const s = fenToCustomBoardState('8/8/8/4k3/4K3/8/8/8 w - - 0 1')!;
  const v = validateCustomPosition(s);
  assert(!v.valid && v.errors.some((e) => e.includes('bersebelahan')), 'Adjacent Kings rejected');
}

// 4. Pawn on rank 1 or rank 8 rejected
{
  const s = fenToCustomBoardState('4k2P/8/8/8/8/8/8/4K3 w - - 0 1')!;
  const v = validateCustomPosition(s);
  assert(!v.valid && v.errors.some((e) => e.includes('baris 1 atau baris 8')), 'White pawn on rank 8 rejected');
}

// 5. Critical Stockfish crash prevention: opponent already in check when side-to-move is attacker
{
  const illegalCheck = fenToCustomBoardState('4k3/4R3/8/8/8/8/8/4K3 w - - 0 1')!;
  const v1 = validateCustomPosition(illegalCheck);
  assert(
    !v1.valid && v1.canFixByFlippingTurn,
    'Rejects White-to-move when Black King is already in check (offers 1-click turn flip)'
  );

  const fixed = { ...illegalCheck, turn: 'b' as const };
  const v2 = validateCustomPosition(fixed);
  assert(
    v2.valid && v2.isCheck && !v2.isCheckmate,
    'Flipping turn to Black makes the check position valid and playable'
  );
}

// 6. Checkmate detection
{
  const mate = fenToCustomBoardState('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1')!;
  const v = validateCustomPosition(mate);
  assert(
    v.valid && v.isCheckmate && v.legalMoveCount === 0,
    'Detects checkmate position cleanly (0 legal moves)'
  );
}

// 7. Stalemate detection
{
  const stale = fenToCustomBoardState('7k/5Q2/5K2/8/8/8/8/8 b - - 0 1')!;
  const v = validateCustomPosition(stale);
  assert(
    v.valid && v.isStalemate && v.legalMoveCount === 0,
    'Detects stalemate position cleanly (0 legal moves)'
  );
}

// 8. Castling sanitization when Rook leaves home square
{
  const start = fenToCustomBoardState(STANDARD_START_FEN)!;
  const movedRook = movePieceOnCustomBoard(start, 'h1', 'h3');
  const fen = customBoardStateToFen(movedRook);
  assert(
    fen.includes(' Qkq - '),
    'Moving h1 Rook strips White O-O castling right while keeping Qkq',
    `got "${fen}"`
  );
}

// 9. King placement convenience: placing White King relocates existing White King
{
  const kings = fenToCustomBoardState(ONLY_KINGS_FEN)!;
  const relocated = placePieceOnCustomBoard(kings, 'g1', { type: 'k', color: 'w' });
  const v = validateCustomPosition(relocated);
  assert(
    v.valid && relocated.pieces['e1'] === undefined && relocated.pieces['g1']?.type === 'k',
    'Placing a White King relocates existing White King instead of creating duplicate'
  );
}

// 10. >8 pawns rejected
{
  const tooManyPawns = fenToCustomBoardState('4k3/8/8/8/8/P7/PPPPPPPP/4K3 w - - 0 1')!;
  const v = validateCustomPosition(tooManyPawns);
  assert(!v.valid && v.errors.some((e) => e.includes('Maksimal 8 pion')), 'Rejects 9 White pawns');
}

// 11. Empty board constant validity
{
  const empty = fenToCustomBoardState(EMPTY_BOARD_FEN);
  assert(empty !== null && Object.keys(empty.pieces).length === 0, 'Empty board FEN parses with 0 pieces');
}

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
console.log('ALL BOARD EDITOR VERIFICATION TESTS PASSED!');
