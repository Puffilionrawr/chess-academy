import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crown,
  Lightbulb,
  Play,
  RotateCcw,
  ShieldCheck,
  Swords,
  Target,
  Trophy,
} from 'lucide-react';
import { ACADEMY_LESSONS } from '../data/curriculum';
import { playChessSfx } from '../services/chessSfx';
import type { AcademyLesson, BoardArrow, LessonCategory, PieceColor, PieceType } from '../types/chess';
import { computeMaterialSummary } from '../utils/material';
import type { AcademyProgress } from '../utils/storage';
import { ChessBoard, type BoardTheme } from './ChessBoard';
import { MaterialStrip } from './MaterialStrip';

interface AcademyViewProps {
  progress: AcademyProgress;
  boardTheme: BoardTheme;
  onMarkDrillSolved: (drillId: string, lessonId: string, lessonDrillIds?: string[]) => void;
  onMarkLessonCompleted: (lessonId: string) => void;
  onOpenExplorer?: () => void;
}

const CATEGORY_ORDER: LessonCategory[] = ['opening', 'tactics', 'strategy', 'endgame'];

const CATEGORY_META: Record<
  LessonCategory,
  { label: string; icon: React.ReactNode; badgeClass: string; description: string }
> = {
  opening: {
    label: 'Pembukaan',
    icon: <Compass className="w-4 h-4" />,
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    description: 'Prinsip awal, kontrol pusat, dan pembukaan klasik',
  },
  tactics: {
    label: 'Taktik',
    icon: <Swords className="w-4 h-4" />,
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    description: 'Garpu, paku, tusuk sate, dan pola skakmat paksa',
  },
  strategy: {
    label: 'Strategi Middlegame',
    icon: <Target className="w-4 h-4" />,
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    description: 'Pos terdepan, file terbuka, baris ke-7, dan struktur pion',
  },
  endgame: {
    label: 'Endgame',
    icon: <Crown className="w-4 h-4" />,
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    description: 'Oposisi raja, petak kunci, Posisi Philidor, dan Lucena',
  },
};

const LEVEL_COLORS: Record<AcademyLesson['level'], string> = {
  Dasar: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Menengah: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Lanjutan: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Mahir: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
};

