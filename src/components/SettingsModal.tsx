import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Download,
  Eye,
  EyeOff,
  Globe2,
  HardDriveDownload,
  Key,
  Loader2,
  Palette,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  EngineVariant,
  GeminiModelId,
  GeminiUsageStats,
  SavedGameSummary,
} from '../types/chess';
import {
  DEFAULT_CHESS_COM_API_BASE,
  getChessComApiBaseUrl,
  normalizeChessComApiBaseUrl,
} from '../services/chessComScouting';
import { playChessSfx } from '../services/chessSfx';
import { testGeminiConnection } from '../services/geminiCoach';
import {
  type StockfishDownloadProgress,
  stockfishService,
} from '../services/stockfishEngine';
import {
  type AcademyProgress,
  USAGE_UPDATED_EVENT,
  buildKarsaBackupPayload,
  loadGeminiUsage,
  parseAndValidateKarsaBackup,
  resetGeminiUsage,
  restoreKarsaBackup,
} from '../utils/storage';
import { ConfirmModal } from './ConfirmModal';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  activeEngineName: string;
  engineFallbackNotice?: string | null;
  onUpdate: (next: AppSettings) => void;
  onBackupRestored?: (restored: {
    settings: AppSettings;
    academyProgress: AcademyProgress;
    savedGames: SavedGameSummary[];
  }) => void;
  onClose: () => void;
}

type SettingsTabId = 'appearance' | 'engine' | 'ai';

const MODEL_OPTIONS: { id: GeminiModelId; label: string; note: string }[] = [
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (Rekomendasi)',
    note: 'Seimbang antara kecepatan dan kecerdasan, tersedia di free tier maupun paid tier.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    note: 'Respons paling cepat dan kuota paling ringan untuk analisis rutin tiap langkah.',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    note: 'Penalaran strategis paling dalam (memerlukan paid tier API key).',
  },
];

