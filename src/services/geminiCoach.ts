import type { EngineAnalysis, GeminiModelId, MoveRecord, TokenUsageDelta } from '../types/chess';
import type {
  ChessComTimeClass,
  ScoutingReport,
  StockfishPhaseScanResult,
} from '../types/scouting';
import { CLASSIFICATION_META, PIECE_NAMES_ID, formatEngineScore } from '../utils/chessHelpers';
import { recordGeminiUsage } from '../utils/storage';

async function createGeminiClient(apiKey: string) {
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({ apiKey });
}

const SCOUTING_TIME_CLASS_LABELS: Record<ChessComTimeClass, string> = {
  rapid: 'Rapid',
  blitz: 'Blitz',
  bullet: 'Bullet',
  daily: 'Daily',
};

const COACH_SYSTEM_INSTRUCTION = `Kamu adalah pelatih catur tingkat Grandmaster yang mengajar pemain Indonesia secara lugas, kritis, presisi, dan terstruktur.

ATURAN ANTI-HALUSINASI (WAJIB DIPATUHI):
1. Dilarang keras mengarang posisi buah, petak, ancaman, atau variasi yang tidak tercantum dalam data terverifikasi dari Stockfish di bawah ini.
2. Semua penilaian bagus/buruk, skor centipawn/mate, variasi terbaik (PV), dan daftar buah menggantung yang diberikan adalah FAKTA ABSOLUT dari engine. Gunakan fakta tersebut sebagai satu-satunya dasar taktis.
3. Jangan gunakan basa-basi atau pujian kosong. Langsung jelaskan inti taktis dan strategisnya.
4. Gunakan Bahasa Indonesia alami, notasi catur standar (misal Nf3, Bc4, O-O), dan sebutkan nama buah Indonesia (Kuda, Gajah, Benteng, Menteri, Raja, Pion) bila membantu kejelasan.
5. Hindari tanda pisah panjang (em dash).`;

function buildMoveFactPrompt(record: MoveRecord): string {
  const meta = CLASSIFICATION_META[record.classification];
  const sideLabel = record.color === 'w' ? 'Putih' : 'Hitam';
  const hangingPlayer =
    record.facts.playerHangingPiecesAfter.length > 0
      ? record.facts.playerHangingPiecesAfter
          .map((h) => `${PIECE_NAMES_ID[h.piece]} di ${h.square}`)
          .join(', ')
      : 'tidak ada yang terdeteksi langsung';

  const hangingOpp =
    record.facts.opponentHangingPiecesAfter.length > 0
      ? record.facts.opponentHangingPiecesAfter
          .map((h) => `${PIECE_NAMES_ID[h.piece]} di ${h.square}`)
          .join(', ')
      : 'tidak ada';

  return `ANALISIS LANGKAH PEMAIN (DATA TERVERIFIKASI STOCKFISH):
- Pihak yang melangkah: ${sideLabel} (Langkah ke-${record.moveNumber})
- Langkah pemain: ${record.san} (UCI: ${record.uci})
- Klasifikasi engine: ${meta.label} (${meta.symbol})
- Evaluasi sebelum langkah (perspektif Putih): ${formatEngineScore(record.evalBefore)}
- Evaluasi sesudah langkah (perspektif Putih): ${formatEngineScore(record.evalAfter)}
- Kehilangan peluang menang pemain: ${record.winProbLoss.toFixed(1)}% (selisih ~${(record.cpLoss / 100).toFixed(2)} pion)
- Fase permainan: ${record.facts.gamePhase}
- Pembukaan terdeteksi: ${record.facts.openingName ? `${record.facts.openingName} (${record.facts.openingEco})` : 'Di luar buku utama'}
- Langkah terbaik Stockfish sebelumnya: ${record.bestMoveSan ?? 'sama dengan langkah pemain'}
- Garis utama jika memilih langkah terbaik: ${record.bestLineSan.join(' ') || '-'}
- Balasan terkuat lawan setelah langkah pemain: ${record.continuationSan.join(' ') || '-'}
- Buah pemain rentan/menggantung setelah langkah: ${hangingPlayer}
- Buah lawan rentan/menggantung: ${hangingOpp}
- Fakta khusus: skak=${record.facts.isCheck}, skakmat=${record.facts.isCheckmate}, rokade=${record.facts.isCastling}, melewatkan_skakmat=${record.facts.missedMate}, membuka_skakmat_lawan=${record.facts.allowedMate}, gerak_perwira_sama_di_pembukaan=${record.facts.movedSamePieceTwiceInOpening}
- FEN sebelum: ${record.fenBefore}
- FEN sesudah: ${record.fenAfter}

Berikan penjelasan pelatih yang ringkas (3 sampai 4 kalimat padat):
1. Alasan utama mengapa ${record.san} dinilai "${meta.label}".
2. Dampak konkret di papan (ancaman lawan dari garis balasan atau kelebihan posisional/taktisnya).
3. Jika ada langkah lebih baik (${record.bestMoveSan ?? '-'}), jelaskan secara singkat mengapa garis tersebut lebih unggul dan prinsip catur apa yang harus diingat.`;
}

