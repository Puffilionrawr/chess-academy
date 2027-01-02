import type { MoveRecord, PieceColor, SavedGameSummary } from '../types/chess';

export const STANDARD_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type PgnResultToken = '1-0' | '0-1' | '1/2-1/2' | '*';

function escapePgnTagValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ').trim();
}

function formatPgnDate(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}.${mm}.${dd}`;
}

export function resolvePgnResultToken(
  result: SavedGameSummary['result'] | null | undefined,
  playerColor: PieceColor
): PgnResultToken {
  if (!result || result === 'unfinished') return '*';
  if (result === 'draw') return '1/2-1/2';
  if (result === 'win') return playerColor === 'w' ? '1-0' : '0-1';
  return playerColor === 'w' ? '0-1' : '1-0';
}

function parseStartFullmoveNumber(fen: string): number {
  const parts = fen.trim().split(/\s+/);
  const parsed = parts.length >= 6 ? parseInt(parts[5], 10) : 1;
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

/**
 * Builds a standard, chess.js / Chess.com / Lichess compatible PGN string from live or finished moves.
 * Properly includes [SetUp "1"] and [FEN "..."] tags for custom starting positions and handles
 * Black-to-move first plies using standard "N..." notation.
 */
export function buildLiveGamePgn(params: {
  moves: Array<Pick<MoveRecord, 'color' | 'san'>>;
  startFen?: string;
  whiteName: string;
  blackName: string;
  result?: SavedGameSummary['result'] | null;
  playerColor: PieceColor;
  terminationReason?: string | null;
  openingName?: string | null;
  openingEco?: string | null;
  eventName?: string;
  date?: Date;
}): string {
  const {
    moves,
    startFen = STANDARD_START_FEN,
    whiteName,
    blackName,
    result = null,
    playerColor,
    terminationReason = null,
    openingName = null,
    openingEco = null,
    eventName = 'Karsa Catur',
    date = new Date(),
  } = params;

  const trimmedStartFen = startFen.trim() || STANDARD_START_FEN;
  const isCustomStart = trimmedStartFen !== STANDARD_START_FEN;
  const resultToken = resolvePgnResultToken(result, playerColor);

  const headers: string[] = [
    `[Event "${escapePgnTagValue(eventName)}"]`,
    `[Site "Karsa Catur"]`,
    `[Date "${formatPgnDate(date)}"]`,
    `[White "${escapePgnTagValue(whiteName)}"]`,
    `[Black "${escapePgnTagValue(blackName)}"]`,
    `[Result "${resultToken}"]`,
  ];

  if (openingEco) {
    headers.push(`[ECO "${escapePgnTagValue(openingEco)}"]`);
  }
  if (openingName) {
    headers.push(`[Opening "${escapePgnTagValue(openingName)}"]`);
  }
  if (terminationReason) {
    headers.push(`[Termination "${escapePgnTagValue(terminationReason)}"]`);
  }
  if (isCustomStart) {
    headers.push(`[SetUp "1"]`);
    headers.push(`[FEN "${escapePgnTagValue(trimmedStartFen)}"]`);
  }

  const tokens: string[] = [];
  let fullmove = isCustomStart ? parseStartFullmoveNumber(trimmedStartFen) : 1;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    if (m.color === 'w') {
      tokens.push(`${fullmove}. ${m.san}`);
    } else {
      if (i === 0) {
        tokens.push(`${fullmove}... ${m.san}`);
      } else {
        tokens.push(m.san);
      }
      fullmove += 1;
    }
  }

  tokens.push(resultToken);

  return `${headers.join('\n')}\n\n${tokens.join(' ')}`;
}

/**
 * Copies text to the system clipboard with an execCommand fallback for restricted contexts.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
