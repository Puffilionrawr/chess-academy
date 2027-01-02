import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  FileText,
  Info,
  Link2,
  Loader2,
  PlayCircle,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import {
  type SavedLinkReviewItem,
  buildScoutedGameFromPgn,
  deleteRecentLinkReview,
  loadRecentLinkReviews,
  parseChessComGameUrl,
  resolveChessComGameFromLink,
  saveRecentLinkReview,
} from '../services/chessComGameLink';
import {
  TIME_CLASS_LABELS,
  loadRecentScoutedUsernames,
  pruneLocalReviewAccuracies,
  saveLocalReviewAccuracy,
} from '../services/chessComScouting';
import type { GeminiModelId } from '../types/chess';
import type { MotionEditSource } from '../types/motionEdit';
import type { LocalGameReviewAccuracy, ScoutedGame } from '../types/scouting';
import type { BoardTheme } from './ChessBoard';
import { GameReviewView } from './GameReviewView';

interface LinkGameReviewViewProps {
  boardTheme: BoardTheme;
  engineReady: boolean;
  activeEngineLabel: string;
  geminiApiKey: string;
  geminiModel: GeminiModelId;
  onOpenSettings: () => void;
  onCreateMotionEdit?: (source: MotionEditSource) => void;
}

type InputTab = 'link' | 'pgn';