function getThinkingLevel(model: GeminiModelId): 'minimal' | 'low' {
  return model === 'gemini-4-neon' ? 'low' : 'minimal';
}

function extractUsageDelta(usage?: {
  total_input_tokens?: number;
  total_output_tokens?: number;
  total_thought_tokens?: number;
  total_tokens?: number;
}): TokenUsageDelta {
  const inputTokens = usage?.total_input_tokens ?? 0;
  const outputTokens = usage?.total_output_tokens ?? 0;
  const thoughtTokens = usage?.total_thought_tokens ?? 0;
  const totalTokens = usage?.total_tokens ?? inputTokens + outputTokens + thoughtTokens;
  return { inputTokens, outputTokens, thoughtTokens, totalTokens };
}

function extractErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message;
    if (msg.includes('401') || msg.includes('403') || msg.toLowerCase().includes('api key')) {
      return 'API key Gemini tidak valid atau tidak memiliki izin untuk model yang dipilih.';
    }
    if (msg.includes('429') || msg.toLowerCase().includes('quota') || msg.toLowerCase().includes('rate')) {
      return 'Kuota / rate limit Gemini API tercapai. Coba lagi sebentar lagi atau ganti ke model gemini-3.5-flash-lite.';
    }
    return `Gagal menghubungi Gemini API: ${msg}`;
  }
  return 'Gagal menghubungi Gemini API karena gangguan jaringan.';
}

/**
 * Generates a natural-language coaching critique for a played move grounded strictly in Stockfish output.
 */
export async function explainMoveWithGemini(params: {
  apiKey: string;
  model: GeminiModelId;
  record: MoveRecord;
}): Promise<string> {
  const { apiKey, model, record } = params;
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('API key Gemini belum diisi.');
  }

  try {
    const client = await createGeminiClient(trimmedKey);
    const interaction = await client.interactions.create({
      model,
      system_instruction: COACH_SYSTEM_INSTRUCTION,
      input: buildMoveFactPrompt(record),
      store: false,
      generation_config: {
        thinking_level: getThinkingLevel(model),
      },
    });

    recordGeminiUsage(model, extractUsageDelta(interaction.usage));

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Gemini mengembalikan respons kosong.');
    }
    return text;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

/**
 * Answers a user's free-form question about the current board position, anchored on live Stockfish MultiPV lines.
 */
