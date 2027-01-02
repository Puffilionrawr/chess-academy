import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  Ban,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Flame,
  Globe2,
  Info,
  Loader2,
  PlayCircle,
  Printer,
  Radar,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Swords,
  Target,
  Trophy,
  Users,
} from 'lucide-react';
import {
  TIME_CLASS_LABELS,
  applyOfficialChessComAccuracy,
  buildScoutingMarkdown,
  classifyChessComAccountStatus,
  fetchChessComScoutingReport,
  loadRecentScoutedUsernames,
  recordLocalGameReviewAccuracy,
} from '../services/chessComScouting';
import { analyzeScoutingWithGemini } from '../services/geminiCoach';
import {
  type DeepFairPlayScanProgress,
  runDeepFairPlayStockfishScan,
} from '../services/fairPlayDeepScanner';
import {
  type StockfishScanProgress,
  scanRecentLossesWithStockfish,
} from '../services/scoutingStockfishScanner';
import type { GeminiModelId, PieceColor } from '../types/chess';
import type {
  ChessComTimeClass,
  DeepFairPlayGameAudit,
  DeepFairPlayMovePoint,
  DeepFairPlayScanResult,
  GameOutcome,
  LocalGameReviewAccuracy,
  OpeningStat,
  PlayerCloningProfile,
  ScoutedGame,
  ScoutingReport,
  StockfishPhaseScanResult,
  WeaknessFinding,
} from '../types/scouting';
import type { MotionEditSource } from '../types/motionEdit';
import type { BoardTheme } from './ChessBoard';
import { GameReviewView } from './GameReviewView';
import { RatingTrendChart } from './RatingTrendChart';
import { TournamentBatchScoutingView } from './TournamentBatchScoutingView';

interface ScoutingViewProps {
  boardTheme: BoardTheme;
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  engineReady: boolean;
  activeEngineLabel: string;
  initialUsername?: string | null;
  onUsernameChange?: (username: string | null) => void;
  onOpenSettings: () => void;
  onStartVsCloning?: (profile: PlayerCloningProfile, playerColor: PieceColor) => void;
  onCreateMotionEdit?: (source: MotionEditSource) => void;
}

const EXAMPLE_ACCOUNTS = ['TheGreatTomo', 'Hikaru', 'MagnusCarlsen'];

const MODEL_LABELS: Record<GeminiModelId, string> = {
  'gemini-helium': 'Gemini Helium',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
  'gemini-4-neon': 'Gemini 4 Neon',
};

const LEAGUE_BADGE_STYLES: Record<string, string> = {
  Legend: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  Champion: 'bg-purple-500/20 text-purple-200 border-purple-400/50',
  Elite: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50',
  Crystal: 'bg-sky-500/20 text-sky-200 border-sky-400/50',
  Silver: 'bg-slate-400/20 text-slate-200 border-slate-400/40',
  Bronze: 'bg-orange-500/20 text-orange-200 border-orange-400/40',
  Stone: 'bg-stone-500/20 text-stone-200 border-stone-400/40',
  Wood: 'bg-amber-900/30 text-amber-200 border-amber-700/50',
};

