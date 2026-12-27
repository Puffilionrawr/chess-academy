import { Chess } from 'chess.js';
import type {
  DifficultyPreset,
  EngineAnalysis,
  EngineLine,
  EngineScore,
  EngineVariant,
} from '../types/chess';
import { uciLineToSan } from './tacticalAnalyzer';

interface AnalyzeOptions {
  depth?: number;
  multiPv?: number;
  moveTimeMs?: number;
}

interface ParsedInfoLine {
  multipv: number;
  depth: number;
  score: EngineScore;
  pvUci: string[];
}

function isWasmSupported(): boolean {
  try {
    return (
      typeof WebAssembly === 'object' &&
      WebAssembly.validate(Uint8Array.of(0x0, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00))
    );
  } catch {
    return false;
  }
}

function getWorkerScriptUrl(variant: EngineVariant): string {
  const wasmOk = isWasmSupported();
  if (variant === 'sf19-nnue' && wasmOk) {
    return new URL('stockfish/stockfish-19-lite-single.js', document.baseURI).toString();
  }
  const fileName = wasmOk ? 'stockfish.wasm.js' : 'stockfish.js';
  return new URL(`stockfish/${fileName}`, document.baseURI).toString();
}

/**
 * Parses a UCI "info ..." line and normalizes score to White's perspective.
 * Stockfish reports scores relative to the side to move (`turn`), so we invert when `turn === 'b'`.
 */
function parseUciInfo(line: string, turn: 'w' | 'b'): ParsedInfoLine | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || !line.includes(' score ')) {
    return null;
  }
  // Skip aspiration-window fail-high / fail-low bound lines so exact scores are preserved
  if (line.includes(' lowerbound ') || line.includes(' upperbound ')) {
    return null;
  }
  const depthMatch = line.match(/\bdepth (\d+)/);
  const multipvMatch = line.match(/\bmultipv (\d+)/);
  const scoreMatch = line.match(/\bscore (cp|mate) (-?\d+)/);
  const pvMatch = line.match(/\bpv (.+)$/);

  if (!depthMatch || !scoreMatch || !pvMatch) return null;

  const depth = parseInt(depthMatch[1], 10);
  const multipv = multipvMatch ? parseInt(multipvMatch[1], 10) : 1;
  const scoreType = scoreMatch[1];
  const rawVal = parseInt(scoreMatch[2], 10);
  const sign = turn === 'w' ? 1 : -1;

  const score: EngineScore =
    scoreType === 'cp'
      ? { cp: rawVal * sign, mate: null }
      : { cp: null, mate: rawVal * sign };

  const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);

  return { multipv, depth, score, pvUci };
}

/**
 * Single serialized Stockfish Web Worker instance with clean promise queuing and UCI handshake.
 */
class StockfishWorkerClient {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private activeListener: ((line: string) => void) | null = null;
  private variant: EngineVariant = 'sf19-nnue';
  private engineIdName: string = 'Stockfish';

  public getEngineName(): string {
    return this.engineIdName;
  }

  public getVariant(): EngineVariant {
    return this.variant;
  }

  public init(variant?: EngineVariant): Promise<void> {
    if (variant && variant !== this.variant && this.worker) {
      this.terminate();
    }
    if (variant) {
      this.variant = variant;
    }
    if (this.readyPromise) return this.readyPromise;

    this.readyPromise = this.bootWorker(this.variant).catch(async (primaryErr) => {
      // Automatic fallback from Stockfish 19 NNUE to Stockfish 10 fast if browser lacks newer WASM support
      if (this.variant === 'sf19-nnue') {
        this.terminate();
        this.variant = 'sf10-fast';
        return this.bootWorker('sf10-fast');
      }
      throw primaryErr;
    });

    return this.readyPromise;
  }