export async function askPositionQuestionWithGemini(params: {
  apiKey: string;
  model: GeminiModelId;
  question: string;
  fen: string;
  turnColor: 'w' | 'b';
  sanHistory: string[];
  openingName: string | null;
  analysis: EngineAnalysis | null;
  lastMoveRecord?: MoveRecord | null;
}): Promise<string> {
  const { apiKey, model, question, fen, turnColor, sanHistory, openingName, analysis, lastMoveRecord } = params;
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('API key Gemini belum diisi di Pengaturan.');
  }

  const topLinesText =
    analysis && analysis.lines.length > 0
      ? analysis.lines
          .map(
            (line) =>
              `  #${line.multipv} [${formatEngineScore(line.score)} | depth ${line.depth}]: ${line.pvSan.slice(0, 6).join(' ')}`
          )
          .join('\n')
      : '  (Analisis Stockfish belum tersedia)';

  const lastMoveContext = lastMoveRecord
    ? `Langkah terakhir yang dianalisis: ${lastMoveRecord.san} (${CLASSIFICATION_META[lastMoveRecord.classification].label}), rekomendasi engine sebelumnya: ${lastMoveRecord.bestMoveSan ?? '-'}.`
    : 'Belum ada langkah yang dimainkan.';

  const prompt = `KONTEKS POSISI TERVERIFIKASI STOCKFISH:
- FEN saat ini: ${fen}
- Giliran melangkah: ${turnColor === 'w' ? 'Putih' : 'Hitam'}
- Riwayat langkah (SAN): ${sanHistory.length > 0 ? sanHistory.join(' ') : '(posisi awal)'}
- Pembukaan: ${openingName ?? 'Belum teridentifikasi'}
- ${lastMoveContext}
- 3 Garis terbaik menurut Stockfish saat ini (skor dari perspektif Putih):
${topLinesText}

PERTANYAAN PEMAIN:
"${question}"

Jawab pertanyaan pemain secara langsung, edukatif, dan terikat ketat pada data garis Stockfish di atas (maksimal 1-2 paragraf singkat atau poin ringkas). Jangan mengarang variasi yang bertentangan dengan data Stockfish.`;

  try {
    const client = await createGeminiClient(trimmedKey);
    const interaction = await client.interactions.create({
      model,
      system_instruction: COACH_SYSTEM_INSTRUCTION,
      input: prompt,
      store: false,
      generation_config: {
        thinking_level: getThinkingLevel(model),
      },
    });

    recordGeminiUsage(model, extractUsageDelta(interaction.usage));

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Gemini mengembalikan jawaban kosong.');
    }
    return text;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}

/**
 * Verifies that a user-provided Gemini API key works with the chosen model.
 */
export async function testGeminiConnection(
  apiKey: string,
  model: GeminiModelId
): Promise<{ ok: boolean; message: string }> {
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    return { ok: false, message: 'Masukkan API key terlebih dahulu.' };
  }
  try {
    const client = await createGeminiClient(trimmedKey);
    const interaction = await client.interactions.create({
      model,
      input: 'Balas tepat satu kata: SIAP',
      store: false,
      generation_config: {
        thinking_level: getThinkingLevel(model),
      },
    });

    recordGeminiUsage(model, extractUsageDelta(interaction.usage));

    const text = interaction.output_text?.trim() ?? '';
    return {
      ok: true,
      message: `Koneksi berhasil (${model}). Respons: "${text.slice(0, 40)}"`,
    };
  } catch (err) {
    return { ok: false, message: extractErrorMessage(err) };
  }
}

const SCOUTING_SYSTEM_INSTRUCTION = `Kamu adalah analis dan pelatih catur tingkat Grandmaster yang membuat laporan scouting lawan untuk pemain Indonesia secara tajam, kritis, objektif, dan langsung bisa dipraktikkan.

ATURAN ANTI-HALUSINASI (WAJIB DIPATUHI):
1. Semua rating, perubahan tren, liga, umur akun, pembukaan (ECO), persentase menang/kalah, statistik waktu, dan hasil scan Stockfish yang diberikan di bawah adalah FAKTA TERVERIFIKASI dari API Chess.com dan engine.
2. DILARANG KERAS mengarang angka, nama pembukaan, statistik, atau kelemahan yang tidak didukung data di bawah.
3. Jika jumlah pertandingan 30 hari terakhir adalah 0 atau sedikit (< 10 partai), sebutkan keterbatasan sampel tersebut secara jujur.
4. Gunakan Bahasa Indonesia yang rapi, lugas, tanpa basa-basi pembuka/penutup, dan hindari tanda pisah panjang (em dash).
5. Susun jawaban menggunakan tepat 4 subjudul Markdown (###) yang ringkas dan padat:
   ### Profil & Karakter Permainan
   ### Kelemahan Paling Krusial
   ### Rencana Persiapan Pembukaan
   ### Strategi Praktis di Papan`;

