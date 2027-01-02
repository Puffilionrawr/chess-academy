import type { FairPlayRiskLevel, ScoutingReport } from '../types/scouting';

export const CHESS_COM_USERNAME_REGEX = /^[a-zA-Z0-9_-]{3,25}$/;

export interface ParsedTournamentValidItem {
  id: string;
  username: string;
  normalized: string;
  lineNumber: number;
}

export interface ParsedTournamentDuplicateItem {
  id: string;
  username: string;
  normalized: string;
  lineNumber: number;
  firstLineNumber: number;
}

export interface ParsedTournamentInvalidItem {
  id: string;
  rawCandidate: string;
  reason: string;
  lineNumber: number;
}

export interface TournamentParseResult {
  valid: ParsedTournamentValidItem[];
  duplicates: ParsedTournamentDuplicateItem[];
  invalid: ParsedTournamentInvalidItem[];
  strippedPhoneLinesCount: number;
  skippedEmptySlotsCount: number;
}

export type BatchAccountStatus =
  | 'queued'
  | 'loading'
  | 'done'
  | 'insufficient_data'
  | 'not_found_404'
  | 'closed_410'
  | 'forbidden_403'
  | 'rate_limited_429'
  | 'error';

export interface TournamentBatchAccountRow {
  id: string;
  username: string;
  normalized: string;
  status: BatchAccountStatus;
  fromCache: boolean;
  /** 0..100 Fair-Play anomaly index (null if insufficient_data or error) */
  anomalyIndex: number | null;
  fairPlayLevel: FairPlayRiskLevel | null;
  fairPlayLevelLabel: string | null;
  isOfficiallyBanned: boolean;
  eloRapid: number | null;
  gamesCount: number;
  statusNote: string;
  /** Full cached ScoutingReport in RAM for instant 0ms "Buka Dossier" */
  report?: ScoutingReport;
}

/**
 * Strips emojis, pictographs, dingbats, variation selectors, and zero-width characters
 * commonly appended in WhatsApp registration lists (e.g. ✅, ☑️, 🔥, ♟️, 🏆).
 */
function stripEmojisAndStatusSymbols(input: string): string {
  return input
    .replace(/[\u200B-\u200F\uFE0E\uFE0F\u2060\uFEFF]/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u2600-\u27BF]/g, '')
    .replace(/[✅☑️✔✔️❌✖️🔥⚡⭐🌟🏆♟️♞♚♛♜♝•●▪▫▶►➤➜➔→]/g, '');
}

/**
 * Detects whether a line is a phone number / contact line that MUST be discarded
 * strictly in browser RAM (never stored or sent anywhere).
 */
function isPhoneOrContactLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;

  // Explicit Indonesian / English phone labels
  if (
    /^(?:\d{1,4}\s*[.)-]\s*)?(?:no\.?\s*hp|no\.?\s*wa|no\.?\s*telp|nomor\s*hp|nomor\s*wa|hp|wa|whatsapp|telp|telepon|phone|kontak|contact)\s*[:=-]?/i.test(
      trimmed
    )
  ) {
    return true;
  }

  // Pure phone-like numeric pattern (e.g. "+62 812-3456-7890", "081234567890", "62812...")
  const compact = trimmed.replace(/[\s().-]/g, '');
  if (/^(?:\+?62|0)8\d{7,13}$/.test(compact)) return true;
  if (/^\+?\d{9,15}$/.test(compact)) return true;

  return false;
}

/**
 * Detects pure section header / decorative divider lines in WA registration lists.
 */
function isPureHeaderOrDividerLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (/^[-=_~*#]{3,}$/.test(trimmed)) return true;
  if (
    /^(?:daftar\s+peserta|list\s+peserta|peserta\s+turnamen|pendaftaran|turnamen\s+catur|format\s+pendaftaran|slot\s+peserta|username\s*,\s*.*|nama\s*,\s*.*)/i.test(
      trimmed
    ) &&
    !trimmed.includes('chess.com/member/')
  ) {
    return true;
  }
  return false;
}

/**
 * Removes inline phone numbers if a registrant placed both username & phone on one line
 * (e.g., "Nama : Ridwanchess / 0812-3456-7890" -> "Ridwanchess").
 */
function stripInlinePhoneFragments(text: string): { cleaned: string; hadPhone: boolean } {
  let hadPhone = false;
  let out = text;

  // Strip trailing label + phone: "no hp: 08...", "wa: 08...", "hp 08..."
  const labelPhoneRegex =
    /(?:[,/|;-]|\s)+(?:no\.?\s*hp|no\.?\s*wa|hp|wa|telp|phone)\s*[:=-]?\s*\+?[\d\s().-]{7,}/gi;
  if (labelPhoneRegex.test(out)) {
    hadPhone = true;
    out = out.replace(labelPhoneRegex, ' ');
  }

  // Strip standalone Indonesian / international phone numbers after delimiter/space
  const barePhoneRegex = /(?:[,/|;-]|\s)+(?:\+?62|0)8[\d\s().-]{7,15}\b/g;
  if (barePhoneRegex.test(out)) {
    hadPhone = true;
    out = out.replace(barePhoneRegex, ' ');
  }

  return { cleaned: out, hadPhone };
}

/**
 * Extracts a username if the candidate is a Chess.com profile/stats URL.
 */
function extractUsernameFromChessComUrl(candidate: string): string | null {
  const m = candidate.match(
    /(?:https?:\/\/)?(?:www\.)?chess\.com\/(?:member|stats\/live\/(?:rapid|blitz|bullet|daily))\/([^/?#\s]+)/i
  );
  if (!m?.[1]) return null;
  try {
    return decodeURIComponent(m[1]).trim();
  } catch {
    return m[1].trim();
  }
}

export function validateChessComUsernameCandidate(rawCandidate: string): {
  valid: boolean;
  reason?: string;
} {
  const trimmed = rawCandidate.trim();
  if (!trimmed) return { valid: false, reason: 'Kosong' };
  if (/\s/.test(trimmed)) {
    return { valid: false, reason: 'Mengandung spasi (gunakan nama akun Chess.com, bukan nama asli)' };
  }
  if (trimmed.length < 3) {
    return { valid: false, reason: 'Terlalu pendek (minimal 3 karakter)' };
  }
  if (trimmed.length > 25) {
    return { valid: false, reason: 'Terlalu panjang (maksimal 25 karakter)' };
  }
  if (!CHESS_COM_USERNAME_REGEX.test(trimmed)) {
    return { valid: false, reason: 'Mengandung karakter tidak valid (hanya huruf, angka, _, -)' };
  }
  return { valid: true };
}

/**
 * Smart Client-Side Auto-Parser for Tournament Batch Scouting.
 * Supports raw WhatsApp registration copy-pastes, plain username lists, and CSV/TXT uploads.
 * Immediately strips and discards all phone numbers and empty slots strictly in memory.
 */
export function parseTournamentParticipants(rawText: string): TournamentParseResult {
  const valid: ParsedTournamentValidItem[] = [];
  const duplicates: ParsedTournamentDuplicateItem[] = [];
  const invalid: ParsedTournamentInvalidItem[] = [];
  const seenNormalized = new Map<string, number>();

  let strippedPhoneLinesCount = 0;
  let skippedEmptySlotsCount = 0;

  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNumber = idx + 1;
    const rawLine = lines[idx];
    const withoutBom = rawLine.replace(/^\uFEFF/, '').trim();
    if (!withoutBom) continue;

    // 1. Discard phone / WhatsApp contact lines immediately in RAM
    if (isPhoneOrContactLine(withoutBom)) {
      strippedPhoneLinesCount += 1;
      continue;
    }

    // 2. Skip decorative headers / CSV header row
    if (isPureHeaderOrDividerLine(withoutBom)) {
      continue;
    }

    // Strip emojis & status symbols first
    let working = stripEmojisAndStatusSymbols(withoutBom).trim();
    if (!working) {
      skippedEmptySlotsCount += 1;
      continue;
    }

    // If CSV row with multiple columns (e.g. "1,Ridwanchess,081234..." or "Ridwanchess,rapid"),
    // inspect columns cleanly and ignore pure-index & phone columns
    if (working.includes(',') && !working.includes(':') && !working.includes('chess.com/')) {
      const cells = working
        .split(',')
        .map((c) => c.replace(/^["']|["']$/g, '').trim())
        .filter(Boolean);
      const nonMetaCells: string[] = [];
      for (const cell of cells) {
        if (/^\d{1,4}$/.test(cell)) continue; // row index column
        if (isPhoneOrContactLine(cell)) {
          strippedPhoneLinesCount += 1;
          continue;
        }
        nonMetaCells.push(cell);
      }
      if (nonMetaCells.length === 0) {
        skippedEmptySlotsCount += 1;
        continue;
      }
      working = nonMetaCells[0];
    }

    // Strip inline phone numbers if registrant put phone on same line as username
    const inlinePhone = stripInlinePhoneFragments(working);
    if (inlinePhone.hadPhone) {
      strippedPhoneLinesCount += 1;
      working = inlinePhone.cleaned.trim();
    }

    // 3. Strip leading slot numbering: "1.", "123.", "12)", "#5", "- ", "* "
    const hadLeadingNumber = /^(?:#?\d{1,4}\s*[.):-]\s*|[-*•]\s+)/.test(working);
    working = working.replace(/^(?:#?\d{1,4}\s*[.):-]\s*|[-*•]\s+)/, '').trim();

    // 4. Extract text after Indonesian/English username labels ("Nama :", "Username:", "ID Chess.com :", "Akun:")
    const labelMatch = working.match(
      /^(?:nama\s*(?:akun|chess\.?com|id)?|username\s*(?:chess\.?com)?|id\s*(?:chess\.?com)?|akun\s*(?:chess\.?com)?|chess\.?com|nick(?:name)?)\s*[:=-]\s*(.*)$/i
    );
    const hadFieldLabel = Boolean(labelMatch);
    if (labelMatch) {
      working = (labelMatch[1] ?? '').trim();
    } else if (/^(?:nama|username|id|akun|chess\.?com)\s*$/i.test(working)) {
      skippedEmptySlotsCount += 1;
      continue;
    }

    // 5. Handle empty registration slots (e.g. "123. Nama :", "124.", "125. -")
    if (!working || /^[-._:?/\\]+$/.test(working)) {
      if (hadLeadingNumber || hadFieldLabel) {
        skippedEmptySlotsCount += 1;
      }
      continue;
    }

    // 6. Check again if remaining text is a phone number (e.g. "1. 081234567890")
    if (isPhoneOrContactLine(working)) {
      strippedPhoneLinesCount += 1;
      continue;
    }

    // 7. Extract username from Chess.com URL if pasted directly
    const fromUrl = extractUsernameFromChessComUrl(working);
    if (fromUrl) {
      working = fromUrl;
    }

    // Clean leading '@' and trailing stray punctuation like commas, semicolons, quotes
    working = working.replace(/^@+/, '').replace(/^["'`]+|["'`,;]+$/g, '').trim();
    // Collapse internal multiple spaces to single space
    working = working.replace(/\s+/g, ' ');

    if (!working) {
      skippedEmptySlotsCount += 1;
      continue;
    }

    const validation = validateChessComUsernameCandidate(working);
    if (!validation.valid) {
      invalid.push({
        id: `inv-${lineNumber}-${invalid.length}`,
        rawCandidate: working,
        reason: validation.reason ?? 'Format tidak valid',
        lineNumber,
      });
      continue;
    }

    const normalized = working.toLowerCase();
    const firstSeenLine = seenNormalized.get(normalized);
    if (firstSeenLine !== undefined) {
      duplicates.push({
        id: `dup-${lineNumber}-${duplicates.length}`,
        username: working,
        normalized,
        lineNumber,
        firstLineNumber: firstSeenLine,
      });
      continue;
    }

    seenNormalized.set(normalized, lineNumber);
    valid.push({
      id: `val-${normalized}`,
      username: working,
      normalized,
      lineNumber,
    });
  }

  return {
    valid,
    duplicates,
    invalid,
    strippedPhoneLinesCount,
    skippedEmptySlotsCount,
  };
}

/**
 * Formats a concise, WhatsApp-ready screening summary containing only accounts
 * at or above `threshold` (sorted highest-to-lowest), followed by manual-check items
 * and a clear 1-line fair-play disclaimer.
 */
export function buildTournamentWhatsAppSummary(params: {
  rows: TournamentBatchAccountRow[];
  invalidItems: ParsedTournamentInvalidItem[];
  threshold: number;
}): string {
  const { rows, invalidItems, threshold } = params;

  const detected = rows
    .filter(
      (r) =>
        (r.status === 'done' && r.anomalyIndex !== null && r.anomalyIndex >= threshold) ||
        r.isOfficiallyBanned
    )
    .sort((a, b) => (b.anomalyIndex ?? -1) - (a.anomalyIndex ?? -1));

  const manualCheck: string[] = [];
  for (const r of rows) {
    if (
      r.status === 'not_found_404' ||
      r.status === 'closed_410' ||
      r.status === 'forbidden_403' ||
      r.status === 'rate_limited_429' ||
      r.status === 'insufficient_data' ||
      r.status === 'error'
    ) {
      manualCheck.push(`- ${r.username} (${r.statusNote})`);
    }
  }
  for (const inv of invalidItems) {
    manualCheck.push(`- ${inv.rawCandidate} (Format tidak valid: ${inv.reason})`);
  }

  const lines: string[] = [];
  lines.push(`*Hasil Screening Turnamen Karsa Catur (Ambang >= ${threshold}%)*`);

  if (detected.length === 0) {
    lines.push(`Tidak ada akun dengan Indeks Anomali >= ${threshold}%.`);
  } else {
    detected.forEach((r, idx) => {
      const tag = r.isOfficiallyBanned
        ? ' [DITUTUP RESMI FAIR PLAY]'
        : r.fairPlayLevelLabel
        ? ` (${r.fairPlayLevelLabel})`
        : '';
      lines.push(`${idx + 1}. ${r.username} — ${r.anomalyIndex ?? 0}%${tag}`);
    });
  }

  if (manualCheck.length > 0) {
    lines.push('');
    lines.push('*Perlu Cek Manual / Gagal Diproses:*');
    lines.push(...manualCheck);
  }

  lines.push('');
  lines.push(
    '_Catatan: Indeks anomali statistik untuk screening awal panitia, bukan bukti pasti kecurangan. Lakukan verifikasi manual lewat Review Partai._'
  );

  return lines.join('\n');
}

/**
 * Escapes a single CSV field according to RFC-4180 while defending against
 * Excel/Google Sheets CSV Formula Injection (`=`, `+`, `-`, `@`, tab, CR).
 */
function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates a full RFC-4180 CSV export (`username,anomaly_index,status,elo_rapid,games_count,note`)
 * sorted by anomaly index descending, followed by failed/manual-check and invalid entries.
 */
export function buildTournamentResultsCsv(params: {
  rows: TournamentBatchAccountRow[];
  invalidItems: ParsedTournamentInvalidItem[];
}): string {
  const { rows, invalidItems } = params;
  const header = ['username', 'anomaly_index', 'status', 'elo_rapid', 'games_count', 'note'];

  const sortedRows = [...rows].sort((a, b) => {
    const aScore = a.anomalyIndex ?? -1;
    const bScore = b.anomalyIndex ?? -1;
    if (bScore !== aScore) return bScore - aScore;
    return a.username.localeCompare(b.username);
  });

  const csvLines: string[] = [header.join(',')];

  for (const r of sortedRows) {
    csvLines.push(
      [
        escapeCsvCell(r.username),
        escapeCsvCell(r.anomalyIndex !== null ? r.anomalyIndex : ''),
        escapeCsvCell(r.fairPlayLevelLabel ?? r.status),
        escapeCsvCell(r.eloRapid !== null ? r.eloRapid : ''),
        escapeCsvCell(r.gamesCount),
        escapeCsvCell(r.statusNote),
      ].join(',')
    );
  }

  for (const inv of invalidItems) {
    csvLines.push(
      [
        escapeCsvCell(inv.rawCandidate),
        '',
        'invalid_format',
        '',
        '',
        escapeCsvCell(`Format tidak valid: ${inv.reason}`),
      ].join(',')
    );
  }

  return csvLines.join('\r\n');
}

function escapeMarkdownCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '-' : String(value);
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/[<>]/g, '')
    .trim() || '-';
}

/**
 * Builds a clean, structured Markdown (.md) tournament screening report containing
 * executive summary, detected accounts (>= threshold), full sorted results table,
 * manual-check items, and fair-play disclaimer (zero raw input / phone leakage).
 */
export function buildTournamentResultsMarkdown(params: {
  rows: TournamentBatchAccountRow[];
  invalidItems: ParsedTournamentInvalidItem[];
  threshold: number;
  generatedAtIso?: string;
}): string {
  const { rows, invalidItems, threshold, generatedAtIso } = params;
  const stamp = generatedAtIso ?? new Date().toISOString();

  const sortedAll = [...rows].sort((a, b) => {
    if (a.isOfficiallyBanned !== b.isOfficiallyBanned) {
      return a.isOfficiallyBanned ? -1 : 1;
    }
    const aScore = a.anomalyIndex ?? -1;
    const bScore = b.anomalyIndex ?? -1;
    if (bScore !== aScore) return bScore - aScore;
    return a.username.localeCompare(b.username);
  });

  const detected = sortedAll.filter(
    (r) =>
      (r.status === 'done' && r.anomalyIndex !== null && r.anomalyIndex >= threshold) ||
      r.isOfficiallyBanned
  );

  const manualFailed = sortedAll.filter(
    (r) =>
      r.status === 'not_found_404' ||
      r.status === 'closed_410' ||
      r.status === 'forbidden_403' ||
      r.status === 'rate_limited_429' ||
      r.status === 'insufficient_data' ||
      r.status === 'error'
  );

  const lines: string[] = [];
  lines.push('# Laporan Screening Turnamen Chess.com — Karsa Catur');
  lines.push('');
  lines.push(`- **Waktu Pembuatan:** ${stamp}`);
  lines.push(`- **Ambang Batas Indeks Anomali:** >= ${threshold}%`);
  lines.push(`- **Total Akun Valid Diproses:** ${sortedAll.length}`);
  lines.push(`- **Terdeteksi (>= ${threshold}% / Fair Play Ban):** ${detected.length}`);
  lines.push(`- **Gagal / Perlu Cek Manual:** ${manualFailed.length + invalidItems.length}`);
  lines.push('');

  lines.push(`## 1. Akun Terdeteksi (Indeks Anomali >= ${threshold}%)`);
  lines.push('');
  if (detected.length === 0) {
    lines.push(`Tidak ada akun yang memenuhi ambang batas Indeks Anomali >= ${threshold}%.`);
  } else {
    lines.push('| No | Username | Indeks Anomali | Kategori | Elo Rapid | Game | Catatan |');
    lines.push('| ---: | :--- | ---: | :--- | ---: | ---: | :--- |');
    detected.forEach((r, idx) => {
      const scoreText = r.anomalyIndex !== null ? `${r.anomalyIndex}%` : '-';
      const cat = r.isOfficiallyBanned
        ? 'Ditutup Resmi Fair Play'
        : r.fairPlayLevelLabel ?? r.status;
      lines.push(
        `| ${idx + 1} | ${escapeMarkdownCell(r.username)} | **${scoreText}** | ${escapeMarkdownCell(
          cat
        )} | ${escapeMarkdownCell(r.eloRapid)} | ${r.gamesCount} | ${escapeMarkdownCell(
          r.statusNote
        )} |`
      );
    });
  }
  lines.push('');

  lines.push('## 2. Daftar Lengkap Hasil Screening');
  lines.push('');
  if (sortedAll.length === 0) {
    lines.push('Belum ada akun valid yang diproses.');
  } else {
    lines.push('| No | Username | Indeks Anomali | Elo Rapid | Game | Status |');
    lines.push('| ---: | :--- | ---: | ---: | ---: | :--- |');
    sortedAll.forEach((r, idx) => {
      const scoreText = r.anomalyIndex !== null ? `${r.anomalyIndex}%` : '-';
      const gamesText = r.status === 'done' || r.status === 'insufficient_data' ? String(r.gamesCount) : '-';
      lines.push(
        `| ${idx + 1} | ${escapeMarkdownCell(r.username)} | ${scoreText} | ${escapeMarkdownCell(
          r.eloRapid
        )} | ${gamesText} | ${escapeMarkdownCell(r.statusNote)} |`
      );
    });
  }
  lines.push('');

  if (manualFailed.length > 0 || invalidItems.length > 0) {
    lines.push('## 3. Gagal Diproses / Perlu Cek Manual');
    lines.push('');
    for (const r of manualFailed) {
      lines.push(`- \`${escapeMarkdownCell(r.username)}\` — ${escapeMarkdownCell(r.statusNote)}`);
    }
    for (const inv of invalidItems) {
      lines.push(
        `- \`${escapeMarkdownCell(inv.rawCandidate)}\` — Format tidak valid (baris ${
          inv.lineNumber
        }: ${escapeMarkdownCell(inv.reason)})`
      );
    }
    lines.push('');
  }

  lines.push('---');
  lines.push(
    '_Catatan Fair Play: Indeks Anomali Statistik dihitung menggunakan algoritma yang sama dengan Single Scouting Karsa Catur untuk membantu screening awal panitia turnamen. Skor ini bukan bukti pasti kecurangan; verifikasi manual melalui Review Partai & Deep Fair-Play Scan tetap diwajibkan sebelum menjatuhkan sanksi._'
  );

  return lines.join('\n');
}
