import { Chess } from 'chess.js';
import type {
  DifficultyPreset,
  EngineAnalysis,
  EngineLine,
  EngineScore,
  EngineVariant,
} from '../types/chess';
import { uciLineToSan } from './tacticalAnalyzer';

export interface AnalyzeOptions {
  depth?: number;
  multiPv?: number;
  moveTimeMs?: number;
  signal?: AbortSignal;
}

interface ParsedInfoLine {
  multipv: number;
  depth: number;
  score: EngineScore;
  pvUci: string[];
}

export interface StockfishDownloadProgress {
  variant: EngineVariant;
  status: 'idle' | 'downloading' | 'cached' | 'initializing' | 'ready' | 'error';
  percent: number | null;
  loadedBytes: number;
  totalBytes: number | null;
  mirrorLabel: string | null;
  message: string;
}

const SF19_FULL_WASM_CACHE_NAME = 'karsa-stockfish-cdn-wasm-v1';
const SF19_FULL_WASM_MIRRORS: Array<{ label: string; url: string }> = [
  {
    label: 'unpkg.com',
    url: 'https://unpkg.com/stockfish@19.0.2/bin/stockfish-19-single.wasm',
  },
  {
    label: 'jsDelivr CDN',
    url: 'https://cdn.jsdelivr.net/npm/stockfish@19.0.2/bin/stockfish-19-single.wasm',
  },
];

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