async function buildScoutingFactPrompt(
  report: ScoutingReport,
  stockfishScan?: StockfishPhaseScanResult | null
): Promise<string> {
  const { classifyChessComAccountStatus } = await import('./chessComScouting');
  const { profile, allTimeStats, last30Days, weaknesses } = report;

  const ratingsLines = (['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[])
    .filter((tc) => Boolean(allTimeStats[tc]))
    .map((tc) => {
      const s = allTimeStats[tc]!;
      return `- ${SCOUTING_TIME_CLASS_LABELS[tc]}: saat ini ${s.currentRating}, puncak ${s.bestRating ?? '-'}, rekor ${s.win}M-${s.draw}S-${s.loss}K (${s.winRate}% WR)`;
    })
    .join('\n');

  const trendLines = (['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[])
    .filter((tc) => Boolean(last30Days.trendsByTimeClass[tc]))
    .map((tc) => {
      const t = last30Days.trendsByTimeClass[tc]!;
      const delta = t.ratingDelta >= 0 ? `+${t.ratingDelta}` : `${t.ratingDelta}`;
      return `- ${SCOUTING_TIME_CLASS_LABELS[tc]}: ${t.gamesCount} game (${t.wins}M-${t.draws}S-${t.losses}K, ${t.winRate}% WR), rating ${t.startRating} -> ${t.endRating} (${delta}), rentang ${t.lowRating}-${t.peakRating}`;
    })
    .join('\n');

  const topWhite =
    last30Days.whiteOpenings
      .slice(0, 5)
      .map((o) => `- [${o.eco}] ${o.name}: ${o.games} game (${o.wins}M-${o.draws}S-${o.losses}K, skor ${o.scoreRate}%, avg lawan ${o.avgOpponentRating})`)
      .join('\n') || '- Tidak ada data';

  const topBlack =
    last30Days.blackOpenings
      .slice(0, 5)
      .map((o) => `- [${o.eco}] ${o.name}: ${o.games} game (${o.wins}M-${o.draws}S-${o.losses}K, skor ${o.scoreRate}%, avg lawan ${o.avgOpponentRating})`)
      .join('\n') || '- Tidak ada data';

  const weaknessLines = weaknesses
    .map((w) => `- [${w.severity.toUpperCase()}] ${w.title} (${w.metricBadge}): ${w.evidence}`)
    .join('\n');

  const stockfishBlock = stockfishScan
    ? `HASIL SCAN BLUNDER STOCKFISH WASM (SAMPEL ${stockfishScan.gamesScanned} KEKALAHAN TERAKHIR, ${stockfishScan.movesAnalyzed} LANGKAH, AKURASI ${stockfishScan.overallAccuracy}%):
- Opening: ${stockfishScan.byPhase.opening.moves} langkah, ${stockfishScan.byPhase.opening.blunders} blunder, ${stockfishScan.byPhase.opening.mistakes} mistake, avg loss ${stockfishScan.byPhase.opening.avgWinProbLoss}%
- Middlegame: ${stockfishScan.byPhase.middlegame.moves} langkah, ${stockfishScan.byPhase.middlegame.blunders} blunder, ${stockfishScan.byPhase.middlegame.mistakes} mistake, avg loss ${stockfishScan.byPhase.middlegame.avgWinProbLoss}%
- Endgame: ${stockfishScan.byPhase.endgame.moves} langkah, ${stockfishScan.byPhase.endgame.blunders} blunder, ${stockfishScan.byPhase.endgame.mistakes} mistake, avg loss ${stockfishScan.byPhase.endgame.avgWinProbLoss}%
- Fase terlemah menurut Stockfish: ${stockfishScan.weakestPhase ?? 'tidak cukup sampel'}`
    : 'HASIL SCAN STOCKFISH WASM: Belum dijalankan (gunakan statistik perilaku dan opening di atas saja).';

  const statusInfo = classifyChessComAccountStatus(profile.status);
  const statusPromptLine = statusInfo.isClosedOrBanned
    ? `Status: ${statusInfo.title} (kode API: ${statusInfo.rawStatus}) - sebutkan status penutupan/ban akun ini secara eksplisit di bagian awal laporan.`
    : `Status: ${statusInfo.badgeLabel} (${statusInfo.rawStatus})`;

  return `DATA SCOUTING TERVERIFIKASI CHESS.COM:
Profil:
- Username: ${profile.displayUsername}${profile.title ? ` (${profile.title})` : ''}
- Liga: ${profile.league ?? 'Tidak aktif / tidak tersedia'}
- Umur akun: ${profile.accountAgeLabel}
- Negara: ${profile.countryCode ?? '-'} | ${statusPromptLine} | Tactics tertinggi: ${report.tacticsHighest ?? '-'}

Rating Sepanjang Masa:
${ratingsLines || '- Belum ada rating tercatat'}

Ringkasan Sampel ${last30Days.totalGames} Game Terakhir (maks ${last30Days.statsSampleCap ?? 150} game):
- Total partai standar: ${last30Days.totalGames} (${last30Days.wins}M-${last30Days.draws}S-${last30Days.losses}K, ${last30Days.winRate}% WR)
- Putih: ${last30Days.whiteStats.games} game (${last30Days.whiteStats.winRate}% WR) | Hitam: ${last30Days.blackStats.games} game (${last30Days.blackStats.winRate}% WR)
- Rata-rata akurasi: ${last30Days.avgAccuracy !== null ? `${last30Days.avgAccuracy}% (dari ${last30Days.accuracySampleCount} game)` : 'tidak tersedia'}
- Panjang partai rata-rata: ${last30Days.avgMovesAll} langkah (menang ${last30Days.avgMovesOnWin}, kalah ${last30Days.avgMovesOnLoss}); kalah <=20 langkah: ${last30Days.shortLossesCount}; kalah >=40 langkah: ${last30Days.longLossesCount}
- Penyebab kekalahan: skakmat=${last30Days.lossBreakdown.checkmate}, menyerah=${last30Days.lossBreakdown.resigned}, timeout=${last30Days.lossBreakdown.timeout}, ditinggalkan=${last30Days.lossBreakdown.abandoned}
- Streak: menang maks ${last30Days.longestWinStreak}x, kalah maks ${last30Days.longestLossStreak}x, sesi tilt (3+ kalah dalam <20 menit): ${last30Days.tiltClusters}x
- Vs lawan >= +50 Elo: ${last30Days.vsHigherRated.games} game (${last30Days.vsHigherRated.winRate}% WR) | Vs lawan <= -50 Elo: ${last30Days.vsLowerRated.games} game (${last30Days.vsLowerRated.winRate}% WR)

Tren Rating per Mode (Sampel ${last30Days.totalGames} Game):
${trendLines || '- Tidak ada pertandingan pada arsip terbaru'}

Opening Favorit sebagai Putih (${last30Days.totalGames} game terakhir):
${topWhite}

Opening Favorit sebagai Hitam (${last30Days.totalGames} game terakhir):
${topBlack}

Temuan Kelemahan Deterministik:
${weaknessLines}

${stockfishBlock}

Tulis laporan scouting taktis dan strategis yang tajam berdasarkan data di atas. Maksimal 280 sampai 380 kata, padat, konkret, dan sebutkan angka bukti pentingnya.`;
}

/**
 * Generates an AI scouting analysis using Gemini API strictly grounded in verified Chess.com stats
 * and optional Stockfish WASM phase blunder metrics.
 */
export async function analyzeScoutingWithGemini(params: {
  apiKey: string;
  model: GeminiModelId;
  report: ScoutingReport;
  stockfishScan?: StockfishPhaseScanResult | null;
}): Promise<string> {
  const { apiKey, model, report, stockfishScan } = params;
  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('API key Gemini belum diisi di Pengaturan.');
  }

  try {
    const client = await createGeminiClient(trimmedKey);
    const scoutingInput = await buildScoutingFactPrompt(report, stockfishScan);
    const interaction = await client.interactions.create({
      model,
      system_instruction: SCOUTING_SYSTEM_INSTRUCTION,
      input: scoutingInput,
      store: false,
      generation_config: {
        thinking_level: getThinkingLevel(model),
      },
    });

    recordGeminiUsage(model, extractUsageDelta(interaction.usage));

    const text = interaction.output_text?.trim();
    if (!text) {
      throw new Error('Gemini mengembalikan respons kosong.');
    }
    return text;
  } catch (err) {
    throw new Error(extractErrorMessage(err));
  }
}
