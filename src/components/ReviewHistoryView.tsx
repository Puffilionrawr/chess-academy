import React, { useState } from 'react';
import { Award, BookOpen, Calendar, PlayCircle, Trash2, TrendingUp } from 'lucide-react';
import { TOTAL_ACADEMY_DRILLS, TOTAL_ACADEMY_LESSONS } from '../data/curriculumMeta';
import type { SavedGameSummary } from '../types/chess';
import type { AcademyProgress } from '../utils/storage';
import { ConfirmModal } from './ConfirmModal';

interface ReviewHistoryViewProps {
  games: SavedGameSummary[];
  academyProgress: AcademyProgress;
  onOpenReview: (game: SavedGameSummary) => void;
  onDeleteGame: (id: string) => void;
  onGoToAcademy: () => void;
  onGoToPlay: () => void;
}

const RESULT_BADGES: Record<SavedGameSummary['result'], { label: string; cls: string }> = {
  win: { label: 'Menang', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' },
  loss: { label: 'Kalah', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' },
  draw: { label: 'Remis', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' },
  unfinished: { label: 'Direview', cls: 'bg-slate-700/50 text-slate-300 border-slate-600' },
};

export const ReviewHistoryView: React.FC<ReviewHistoryViewProps> = ({
  games,
  academyProgress,
  onOpenReview,
  onDeleteGame,
  onGoToAcademy,
  onGoToPlay,
}) => {
  const [pendingDelete, setPendingDelete] = useState<SavedGameSummary | null>(null);

  const avgAccuracy =
    games.length > 0
      ? Math.round((games.reduce((s, g) => s + g.playerAccuracy, 0) / games.length) * 10) / 10
      : 0;

  const totalBlunders = games.reduce((s, g) => s + (g.counts?.blunder ?? 0), 0);
  const totalHighlights = games.reduce(
    (s, g) => s + (g.counts?.best ?? 0) + (g.counts?.great ?? 0) + (g.counts?.brilliant ?? 0),
    0
  );
  const totalDrills = TOTAL_ACADEMY_DRILLS;

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="ui-surface border rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-accent" />
            Rata-Rata Akurasi
          </div>
          <div className="text-2xl font-extrabold font-mono text-white mt-1">
            {games.length > 0 ? `${avgAccuracy}%` : '-'}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Dari {games.length} partai tersimpan</div>
        </div>

        <div className="ui-surface border rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-cyan-400" />
            Terbaik / Hebat / Brilian
          </div>
          <div className="text-2xl font-extrabold font-mono text-accent mt-1">
            {totalHighlights}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Total blunder tercatat: {totalBlunders}</div>
        </div>

        <div className="ui-surface border rounded-2xl p-4">
          <div className="text-xs text-slate-400 flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-amber-400" />
            Latihan Akademi
          </div>
          <div className="text-2xl font-extrabold font-mono text-white mt-1">
            {academyProgress.solvedDrillIds.length}/{totalDrills}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {academyProgress.completedLessonIds.length}/{TOTAL_ACADEMY_LESSONS} modul selesai
          </div>
        </div>

        <div className="ui-surface border rounded-2xl p-4 flex flex-col justify-between">
          <div className="text-xs text-slate-400">Fokus Latihan Berikutnya</div>
          <div className="text-xs text-slate-200 mt-1 leading-relaxed">
            {totalBlunders > games.length * 2 && games.length > 0
              ? 'Kurangi blunder dengan memeriksa buah menggantung sebelum melangkah.'
              : academyProgress.solvedDrillIds.length < totalDrills
              ? 'Lanjutkan latihan taktik dan endgame di Akademi.'
              : 'Naikkan level Stockfish dan gunakan Mode Ujian.'}
          </div>
          <button
            type="button"
            onClick={academyProgress.solvedDrillIds.length < totalDrills ? onGoToAcademy : onGoToPlay}
            className="mt-2 text-[11px] font-semibold text-accent hover:opacity-80 text-left"
          >
            Buka latihan →
          </button>
        </div>
      </div>

      {/* Saved Games List */}
      <div className="ui-surface border rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Riwayat Partai & Review Pasca-Pertandingan</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Buka kembali partai sebelumnya untuk membedah blunder, peluang terlewat, dan garis terbaik Stockfish.
            </p>
          </div>
        </div>

        {games.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm text-slate-400">Belum ada partai yang tersimpan.</p>
            <button
              type="button"
              onClick={onGoToPlay}
              className="px-4 py-2 rounded-xl btn-accent text-sm font-semibold"
            >
              Mulai Bermain Melawan Stockfish
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-800">
            {games.map((game) => {
              const resBadge = RESULT_BADGES[game.result] ?? RESULT_BADGES.unfinished;
              const parsedDate = new Date(game.dateIso);
              const dateLabel = Number.isNaN(parsedDate.getTime())
                ? '-'
                : parsedDate.toLocaleString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
              const opponentTitle = game.difficultyName.startsWith('VS Cloning')
                ? `${game.difficultyName} (~${game.difficultyElo})`
                : `vs Stockfish ${game.difficultyName} (${game.difficultyElo})`;

              return (
                <div
                  key={game.id}
                  className="px-5 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:bg-slate-800/30 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${resBadge.cls}`}>
                        {resBadge.label}
                      </span>
                      <span className="text-sm font-bold text-white">{opponentTitle}</span>
                      <span className="text-xs text-slate-400">
                        ({game.playerColor === 'w' ? 'Kamu Putih' : 'Kamu Hitam'})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {dateLabel}
                      </span>
                      <span>Pembukaan: {game.openingName}</span>
                      {game.timeControlLabel && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700 text-[10px] font-mono text-slate-300">
                          {game.timeControlLabel}
                        </span>
                      )}
                      <span>{game.totalMoves} langkah</span>
                      <span>{game.resultReason}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2 text-xs font-mono bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5">
                      <span className="text-accent font-bold">{game.playerAccuracy}%</span>
                      <span className="text-slate-600">|</span>
                      <span className="text-rose-400" title="Blunder">
                        ?? {game.counts?.blunder ?? 0}
                      </span>
                      <span className="text-rose-300" title="Peluang Terlewat (Miss)">
                        ✕ {game.counts?.miss ?? 0}
                      </span>
                      <span className="text-orange-400" title="Kesalahan">
                        ? {game.counts?.mistake ?? 0}
                      </span>
                      <span className="text-yellow-300" title="Kurang Akurat">
                        ?! {game.counts?.inaccuracy ?? 0}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenReview(game)}
                      className="px-3.5 py-2 rounded-xl btn-accent text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <PlayCircle className="w-4 h-4" />
                      Buka Review
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(game)}
                      className="p-2 rounded-xl bg-slate-800 hover:bg-rose-600/20 text-slate-400 hover:text-rose-400 transition-colors"
                      title="Hapus riwayat"
                      aria-label={`Hapus riwayat partai ${opponentTitle}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Confirmation dialog before deleting saved game (#13) */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        tone="danger"
        title="Hapus Riwayat Partai?"
        message={
          pendingDelete
            ? `Catatan partai melawan Stockfish ${pendingDelete.difficultyName} (${pendingDelete.openingName}, akurasi ${pendingDelete.playerAccuracy}%) akan dihapus permanen dari penyimpanan browser ini.`
            : ''
        }
        confirmLabel="Ya, Hapus Permanen"
        cancelLabel="Batal"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            onDeleteGame(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
};
