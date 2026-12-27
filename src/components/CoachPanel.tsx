import React, { useState } from 'react';
import {
  Bot,
  EyeOff,
  Loader2,
  MessageSquare,
  Send,
  Settings,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import type {
  CoachChatMessage,
  CoachMode,
  EngineAnalysis,
  MoveRecord,
} from '../types/chess';
import { CLASSIFICATION_META, formatEngineScore } from '../utils/chessHelpers';

interface CoachPanelProps {
  coachMode: CoachMode;
  isReviewActive: boolean;
  hasGeminiKey: boolean;
  selectedMove: MoveRecord | null;
  liveAnalysis: EngineAnalysis | null;
  isAnalyzing: boolean;
  openingLabel: string | null;
  openingIdea: string | null;
  chatMessages: CoachChatMessage[];
  chatLoading: boolean;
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
  selectedMove,
  liveAnalysis,
  isAnalyzing,
  openingLabel,
  openingIdea,
  chatMessages,
  chatLoading,
  onRequestGeminiForMove,
  onAskQuestion,
  onOpenSettings,
}) => {
  const [questionInput, setQuestionInput] = useState('');

  const hideFeedback = coachMode === 'exam' && !isReviewActive;

  const handleSubmitQuestion = (e: React.FormEvent) => {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q || chatLoading) return;
    setQuestionInput('');
    onAskQuestion(q);
  };

  if (hideFeedback) {
    return (
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-3 min-h-[260px]">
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

  return (
    <div className="bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 bg-slate-950/50">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white leading-tight">Pelatih Catur Hybrid</h3>
            <span className="text-[11px] text-slate-400">
              {hasGeminiKey ? 'Stockfish WASM + Gemini AI aktif' : 'Stockfish WASM (Mode Offline)'}
            </span>
          </div>
        </div>
        {!hasGeminiKey && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1 transition-colors"
          >
            <Settings className="w-3 h-3" />
            Hubungkan Gemini
          </button>
        )}
      </div>

      <div className="p-4 space-y-4">
        {/* Detected Opening Tag */}
        {openingLabel && (
          <div className="rounded-xl bg-slate-950/70 border border-slate-800 px-3.5 py-2.5">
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

              <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-950/70 text-slate-300 border border-slate-700/70">
                {formatEngineScore(selectedMove.evalBefore)} → {formatEngineScore(selectedMove.evalAfter)}
              </span>
            </div>

            {/* Primary explanation: Gemini enriched if present, else deterministic */}
            {selectedMove.aiLoading ? (
              <div className="space-y-2">
                <p className="text-xs text-slate-300 leading-relaxed">{selectedMove.deterministicCoach}</p>
                <div className="flex items-center gap-2 text-xs text-emerald-300 pt-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Gemini sedang merangkai penjelasan strategis...</span>
                </div>
              </div>
            ) : selectedMove.aiCoach ? (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-300">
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
                    className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600/25 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-200 transition-colors"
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
                    <strong className="font-mono text-emerald-300">{selectedMove.bestMoveSan}</strong>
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
          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 text-xs text-slate-400 leading-relaxed">
            Lakukan langkah pertamamu di papan. Stockfish WebAssembly akan menghitung kualitas langkahmu secara real-time,
            lalu pelatih akan menjelaskan kekuatan, kelemahan, dan alternatif terbaiknya.
          </div>
        )}

        {/* Live Stockfish MultiPV Lines */}
        <div className="rounded-xl bg-slate-950/60 border border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              Garis Teratas Stockfish
            </span>
            {isAnalyzing ? (
              <span className="text-[11px] text-emerald-400 inline-flex items-center gap-1 font-mono">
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
                  <span className="font-mono font-bold text-[11px] min-w-[42px] text-center px-1.5 py-0.5 rounded bg-slate-800 text-emerald-300">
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
              <MessageSquare className="w-3.5 h-3.5 text-emerald-400" />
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
                      ? 'bg-emerald-600/20 border border-emerald-500/30 text-emerald-100 ml-6'
                      : 'bg-slate-950 border border-slate-800 text-slate-200 mr-2 whitespace-pre-line'
                  }`}
                >
                  {msg.role === 'assistant' && (
                    <span className="block text-[10px] font-semibold text-emerald-400 mb-0.5">
                      {msg.source === 'gemini' ? 'Gemini Coach (Terikat Stockfish)' : 'Ringkasan Stockfish Offline'}
                    </span>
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
              className="flex-1 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none px-3 py-2 text-xs text-slate-100"
            />
            <button
              type="submit"
              disabled={chatLoading || !questionInput.trim()}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white transition-colors"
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