function formatDateShort(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const LinkGameReviewView: React.FC<LinkGameReviewViewProps> = ({
  boardTheme,
  engineReady,
  activeEngineLabel,
  geminiApiKey,
  geminiModel,
  onOpenSettings,
  onCreateMotionEdit,
}) => {
  const [inputTab, setInputTab] = useState<InputTab>('link');
  const [gameUrl, setGameUrl] = useState('');
  const [playerUsername, setPlayerUsername] = useState('');
  const [yearMonth, setYearMonth] = useState('');
  const [pgnText, setPgnText] = useState('');

  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [needsUsernameHint, setNeedsUsernameHint] = useState(false);
  const [detectedPgnInLink, setDetectedPgnInLink] = useState(false);

  const liveLinkPreview = useMemo(() => {
    const trimmed = gameUrl.trim();
    if (!trimmed) return null;
    const parsed = parseChessComGameUrl(trimmed);
    return parsed.ok ? parsed.data : null;
  }, [gameUrl]);

  const [recentUsers] = useState<string[]>(() => loadRecentScoutedUsernames());
  const [recentReviews, setRecentReviews] = useState<SavedLinkReviewItem[]>(() =>
    loadRecentLinkReviews()
  );
  const [activeReview, setActiveReview] = useState<{
    game: ScoutedGame;
    displayUsername: string;
    source: 'link' | 'pgn';
  } | null>(null);
  const linkAbortRef = useRef<AbortController | null>(null);
  const recentReviewsRef = useRef<SavedLinkReviewItem[]>(recentReviews);

  useEffect(() => {
    recentReviewsRef.current = recentReviews;
  }, [recentReviews]);

  useEffect(() => {
    return () => {
      linkAbortRef.current?.abort();
    };
  }, []);

  const handleSubmitLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    linkAbortRef.current?.abort();
    const controller = new AbortController();
    linkAbortRef.current = controller;

    setError(null);
    setNeedsUsernameHint(false);
    setDetectedPgnInLink(false);
    setLoading(true);
    setLoadingStage('Memvalidasi tautan game Chess.com...');

    try {
      const res = await resolveChessComGameFromLink({
        rawUrl: gameUrl,
        usernameOverride: playerUsername,
        yearMonth,
        signal: controller.signal,
        onProgress: (stage) => {
          if (linkAbortRef.current === controller) {
            setLoadingStage(stage);
          }
        },
      });
      if (linkAbortRef.current !== controller || controller.signal.aborted) return;

      if (!res.ok) {
        setError(res.error);
        setNeedsUsernameHint(res.needsUsername);
        setDetectedPgnInLink(Boolean(res.looksLikePgn));
        return;
      }

      const item: SavedLinkReviewItem = {
        id: res.game.id,
        savedAtIso: new Date().toISOString(),
        displayUsername: res.displayUsername,
        game: res.game,
        source: 'link',
      };
      setRecentReviews(saveRecentLinkReview(item));
      setActiveReview({
        game: res.game,
        displayUsername: res.displayUsername,
        source: 'link',
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'LINK_ABORTED') return;
      if (linkAbortRef.current === controller) {
        setError(
          err instanceof Error ? err.message : 'Gagal mengambil data pertandingan dari Chess.com.'
        );
      }
    } finally {
      if (linkAbortRef.current === controller) {
        linkAbortRef.current = null;
        setLoading(false);
        setLoadingStage('');
      }
    }
  };

  const handleQuickReviewAsPgn = () => {
    const raw = gameUrl.trim();
    setPgnText(raw);
    setInputTab('pgn');
    setError(null);
    setDetectedPgnInLink(false);
    const res = buildScoutedGameFromPgn(raw);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const item: SavedLinkReviewItem = {
      id: res.game.id,
      savedAtIso: new Date().toISOString(),
      displayUsername: res.displayUsername,
      game: res.game,
      source: 'pgn',
    };
    setRecentReviews(saveRecentLinkReview(item));
    setActiveReview({
      game: res.game,
      displayUsername: res.displayUsername,
      source: 'pgn',
    });
  };

  const handleSubmitPgn = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = buildScoutedGameFromPgn(pgnText);
    if (!res.ok) {
      setError(res.error);
      return;
    }

    const item: SavedLinkReviewItem = {
      id: res.game.id,
      savedAtIso: new Date().toISOString(),
      displayUsername: res.displayUsername,
      game: res.game,
      source: 'pgn',
    };
    setRecentReviews(saveRecentLinkReview(item));
    setActiveReview({
      game: res.game,
      displayUsername: res.displayUsername,
      source: 'pgn',
    });
  };

  const handleReviewCompleted = useCallback(
    (
      reviewedGame: ScoutedGame,
      entry: Omit<LocalGameReviewAccuracy, 'gameKey'>
    ): { updated: boolean; keptChessCom: boolean } => {
      const isOfficialChessCom =
        reviewedGame.accuracySource === 'chesscom' ||
        (reviewedGame.accuracySource === undefined && reviewedGame.playerAccuracy !== null);

      if (isOfficialChessCom) {
        return { updated: false, keptChessCom: true };
      }

      const key = reviewedGame.url || '';
      if (/^https?:\/\//i.test(key)) {
        saveLocalReviewAccuracy({ ...entry, gameKey: key });
      }

      const playerAcc =
        Math.round(
          (reviewedGame.playerColor === 'w' ? entry.whiteAccuracy : entry.blackAccuracy) * 10
        ) / 10;

      const updatedGame: ScoutedGame = {
        ...reviewedGame,
        playerAccuracy: playerAcc,
        accuracySource: 'engine',
        accuracyEngineLabel: entry.engineLabel,
      };

      setActiveReview((prev) => (prev ? { ...prev, game: updatedGame } : prev));
      const matched = recentReviewsRef.current.find(
        (it) => it.id === updatedGame.id || (Boolean(updatedGame.url) && it.game.url === updatedGame.url)
      );
      if (matched) {
        setRecentReviews(saveRecentLinkReview({ ...matched, game: updatedGame }));
      } else {
        setRecentReviews((prev) =>
          prev.map((it) => (it.id === updatedGame.id ? { ...it, game: updatedGame } : it))
        );
      }

      return { updated: true, keptChessCom: false };
    },
    []
  );

  const handleChessComAccuracyFound = useCallback(
    (targetGame: ScoutedGame, whiteAcc: number, blackAcc: number) => {
      const officialAcc =
        Math.round((targetGame.playerColor === 'w' ? whiteAcc : blackAcc) * 10) / 10;
      const upgraded: ScoutedGame = {
        ...targetGame,
        playerAccuracy: officialAcc,
        accuracySource: 'chesscom',
        accuracyEngineLabel: undefined,
      };
      pruneLocalReviewAccuracies([targetGame.url, targetGame.id].filter(Boolean));
      setActiveReview((prev) => (prev ? { ...prev, game: upgraded } : prev));
      const matched = recentReviewsRef.current.find(
        (it) => it.id === upgraded.id || (Boolean(upgraded.url) && it.game.url === upgraded.url)
      );
      if (matched) {
        setRecentReviews(saveRecentLinkReview({ ...matched, game: upgraded }));
      }
    },
    []
  );

  if (activeReview) {
    return (
      <GameReviewView
        game={activeReview.game}
        scoutedDisplayUsername={activeReview.displayUsername}
        boardTheme={boardTheme}
        engineReady={engineReady}
        activeEngineLabel={activeEngineLabel}
        geminiApiKey={geminiApiKey}
        geminiModel={geminiModel}
        onBack={() => setActiveReview(null)}
        backLabel="Kembali ke Review Link"
        onOpenSettings={onOpenSettings}
        onReviewCompleted={handleReviewCompleted}
        onChessComAccuracyFound={handleChessComAccuracyFound}
        onCreateMotionEdit={onCreateMotionEdit}
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Hero & Input Card */}
      <div className="ui-surface border rounded-2xl p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-accent">
              <PlayCircle className="w-4 h-4" />
              Review Game Mandiri (Mendalam D14)
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
              Review Partai dari Link Chess.com atau PGN
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Tempel tautan partai Chess.com (mis.{' '}
              <code className="text-slate-300">chess.com/game/live/...</code>) untuk membedah setiap
              langkah Putih &amp; Hitam dengan Stockfish WASM, EvalBar, akurasi ganda, panah langkah
              terbaik, dan tanya-jawab AI Gemini.
            </p>
          </div>

          <div className="inline-flex rounded-xl ui-surface-deep border border-slate-700 p-1 text-xs self-start md:self-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setInputTab('link');
                setError(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors ${
                inputTab === 'link' ? 'btn-accent shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Link Chess.com
            </button>
            <button
              type="button"
              onClick={() => {
                setInputTab('pgn');
                setError(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors ${
                inputTab === 'pgn' ? 'btn-accent shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Tempel PGN
            </button>
          </div>
        </div>

        {inputTab === 'link' ? (
          <form onSubmit={(e) => void handleSubmitLink(e)} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={gameUrl}
                  onChange={(e) => {
                    setGameUrl(e.target.value);
                    setError(null);
                    setDetectedPgnInLink(false);
                  }}
                  disabled={loading}
                  placeholder="Tempel link partai atau pesan Share Chess.com (mis. https://www.chess.com/game/live/191483493482)"
                  className="w-full rounded-xl ui-surface-deep border border-slate-700 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-accent focus:outline-none disabled:opacity-60"
                />
              </div>
              <button
                type="submit"
                disabled={loading || !gameUrl.trim()}
                className="px-5 py-2.5 rounded-xl btn-accent text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-45 shrink-0"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Mencari...
                  </>
                ) : (
                  <>
                    <Search className="w-4 h-4" />
                    Muat &amp; Review
                  </>
                )}
              </button>
            </div>

            {liveLinkPreview &&
              (liveLinkPreview.extractedFromText || liveLinkPreview.usernameHints.length > 0) && (
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/35 px-3 py-1.5 text-[11px] text-emerald-200 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Link terdeteksi otomatis:{' '}
                    <strong className="font-mono text-white">#{liveLinkPreview.gameId}</strong>
                  </span>
                  {liveLinkPreview.usernameHints.length > 0 && (
                    <span className="text-emerald-300">
                      · Kandidat pemain:{' '}
                      <strong className="font-mono text-white">
                        {liveLinkPreview.usernameHints.join(', ')}
                      </strong>
                    </span>
                  )}
                </div>
              )}

            {/* Optional Username & Month helpers */}
            <div
              className={`grid grid-cols-1 md:grid-cols-12 gap-3 p-3.5 rounded-xl border transition-colors ${
                needsUsernameHint
                  ? 'bg-amber-500/10 border-amber-500/50'
                  : 'ui-surface-deep border-slate-800'
              }`}
            >
              <div className="md:col-span-7 space-y-1.5">
                <label
                  htmlFor="link-review-username"
                  className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5 text-accent" />
                  Username Salah Satu Pemain (Putih atau Hitam)
                  <span className="text-[10px] font-normal text-slate-400">
                    {needsUsernameHint ? '(diperlukan)' : '(opsional jika sudah pernah di-scout)'}
                  </span>
                </label>
                <input
                  id="link-review-username"
                  type="text"
                  value={playerUsername}
                  onChange={(e) => {
                    setPlayerUsername(e.target.value);
                    setError(null);
                  }}
                  disabled={loading}
                  placeholder="Contoh: TheGreatTomo (boleh juga tempel link profil)"
                  className="w-full rounded-lg bg-slate-950/70 border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                {recentUsers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10px] text-slate-500">Akun terakhir:</span>
                    {recentUsers.slice(0, 5).map((u) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setPlayerUsername(u)}
                        className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors ${
                          playerUsername.toLowerCase() === u.toLowerCase()
                            ? 'bg-accent-soft border-accent text-accent-light'
                            : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-accent'
                        }`}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="md:col-span-5 space-y-1.5">
                <label
                  htmlFor="link-review-month"
                  className="text-xs font-semibold text-slate-200 flex items-center gap-1.5"
                >
                  <Calendar className="w-3.5 h-3.5 text-accent" />
                  Bulan Partai (Opsional)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="link-review-month"
                    type="month"
                    value={yearMonth}
                    onChange={(e) => setYearMonth(e.target.value)}
                    disabled={loading}
                    className="flex-1 rounded-lg bg-slate-950/70 border border-slate-700 focus:border-accent focus:outline-none px-3 py-2 text-xs text-white font-mono"
                  />
                  {yearMonth && (
                    <button
                      type="button"
                      onClick={() => setYearMonth('')}
                      className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300"
                    >
                      Otomatis
                    </button>
                  )}
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed">
                  Biarkan kosong untuk mencari otomatis 6 bulan terbaru, atau pilih bulan tertentu
                  untuk partai lama.
                </p>
              </div>
            </div>

            {loading && loadingStage && (
              <div className="rounded-xl bg-accent-soft border border-accent px-3.5 py-2.5 text-xs text-accent-light flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>{loadingStage}</span>
              </div>
            )}

            <div className="rounded-xl ui-surface-deep border border-slate-800/80 px-3.5 py-2.5 text-[11px] text-slate-400 flex items-start gap-2 leading-relaxed">
              <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <span>
                Karena API publik resmi Chess.com (<code>api.chess.com/pub</code>) hanya membuka
                arsip per pemain, Karsa Catur otomatis mengecek cache Scouting &amp; parameter{' '}
                <code>?username=</code> terlebih dahulu. Untuk link polos dari pemain baru, cukup
                isi username salah satu pemain (Putih/Hitam) atau gunakan tab{' '}
                <button
                  type="button"
                  onClick={() => setInputTab('pgn')}
                  className="text-accent hover:underline font-semibold"
                >
                  Tempel PGN
                </button>
                .
              </span>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitPgn} className="space-y-3">
            <textarea
              rows={7}
              value={pgnText}
              onChange={(e) => {
                setPgnText(e.target.value);
                setError(null);
              }}
              placeholder={`[Event "Live Chess"]\n[White "Pemain1"]\n[Black "Pemain2"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...`}
              className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent focus:outline-none p-3.5 text-xs font-mono text-slate-100 placeholder:text-slate-500"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                Mendukung PGN dari Chess.com (Share → PGN), Lichess, maupun catatan turnamen OTB.
              </span>
              <button
                type="submit"
                disabled={!pgnText.trim()}
                className="px-5 py-2.5 rounded-xl btn-accent text-sm font-bold inline-flex items-center gap-2 disabled:opacity-45"
              >
                <PlayCircle className="w-4 h-4" />
                Review PGN (Mendalam D14)
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-3 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {detectedPgnInLink && (
              <button
                type="button"
                onClick={handleQuickReviewAsPgn}
                className="px-3 py-1.5 rounded-lg btn-accent text-xs font-bold inline-flex items-center gap-1.5 shrink-0 self-start sm:self-center"
              >
                <FileText className="w-3.5 h-3.5" />
                Review sebagai PGN
              </button>
            )}
          </div>
        )}
      </div>

      {/* Recently Reviewed Links / PGNs */}
      {recentReviews.length > 0 && (
        <div className="ui-surface border rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">
              Terakhir Direview dari Link / PGN ({recentReviews.length})
            </h3>
            <span className="text-[11px] text-slate-400">
              Tersimpan lokal di browser ini
            </span>
          </div>
          <div className="divide-y divide-slate-800/80">
            {recentReviews.map((item) => {
              const g = item.game;
              const whiteName = g.playerColor === 'w' ? item.displayUsername : g.opponentUsername;
              const blackName = g.playerColor === 'b' ? item.displayUsername : g.opponentUsername;
              const whiteRating = g.playerColor === 'w' ? g.playerRating : g.opponentRating;
              const blackRating = g.playerColor === 'b' ? g.playerRating : g.opponentRating;
              return (
                <div
                  key={item.id}
                  className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-800/20 transition-colors"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-white">
                      <span className="px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-mono text-slate-300 uppercase">
                        {item.source === 'pgn' ? 'PGN' : TIME_CLASS_LABELS[g.timeClass]}
                      </span>
                      <span className="truncate">
                        {whiteName}
                        {whiteRating ? ` (${whiteRating})` : ''} vs {blackName}
                        {blackRating ? ` (${blackRating})` : ''}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-mono text-accent-light">{g.eco}</span>
                      <span className="truncate max-w-[260px]">{g.openingName}</span>
                      <span>· {g.moveCount} langkah</span>
                      <span>· {formatDateShort(g.endTimeUnix)}</span>
                      {g.playerAccuracy !== null && (
                        <span className="font-mono text-slate-200">
                          · Akurasi {g.playerAccuracy}%
                          {g.accuracySource === 'engine' && g.accuracyEngineLabel
                            ? ` (${g.accuracyEngineLabel})`
                            : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setActiveReview({
                          game: item.game,
                          displayUsername: item.displayUsername,
                          source: item.source,
                        })
                      }
                      className="px-3 py-1.5 rounded-lg btn-accent text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <PlayCircle className="w-3.5 h-3.5" />
                      Buka Review
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecentReviews(deleteRecentLinkReview(item.id))}
                      title="Hapus dari daftar"
                      className="p-1.5 rounded-lg ui-surface-deep border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-300"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
