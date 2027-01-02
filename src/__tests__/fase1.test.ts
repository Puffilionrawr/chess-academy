import { describe, expect, it } from 'vitest';
import {
  TIME_CONTROL_PRESETS,
  advanceClockSnapshot,
  applyMoveClockIncrement,
  formatClockMs,
  getTimeControlPreset,
} from '../hooks/useChessClock';
import { buildHashRoute, parseHashRoute } from '../hooks/useAppRouter';
import {
  DEFAULT_SETTINGS,
  buildKarsaBackupPayload,
  parseAndValidateKarsaBackup,
} from '../utils/storage';
import { formatChessComHttpErrorMessage } from '../services/chessComScouting';
import { configureChessSfx, getChessSfxConfig } from '../services/chessSfx';
import {
  buildTournamentResultsMarkdown,
  parseTournamentParticipants,
} from '../utils/tournamentBatchParser';

describe('Phase 1 — Chess Clock (Time Control)', () => {
  it('provides all 6 standard time control presets with Tanpa Waktu default', () => {
    expect(TIME_CONTROL_PRESETS.map((p) => p.id)).toEqual([
      'none',
      'bullet_1_0',
      'blitz_3_2',
      'blitz_5_0',
      'rapid_10_0',
      'rapid_15_10',
    ]);
    expect(getTimeControlPreset(undefined).id).toBe('none');
    expect(getTimeControlPreset('blitz_3_2')).toMatchObject({
      initialMs: 180_000,
      incrementMs: 2_000,
    });
  });

  it('ticks down active side, applies Fischer increment, and flags accurately at 0ms', () => {
    const start = {
      whiteMs: 180_000,
      blackMs: 180_000,
      activeColor: 'w' as const,
      flaggedColor: null,
    };
    const afterWhiteThink = advanceClockSnapshot(start, 12_500);
    expect(afterWhiteThink.whiteMs).toBe(167_500);
    expect(afterWhiteThink.blackMs).toBe(180_000);
    expect(afterWhiteThink.flaggedColor).toBeNull();

    const afterWhiteMove = applyMoveClockIncrement(afterWhiteThink, 'w', 2_000);
    expect(afterWhiteMove.whiteMs).toBe(169_500);
    expect(afterWhiteMove.activeColor).toBe('b');

    const flaggedBlack = advanceClockSnapshot(afterWhiteMove, 185_000);
    expect(flaggedBlack.blackMs).toBe(0);
    expect(flaggedBlack.flaggedColor).toBe('b');
    expect(flaggedBlack.activeColor).toBeNull();
  });

  it('formats clock with tenths below 20 seconds and mm:ss at or above 20 seconds', () => {
    expect(formatClockMs(180_000)).toBe('3:00');
    expect(formatClockMs(65_000)).toBe('1:05');
    expect(formatClockMs(19_450)).toBe('0:19.4');
    expect(formatClockMs(800)).toBe('0:00.8');
    expect(formatClockMs(0)).toBe('0:00.0');
  });
});

describe('Phase 1 — Hash URL Router & Deep Linking', () => {
  it('parses all Indonesian tab slugs and Scouting username deep links', () => {
    expect(parseHashRoute('')).toEqual({ tab: 'play', scoutingUsername: null });
    expect(parseHashRoute('#/bermain')).toEqual({ tab: 'play', scoutingUsername: null });
    expect(parseHashRoute('#/review')).toEqual({ tab: 'review', scoutingUsername: null });
    expect(parseHashRoute('#/studio')).toEqual({ tab: 'studio', scoutingUsername: null });
    expect(parseHashRoute('#/kustom')).toEqual({ tab: 'custom', scoutingUsername: null });
    expect(parseHashRoute('#/akademi')).toEqual({ tab: 'academy', scoutingUsername: null });
    expect(parseHashRoute('#/explorer')).toEqual({ tab: 'explorer', scoutingUsername: null });
    expect(parseHashRoute('#/riwayat')).toEqual({ tab: 'history', scoutingUsername: null });
    expect(parseHashRoute('#/scouting/TheGreatTomo')).toEqual({
      tab: 'scouting',
      scoutingUsername: 'TheGreatTomo',
    });
  });

  it('ignores invalid usernames in Scouting hash and round-trips buildHashRoute cleanly', () => {
    expect(parseHashRoute('#/scouting/bad%20space')).toEqual({
      tab: 'scouting',
      scoutingUsername: null,
    });
    expect(buildHashRoute('scouting', 'TheGreatTomo')).toBe('#/scouting/TheGreatTomo');
    expect(buildHashRoute('custom')).toBe('#/kustom');
  });
});