function formatDateShort(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTimeShort(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Lightweight, XSS-safe Markdown renderer for Gemini scouting reports
 * supporting ### headings, bullet points, numbered items, and **bold** spans.
 */
function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white print-strong">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const SafeMarkdownReport: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];

  const flushList = (keyPrefix: string) => {
    if (listItems.length === 0) return;
    blocks.push(
      <ul key={`ul-${keyPrefix}`} className="list-disc pl-5 space-y-1.5 text-slate-200">
        {listItems.map((item, i) => (
          <li key={i} className="leading-relaxed">
            {renderInlineBold(item)}
          </li>
        ))}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) {
      flushList(`empty-${idx}`);
      return;
    }

    if (line.startsWith('### ') || line.startsWith('## ')) {
      flushList(`h-${idx}`);
      const heading = line.replace(/^#{2,3}\s+/, '');
      blocks.push(
        <h4
          key={`h-${idx}`}
          className="text-sm font-bold text-accent-light pt-2.5 first:pt-0 tracking-tight border-b border-slate-800/80 pb-1"
        >
          {renderInlineBold(heading)}
        </h4>
      );
      return;
    }

    if (/^[-*•]\s+/.test(line) || /^\d+\.\s+/.test(line)) {
      listItems.push(line.replace(/^(?:[-*•]|\d+\.)\s+/, ''));
      return;
    }

    flushList(`p-${idx}`);
    blocks.push(
      <p key={`p-${idx}`} className="leading-relaxed text-slate-200">
        {renderInlineBold(line)}
      </p>
    );
  });

  flushList('end');

  return <div className="space-y-2.5 text-xs sm:text-sm">{blocks}</div>;
};

const OpeningListCard: React.FC<{
  title: string;
  sideLabel: 'Putih' | 'Hitam';
  openings: OpeningStat[];
}> = ({ title, sideLabel, openings }) => {
  const topList = openings.slice(0, 6);
  return (
    <div className="ui-surface border rounded-2xl p-4 space-y-3 print-card">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`w-3.5 h-3.5 rounded-sm border ${
              sideLabel === 'Putih'
                ? 'bg-slate-100 border-slate-400'
                : 'bg-slate-800 border-slate-500'
            }`}
          />
          <h3 className="text-sm font-bold text-white">{title}</h3>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          {openings.length} variasi
        </span>
      </div>

      {topList.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">
          Belum ada data pembukaan sebagai {sideLabel} dalam 30 hari terakhir.
        </p>
      ) : (
        <div className="space-y-2.5">
          {topList.map((op) => {
            const winPct = (op.wins / op.games) * 100;
            const drawPct = (op.draws / op.games) * 100;
            const lossPct = (op.losses / op.games) * 100;
            const isWeak = op.games >= 3 && op.scoreRate <= 42;

            return (
              <div
                key={op.key}
                className="rounded-xl ui-surface-deep border border-slate-800/90 p-2.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-800 text-accent-light border border-slate-700">
                        {op.eco}
                      </span>
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        {op.name}
                      </span>
                      {isWeak && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300">
                          Rentan
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-mono font-bold text-white">
                      {op.games} game
                    </span>
                    <div className="text-[10px] font-mono text-slate-400">
                      Skor {op.scoreRate}%
                    </div>
                  </div>
                </div>

                {/* W/D/L Bar */}
                <div className="h-1.5 w-full rounded-full overflow-hidden bg-slate-800 flex">
                  {winPct > 0 && (
                    <div style={{ width: `${winPct}%` }} className="bg-emerald-500" />
                  )}
                  {drawPct > 0 && (
                    <div style={{ width: `${drawPct}%` }} className="bg-amber-400" />
                  )}
                  {lossPct > 0 && (
                    <div style={{ width: `${lossPct}%` }} className="bg-rose-500" />
                  )}
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>
                    <span className="text-emerald-300">{op.wins}M</span> ·{' '}
                    <span className="text-amber-300">{op.draws}S</span> ·{' '}
                    <span className="text-rose-300">{op.losses}K</span>
                  </span>
                  <span>Rata-rata lawan: {op.avgOpponentRating || '-'}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/**
 * Lightweight interactive SVG Scatter Plot: Think Time (seconds) vs CP Loss per move.
 * Highlights Critical-Position Top-1 hits (cyan) and Comeback-while-losing moves (rose).
 */
const ThinkVsCpScatterChart: React.FC<{ audit: DeepFairPlayGameAudit }> = ({ audit }) => {
  const [hovered, setHovered] = useState<DeepFairPlayMovePoint | null>(null);
  const timedPoints = useMemo(
    () => audit.movePoints.filter((p) => p.thinkSec !== null),
    [audit.movePoints]
  );

  if (timedPoints.length < 3) {
    return (
      <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3 py-4 text-center text-[11px] text-slate-400">
        Partai ini tidak memiliki cukup timestamp <code>[%clk]</code> untuk grafik sebaran waktu vs kualitas langkah.
      </div>
    );
  }

  const maxThink = Math.max(15, Math.ceil(Math.max(...timedPoints.map((p) => p.thinkSec ?? 0)) / 5) * 5);
  const maxCp = 220;
  const W = 520;
  const H = 190;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (sec: number) => padL + (Math.min(maxThink, Math.max(0, sec)) / maxThink) * plotW;
  const toY = (cp: number) => padT + plotH - (Math.min(maxCp, Math.max(0, cp)) / maxCp) * plotH;

  return (
    <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-slate-200">
          Sebaran Waktu Berpikir (dtk) vs CP Loss — vs {audit.opponentUsername}
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 inline-block" />
            Posisi Kritis Top-1
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-400 inline-block" />
            Tertinggal (&lt;=-2.2)
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-400 inline-block" />
            Langkah Biasa
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-44 sm:h-48 block overflow-visible"
        role="img"
        aria-label="Grafik waktu berpikir vs kehilangan centipawn"
      >
        {/* Horizontal grid lines (CP Loss: 0, 50, 100, 200) */}
        {[0, 50, 100, 200].map((cp) => {
          const y = toY(cp);
          return (
            <g key={cp}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y}
                y2={y}
                stroke="rgba(148,163,184,0.16)"
                strokeDasharray={cp === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-500 text-[9px] font-mono"
              >
                {cp}cp
              </text>
            </g>
          );
        })}

        {/* Vertical grid lines (Seconds) */}
        {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
          const sec = Math.round(maxThink * frac);
          const x = toX(sec);
          return (
            <g key={frac}>
              <line
                x1={x}
                x2={x}
                y1={padT}
                y2={H - padB}
                stroke="rgba(148,163,184,0.12)"
              />
              <text
                x={x}
                y={H - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[9px] font-mono"
              >
                {sec}s
              </text>
            </g>
          );
        })}

        {/* Data points */}
        {timedPoints.map((pt) => {
          const cx = toX(pt.thinkSec ?? 0);
          const cy = toY(pt.cpLoss);
          const isCritTop1 = pt.isCriticalPosition && pt.matchedTop1;
          const isSelected = hovered?.ply === pt.ply;
          const fill = isCritTop1
            ? '#22d3ee'
            : pt.wasBehindBefore
            ? '#fb7185'
            : pt.matchedTop1
            ? '#34d399'
            : '#94a3b8';

          return (
            <g
              key={pt.ply}
              className="cursor-pointer"
              onMouseEnter={() => setHovered(pt)}
              onClick={() => setHovered(pt)}
            >
              {isCritTop1 && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isSelected ? 8 : 6}
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth={1.3}
                  opacity={0.75}
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isSelected ? 5 : isCritTop1 ? 4 : 3.2}
                fill={fill}
                stroke="#020617"
                strokeWidth={1}
              />
            </g>
          );
        })}
      </svg>

      <div className="text-[11px] font-mono text-slate-300 min-h-[1.25rem]">
        {hovered ? (
          <span>
            Langkah <strong className="text-white">{hovered.moveNumber}. {hovered.san}</strong> ·{' '}
            <strong className="text-amber-300">{hovered.thinkSec} dtk</strong> ·{' '}
            <strong className={hovered.cpLoss === 0 ? 'text-emerald-300' : 'text-slate-200'}>
              {hovered.cpLoss} cp loss
            </strong>
            {hovered.isCriticalPosition && (
              <span className="text-cyan-300">
                {' '}· Posisi Kritis ({hovered.matchedTop1 ? 'Top-1' : hovered.matchedTop2 ? 'Top-2' : 'Bukan Top-2'})
              </span>
            )}
            {hovered.wasBehindBefore && (
              <span className="text-rose-300"> · Saat tertinggal &lt;=-2.2</span>
            )}
          </span>
        ) : (
          <span className="text-slate-500">
            Arahkan kursor atau klik titik untuk melihat langkah, durasi berpikir, dan kehilangan centipawn (semakin ke bawah = makin persis engine).
          </span>
        )}
      </div>
    </div>
  );
};

export const ScoutingView: React.FC<ScoutingViewProps> = ({
  boardTheme,
  geminiApiKey,
  geminiModel,
  engineReady,
  activeEngineLabel,
  initialUsername,
  onUsernameChange,
  onOpenSettings,
  onStartVsCloning,
  onCreateMotionEdit,
}) => {
  const [scoutingMode, setScoutingMode] = useState<'single' | 'tournament'>('single');
  const [openedFromTournament, setOpenedFromTournament] = useState(false);
  const [query, setQuery] = useState(() => initialUsername ?? '');
  const lastRouteUsernameRef = useRef<string | null>(null);
  const [recentUsers, setRecentUsers] = useState<string[]>(() => loadRecentScoutedUsernames());
  const [cloningColorChoice, setCloningColorChoice] = useState<'w' | 'b' | 'random'>('w');

  // Scouting fetch state
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<ScoutingReport | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [reviewingGame, setReviewingGame] = useState<ScoutedGame | null>(null);

  // Interactive dashboard filters
  const [selectedTrendMode, setSelectedTrendMode] = useState<ChessComTimeClass>('rapid');
  const [gameFilterMode, setGameFilterMode] = useState<'all' | ChessComTimeClass>('all');
  const [gameFilterOutcome, setGameFilterOutcome] = useState<'all' | GameOutcome>('all');
  const [gameSearchText, setGameSearchText] = useState('');
  const [visibleGamesCount, setVisibleGamesCount] = useState(15);

  // Gemini AI analysis state
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiModelUsed, setAiModelUsed] = useState<GeminiModelId | null>(null);

  // Optional Stockfish WASM sampling state (losses phase scan)
  const [sfScan, setSfScan] = useState<StockfishPhaseScanResult | null>(null);
  const [sfScanning, setSfScanning] = useState(false);
  const [sfProgress, setSfProgress] = useState<StockfishScanProgress | null>(null);
  const [sfError, setSfError] = useState<string | null>(null);
  const sfAbortRef = useRef<AbortController | null>(null);

  // On-demand Deep Fair-Play Stockfish Audit state
  const [deepFpScan, setDeepFpScan] = useState<DeepFairPlayScanResult | null>(null);
  const [deepFpScanning, setDeepFpScanning] = useState(false);
  const [deepFpProgress, setDeepFpProgress] = useState<DeepFairPlayScanProgress | null>(null);
  const [deepFpError, setDeepFpError] = useState<string | null>(null);
  const [selectedDeepAuditIdx, setSelectedDeepAuditIdx] = useState<number>(0);
  const deepFpAbortRef = useRef<AbortController | null>(null);

  const scoutAbortRef = useRef<AbortController | null>(null);

  // Copy feedback
  const [copiedMd, setCopiedMd] = useState(false);

  // Request nonce to avoid stale async overwrites
  const activeRunIdRef = useRef(0);

  useEffect(() => {
    return () => {
      sfAbortRef.current?.abort();
      deepFpAbortRef.current?.abort();
      scoutAbortRef.current?.abort();
    };
  }, []);

  const runGeminiAnalysis = useCallback(
    async (
      targetReport: ScoutingReport,
      runId: number,
      stockfishData?: StockfishPhaseScanResult | null
    ) => {
      if (!geminiApiKey.trim()) {
        setAiAnalysis(null);
        setAiError(null);
        setAiLoading(false);
        return;
      }

      setAiLoading(true);
      setAiError(null);
      try {
        const text = await analyzeScoutingWithGemini({
          apiKey: geminiApiKey,
          model: geminiModel,
          report: targetReport,
          stockfishScan: stockfishData,
        });
        if (activeRunIdRef.current !== runId) return;
        setAiAnalysis(text);
        setAiModelUsed(geminiModel);
      } catch (err) {
        if (activeRunIdRef.current !== runId) return;
        setAiError(
          err instanceof Error ? err.message : 'Gagal menghasilkan analisis AI Gemini.'
        );
      } finally {
        if (activeRunIdRef.current === runId) {
          setAiLoading(false);
        }
      }
    },
    [geminiApiKey, geminiModel]
  );

  const handleScout = useCallback(
    async (inputOverride?: string, forceRefresh = false) => {
      const targetInput = (inputOverride ?? query).trim();
      if (!targetInput) {
        setError('Masukkan username atau tautan profil Chess.com terlebih dahulu.');
        return;
      }

      if (inputOverride !== undefined) {
        setQuery(inputOverride);
      }

      // Abort any ongoing Stockfish scan and prior scouting request
      sfAbortRef.current?.abort();
      sfAbortRef.current = null;
      deepFpAbortRef.current?.abort();
      deepFpAbortRef.current = null;
      scoutAbortRef.current?.abort();
      const scoutController = new AbortController();
      scoutAbortRef.current = scoutController;

      setSfScanning(false);
      setSfProgress(null);
      setSfScan(null);
      setSfError(null);
      setDeepFpScanning(false);
      setDeepFpProgress(null);
      setDeepFpScan(null);
      setDeepFpError(null);
      setSelectedDeepAuditIdx(0);

      activeRunIdRef.current += 1;
      const runId = activeRunIdRef.current;

      setLoading(true);
      setLoadingStage('Memvalidasi tautan / username Chess.com...');
      setError(null);
      setOpenedFromTournament(false);
      setAiAnalysis(null);
      setAiLoading(false);
      setAiError(null);
      setAiModelUsed(null);
      setAvatarFailed(false);
      setReviewingGame(null);

      try {
        const fetched = await fetchChessComScoutingReport(targetInput, {
          forceRefresh,
          signal: scoutController.signal,
          onProgress: (stage) => {
            if (activeRunIdRef.current === runId) {
              setLoadingStage(stage);
            }
          },
        });
        if (activeRunIdRef.current !== runId || scoutController.signal.aborted) return;

        setReport(fetched);
        setRecentUsers(loadRecentScoutedUsernames());
        lastRouteUsernameRef.current = fetched.profile.displayUsername.toLowerCase();
        onUsernameChange?.(fetched.profile.displayUsername);

        // Select default trend mode based on most played mode in last 30 days
        const availableTrendModes = (['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]).filter(
          (tc) => Boolean(fetched.last30Days.trendsByTimeClass[tc])
        );
        if (fetched.last30Days.primaryTimeClass && fetched.last30Days.trendsByTimeClass[fetched.last30Days.primaryTimeClass]) {
          setSelectedTrendMode(fetched.last30Days.primaryTimeClass);
        } else if (availableTrendModes.length > 0) {
          setSelectedTrendMode(availableTrendModes[0]);
        }

        setGameFilterMode('all');
        setGameFilterOutcome('all');
        setGameSearchText('');
        setVisibleGamesCount(15);
        setLoading(false);

        // Automatically run Gemini AI explanation when API key is configured
        if (geminiApiKey.trim()) {
          void runGeminiAnalysis(fetched, runId, null);
        }
      } catch (err) {
        if (
          activeRunIdRef.current !== runId ||
          (err instanceof Error && err.message === 'SCOUT_ABORTED')
        ) {
          return;
        }
        setLoading(false);
        setError(
          err instanceof Error
            ? err.message
            : 'Terjadi kesalahan saat mengambil data Chess.com.'
        );
      }
    },
    [query, geminiApiKey, runGeminiAnalysis]
  );

  const handleRunStockfishScan = async () => {
    if (!report || !engineReady || sfScanning) return;

    sfAbortRef.current?.abort();
    const controller = new AbortController();
    sfAbortRef.current = controller;
    const runId = activeRunIdRef.current;
    const hadPreviousScan = Boolean(sfScan);

    setSfScanning(true);
    setSfError(null);
    setSfProgress(null);

    try {
      const result = await scanRecentLossesWithStockfish({
        games: report.last30Days.games,
        maxGames: 5,
        signal: controller.signal,
        onProgress: (p) => {
          if (activeRunIdRef.current === runId && sfAbortRef.current === controller) {
            setSfProgress(p);
          }
        },
      });
      if (activeRunIdRef.current !== runId || sfAbortRef.current !== controller) return;
      setSfScan(result);
    } catch (err) {
      if (activeRunIdRef.current !== runId || sfAbortRef.current !== controller) return;
      if (
        err instanceof Error &&
        (err.message === 'SCAN_ABORTED' || err.message === 'SEARCH_ABORTED')
      ) {
        setSfError(
          hadPreviousScan
            ? 'Scan ulang dibatalkan. Menampilkan hasil scan sebelumnya.'
            : 'Scan Stockfish dibatalkan.'
        );
      } else {
        setSfError(
          err instanceof Error ? err.message : 'Gagal menyelesaikan scan Stockfish.'
        );
      }
    } finally {
      if (sfAbortRef.current === controller) {
        setSfScanning(false);
        setSfProgress(null);
        sfAbortRef.current = null;
      }
    }
  };

  const handleCancelStockfishScan = () => {
    sfAbortRef.current?.abort();
  };

  const handleStartDeepFairPlayScan = async () => {
    if (!report || !engineReady || deepFpScanning) return;
    sfAbortRef.current?.abort();
    setSfScanning(false);

    const runId = activeRunIdRef.current;
    deepFpAbortRef.current?.abort();
    const controller = new AbortController();
    deepFpAbortRef.current = controller;

    setDeepFpScanning(true);
    setDeepFpError(null);
    setDeepFpProgress(null);
    setSelectedDeepAuditIdx(0);

    try {
      const result = await runDeepFairPlayStockfishScan({
        report,
        maxGames: 4,
        depth: 12,
        signal: controller.signal,
        onProgress: (prog) => {
          if (activeRunIdRef.current === runId) setDeepFpProgress(prog);
        },
      });
      if (activeRunIdRef.current !== runId || controller.signal.aborted) return;
      setDeepFpScan(result);
    } catch (err) {
      if (
        activeRunIdRef.current !== runId ||
        (err instanceof Error && err.message === 'DEEP_SCAN_ABORTED')
      ) {
        return;
      }
      setDeepFpError(
        err instanceof Error ? err.message : 'Gagal menjalankan Deep Fair-Play Scan.'
      );
    } finally {
      if (activeRunIdRef.current === runId) {
        setDeepFpScanning(false);
        setDeepFpProgress(null);
        deepFpAbortRef.current = null;
      }
    }
  };

  const handleCancelDeepFairPlayScan = () => {
    deepFpAbortRef.current?.abort();
  };

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const md = buildScoutingMarkdown(report, aiAnalysis, sfScan, deepFpScan);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scouting-${report.profile.username}-${dateStamp}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopyMarkdown = async () => {
    if (!report) return;
    const md = buildScoutingMarkdown(report, aiAnalysis, sfScan, deepFpScan);
    try {
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      window.setTimeout(() => setCopiedMd(false), 2000);
    } catch {
      // Fallback: download instead if clipboard API is unavailable
      handleDownloadMarkdown();
    }
  };

  const handleExportPdf = () => {
    if (!report) return;
    window.print();
  };

  const filteredGames = useMemo(() => {
    if (!report) return [];
    const needle = gameSearchText.trim().toLowerCase();
    return report.last30Days.games.filter((g) => {
      if (gameFilterMode !== 'all' && g.timeClass !== gameFilterMode) return false;
      if (gameFilterOutcome !== 'all' && g.outcome !== gameFilterOutcome) return false;
      if (needle) {
        const hay = `${g.opponentUsername} ${g.openingName} ${g.eco} ${g.terminationLabel}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [report, gameFilterMode, gameFilterOutcome, gameSearchText]);

  const scannableLossCount = useMemo(() => {
    if (!report) return 0;
    return report.last30Days.games.filter((g) => g.outcome === 'loss' && Boolean(g.pgn)).length;
  }, [report]);

  const availableTrendModes = useMemo(() => {
    if (!report) return [];
    return (['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]).filter((tc) =>
      Boolean(report.last30Days.trendsByTimeClass[tc])
    );
  }, [report]);

  const activeTrend = report?.last30Days.trendsByTimeClass[selectedTrendMode] ?? null;

  const severityStyles: Record<
    WeaknessFinding['severity'],
    { border: string; badge: string; icon: React.ReactNode; label: string }
  > = {
    high: {
      border: 'border-rose-500/40 bg-rose-500/5',
      badge: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
      icon: <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />,
      label: 'Prioritas Tinggi',
    },
    medium: {
      border: 'border-amber-500/35 bg-amber-500/5',
      badge: 'bg-amber-500/20 text-amber-200 border-amber-500/40',
      icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
      label: 'Perlu Diperhatikan',
    },
    info: {
      border: 'border-sky-500/35 bg-sky-500/5',
      badge: 'bg-sky-500/20 text-sky-200 border-sky-500/40',
      icon: <Info className="w-4 h-4 text-sky-400 shrink-0" />,
      label: 'Catatan Profil',
    },
  };

  const handleOpenGameReview = useCallback((game: ScoutedGame) => {
    sfAbortRef.current?.abort();
    setSfScanning(false);
    deepFpAbortRef.current?.abort();
    setDeepFpScanning(false);
    setReviewingGame(game);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleOpenGameReviewById = useCallback(
    (gameId: string) => {
      if (!report) return;
      const found = report.last30Days.games.find((g) => g.id === gameId);
      if (found) {
        handleOpenGameReview(found);
      }
    },
    [report, handleOpenGameReview]
  );

  const handleReviewCompleted = useCallback(
    (
      reviewedGame: ScoutedGame,
      entry: Omit<LocalGameReviewAccuracy, 'gameKey'>
    ): { updated: boolean; keptChessCom: boolean } => {
      if (!report) return { updated: false, keptChessCom: false };
      const res = recordLocalGameReviewAccuracy(report, reviewedGame, entry);
      if (res.updated) {
        setReport(res.report);
        const refreshed = res.report.last30Days.games.find(
          (g) => g.id === reviewedGame.id || g.url === reviewedGame.url
        );
        if (refreshed) {
          setReviewingGame(refreshed);
        }
      }
      return { updated: res.updated, keptChessCom: res.keptChessCom };
    },
    [report]
  );

  const handleChessComAccuracyDiscovered = useCallback(
    (targetGame: ScoutedGame, whiteAcc: number, blackAcc: number) => {
      if (!report) return;
      const upgraded = applyOfficialChessComAccuracy(report, targetGame, whiteAcc, blackAcc);
      setReport(upgraded);
      const refreshed = upgraded.last30Days.games.find(
        (g) => g.id === targetGame.id || g.url === targetGame.url
      );
      if (refreshed) {
        setReviewingGame(refreshed);
      }
    },
    [report]
  );

  const handleOpenTournamentDossier = useCallback(
    (dossierReport: ScoutingReport) => {
      sfAbortRef.current?.abort();
      sfAbortRef.current = null;
      deepFpAbortRef.current?.abort();
      deepFpAbortRef.current = null;
      scoutAbortRef.current?.abort();
      scoutAbortRef.current = null;

      activeRunIdRef.current += 1;
      const runId = activeRunIdRef.current;

      setLoading(false);
      setLoadingStage('');
      setError(null);
      setSfScanning(false);
      setSfProgress(null);
      setSfScan(null);
      setSfError(null);
      setDeepFpScanning(false);
      setDeepFpProgress(null);
      setDeepFpScan(null);
      setDeepFpError(null);
      setSelectedDeepAuditIdx(0);
      setAiAnalysis(null);
      setAiLoading(false);
      setAiError(null);
      setAiModelUsed(null);
      setAvatarFailed(false);
      setReviewingGame(null);

      setQuery(dossierReport.profile.displayUsername || dossierReport.profile.username);
      setReport(dossierReport);
      setOpenedFromTournament(true);
      lastRouteUsernameRef.current = (
        dossierReport.profile.displayUsername || dossierReport.profile.username
      ).toLowerCase();
      onUsernameChange?.(dossierReport.profile.displayUsername || dossierReport.profile.username);

      const availableModes = (['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]).filter(
        (tc) => Boolean(dossierReport.last30Days.trendsByTimeClass[tc])
      );
      if (
        dossierReport.last30Days.primaryTimeClass &&
        dossierReport.last30Days.trendsByTimeClass[dossierReport.last30Days.primaryTimeClass]
      ) {
        setSelectedTrendMode(dossierReport.last30Days.primaryTimeClass);
      } else if (availableModes.length > 0) {
        setSelectedTrendMode(availableModes[0]);
      }

      setGameFilterMode('all');
      setGameFilterOutcome('all');
      setGameSearchText('');
      setVisibleGamesCount(15);
      setScoutingMode('single');
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (geminiApiKey.trim()) {
        void runGeminiAnalysis(dossierReport, runId, null);
      }
    },
    [geminiApiKey, runGeminiAnalysis]
  );

  useEffect(() => {
    const clean = initialUsername?.trim() || null;
    if (!clean) return;
    if (lastRouteUsernameRef.current === clean.toLowerCase()) return;
    lastRouteUsernameRef.current = clean.toLowerCase();
    setScoutingMode('single');
    void handleScout(clean);
  }, [initialUsername, handleScout]);

  const accountStatus = useMemo(
    () => (report ? classifyChessComAccountStatus(report.profile.status) : null),
    [report]
  );

  const isReviewingGame = Boolean(report && reviewingGame);

  return (
    <>
      {isReviewingGame && report && reviewingGame && (
        <GameReviewView
          game={reviewingGame}
          scoutedDisplayUsername={report.profile.displayUsername}
          boardTheme={boardTheme}
          engineReady={engineReady}
          activeEngineLabel={activeEngineLabel}
          geminiApiKey={geminiApiKey}
          geminiModel={geminiModel}
          onBack={() => setReviewingGame(null)}
          onOpenSettings={onOpenSettings}
          onReviewCompleted={handleReviewCompleted}
          onChessComAccuracyFound={handleChessComAccuracyDiscovered}
          onCreateMotionEdit={onCreateMotionEdit}
        />
      )}

      <div className={isReviewingGame ? 'hidden' : 'space-y-5 print-report'}>
        {/* Mode Switcher Bar: Single Scouting | Mode Turnamen (Hidden in Print) */}
        <div className="no-print ui-surface border rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
              <Radar className="w-3.5 h-3.5" />
              Scouting Lawan Chess.com
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Pilih analisis mendalam 1 akun (Single Scouting) atau screening massal daftar peserta (Mode Turnamen).
            </p>
          </div>
          <div
            role="tablist"
            aria-label="Mode Scouting"
            className="inline-flex rounded-xl ui-surface-deep border border-slate-800 p-1 self-start sm:self-auto shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={scoutingMode === 'single'}
              onClick={() => setScoutingMode('single')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                scoutingMode === 'single'
                  ? 'btn-accent'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Radar className="w-3.5 h-3.5" />
              Single Scouting
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={scoutingMode === 'tournament'}
              onClick={() => setScoutingMode('tournament')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                scoutingMode === 'tournament'
                  ? 'btn-accent'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Mode Turnamen
            </button>
          </div>
        </div>

        {/* Tournament Batch Scouting (kept mounted so Buka Dossier preserves batch state) */}
        <div className={scoutingMode === 'tournament' ? 'space-y-5' : 'hidden'}>
          <TournamentBatchScoutingView
            onOpenDossier={handleOpenTournamentDossier}
            onOpenSettings={onOpenSettings}
          />
        </div>

        {/* Single Scouting Content */}
        <div className={scoutingMode === 'single' ? 'space-y-5 print-single-pad' : 'hidden'}>
          {openedFromTournament && report && (
            <div className="no-print rounded-xl bg-accent-soft border border-accent px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-100">
                Dossier <strong className="font-mono text-white">{report.profile.displayUsername}</strong> dibuka dari <strong>Mode Turnamen</strong> (hasil antrean tetap tersimpan).
              </span>
              <button
                type="button"
                onClick={() => setScoutingMode('tournament')}
                className="px-3 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-accent text-accent-light font-bold inline-flex items-center gap-1.5"
              >
                <Users className="w-3.5 h-3.5" />
                Kembali ke Mode Turnamen
              </button>
            </div>
          )}

          {/* Search Hero Panel (Hidden in Print) */}
          <div className="no-print ui-surface border rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
              <Radar className="w-3.5 h-3.5" />
              Single Scouting · Dossier Mendalam
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
              Identifikasi Profil, Tren 150 Game, Repertoar, Kelemahan &amp; VS Cloning
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Masukkan username atau tautan profil Chess.com untuk mengekstrak data objektif dari PubAPI, analisis deterministik, dan laporan persiapan AI Gemini.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleScout();
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Contoh: https://www.chess.com/member/thegreattomo atau TheGreatTomo"
              disabled={loading}
              className="w-full rounded-xl ui-surface-deep border border-slate-700 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-accent focus:outline-none disabled:opacity-60"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-5 py-2.5 rounded-xl btn-accent text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-45 shrink-0"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Memindai...
              </>
            ) : (
              <>
                <Radar className="w-4 h-4" />
                Scout Akun
              </>
            )}
          </button>
        </form>

        {/* Quick Examples & Recent History */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Coba cepat:</span>
          {EXAMPLE_ACCOUNTS.map((name) => (
            <button
              key={name}
              type="button"
              disabled={loading}
              onClick={() => void handleScout(name)}
              className="px-2.5 py-1 rounded-lg ui-surface-deep border border-slate-800 hover:border-accent text-slate-300 hover:text-white font-mono transition-colors disabled:opacity-50"
            >
              {name}
            </button>
          ))}
          {recentUsers.filter((u) => !EXAMPLE_ACCOUNTS.some((e) => e.toLowerCase() === u.toLowerCase())).length >
            0 && (
            <>
              <span className="text-slate-700">|</span>
              <span className="text-slate-500 font-medium">Terakhir:</span>
              {recentUsers
                .filter((u) => !EXAMPLE_ACCOUNTS.some((e) => e.toLowerCase() === u.toLowerCase()))
                .slice(0, 4)
                .map((u) => (
                  <button
                    key={u}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleScout(u)}
                    className="px-2.5 py-1 rounded-lg bg-accent-soft border border-accent text-accent-light hover:text-white font-mono transition-colors disabled:opacity-50"
                  >
                    {u}
                  </button>
                ))}
            </>
          )}
        </div>

        {/* Loading Stage Bar */}
        {loading && (
          <div className="rounded-xl bg-accent-soft border border-accent px-4 py-3 flex items-center gap-3 text-xs text-slate-100">
            <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
            <span>{loadingStage || 'Mengambil data dari Chess.com...'}</span>
          </div>
        )}

        {/* Error Box */}
        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Empty State before first search */}
      {!report && !loading && (
        <div className="no-print ui-surface border rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-accent-soft border border-accent mx-auto flex items-center justify-center text-accent">
            <Target className="w-6 h-6" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-white">Siap Memetakan Lawan dari Chess.com</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Tempel tautan seperti <code className="text-accent-light">https://www.chess.com/member/thegreattomo</code> atau langsung ketik username-nya. Sistem akan menganalisis rating, liga, umur akun, tren 30 hari, opening favorit Putih/Hitam, pola kelemahan, lalu merangkumnya dengan Gemini API dan siap diekspor ke PDF atau Markdown.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 max-w-2xl mx-auto pt-2 text-left text-xs">
            <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
              <div className="font-bold text-slate-200 mb-1">1. Data Deterministik</div>
              <p className="text-slate-400">
                Langsung dari PubAPI Chess.com tanpa backend, dilengkapi cache 15 menit agar aman dari rate limit.
              </p>
            </div>
            <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
              <div className="font-bold text-slate-200 mb-1">2. AI Anti-Halusinasi</div>
              <p className="text-slate-400">
                Gemini hanya merangkum angka terverifikasi dan hasil scan Stockfish WASM opsional.
              </p>
            </div>
            <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
              <div className="font-bold text-slate-200 mb-1">3. Ekspor Dossier</div>
              <p className="text-slate-400">
                Unduh laporan lengkap berformat Markdown (.md) atau cetak langsung sebagai PDF bersih.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* FULL SCOUTING REPORT DASHBOARD                                    */}
      {/* ================================================================= */}
      {report && (
        <div className="space-y-5">
          {/* Print-only Header Banner */}
          <div className="hidden print-only border-b-2 border-slate-900 pb-2 mb-4">
            <div className="text-xs uppercase tracking-wider text-slate-600 font-bold">
              Karsa Catur · Laporan Scouting Chess.com
            </div>
            <div className="text-xl font-extrabold text-slate-950">
              {report.profile.title ? `[${report.profile.title}] ` : ''}
              {report.profile.displayUsername}
            </div>
            {accountStatus?.isClosedOrBanned && (
              <div
                className={`mt-1 inline-block text-xs font-bold px-2 py-0.5 rounded border ${
                  accountStatus.severity === 'danger'
                    ? 'text-rose-200 border-rose-500/60 bg-rose-500/10'
                    : 'text-amber-200 border-amber-500/60 bg-amber-500/10'
                }`}
              >
                {accountStatus.title} ({accountStatus.rawStatus})
              </div>
            )}
            <div className="text-xs text-slate-600">
              {report.profile.profileUrl} · Diambil:{' '}
              {new Date(report.fetchedAtIso).toLocaleString('id-ID')}
            </div>
          </div>

          {/* Export & Refresh Action Bar (Hidden in Print) */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2.5 px-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg ui-surface border text-slate-300">
                <Clock className="w-3.5 h-3.5 text-accent" />
                {report.fromCache ? 'Dari cache lokal (maks 15 mnt)' : 'Data terbaru dari Chess.com'}
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleScout(report.profile.username, true)}
                className="px-2.5 py-1 rounded-lg ui-surface hover:border-accent border text-slate-300 hover:text-white inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Muat Ulang
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMarkdown()}
                className="px-3 py-1.5 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
              >
                {copiedMd ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Salin MD
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleDownloadMarkdown}
                className="px-3 py-1.5 rounded-xl ui-surface hover:border-accent border text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-accent" />
                Unduh .md
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="px-3.5 py-1.5 rounded-xl btn-accent text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Ekspor PDF
              </button>
            </div>
          </div>

          {/* 1. PROFILE BANNER CARD */}
          <div
            className={`ui-surface border rounded-2xl p-5 print-card ${
              accountStatus?.isClosedOrBanned
                ? accountStatus.severity === 'danger'
                  ? 'border-rose-500/45'
                  : 'border-amber-500/45'
                : ''
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                {report.profile.avatar && !avatarFailed ? (
                  <img
                    src={report.profile.avatar}
                    alt={report.profile.displayUsername}
                    onError={() => setAvatarFailed(true)}
                    className="w-16 h-16 rounded-2xl object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-2xl ui-brand-badge flex items-center justify-center text-white text-xl font-extrabold shrink-0">
                    {report.profile.displayUsername.slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    {report.profile.title && (
                      <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-xs font-extrabold tracking-wide">
                        {report.profile.title}
                      </span>
                    )}
                    <h2 className="text-xl font-extrabold text-white truncate">
                      {report.profile.displayUsername}
                    </h2>
                    {accountStatus?.isClosedOrBanned && (
                      <span
                        data-account-status-badge={accountStatus.kind}
                        className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border ${
                          accountStatus.severity === 'danger'
                            ? 'bg-rose-500/20 border-rose-500/60 text-rose-200'
                            : 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                        }`}
                      >
                        {accountStatus.severity === 'danger' ? (
                          <Ban className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {accountStatus.badgeLabel}
                      </span>
                    )}
                    {report.profile.countryCode && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md ui-surface-deep border border-slate-700 text-slate-300">
                        <Globe2 className="w-3 h-3 text-accent" />
                        {report.profile.countryCode}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        report.profile.league
                          ? LEAGUE_BADGE_STYLES[report.profile.league] ??
                            'bg-accent-soft border-accent text-accent-light'
                          : 'bg-slate-800 border-slate-700 text-slate-400'
                      }`}
                    >
                      <Trophy className="w-3 h-3" />
                      {report.profile.league ? `Liga ${report.profile.league}` : 'Tanpa Liga Aktif'}
                    </span>
                  </div>

                  {report.profile.name && (
                    <div className="text-xs text-slate-300 font-medium">{report.profile.name}</div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-accent" />
                      Umur akun: <strong className="text-slate-200">{report.profile.accountAgeLabel}</strong>{' '}
                      (sejak {formatDateShort(report.profile.joinedUnix)})
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" />
                      {report.profile.followers.toLocaleString('id-ID')} pengikut
                    </span>
                    {report.profile.lastOnlineUnix && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Aktif: {formatDateTimeShort(report.profile.lastOnlineUnix)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="no-print flex items-center gap-2 shrink-0">
                <a
                  href={report.profile.profileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                >
                  Buka di Chess.com
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {accountStatus?.isClosedOrBanned && (
              <div
                data-account-status-banner={accountStatus.kind}
                role="alert"
                className={`mt-4 rounded-xl border px-4 py-3 flex items-start gap-3 ${
                  accountStatus.severity === 'danger'
                    ? 'bg-rose-500/15 border-rose-500/45 text-rose-100'
                    : 'bg-amber-500/15 border-amber-500/45 text-amber-100'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                    accountStatus.severity === 'danger'
                      ? 'bg-rose-500/25 text-rose-300'
                      : 'bg-amber-500/25 text-amber-300'
                  }`}
                >
                  {accountStatus.severity === 'danger' ? (
                    <ShieldAlert className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-xs sm:text-sm font-extrabold ${
                        accountStatus.severity === 'danger' ? 'text-rose-200' : 'text-amber-200'
                      }`}
                    >
                      {accountStatus.title}
                    </span>
                    <code
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                        accountStatus.severity === 'danger'
                          ? 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                          : 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                      }`}
                    >
                      {accountStatus.rawStatus}
                    </code>
                  </div>
                  <p className="text-xs text-slate-200/90 leading-relaxed">
                    {accountStatus.description}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 2. ALL-TIME RATING CARDS */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {(['rapid', 'blitz', 'bullet', 'daily'] as ChessComTimeClass[]).map((tc) => {
              const st = report.allTimeStats[tc];
              const tr = report.last30Days.trendsByTimeClass[tc];
              return (
                <div key={tc} className="ui-surface border rounded-2xl p-3.5 space-y-2 print-card">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {TIME_CLASS_LABELS[tc]}
                    </span>
                    {tr && (
                      <span
                        className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                          tr.ratingDelta >= 0
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        Tren: {tr.ratingDelta >= 0 ? `+${tr.ratingDelta}` : tr.ratingDelta}
                      </span>
                    )}
                  </div>

                  {st ? (
                    <>
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-2xl font-extrabold font-mono text-white">
                          {st.currentRating}
                        </span>
                        {st.bestRating && (
                          <span className="text-[11px] font-mono text-slate-400">
                            Puncak {st.bestRating}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">
                        <span className="text-emerald-300">{st.win}M</span> ·{' '}
                        <span className="text-amber-300">{st.draw}S</span> ·{' '}
                        <span className="text-rose-300">{st.loss}K</span> ({st.winRate}% WR)
                      </div>
                    </>
                  ) : (
                    <div className="py-2 text-xs text-slate-500">Belum ada rating</div>
                  )}
                </div>
              );
            })}

            {/* Tactics / Puzzle Card */}
            <div className="ui-surface border rounded-2xl p-3.5 space-y-2 col-span-2 lg:col-span-1 print-card">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-amber-400" />
                Taktik / Puzzle
              </div>
              <div className="text-2xl font-extrabold font-mono text-white">
                {report.tacticsHighest ?? '-'}
              </div>
              <div className="text-[11px] text-slate-400">
                {report.puzzleRushBest
                  ? `Puzzle Rush terbaik: ${report.puzzleRushBest}`
                  : 'Rating taktik tertinggi'}
              </div>
            </div>
          </div>

          {/* 2B. VS CLONING ARENA CARD (PLAY AGAINST SCOUTED PLAYER'S CLONE) */}
          {report.cloningProfile && onStartVsCloning && (
            <div
              data-vs-cloning-card="true"
              className="no-print ui-surface border border-cyan-500/45 rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-400/45 text-cyan-200">
                      <Swords className="w-3.5 h-3.5" />
                      VS Cloning
                    </span>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md ui-surface-deep border border-slate-700 text-slate-200">
                      Target ~{report.cloningProfile.targetElo} Elo
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                      {report.cloningProfile.style.archetypeLabel}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                        report.cloningProfile.dataConfidence === 'high'
                          ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                          : report.cloningProfile.dataConfidence === 'medium'
                          ? 'bg-amber-500/12 border-amber-500/35 text-amber-200'
                          : 'bg-rose-500/12 border-rose-500/35 text-rose-200'
                      }`}
                    >
                      {report.cloningProfile.dataConfidence === 'high'
                        ? `Data Kuat (${report.cloningProfile.sampleGames} game)`
                        : report.cloningProfile.dataConfidence === 'medium'
                        ? `Data Cukup (${report.cloningProfile.sampleGames} game)`
                        : `Data Terbatas (${report.cloningProfile.sampleGames} game)`}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-white">
                    Latih Tanding Melawan Imitasi Gaya Main {report.cloningProfile.displayUsername}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
                    Pembukaan mengikuti pohon repertoar PGN asli ({report.cloningProfile.bookPositionCount}{' '}
                    posisi terindeks dari {report.cloningProfile.sampleGames} game terbaru). Di luar buku,
                    Stockfish MultiPV memilih langkah sesuai gaya main, agresivitas, kecenderungan tukar buah,
                    dan profil kekuatan Elo pemain ini.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div className="inline-flex rounded-xl ui-surface-deep border border-slate-800 p-1 text-xs">
                    {(
                      [
                        ['w', 'Putih'],
                        ['b', 'Hitam'],
                        ['random', 'Acak'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setCloningColorChoice(val)}
                        className={`px-2.5 py-1.5 rounded-lg font-semibold transition-colors ${
                          cloningColorChoice === val
                            ? 'btn-accent text-white shadow'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-start-vs-cloning="true"
                    disabled={!engineReady}
                    onClick={() => {
                      const chosen: PieceColor =
                        cloningColorChoice === 'random'
                          ? Math.random() < 0.5
                            ? 'w'
                            : 'b'
                          : cloningColorChoice;
                      onStartVsCloning(report.cloningProfile!, chosen);
                    }}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow transition-colors"
                  >
                    <Swords className="w-4 h-4" />
                    Mulai VS Cloning
                  </button>
                </div>
              </div>

              {/* Extracted Style Gauges */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    ['Agresivitas', report.cloningProfile.style.aggression, 'bg-rose-500'],
                    ['Tukar Buah', report.cloningProfile.style.tradeTendency, 'bg-sky-400'],
                    ['Ketajaman Taktis', report.cloningProfile.style.tacticalSharpness, 'bg-amber-400'],
                    ['Ketahanan Endgame', report.cloningProfile.style.endgameStrength, 'bg-emerald-400'],
                  ] as const
                ).map(([label, value, barColor]) => (
                  <div key={label} className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">{label}</span>
                      <span className="font-mono font-bold text-slate-100">{value}/100</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${value}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Trait Pills */}
              {report.cloningProfile.style.traitTags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-slate-500 mr-1">Ciri terdeteksi:</span>
                  {report.cloningProfile.style.traitTags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 rounded-full ui-surface-deep border border-slate-700 text-slate-200 font-medium"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2B. FAIR-PLAY STATISTICAL ANOMALY SCREENING */}
          {report.fairPlay && (() => {
            const fp = report.fairPlay;
            const levelTone =
              fp.level === 'official_ban' || fp.level === 'high'
                ? {
                    border: 'border-rose-500/45',
                    badge: 'bg-rose-500/20 border-rose-500/50 text-rose-200',
                    bar: 'bg-rose-500',
                    scoreText: 'text-rose-300',
                    iconBox: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
                  }
                : fp.level === 'moderate'
                ? {
                    border: 'border-amber-500/45',
                    badge: 'bg-amber-500/20 border-amber-500/50 text-amber-200',
                    bar: 'bg-amber-400',
                    scoreText: 'text-amber-300',
                    iconBox: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
                  }
                : fp.level === 'watch'
                ? {
                    border: 'border-sky-500/40',
                    badge: 'bg-sky-500/20 border-sky-500/45 text-sky-200',
                    bar: 'bg-sky-400',
                    scoreText: 'text-sky-300',
                    iconBox: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
                  }
                : fp.level === 'normal'
                ? {
                    border: 'border-emerald-500/35',
                    badge: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200',
                    bar: 'bg-emerald-400',
                    scoreText: 'text-emerald-300',
                    iconBox: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300',
                  }
                : {
                    border: 'border-slate-700',
                    badge: 'bg-slate-800 border-slate-600 text-slate-300',
                    bar: 'bg-slate-500',
                    scoreText: 'text-slate-300',
                    iconBox: 'bg-slate-800 border-slate-700 text-slate-300',
                  };

            return (
              <div
                data-fairplay-panel="true"
                data-fairplay-level={fp.level}
                className={`ui-surface border ${levelTone.border} rounded-2xl p-5 space-y-4 print-card`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${levelTone.iconBox}`}
                    >
                      {fp.level === 'normal' ? (
                        <ShieldCheck className="w-5 h-5" />
                      ) : fp.level === 'official_ban' || fp.level === 'high' ? (
                        <ShieldAlert className="w-5 h-5" />
                      ) : (
                        <AlertTriangle className="w-5 h-5" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-extrabold text-white">
                          Screening Indeks Anomali Fair Play
                        </h3>
                        <span
                          data-fairplay-badge="true"
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${levelTone.badge}`}
                        >
                          {fp.levelLabel}
                        </span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full ui-surface-deep border border-slate-700 text-slate-300">
                          {fp.confidenceLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed max-w-2xl">
                        {fp.headlineSummary}
                      </p>
                    </div>
                  </div>

                  {/* Score Gauge Readout */}
                  <div className="rounded-xl ui-surface-deep border border-slate-800 px-4 py-2.5 min-w-[155px] shrink-0 text-right space-y-1">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Indeks Anomali
                    </div>
                    <div
                      data-fairplay-score="true"
                      className={`text-2xl font-black font-mono leading-none ${levelTone.scoreText}`}
                    >
                      {fp.anomalyIndex !== null ? `${fp.anomalyIndex}` : '-'}
                      <span className="text-xs font-semibold text-slate-400">/100</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden mt-1.5">
                      <div
                        className={`h-full rounded-full transition-all ${levelTone.bar}`}
                        style={{ width: `${fp.anomalyIndex ?? 0}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Sample Transparency Strip */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400 rounded-xl ui-surface-deep border border-slate-800/90 px-3.5 py-2">
                  <span>
                    Sampel: <strong className="text-slate-200">{fp.sampleSummary.statsGamesAnalyzed}</strong> game
                  </span>
                  <span>
                    Partai panjang (&gt;=20 langkah):{' '}
                    <strong className="text-slate-200">{fp.sampleSummary.longGamesAnalyzed}</strong>
                  </span>
                  <span>
                    Bertimestamp <code>[%clk]</code>:{' '}
                    <strong className="text-slate-200">{fp.sampleSummary.clockGamesAnalyzed}</strong>
                  </span>
                  <span>
                    Posisi rekap paksa:{' '}
                    <strong className="text-slate-200">{fp.sampleSummary.recaptureMovesAnalyzed}</strong>
                  </span>
                  <span>
                    Berakurasi:{' '}
                    <strong className="text-slate-200">{fp.sampleSummary.accuracyGamesAnalyzed}</strong>
                  </span>
                  <span>
                    Partai turnamen:{' '}
                    <strong className="text-slate-200">{fp.sampleSummary.tournamentGamesCount}</strong>
                  </span>
                </div>

                {/* Individual Transparent Signals Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {fp.signals.map((sig) => {
                    const sigBar =
                      sig.status === 'critical'
                        ? 'bg-rose-500'
                        : sig.status === 'elevated'
                        ? 'bg-amber-400'
                        : sig.status === 'watch'
                        ? 'bg-sky-400'
                        : sig.status === 'normal'
                        ? 'bg-emerald-400'
                        : 'bg-slate-600';
                    const sigText =
                      sig.status === 'critical'
                        ? 'text-rose-300'
                        : sig.status === 'elevated'
                        ? 'text-amber-300'
                        : sig.status === 'watch'
                        ? 'text-sky-300'
                        : sig.status === 'normal'
                        ? 'text-emerald-300'
                        : 'text-slate-400';

                    return (
                      <div
                        key={sig.id}
                        className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white">{sig.label}</div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              {sig.metricText}
                            </div>
                          </div>
                          <span className={`text-xs font-mono font-bold shrink-0 ${sigText}`}>
                            {sig.status === 'unavailable' ? 'N/A' : `${sig.score}/100`}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${sigBar}`}
                            style={{ width: `${sig.status === 'unavailable' ? 0 : sig.score}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {sig.explanation}
                        </p>
                        {sig.alternativeNote && (
                          <p className="text-[10px] text-amber-200/80 italic leading-snug">
                            Catatan: {sig.alternativeNote}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Flagged Games with 1-Click Local Stockfish Review */}
                {fp.flaggedGames.length > 0 && (
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <PlayCircle className="w-4 h-4 text-accent" />
                      Partai Paling Anomal untuk Ditinjau Manual ({fp.flaggedGames.length})
                    </div>
                    <div className="space-y-2">
                      {fp.flaggedGames.map((fg) => (
                        <div
                          key={fg.gameId}
                          className="rounded-xl ui-surface-deep border border-slate-800 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 uppercase">
                                {TIME_CLASS_LABELS[fg.timeClass]}
                              </span>
                              <span className="font-bold text-white">
                                vs {fg.opponentUsername} ({fg.opponentRating})
                              </span>
                              <span className="text-slate-400 font-mono text-[11px]">
                                {fg.moveCount} langkah · {formatDateShort(fg.endTimeUnix)}
                              </span>
                              {fg.isTournament && (
                                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-200">
                                  Turnamen
                                </span>
                              )}
                              {fg.playerAccuracy !== null && (
                                <span className="font-mono text-[11px] font-bold text-cyan-300">
                                  Akurasi {fg.playerAccuracy}%
                                  {fg.opponentAccuracy !== null && fg.opponentAccuracy !== undefined
                                    ? ` (lawan ${fg.opponentAccuracy}%)`
                                    : ''}
                                </span>
                              )}
                              {fg.middlegameClockCv !== null && (
                                <span className="font-mono text-[11px] text-amber-300">
                                  CV {fg.middlegameClockCv} ({fg.middlegameMedianSec}s)
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-300 leading-snug">
                              {fg.reasons.join(' · ')}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleOpenGameReviewById(fg.gameId)}
                            className="no-print px-3 py-1.5 rounded-lg btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            Review Partai
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* On-Demand Deep Fair-Play Stockfish Audit (Upgrade #4) */}
                <div className="rounded-xl ui-surface-deep border border-cyan-500/30 p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="text-xs font-extrabold text-white inline-flex items-center gap-1.5">
                        <Cpu className="w-4 h-4 text-cyan-400" />
                        Deep Fair-Play Scan (Stockfish MultiPV 2 · D12)
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug">
                        Menguji hingga 4 partai teratas untuk mendeteksi kecocokan langkah kritis
                        non-rekap (gap &gt;= 1.5 pion), lonjakan akurasi saat tertinggal (<em>comeback shift</em>),
                        serta grafik waktu berpikir vs kehilangan centipawn.
                      </p>
                    </div>

                    <div className="no-print shrink-0">
                      {deepFpScanning ? (
                        <button
                          type="button"
                          onClick={handleCancelDeepFairPlayScan}
                          className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/45 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Square className="w-3.5 h-3.5" />
                          Hentikan Scan
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-deep-fairplay-btn="true"
                          disabled={!engineReady || fp.sampleSummary.longGamesAnalyzed === 0}
                          onClick={() => void handleStartDeepFairPlayScan()}
                          className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow transition-colors"
                        >
                          <Cpu className="w-3.5 h-3.5" />
                          {deepFpScan ? 'Jalankan Ulang Deep Scan' : 'Jalankan Deep Fair-Play Scan'}
                        </button>
                      )}
                    </div>
                  </div>

                  {deepFpScanning && deepFpProgress && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono text-cyan-200">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          {deepFpProgress.statusMessage}
                        </span>
                        <span className="shrink-0 ml-2">
                          {deepFpProgress.movesDoneInGame}/{deepFpProgress.totalMovesInGame}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-cyan-400 transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                ((deepFpProgress.gameIndex +
                                  deepFpProgress.movesDoneInGame /
                                    Math.max(1, deepFpProgress.totalMovesInGame)) /
                                  Math.max(1, deepFpProgress.totalGames)) *
                                  100
                              )
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {deepFpError && !deepFpScanning && (
                    <div className="text-xs text-rose-300 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{deepFpError}</span>
                    </div>
                  )}

                  {deepFpScan && !deepFpScanning && (
                    <div data-deep-fairplay-result="true" className="space-y-3 pt-1 border-t border-slate-800">
                      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
                        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Skor Anomali Engine</div>
                          <div
                            className={`text-base font-black font-mono mt-0.5 ${
                              deepFpScan.deepLevel === 'high'
                                ? 'text-rose-300'
                                : deepFpScan.deepLevel === 'moderate'
                                ? 'text-amber-300'
                                : deepFpScan.deepLevel === 'watch'
                                ? 'text-sky-300'
                                : 'text-emerald-300'
                            }`}
                          >
                            {deepFpScan.deepAnomalyScore}/100
                          </div>
                          <div className="text-[10px] text-slate-400">{deepFpScan.deepLevelLabel}</div>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">ACPL (Non-Buku)</div>
                          <div className="text-base font-black font-mono text-white mt-0.5">
                            {deepFpScan.overallAcpl} cp
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {deepFpScan.totalMovesAnalyzed} langkah · {deepFpScan.gamesScanned} partai
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Top-1 / Top-2 Match</div>
                          <div className="text-base font-black font-mono text-cyan-300 mt-0.5">
                            {deepFpScan.overallTop1Rate}% / {deepFpScan.overallTop2Rate}%
                          </div>
                          <div className="text-[10px] text-slate-400">Semua langkah non-buku</div>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Posisi Kritis Top-1</div>
                          <div className="text-base font-black font-mono text-amber-300 mt-0.5">
                            {deepFpScan.criticalTop1Rate !== null
                              ? `${deepFpScan.criticalTop1Rate}%`
                              : 'N/A'}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {deepFpScan.criticalMovesTotal} posisi (gap &gt;=1.5)
                          </div>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2.5">
                          <div className="text-[10px] text-slate-400">Comeback &amp; Jeda Kritis</div>
                          <div className="text-base font-black font-mono text-rose-300 mt-0.5">
                            {deepFpScan.comebackShiftGamesCount}x / {deepFpScan.pauseSpikeHitsTotal}x
                          </div>
                          <div className="text-[10px] text-slate-400">Shift / Jeda &gt;=10s</div>
                        </div>
                      </div>

                      <p className="text-xs text-slate-200 leading-relaxed">
                        {deepFpScan.summaryText}
                      </p>

                      {deepFpScan.gameAudits.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {deepFpScan.gameAudits.map((aud, idx) => (
                              <button
                                key={aud.gameId}
                                type="button"
                                onClick={() => setSelectedDeepAuditIdx(idx)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition-colors ${
                                  selectedDeepAuditIdx === idx
                                    ? 'btn-accent-soft border-accent'
                                    : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                                }`}
                              >
                                #{idx + 1} vs {aud.opponentUsername} (ACPL {aud.acpl})
                              </button>
                            ))}
                          </div>

                          {deepFpScan.gameAudits[selectedDeepAuditIdx] && (
                            <ThinkVsCpScatterChart
                              audit={deepFpScan.gameAudits[selectedDeepAuditIdx]}
                            />
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Honest Disclaimer Footer */}
                <div className="rounded-xl bg-slate-950/60 border border-slate-800/90 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-slate-400 leading-relaxed">
                  <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>{fp.disclaimer}</span>
                </div>
              </div>
            );
          })()}

          {/* 3. AI SCOUTING BRIEF (GEMINI API + DETERMINISTIC FALLBACK) */}
          <div className="ui-surface border border-accent rounded-2xl p-5 space-y-3.5 print-card">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-accent-soft border border-accent flex items-center justify-center text-accent">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white">
                    Analisis Pelatih AI Scouting
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {aiAnalysis && aiModelUsed
                      ? `Disusun oleh ${MODEL_LABELS[aiModelUsed]} berdasarkan data terverifikasi Chess.com${
                          sfScan ? ' + Stockfish WASM' : ''
                        }`
                      : geminiApiKey.trim()
                      ? `Menggunakan ${MODEL_LABELS[geminiModel]} (tercatat otomatis di pelacak token)`
                      : 'Ringkasan deterministik aktif (pasang API Key Gemini untuk analisis strategis AI)'}
                  </p>
                </div>
              </div>

              <div className="no-print flex items-center gap-2">
                {geminiApiKey.trim() ? (
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void runGeminiAnalysis(report, activeRunIdRef.current, sfScan)}
                    className="px-3 py-1.5 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
                    {aiAnalysis ? 'Analisis Ulang AI' : 'Jalankan Analisis AI'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="px-3 py-1.5 rounded-xl btn-accent text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Pasang API Key Gemini
                  </button>
                )}
              </div>
            </div>

            {aiLoading && (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-4 flex items-center gap-3 text-xs text-slate-300">
                <Loader2 className="w-4 h-4 animate-spin text-accent shrink-0" />
                <span>
                  {MODEL_LABELS[geminiModel]} sedang menyusun laporan scouting dari data statistik terverifikasi...
                </span>
              </div>
            )}

            {aiError && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{aiError}</span>
              </div>
            )}

            {!aiLoading && aiAnalysis ? (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-4">
                <SafeMarkdownReport content={aiAnalysis} />
              </div>
            ) : (
              !aiLoading && (
                <div className="rounded-xl ui-surface-deep border border-slate-800 p-4 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Ringkasan Deterministik
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {report.deterministicBrief}
                  </p>
                </div>
              )
            )}
          </div>

          {/* 4. LAST 150 GAMES ACTIVITY, RATING TREND & BEHAVIOR METRICS */}
          <div className="ui-surface border rounded-2xl p-5 space-y-4 print-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Performa & Tren {report.last30Days.statsSampleCap ?? 150} Game Terakhir
                </h3>
                <p className="text-xs text-slate-400">
                  Sampel statistik: {report.last30Days.totalGames} partai standar terbaru
                  {report.last30Days.statsDateStartUnix && report.last30Days.statsDateEndUnix
                    ? ` (${formatDateShort(report.last30Days.statsDateStartUnix)} – ${formatDateShort(
                        report.last30Days.statsDateEndUnix
                      )})`
                    : ''}
                  {report.last30Days.excludedVariantGames > 0
                    ? ` · ${report.last30Days.excludedVariantGames} varian non-standar dikecualikan`
                    : ''}
                </p>
              </div>

              {availableTrendModes.length > 0 && (
                <div className="no-print inline-flex rounded-xl ui-surface-deep border border-slate-800 p-1 gap-1">
                  {availableTrendModes.map((tc) => {
                    const tr = report.last30Days.trendsByTimeClass[tc]!;
                    return (
                      <button
                        key={tc}
                        type="button"
                        onClick={() => setSelectedTrendMode(tc)}
                        className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          selectedTrendMode === tc
                            ? 'btn-accent shadow'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {TIME_CLASS_LABELS[tc]}{' '}
                        <span className="font-mono opacity-80">({tr.gamesCount})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {report.last30Days.totalGames === 0 ? (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-6 text-center text-xs text-slate-400">
                Tidak ada partai standar yang ditemukan pada arsip terbaru untuk akun ini.
              </div>
            ) : (
              <>
                {/* Sample KPI Strip */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">
                      Rekor ({report.last30Days.totalGames} Game)
                    </div>
                    <div className="text-lg font-extrabold font-mono text-white mt-0.5">
                      {report.last30Days.winRate}% WR
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      <span className="text-emerald-300">{report.last30Days.wins}M</span> ·{' '}
                      <span className="text-amber-300">{report.last30Days.draws}S</span> ·{' '}
                      <span className="text-rose-300">{report.last30Days.losses}K</span>
                    </div>
                  </div>

                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Putih vs Hitam</div>
                    <div className="text-lg font-extrabold font-mono text-white mt-0.5">
                      {report.last30Days.whiteStats.winRate}% / {report.last30Days.blackStats.winRate}%
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Putih ({report.last30Days.whiteStats.games}) · Hitam (
                      {report.last30Days.blackStats.games})
                    </div>
                  </div>

                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">Panjang Partai Rata-Rata</div>
                    <div className="text-lg font-extrabold font-mono text-white mt-0.5">
                      {report.last30Days.avgMovesAll} langkah
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Menang {report.last30Days.avgMovesOnWin} · Kalah{' '}
                      {report.last30Days.avgMovesOnLoss}
                    </div>
                  </div>

                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3">
                    <div className="text-[11px] text-slate-400">
                      {report.last30Days.avgAccuracy !== null
                        ? (report.last30Days.localEngineAccuracyCount ?? 0) > 0
                          ? 'Rata-Rata Akurasi'
                          : 'Akurasi Chess.com'
                        : 'Streak & Tilt'}
                    </div>
                    {report.last30Days.avgAccuracy !== null ? (
                      <>
                        <div className="text-lg font-extrabold font-mono text-accent mt-0.5">
                          {report.last30Days.avgAccuracy}%
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {(report.last30Days.localEngineAccuracyCount ?? 0) > 0
                            ? `${report.last30Days.chessComAccuracyCount ?? 0} Chess.com · ${report.last30Days.localEngineAccuracyCount} lokal`
                            : `Dari ${report.last30Days.accuracySampleCount} game tereview`}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-lg font-extrabold font-mono text-white mt-0.5">
                          {report.last30Days.longestWinStreak}M / {report.last30Days.longestLossStreak}K
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Sesi tilt terdeteksi: {report.last30Days.tiltClusters}x
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Rating Trend Chart */}
                {activeTrend && (
                  <RatingTrendChart
                    key={`${report.profile.username}-${selectedTrendMode}`}
                    trend={activeTrend}
                    onReviewGame={handleOpenGameReviewById}
                  />
                )}

                {/* Termination Breakdown + Streak/Matchup Summary */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-2">
                    <div className="text-xs font-bold text-slate-200">
                      Penyebab Kekalahan ({report.last30Days.losses} kekalahan)
                    </div>
                    {report.last30Days.losses === 0 ? (
                      <p className="text-xs text-slate-500">Belum ada kekalahan dalam 30 hari terakhir.</p>
                    ) : (
                      <div className="space-y-1.5 text-xs">
                        {(
                          [
                            ['Skakmat', report.last30Days.lossBreakdown.checkmate, 'bg-rose-500'],
                            ['Menyerah', report.last30Days.lossBreakdown.resigned, 'bg-orange-400'],
                            ['Habis Waktu', report.last30Days.lossBreakdown.timeout, 'bg-amber-400'],
                            [
                              'Ditinggalkan / Lainnya',
                              report.last30Days.lossBreakdown.abandoned +
                                report.last30Days.lossBreakdown.other,
                              'bg-slate-500',
                            ],
                          ] as const
                        ).map(([label, count, barCls]) => {
                          const pct = Math.round((count / report.last30Days.losses) * 100);
                          return (
                            <div key={label} className="space-y-0.5">
                              <div className="flex justify-between text-[11px]">
                                <span className="text-slate-300">{label}</span>
                                <span className="font-mono text-slate-400">
                                  {count} ({pct}%)
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div style={{ width: `${pct}%` }} className={`h-full ${barCls}`} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-2 text-xs">
                    <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                      <Flame className="w-3.5 h-3.5 text-amber-400" />
                      Konsistensi, Matchup & Psikologi
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">Streak Menang / Kalah</div>
                        <div className="font-mono font-bold text-slate-100 mt-0.5">
                          <span className="text-emerald-300">{report.last30Days.longestWinStreak}x</span> /{' '}
                          <span className="text-rose-300">{report.last30Days.longestLossStreak}x</span>
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">Indikasi Sesi Tilt</div>
                        <div className="font-mono font-bold text-slate-100 mt-0.5">
                          {report.last30Days.tiltClusters} sesi
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">Vs Lawan &gt;= +50 Elo</div>
                        <div className="font-mono font-bold text-slate-100 mt-0.5">
                          {report.last30Days.vsHigherRated.games > 0
                            ? `${report.last30Days.vsHigherRated.winRate}% (${report.last30Days.vsHigherRated.games})`
                            : '-'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-2">
                        <div className="text-[10px] text-slate-400">Vs Lawan &lt;= -50 Elo</div>
                        <div className="font-mono font-bold text-slate-100 mt-0.5">
                          {report.last30Days.vsLowerRated.games > 0
                            ? `${report.last30Days.vsLowerRated.winRate}% (${report.last30Days.vsLowerRated.games})`
                            : '-'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 5. WEAKNESS DETECTOR + OPTIONAL STOCKFISH WASM PHASE SCANNER */}
          <div className="ui-surface border rounded-2xl p-5 space-y-4 print-card">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-rose-400" />
                  Kelemahan Pemain & Celah Terdeteksi
                </h3>
                <p className="text-xs text-slate-400">
                  Dihitung deterministik dari pola kekalahan, waktu, pembukaan, dan gap rating.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {report.weaknesses.map((w) => {
                const style = severityStyles[w.severity];
                return (
                  <div
                    key={w.id}
                    className={`rounded-xl border p-3.5 space-y-2 ${style.border}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2">
                        {style.icon}
                        <h4 className="text-xs sm:text-sm font-bold text-white leading-snug">
                          {w.title}
                        </h4>
                      </div>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border shrink-0 ${style.badge}`}
                      >
                        {w.metricBadge}
                      </span>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{w.evidence}</p>
                    <div className="text-[11px] text-slate-200 bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-2 leading-relaxed">
                      <strong className="text-accent-light">Antisipasi:</strong> {w.counterTip}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Optional Stockfish WASM Deep Phase Scanner */}
            {scannableLossCount > 0 && (
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Cpu className="w-4 h-4 text-accent mt-0.5 shrink-0" />
                    <div>
                      <div className="text-xs sm:text-sm font-bold text-white">
                        Scan Fase Blunder dengan Stockfish WASM (Opsional)
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Menganalisis sampel hingga {Math.min(5, scannableLossCount)} kekalahan terakhir langsung di browser untuk melihat apakah blunder terbanyak muncul di Opening, Middlegame, atau Endgame.
                      </p>
                    </div>
                  </div>

                  <div className="no-print flex items-center gap-2">
                    {sfScanning ? (
                      <button
                        type="button"
                        onClick={handleCancelStockfishScan}
                        className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <Square className="w-3.5 h-3.5" />
                        Hentikan Scan
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!engineReady}
                        onClick={() => void handleRunStockfishScan()}
                        className="px-3.5 py-1.5 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45"
                      >
                        <Cpu className="w-3.5 h-3.5" />
                        {sfScan ? 'Scan Ulang Stockfish' : `Scan ${Math.min(5, scannableLossCount)} Kekalahan`}
                      </button>
                    )}
                  </div>
                </div>

                {sfScanning && sfProgress && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-slate-300 font-mono">
                      <span className="inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        Partai {sfProgress.gameIndex}/{sfProgress.totalGames} (vs {sfProgress.opponent}) · Langkah {sfProgress.moveIndex}/{sfProgress.totalMovesInGame}
                      </span>
                      <span>
                        {Math.round(
                          (((sfProgress.gameIndex - 1) +
                            sfProgress.moveIndex / Math.max(1, sfProgress.totalMovesInGame)) /
                            sfProgress.totalGames) *
                            100
                        )}
                        %
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-150"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (((sfProgress.gameIndex - 1) +
                                sfProgress.moveIndex / Math.max(1, sfProgress.totalMovesInGame)) /
                                sfProgress.totalGames) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {sfError && (
                  <div className="text-xs text-amber-300">{sfError}</div>
                )}

                {sfScan && (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-slate-300">
                        Selesai memindai <strong className="text-white">{sfScan.gamesScanned} partai</strong> ({sfScan.movesAnalyzed} langkah pemain) · Estimasi akurasi sampel:{' '}
                        <strong className="font-mono text-accent">{sfScan.overallAccuracy}%</strong>
                      </span>
                      {geminiApiKey.trim() && (
                        <button
                          type="button"
                          disabled={aiLoading}
                          onClick={() =>
                            void runGeminiAnalysis(report, activeRunIdRef.current, sfScan)
                          }
                          className="no-print px-3 py-1 rounded-lg btn-accent text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Sparkles className="w-3 h-3" />
                          Perbarui Analisis AI dengan Data Stockfish
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {(
                        [
                          ['opening', 'Opening'],
                          ['middlegame', 'Middlegame'],
                          ['endgame', 'Endgame'],
                        ] as const
                      ).map(([phaseKey, phaseLabel]) => {
                        const p = sfScan.byPhase[phaseKey];
                        const isWeakest = sfScan.weakestPhase === phaseKey;
                        return (
                          <div
                            key={phaseKey}
                            className={`rounded-xl border p-3 space-y-1 ${
                              isWeakest
                                ? 'border-rose-500/45 bg-rose-500/10'
                                : 'border-slate-800 bg-slate-900/60'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-white">{phaseLabel}</span>
                              {isWeakest && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-500/40">
                                  Fase Terlemah
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono text-slate-300">
                              Blunder <strong className="text-rose-300">{p.blunders}</strong> · Mistake{' '}
                              <strong className="text-orange-300">{p.mistakes}</strong> · Inacc{' '}
                              <strong className="text-yellow-300">{p.inaccuracies}</strong>
                            </div>
                            <div className="text-[10px] font-mono text-slate-400">
                              {p.moves} langkah · Avg loss: {p.avgWinProbLoss}% WinProb
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 6. FAVORITE OPENINGS (WHITE vs BLACK) */}
          {report.last30Days.totalGames > 0 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <OpeningListCard
                title="Opening Favorit sebagai Putih"
                sideLabel="Putih"
                openings={report.last30Days.whiteOpenings}
              />
              <OpeningListCard
                title="Opening Favorit sebagai Hitam"
                sideLabel="Hitam"
                openings={report.last30Days.blackOpenings}
              />
            </div>
          )}

          {/* 7. REVIEWABLE GAMES HISTORY TABLE (30 DAYS OR 150 RECENT GAMES) */}
          {report.last30Days.games.length > 0 && (
            <div className="ui-surface border rounded-2xl overflow-hidden print-card">
              <div className="px-5 py-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-accent" />
                    Riwayat Game untuk Review ({filteredGames.length})
                  </h3>
                  <p className="text-xs text-slate-400">
                    Menampilkan riwayat {report.last30Days.historySpansBeyond30Days ? 'hingga 150 game terbaru' : '30 hari / 150 game terakhir'}. Klik Review untuk membedah tiap langkah Putih & Hitam dengan Stockfish WASM.
                  </p>
                </div>

                <div className="no-print flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={gameSearchText}
                    onChange={(e) => {
                      setGameSearchText(e.target.value);
                      setVisibleGamesCount(15);
                    }}
                    placeholder="Cari lawan / opening..."
                    className="rounded-lg ui-surface-deep border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none w-44"
                  />
                  <select
                    value={gameFilterMode}
                    onChange={(e) => {
                      setGameFilterMode(e.target.value as 'all' | ChessComTimeClass);
                      setVisibleGamesCount(15);
                    }}
                    className="rounded-lg ui-surface-deep border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:border-accent focus:outline-none"
                  >
                    <option value="all">Semua Mode</option>
                    <option value="rapid">Rapid</option>
                    <option value="blitz">Blitz</option>
                    <option value="bullet">Bullet</option>
                    <option value="daily">Daily</option>
                  </select>
                  <select
                    value={gameFilterOutcome}
                    onChange={(e) => {
                      setGameFilterOutcome(e.target.value as 'all' | GameOutcome);
                      setVisibleGamesCount(15);
                    }}
                    className="rounded-lg ui-surface-deep border border-slate-700 px-2.5 py-1.5 text-xs text-slate-100 focus:border-accent focus:outline-none"
                  >
                    <option value="all">Semua Hasil</option>
                    <option value="win">Menang</option>
                    <option value="loss">Kalah</option>
                    <option value="draw">Remis</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="ui-surface-deep text-[11px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5">Tanggal</th>
                      <th className="px-3 py-2.5">Mode</th>
                      <th className="px-3 py-2.5">Lawan</th>
                      <th className="px-3 py-2.5">Hasil</th>
                      <th className="px-3 py-2.5">Pembukaan</th>
                      <th className="px-3 py-2.5 text-right">Langkah</th>
                      <th className="px-3 py-2.5 text-right">Akurasi</th>
                      <th className="px-4 py-2.5 text-right no-print">Review</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredGames.slice(0, visibleGamesCount).map((g) => (
                      <tr key={g.id} className="hover:bg-slate-800/25 transition-colors">
                        <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                          {formatDateTimeShort(g.endTimeUnix)}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 font-semibold text-[11px]">
                            {TIME_CLASS_LABELS[g.timeClass]}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              title={g.playerColor === 'w' ? 'Pemain memegang Putih' : 'Pemain memegang Hitam'}
                              className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${
                                g.playerColor === 'w'
                                  ? 'bg-slate-100 border-slate-400'
                                  : 'bg-slate-800 border-slate-500'
                              }`}
                            />
                            <span className="font-semibold text-slate-100 truncate max-w-[140px]">
                              {g.opponentUsername}
                            </span>
                            <span className="font-mono text-slate-400 text-[11px]">
                              ({g.opponentRating})
                            </span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block font-bold px-2 py-0.5 rounded-full text-[11px] border ${
                              g.outcome === 'win'
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : g.outcome === 'loss'
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                            }`}
                          >
                            {g.outcome === 'win'
                              ? 'Menang'
                              : g.outcome === 'loss'
                              ? 'Kalah'
                              : 'Remis'}
                          </span>
                          <span className="ml-1.5 text-[11px] text-slate-400">
                            {g.terminationLabel}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 max-w-[230px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] text-accent-light shrink-0">
                              {g.eco}
                            </span>
                            <span className="text-slate-200 truncate">{g.openingName}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                          {g.moveCount || '-'}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-slate-300 whitespace-nowrap">
                          {g.playerAccuracy !== null ? (
                            g.accuracySource === 'engine' ? (
                              <div
                                title={`Akurasi dari review lokal (${g.accuracyEngineLabel ?? 'Stockfish'}). Akan otomatis diganti versi Chess.com jika partai ini direview di Chess.com (klik Muat Ulang).`}
                                className="inline-flex flex-col items-end leading-tight"
                              >
                                <span className="text-accent-light font-bold">
                                  {g.playerAccuracy}%
                                </span>
                                <span className="text-[9px] px-1.5 py-0.2 rounded bg-accent-soft border border-accent text-accent-light font-semibold">
                                  {g.accuracyEngineLabel ?? 'Engine'}
                                </span>
                              </div>
                            ) : (
                              <span title="Akurasi resmi dari Chess.com">
                                {g.playerAccuracy}%
                              </span>
                            )
                          ) : (
                            '-'
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right no-print whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleOpenGameReview(g)}
                            className="px-2.5 py-1 rounded-lg btn-accent text-[11px] font-bold inline-flex items-center gap-1"
                          >
                            <PlayCircle className="w-3.5 h-3.5" />
                            Review
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredGames.length > visibleGamesCount && (
                <div className="no-print px-5 py-3 border-t border-slate-800 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleGamesCount((c) => c + 25)}
                    className="px-4 py-1.5 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200"
                  >
                    Tampilkan 25 Partai Berikutnya ({filteredGames.length - visibleGamesCount} tersisa)
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
        </div>
      </div>
    </>
  );
};
