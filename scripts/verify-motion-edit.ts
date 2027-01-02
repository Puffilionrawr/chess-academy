import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import type { MoveRecord } from '../src/types/chess';
import type { MotionPresetId } from '../src/types/motionEdit';
import { detectAudioBeatsFromPcm } from '../src/services/motionAudioEngine';
import {
  CURATED_SHOWCASE_SEEDS,
  MOTION_PRESET_LIST,
  buildMotionTimeline,
  buildShowcaseSource,
  createDefaultMotionConfig,
  findCheckedKingSquare,
  getExportResolution,
  moveRecordsToMotionSource,
  parsePgnToMotionSource,
  sampleTimelineAtTime,
  squareToBoardXZ,
} from '../src/utils/motionTimeline';

let passed = 0;

function test(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('Running Motion Chess Edit Studio verification...');

test('All 4 curated showcase PGNs parse legally with checkmate climax', () => {
  assert.equal(CURATED_SHOWCASE_SEEDS.length, 4);
  for (const seed of CURATED_SHOWCASE_SEEDS) {
    const src = buildShowcaseSource(seed.id);
    assert.ok(src.moves.length >= 10, `${seed.id} should have >= 10 plies`);
    const last = src.moves[src.moves.length - 1];
    assert.equal(last.isCheckmate, true, `${seed.id} must end in checkmate (got ${last.san})`);

    // Independently replay every move in chess.js
    const verify = new Chess(src.startFen);
    for (const m of src.moves) {
      assert.equal(verify.fen(), m.fenBefore, `${seed.id} ply ${m.ply} fenBefore mismatch`);
      const res = verify.move({ from: m.from, to: m.to, promotion: m.promotion });
      assert.ok(res, `${seed.id} ply ${m.ply} (${m.san}) must be legal`);
      assert.equal(verify.fen(), m.fenAfter, `${seed.id} ply ${m.ply} fenAfter mismatch`);
    }
    assert.equal(verify.isCheckmate(), true, `${seed.id} final FEN must be checkmate`);
  }
});

test('parsePgnToMotionSource handles custom FEN + detects sacrifice heuristic', () => {
  const customPgn = `[Event "Philidor Legacy"]
[SetUp "1"]
[FEN "r4rk1/ppp2ppp/8/8/2B5/5N2/PPP2PPP/4R1K1 w - - 0 1"]
[Result "1-0"]

1. Re8 Rfxe8 2. Bxf7+ Kh8 3. Bxe8 1-0`;

  const src = parsePgnToMotionSource(customPgn);
  assert.equal(src.moves.length, 5);
  assert.equal(src.moves[0].san, 'Re8');
  assert.equal(src.moves[0].classification, 'brilliant', 'Rook sac leading to check should be flagged brilliant');
  assert.equal(src.moves[2].isCheck, true);
});

test('parsePgnToMotionSource rejects empty or invalid PGN gracefully', () => {
  assert.throws(() => parsePgnToMotionSource('   '), /kosong/i);
  assert.throws(() => parsePgnToMotionSource('1. e4 e5 2. Qh9#'), /tidak valid|ilegal/i);
});

test('moveRecordsToMotionSource preserves Stockfish 10-tier classifications', () => {
  const c = new Chess();
  const f0 = c.fen();
  c.move('e4');
  const f1 = c.fen();
  c.move('e5');
  const f2 = c.fen();

  const mockRecords: MoveRecord[] = [
    {
      ply: 1,
      moveNumber: 1,
      color: 'w',
      san: 'e4',
      uci: 'e2e4',
      from: 'e2',
      to: 'e4',
      fenBefore: f0,
      fenAfter: f1,
      isPlayerMove: true,
      evalBefore: { cp: 20, mate: null },
      evalAfter: { cp: 30, mate: null },
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      bestLineSan: ['e4'],
      continuationSan: ['e5'],
      winProbLoss: 0,
      cpLoss: 0,
      classification: 'book',
      facts: {
        gamePhase: 'opening',
        openingName: 'King Pawn',
        openingEco: 'B00',
        isCapture: false,
        capturedPiece: null,
        isCheck: false,
        isCheckmate: false,
        isCastling: false,
        isPromotion: false,
        playerHangingPiecesAfter: [],
        opponentHangingPiecesAfter: [],
        missedTacticCapture: false,
        missedMate: false,
        allowedMate: false,
        materialDiffWhiteBefore: 0,
        materialDiffWhiteAfter: 0,
        centerControlDelta: 1,
        developedMinorPiece: false,
        movedSamePieceTwiceInOpening: false,
      },
      deterministicCoach: 'Teori pembukaan.',
    },
    {
      ply: 2,
      moveNumber: 1,
      color: 'b',
      san: 'e5',
      uci: 'e7e5',
      from: 'e7',
      to: 'e5',
      fenBefore: f1,
      fenAfter: f2,
      isPlayerMove: false,
      evalBefore: { cp: 30, mate: null },
      evalAfter: { cp: 25, mate: null },
      bestMoveUci: 'e7e5',
      bestMoveSan: 'e5',
      bestLineSan: ['e5'],
      continuationSan: ['Nf3'],
      winProbLoss: 0,
      cpLoss: 0,
      classification: 'brilliant',
      facts: {
        gamePhase: 'opening',
        openingName: 'King Pawn',
        openingEco: 'C20',
        isCapture: false,
        capturedPiece: null,
        isCheck: false,
        isCheckmate: false,
        isCastling: false,
        isPromotion: false,
        playerHangingPiecesAfter: [],
        opponentHangingPiecesAfter: [],
        missedTacticCapture: false,
        missedMate: false,
        allowedMate: false,
        materialDiffWhiteBefore: 0,
        materialDiffWhiteAfter: 0,
        centerControlDelta: 1,
        developedMinorPiece: false,
        movedSamePieceTwiceInOpening: false,
      },
      deterministicCoach: 'Langkah brilian.',
    },
  ];

  const src = moveRecordsToMotionSource({
    moves: mockRecords,
    whiteName: '?',
    blackName: '?',
    openingName: 'Tidak Teridentifikasi',
  });
  assert.equal(src.hasStockfishAnalysis, true);
  assert.equal(src.whiteName, 'Putih');
  assert.equal(src.blackName, 'Hitam');
  assert.equal(src.title, 'Putih vs Hitam');
  assert.equal(src.openingName, undefined);
  assert.equal(src.moves.length, 2);
  assert.equal(src.moves[0].classification, 'book');
  assert.equal(src.moves[1].classification, 'brilliant');
  assert.equal(src.moves[0].piece, 'p');
});

test('buildMotionTimeline maintains monotonic timestamps and accurate beat-drop alignment', () => {
  const src = buildShowcaseSource('opera-game');
  const cfg = createDefaultMotionConfig(src, 'galactic-phonk');
  cfg.beatDropSec = 5.2;

  const plan = buildMotionTimeline(src, cfg);
  assert.ok(plan.events.length > 0);
  assert.ok(plan.totalDurationSec > plan.climaxTimeSec);
  assert.ok(
    Math.abs(plan.dropTimeSec - 5.2) < 0.08,
    `Expected beat drop near 5.20s, got ${plan.dropTimeSec.toFixed(3)}s`
  );

  for (let i = 0; i < plan.events.length; i++) {
    const ev = plan.events[i];
    assert.ok(ev.startSec < ev.impactSec, `Event ${i} start < impact`);
    assert.ok(ev.impactSec < ev.endSec, `Event ${i} impact < end`);
    if (i > 0) {
      assert.ok(
        ev.startSec >= plan.events[i - 1].endSec - 1e-6,
        `Event ${i} must not overlap previous event`
      );
    }
  }
});

test('sampleTimelineAtTime produces finite deterministic frames across all 4 presets', () => {
  const presets: MotionPresetId[] = MOTION_PRESET_LIST.map((p) => p.id);
  const src = buildShowcaseSource('blackburne-shilling');

  for (const preset of presets) {
    const cfg = createDefaultMotionConfig(src, preset);
    const plan = buildMotionTimeline(src, cfg);

    // Sample 25 evenly spaced timestamps from 0 to totalDurationSec
    for (let s = 0; s <= 24; s++) {
      const t = (s / 24) * plan.totalDurationSec;
      const sample = sampleTimelineAtTime(plan, cfg, t);
      assert.ok(Number.isFinite(sample.camera.zoom) && sample.camera.zoom > 0.5);
      assert.ok(Number.isFinite(sample.camera.pitchRad));
      assert.ok(Number.isFinite(sample.camera.rollRad));
      assert.ok(Number.isFinite(sample.camera.yawRad));
      assert.ok(sample.moveTravelT >= 0 && sample.moveTravelT <= 1);
      assert.ok(sample.dropFlash >= 0 && sample.dropFlash <= 1);
      assert.ok(sample.climaxProgress >= 0 && sample.climaxProgress <= 1);
    }

    // Determinism check: calling twice at exact same time returns identical values
    const a = sampleTimelineAtTime(plan, cfg, plan.dropTimeSec + 0.12);
    const b = sampleTimelineAtTime(plan, cfg, plan.dropTimeSec + 0.12);
    assert.deepEqual(a.camera, b.camera);
    assert.equal(a.dropFlash, b.dropFlash);

    // Checkmate final frame check
    const endSample = sampleTimelineAtTime(plan, cfg, plan.totalDurationSec);
    assert.equal(endSample.phase, 'climax');
    assert.equal(endSample.isCheckmatedFrame, true);
    assert.ok(endSample.checkedKingSquare !== null);
  }
});

test('squareToBoardXZ flips orientation symmetrically & export resolutions are H.264-even', () => {
  const wA1 = squareToBoardXZ('a1', 'w');
  const bA1 = squareToBoardXZ('a1', 'b');
  assert.equal(wA1.x, -3.5);
  assert.equal(wA1.z, 3.5);
  assert.equal(bA1.x, 3.5);
  assert.equal(bA1.z, -3.5);

  const kingCheck = findCheckedKingSquare(
    buildShowcaseSource('legals-mate').moves.slice(-1)[0].fenAfter
  );
  assert.equal(kingCheck.isCheckmate, true);
  assert.equal(kingCheck.square, 'e7');

  for (const ar of ['9:16', '1:1', '16:9'] as const) {
    for (const q of ['hd-1080p60', 'fast-720p30'] as const) {
      const res = getExportResolution(ar, q);
      assert.equal(res.width % 2, 0, `${ar}/${q} width must be even for H.264`);
      assert.equal(res.height % 2, 0, `${ar}/${q} height must be even for H.264`);
      assert.ok(res.fps === 30 || res.fps === 60);
    }
  }
});

test('detectAudioBeatsFromPcm extracts rhythmic bass beats + BPM + beat-grid quantization', () => {
  const sr = 24000;
  const durationSec = 8;
  const samples = new Float32Array(sr * durationSec);
  // Synthesize quiet buildup (0..3s) then strong 120 BPM (0.5s period) 80Hz bass kicks (3..8s)
  for (let beatSec = 3.0; beatSec < 7.8; beatSec += 0.5) {
    const startIdx = Math.floor(beatSec * sr);
    const kickLen = Math.floor(0.09 * sr);
    for (let k = 0; k < kickLen && startIdx + k < samples.length; k++) {
      const env = Math.exp(-k / (0.025 * sr));
      samples[startIdx + k] += Math.sin((2 * Math.PI * 80 * k) / sr) * env * 0.9;
    }
  }

  const analysis = detectAudioBeatsFromPcm(samples, sr);
  assert.equal(analysis.waveformPeaks.length, 80);
  assert.ok(analysis.beatTimesSec.length >= 6, `Expected >=6 beats, got ${analysis.beatTimesSec.length}`);
  assert.ok(
    Math.abs(analysis.estimatedBpm - 120) <= 8,
    `Expected ~120 BPM, got ${analysis.estimatedBpm}`
  );
  assert.ok(
    Math.abs(analysis.suggestedBeatDropSec - 3.0) <= 0.35,
    `Expected drop near 3.0s, got ${analysis.suggestedBeatDropSec}s`
  );

  // Verify multi-angle camera director + beatPump + captureBurst + kineticCallout
  const src = buildShowcaseSource('opera-game');
  const cfg = createDefaultMotionConfig(src, 'galactic-phonk');
  cfg.audioBeatTimesSec = analysis.beatTimesSec;
  cfg.beatDropSec = analysis.suggestedBeatDropSec;
  const plan = buildMotionTimeline(src, cfg);

  const uniqueShots = new Set(plan.events.map((e) => e.cameraShot));
  assert.ok(uniqueShots.has('top-2d') && uniqueShots.has('drop-hero') && uniqueShots.has('climax-orbit'));
  assert.ok(plan.beatGridSec.length >= 6);

  const climaxSample = sampleTimelineAtTime(plan, cfg, plan.climaxTimeSec + 0.15);
  assert.equal(climaxSample.camera.shotId, 'climax-orbit');
  assert.ok(climaxSample.camera.dofStrength > 0.3, 'Climax shot should enable DoF bokeh');
  assert.ok(climaxSample.captureBurst !== null, 'Climax should trigger 3D shatter shard burst');
  assert.equal(climaxSample.kineticCallout?.word, 'CHECKMATE');
});

console.log(`\nAll ${passed} Motion Chess Edit Studio tests passed.`);
