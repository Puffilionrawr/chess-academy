import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileUp,
  Info,
  LayoutList,
  Loader2,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Table2,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_CHESS_COM_API_BASE,
  ScoutingHttpError,
  fetchChessComScoutingReport,
  getChessComApiBaseUrl,
  hasFreshScoutingCache,
} from '../services/chessComScouting';
import type { FairPlayRiskLevel, ScoutingReport } from '../types/scouting';
import {
  type BatchAccountStatus,
  type ParsedTournamentDuplicateItem,
  type ParsedTournamentInvalidItem,
  type ParsedTournamentValidItem,
  type TournamentBatchAccountRow,
  buildTournamentResultsCsv,
  buildTournamentResultsMarkdown,
  buildTournamentWhatsAppSummary,
  parseTournamentParticipants,
  validateChessComUsernameCandidate,
} from '../utils/tournamentBatchParser';
import { TournamentPdfSheet } from './TournamentPdfSheet';

interface TournamentBatchScoutingViewProps {
  onOpenDossier: (report: ScoutingReport) => void;
  onOpenSettings: () => void;
}

type ResultTab = 'detected' | 'all' | 'manual';
type DisplayMode = 'compact' | 'detailed';

const DEFAULT_ANOMALY_THRESHOLD = 50;
const INTER_ACCOUNT_DELAY_MS = 400;
const BATCH_INTER_ARCHIVE_DELAY_MS = 100;
const BATCH_RETRY_429_DELAYS_MS = [2000, 5000, 10000];

const RETRYABLE_STATUSES = new Set<BatchAccountStatus>([
  'not_found_404',
  'forbidden_403',
  'rate_limited_429',
  'error',
]);

const SAMPLE_WA_REGISTRATION = `DAFTAR PESERTA TURNAMEN CATUR ONLINE
1. Nama : TheGreatTomo✅
No hp : 0812-3456-7890
2. Nama :Hikaru🔥
No WA : +62 813-9876-5432
3. Nama : MagnusCarlsen☑️
No hp : 085712345678
4. Nama : Christiano Alexander
5. Nama : thegreattomo
6. Nama :
7. https://www.chess.com/member/GothamChess`;

function formatDurationShort(totalSeconds: number): string {
  const sec = Math.max(0, Math.round(totalSeconds));
  if (sec < 60) return `${sec} dtk`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s > 0 ? `${m} mnt ${s} dtk` : `${m} mnt`;
}

function getRiskBadgeClasses(level: FairPlayRiskLevel | null, isBanned: boolean): string {
  if (isBanned || level === 'official_ban') {
    return 'bg-rose-600/25 border-rose-500/60 text-rose-200';
  }
  switch (level) {
    case 'high':
      return 'bg-rose-500/20 border-rose-500/50 text-rose-200';
    case 'moderate':
      return 'bg-orange-500/20 border-orange-500/50 text-orange-200';
    case 'watch':
      return 'bg-amber-500/20 border-amber-500/50 text-amber-200';
    case 'normal':
      return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200';
    default:
      return 'bg-slate-800 border-slate-700 text-slate-300';
  }
}

function getScoreTextClass(score: number | null, isBanned: boolean): string {
  if (isBanned) return 'text-rose-300';
  if (score === null) return 'text-slate-500';
  if (score >= 70) return 'text-rose-300';
  if (score >= 50) return 'text-orange-300';
  if (score >= 30) return 'text-amber-300';
  return 'text-emerald-300';
}

function getStatusBadgeClasses(status: BatchAccountStatus): string {
  switch (status) {
    case 'done':
      return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200';
    case 'insufficient_data':
      return 'bg-slate-700/60 border-slate-600 text-slate-200';
    case 'not_found_404':
    case 'closed_410':
      return 'bg-amber-500/15 border-amber-500/40 text-amber-200';
    case 'forbidden_403':
    case 'rate_limited_429':
    case 'error':
      return 'bg-rose-500/15 border-rose-500/40 text-rose-200';
    case 'loading':
      return 'bg-accent-soft border-accent text-accent-light';
    default:
      return 'bg-slate-800/80 border-slate-700 text-slate-400';
  }
}

function mapReportToBatchRow(
  item: ParsedTournamentValidItem,
  report: ScoutingReport,
  wasCached: boolean
): TournamentBatchAccountRow {
  const fp = report.fairPlay;
  const isOfficiallyBanned = Boolean(fp?.isOfficiallyBannedForFairPlay);
  const isInsufficient = fp?.level === 'insufficient_data';
  const rapidElo = report.allTimeStats.rapid?.currentRating ?? null;
  const gamesCount = report.last30Days.totalGames;

  let status: BatchAccountStatus = 'done';
  let statusNote = wasCached ? 'Selesai (cache 15 mnt)' : 'Selesai';

  if (isOfficiallyBanned) {
    status = 'done';
    statusNote = 'Ditutup resmi Chess.com (Fair Play)';
  } else if (isInsufficient) {
    status = 'insufficient_data';
    statusNote = 'Data game kurang';
  } else if (fp?.levelLabel) {
    statusNote = wasCached ? `${fp.levelLabel} · Cache` : fp.levelLabel;
  }

  return {
    id: item.id,
    username: report.profile.displayUsername || item.username,
    normalized: item.normalized,
    status,
    fromCache: wasCached || report.fromCache,
    anomalyIndex: fp?.anomalyIndex ?? null,
    fairPlayLevel: fp?.level ?? null,
    fairPlayLevelLabel: fp?.levelLabel ?? null,
    isOfficiallyBanned,
    eloRapid: rapidElo,
    gamesCount,
    statusNote,
    report,
  };
}

