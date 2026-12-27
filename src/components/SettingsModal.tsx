import React, { useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Eye,
  EyeOff,
  Key,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppSettings, EngineVariant, GeminiModelId, GeminiUsageStats } from '../types/chess';
import { testGeminiConnection } from '../services/geminiCoach';
import { isCoachSpeechSupported, speakCoachText } from '../utils/coachSpeech';
import { USAGE_UPDATED_EVENT, loadGeminiUsage, resetGeminiUsage } from '../utils/storage';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  activeEngineName: string;
  onUpdate: (next: AppSettings) => void;
  onClose: () => void;
}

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
    id: 'sf19-nnue',
    label: 'Stockfish 19 Lite NNUE (Rekomendasi)',
    sizeLabel: '1,87 MB',
    note: 'Evaluasi jaringan saraf NNUE modern (~3500 Elo), jauh lebih akurat di strategi middlegame dan endgame.',
  },
  {
    id: 'sf10-fast',
    label: 'Stockfish 10 Cepat (Klasik)',
    sizeLabel: '558 KB',
    note: 'Paling ringan dan cepat dimuat untuk perangkat lama atau koneksi sangat lambat (~3100+ Elo).',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  activeEngineName,
  onUpdate,
  onClose,
}) => {
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [usage, setUsage] = useState<GeminiUsageStats>(() => loadGeminiUsage());

  useEffect(() => {
    if (!open) return;
    setUsage(loadGeminiUsage());

    const onUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<GeminiUsageStats>;
      setUsage(custom.detail ?? loadGeminiUsage());
    };
    window.addEventListener(USAGE_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(USAGE_UPDATED_EVENT, onUpdated);
  }, [open]);

  if (!open) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiConnection(settings.geminiApiKey, settings.geminiModel);
    setTestResult(res);
    setUsage(loadGeminiUsage());
    setTesting(false);
  };

  const handleResetUsage = () => {
    setUsage(resetGeminiUsage());
  };

  const speechAvailable = isCoachSpeechSupported();

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="ui-surface-solid border rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 sticky top-0 ui-surface-solid z-10">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-accent" />
            <h2 className="text-lg font-bold text-white">Pengaturan Pelatih AI, Engine & Tema</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6">
          {/* Gemini API Section */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4 text-accent" />
              <h3 className="text-sm font-bold text-white">Integrasi Hybrid AI Coach (Gemini API)</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Stockfish WebAssembly menghitung evaluasi dan taktik 100% lokal di browser. Jika kamu mengisi API Key
              Gemini, hasil analisis Stockfish akan diterjemahkan menjadi penjelasan bahasa Indonesia yang natural
              sekaligus membuka fitur tanya-jawab posisi.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Gemini API Key</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    type={showKey ? 'text' : 'password'}
                    value={settings.geminiApiKey}
                    onChange={(e) => {
                      setTestResult(null);
                      onUpdate({ ...settings, geminiApiKey: e.target.value });
                    }}
                    placeholder="Tempel API key dari Google AI Studio (aistudio.google.com)"
                    className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3.5 py-2.5 pr-10 text-sm text-slate-100 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((s) => !s)}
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
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                API key hanya disimpan secara lokal di <code className="text-slate-400">localStorage</code> browser
                ini dan dikirim langsung ke endpoint resmi Google Gemini API.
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
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Model Gemini</label>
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
                      onChange={() => onUpdate({ ...settings, geminiModel: opt.id })}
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

            {/* Local Gemini Token Usage Tracker (#11) */}
            <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-accent" />
                  <span className="text-xs font-bold text-white">Pemakaian Token API (Pelacak Lokal)</span>
                </div>
                <button
                  type="button"
                  onClick={handleResetUsage}
                  className="text-[11px] font-semibold text-slate-400 hover:text-rose-300 inline-flex items-center gap-1 transition-colors"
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

              {/* Per-model breakdown */}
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

              <p className="text-[10px] text-slate-500 leading-relaxed">
                Dicatat dari metadata respons <code className="text-slate-400">interaction.usage</code> pada browser
                ini saja. Untuk sisa kuota resmi atau tagihan akun global, pantau langsung di{' '}
                <a
                  href="https://aistudio.google.com/usage"
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent underline"
                >
                  Google AI Studio
                </a>
                .
              </p>
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Stockfish Engine Selector (#4) */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Cpu className="w-4 h-4 text-accent" />
                <h3 className="text-sm font-bold text-white">Versi Engine Stockfish WebAssembly</h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400 truncate max-w-[190px]" title={activeEngineName}>
                Aktif: {activeEngineName}
              </span>
            </div>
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
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-700">
                        {eng.sizeLabel}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{eng.note}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Dynamic Theme & Audio/Voice Preferences (#7 & #9) */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white">Tema Papan + UI & Audio</h3>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tema Papan & Palet Warna UI
              </label>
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onUpdate({ ...settings, soundEnabled: !settings.soundEnabled })}
                className="flex items-center justify-between p-3 rounded-xl ui-surface-deep border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200"
              >
                <span className="inline-flex items-center gap-2">
                  {settings.soundEnabled ? (
                    <Volume2 className="w-4 h-4 text-accent" />
                  ) : (
                    <VolumeX className="w-4 h-4 text-slate-500" />
                  )}
                  Suara Bidak
                </span>
                <span className={settings.soundEnabled ? 'text-accent' : 'text-slate-500'}>
                  {settings.soundEnabled ? 'Aktif' : 'Mati'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onUpdate({ ...settings, showBestMoveArrow: !settings.showBestMoveArrow })}
                className="flex items-center justify-between p-3 rounded-xl ui-surface-deep border border-slate-800 hover:border-slate-700 text-xs font-semibold text-slate-200"
              >
                <span>Panah Langkah Terbaik</span>
                <span className={settings.showBestMoveArrow ? 'text-accent' : 'text-slate-500'}>
                  {settings.showBestMoveArrow ? 'Aktif' : 'Mati'}
                </span>
              </button>
            </div>

            {/* Coach Voice TTS (#9) */}
            <div className="p-3 rounded-xl ui-surface-deep border border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5">
                  {settings.coachVoiceEnabled ? (
                    <Mic className="w-4 h-4 text-accent" />
                  ) : (
                    <MicOff className="w-4 h-4 text-slate-500" />
                  )}
                  Suara Pelatih Otomatis (Web Speech API)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {speechAvailable
                    ? 'Membacakan analisis pelatih dalam bahasa Indonesia (gratis, offline, otomatis menerjemahkan notasi seperti Nf3 -> Kuda ke f3).'
                    : 'Browser ini tidak mendukung Web Speech API.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {speechAvailable && (
                  <button
                    type="button"
                    onClick={() =>
                      speakCoachText('Langkah terbaik Nf3! Mengontrol pusat d4 dan e5 dengan evaluasi plus 0.4.')
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold"
                  >
                    Uji Suara
                  </button>
                )}
                <button
                  type="button"
                  disabled={!speechAvailable}
                  onClick={() => onUpdate({ ...settings, coachVoiceEnabled: !settings.coachVoiceEnabled })}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-40 ${
                    settings.coachVoiceEnabled
                      ? 'btn-accent border-transparent'
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  {settings.coachVoiceEnabled ? 'Aktif' : 'Mati'}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-800 flex justify-end sticky bottom-0 ui-surface-solid">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl btn-accent text-sm font-semibold"
          >
            Simpan & Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
