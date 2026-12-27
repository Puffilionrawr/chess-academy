import React, { useEffect, useState } from 'react';
import {
  Bot,
  EyeOff,
  Loader2,
  MessageSquare,
  Send,
  Settings,
  Sparkles,
  TrendingUp,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CoachChatMessage,
  CoachMode,
  EngineAnalysis,
  MoveRecord,
} from '../types/chess';
import { CLASSIFICATION_META, formatEngineScore } from '../utils/chessHelpers';
import {
  isCoachSpeechSupported,
  speakCoachText,
  stopCoachSpeech,
} from '../utils/coachSpeech';

interface CoachPanelProps {
  coachMode: CoachMode;
  isReviewActive: boolean;
  hasGeminiKey: boolean;
  coachVoiceEnabled: boolean;
  selectedMove: MoveRecord | null;
  liveAnalysis: EngineAnalysis | null;
  isAnalyzing: boolean;
  openingLabel: string | null;
  openingIdea: string | null;
  chatMessages: CoachChatMessage[];
  chatLoading: boolean;
  onToggleCoachVoice: () => void;
  onRequestGeminiForMove: (move: MoveRecord) => void;
  onAskQuestion: (question: string) => void;
  onOpenSettings: () => void;
}

const QUICK_QUESTIONS = [
  'Apa rencana strategis terbaik di posisi ini?',
  'Apa ancaman utama lawan sekarang?',
  'Kenapa langkah terbaik engine lebih unggul?',
];