function mapErrorToBatchRow(
  item: ParsedTournamentValidItem,
  err: unknown
): TournamentBatchAccountRow {
  let status: BatchAccountStatus = 'error';
  let statusNote = 'Gagal memuat data';

  if (err instanceof ScoutingHttpError) {
    if (err.statusCode === 404) {
      status = 'not_found_404';
      statusNote = 'Tidak ditemukan (404)';
    } else if (err.statusCode === 410) {
      status = 'closed_410';
      statusNote = 'Akun ditutup permanen (410)';
    } else if (err.statusCode === 403) {
      status = 'forbidden_403';
      statusNote = 'Akses ditolak Chess.com (403)';
    } else if (err.statusCode === 429) {
      status = 'rate_limited_429';
      statusNote = 'Rate limit Chess.com (429)';
    } else {
      status = 'error';
      statusNote = err.message || `HTTP ${err.statusCode}`;
    }
  } else if (err instanceof Error) {
    statusNote = err.message || 'Gagal memuat data';
  }

  return {
    id: item.id,
    username: item.username,
    normalized: item.normalized,
    status,
    fromCache: false,
    anomalyIndex: null,
    fairPlayLevel: null,
    fairPlayLevelLabel: null,
    isOfficiallyBanned: false,
    eloRapid: null,
    gamesCount: 0,
    statusNote,
  };
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea fallback
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export const TournamentBatchScoutingView: React.FC<TournamentBatchScoutingViewProps> = ({
  onOpenDossier,
  onOpenSettings,
}) => {
  // Raw input kept strictly in component RAM (never persisted to localStorage)
  const [rawInput, setRawInput] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);

  // Editable parsed preview state
  const [validItems, setValidItems] = useState<ParsedTournamentValidItem[]>([]);
  const [duplicateItems, setDuplicateItems] = useState<ParsedTournamentDuplicateItem[]>([]);
  const [invalidItems, setInvalidItems] = useState<ParsedTournamentInvalidItem[]>([]);
  const [strippedPhoneCount, setStrippedPhoneCount] = useState(0);
  const [skippedEmptySlotsCount, setSkippedEmptySlotsCount] = useState(0);

  // Preview UI controls
  const [showDuplicatesList, setShowDuplicatesList] = useState(false);
  const [showValidList, setShowValidList] = useState(true);
  const [editingInvalidId, setEditingInvalidId] = useState<string | null>(null);
  const [editingInvalidValue, setEditingInvalidValue] = useState('');
  const [editingInvalidError, setEditingInvalidError] = useState<string | null>(null);

  // Sequential Queue State
  const [rows, setRows] = useState<TournamentBatchAccountRow[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [wasCancelled, setWasCancelled] = useState(false);
  const [progressDone, setProgressDone] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [currentChecking, setCurrentChecking] = useState<string | null>(null);
  const [currentStage, setCurrentStage] = useState<string>('');
  const [etaSeconds, setEtaSeconds] = useState<number | null>(null);
  const [cacheHitsCount, setCacheHitsCount] = useState(0);

  // Results View State
  const [threshold, setThreshold] = useState<number>(DEFAULT_ANOMALY_THRESHOLD);
  const [resultTab, setResultTab] = useState<ResultTab>('detected');
  const [displayMode, setDisplayMode] = useState<DisplayMode>('compact');
  const [copiedSummary, setCopiedSummary] = useState(false);

  // White-Label PDF Export Config Modal State (manual header/title, zero web link, zero auto-date)
  const [pdfModalOpen, setPdfModalOpen] = useState(false);
  const [pdfTitle, setPdfTitle] = useState('');
  const [pdfSubtitle, setPdfSubtitle] = useState('');
  const [pdfAuditorLabel, setPdfAuditorLabel] = useState('');
  const [pdfIncludeFullList, setPdfIncludeFullList] = useState(true);
  const [pdfIncludeManualList, setPdfIncludeManualList] = useState(true);
  const [pdfTitleError, setPdfTitleError] = useState<string | null>(null);

  // Refs for pause / cancel / concurrency safety
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pausedRef = useRef(false);
  const pauseResolversRef = useRef<Array<() => void>>([]);
  const runNonceRef = useRef(0);

  const activeApiBase = getChessComApiBaseUrl();
  const isCustomProxyActive = activeApiBase !== DEFAULT_CHESS_COM_API_BASE;

  useEffect(() => {
    if (!pdfModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPdfModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pdfModalOpen]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      pausedRef.current = false;
      for (const resolve of pauseResolversRef.current) resolve();
      pauseResolversRef.current = [];
    };
  }, []);

  const syncParsedFromRaw = useCallback((nextRaw: string) => {
    setRawInput(nextRaw);
    const parsed = parseTournamentParticipants(nextRaw);
    setValidItems(parsed.valid);
    setDuplicateItems(parsed.duplicates);
    setInvalidItems(parsed.invalid);
    setStrippedPhoneCount(parsed.strippedPhoneLinesCount);
    setSkippedEmptySlotsCount(parsed.skippedEmptySlotsCount);
    setEditingInvalidId(null);
    setEditingInvalidValue('');
    setEditingInvalidError(null);
  }, []);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setUploadNotice('Ukuran file melebihi batas 2 MB. Gunakan file daftar peserta .txt atau .csv yang lebih kecil.');
      return;
    }

    try {
      const text = await file.text();
      setUploadedFileName(file.name);
      setUploadNotice(null);
      syncParsedFromRaw(text);
    } catch {
      setUploadNotice('Gagal membaca file. Pastikan format file berupa teks (.txt / .csv) yang valid.');
    }
  };

  const handleRemoveValidItem = (id: string) => {
    if (isRunning) return;
    setValidItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleRemoveInvalidItem = (id: string) => {
    if (isRunning) return;
    setInvalidItems((prev) => prev.filter((item) => item.id !== id));
    if (editingInvalidId === id) {
      setEditingInvalidId(null);
      setEditingInvalidValue('');
      setEditingInvalidError(null);
    }
  };

  const handleStartEditInvalid = (item: ParsedTournamentInvalidItem) => {
    if (isRunning) return;
    setEditingInvalidId(item.id);
    setEditingInvalidValue(item.rawCandidate.replace(/\s+/g, ''));
    setEditingInvalidError(null);
  };

  const handleSaveEditInvalid = (item: ParsedTournamentInvalidItem) => {
    const candidate = editingInvalidValue.trim().replace(/^@+/, '');
    const validation = validateChessComUsernameCandidate(candidate);
    if (!validation.valid) {
      setEditingInvalidError(validation.reason ?? 'Format username belum valid');
      return;
    }

    const normalized = candidate.toLowerCase();
    const existing = validItems.find((v) => v.normalized === normalized);
    setInvalidItems((prev) => prev.filter((inv) => inv.id !== item.id));

    if (existing) {
      setDuplicateItems((prev) => [
        ...prev,
        {
          id: `dup-edit-${item.lineNumber}-${Date.now()}`,
          username: candidate,
          normalized,
          lineNumber: item.lineNumber,
          firstLineNumber: existing.lineNumber,
        },
      ]);
    } else {
      setValidItems((prev) => [
        ...prev,
        {
          id: `val-${normalized}`,
          username: candidate,
          normalized,
          lineNumber: item.lineNumber,
        },
      ]);
    }

    setEditingInvalidId(null);
    setEditingInvalidValue('');
    setEditingInvalidError(null);
  };

  const waitWhilePaused = useCallback(async (signal: AbortSignal): Promise<void> => {
    if (signal.aborted) throw new Error('SCOUT_ABORTED');
    if (!pausedRef.current) return;

    await new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        cleanup();
        reject(new Error('SCOUT_ABORTED'));
      };
      const resume = () => {
        cleanup();
        resolve();
      };
      const cleanup = () => {
        signal.removeEventListener('abort', onAbort);
        pauseResolversRef.current = pauseResolversRef.current.filter((fn) => fn !== resume);
      };
      signal.addEventListener('abort', onAbort, { once: true });
      pauseResolversRef.current.push(resume);
    });
  }, []);

  const sleepPauseAware = useCallback(
    async (ms: number, signal: AbortSignal): Promise<void> => {
      if (ms <= 0) return;
      await waitWhilePaused(signal);
      await new Promise<void>((resolve, reject) => {
        if (signal.aborted) {
          reject(new Error('SCOUT_ABORTED'));
          return;
        }
        const onAbort = () => {
          window.clearTimeout(timerId);
          reject(new Error('SCOUT_ABORTED'));
        };
        const timerId = window.setTimeout(() => {
          signal.removeEventListener('abort', onAbort);
          resolve();
        }, ms);
        signal.addEventListener('abort', onAbort, { once: true });
      });
      await waitWhilePaused(signal);
    },
    [waitWhilePaused]
  );

  const runSequentialQueue = useCallback(
    async (targets: ParsedTournamentValidItem[], isRetryPass: boolean) => {
      if (targets.length === 0) return;

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      runNonceRef.current += 1;
      const myNonce = runNonceRef.current;

      pausedRef.current = false;
      setIsPaused(false);
      setWasCancelled(false);
      setIsRunning(true);
      setProgressDone(0);
      setProgressTotal(targets.length);
      setCurrentChecking(null);
      setCurrentStage('Menyiapkan antrean...');
      setCacheHitsCount(0);

      // Initialize rows table
      if (!isRetryPass) {
        setRows(
          targets.map((item) => ({
            id: item.id,
            username: item.username,
            normalized: item.normalized,
            status: 'queued',
            fromCache: false,
            anomalyIndex: null,
            fairPlayLevel: null,
            fairPlayLevelLabel: null,
            isOfficiallyBanned: false,
            eloRapid: null,
            gamesCount: 0,
            statusNote: 'Menunggu antrean',
          }))
        );
      } else {
        const retrySet = new Set(targets.map((t) => t.normalized));
        setRows((prev) =>
          prev.map((row) =>
            retrySet.has(row.normalized)
              ? {
                  ...row,
                  status: 'queued',
                  statusNote: 'Menunggu retry...',
                }
              : row
          )
        );
      }

      let uncachedCountDone = 0;
      let uncachedElapsedMs = 0;
      let hadUncachedNetworkCall = false;
      let localCacheHits = 0;

      const estimateRemainingSec = (remainingItems: ParsedTournamentValidItem[]) => {
        if (remainingItems.length === 0) return 0;
        const avgUncachedSec =
          uncachedCountDone > 0 ? Math.max(0.8, uncachedElapsedMs / uncachedCountDone / 1000) : 2.3;
        let totalSec = 0;
        for (const rem of remainingItems) {
          totalSec += hasFreshScoutingCache(rem.username) ? 0.05 : avgUncachedSec;
        }
        return totalSec;
      };

      setEtaSeconds(estimateRemainingSec(targets));

      try {
        for (let i = 0; i < targets.length; i++) {
          if (controller.signal.aborted || runNonceRef.current !== myNonce) {
            throw new Error('SCOUT_ABORTED');
          }

          await waitWhilePaused(controller.signal);

          const item = targets[i];
          const isCachedNow = hasFreshScoutingCache(item.username);

          // 400ms polite delay strictly between uncached network accounts (0ms on cache hits)
          if (!isCachedNow && hadUncachedNetworkCall) {
            setCurrentChecking(item.username);
            setCurrentStage(`Jeda aman rate-limit (${INTER_ACCOUNT_DELAY_MS}ms)...`);
            await sleepPauseAware(INTER_ACCOUNT_DELAY_MS, controller.signal);
          }

          setCurrentChecking(item.username);
          setCurrentStage(
            isCachedNow ? 'Memuat instan dari cache 15 menit...' : 'Mengambil profil & arsip Chess.com...'
          );

          setRows((prev) =>
            prev.map((r) =>
              r.normalized === item.normalized
                ? {
                    ...r,
                    status: 'loading',
                    statusNote: isCachedNow ? 'Memuat dari cache...' : 'Memindai Chess.com...',
                  }
                : r
            )
          );

          const startedAt = performance.now();
          let finalRow: TournamentBatchAccountRow;

          try {
            const report = await fetchChessComScoutingReport(item.username, {
              signal: controller.signal,
              skipPersistentCache: true,
              skipRecentHistory: true,
              interArchiveDelayMs: BATCH_INTER_ARCHIVE_DELAY_MS,
              retry429DelaysMs: BATCH_RETRY_429_DELAYS_MS,
              onProgress: (stage) => {
                if (runNonceRef.current === myNonce && !controller.signal.aborted) {
                  setCurrentStage(stage);
                }
              },
              onRateLimitRetry: (attempt, maxAttempts, delayMs) => {
                if (runNonceRef.current === myNonce && !controller.signal.aborted) {
                  const sec = Math.round(delayMs / 1000);
                  setCurrentStage(
                    `HTTP 429 pada ${item.username}: auto-retry ${attempt}/${maxAttempts} dalam ${sec} dtk...`
                  );
                }
              },
            });

            if (controller.signal.aborted || runNonceRef.current !== myNonce) {
              throw new Error('SCOUT_ABORTED');
            }

            const usedCache = isCachedNow || report.fromCache;
            if (usedCache) {
              localCacheHits += 1;
              setCacheHitsCount(localCacheHits);
            } else {
              hadUncachedNetworkCall = true;
              uncachedCountDone += 1;
              uncachedElapsedMs += performance.now() - startedAt + INTER_ACCOUNT_DELAY_MS;
            }

            finalRow = mapReportToBatchRow(item, report, usedCache);
          } catch (err) {
            if (
              controller.signal.aborted ||
              runNonceRef.current !== myNonce ||
              (err instanceof Error && err.message === 'SCOUT_ABORTED')
            ) {
              throw new Error('SCOUT_ABORTED');
            }
            if (!isCachedNow) {
              hadUncachedNetworkCall = true;
              uncachedCountDone += 1;
              uncachedElapsedMs += performance.now() - startedAt + INTER_ACCOUNT_DELAY_MS;
            }
            finalRow = mapErrorToBatchRow(item, err);
          }

          setRows((prev) =>
            prev.map((r) => (r.normalized === item.normalized ? finalRow : r))
          );

          const doneSoFar = i + 1;
          setProgressDone(doneSoFar);
          setEtaSeconds(estimateRemainingSec(targets.slice(doneSoFar)));
        }
      } catch (err) {
        if (
          runNonceRef.current === myNonce &&
          (controller.signal.aborted ||
            (err instanceof Error && err.message === 'SCOUT_ABORTED'))
        ) {
          setWasCancelled(true);
          setRows((prev) =>
            prev.map((r) =>
              r.status === 'queued' || r.status === 'loading'
                ? {
                    ...r,
                    status: 'error',
                    statusNote: 'Dibatalkan sebelum selesai',
                  }
                : r
            )
          );
        }
      } finally {
        if (runNonceRef.current === myNonce) {
          pausedRef.current = false;
          setIsPaused(false);
          setIsRunning(false);
          setCurrentChecking(null);
          setCurrentStage('');
          setEtaSeconds(null);
          abortControllerRef.current = null;
        }
      }
    },
    [sleepPauseAware, waitWhilePaused]
  );

  const handleStartBatch = () => {
    if (isRunning || validItems.length === 0) return;
    void runSequentialQueue(validItems, false);
  };

  const handleTogglePause = () => {
    if (!isRunning) return;
    if (pausedRef.current) {
      pausedRef.current = false;
      setIsPaused(false);
      for (const resolve of pauseResolversRef.current) resolve();
      pauseResolversRef.current = [];
    } else {
      pausedRef.current = true;
      setIsPaused(true);
    }
  };

  const handleCancelBatch = () => {
    if (!isRunning) return;
    pausedRef.current = false;
    setIsPaused(false);
    abortControllerRef.current?.abort();
    for (const resolve of pauseResolversRef.current) resolve();
    pauseResolversRef.current = [];
  };

  const retryableFailedRows = useMemo(
    () => rows.filter((r) => RETRYABLE_STATUSES.has(r.status)),
    [rows]
  );

  const handleRetryFailed = () => {
    if (isRunning || retryableFailedRows.length === 0) return;
    const retryTargets: ParsedTournamentValidItem[] = retryableFailedRows.map((row, idx) => {
      const existing = validItems.find((v) => v.normalized === row.normalized);
      return (
        existing ?? {
          id: row.id,
          username: row.username,
          normalized: row.normalized,
          lineNumber: idx + 1,
        }
      );
    });
    void runSequentialQueue(retryTargets, true);
  };

  const forbidden403Count = useMemo(
    () => rows.filter((r) => r.status === 'forbidden_403').length,
    [rows]
  );

  const sortedAllRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      if (a.isOfficiallyBanned !== b.isOfficiallyBanned) {
        return a.isOfficiallyBanned ? -1 : 1;
      }
      const aScore = a.anomalyIndex ?? -1;
      const bScore = b.anomalyIndex ?? -1;
      if (bScore !== aScore) return bScore - aScore;
      return a.username.localeCompare(b.username);
    });
  }, [rows]);

  const detectedRows = useMemo(
    () =>
      sortedAllRows.filter(
        (r) =>
          (r.status === 'done' && r.anomalyIndex !== null && r.anomalyIndex >= threshold) ||
          r.isOfficiallyBanned
      ),
    [sortedAllRows, threshold]
  );

  const manualCheckRows = useMemo(
    () =>
      sortedAllRows.filter(
        (r) =>
          r.status === 'not_found_404' ||
          r.status === 'closed_410' ||
          r.status === 'forbidden_403' ||
          r.status === 'rate_limited_429' ||
          r.status === 'insufficient_data' ||
          r.status === 'error'
      ),
    [sortedAllRows]
  );

  const manualTabTotalCount = manualCheckRows.length + invalidItems.length;

  const activeTableRows = useMemo(() => {
    if (resultTab === 'detected') return detectedRows;
    if (resultTab === 'manual') return manualCheckRows;
    return sortedAllRows;
  }, [resultTab, detectedRows, manualCheckRows, sortedAllRows]);

  const handleCopySummary = async () => {
    const summary = buildTournamentWhatsAppSummary({
      rows,
      invalidItems,
      threshold,
    });
    const ok = await copyTextSafe(summary);
    if (ok) {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2200);
    }
  };

  const handleExportCsv = () => {
    const csv = buildTournamentResultsCsv({ rows, invalidItems });
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scouting-turnamen-${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    const md = buildTournamentResultsMarkdown({ rows, invalidItems, threshold });
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scouting-turnamen-${dateStamp}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleOpenPdfModal = () => {
    setPdfTitleError(null);
    setPdfModalOpen(true);
  };

  const handleConfirmPrintPdf = () => {
    const cleanTitle = pdfTitle.trim();
    if (!cleanTitle) {
      setPdfTitleError('Isi judul/header laporan terlebih dahulu (mis. Rapid Elo 1600 - 3 Januari 2027).');
      return;
    }
    setPdfTitleError(null);
    setPdfModalOpen(false);

    const prevTitle = document.title;
    document.title = cleanTitle;

    let restored = false;
    const restoreTitle = () => {
      if (restored) return;
      restored = true;
      document.title = prevTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle, { once: true });

    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
        window.setTimeout(restoreTitle, 1500);
      }, 60);
    });
  };

  const progressPct =
    progressTotal > 0 ? Math.min(100, Math.round((progressDone / progressTotal) * 100)) : 0;

  const hasAnyResults = rows.length > 0 || invalidItems.length > 0;

  return (
    <div className="space-y-5">
      {/* Input & Smart Auto-Parser Card (strictly hidden in print/PDF so raw lists & phone numbers never print) */}
      <div className="no-print ui-surface border rounded-2xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
              <Users className="w-3.5 h-3.5" />
              Scouting Mode Turnamen (Batch Screening)
            </div>
            <h3 className="text-base sm:text-lg font-extrabold text-white mt-0.5">
              Tempel Daftar Peserta Mentah &amp; Auto-Parser Client-Side
            </h3>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              Mendukung format pendaftaran WhatsApp (<code className="text-slate-300">1. Nama : Ridwanchess✅</code>,{' '}
              <code className="text-slate-300">Nama :Thezack99✅</code>), tautan profil Chess.com, daftar username biasa, maupun upload <code className="text-slate-300">.txt/.csv</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.csv,text/plain,text/csv"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={isRunning}
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileUp className="w-3.5 h-3.5 text-accent" />
              Upload .txt / .csv
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                setUploadedFileName(null);
                setUploadNotice(null);
                syncParsedFromRaw(SAMPLE_WA_REGISTRATION);
              }}
              className="px-3 py-1.5 rounded-xl ui-surface-deep border border-slate-700 hover:border-accent text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-50"
            >
              Isi Contoh WA
            </button>
            {rawInput.trim() && (
              <button
                type="button"
                disabled={isRunning}
                onClick={() => {
                  setUploadedFileName(null);
                  setUploadNotice(null);
                  syncParsedFromRaw('');
                  setRows([]);
                  setWasCancelled(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800/80 hover:bg-rose-600/20 border border-slate-700 text-xs font-semibold text-slate-300 hover:text-rose-200 inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Bersihkan
              </button>
            )}
          </div>
        </div>

        {/* Privacy & Proxy Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl ui-surface-deep border border-slate-800 px-3.5 py-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              <strong className="text-slate-200">Privasi Aman:</strong> Baris nomor HP (<code className="text-slate-300">No hp</code>, <code className="text-slate-300">+62</code>, <code className="text-slate-300">08...</code>) dan slot kosong langsung dibuang di RAM browser, tidak disimpan ke <code className="text-slate-300">localStorage</code> maupun dikirim ke server.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-[11px] font-semibold text-accent-light hover:underline inline-flex items-center gap-1 shrink-0"
          >
            <Settings className="w-3 h-3" />
            {isCustomProxyActive ? 'Proxy API Aktif' : 'API Langsung Chess.com'}
          </button>
        </div>

        {/* Raw Input Textarea */}
        <div className="space-y-1.5">
          {uploadedFileName && (
            <div className="text-[11px] text-accent-light font-medium inline-flex items-center gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Sumber file: <span className="font-mono">{uploadedFileName}</span>
            </div>
          )}
          <textarea
            value={rawInput}
            onChange={(e) => {
              setUploadedFileName(null);
              setUploadNotice(null);
              syncParsedFromRaw(e.target.value);
            }}
            disabled={isRunning}
            rows={7}
            spellCheck={false}
            placeholder={`Tempel daftar peserta turnamen di sini, misalnya:\n1. Nama : Ridwanchess✅\nNo hp : 081234567890\n2. Nama :Thezack99✅\n3. Nama : Christiano Alexander\n4. Nama :`}
            className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none p-3.5 text-xs sm:text-sm text-slate-100 font-mono placeholder:text-slate-500 disabled:opacity-60 resize-y"
          />
          {uploadNotice && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{uploadNotice}</span>
            </div>
          )}
        </div>

        {/* Live Parsing Preview Summary */}
        {(validItems.length > 0 ||
          duplicateItems.length > 0 ||
          invalidItems.length > 0 ||
          strippedPhoneCount > 0 ||
          skippedEmptySlotsCount > 0) && (
          <div className="rounded-xl ui-surface-deep border border-slate-800 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-white">Pratinjau Hasil Auto-Parser</div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-200">
                  Valid: {validItems.length}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-200">
                  Duplikat: {duplicateItems.length}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-200">
                  Tidak Valid: {invalidItems.length}
                </span>
                {strippedPhoneCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-300">
                    No HP dibuang: {strippedPhoneCount}
                  </span>
                )}
                {skippedEmptySlotsCount > 0 && (
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-slate-400">
                    Slot kosong: {skippedEmptySlotsCount}
                  </span>
                )}
              </div>
            </div>

            {/* Invalid Format List with Quick Inline Edit & Delete */}
            {invalidItems.length > 0 && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold text-rose-200 inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                    Format Tidak Valid ({invalidItems.length}) — Edit cepat atau hapus sebelum mulai
                  </div>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                  {invalidItems.map((inv) => {
                    const isEditing = editingInvalidId === inv.id;
                    return (
                      <div
                        key={inv.id}
                        className="rounded-lg bg-slate-950/75 border border-rose-500/25 px-2.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                      >
                        {isEditing ? (
                          <div className="flex-1 space-y-1">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingInvalidValue}
                                onChange={(e) => {
                                  setEditingInvalidValue(e.target.value);
                                  setEditingInvalidError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveEditInvalid(inv);
                                  } else if (e.key === 'Escape') {
                                    setEditingInvalidId(null);
                                    setEditingInvalidError(null);
                                  }
                                }}
                                autoFocus
                                className="flex-1 rounded-lg bg-slate-900 border border-accent px-2.5 py-1 text-xs font-mono text-white focus:outline-none"
                                placeholder="Masukkan username Chess.com tanpa spasi"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveEditInvalid(inv)}
                                className="px-2.5 py-1 rounded-lg btn-accent text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Check className="w-3 h-3" />
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingInvalidId(null);
                                  setEditingInvalidError(null);
                                }}
                                className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                                aria-label="Batal edit"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {editingInvalidError && (
                              <div className="text-[11px] text-rose-300">{editingInvalidError}</div>
                            )}
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0">
                              <span className="font-mono font-semibold text-rose-100">
                                {inv.rawCandidate}
                              </span>
                              <span className="text-[11px] text-slate-400 ml-2">
                                Baris {inv.lineNumber} · {inv.reason}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isRunning}
                                onClick={() => handleStartEditInvalid(inv)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-semibold text-slate-200 inline-flex items-center gap-1 disabled:opacity-40"
                              >
                                <Edit3 className="w-3 h-3 text-accent" />
                                Edit
                              </button>
                              <button
                                type="button"
                                disabled={isRunning}
                                onClick={() => handleRemoveInvalidItem(inv.id)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-rose-600/30 border border-slate-700 text-[11px] font-semibold text-slate-300 hover:text-rose-200 inline-flex items-center gap-1 disabled:opacity-40"
                              >
                                <Trash2 className="w-3 h-3" />
                                Hapus
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Collapsible Duplicates Preview */}
            {duplicateItems.length > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowDuplicatesList((s) => !s)}
                  className="w-full flex items-center justify-between text-left font-semibold text-amber-200"
                >
                  <span>
                    {duplicateItems.length} duplikat terdeteksi otomatis (hanya diproses 1x)
                  </span>
                  <span className="text-[11px] underline">
                    {showDuplicatesList ? 'Sembunyikan' : 'Lihat detail'}
                  </span>
                </button>
                {showDuplicatesList && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {duplicateItems.map((dup) => (
                      <span
                        key={dup.id}
                        className="px-2 py-0.5 rounded bg-slate-950/70 border border-amber-500/30 font-mono text-[11px] text-amber-100"
                      >
                        {dup.username} (baris {dup.lineNumber} = baris {dup.firstLineNumber})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Valid Accounts Preview Chips */}
            {validItems.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-400 font-medium">
                    Antrean Siap Dipindai ({validItems.length} akun unik)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowValidList((s) => !s)}
                    className="text-accent-light hover:underline font-semibold"
                  >
                    {showValidList ? 'Ringkas daftar' : 'Tampilkan semua'}
                  </button>
                </div>
                {showValidList && (
                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto pr-1">
                    {validItems.map((item) => {
                      const cached = hasFreshScoutingCache(item.username);
                      return (
                        <span
                          key={item.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700/90 text-xs font-mono text-slate-200"
                        >
                          <span>{item.username}</span>
                          {cached && (
                            <span
                              title="Sudah ada di cache 15 menit (diproses 0ms tanpa request ulang)"
                              className="text-[9px] px-1 py-0.2 rounded bg-emerald-500/20 text-emerald-300 font-sans font-bold"
                            >
                              Cache
                            </span>
                          )}
                          {!isRunning && (
                            <button
                              type="button"
                              onClick={() => handleRemoveValidItem(item.id)}
                              className="text-slate-500 hover:text-rose-300"
                              aria-label={`Hapus ${item.username}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Queue Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRunning || validItems.length === 0}
              onClick={handleStartBatch}
              className="px-4 py-2.5 rounded-xl btn-accent text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-45"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Memindai Antrean...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Mulai Scouting ({validItems.length} Akun)
                </>
              )}
            </button>

            {isRunning && (
              <>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/45 text-amber-200 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  {isPaused ? (
                    <>
                      <Play className="w-4 h-4" />
                      Lanjutkan
                    </>
                  ) : (
                    <>
                      <Pause className="w-4 h-4" />
                      Pause
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleCancelBatch}
                  className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/45 text-rose-200 text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" />
                  Batalkan
                </button>
              </>
            )}

            {!isRunning && retryableFailedRows.length > 0 && (
              <button
                type="button"
                onClick={handleRetryFailed}
                className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs sm:text-sm font-bold text-slate-100 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4 text-accent" />
                Retry Gagal ({retryableFailedRows.length})
              </button>
            )}
          </div>

          <div className="text-[11px] text-slate-400">
            Mode sekuensial aman (1 akun/giliran · jeda 400ms non-cache · auto-retry HTTP 429 3x)
          </div>
        </div>

        {/* Live Progress Bar */}
        {(isRunning || (progressTotal > 0 && rows.length > 0)) && (
          <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-white">
                {isRunning ? (
                  isPaused ? (
                    <Pause className="w-4 h-4 text-amber-400" />
                  ) : (
                    <Loader2 className="w-4 h-4 animate-spin text-accent" />
                  )
                ) : wasCancelled ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
                <span>
                  {isRunning
                    ? isPaused
                      ? `Dijeda (${progressDone} / ${progressTotal})`
                      : `Memproses ${progressDone} / ${progressTotal} akun`
                    : wasCancelled
                    ? `Dibatalkan pada ${progressDone} / ${progressTotal} akun`
                    : `Selesai memindai ${progressDone} / ${progressTotal} akun`}
                </span>
                {currentChecking && isRunning && (
                  <span className="font-mono text-accent-light">· {currentChecking}</span>
                )}
              </div>

              <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400">
                {cacheHitsCount > 0 && (
                  <span className="text-emerald-300 inline-flex items-center gap-1">
                    <Zap className="w-3 h-3" />
                    {cacheHitsCount} cache
                  </span>
                )}
                {isRunning && etaSeconds !== null && (
                  <span>Sisa ~{formatDurationShort(etaSeconds)}</span>
                )}
                <span className="font-bold text-slate-200">{progressPct}%</span>
              </div>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className={`h-full transition-all duration-300 ${
                  isPaused
                    ? 'bg-amber-400'
                    : wasCancelled
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {currentStage && isRunning && (
              <div className="text-[11px] text-slate-400 truncate">{currentStage}</div>
            )}
          </div>
        )}

        {/* Repeated HTTP 403 Info Banner */}
        {forbidden403Count >= 2 && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/45 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-100">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-amber-200">
                  Chess.com Mengembalikan HTTP 403 Berulang ({forbidden403Count} akun)
                </div>
                <p className="text-amber-100/90 leading-relaxed">
                  Request langsung dari browser terkadang dibatasi oleh Cloudflare/CORS Chess.com saat batch besar. Kamu bisa menjeda sejenak lalu tekan <strong>Retry Gagal</strong>, atau pasang <strong>Proxy API Chess.com</strong> opsional di Pengaturan.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 font-bold text-xs inline-flex items-center gap-1.5 shrink-0"
            >
              <Settings className="w-3.5 h-3.5" />
              Buka Pengaturan Proxy
            </button>
          </div>
        )}
      </div>

      {/* Results & Instant Filtering Panel */}
      {hasAnyResults && (
        <div className="ui-surface print-flow print-borderless border rounded-2xl overflow-hidden">
          {/* Threshold Controls + Export Bar (Hidden in Print) */}
          <div className="no-print p-4 sm:p-5 border-b border-slate-800 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              {/* Threshold Slider & Input */}
              <div className="flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="tournament-anomaly-threshold"
                    className="text-xs sm:text-sm font-bold text-white inline-flex items-center gap-1.5"
                  >
                    <SlidersHorizontal className="w-4 h-4 text-accent" />
                    Ambang Batas Indeks Anomali (Filter Instan)
                  </label>
                  <div className="flex items-center gap-1.5">
                    {[30, 50, 70].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setThreshold(preset)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border transition-colors ${
                          threshold === preset
                            ? 'bg-accent-soft border-accent text-accent-light'
                            : 'ui-surface-deep border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                    <div className="flex items-center gap-1 ml-1">
                      <input
                        id="tournament-anomaly-threshold"
                        type="number"
                        min={0}
                        max={100}
                        value={threshold}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v)) {
                            setThreshold(Math.max(0, Math.min(100, Math.round(v))));
                          }
                        }}
                        className="w-16 rounded-lg ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-2 py-1 text-xs font-mono font-bold text-white text-right"
                      />
                      <span className="text-xs font-mono text-slate-400">%</span>
                    </div>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  aria-label="Slider ambang batas indeks anomali"
                  value={threshold}
                  onChange={(e) => setThreshold(Number(e.target.value))}
                  className="w-full accent-emerald-500 cursor-pointer"
                />
              </div>

              {/* Copy & Export Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={rows.length === 0 && invalidItems.length === 0}
                  onClick={() => void handleCopySummary()}
                  className="px-3.5 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Tersalin ke Clipboard!
                    </>
                  ) : (
                    <>
                      <ClipboardCopy className="w-3.5 h-3.5" />
                      Salin Hasil Ringkas
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={rows.length === 0 && invalidItems.length === 0}
                  onClick={handleExportCsv}
                  className="px-3 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-45"
                >
                  <Download className="w-3.5 h-3.5 text-accent" />
                  CSV
                </button>
                <button
                  type="button"
                  disabled={rows.length === 0 && invalidItems.length === 0}
                  onClick={handleExportMarkdown}
                  data-tournament-export-md="true"
                  className="px-3 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-45"
                >
                  <FileText className="w-3.5 h-3.5 text-accent" />
                  Unduh .md
                </button>
                <button
                  type="button"
                  disabled={rows.length === 0 && invalidItems.length === 0}
                  onClick={handleOpenPdfModal}
                  data-tournament-export-pdf="true"
                  className="px-3 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 disabled:opacity-45"
                >
                  <Printer className="w-3.5 h-3.5 text-accent" />
                  Ekspor PDF
                </button>
              </div>
            </div>

            {/* Result Tabs + Display Mode Toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setResultTab('detected')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    resultTab === 'detected'
                      ? 'bg-accent-soft border-accent text-accent-light'
                      : 'ui-surface-deep border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Terdeteksi (&ge; {threshold}%) · {detectedRows.length}
                </button>
                <button
                  type="button"
                  onClick={() => setResultTab('all')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    resultTab === 'all'
                      ? 'bg-accent-soft border-accent text-accent-light'
                      : 'ui-surface-deep border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Semua Hasil · {sortedAllRows.length}
                </button>
                <button
                  type="button"
                  onClick={() => setResultTab('manual')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                    resultTab === 'manual'
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'ui-surface-deep border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Gagal / Perlu Cek Manual · {manualTabTotalCount}
                </button>
              </div>

              <div className="inline-flex rounded-xl ui-surface-deep border border-slate-800 p-0.5 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setDisplayMode('compact')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                    displayMode === 'compact'
                      ? 'bg-accent-soft text-accent-light'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LayoutList className="w-3.5 h-3.5" />
                  Mode Ringkas
                </button>
                <button
                  type="button"
                  onClick={() => setDisplayMode('detailed')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors ${
                    displayMode === 'detailed'
                      ? 'bg-accent-soft text-accent-light'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Mode Lengkap
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Screen Table Content (hidden in print in favor of full structured A4 table below) */}
          <div className="no-print overflow-x-auto">
            {activeTableRows.length === 0 && !(resultTab === 'manual' && invalidItems.length > 0) ? (
              <div className="p-8 text-center space-y-2">
                <Info className="w-6 h-6 text-slate-500 mx-auto" />
                <div className="text-sm font-bold text-slate-200">
                  {resultTab === 'detected'
                    ? `Belum ada akun dengan Indeks Anomali >= ${threshold}%`
                    : resultTab === 'manual'
                    ? 'Tidak ada akun yang gagal atau perlu cek manual'
                    : 'Belum ada hasil scouting'}
                </div>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {resultTab === 'detected'
                    ? 'Geser slider Ambang Batas ke kiri untuk menampilkan kategori Pantauan Ringan, atau buka tab "Semua Hasil" untuk melihat seluruh peserta.'
                    : 'Semua akun valid berhasil diproses dengan baik.'}
                </p>
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3 w-12">No</th>
                    <th className="px-4 py-3">Username</th>
                    <th className="px-4 py-3 text-right">Indeks Anomali (%)</th>
                    {displayMode === 'detailed' && (
                      <>
                        <th className="px-4 py-3 text-right">Elo Rapid</th>
                        <th className="px-4 py-3 text-right">Game</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {activeTableRows.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-900/50 transition-colors"
                    >
                      <td className="px-4 py-3 font-mono text-slate-400">{idx + 1}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-white">{row.username}</span>
                          {row.isOfficiallyBanned && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600/25 border border-rose-500/60 text-[10px] font-bold text-rose-200">
                              <Ban className="w-3 h-3" />
                              Fair Play Ban
                            </span>
                          )}
                          {row.fromCache && row.status === 'done' && displayMode === 'compact' && (
                            <span className="text-[10px] text-slate-500 font-mono">cache</span>
                          )}
                        </div>
                        {displayMode === 'compact' && row.status !== 'done' && (
                          <div className="text-[11px] text-slate-400 mt-0.5">{row.statusNote}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {row.status === 'loading' ? (
                          <span className="inline-flex items-center gap-1.5 text-accent-light font-mono">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Memindai...
                          </span>
                        ) : row.anomalyIndex !== null ? (
                          <div className="inline-flex items-center justify-end gap-2">
                            <span
                              className={`text-sm font-mono font-extrabold ${getScoreTextClass(
                                row.anomalyIndex,
                                row.isOfficiallyBanned
                              )}`}
                            >
                              {row.anomalyIndex}%
                            </span>
                            {row.fairPlayLevelLabel && (
                              <span
                                className={`hidden sm:inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold ${getRiskBadgeClasses(
                                  row.fairPlayLevel,
                                  row.isOfficiallyBanned
                                )}`}
                              >
                                {row.fairPlayLevelLabel}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getStatusBadgeClasses(
                              row.status
                            )}`}
                          >
                            {row.statusNote}
                          </span>
                        )}
                      </td>
                      {displayMode === 'detailed' && (
                        <>
                          <td className="px-4 py-3 text-right font-mono text-slate-200">
                            {row.eloRapid !== null ? row.eloRapid : '-'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-300">
                            {row.status === 'done' || row.status === 'insufficient_data'
                              ? row.gamesCount
                              : '-'}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-semibold ${getStatusBadgeClasses(
                                row.status
                              )}`}
                            >
                              {row.statusNote}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            {row.report ? (
                              <button
                                type="button"
                                onClick={() => onOpenDossier(row.report!)}
                                className="px-2.5 py-1 rounded-lg btn-accent text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                Buka Dossier
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">—</span>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}

                  {/* Also display parser invalid-format items inside "Gagal / Perlu Cek Manual" tab */}
                  {resultTab === 'manual' &&
                    invalidItems.map((inv, idx) => (
                      <tr key={`manual-inv-${inv.id}`} className="bg-rose-500/5">
                        <td className="px-4 py-3 font-mono text-slate-400">
                          {activeTableRows.length + idx + 1}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-mono font-bold text-rose-200">
                            {inv.rawCandidate}
                          </div>
                          {displayMode === 'compact' && (
                            <div className="text-[11px] text-rose-300/80 mt-0.5">
                              Format tidak valid · {inv.reason}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="inline-block px-2 py-0.5 rounded-full border bg-rose-500/15 border-rose-500/40 text-rose-200 text-[10px] font-semibold">
                            Format tidak valid
                          </span>
                        </td>
                        {displayMode === 'detailed' && (
                          <>
                            <td className="px-4 py-3 text-right font-mono text-slate-500">-</td>
                            <td className="px-4 py-3 text-right font-mono text-slate-500">-</td>
                            <td className="px-4 py-3 text-rose-200/90 text-[11px]">
                              Baris {inv.lineNumber}: {inv.reason}
                            </td>
                            <td className="px-4 py-3 text-right text-[11px] text-slate-500">—</td>
                          </>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>

          {/* Print-Only White-Label Editorial A4 Report (Zero Website Link, Zero Auto-Date, Custom Manual Header) */}
          <div className="print-only tournament-pdf-root">
            <table className="print-sheet-wrapper">
              <thead>
                <tr>
                  <td className="print-page-spacer-top" />
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="print-page-body">
                    <TournamentPdfSheet
                      title={pdfTitle}
                      subtitle={pdfSubtitle}
                      auditorLabel={pdfAuditorLabel}
                      threshold={threshold}
                      sortedAllRows={sortedAllRows}
                      detectedRows={detectedRows}
                      manualCheckRows={manualCheckRows}
                      invalidItems={invalidItems}
                      includeFullList={pdfIncludeFullList}
                      includeManualList={pdfIncludeManualList}
                    />
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td className="print-page-spacer-bottom" />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Fair-Play Disclaimer Footer (Screen Only) */}
          <div className="no-print px-4 sm:px-5 py-3 border-t border-slate-800 bg-slate-950/50 text-[11px] text-slate-400 flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
            <span>
              Indeks Anomali dihitung dengan fungsi Fair-Play Screening &amp; cache 15 menit yang sama persis dengan Single Scouting. Angka ini adalah screening statistik awal bagi panitia, bukan bukti pasti kecurangan; verifikasi manual via <strong>Buka Dossier</strong> &rarr; <strong>Deep Fair-Play Scan / Review Partai</strong>.
            </span>
          </div>
        </div>
      )}

      {/* Pre-Export White-Label PDF Setup & Live Full A4 Preview Modal */}
      {pdfModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-export-modal-title"
          data-tournament-pdf-modal="true"
          className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPdfModalOpen(false);
          }}
        >
          <div className="ui-surface-solid border rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 shrink-0">
              <div className="flex items-center gap-2">
                <Printer className="w-4 h-4 text-accent" />
                <h3 id="pdf-export-modal-title" className="text-sm sm:text-base font-bold text-white">
                  Siapkan Laporan PDF Turnamen (White-Label)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                aria-label="Tutup dialog ekspor PDF"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Column: Manual Header Controls */}
              <div className="lg:col-span-5 space-y-4">
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-3.5 py-2.5 text-[11px] text-emerald-200 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Template PDF bebas <strong>tautan web</strong>, bebas <strong>nama tools</strong>, dan bebas <strong>tanggal otomatis browser</strong>. Header dokumen &amp; nama file mengikuti input manualmu.
                  </span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="pdf-custom-title"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Judul / Header Laporan <span className="text-rose-400">*</span>
                  </label>
                  <input
                    id="pdf-custom-title"
                    type="text"
                    autoFocus
                    value={pdfTitle}
                    onChange={(e) => {
                      setPdfTitle(e.target.value);
                      setPdfTitleError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleConfirmPrintPdf();
                      }
                    }}
                    placeholder="Contoh: Rapid Elo 1600 - 3 Januari 2027"
                    className={`w-full rounded-xl ui-surface-deep border px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none ${
                      pdfTitleError
                        ? 'border-rose-500/80 focus:border-rose-400'
                        : 'border-slate-700 focus:border-accent'
                    }`}
                  />
                  {pdfTitleError && (
                    <p className="text-[11px] text-rose-300">{pdfTitleError}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="pdf-custom-subtitle"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Subjudul / Keterangan (Opsional)
                  </label>
                  <input
                    id="pdf-custom-subtitle"
                    type="text"
                    value={pdfSubtitle}
                    onChange={(e) => setPdfSubtitle(e.target.value)}
                    placeholder="Contoh: Audit Fair Play Pra-Turnamen · Kategori Umum"
                    className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="pdf-custom-auditor"
                    className="block text-xs font-semibold text-slate-300"
                  >
                    Label Penyelenggara / Auditor (Opsional)
                  </label>
                  <input
                    id="pdf-custom-auditor"
                    type="text"
                    value={pdfAuditorLabel}
                    onChange={(e) => setPdfAuditorLabel(e.target.value)}
                    placeholder="Contoh: Tim Audit Fair Play"
                    className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
                  />
                </div>

                <div className="space-y-2 pt-1 border-t border-slate-800">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Bagian yang Disertakan
                  </div>
                  <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pdfIncludeFullList}
                      onChange={(e) => setPdfIncludeFullList(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span>Rekapitulasi lengkap semua peserta ({sortedAllRows.length} akun)</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={pdfIncludeManualList}
                      onChange={(e) => setPdfIncludeManualList(e.target.checked)}
                      className="w-4 h-4 accent-emerald-500"
                    />
                    <span>Daftar gagal / perlu cek manual ({manualTabTotalCount})</span>
                  </label>
                </div>
              </div>

              {/* Right Column: Exact WYSIWYG A4 Sheet Preview */}
              <div className="lg:col-span-7 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-semibold text-slate-300">
                    Pratinjau Dokumen A4 (Identik 100% dengan PDF)
                  </span>
                  <span className="font-mono">A4 · White-Label</span>
                </div>
                <div
                  data-tournament-pdf-preview="true"
                  className="rounded-xl bg-white p-5 sm:p-6 border border-slate-300 shadow-2xl max-h-[58vh] overflow-y-auto"
                >
                  <TournamentPdfSheet
                    title={pdfTitle || 'Rapid Elo 1600 - 3 Januari 2027'}
                    subtitle={pdfSubtitle}
                    auditorLabel={pdfAuditorLabel}
                    threshold={threshold}
                    sortedAllRows={sortedAllRows}
                    detectedRows={detectedRows}
                    manualCheckRows={manualCheckRows}
                    invalidItems={invalidItems}
                    includeFullList={pdfIncludeFullList}
                    includeManualList={pdfIncludeManualList}
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-800 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPdfModalOpen(false)}
                className="px-3.5 py-2 rounded-xl ui-surface-deep border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmPrintPdf}
                data-tournament-confirm-pdf="true"
                className="px-4 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Cetak / Simpan PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