describe('Phase 1 — Backup JSON Export/Import & Storage Security', () => {
  it('strips secret Gemini API key from exported backup and validates cleanly on import', () => {
    const payload = buildKarsaBackupPayload(
      { ...DEFAULT_SETTINGS, geminiApiKey: 'AIza-SUPER-SECRET', boardTheme: 'walnut', soundVolume: 0.5 },
      { completedLessonIds: ['l1', 'l1'], solvedDrillIds: ['d1', 'd2'] },
      []
    );

    const rawJson = JSON.stringify(payload);
    expect(rawJson).not.toContain('AIza-SUPER-SECRET');

    const validated = parseAndValidateKarsaBackup(rawJson);
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.payload.preferences.boardTheme).toBe('walnut');
      expect(validated.payload.preferences.soundVolume).toBe(0.5);
      expect(validated.payload.academyProgress.completedLessonIds).toEqual(['l1']);
      expect(validated.payload.academyProgress.solvedDrillIds).toEqual(['d1', 'd2']);
    }
  });

  it('rejects invalid JSON and foreign schemas safely', () => {
    expect(parseAndValidateKarsaBackup('{broken')).toMatchObject({ ok: false });
    expect(parseAndValidateKarsaBackup('{"app":"other","schemaVersion":1}')).toMatchObject({
      ok: false,
    });
  });
});

describe('Phase 1 — Indonesian Chess.com HTTP Errors, SFX Config & WA Parser', () => {
  it('formats friendly Indonesian error copy for 403, 404, 429, and 5xx', () => {
    expect(formatChessComHttpErrorMessage(403, 'hikaru')).toContain('Akses ditolak');
    expect(formatChessComHttpErrorMessage(404, 'missing_acc')).toContain('tidak ditemukan');
    expect(formatChessComHttpErrorMessage(429)).toContain('dibatasi');
    expect(formatChessComHttpErrorMessage(503)).toContain('gangguan sementara');
  });

  it('clamps SFX volume cleanly within [0, 1]', () => {
    configureChessSfx({ enabled: true, volume: 1.8 });
    expect(getChessSfxConfig()).toEqual({ enabled: true, volume: 1 });
    configureChessSfx({ enabled: false, volume: -0.5 });
    expect(getChessSfxConfig()).toEqual({ enabled: false, volume: 0 });
    configureChessSfx({ enabled: true, volume: 0.7 });
  });

  it('parses WhatsApp participant lists cleanly while discarding phone numbers', () => {
    const res = parseTournamentParticipants(
      '1. Nama : Ridwanchess✅\nNo hp : 081234567890\n2. Nama :Thezack99✅\n3. Nama : Christiano Alexander\n4. Nama :'
    );
    expect(res.valid.map((v) => v.username)).toEqual(['Ridwanchess', 'Thezack99']);
    expect(res.invalid.map((i) => i.rawCandidate)).toEqual(['Christiano Alexander']);
    expect(res.strippedPhoneLinesCount).toBe(1);
    expect(res.skippedEmptySlotsCount).toBe(1);
  });

  it('builds sanitized Markdown report for Tournament Batch Scouting', () => {
    const md = buildTournamentResultsMarkdown({
      rows: [
        {
          id: '1',
          username: 'TheGreatTomo',
          normalized: 'thegreattomo',
          status: 'done',
          fromCache: false,
          anomalyIndex: 62,
          fairPlayLevel: 'moderate',
          fairPlayLevelLabel: 'Anomali Sedang',
          isOfficiallyBanned: false,
          eloRapid: 1500,
          gamesCount: 150,
          statusNote: 'Anomali Sedang',
        },
      ],
      invalidItems: [
        { id: 'inv-1', rawCandidate: 'Christiano Alexander', reason: 'Mengandung spasi', lineNumber: 3 },
      ],
      threshold: 50,
      generatedAtIso: '2027-01-03T00:45:00Z',
    });
    expect(md).toContain('# Laporan Screening Turnamen Chess.com');
    expect(md).toContain('| 1 | TheGreatTomo | **62%** | Anomali Sedang | 1500 | 150 |');
    expect(md).toContain('Christiano Alexander');
  });
});