export const CoachPanel: React.FC<CoachPanelProps> = ({
  coachMode,
  isReviewActive,
  hasGeminiKey,
  coachVoiceEnabled,
  selectedMove,
  liveAnalysis,
  isAnalyzing,
  openingLabel,
  openingIdea,
  chatMessages,
  chatLoading,
  onToggleCoachVoice,
  onRequestGeminiForMove,
  onAskQuestion,
  onOpenSettings,
}) => {
  const [questionInput, setQuestionInput] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const speechSupported = isCoachSpeechSupported();
  const hideFeedback = coachMode === 'exam' && !isReviewActive;

  // Stop speech when unmounting or entering hidden exam mode
  useEffect(() => {
    if (hideFeedback) {
      stopCoachSpeech();
      setIsSpeaking(false);
    }
    return () => stopCoachSpeech();
  }, [hideFeedback]);

  const handleSpeakText = (text: string) => {
    if (isSpeaking) {
      stopCoachSpeech();
      setIsSpeaking(false);
      return;
    }
    speakCoachText(text, {
      onStart: () => setIsSpeaking(true),
      onEnd: () => setIsSpeaking(false),
    });
  };

  const handleSubmitQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q || chatLoading) return;
    setQuestionInput('');
    onAskQuestion(q);
  };

  if (hideFeedback) {
    return (
      <div className="ui-surface border rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-3 min-h-[260px]">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
          <EyeOff className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-base font-bold text-white">Mode Ujian Aktif</h3>
          <p className="text-xs text-slate-400 mt-1.5 max-w-sm leading-relaxed">
            Penilaian langkah, evaluasi Stockfish, dan komentar pelatih disembunyikan sementara agar kamu melatih
            kalkulasi secara mandiri. Semua analisis akan terbuka penuh saat permainan selesai atau kamu klik{' '}
            <strong className="text-slate-200">Akhiri & Review</strong>.
          </p>
        </div>
      </div>
    );
  }

  const moveMeta = selectedMove ? CLASSIFICATION_META[selectedMove.classification] : null;
  const activeCritiqueText = selectedMove
    ? selectedMove.aiCoach || selectedMove.deterministicCoach
    : '';

  return (
    <div className="ui-surface border rounded-2xl overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 ui-surface-deep">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-accent-soft border border-accent flex items-center justify-center text-accent">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white leading-tight">Pelatih Catur Hybrid</h3>
            <span className="text-[11px] text-slate-400">
              {hasGeminiKey ? 'Stockfish WASM + Gemini AI aktif' : 'Stockfish WASM (Mode Offline)'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {speechSupported && (
            <button
              type="button"
              onClick={() => {
                if (coachVoiceEnabled) stopCoachSpeech();
                onToggleCoachVoice();
              }}
              title={
                coachVoiceEnabled
                  ? 'Suara pelatih otomatis aktif (klik untuk matikan)'
                  : 'Aktifkan suara pelatih otomatis (Web Speech API)'
              }
              className={`p-1.5 rounded-lg border transition-colors ${
                coachVoiceEnabled
                  ? 'btn-accent-soft border-accent'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
            >
              {coachVoiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>
          )}

          {!hasGeminiKey && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="text-[11px] font-semibold px-2.5 py-1 rounded-lg btn-accent-soft border inline-flex items-center gap-1 transition-colors"
            >
              <Settings className="w-3 h-3" />
              Hubungkan Gemini
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-4">
        {/* Detected Opening Tag */}
        {openingLabel && (
          <div className="rounded-xl ui-surface-deep border border-slate-800 px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider">
              Pembukaan Terdeteksi
            </div>
            <div className="text-xs font-bold text-slate-100 mt-0.5">{openingLabel}</div>
            {openingIdea && <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">{openingIdea}</p>}
          </div>
        )}

        {/* Active Move Critique Card */}
        {selectedMove && moveMeta ? (
          <div className={`rounded-xl border p-3.5 space-y-2.5 ${moveMeta.borderClass} ${moveMeta.surfaceClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md text-xs font-extrabold ${moveMeta.badgeBg} ${moveMeta.badgeText}`}
                >
                  {moveMeta.symbol}
                </span>
                <div>
                  <span className="font-mono text-sm font-bold text-white">
                    {selectedMove.moveNumber}
                    {selectedMove.color === 'w' ? '.' : '...'} {selectedMove.san}
                  </span>
                  <span className={`ml-2 text-xs font-bold ${moveMeta.textClass}`}>
                    {moveMeta.label}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-950/70 text-slate-300 border border-slate-700/70">
                  {formatEngineScore(selectedMove.evalBefore)} → {formatEngineScore(selectedMove.evalAfter)}
                </span>
                {speechSupported && activeCritiqueText && (
                  <button
                    type="button"
                    onClick={() => handleSpeakText(activeCritiqueText)}
                    className="p-1 rounded-md bg-slate-950/70 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700/70"
                    title={isSpeaking ? 'Hentikan suara' : 'Bacakan penjelasan ini'}
                  >
                    {isSpeaking ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-accent" />}
                  </button>
                )}
              </div>
            </div>

            {/* Primary explanation: Gemini enriched if present, else deterministic */}
            {selectedMove.aiLoading ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-300 leading-relaxed">{selectedMove.deterministicCoach}</p>
                <div className="flex items-center gap-2 text-xs text-accent-light pt-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gemini sedang merangkai penjelasan strategis...</span>
                </div>
              </div>
            ) : selectedMove.aiCoach ? (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-accent-light">
                  <Sparkles className="w-3.5 h-3.5" />
                  Analisis Pelatih Gemini (Berbasis Stockfish)
                </div>
                <p className="text-xs sm:text-[13px] text-slate-100 leading-relaxed whitespace-pre-line">
                  {selectedMove.aiCoach}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                  {selectedMove.deterministicCoach}
                </p>
                {selectedMove.aiError && (
                  <p className="text-[11px] text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
                    {selectedMove.aiError}
                  </p>
                )}
                {hasGeminiKey && (
                  <button
                    type="button"
                    onClick={() => onRequestGeminiForMove(selectedMove)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg btn-accent-soft border transition-colors"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Jelaskan Mendalam dengan Gemini
                  </button>
                )}
              </div>
            )}

            {/* Best move recommendation footer */}
            {selectedMove.bestMoveSan &&
              selectedMove.bestMoveSan !== selectedMove.san &&
              selectedMove.classification !== 'book' && (
                <div className="pt-2 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">
                    Langkah terbaik:{' '}
                    <strong className="font-mono text-accent-light">{selectedMove.bestMoveSan}</strong>
                  </span>
                  {selectedMove.bestLineSan.length > 1 && (
                    <span className="font-mono text-slate-400 truncate max-w-[240px]">
                      Garis: {selectedMove.bestLineSan.slice(0, 4).join(' ')}
                    </span>
                  )}
                </div>
              )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-800 ui-surface-deep p-3.5 text-xs text-slate-400 leading-relaxed">
            Lakukan langkah pertamamu di papan. Stockfish WebAssembly akan menghitung kualitas langkahmu secara real-time,
            lalu pelatih akan menjelaskan kekuatan, kelemahan, dan alternatif terbaiknya.
          </div>
        )}

        {/* Live Stockfish MultiPV Lines */}
        <div className="rounded-xl ui-surface-deep border border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-accent" />
              Garis Teratas Stockfish
            </span>
            {isAnalyzing ? (
              <span className="text-[11px] text-accent inline-flex items-center gap-1 font-mono">
                <Loader2 className="w-3 h-3 animate-spin" />
                Menghitung...
              </span>
            ) : liveAnalysis ? (
              <span className="text-[11px] font-mono text-slate-500">Depth {liveAnalysis.depth}</span>
            ) : null}
          </div>

          {liveAnalysis && liveAnalysis.lines.length > 0 ? (
            <div className="space-y-1.5">
              {liveAnalysis.lines.slice(0, 3).map((line) => (
                <div
                  key={line.multipv}
                  className="flex items-center gap-2 text-xs bg-slate-900/90 border border-slate-800/80 rounded-lg px-2.5 py-1.5"
                >
                  <span className="font-mono font-bold text-[11px] min-w-[42px] text-center px-1.5 py-0.5 rounded bg-slate-800 text-accent-light">
                    {formatEngineScore(line.score)}
                  </span>
                  <span className="font-mono text-slate-300 truncate">
                    {line.pvSan.slice(0, 6).join(' ') || line.pvUci.slice(0, 4).join(' ')}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">Menunggu analisis posisi dari Stockfish...</p>
          )}
        </div>

        {/* Interactive Coach Q&A */}
        <div className="border-t border-slate-800 pt-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-accent" />
              Tanya Pelatih tentang Posisi Ini
            </span>
          </div>

          {chatMessages.length > 0 && (
            <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
              {chatMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl px-3 py-2 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-accent-soft border border-accent text-slate-100 ml-6'
                      : 'ui-surface-deep border border-slate-800 text-slate-200 mr-2 whitespace-pre-line'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-[10px] font-semibold text-accent">
                        {msg.source === 'gemini' ? 'Gemini Coach (Terikat Stockfish)' : 'Ringkasan Stockfish Offline'}
                      </span>
                      {speechSupported && (
                        <button
                          type="button"
                          onClick={() => handleSpeakText(msg.content)}
                          className="text-slate-400 hover:text-accent"
                          title="Bacakan jawaban"
                        >
                          <Volume2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                  {msg.content}
                </div>
              ))}
            </div>
          )}

          {/* Quick prompts */}
          <div className="flex flex-wrap gap-1.5">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={chatLoading}
                onClick={() => onAskQuestion(q)}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors disabled:opacity-40"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmitQuestion} className="flex gap-2">
            <input
              type="text"
              value={questionInput}
              onChange={(e) => setQuestionInput(e.target.value)}
              placeholder={
                hasGeminiKey
                  ? 'Contoh: Kenapa bukan Gajah ke c4?'
                  : 'Tanyakan analisis Stockfish (hubungkan Gemini untuk tanya bebas)...'
              }
              className="flex-1 rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={chatLoading || !questionInput.trim()}
              className="px-3 py-2 rounded-xl btn-accent disabled:opacity-40 transition-colors"
              title="Kirim pertanyaan"
            >
              {chatLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