function getWorkerScriptUrl(variant: EngineVariant, customWasmUrl?: string): string {
  const wasmOk = isWasmSupported();
  if (variant === 'sf19-full' && wasmOk) {
    const baseWorker = new URL('stockfish/stockfish-19-single.js', document.baseURI).toString();
    const targetWasm = customWasmUrl ?? SF19_FULL_WASM_MIRRORS[0].url;
    return `${baseWorker}#${encodeURIComponent(targetWasm)}`;
  }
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

class StockfishWorkerClient {
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private activeListener: ((line: string) => void) | null = null;
  private activeReject: ((err: Error) => void) | null = null;
  private activeAbortCleanup: (() => void) | null = null;
  private bootTimer: number | null = null;
  private searchTimer: number | null = null;
  private generation = 0;
  private variant: EngineVariant = 'sf19-nnue';
  private engineIdName: string = 'Stockfish';
  private fullWasmBlobUrl: string | null = null;
  private progressListeners = new Set<(p: StockfishDownloadProgress) => void>();
  private lastProgress: StockfishDownloadProgress = {
    variant: 'sf19-nnue',
    status: 'idle',
    percent: null,
    loadedBytes: 0,
    totalBytes: null,
    mirrorLabel: null,
    message: '',
  };

  public subscribeDownloadProgress(listener: (p: StockfishDownloadProgress) => void): () => void {
    this.progressListeners.add(listener);
    listener(this.lastProgress);
    return () => {
      this.progressListeners.delete(listener);
    };
  }

  public getDownloadProgress(): StockfishDownloadProgress {
    return this.lastProgress;
  }

  private emitProgress(next: StockfishDownloadProgress): void {
    this.lastProgress = next;
    for (const listener of this.progressListeners) {
      try {
        listener(next);
      } catch {
        // ignore listener errors
      }
    }
  }

  private async resolveFullWasmBlobUrl(myGen: number): Promise<string> {
    if (this.fullWasmBlobUrl) {
      this.emitProgress({
        variant: 'sf19-full',
        status: 'cached',
        percent: 100,
        loadedBytes: 0,
        totalBytes: null,
        mirrorLabel: 'Cache Lokal',
        message: 'Stockfish 19 Full siap dari cache memori.',
      });
      return this.fullWasmBlobUrl;
    }

    // 1. Try Cache Storage API first for instant offline boot
    if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(SF19_FULL_WASM_CACHE_NAME);
        for (const mirror of SF19_FULL_WASM_MIRRORS) {
          const cached = await cache.match(mirror.url);
          if (cached && cached.ok) {
            this.emitProgress({
              variant: 'sf19-full',
              status: 'cached',
              percent: 100,
              loadedBytes: 0,
              totalBytes: null,
              mirrorLabel: `Cache (${mirror.label})`,
              message: 'Memuat Stockfish 19 Full dari cache browser...',
            });
            const blob = await cached.blob();
            if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');
            const blobUrl = URL.createObjectURL(blob);
            this.fullWasmBlobUrl = blobUrl;
            return blobUrl;
          }
        }
      } catch {
        // Continue to network mirrors if Cache Storage is unavailable
      }
    }

    // 2. Stream download across ordered CDN mirrors with live percentage progress
    let lastError: unknown = null;
    for (let mIdx = 0; mIdx < SF19_FULL_WASM_MIRRORS.length; mIdx++) {
      const mirror = SF19_FULL_WASM_MIRRORS[mIdx];
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

      try {
        this.emitProgress({
          variant: 'sf19-full',
          status: 'downloading',
          percent: 0,
          loadedBytes: 0,
          totalBytes: null,
          mirrorLabel: mirror.label,
          message:
            mIdx === 0
              ? `Mengunduh Stockfish 19 Full NNUE dari ${mirror.label}...`
              : `Mirror utama gagal, beralih ke ${mirror.label}...`,
        });

        const res = await fetch(mirror.url, { mode: 'cors' });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} dari ${mirror.label}`);
        }

        const headerLen = Number(res.headers.get('content-length') || '0');
        const totalBytes = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : 99 * 1024 * 1024;
        const chunks: Uint8Array[] = [];
        let loadedBytes = 0;
        let lastEmitAt = 0;

        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          while (true) {
            if (myGen !== this.generation) {
              try {
                await reader.cancel();
              } catch {
                // ignore
              }
              throw new Error('WORKER_TERMINATED');
            }
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              loadedBytes += value.byteLength;
              const now = Date.now();
              if (now - lastEmitAt >= 150 || loadedBytes >= totalBytes) {
                lastEmitAt = now;
                const pct = Math.min(99, Math.round((loadedBytes / totalBytes) * 100));
                const mbDone = (loadedBytes / (1024 * 1024)).toFixed(1);
                const mbTotal = (totalBytes / (1024 * 1024)).toFixed(0);
                this.emitProgress({
                  variant: 'sf19-full',
                  status: 'downloading',
                  percent: pct,
                  loadedBytes,
                  totalBytes,
                  mirrorLabel: mirror.label,
                  message: `Mengunduh Stockfish 19 Full (${mbDone} / ${mbTotal} MB · ${pct}%) via ${mirror.label}`,
                });
              }
            }
          }
        } else {
          const buf = new Uint8Array(await res.arrayBuffer());
          chunks.push(buf);
          loadedBytes = buf.byteLength;
        }

        if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

        const blob = new Blob(chunks as BlobPart[], { type: 'application/wasm' });

        // Persist in Cache Storage for offline future runs
        if (typeof caches !== 'undefined') {
          try {
            const cache = await caches.open(SF19_FULL_WASM_CACHE_NAME);
            await cache.put(
              mirror.url,
              new Response(blob, {
                status: 200,
                headers: { 'Content-Type': 'application/wasm' },
              })
            );
          } catch {
            // Non-fatal if cache quota rejects 99 MB entry
          }
        }

        const blobUrl = URL.createObjectURL(blob);
        this.fullWasmBlobUrl = blobUrl;
        this.emitProgress({
          variant: 'sf19-full',
          status: 'initializing',
          percent: 100,
          loadedBytes,
          totalBytes: loadedBytes,
          mirrorLabel: mirror.label,
          message: 'Menginisialisasi Stockfish 19 Full NNUE...',
        });
        return blobUrl;
      } catch (err) {
        if (myGen !== this.generation) throw err;
        lastError = err;
      }
    }

    this.emitProgress({
      variant: 'sf19-full',
      status: 'error',
      percent: null,
      loadedBytes: 0,
      totalBytes: null,
      mirrorLabel: null,
      message: 'Gagal mengunduh Stockfish 19 Full dari semua CDN. Turun otomatis ke Lite NNUE.',
    });
    throw lastError instanceof Error ? lastError : new Error('Gagal mengunduh Stockfish 19 Full.');
  }

  public getEngineName(): string {
    return this.engineIdName;
  }

  public getVariant(): EngineVariant {
    return this.variant;
  }

  public hasActiveWorker(): boolean {
    return this.worker !== null || this.readyPromise !== null;
  }

  public init(variant?: EngineVariant): Promise<void> {
    if (variant && variant !== this.variant && (this.worker || this.readyPromise)) {
      this.terminate();
    }
    if (variant) {
      this.variant = variant;
    }
    if (this.readyPromise) return this.readyPromise;

    const myGen = this.generation;

    this.readyPromise = this.bootWorker(this.variant, myGen).catch(async (primaryErr) => {
      // Never cascade fallback if this worker was already superseded by a newer terminate()/switch
      if (myGen !== this.generation) {
        throw primaryErr;
      }
      // Automatic fallback cascade: sf19-full -> sf19-nnue -> sf10-fast
      if (this.variant === 'sf19-full') {
        this.disposeWorkerOnly();
        this.variant = 'sf19-nnue';
        try {
          return await this.bootWorker('sf19-nnue', myGen);
        } catch {
          if (myGen !== this.generation) throw primaryErr;
          this.disposeWorkerOnly();
          this.variant = 'sf10-fast';
          return this.bootWorker('sf10-fast', myGen);
        }
      }
      if (this.variant === 'sf19-nnue') {
        this.disposeWorkerOnly();
        this.variant = 'sf10-fast';
        return this.bootWorker('sf10-fast', myGen);
      }
      if (myGen === this.generation) {
        this.readyPromise = null;
      }
      throw primaryErr;
    });

    return this.readyPromise;
  }

  private clearBootTimer(): void {
    if (this.bootTimer !== null) {
      window.clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
  }

  private clearSearchTimers(): void {
    if (this.searchTimer !== null) {
      window.clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    if (this.activeAbortCleanup) {
      const cleanup = this.activeAbortCleanup;
      this.activeAbortCleanup = null;
      cleanup();
    }
  }

  private disposeWorkerOnly(): void {
    this.clearBootTimer();
    this.clearSearchTimers();
    try {
      this.worker?.postMessage('quit');
    } catch {
      // Ignore
    }
    this.worker?.terminate();
    this.worker = null;
    this.activeListener = null;
  }

  private async bootWorker(variant: EngineVariant, myGen: number): Promise<void> {
    let customWasmUrl: string | undefined;
    if (variant === 'sf19-full' && isWasmSupported()) {
      customWasmUrl = await this.resolveFullWasmBlobUrl(myGen);
    } else {
      this.emitProgress({
        variant,
        status: 'initializing',
        percent: null,
        loadedBytes: 0,
        totalBytes: null,
        mirrorLabel: 'Lokal Offline',
        message: `Memuat ${variant === 'sf19-nnue' ? 'Stockfish 19 Lite NNUE' : 'Stockfish 10 Cepat'}...`,
      });
    }

    return new Promise<void>((resolve, reject) => {
      if (myGen !== this.generation) {
        reject(new Error('WORKER_TERMINATED'));
        return;
      }

      try {
        const scriptUrl = getWorkerScriptUrl(variant, customWasmUrl);
        const worker = new Worker(scriptUrl);
        this.worker = worker;

        let settled = false;
        const timeoutMs = variant === 'sf19-full' ? 45000 : 20000;
        this.clearBootTimer();
        this.bootTimer = window.setTimeout(() => {
          this.bootTimer = null;
          if (settled || myGen !== this.generation) return;
          settled = true;
          reject(new Error(`Stockfish (${variant}) timeout saat memuat WebAssembly.`));
        }, timeoutMs);

        let sawUciOk = false;

        worker.onmessage = (event: MessageEvent) => {
          if (myGen !== this.generation) return;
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
              this.clearBootTimer();
              this.emitProgress({
                variant,
                status: 'ready',
                percent: 100,
                loadedBytes: this.lastProgress.loadedBytes,
                totalBytes: this.lastProgress.totalBytes,
                mirrorLabel: this.lastProgress.mirrorLabel,
                message: `${this.engineIdName} siap.`,
              });
              worker.onmessage = (ev: MessageEvent) => {
                if (myGen !== this.generation) return;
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
          if (myGen !== this.generation) return;
          if (!settled) {
            settled = true;
            this.clearBootTimer();
            reject(
              new Error(
                `Stockfish worker error: ${err.message || 'Gagal memuat file WebAssembly.'}`
              )
            );
            return;
          }
          // Post-boot runtime crash: fail the active search so queue never deadlocks
          this.clearSearchTimers();
          this.activeListener = null;
          const rej = this.activeReject;
          this.activeReject = null;
          rej?.(new Error(`Stockfish worker crashed: ${err.message || 'runtime error'}`));
        };

        worker.postMessage('uci');
      } catch (err) {
        this.clearBootTimer();
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    });
  }

  private enqueue<T>(task: (gen: number) => Promise<T>): Promise<T> {
    const scheduledGen = this.generation;
    const next = this.queue.then(
      () => task(scheduledGen),
      () => task(scheduledGen)
    );
    this.queue = next.catch(() => undefined);
    return next;
  }

  private post(cmd: string): void {
    this.worker?.postMessage(cmd);
  }

  private waitReady(myGen: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      if (myGen !== this.generation) {
        reject(new Error('WORKER_TERMINATED'));
        return;
      }
      this.clearSearchTimers();
      this.searchTimer = window.setTimeout(() => {
        this.searchTimer = null;
        this.activeListener = null;
        this.activeReject = null;
        resolve();
      }, 6000);

      this.activeReject = reject;
      this.activeListener = (line: string) => {
        if (line === 'readyok') {
          this.clearSearchTimers();
          this.activeListener = null;
          this.activeReject = null;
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
    const signal = options.signal;

    if (signal?.aborted) {
      return Promise.reject(new Error('SEARCH_ABORTED'));
    }

    return this.enqueue(async (myGen) => {
      if (signal?.aborted) throw new Error('SEARCH_ABORTED');
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

      await this.init();
      if (signal?.aborted) throw new Error('SEARCH_ABORTED');
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

      const chess = new Chess(fen);
      // Do NOT short-circuit on 50-move rule (FIDE Art. 9.3 is claimable, play can continue!)
      if (chess.isCheckmate() || chess.isStalemate() || chess.isInsufficientMaterial()) {
        const turn = chess.turn();
        const score: EngineScore = chess.isCheckmate()
          ? { cp: null, mate: turn === 'w' ? -1 : 1 }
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
      await this.waitReady(myGen);
      if (signal?.aborted) throw new Error('SEARCH_ABORTED');
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

      const lineMap = new Map<number, ParsedInfoLine>();

      const bestMoveUci = await new Promise<string | null>((resolve, reject) => {
        const safetyMs = moveTimeMs ? moveTimeMs + 5000 : 12000;
        let stopIssued = false;

        this.clearSearchTimers();
        this.searchTimer = window.setTimeout(() => {
          if (myGen !== this.generation) return;
          if (!stopIssued) {
            stopIssued = true;
            this.post('stop');
            // Hard fallback if worker never answers bestmove after stop
            this.searchTimer = window.setTimeout(() => {
              this.searchTimer = null;
              this.activeListener = null;
              this.activeReject = null;
              this.clearSearchTimers();
              resolve(null);
            }, 2000);
          }
        }, safetyMs);

        if (signal) {
          const onAbort = () => {
            if (myGen !== this.generation) return;
            if (!stopIssued) {
              stopIssued = true;
              this.post('stop');
            }
          };
          signal.addEventListener('abort', onAbort, { once: true });
          this.activeAbortCleanup = () => signal.removeEventListener('abort', onAbort);
        }

        this.activeReject = reject;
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
            this.clearSearchTimers();
            this.activeListener = null;
            this.activeReject = null;
            if (signal?.aborted) {
              reject(new Error('SEARCH_ABORTED'));
              return;
            }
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
    return this.enqueue(async (myGen) => {
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');
      await this.init();
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

      const chess = new Chess(fen);
      // Do NOT short-circuit on 50-move rule (FIDE Art. 9.3 allows continuing until 75-move auto draw)
      if (chess.isCheckmate() || chess.isStalemate()) return null;

      this.post('setoption name MultiPV value 1');
      this.post(`setoption name Skill Level value ${difficulty.skillLevel}`);
      await this.waitReady(myGen);
      if (myGen !== this.generation) throw new Error('WORKER_TERMINATED');

      const bestMoveUci = await new Promise<string | null>((resolve, reject) => {
        let stopIssued = false;
        this.clearSearchTimers();
        this.searchTimer = window.setTimeout(() => {
          if (myGen !== this.generation) return;
          if (!stopIssued) {
            stopIssued = true;
            this.post('stop');
            this.searchTimer = window.setTimeout(() => {
              this.searchTimer = null;
              this.activeListener = null;
              this.activeReject = null;
              resolve(null);
            }, 2000);
          }
        }, difficulty.moveTimeMs + 5000);

        this.activeReject = reject;
        this.activeListener = (line: string) => {
          if (line.startsWith('bestmove ')) {
            this.clearSearchTimers();
            this.activeListener = null;
            this.activeReject = null;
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
    return this.enqueue(async (myGen) => {
      if (myGen !== this.generation) return;
      await this.init();
      if (myGen !== this.generation) return;
      this.post('ucinewgame');
      await this.waitReady(myGen);
    });
  }

  public terminate(): void {
    this.generation += 1;
    const rej = this.activeReject;
    this.activeReject = null;
    this.disposeWorkerOnly();
    this.readyPromise = null;
    this.queue = Promise.resolve();
    rej?.(new Error('WORKER_TERMINATED'));
  }
}

/**
 * Dual-worker Stockfish service supporting:
 * - sf19-full: Stockfish 19 Full NNUE (99 MB Big Net via unpkg CDN, ~3600+ Elo, fallback to sf19-nnue)
 * - sf19-nnue: Stockfish 19 Lite NNUE (1.87 MB local offline, ~3500 Elo)
 * - sf10-fast: Stockfish 10 Fast (558 KB local offline, ~3100+ Elo)
 */
class StockfishService {
  private analyzer = new StockfishWorkerClient();
  private opponent = new StockfishWorkerClient();

  public getVariant(): EngineVariant {
    return this.analyzer.getVariant();
  }

  public hasBooted(): boolean {
    return this.analyzer.hasActiveWorker();
  }

  public subscribeDownloadProgress(listener: (p: StockfishDownloadProgress) => void): () => void {
    return this.analyzer.subscribeDownloadProgress(listener);
  }

  public getDownloadProgress(): StockfishDownloadProgress {
    return this.analyzer.getDownloadProgress();
  }

  public async ensureReady(variant: EngineVariant = 'sf19-nnue'): Promise<{
    activeVariant: EngineVariant;
    engineName: string;
    fellBack: boolean;
  }> {
    if (variant === 'sf19-full') {
      // Boot analyzer first so the 99 MB WASM downloads once into browser HTTP cache,
      // then boot opponent using the resolved variant (instant cache hit, or lite fallback)
      await this.analyzer.init('sf19-full');
      const resolved = this.analyzer.getVariant();
      await this.opponent.init(resolved);
      return {
        activeVariant: resolved,
        engineName: this.analyzer.getEngineName(),
        fellBack: resolved !== variant,
      };
    }

    await Promise.all([this.analyzer.init(variant), this.opponent.init(variant)]);
    const resolved = this.analyzer.getVariant();
    return {
      activeVariant: resolved,
      engineName: this.analyzer.getEngineName(),
      fellBack: resolved !== variant,
    };
  }

  public async switchVariant(variant: EngineVariant): Promise<{
    activeVariant: EngineVariant;
    engineName: string;
    fellBack: boolean;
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

  /**
   * Computes MultiPV candidate lines on the dedicated opponent worker (Skill Level 20)
   * so VS Cloning's style reranker can pick a human-like, style-aligned move without
   * blocking the analyzer worker.
   */
  public analyzeOpponentCandidates(
    fen: string,
    options: AnalyzeOptions = {}
  ): Promise<EngineAnalysis> {
    return this.opponent.analyze(fen, options);
  }

  public async newGame(): Promise<void> {
    await Promise.all([this.analyzer.resetNewGame(), this.opponent.resetNewGame()]);
  }
}

export const stockfishService = new StockfishService();