const ENGINE_OPTIONS: { id: EngineVariant; label: string; sizeLabel: string; note: string }[] = [
  {
    id: 'sf19-full',
    label: 'Stockfish 19 Full NNUE (Terkuat ~3600+ Elo)',
    sizeLabel: '99 MB CDN',
    note: 'Jaringan saraf NNUE penuh paling kuat di WebAssembly. Diunduh sekali via unpkg / jsDelivr CDN lalu di-cache browser untuk akses offline berikutnya (otomatis turun ke Lite bila offline).',
  },
  {
    id: 'sf19-nnue',
    label: 'Stockfish 19 Lite NNUE (Rekomendasi Harian)',
    sizeLabel: '1,87 MB Lokal',
    note: 'Evaluasi jaringan saraf NNUE modern (~3500 Elo), dimuat instan dan 100% offline.',
  },
  {
    id: 'sf10-fast',
    label: 'Stockfish 10 Cepat (Klasik)',
    sizeLabel: '558 KB Lokal',
    note: 'Paling ringan untuk perangkat lama atau RAM sangat terbatas (~3100+ Elo).',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  activeEngineName,
  engineFallbackNotice,
  onUpdate,
  onBackupRestored,
  onClose,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SettingsTabId>('appearance');
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [usage, setUsage] = useState<GeminiUsageStats>(() => loadGeminiUsage());
  const [confirmResetUsageOpen, setConfirmResetUsageOpen] = useState(false);
  const [dlProgress, setDlProgress] = useState<StockfishDownloadProgress>(() =>
    stockfishService.getDownloadProgress()
  );
  const [backupNotice, setBackupNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const testNonceRef = useRef<number>(0);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const apiKeyInputId = useId();
  const chessComProxyInputId = useId();

  useEffect(() => {
    if (!open) return;
    setUsage(loadGeminiUsage());
    const unsubProgress = stockfishService.subscribeDownloadProgress(setDlProgress);

    const onUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<GeminiUsageStats>;
      setUsage(custom.detail ?? loadGeminiUsage());
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmResetUsageOpen) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener(USAGE_UPDATED_EVENT, onUpdated);
    window.addEventListener('keydown', onKey);
    return () => {
      unsubProgress();
      window.removeEventListener(USAGE_UPDATED_EVENT, onUpdated);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, confirmResetUsageOpen, onClose]);

  if (!open) return null;

  const rawProxyInput = (settings.chessComApiProxyUrl ?? '').trim();
  const normalizedProxy = normalizeChessComApiBaseUrl(rawProxyInput);
  const proxyInputInvalid = rawProxyInput.length > 0 && normalizedProxy === null;
  const activeResolvedChessComBase =
    normalizedProxy ?? (rawProxyInput ? DEFAULT_CHESS_COM_API_BASE : getChessComApiBaseUrl());

  const soundEnabled = settings.soundEnabled ?? true;
  const soundVolume = typeof settings.soundVolume === 'number' ? settings.soundVolume : 0.7;

  const handleTest = async () => {
    const nonce = ++testNonceRef.current;
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiConnection(settings.geminiApiKey, settings.geminiModel);
    if (testNonceRef.current !== nonce) return;
    setTestResult(res);
    setUsage(loadGeminiUsage());
    setTesting(false);
  };

  const handleExportBackup = () => {
    try {
      const payload = buildKarsaBackupPayload(settings);
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `karsa-catur-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setBackupNotice({
        ok: true,
        message: `Backup berhasil diunduh (${payload.savedGames.length} partai, ${payload.academyProgress.solvedDrillIds.length} latihan Akademi). API Key Gemini tidak disertakan demi keamanan.`,
      });
    } catch {
      setBackupNotice({
        ok: false,
        message: 'Gagal membuat file backup JSON.',
      });
    }
  };

  const handleImportBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      setBackupNotice({ ok: false, message: 'Ukuran file backup terlalu besar (maks 15 MB).' });
      return;
    }
    try {
      const text = await file.text();
      const parsed = parseAndValidateKarsaBackup(text);
      if (!parsed.ok) {
        setBackupNotice({ ok: false, message: parsed.error });
        return;
      }
      const restored = await restoreKarsaBackup(parsed.payload, settings);
      onUpdate(restored.settings);
      onBackupRestored?.(restored);
      setBackupNotice({
        ok: true,
        message: `Backup berhasil dipulihkan! (${restored.savedGames.length} partai di Riwayat, ${restored.academyProgress.solvedDrillIds.length} latihan Akademi selesai).`,
      });
    } catch {
      setBackupNotice({ ok: false, message: 'Gagal membaca file backup JSON.' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !confirmResetUsageOpen) onClose();
      }}
    >
      <div className="ui-surface-solid border rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-accent" />
            <h2 id={titleId} className="text-base sm:text-lg font-bold text-white">
              Pengaturan Karsa Catur
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Clean Sub-Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-slate-800/80 shrink-0">
          <div
            role="tablist"
            aria-label="Kategori Pengaturan"
            className="grid grid-cols-3 gap-1.5 ui-surface-deep border border-slate-800 p-1 rounded-xl"
          >
            {(
              [
                { id: 'appearance', label: 'Tampilan & Audio', icon: Palette },
                { id: 'engine', label: 'Engine Stockfish', icon: Cpu },
                { id: 'ai', label: 'AI Coach & API', icon: Key },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === t.id}
                  onClick={() => setActiveSubTab(t.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                    activeSubTab === t.id
                      ? 'btn-accent shadow'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Sub-Tab Body */}
        <div className="p-5 space-y-5 overflow-y-auto flex-1">
          {/* SUB-TAB 1: TAMPILAN & AUDIO + BACKUP */}
          {activeSubTab === 'appearance' && (
            <div className="space-y-5">
              {/* Theme Picker */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-white">Tema Papan &amp; Palet Warna UI</h3>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'emerald', label: 'Turnamen Hijau', light: '#e8eedd', dark: '#5d8a66', accent: '#10b981' },
                      { id: 'walnut', label: 'Kayu Klasik', light: '#f0d9b5', dark: '#b58863', accent: '#f59e0b' },
                      { id: 'slate', label: 'Modern Biru', light: '#dbe4ee', dark: '#64748b', accent: '#38bdf8' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onUpdate({ ...settings, boardTheme: t.id })}
                      className={`p-2.5 rounded-xl border text-left transition-colors ${
                        settings.boardTheme === t.id
                          ? 'border-accent bg-accent-soft'
                          : 'border-slate-800 ui-surface-deep hover:border-slate-700'
                      }`}
                    >
                      <div className="flex w-full h-5 rounded overflow-hidden mb-1.5">
                        <div className="w-5/12 h-full" style={{ backgroundColor: t.light }} />
                        <div className="w-5/12 h-full" style={{ backgroundColor: t.dark }} />
                        <div className="w-2/12 h-full" style={{ backgroundColor: t.accent }} />
                      </div>
                      <span className="text-[11px] font-semibold text-slate-200">{t.label}</span>
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showBestMoveArrow}
                  onClick={() => onUpdate({ ...settings, showBestMoveArrow: !settings.showBestMoveArrow })}
                  className="w-full flex items-center justify-between p-3 rounded-xl ui-surface-deep border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200"
                >
                  <span>Tampilkan Panah Langkah Terbaik Engine</span>
                  <span className={settings.showBestMoveArrow ? 'text-accent' : 'text-slate-500'}>
                    {settings.showBestMoveArrow ? 'Aktif' : 'Mati'}
                  </span>
                </button>
              </div>

              <hr className="border-slate-800" />

              {/* Chess Audio SFX */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-accent" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-slate-500" />
                    )}
                    <h3 className="text-sm font-bold text-white">Efek Suara Catur (SFX)</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => playChessSfx('capture', { force: true, volume: soundVolume })}
                    className="px-2.5 py-1 rounded-lg ui-surface-deep border border-slate-700 hover:border-accent text-[11px] font-semibold text-slate-200"
                  >
                    Uji Suara
                  </button>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={soundEnabled}
                  onClick={() => onUpdate({ ...settings, soundEnabled: !soundEnabled })}
                  className="w-full flex items-center justify-between p-3 rounded-xl ui-surface-deep border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200"
                >
                  <span>Suara Langkah, Makan Buah, Rokade, Skak &amp; Latihan</span>
                  <span className={soundEnabled ? 'text-accent' : 'text-slate-500'}>
                    {soundEnabled ? 'Aktif' : 'Mati'}
                  </span>
                </button>

                <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">Volume Efek Suara</span>
                    <span className="font-mono font-bold text-accent-light">
                      {Math.round(soundVolume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    aria-label="Volume efek suara catur"
                    disabled={!soundEnabled}
                    value={Math.round(soundVolume * 100)}
                    onChange={(e) =>
                      onUpdate({ ...settings, soundVolume: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-emerald-500 disabled:opacity-40 cursor-pointer"
                  />
                </div>
              </div>

              <hr className="border-slate-800" />

              {/* IndexedDB Backup & Restore JSON */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <HardDriveDownload className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-bold text-white">Backup &amp; Pulihkan Data Lokal (.json)</h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Riwayat partai beserta PGN dan cache scouting kini disimpan di <strong>IndexedDB</strong> agar tidak terbatas kuota 5 MB. Ekspor file backup secara berkala untuk mengamankan progres Akademi &amp; Riwayat kamu.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="px-3.5 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Ekspor Backup (.json)
                  </button>
                  <input
                    ref={backupInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={(e) => void handleImportBackupFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => backupInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
                  >
                    <Upload className="w-3.5 h-3.5 text-accent" />
                    Impor Backup
                  </button>
                </div>
                {backupNotice && (
                  <div
                    className={`rounded-xl p-3 text-xs flex items-start gap-2 border ${
                      backupNotice.ok
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                        : 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                    }`}
                  >
                    {backupNotice.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span>{backupNotice.message}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB 2: ENGINE STOCKFISH */}
          {activeSubTab === 'engine' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-bold text-white">Versi Engine Stockfish WebAssembly</h3>
                </div>
                <span
                  className="text-[11px] font-mono text-slate-400 truncate max-w-[190px]"
                  title={activeEngineName}
                >
                  Aktif: {activeEngineName}
                </span>
              </div>

              {engineFallbackNotice && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 px-3 py-2 text-xs text-amber-200">
                  {engineFallbackNotice}
                </div>
              )}

              {/* Live Download Progress for Stockfish 19 Full (99 MB) */}
              {dlProgress.variant === 'sf19-full' &&
                (dlProgress.status === 'downloading' ||
                  dlProgress.status === 'initializing' ||
                  dlProgress.status === 'cached') && (
                  <div className="rounded-xl bg-accent-soft border border-accent p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-accent" />
                        {dlProgress.message}
                      </span>
                      {dlProgress.percent !== null && (
                        <span className="font-mono font-bold text-accent-light">
                          {dlProgress.percent}%
                        </span>
                      )}
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-150"
                        style={{ width: `${dlProgress.percent ?? 100}%` }}
                      />
                    </div>
                  </div>
                )}

              <div className="space-y-2">
                {ENGINE_OPTIONS.map((eng) => (
                  <label
                    key={eng.id}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                      settings.engineVariant === eng.id
                        ? 'bg-accent-soft border-accent'
                        : 'ui-surface-deep border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name="engineVariant"
                      checked={settings.engineVariant === eng.id}
                      onChange={() => onUpdate({ ...settings, engineVariant: eng.id })}
                      className="mt-1"
                    />
                    <div className="flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{eng.label}</span>
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700 shrink-0">
                          {eng.sizeLabel}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{eng.note}</div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 text-[11px] text-slate-400 leading-relaxed">
                <strong className="text-slate-200">Catatan CDN Fallback:</strong> Jika unduhan Stockfish 19 Full (99 MB) dari <code className="text-slate-300">unpkg.com</code> gagal, aplikasi otomatis mencoba mirror cadangan <code className="text-slate-300">cdn.jsdelivr.net</code> lalu menyimpan hasil unduhan di Cache Browser.
              </div>
            </div>
          )}

          {/* SUB-TAB 3: AI COACH & CHESS.COM API PROXY */}
          {activeSubTab === 'ai' && (
            <div className="space-y-5">
              {/* Gemini API Section */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Key className="w-4 h-4 text-accent" />
                  <h3 className="text-sm font-bold text-white">Integrasi Hybrid AI Coach (Gemini API)</h3>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Stockfish WebAssembly menghitung evaluasi dan taktik lokal di browser. Jika kamu mengisi API Key Gemini, hasil analisis Stockfish diterjemahkan menjadi penjelasan bahasa Indonesia yang natural sekaligus membuka fitur tanya-jawab posisi.
                </p>

                <div>
                  <label htmlFor={apiKeyInputId} className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Gemini API Key
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <input
                        id={apiKeyInputId}
                        type={showKey ? 'text' : 'password'}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        value={settings.geminiApiKey}
                        onChange={(e) => {
                          testNonceRef.current += 1;
                          setTesting(false);
                          setTestResult(null);
                          onUpdate({ ...settings, geminiApiKey: e.target.value });
                        }}
                        placeholder="Tempel API key dari Google AI Studio (aistudio.google.com)"
                        className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3.5 py-2.5 pr-10 text-sm text-slate-100 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        aria-label={showKey ? 'Sembunyikan API key' : 'Tampilkan API key'}
                        aria-pressed={showKey}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                        title={showKey ? 'Sembunyikan key' : 'Tampilkan key'}
                      >
                        {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={handleTest}
                      disabled={testing || !settings.geminiApiKey.trim()}
                      className="px-3.5 py-2.5 rounded-xl btn-accent disabled:opacity-40 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                    >
                      {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Uji Key'}
                    </button>
                    {settings.geminiApiKey.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          testNonceRef.current += 1;
                          setTesting(false);
                          setTestResult(null);
                          onUpdate({ ...settings, geminiApiKey: '' });
                        }}
                        className="px-2.5 py-2.5 rounded-xl bg-slate-800 hover:bg-rose-600/25 border border-slate-700 text-slate-300 hover:text-rose-200 text-xs font-semibold shrink-0"
                        title="Hapus API key dari penyimpanan lokal"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    API key hanya disimpan secara lokal di <code className="text-slate-400">localStorage</code> browser ini dan dikirim langsung ke endpoint resmi Google Gemini API.
                  </p>
                </div>

                {testResult && (
                  <div
                    className={`rounded-xl p-3 text-xs flex items-start gap-2 border ${
                      testResult.ok
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200'
                        : 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                    }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span>{testResult.message}</span>
                  </div>
                )}

                <div>
                  <p className="block text-xs font-semibold text-slate-300 mb-1.5">Model Gemini</p>
                  <div className="space-y-2">
                    {MODEL_OPTIONS.map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                          settings.geminiModel === opt.id
                            ? 'bg-accent-soft border-accent'
                            : 'ui-surface-deep border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        <input
                          type="radio"
                          name="geminiModel"
                          checked={settings.geminiModel === opt.id}
                          onChange={() => {
                            testNonceRef.current += 1;
                            setTesting(false);
                            setTestResult(null);
                            onUpdate({ ...settings, geminiModel: opt.id });
                          }}
                          className="mt-1"
                        />
                        <div>
                          <div className="text-xs font-semibold text-white">{opt.label}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{opt.note}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 p-3 rounded-xl ui-surface-deep border border-slate-800 cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">
                      Otomatis jelaskan setiap langkah dengan Gemini
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Jika dimatikan, penjelasan deterministik tampil instan dan kamu bisa memicu Gemini hanya pada langkah penting untuk menghemat kuota.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoAskGeminiOnMove}
                    onChange={(e) => onUpdate({ ...settings, autoAskGeminiOnMove: e.target.checked })}
                    className="w-4 h-4 shrink-0"
                  />
                </label>

                {/* Local Gemini Token Usage Tracker */}
                <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Activity className="w-4 h-4 text-accent" />
                      <span className="text-xs font-bold text-white">Pemakaian Token API (Pelacak Lokal)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setConfirmResetUsageOpen(true)}
                      disabled={usage.totalRequests === 0}
                      className="text-[11px] font-semibold text-slate-400 hover:text-rose-300 disabled:opacity-35 inline-flex items-center gap-1 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Reset
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                      <div className="text-[10px] text-slate-400">Request Hari Ini</div>
                      <div className="text-sm font-mono font-bold text-white mt-0.5">
                        {usage.todayRequests.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                      <div className="text-[10px] text-slate-400">Token Hari Ini</div>
                      <div className="text-sm font-mono font-bold text-accent mt-0.5">
                        {usage.todayTokens.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                      <div className="text-[10px] text-slate-400">Total Request</div>
                      <div className="text-sm font-mono font-bold text-white mt-0.5">
                        {usage.totalRequests.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="rounded-lg bg-slate-950/70 border border-slate-800 p-2">
                      <div className="text-[10px] text-slate-400">Total Token</div>
                      <div className="text-sm font-mono font-bold text-accent mt-0.5">
                        {usage.totalTokens.toLocaleString('id-ID')}
                      </div>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono text-slate-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span>Input: {usage.totalInputTokens.toLocaleString('id-ID')}</span>
                    <span>Output: {usage.totalOutputTokens.toLocaleString('id-ID')}</span>
                    {usage.totalThoughtTokens > 0 && (
                      <span>Thinking: {usage.totalThoughtTokens.toLocaleString('id-ID')}</span>
                    )}
                  </div>

                  <div className="space-y-1 pt-1 border-t border-slate-800/80">
                    {MODEL_OPTIONS.map((m) => {
                      const b = usage.byModel[m.id];
                      return (
                        <div key={m.id} className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-mono text-slate-300">{m.id}</span>
                          <span className="font-mono">
                            {b.requests} req • {b.totalTokens.toLocaleString('id-ID')} token
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              <hr className="border-slate-800" />

              {/* Optional Chess.com PubAPI Proxy Fallback */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Globe2 className="w-4 h-4 text-accent" />
                    <h3 className="text-sm font-bold text-white">Proxy API Chess.com (Opsional)</h3>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
                    {normalizedProxy ? 'Proxy Kustom' : 'PubAPI Langsung'}
                  </span>
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Secara default Scouting mengakses <code className="text-slate-300">{DEFAULT_CHESS_COM_API_BASE}</code>. Jika Mode Turnamen terkena <code className="text-slate-300">HTTP 403</code> atau blokir CORS, isi URL base backend proxy opsional yang meneruskan path <code className="text-slate-300">/player/...</code>.
                </p>
                <div>
                  <label htmlFor={chessComProxyInputId} className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Base URL Proxy Chess.com PubAPI
                  </label>
                  <div className="flex gap-2">
                    <input
                      id={chessComProxyInputId}
                      type="url"
                      autoComplete="off"
                      spellCheck={false}
                      value={settings.chessComApiProxyUrl ?? ''}
                      onChange={(e) =>
                        onUpdate({ ...settings, chessComApiProxyUrl: e.target.value })
                      }
                      placeholder="Kosongkan untuk default, mis. https://chess-proxy.domainkamu.workers.dev/pub"
                      className={`flex-1 rounded-xl ui-surface-deep border px-3.5 py-2 text-xs sm:text-sm text-slate-100 font-mono focus:outline-none ${
                        proxyInputInvalid
                          ? 'border-rose-500/70 focus:border-rose-400'
                          : 'border-slate-700 focus:border-accent'
                      }`}
                    />
                    {rawProxyInput && (
                      <button
                        type="button"
                        onClick={() => onUpdate({ ...settings, chessComApiProxyUrl: '' })}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-300 shrink-0"
                      >
                        Default
                      </button>
                    )}
                  </div>
                  {proxyInputInvalid ? (
                    <p className="text-[11px] text-rose-300 mt-1.5">
                      URL tidak valid. Gunakan protokol <code className="text-rose-200">https://</code> (atau <code className="text-rose-200">http://localhost</code> untuk pengembangan lokal).
                    </p>
                  ) : (
                    <p className="text-[11px] text-slate-500 mt-1.5 font-mono truncate" title={activeResolvedChessComBase}>
                      Endpoint aktif: <span className="text-slate-300">{activeResolvedChessComBase}</span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end shrink-0 ui-surface-solid">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl btn-accent text-sm font-semibold"
          >
            Simpan &amp; Tutup
          </button>
        </div>
      </div>

      <ConfirmModal
        open={confirmResetUsageOpen}
        tone="warning"
        title="Reset Statistik Token Lokal?"
        message="Penghitung request dan token lokal di browser ini akan dikembalikan ke nol. Ini tidak memengaruhi kuota atau riwayat resmi di akun Google AI Studio kamu."
        confirmLabel="Ya, Reset Statistik"
        cancelLabel="Batal"
        onCancel={() => setConfirmResetUsageOpen(false)}
        onConfirm={() => {
          setUsage(resetGeminiUsage());
          setConfirmResetUsageOpen(false);
        }}
      />
    </div>
  );
};