export const AcademyView: React.FC<AcademyViewProps> = ({
  progress,
  boardTheme,
  onMarkDrillSolved,
  onMarkLessonCompleted,
  onOpenExplorer,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<LessonCategory | 'all'>('all');
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [tab, setTab] = useState<'demo' | 'drills'>('demo');

  // Demo state
  const [demoStepIdx, setDemoStepIdx] = useState(0); // 0 = startFen, 1..N = after demoSteps[i-1]
  const [isAutoPlaying, setIsAutoPlaying] = useState(false);

  // Drill state
  const [drillIdx, setDrillIdx] = useState(0);
  const [drillFen, setDrillFen] = useState('');
  const [drillPly, setDrillPly] = useState(0); // next expected index in solutionUci (even = player move)
  const [drillPlayedUcis, setDrillPlayedUcis] = useState<string[]>([]);
  const [drillLastMove, setDrillLastMove] = useState<{ from: string; to: string } | null>(null);
  const [drillStatus, setDrillStatus] = useState<'playing' | 'wrong' | 'solved'>('playing');
  const [drillFeedback, setDrillFeedback] = useState('');
  const [showHint, setShowHint] = useState(false);
  const oppReplyTimerRef = useRef<number | null>(null);
  const drillGenRef = useRef<number>(0);

  const clearOppReplyTimer = useCallback(() => {
    drillGenRef.current += 1;
    if (oppReplyTimerRef.current !== null) {
      window.clearTimeout(oppReplyTimerRef.current);
      oppReplyTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      if (oppReplyTimerRef.current !== null) {
        window.clearTimeout(oppReplyTimerRef.current);
        oppReplyTimerRef.current = null;
      }
    };
  }, []);

  const activeLesson = useMemo(
    () => ACADEMY_LESSONS.find((l) => l.id === activeLessonId) ?? null,
    [activeLessonId]
  );

  const activeDrill = activeLesson ? activeLesson.drills[drillIdx] ?? activeLesson.drills[0] : null;

  // Reset drill state whenever lesson or drill index changes
  useEffect(() => {
    clearOppReplyTimer();
    if (!activeDrill) return;
    setDrillFen(activeDrill.fen);
    setDrillPly(0);
    setDrillPlayedUcis([]);
    setDrillLastMove(null);
    setDrillStatus('playing');
    setDrillFeedback('');
    setShowHint(false);
  }, [activeDrill, clearOppReplyTimer]);

  // Auto-play demo steps
  useEffect(() => {
    if (!isAutoPlaying || !activeLesson) return;
    if (demoStepIdx >= activeLesson.demoSteps.length) {
      setIsAutoPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setDemoStepIdx((prev) => prev + 1);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isAutoPlaying, demoStepIdx, activeLesson]);

  const demoBoardState = useMemo(() => {
    if (!activeLesson) {
      return { fen: new Chess().fen(), lastMove: null, arrows: [] as BoardArrow[], currentStep: null };
    }
    const chess = new Chess(activeLesson.demoStartFen);
    let lastMove: { from: string; to: string } | null = null;
    for (let i = 0; i < demoStepIdx && i < activeLesson.demoSteps.length; i++) {
      const uci = activeLesson.demoSteps[i].uci;
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (move) {
        lastMove = { from: move.from, to: move.to };
      }
    }
    const currentStep = demoStepIdx > 0 ? activeLesson.demoSteps[demoStepIdx - 1] : null;
    return {
      fen: chess.fen(),
      lastMove,
      arrows: currentStep?.arrows ?? [],
      currentStep,
    };
  }, [activeLesson, demoStepIdx]);

  const demoMaterial = useMemo(() => {
    if (!activeLesson) {
      return computeMaterialSummary({ currentFen: demoBoardState.fen });
    }
    return computeMaterialSummary({
      currentFen: demoBoardState.fen,
      startFen: activeLesson.demoStartFen,
      uciMoves: activeLesson.demoSteps.slice(0, demoStepIdx).map((s) => s.uci),
    });
  }, [activeLesson, demoBoardState.fen, demoStepIdx]);

  const drillMaterial = useMemo(() => {
    const startFen = activeDrill?.fen;
    const currentFen = drillFen || startFen || new Chess().fen();
    return computeMaterialSummary({
      currentFen,
      startFen,
      uciMoves: drillPlayedUcis,
    });
  }, [activeDrill, drillFen, drillPlayedUcis]);

  const totalDrillsCount = useMemo(
    () => ACADEMY_LESSONS.reduce((sum, l) => sum + l.drills.length, 0),
    []
  );

  const openLesson = (lesson: AcademyLesson) => {
    setActiveLessonId(lesson.id);
    setTab('demo');
    setDemoStepIdx(0);
    setIsAutoPlaying(false);
    setDrillIdx(0);
  };

  const handleDrillMove = (from: string, to: string, promotion?: PieceType) => {
    if (!activeLesson || !activeDrill || drillStatus === 'solved') return false;
    if (drillPly % 2 !== 0) return false; // Waiting for opponent auto-reply

    const playedUci = `${from}${to}${promotion ?? ''}`;
    const expectedUci = activeDrill.solutionUci[drillPly];
    const isAcceptedAlt =
      drillPly === 0 &&
      activeDrill.acceptedFirstMovesUci !== undefined &&
      activeDrill.acceptedFirstMovesUci.includes(playedUci);

    const chess = new Chess(drillFen);
    const legal = chess.move({ from, to, promotion });
    if (!legal) return false;

    if (playedUci !== expectedUci && !isAcceptedAlt) {
      playChessSfx('drillWrong');
      setDrillStatus('wrong');
      setDrillFeedback(
        `Langkah ${legal.san} belum optimal untuk tujuan latihan ini. Evaluasi ulang ancaman dan prinsip materinya, atau klik Petunjuk.`
      );
      return false;
    }

    // Correct player move!
    const nextFenAfterPlayer = chess.fen();
    setDrillFen(nextFenAfterPlayer);
    setDrillPlayedUcis((prev) => [...prev, playedUci]);
    setDrillLastMove({ from, to });
    setShowHint(false);

    const isCompleted = drillPly + 1 >= activeDrill.solutionUci.length || (isAcceptedAlt && playedUci !== expectedUci);
    if (isCompleted) {
      playChessSfx('drillCorrect');
      setDrillStatus('solved');
      setDrillFeedback(activeDrill.successExplanation);
      setDrillPly(activeDrill.solutionUci.length);
      onMarkDrillSolved(
        activeDrill.id,
        activeLesson.id,
        activeLesson.drills.map((d) => d.id)
      );
      return true;
    }

    // Play opponent's automatic response after a short beat (cancelled cleanly on reset/switch/unmount)
    playChessSfx(legal.captured ? 'capture' : 'move');
    setDrillStatus('playing');
    setDrillFeedback(`Bagus (${legal.san})! Lanjutkan perhitunganmu setelah balasan lawan...`);
    const nextOppPly = drillPly + 1;
    setDrillPly(nextOppPly);

    clearOppReplyTimer();
    const myGen = drillGenRef.current;
    const expectedOppUci = activeDrill.solutionUci[nextOppPly];
    oppReplyTimerRef.current = window.setTimeout(() => {
      oppReplyTimerRef.current = null;
      if (drillGenRef.current !== myGen || !expectedOppUci) return;
      const oppChess = new Chess(nextFenAfterPlayer);
      let oppMove;
      try {
        oppMove = oppChess.move({
          from: expectedOppUci.slice(0, 2),
          to: expectedOppUci.slice(2, 4),
          promotion: expectedOppUci[4],
        });
      } catch {
        oppMove = null;
      }
      if (oppMove) {
        setDrillFen(oppChess.fen());
        setDrillPlayedUcis((prev) => [...prev, expectedOppUci]);
        setDrillLastMove({ from: oppMove.from, to: oppMove.to });
        setDrillPly(nextOppPly + 1);
      }
    }, 420);

    return true;
  };

  const resetCurrentDrill = () => {
    clearOppReplyTimer();
    if (!activeDrill) return;
    setDrillFen(activeDrill.fen);
    setDrillPly(0);
    setDrillPlayedUcis([]);
    setDrillLastMove(null);
    setDrillStatus('playing');
    setDrillFeedback('');
    setShowHint(false);
  };

  const revealDrillSolution = () => {
    if (!activeDrill) return;
    const chess = new Chess(activeDrill.fen);
    const sanSeq: string[] = [];
    for (const uci of activeDrill.solutionUci) {
      const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (m) sanSeq.push(m.san);
    }
    setShowHint(true);
    setDrillStatus((prev) => (prev === 'wrong' ? 'playing' : prev));
    setDrillFeedback(`Urutan solusi: ${sanSeq.join(' -> ')}. Coba eksekusi langsung di papan agar melekat di ingatan!`);
  };

  // =========================================================================
  // LESSON WORKSPACE VIEW
  // =========================================================================
  if (activeLesson) {
    const catMeta = CATEGORY_META[activeLesson.category];
    const isLessonDone = progress.completedLessonIds.includes(activeLesson.id);
    const solvedInLesson = activeLesson.drills.filter((d) => progress.solvedDrillIds.includes(d.id)).length;

    return (
      <div className="space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setIsAutoPlaying(false);
              setActiveLessonId(null);
            }}
            className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white bg-slate-900 border border-slate-800 hover:border-slate-700 px-3.5 py-2 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Kembali ke Kurikulum
          </button>

          <div className="flex items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border ${catMeta.badgeClass}`}>
              {catMeta.icon}
              {catMeta.label}
            </span>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${LEVEL_COLORS[activeLesson.level]}`}>
              {activeLesson.level}
            </span>
            {isLessonDone && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Selesai
              </span>
            )}
          </div>
        </div>

        {/* Lesson header + Mode Switcher */}
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-white">
              {activeLesson.order}. {activeLesson.title}
            </h2>
            <p className="text-sm text-slate-400 mt-1">{activeLesson.subtitle}</p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-950 border border-slate-800 self-start lg:self-center">
            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setTab('demo');
              }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 ${
                tab === 'demo'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              Teori & Demonstrasi
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAutoPlaying(false);
                setTab('drills');
              }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all flex items-center gap-2 ${
                tab === 'drills'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Trophy className="w-4 h-4" />
              Latihan Praktik ({solvedInLesson}/{activeLesson.drills.length})
            </button>
          </div>
        </div>

        {/* Main 2-column Interactive Area */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Interactive Board */}
          <div className="lg:col-span-6 xl:col-span-5 space-y-3">
            {tab === 'demo' ? (
              <>
                {(() => {
                  const topCol: PieceColor = activeLesson.demoOrientation === 'w' ? 'b' : 'w';
                  const botCol: PieceColor = activeLesson.demoOrientation;
                  const isCustomStart =
                    activeLesson.demoStartFen.split(' ')[0] !==
                    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
                  return (
                    <>
                      <MaterialStrip
                        side={demoMaterial[topCol]}
                        opponentBoardPoints={demoMaterial[botCol].boardPoints}
                        showBoardPointsFallback={isCustomStart}
                      />
                      <ChessBoard
                        fen={demoBoardState.fen}
                        orientation={activeLesson.demoOrientation}
                        interactive={false}
                        lastMove={demoBoardState.lastMove}
                        arrows={demoBoardState.arrows}
                        theme={boardTheme}
                      />
                      <MaterialStrip
                        side={demoMaterial[botCol]}
                        opponentBoardPoints={demoMaterial[topCol].boardPoints}
                        showBoardPointsFallback={isCustomStart}
                      />
                    </>
                  );
                })()}
                {/* Demo playback controls */}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setIsAutoPlaying(false);
                        setDemoStepIdx(0);
                      }}
                      disabled={demoStepIdx === 0}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                      title="Ulangi dari awal"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAutoPlaying(false);
                        setDemoStepIdx((p) => Math.max(0, p - 1));
                      }}
                      disabled={demoStepIdx === 0}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                      title="Langkah sebelumnya"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (demoStepIdx >= activeLesson.demoSteps.length) {
                          setDemoStepIdx(0);
                        }
                        setIsAutoPlaying((p) => !p);
                      }}
                      className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {isAutoPlaying ? 'Jeda' : 'Putar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAutoPlaying(false);
                        setDemoStepIdx((p) => Math.min(activeLesson.demoSteps.length, p + 1));
                      }}
                      disabled={demoStepIdx >= activeLesson.demoSteps.length}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200"
                      title="Langkah berikutnya"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    Langkah {demoStepIdx} / {activeLesson.demoSteps.length}
                  </span>
                </div>
              </>
            ) : activeDrill ? (
              <>
                {(() => {
                  const topCol: PieceColor = activeDrill.playerColor === 'w' ? 'b' : 'w';
                  const botCol: PieceColor = activeDrill.playerColor;
                  return (
                    <>
                      <MaterialStrip
                        side={drillMaterial[topCol]}
                        opponentBoardPoints={drillMaterial[botCol].boardPoints}
                        showBoardPointsFallback
                      />
                      <ChessBoard
                        fen={drillFen || activeDrill.fen}
                        orientation={activeDrill.playerColor}
                        interactive={drillStatus !== 'solved' && drillPly % 2 === 0}
                        allowedMoveColor={activeDrill.playerColor}
                        lastMove={drillLastMove}
                        arrows={showHint ? activeDrill.arrowsOnHint ?? [] : []}
                        theme={boardTheme}
                        onMove={handleDrillMove}
                      />
                      <MaterialStrip
                        side={drillMaterial[botCol]}
                        opponentBoardPoints={drillMaterial[topCol].boardPoints}
                        showBoardPointsFallback
                      />
                    </>
                  );
                })()}
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={resetCurrentDrill}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Ulangi
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHint(true)}
                      disabled={drillStatus === 'solved'}
                      className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      Petunjuk
                    </button>
                    <button
                      type="button"
                      onClick={revealDrillSolution}
                      disabled={drillStatus === 'solved'}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium disabled:opacity-40"
                    >
                      Lihat Solusi
                    </button>
                  </div>
                  <span className="text-xs font-mono text-slate-400">
                    Giliran: {activeDrill.playerColor === 'w' ? 'Putih' : 'Hitam'}
                  </span>
                </div>
              </>
            ) : null}
          </div>

          {/* Right: Theory / Drill Panel */}
          <div className="lg:col-span-6 xl:col-span-7 space-y-4">
            {tab === 'demo' ? (
              <>
                {/* Live Demo Annotation Box */}
                <div className="bg-slate-900 border border-emerald-500/30 rounded-2xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                      Penjelasan Papan Demonstrasi
                    </span>
                    {demoBoardState.currentStep && (
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                        {demoBoardState.currentStep.san}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {demoBoardState.currentStep
                      ? demoBoardState.currentStep.explanation
                      : 'Klik "Langkah berikutnya" atau "Putar" untuk melihat urutan langkah dan penjelasan prinsip langsung di atas papan.'}
                  </p>
                  {/* Step pills */}
                  <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-800">
                    {activeLesson.demoSteps.map((step, i) => (
                      <button
                        key={`${step.uci}-${i}`}
                        type="button"
                        onClick={() => {
                          setIsAutoPlaying(false);
                          setDemoStepIdx(i + 1);
                        }}
                        className={`px-2 py-1 rounded text-xs font-mono transition-colors ${
                          demoStepIdx === i + 1
                            ? 'bg-emerald-600 text-white font-bold'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {i + 1}. {step.san}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Summary & Principles */}
                <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-1.5">
                      Ringkasan Konsep
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{activeLesson.summary}</p>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-1.5 mb-2">
                      <ShieldCheck className="w-4 h-4" />
                      Prinsip Inti yang Harus Dikuasai
                    </h3>
                    <ul className="space-y-2">
                      {activeLesson.keyPrinciples.map((item, idx) => (
                        <li key={idx} className="text-sm text-slate-200 flex items-start gap-2.5 leading-relaxed">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-2 border-t border-slate-800">
                    <h3 className="text-sm font-bold text-rose-400 flex items-center gap-1.5 mb-2">
                      <AlertTriangle className="w-4 h-4" />
                      Kesalahan Umum yang Harus Dihindari
                    </h3>
                    <ul className="space-y-2">
                      {activeLesson.commonMistakes.map((item, idx) => (
                        <li key={idx} className="text-sm text-slate-300 flex items-start gap-2.5 leading-relaxed">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => onMarkLessonCompleted(activeLesson.id)}
                      className="text-xs font-semibold text-slate-400 hover:text-emerald-300 transition-colors"
                    >
                      {isLessonDone ? 'Materi ini sudah ditandai selesai' : 'Tandai teori sudah dibaca'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab('drills')}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                    >
                      Lanjut ke Latihan Praktik
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : activeDrill ? (
              <div className="space-y-4">
                {/* Drill selector pills */}
                <div className="flex flex-wrap gap-2">
                  {activeLesson.drills.map((d, idx) => {
                    const solved = progress.solvedDrillIds.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDrillIdx(idx)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all inline-flex items-center gap-1.5 ${
                          drillIdx === idx
                            ? 'bg-emerald-600/20 border-emerald-500 text-emerald-200'
                            : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {solved && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                        Latihan {idx + 1}: {d.title}
                      </button>
                    );
                  })}
                </div>

                {/* Active Drill Prompt Card */}
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                        Tantangan Praktik
                      </span>
                      <h3 className="text-lg font-bold text-white mt-1">{activeDrill.title}</h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={resetCurrentDrill}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Ulangi
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowHint(true)}
                        disabled={drillStatus === 'solved'}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                      >
                        <Lightbulb className="w-3.5 h-3.5" />
                        Petunjuk
                      </button>
                      <button
                        type="button"
                        onClick={revealDrillSolution}
                        disabled={drillStatus === 'solved'}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium disabled:opacity-40"
                      >
                        Lihat Solusi
                      </button>
                    </div>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{activeDrill.prompt}</p>

                  {showHint && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-sm text-amber-200">
                      <span className="font-semibold text-amber-300 block mb-0.5">Petunjuk:</span>
                      {activeDrill.hint}
                    </div>
                  )}

                  {drillFeedback && (
                    <div
                      className={`rounded-xl p-4 text-sm leading-relaxed border ${
                        drillStatus === 'solved'
                          ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-100'
                          : drillStatus === 'wrong'
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                          : 'bg-sky-500/10 border-sky-500/30 text-sky-200'
                      }`}
                    >
                      {drillFeedback}
                    </div>
                  )}

                  {drillStatus === 'solved' && (
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      {drillIdx + 1 < activeLesson.drills.length ? (
                        <button
                          type="button"
                          onClick={() => setDrillIdx((p) => p + 1)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-1.5"
                        >
                          Latihan Berikutnya
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveLessonId(null)}
                          className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold inline-flex items-center gap-1.5"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Semua Latihan Modul Selesai! Kembali ke Kurikulum
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // CURRICULUM CATALOG VIEW
  // =========================================================================
  const visibleCategories: LessonCategory[] =
    selectedCategory === 'all' ? CATEGORY_ORDER : [selectedCategory];

  const solvedDrillsPct =
    totalDrillsCount > 0 ? Math.round((progress.solvedDrillIds.length / totalDrillsCount) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner + Progress */}
      <div className="ui-surface border rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-5">
        <div className="max-w-2xl">
          <h2 className="text-xl sm:text-2xl font-bold text-white">
            Akademi Catur Terstruktur (Dasar ke Mahir)
          </h2>
          <p className="text-sm text-slate-400 mt-1.5 leading-relaxed">
            Setiap modul menggabungkan teori ringkas, demonstrasi papan langkah demi langkah, dan latihan praktik
            interaktif agar konsep benar-benar menempel saat bertanding.
          </p>
          {onOpenExplorer && (
            <button
              type="button"
              onClick={onOpenExplorer}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg btn-accent-soft border"
            >
              <Compass className="w-3.5 h-3.5" />
              Ingin cek variasi pembukaan lain? Buka Opening Explorer →
            </button>
          )}
        </div>

        <div className="ui-surface-deep border border-slate-800 rounded-xl p-4 min-w-[230px]">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1.5">
            <span>Progres Latihan Praktik</span>
            <span className="font-mono font-bold text-accent">{solvedDrillsPct}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
            <div
              style={{ width: `${solvedDrillsPct}%`, backgroundColor: 'var(--accent-500)' }}
              className="h-full transition-all duration-500"
            />
          </div>
          <div className="flex items-center justify-between gap-3 text-[11px] text-slate-500 mt-2 font-mono">
            <span>
              {progress.solvedDrillIds.length}/{totalDrillsCount} latihan selesai
            </span>
            <span className="shrink-0">
              {progress.completedLessonIds.length}/{ACADEMY_LESSONS.length} modul
            </span>
          </div>
        </div>
      </div>

      {/* Category Filters */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedCategory('all')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
            selectedCategory === 'all'
              ? 'btn-accent border-transparent'
              : 'ui-surface text-slate-300 border-slate-800 hover:border-slate-700'
          }`}
        >
          Semua Modul ({ACADEMY_LESSONS.length})
        </button>
        {CATEGORY_ORDER.map((cat) => {
          const meta = CATEGORY_META[cat];
          const count = ACADEMY_LESSONS.filter((l) => l.category === cat).length;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors inline-flex items-center gap-2 ${
                selectedCategory === cat
                  ? 'btn-accent border-transparent'
                  : 'ui-surface text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              {meta.icon}
              {meta.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Structured Curriculum Sections */}
      <div className="space-y-8">
        {visibleCategories.map((cat) => {
          const catMeta = CATEGORY_META[cat];
          const sectionLessons = ACADEMY_LESSONS.filter((l) => l.category === cat);
          if (sectionLessons.length === 0) return null;

          const firstOrder = sectionLessons[0].order;
          const lastOrder = sectionLessons[sectionLessons.length - 1].order;
          const rangeLabel =
            firstOrder === lastOrder ? `Modul ${firstOrder}` : `Modul ${firstOrder}–${lastOrder}`;
          const completedInSection = sectionLessons.filter((lesson) => {
            const solvedCount = lesson.drills.filter((d) => progress.solvedDrillIds.includes(d.id)).length;
            return progress.completedLessonIds.includes(lesson.id) || solvedCount === lesson.drills.length;
          }).length;

          return (
            <section key={cat} data-academy-section={cat} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 inline-flex items-center justify-center w-9 h-9 rounded-xl border shrink-0 ${catMeta.badgeClass}`}
                  >
                    {catMeta.icon}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base sm:text-lg font-bold text-white">{catMeta.label}</h3>
                      <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md ui-surface-deep border border-slate-700 text-slate-300">
                        {rangeLabel}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">{catMeta.description}</p>
                  </div>
                </div>

                <span className="text-xs font-mono text-slate-400">
                  {completedInSection}/{sectionLessons.length} tuntas
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {sectionLessons.map((lesson) => {
                  const solvedCount = lesson.drills.filter((d) => progress.solvedDrillIds.includes(d.id)).length;
                  const isCompleted =
                    progress.completedLessonIds.includes(lesson.id) || solvedCount === lesson.drills.length;

                  return (
                    <button
                      key={lesson.id}
                      type="button"
                      data-lesson-order={lesson.order}
                      onClick={() => openLesson(lesson)}
                      className="text-left group bg-slate-900/80 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-5 transition-all flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${catMeta.badgeClass}`}>
                            {catMeta.icon}
                            {catMeta.label}
                          </span>
                          <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${LEVEL_COLORS[lesson.level]}`}>
                            {lesson.level}
                          </span>
                        </div>

                        <div>
                          <h4 className="text-base font-bold text-white group-hover:text-emerald-300 transition-colors">
                            {lesson.order}. {lesson.title}
                          </h4>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">{lesson.subtitle}</p>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        <span className="text-slate-400 font-mono">
                          {solvedCount}/{lesson.drills.length} latihan • ~{lesson.estimatedMinutes} mnt
                        </span>
                        {isCompleted ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            Tuntas
                          </span>
                        ) : (
                          <span className="font-semibold text-emerald-400 group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
                            Mulai
                            <ChevronRight className="w-4 h-4" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