  private bootWorker(variant: EngineVariant): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      try {
        const scriptUrl = getWorkerScriptUrl(variant);
        const worker = new Worker(scriptUrl);
        this.worker = worker;

        let settled = false;
        const timeout = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          reject(new Error(`Stockfish (${variant}) timeout saat inisialisasi WebAssembly.`));
        }, 20000);

        let sawUciOk = false;

        worker.onmessage = (event: MessageEvent) => {
          const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
          const lines = text.split(/\r?\n/);
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line) continue;

            if (line.startsWith('id name ')) {
              this.engineIdName = line.slice('id name '.length).trim();
            }

            if (!sawUciOk && line === 'uciok') {
              sawUciOk = true;
              worker.postMessage('isready');
              continue;
            }
            if (sawUciOk && line === 'readyok' && !settled) {
              settled = true;
              window.clearTimeout(timeout);
              worker.onmessage = (ev: MessageEvent) => {
                const payload = typeof ev.data === 'string' ? ev.data : String(ev.data ?? '');
                for (const l of payload.split(/\r?\n/)) {
                  const trimmed = l.trim();
                  if (trimmed && this.activeListener) {
                    this.activeListener(trimmed);
                  }
                }
              };
              resolve();
              return;
            }
          }
        };

        worker.onerror = (err) => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeout);
          reject(new Error(`Stockfish worker error: ${err.message || 'Gagal memuat file WebAssembly.'}`));
        };

        worker.postMessage('uci');
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private post(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private waitReady(): Promise<void> {
    return new Promise<void>((resolve) => {
      const safety = window.setTimeout(() => {
        this.activeListener = null;
        resolve();
      }, 6000);

      this.activeListener = (line: string) => {
        if (line === 'readyok') {
          window.clearTimeout(safety);
          this.activeListener = null;
          resolve();
        }
      };
      this.post('isready');
    });
  }

  public analyze(fen: string, options: AnalyzeOptions = {}): Promise<EngineAnalysis> {
    const depth = options.depth ?? 12;
    const multiPv = options.multiPv ?? 1;
    const moveTimeMs = options.moveTimeMs;

    return this.enqueue(async () => {
      await this.init();

      const chess = new Chess(fen);
      if (chess.isGameOver()) {
        const turn = chess.turn();
        const score: EngineScore = chess.isCheckmate()
          ? { cp: null, mate: turn === 'w' ? -0 : 0 }
          : { cp: 0, mate: null };
        return {
          fen,
          depth: 0,
          bestMoveUci: null,
          bestMoveSan: null,
          score,
          lines: [],
        };
      }

      const turn = chess.turn();
      this.post('setoption name Skill Level value 20');
      this.post(`setoption name MultiPV value ${multiPv}`);
      await this.waitReady();

      const lineMap = new Map<number, ParsedInfoLine>();

      const bestMoveUci = await new Promise<string | null>((resolve) => {
        const safetyMs = moveTimeMs ? moveTimeMs + 4500 : 12000;
        const safetyTimer = window.setTimeout(() => {
          this.post('stop');
        }, safetyMs);

        this.activeListener = (line: string) => {
          if (line.startsWith('info ')) {
            const parsed = parseUciInfo(line, turn);
            if (parsed) {
              const existing = lineMap.get(parsed.multipv);
              if (!existing || parsed.depth >= existing.depth) {
                lineMap.set(parsed.multipv, parsed);
              }
            }
          } else if (line.startsWith('bestmove ')) {
            window.clearTimeout(safetyTimer);
            this.activeListener = null;
            const tokens = line.split(/\s+/);
            const bm = tokens[1] && tokens[1] !== '(none)' ? tokens[1] : null;
            resolve(bm);
          }
        };

        this.post(`position fen ${fen}`);
        if (moveTimeMs) {
          this.post(`go depth ${depth} movetime ${moveTimeMs}`);
        } else {
          this.post(`go depth ${depth}`);
        }
      });

      const sortedParsed = Array.from(lineMap.values()).sort((a, b) => a.multipv - b.multipv);
      const lines: EngineLine[] = sortedParsed.map((item) => ({
        multipv: item.multipv,
        depth: item.depth,
        score: item.score,
        pvUci: item.pvUci,
        pvSan: uciLineToSan(fen, item.pvUci, 6),
      }));

      const primaryLine = lines[0];
      const finalBestUci = bestMoveUci ?? primaryLine?.pvUci[0] ?? null;
      const bestMoveSan = finalBestUci ? uciLineToSan(fen, [finalBestUci], 1)[0] ?? null : null;

      return {
        fen,
        depth: primaryLine?.depth ?? depth,
        bestMoveUci: finalBestUci,
        bestMoveSan,
        score: primaryLine?.score ?? { cp: 0, mate: null },
        lines,
      };
    });
  }

  public pickOpponentMove(fen: string, difficulty: DifficultyPreset): Promise<string | null> {
    return this.enqueue(async () => {
      await this.init();

      const chess = new Chess(fen);
      if (chess.isGameOver()) return null;

      this.post('setoption name MultiPV value 1');
      this.post(`setoption name Skill Level value ${difficulty.skillLevel}`);
      await this.waitReady();

      const bestMoveUci = await new Promise<string | null>((resolve) => {
        const safetyTimer = window.setTimeout(() => {
          this.post('stop');
        }, difficulty.moveTimeMs + 5000);

        this.activeListener = (line: string) => {
          if (line.startsWith('bestmove ')) {
            window.clearTimeout(safetyTimer);
            this.activeListener = null;
            const tokens = line.split(/\s+/);
            const bm = tokens[1] && tokens[1] !== '(none)' ? tokens[1] : null;
            resolve(bm);
          }
        };

        this.post(`position fen ${fen}`);
        this.post(`go depth ${difficulty.depthLimit} movetime ${difficulty.moveTimeMs}`);
      });

      return bestMoveUci;
    });
  }

  public resetNewGame(): Promise<void> {
    return this.enqueue(async () => {
      await this.init();
      this.post('ucinewgame');
      await this.waitReady();
    });
  }

  public terminate(): void {
    try {
      this.worker?.postMessage('quit');
    } catch {
      // Ignore
    }
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
    this.activeListener = null;
  }
}

/**
 * Dual-worker Stockfish service supporting hot-switching between Stockfish 19 Lite NNUE
 * and lightweight Stockfish 10 Fast WASM.
 */
class StockfishService {
  private analyzer = new StockfishWorkerClient();
  private opponent = new StockfishWorkerClient();

  public async ensureReady(variant: EngineVariant = 'sf19-nnue'): Promise<{
    activeVariant: EngineVariant;
    engineName: string;
  }> {
    await Promise.all([this.analyzer.init(variant), this.opponent.init(variant)]);
    return {
      activeVariant: this.analyzer.getVariant(),
      engineName: this.analyzer.getEngineName(),
    };
  }

  public async switchVariant(variant: EngineVariant): Promise<{
    activeVariant: EngineVariant;
    engineName: string;
  }> {
    this.analyzer.terminate();
    this.opponent.terminate();
    return this.ensureReady(variant);
  }

  public analyzePosition(fen: string, options?: AnalyzeOptions): Promise<EngineAnalysis> {
    return this.analyzer.analyze(fen, options);
  }

  public pickOpponentMove(fen: string, difficulty: DifficultyPreset): Promise<string | null> {
    return this.opponent.pickOpponentMove(fen, difficulty);
  }

  public async newGame(): Promise<void> {
    await Promise.all([this.analyzer.resetNewGame(), this.opponent.resetNewGame()]);
  }
}

export const stockfishService = new StockfishService();
