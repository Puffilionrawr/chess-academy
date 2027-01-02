import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Cpu,
  Download,
  FileText,
  Film,
  Flame,
  Loader2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  analyzeFullGameWithStockfish,
  parsePgnForReview,
} from '../services/gameReviewAnalyzer';
import {
  type AnalyzedAudioTrack,
  MotionPreviewAudioPlayer,
  decodeAndAnalyzeAudioFile,
} from '../services/motionAudioEngine';
import { MotionChessRenderer } from '../services/motionRenderer';
import {
  type ExportCapabilityReport,
  detectExportCapabilities,
  exportMotionChessVideo,
  triggerMotionVideoDownload,
} from '../services/motionVideoExporter';
import type {
  MotionAspectRatio,
  MotionEditConfig,
  MotionEditSource,
  MotionExportProgress,
  MotionExportResult,
  MotionPace,
  MotionPieceStyle,
  MotionPresetId,
  MotionQualityPreset,
} from '../types/motionEdit';
import {
  CURATED_SHOWCASE_SEEDS,
  MOTION_PRESETS,
  MOTION_PRESET_LIST,
  buildMotionTimeline,
  buildShowcaseSource,
  createDefaultMotionConfig,
  getExportResolution,
  moveRecordsToMotionSource,
  parsePgnToMotionSource,
} from '../utils/motionTimeline';

export interface PersistedMotionStudioState {
  source: MotionEditSource;
  config: MotionEditConfig;
  playheadSec: number;
}

interface MotionEditStudioViewProps {
  initialSource: MotionEditSource | null;
  engineReady: boolean;
  onClearInitialSource?: () => void;
  persistedState?: PersistedMotionStudioState | null;
  onPersistState?: (state: PersistedMotionStudioState) => void;
}

type InspectorTab = 'style' | 'clip' | 'audio' | 'export';

function getPreviewCanvasDimensions(aspect: MotionAspectRatio): { width: number; height: number } {
  if (aspect === '9:16') return { width: 540, height: 960 };
  if (aspect === '1:1') return { width: 640, height: 640 };
  return { width: 960, height: 540 };
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return mins > 0 ? `${mins}:${rem.toFixed(1).padStart(4, '0')}` : `${rem.toFixed(1)}s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const MotionEditStudioView: React.FC<MotionEditStudioViewProps> = ({
  initialSource,
  engineReady,
  onClearInitialSource,
  persistedState,
  onPersistState,
}) => {
  const [source, setSource] = useState<MotionEditSource>(() =>
    initialSource ?? persistedState?.source ?? buildShowcaseSource('opera-game')
  );
  const [config, setConfig] = useState<MotionEditConfig>(() => {
    if (initialSource) {
      return createDefaultMotionConfig(initialSource, persistedState?.config.preset ?? 'monochrome-flash');
    }
    if (persistedState?.config) {
      return persistedState.config;
    }
    return createDefaultMotionConfig(buildShowcaseSource('opera-game'), 'monochrome-flash');
  });
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('style');

  // Sync incoming handoff from Review / Post-Game into Studio
  useEffect(() => {
    if (!initialSource) return;
    setSource(initialSource);
    setConfig((prev) => ({
      ...createDefaultMotionConfig(initialSource, prev.preset),
      pieceStyle: prev.pieceStyle,
      cinematicPostFx: prev.cinematicPostFx,
      beatSyncEnabled: prev.beatSyncEnabled,
      audioBeatTimesSec: prev.audioBeatTimesSec,
      aspectRatio: prev.aspectRatio,
      quality: prev.quality,
    }));
    setPlayheadSec(0);
    setIsPlaying(false);
    setLastExportResult(null);
    onClearInitialSource?.();
  }, [initialSource, onClearInitialSource]);

  const plan = useMemo(() => buildMotionTimeline(source, config), [source, config]);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(() =>
    initialSource ? 0 : persistedState?.playheadSec ?? 0
  );
  const [muted, setMuted] = useState(false);
  const [isWebGLActive, setIsWebGLActive] = useState(true);
  const [currentPhaseLabel, setCurrentPhaseLabel] = useState<string>('Intro');

  // PGN import state
  const [pgnInput, setPgnInput] = useState('');
  const [pgnError, setPgnError] = useState<string | null>(null);

  // Stockfish scan state
  const [sfScanning, setSfScanning] = useState(false);
  const [sfProgress, setSfProgress] = useState<{ done: number; total: number } | null>(null);
  const [sfError, setSfError] = useState<string | null>(null);
  const sfAbortRef = useRef<AbortController | null>(null);

  // Local audio track state
  const [audioTrack, setAudioTrack] = useState<AnalyzedAudioTrack | null>(null);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  // Video export state
  const [capabilities, setCapabilities] = useState<ExportCapabilityReport | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<MotionExportProgress | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [lastExportResult, setLastExportResult] = useState<MotionExportResult | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  // Refs for preview canvas, Three.js renderer, audio player, and animation loop
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<MotionChessRenderer | null>(null);
  const audioPlayerRef = useRef<MotionPreviewAudioPlayer | null>(null);
  const playheadRef = useRef<number>(initialSource ? 0 : persistedState?.playheadSec ?? 0);
  const rafRef = useRef<number>(0);
  const lastFrameWallMsRef = useRef<number>(0);
  const sourceRef = useRef(source);
  const planRef = useRef(plan);
  const configRef = useRef(config);
  const onPersistStateRef = useRef(onPersistState);

  useEffect(() => {
    onPersistStateRef.current = onPersistState;
  }, [onPersistState]);

  useEffect(() => {
    sourceRef.current = source;
    planRef.current = plan;
    configRef.current = config;
    onPersistStateRef.current?.({
      source,
      config,
      playheadSec: playheadRef.current,
    });
  }, [source, plan, config]);

  // Persist final playhead cleanly when leaving the Studio tab (frees WebGL without losing work)
  useEffect(() => {
    return () => {
      onPersistStateRef.current?.({
        source: sourceRef.current,
        config: configRef.current,
        playheadSec: playheadRef.current,
      });
    };
  }, []);

  useEffect(() => {
    playheadRef.current = playheadSec;
  }, [playheadSec]);

  // Detect browser export capabilities on mount
  useEffect(() => {
    let alive = true;
    void detectExportCapabilities().then((rep) => {
      if (alive) setCapabilities(rep);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Initialize preview MotionChessRenderer once on canvas mount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dims = getPreviewCanvasDimensions(configRef.current.aspectRatio);
    const renderer = new MotionChessRenderer(dims.width, dims.height, canvas);
    rendererRef.current = renderer;
    setIsWebGLActive(renderer.isWebGL);

    const player = new MotionPreviewAudioPlayer();
    audioPlayerRef.current = player;

    // Render initial frame
    const initialSample = renderer.renderAtTime(
      sourceRef.current,
      planRef.current,
      configRef.current,
      playheadRef.current
    );
    setCurrentPhaseLabel(
      initialSample.phase === 'climax'
        ? 'Climax!'
        : initialSample.phase === 'drop-3d'
        ? '2.5D Drop'
        : initialSample.phase === 'buildup-2d'
        ? '2D Buildup'
        : 'Intro'
    );

    return () => {
      cancelAnimationFrame(rafRef.current);
      player.stop();
      renderer.dispose();
      rendererRef.current = null;
      audioPlayerRef.current = null;
      sfAbortRef.current?.abort();
      exportAbortRef.current?.abort();
    };
  }, []);

  // Resize preview renderer whenever aspect ratio changes
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const dims = getPreviewCanvasDimensions(config.aspectRatio);
    renderer.resize(dims.width, dims.height);
  }, [config.aspectRatio]);

  // Clamp playhead cleanly when timeline shrinks (never jump back to 0)
  useEffect(() => {
    if (playheadRef.current > plan.totalDurationSec) {
      const clamped = Math.max(0, plan.totalDurationSec);
      playheadRef.current = clamped;
      setPlayheadSec(clamped);
    }
  }, [plan.totalDurationSec]);

  const renderSingleFrame = useCallback((tSec: number) => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const sample = renderer.renderAtTime(
      sourceRef.current,
      planRef.current,
      configRef.current,
      tSec
    );
    setCurrentPhaseLabel(
      sample.phase === 'climax'
        ? 'Climax!'
        : sample.phase === 'drop-3d'
        ? '2.5D Drop'
        : sample.phase === 'buildup-2d'
        ? '2D Buildup'
        : 'Intro'
    );
  }, []);

  // Re-render current frame whenever config/source/plan changes while paused
  useEffect(() => {
    if (!isPlaying) {
      renderSingleFrame(Math.min(playheadRef.current, plan.totalDurationSec));
    }
  }, [source, plan, config, isPlaying, renderSingleFrame]);

  // Real-time preview playback loop
  useEffect(() => {
    if (!isPlaying) {
      cancelAnimationFrame(rafRef.current);
      audioPlayerRef.current?.stop();
      return;
    }

    let startAt = playheadRef.current;
    if (startAt >= planRef.current.totalDurationSec - 0.05) {
      startAt = 0;
      playheadRef.current = 0;
      setPlayheadSec(0);
    }

    if (!muted) {
      audioPlayerRef.current?.start(
        planRef.current,
        configRef.current,
        startAt,
        audioTrack?.buffer ?? null
      );
    }

    lastFrameWallMsRef.current = performance.now();

    const tick = (nowMs: number) => {
      const dt = Math.min(0.1, Math.max(0, (nowMs - lastFrameWallMsRef.current) / 1000));
      lastFrameWallMsRef.current = nowMs;

      const nextT = playheadRef.current + dt;
      const totalDur = planRef.current.totalDurationSec;

      if (nextT >= totalDur) {
        playheadRef.current = totalDur;
        setPlayheadSec(totalDur);
        renderSingleFrame(totalDur);
        setIsPlaying(false);
        return;
      }

      playheadRef.current = nextT;
      setPlayheadSec(nextT);
      renderSingleFrame(nextT);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafRef.current);
      audioPlayerRef.current?.stop();
    };
  }, [isPlaying, muted, audioTrack, renderSingleFrame]);

  const handleTogglePlay = () => {
    if (isExporting) return;
    setIsPlaying((prev) => !prev);
  };

  const handleSeek = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(plan.totalDurationSec, targetSec));
    setIsPlaying(false);
    playheadRef.current = clamped;
    setPlayheadSec(clamped);
    renderSingleFrame(clamped);
  };

  const handleSelectPreset = (presetId: MotionPresetId) => {
    setIsPlaying(false);
    setConfig((prev) => ({
      ...prev,
      preset: presetId,
      pace: MOTION_PRESETS[presetId].defaultPace,
    }));
  };

  const handleLoadShowcase = (showcaseId: string) => {
    setIsPlaying(false);
    sfAbortRef.current?.abort();
    setSfScanning(false);
    const seed = CURATED_SHOWCASE_SEEDS.find((s) => s.id === showcaseId);
    const nextSource = buildShowcaseSource(showcaseId);
    const nextPreset = seed?.presetHint ?? config.preset;
    setSource(nextSource);
    setConfig((prev) => ({
      ...createDefaultMotionConfig(nextSource, nextPreset),
      pieceStyle: prev.pieceStyle,
      cinematicPostFx: prev.cinematicPostFx,
      beatSyncEnabled: prev.beatSyncEnabled,
      audioBeatTimesSec: prev.audioBeatTimesSec,
      aspectRatio: prev.aspectRatio,
      quality: prev.quality,
      beatDropSec: prev.beatDropSec,
      musicOffsetSec: prev.musicOffsetSec,
      musicVolume: prev.musicVolume,
      sfxVolume: prev.sfxVolume,
    }));
    playheadRef.current = 0;
    setPlayheadSec(0);
    setPgnError(null);
    setSfError(null);
    setLastExportResult(null);
  };

  const handleApplyPgn = () => {
    setPgnError(null);
    try {
      const parsed = parsePgnToMotionSource(pgnInput);
      setIsPlaying(false);
      sfAbortRef.current?.abort();
      setSfScanning(false);
      setSource(parsed);
      setConfig((prev) => ({
        ...createDefaultMotionConfig(parsed, prev.preset),
        pieceStyle: prev.pieceStyle,
        cinematicPostFx: prev.cinematicPostFx,
        beatSyncEnabled: prev.beatSyncEnabled,
        audioBeatTimesSec: prev.audioBeatTimesSec,
        aspectRatio: prev.aspectRatio,
        quality: prev.quality,
        beatDropSec: prev.beatDropSec,
        musicOffsetSec: prev.musicOffsetSec,
        musicVolume: prev.musicVolume,
        sfxVolume: prev.sfxVolume,
      }));
      playheadRef.current = 0;
      setPlayheadSec(0);
      setLastExportResult(null);
    } catch (err) {
      setPgnError(err instanceof Error ? err.message : 'Gagal membaca PGN.');
    }
  };

  const handleRunStockfishScan = async () => {
    if (!engineReady || sfScanning) return;
    setSfError(null);
    setSfScanning(true);
    setIsPlaying(false);

    const controller = new AbortController();
    sfAbortRef.current = controller;

    try {
      const parsed = parsePgnForReview(source.pgn);
      setSfProgress({ done: 0, total: parsed.steps.length });

      const analyzed = await analyzeFullGameWithStockfish({
        parsed,
        preset: 'deep',
        signal: controller.signal,
        onMoveAnalyzed: (idx, _rec, total) => {
          setSfProgress({ done: idx + 1, total });
        },
      });

      if (controller.signal.aborted) return;

      const upgraded = moveRecordsToMotionSource({
        moves: analyzed,
        startFen: parsed.startFen,
        whiteName: source.whiteName,
        blackName: source.blackName,
        title: source.title,
        subtitle: source.subtitle,
        openingName: source.openingName,
        result: source.result,
        pgn: source.pgn,
        recommendedOrientation: config.orientation,
      });

      setSource((prev) => ({
        ...upgraded,
        id: prev.id,
        recommendedStartPly: config.startPly,
        recommendedEndPly: config.endPly,
      }));
    } catch (err) {
      if (err instanceof Error && err.message === 'REVIEW_ABORTED') return;
      setSfError(
        err instanceof Error ? err.message : 'Gagal memindai klasifikasi Stockfish.'
      );
    } finally {
      setSfScanning(false);
      setSfProgress(null);
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAudioError(null);
    setAudioLoading(true);
    setIsPlaying(false);
    try {
      const analyzed = await decodeAndAnalyzeAudioFile(file);
      setAudioTrack(analyzed);
      setConfig((prev) => ({
        ...prev,
        musicOffsetSec: 0,
        beatDropSec: analyzed.suggestedBeatDropSec,
        audioBeatTimesSec: analyzed.beatTimesSec,
      }));
    } catch {
      setAudioError(
        'Gagal membaca file audio. Pastikan format MP3, WAV, OGG, atau M4A valid.'
      );
    } finally {
      setAudioLoading(false);
      if (audioInputRef.current) audioInputRef.current.value = '';
    }
  };

  const handleRemoveAudio = () => {
    setIsPlaying(false);
    setAudioTrack(null);
    setConfig((prev) => ({
      ...prev,
      beatDropSec: null,
      audioBeatTimesSec: undefined,
      musicOffsetSec: 0,
    }));
  };

  const handleStartExport = async () => {
    if (isExporting) return;
    setIsPlaying(false);
    setExportError(null);
    setLastExportResult(null);
    setIsExporting(true);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportMotionChessVideo({
        source,
        plan,
        config,
        userAudioBuffer: audioTrack?.buffer ?? null,
        signal: controller.signal,
        onProgress: (prog) => setExportProgress(prog),
      });
      setLastExportResult(result);
      triggerMotionVideoDownload(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'EXPORT_ABORTED') {
        setExportError('Ekspor video dibatalkan.');
      } else {
        setExportError(
          err instanceof Error ? err.message : 'Terjadi kesalahan saat mengekspor video.'
        );
      }
    } finally {
      setIsExporting(false);
    }
  };

  const activePresetMeta = MOTION_PRESETS[config.preset];
  const exportRes = getExportResolution(config.aspectRatio, config.quality);
  const estTotalFrames = Math.max(1, Math.ceil(plan.totalDurationSec * exportRes.fps));
  const dropPct =
    plan.totalDurationSec > 0 ? (plan.dropTimeSec / plan.totalDurationSec) * 100 : 0;
  const climaxPct =
    plan.totalDurationSec > 0 ? (plan.climaxTimeSec / plan.totalDurationSec) * 100 : 100;
  const playheadPct =
    plan.totalDurationSec > 0 ? (playheadSec / plan.totalDurationSec) * 100 : 0;

  const stageAspectStyle =
    config.aspectRatio === '9:16'
      ? 'aspect-[9/16] max-h-[560px] w-auto mx-auto'
      : config.aspectRatio === '1:1'
      ? 'aspect-square max-h-[520px] w-full max-w-[520px] mx-auto'
      : 'aspect-video w-full';

  return (
    <div className="space-y-5" data-motion-studio="true">
      {/* Studio Top Header */}
      <div className="ui-surface border rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-accent">
            <Clapperboard className="w-4 h-4" />
            Motion Chess Edit Studio · WebGL 2.5D/3D + MP4
          </div>
          <h2 className="text-lg sm:text-xl font-extrabold text-white">
            Generator Video Motion Chess Edit
          </h2>
          <p className="text-xs text-slate-400 max-w-2xl">
            Ubah partai catur menjadi edit vertikal TikTok/Reels/Shorts dengan transisi 2D ke 2.5D,
            badge evaluasi <span className="text-cyan-300 font-bold">!!</span>, sinkronisasi beat-drop
            audio lokal, dan ekspor langsung ke MP4 di browser tanpa server.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSeek(plan.dropTimeSec + 0.06)}
            className="px-3 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
            Lompat ke Drop
          </button>
          <button
            type="button"
            onClick={() => handleSeek(Math.min(plan.totalDurationSec, plan.climaxTimeSec + 0.35))}
            className="px-3 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5"
          >
            <Flame className="w-3.5 h-3.5 text-amber-400" />
            Lihat Klimaks
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={() => {
              setInspectorTab('export');
              void handleStartExport();
            }}
            data-motion-quick-export="true"
            className="px-4 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center gap-1.5 shadow-lg disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            Ekspor MP4
          </button>
        </div>
      </div>

      {/* Main 2-Column Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Cinema Preview Stage & Timeline */}
        <div className="lg:col-span-6 xl:col-span-5 space-y-3.5">
          <div className="ui-surface border rounded-2xl p-3.5 sm:p-4 space-y-3.5">
            {/* Stage Status Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2">
                <span
                  className="px-2 py-0.5 rounded-full font-bold text-slate-950"
                  style={{ backgroundColor: activePresetMeta.accentHex }}
                >
                  {activePresetMeta.name}
                </span>
                <span className="px-2 py-0.5 rounded-full ui-surface-deep border border-slate-700 text-slate-300 font-mono">
                  {config.aspectRatio}
                </span>
                <span className="px-2 py-0.5 rounded-full ui-surface-deep border border-slate-700 text-slate-400 font-mono">
                  {isWebGLActive
                    ? config.cinematicPostFx
                      ? 'WebGL HDR + DoF'
                      : 'WebGL 3D'
                    : '2D Canvas'}
                </span>
              </div>
              <div className="font-mono text-slate-300 flex items-center gap-2">
                <span className="text-accent-light font-semibold">{currentPhaseLabel}</span>
                <span>
                  {formatSec(playheadSec)} / {formatSec(plan.totalDurationSec)}
                </span>
              </div>
            </div>

            {/* Canvas Stage */}
            <div className="rounded-xl bg-slate-950/90 border border-slate-800/90 p-2 flex items-center justify-center overflow-hidden">
              <canvas
                ref={canvasRef}
                data-motion-preview-canvas="true"
                className={`${stageAspectStyle} rounded-lg shadow-2xl block bg-black`}
              />
            </div>

            {/* Timeline Scrubber with Drop & Climax Markers */}
            <div className="space-y-2">
              <div
                className="relative h-9 rounded-xl ui-surface-deep border border-slate-800 cursor-pointer select-none overflow-hidden"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  handleSeek(ratio * plan.totalDurationSec);
                }}
              >
                {/* 2D buildup zone */}
                <div
                  className="absolute inset-y-0 left-0 bg-slate-700/35"
                  style={{ width: `${dropPct}%` }}
                />
                {/* 2.5D action zone */}
                <div
                  className="absolute inset-y-0 bg-cyan-500/20"
                  style={{ left: `${dropPct}%`, width: `${Math.max(0, climaxPct - dropPct)}%` }}
                />
                {/* Climax zone */}
                <div
                  className="absolute inset-y-0 right-0 bg-amber-500/25"
                  style={{ left: `${climaxPct}%` }}
                />

                {/* Individual move beat ticks */}
                {plan.events.map((ev) => {
                  const pct =
                    plan.totalDurationSec > 0
                      ? (ev.impactSec / plan.totalDurationSec) * 100
                      : 0;
                  return (
                    <div
                      key={ev.clipIndex}
                      title={`Ply ${ev.move.ply}: ${ev.move.san} (${ev.impactSec.toFixed(2)}s)`}
                      className={`absolute bottom-0 w-0.5 ${
                        ev.isClimaxMove
                          ? 'h-full bg-amber-400'
                          : ev.isDropMove
                          ? 'h-full bg-cyan-400'
                          : 'h-3 bg-slate-400/60'
                      }`}
                      style={{ left: `${pct}%` }}
                    />
                  );
                })}

                {/* Playhead needle */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_8px_#fff]"
                  style={{ left: `${playheadPct}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 px-0.5">
                <span>0.0s · 2D</span>
                <span className="text-cyan-300">
                  ⚡ Drop {formatSec(plan.dropTimeSec)}
                </span>
                <span className="text-amber-300">
                  ★ Klimaks {formatSec(plan.climaxTimeSec)}
                </span>
                <span>{formatSec(plan.totalDurationSec)}</span>
              </div>
            </div>

            {/* Playback Controls Bar + Always-Visible Aspect Ratio Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  disabled={isExporting}
                  data-motion-play-btn="true"
                  className="px-4 py-2 rounded-xl btn-accent text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 min-h-[40px]"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="w-4 h-4" />
                      Jeda
                    </>
                  ) : (
                    <>
                      <Play className="w-4 h-4" />
                      Putar Preview
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleSeek(0)}
                  title="Kembali ke awal"
                  aria-label="Kembali ke awal"
                  className="p-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-slate-300 min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Quick Aspect Ratio Selector right next to Preview */}
                <div
                  role="group"
                  aria-label="Rasio Video"
                  className="inline-flex rounded-xl ui-surface-deep border border-slate-700 p-0.5"
                >
                  {(['9:16', '1:1', '16:9'] as MotionAspectRatio[]).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setConfig((prev) => ({ ...prev, aspectRatio: ar }))}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold transition-colors disabled:opacity-45 ${
                        config.aspectRatio === ar
                          ? 'btn-accent shadow'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {ar}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  title={muted ? 'Nyalakan suara' : 'Bisukan preview'}
                  aria-label={muted ? 'Nyalakan suara preview' : 'Bisukan suara preview'}
                  className="px-2.5 py-2 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs text-slate-300 inline-flex items-center gap-1.5 min-h-[40px]"
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4 text-rose-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  )}
                  <span className="hidden sm:inline">{muted ? 'Bisu' : 'Audio Aktif'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live Export Progress Card under Stage when exporting or just completed */}
          {(isExporting || lastExportResult || exportError) && (
            <div className="ui-surface border rounded-2xl p-4 space-y-2.5">
              {isExporting && exportProgress && (
                <>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-accent" />
                      {exportProgress.message}
                    </span>
                    <span className="font-mono text-accent-light font-bold">
                      {exportProgress.percent}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-150"
                      style={{ width: `${exportProgress.percent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {exportProgress.etaSec !== null
                        ? `Estimasi sisa ~${Math.ceil(exportProgress.etaSec)} dtk`
                        : 'Mempersiapkan encoder...'}
                    </span>
                    <button
                      type="button"
                      onClick={() => exportAbortRef.current?.abort()}
                      className="text-rose-300 hover:text-rose-200 font-semibold inline-flex items-center gap-1"
                    >
                      <Square className="w-3 h-3" />
                      Batalkan
                    </button>
                  </div>
                </>
              )}

              {exportError && !isExporting && (
                <div className="flex items-start gap-2 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
              )}

              {lastExportResult && !isExporting && (
                <div
                  data-motion-export-done="true"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-emerald-300 inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Video siap ({lastExportResult.extension.toUpperCase()} ·{' '}
                      {formatBytes(lastExportResult.sizeBytes)})
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {lastExportResult.width}×{lastExportResult.height} · {lastExportResult.fps}fps ·{' '}
                      {lastExportResult.method === 'webcodecs-mp4'
                        ? 'WebCodecs MP4'
                        : 'MediaRecorder'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerMotionVideoDownload(lastExportResult)}
                    className="px-3 py-1.5 rounded-xl btn-accent-soft border text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Ulang
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: Studio Inspector Controls */}
        <div className="lg:col-span-6 xl:col-span-7 space-y-4">
          {/* Active Game Source Banner + Stockfish Scan Action */}
          <div className="ui-surface border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-white truncate">
                  {source.title}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                  {source.moves.length} ply · klip {config.endPly - config.startPly + 1} ply
                </span>
                {source.hasStockfishAnalysis && (
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300">
                    Badge Terverifikasi
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                {source.whiteName} vs {source.blackName}
                {source.openingName ? ` · ${source.openingName}` : ''}
              </p>
            </div>

            {sfScanning ? (
              <button
                type="button"
                onClick={() => sfAbortRef.current?.abort()}
                className="px-3 py-1.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Stop Scan ({sfProgress?.done ?? 0}/{sfProgress?.total ?? 0})
              </button>
            ) : (
              <button
                type="button"
                disabled={!engineReady || isExporting}
                onClick={() => void handleRunStockfishScan()}
                title="Jalankan Stockfish D14 pada PGN ini agar badge !! / ! / ★ / ?? 100% akurat"
                className="px-3 py-1.5 rounded-xl ui-surface-deep hover:border-accent border border-slate-700 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 shrink-0 disabled:opacity-45"
              >
                <Cpu className="w-3.5 h-3.5 text-accent" />
                Scan Badge Stockfish
              </button>
            )}
          </div>

          {sfError && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-3 py-2 text-xs text-rose-300">
              {sfError}
            </div>
          )}

          {/* Inspector Sub-Navigation (min 44px touch target on mobile) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 ui-surface border p-1 rounded-xl">
            {(
              [
                { id: 'style', label: 'Gaya & VFX', icon: Sparkles },
                { id: 'clip', label: 'PGN & Klip', icon: Scissors },
                { id: 'audio', label: 'Audio & Beat', icon: Music },
                { id: 'export', label: 'Ekspor MP4', icon: Film },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInspectorTab(tab.id)}
                  className={`min-h-[44px] py-2 px-2 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all ${
                    inspectorTab === tab.id
                      ? 'btn-accent shadow'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: GAYA & VFX */}
          {inspectorTab === 'style' && (
            <div className="ui-surface border rounded-2xl p-4 sm:p-5 space-y-5">
              <div className="space-y-2.5">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-accent" />
                  Pilih Preset Gaya Motion Edit
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {MOTION_PRESET_LIST.map((preset) => {
                    const active = config.preset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-motion-preset={preset.id}
                        onClick={() => handleSelectPreset(preset.id)}
                        className={`text-left rounded-xl p-3 border transition-all space-y-1.5 ${
                          active
                            ? 'bg-slate-800/90 border-accent shadow-md'
                            : 'ui-surface-deep border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-white inline-flex items-center gap-1.5">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: preset.accentHex }}
                            />
                            {preset.name}
                          </span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-900 text-slate-300">
                            {preset.badgeText}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">{preset.tagline}</p>
                        <p className="text-[10px] text-slate-500">{preset.referenceStyle}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Piece 3D Style + Pace & Orientation */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-slate-200 block">
                  Model Bidak 3D (Pasca Beat-Drop)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      {
                        id: 'sculpted-3d',
                        title: '3D Sculpted Staunton',
                        desc: 'Bidak 3D fisik mengilap (ivory/obsidian) + bayangan nyata',
                      },
                      {
                        id: 'relief-25d',
                        title: '2.5D Metallic Relief',
                        desc: 'Token logam berbevel + ikon Staunton tajam bergaya Chess.com',
                      },
                    ] as { id: MotionPieceStyle; title: string; desc: string }[]
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      data-motion-piece-style={st.id}
                      onClick={() => setConfig((prev) => ({ ...prev, pieceStyle: st.id }))}
                      className={`text-left p-2.5 rounded-xl border transition-all ${
                        config.pieceStyle === st.id
                          ? 'btn-accent-soft border-accent'
                          : 'ui-surface-deep border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{st.title}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{st.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Pace & Orientation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-200 block">
                    Tempo Pacing Edit
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'hype', label: 'Hype Cepat' },
                        { id: 'balanced', label: 'Seimbang' },
                        { id: 'cinematic', label: 'Sinematik' },
                      ] as { id: MotionPace; label: string }[]
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, pace: p.id }))}
                        className={`py-2 px-2 rounded-xl border text-[11px] font-semibold ${
                          config.pace === p.id
                            ? 'btn-accent-soft border-accent'
                            : 'ui-surface-deep border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-200 block">
                    Sudut Pandang Papan
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, orientation: 'w' }))}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold ${
                        config.orientation === 'w'
                          ? 'btn-accent-soft border-accent'
                          : 'ui-surface-deep border-slate-800 text-slate-300'
                      }`}
                    >
                      Putih di Bawah
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, orientation: 'b' }))}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-semibold ${
                        config.orientation === 'b'
                          ? 'btn-accent-soft border-accent'
                          : 'ui-surface-deep border-slate-800 text-slate-300'
                      }`}
                    >
                      Hitam di Bawah
                    </button>
                  </div>
                </div>
              </div>

              {/* Title + Overlay Toggles */}
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold text-slate-200 block mb-1.5">
                    Judul Hook di Atas Video
                  </label>
                  <input
                    type="text"
                    value={config.customTitle}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, customTitle: e.target.value }))
                    }
                    placeholder="Contoh: For Love, Sacrifices Are Made"
                    className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent px-3 py-2 text-xs text-white outline-none"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {[
                    {
                      key: 'cinematicPostFx' as const,
                      label: 'HDR Bloom + DoF + Ink-Wash',
                      checked: config.cinematicPostFx,
                    },
                    {
                      key: 'enableClimaxFx' as const,
                      label: 'Efek 3D Klimaks Skakmat',
                      checked: config.enableClimaxFx,
                    },
                    {
                      key: 'showBadges' as const,
                      label: 'Badge !! / ! / ★',
                      checked: config.showBadges,
                    },
                    {
                      key: 'showTitleCard' as const,
                      label: 'Tipografi Kinetik & Judul',
                      checked: config.showTitleCard,
                    },
                    {
                      key: 'showWatermark' as const,
                      label: 'Watermark Karsa Catur',
                      checked: config.showWatermark,
                    },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-2 rounded-xl ui-surface-deep border border-slate-800 px-3 py-2 text-xs text-slate-200 cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) =>
                          setConfig((prev) => ({ ...prev, [item.key]: e.target.checked }))
                        }
                        className="accent-emerald-500 w-4 h-4"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: PGN & KLIP */}
          {inspectorTab === 'clip' && (
            <div className="ui-surface border rounded-2xl p-4 sm:p-5 space-y-5">
              {/* Showcase Presets */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Partai Contoh Siap Pakai (1-Klik)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CURATED_SHOWCASE_SEEDS.map((seed) => {
                    const active = source.id === seed.id;
                    return (
                      <button
                        key={seed.id}
                        type="button"
                        onClick={() => handleLoadShowcase(seed.id)}
                        className={`text-left rounded-xl p-2.5 border transition-colors ${
                          active
                            ? 'btn-accent-soft border-accent'
                            : 'ui-surface-deep border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="text-xs font-bold text-white">{seed.title}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{seed.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Ply Range Slicer */}
              <div className="space-y-3 rounded-xl ui-surface-deep border border-slate-800 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5 text-accent" />
                    Potong Rentang Langkah (Ply)
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          startPly: 1,
                          endPly: source.moves.length,
                        }))
                      }
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                    >
                      Semua
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          startPly: Math.max(1, source.moves.length - 11),
                          endPly: source.moves.length,
                        }))
                      }
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                    >
                      12 Ply Akhir
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          startPly: Math.max(1, source.moves.length - 5),
                          endPly: source.moves.length,
                        }))
                      }
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                    >
                      6 Ply Akhir
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                      <span>Mulai Ply {config.startPly}</span>
                      <span className="font-mono text-accent-light">
                        {source.moves[config.startPly - 1]?.san ?? '-'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={Math.max(1, source.moves.length)}
                      value={config.startPly}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setConfig((prev) => ({
                          ...prev,
                          startPly: val,
                          endPly: Math.max(val, prev.endPly),
                        }));
                      }}
                      className="w-full accent-emerald-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                      <span>Akhir Ply {config.endPly}</span>
                      <span className="font-mono text-amber-300">
                        {source.moves[config.endPly - 1]?.san ?? '-'}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={config.startPly}
                      max={Math.max(1, source.moves.length)}
                      value={config.endPly}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setConfig((prev) => ({
                          ...prev,
                          endPly: Math.max(prev.startPly, val),
                        }));
                      }}
                      className="w-full accent-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Paste Custom PGN */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-white flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-accent" />
                  Tempel PGN Partai Sendiri
                </label>
                <textarea
                  rows={4}
                  value={pgnInput}
                  onChange={(e) => setPgnInput(e.target.value)}
                  placeholder="Contoh: 1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#"
                  className="w-full rounded-xl ui-surface-deep border border-slate-700 focus:border-accent p-3 text-xs font-mono text-slate-200 outline-none resize-y"
                />
                {pgnError && (
                  <p className="text-xs text-rose-300 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {pgnError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleApplyPgn}
                  disabled={!pgnInput.trim()}
                  className="px-4 py-2 rounded-xl btn-accent text-xs font-bold disabled:opacity-45"
                >
                  Muat PGN ke Studio
                </button>
              </div>
            </div>
          )}

          {/* TAB 3: AUDIO & BEAT-DROP */}
          {inspectorTab === 'audio' && (
            <div className="ui-surface border rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1.5">
                    <Music className="w-4 h-4 text-accent" />
                    Musik Latar Lokal (MP3 / WAV / OGG)
                  </span>
                  {audioTrack && (
                    <button
                      type="button"
                      onClick={handleRemoveAudio}
                      className="text-[11px] text-rose-300 hover:text-rose-200 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Lagu
                    </button>
                  )}
                </div>

                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={(e) => void handleUploadAudio(e)}
                  className="hidden"
                />

                {!audioTrack ? (
                  <button
                    type="button"
                    disabled={audioLoading}
                    onClick={() => audioInputRef.current?.click()}
                    className="w-full rounded-xl border-2 border-dashed border-slate-700 hover:border-accent p-5 text-center space-y-1.5 transition-colors"
                  >
                    {audioLoading ? (
                      <Loader2 className="w-5 h-5 animate-spin text-accent mx-auto" />
                    ) : (
                      <Upload className="w-5 h-5 text-slate-400 mx-auto" />
                    )}
                    <div className="text-xs font-semibold text-slate-200">
                      {audioLoading
                        ? 'Menganalisis waveform & beat-drop...'
                        : 'Pilih File Audio dari Perangkat (Opsional)'}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Audio diproses 100% lokal di browser. Tanpa lagu pun, SFX catur sinematik
                      (thud, riser, shimmer, sub-bass) sudah aktif otomatis.
                    </p>
                  </button>
                ) : (
                  <div className="rounded-xl ui-surface-deep border border-slate-700 p-3.5 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white truncate">{audioTrack.fileName}</span>
                      <div className="flex items-center gap-1.5 shrink-0 font-mono text-[11px]">
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/35">
                          ~{audioTrack.estimatedBpm} BPM · {audioTrack.beatTimesSec.length} beat
                        </span>
                        <span className="text-slate-400">
                          {formatSec(audioTrack.durationSec)}
                        </span>
                      </div>
                    </div>

                    {/* Clickable 80-bar Waveform Beat-Drop Selector */}
                    <div className="space-y-1">
                      <div className="text-[11px] text-slate-300 flex items-center justify-between">
                        <span>Klik gelombang untuk set titik Beat-Drop 2D → 2.5D:</span>
                        <span className="font-mono text-cyan-300 font-bold">
                          {config.beatDropSec !== null
                            ? `Drop @ ${config.beatDropSec.toFixed(2)}s`
                            : 'Auto'}
                        </span>
                      </div>
                      <div
                        className="relative h-16 rounded-lg bg-slate-950 border border-slate-800 px-1 flex items-center gap-[2px] cursor-crosshair overflow-hidden"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const ratio = Math.max(
                            0,
                            Math.min(1, (e.clientX - rect.left) / rect.width)
                          );
                          const clickedTrackSec = ratio * audioTrack.durationSec;
                          const relativeDrop = Math.max(
                            0.5,
                            clickedTrackSec - config.musicOffsetSec
                          );
                          setConfig((prev) => ({
                            ...prev,
                            beatDropSec: Number(relativeDrop.toFixed(2)),
                          }));
                        }}
                      >
                        {audioTrack.waveformPeaks.map((peak, i) => (
                          <div
                            key={i}
                            className="flex-1 bg-emerald-400/70 rounded-full"
                            style={{ height: `${Math.max(10, Math.round(peak * 90))}%` }}
                          />
                        ))}
                        {audioTrack.beatTimesSec.slice(0, 64).map((bt, idx) => (
                          <div
                            key={idx}
                            className="absolute bottom-0 w-px h-2.5 bg-amber-300/75 pointer-events-none"
                            style={{
                              left: `${Math.min(100, Math.max(0, (bt / audioTrack.durationSec) * 100))}%`,
                            }}
                          />
                        ))}
                        {config.beatDropSec !== null && audioTrack.durationSec > 0 && (
                          <div
                            className="absolute inset-y-0 w-0.5 bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
                            style={{
                              left: `${Math.min(
                                100,
                                Math.max(
                                  0,
                                  ((config.musicOffsetSec + config.beatDropSec) /
                                    audioTrack.durationSec) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({
                              ...prev,
                              beatDropSec: Math.max(
                                0.5,
                                Number(
                                  (audioTrack.suggestedBeatDropSec - prev.musicOffsetSec).toFixed(2)
                                )
                              ),
                            }))
                          }
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 text-[11px] font-semibold"
                        >
                          Auto-Deteksi Drop ({audioTrack.suggestedBeatDropSec.toFixed(1)}s)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfig((prev) => ({ ...prev, beatDropSec: null }))
                          }
                          className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-semibold"
                        >
                          Reset Tempo Alami
                        </button>
                        <label className="ml-auto inline-flex items-center gap-1.5 text-[11px] text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.beatSyncEnabled}
                            onChange={(e) =>
                              setConfig((prev) => ({
                                ...prev,
                                beatSyncEnabled: e.target.checked,
                              }))
                            }
                            className="accent-cyan-400 w-3.5 h-3.5"
                          />
                          Kunci Langkah ke Beat-Grid
                        </label>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                        <span>Offset Mulai Lagu</span>
                        <span className="font-mono">{config.musicOffsetSec.toFixed(1)}s</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={Math.max(0, Number((audioTrack.durationSec - 2).toFixed(1)))}
                        step={0.5}
                        value={config.musicOffsetSec}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            musicOffsetSec: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-emerald-500"
                      />
                    </div>
                  </div>
                )}

                {audioError && (
                  <p className="text-xs text-rose-300 flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    {audioError}
                  </p>
                )}
              </div>

              {/* Manual Beat Drop Slider + Volume Mixers */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5 text-accent" />
                      Volume SFX Catur &amp; Boom
                    </span>
                    <span className="font-mono">{Math.round(config.sfxVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={config.sfxVolume}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, sfxVolume: Number(e.target.value) }))
                    }
                    className="w-full accent-emerald-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-300 mb-1">
                    <span className="inline-flex items-center gap-1">
                      <Music className="w-3.5 h-3.5 text-cyan-400" />
                      Volume Musik Latar
                    </span>
                    <span className="font-mono">{Math.round(config.musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={!audioTrack}
                    value={config.musicVolume}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, musicVolume: Number(e.target.value) }))
                    }
                    className="w-full accent-cyan-400 disabled:opacity-40"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                Catatan: Pastikan kamu memiliki izin atau menggunakan audio bebas hak cipta saat
                mengunggah hasil video ke TikTok, YouTube Shorts, atau Instagram Reels.
              </p>
            </div>
          )}

          {/* TAB 4: EKSPOR MP4 */}
          {inspectorTab === 'export' && (
            <div className="ui-surface border rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-200 block">Rasio Video</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: '9:16', label: '9:16', sub: 'Shorts' },
                        { id: '1:1', label: '1:1', sub: 'Feed' },
                        { id: '16:9', label: '16:9', sub: 'YouTube' },
                      ] as { id: MotionAspectRatio; label: string; sub: string }[]
                    ).map((ar) => (
                      <button
                        key={ar.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, aspectRatio: ar.id }))}
                        className={`py-2 px-2 rounded-xl border text-center ${
                          config.aspectRatio === ar.id
                            ? 'btn-accent-soft border-accent'
                            : 'ui-surface-deep border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{ar.label}</div>
                        <div className="text-[10px] text-slate-400">{ar.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-slate-200 block">
                    Resolusi &amp; Frame Rate
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'hd-1080p60',
                          label: '1080p · 60fps',
                          sub: 'Kualitas Tajam',
                        },
                        {
                          id: 'fast-720p30',
                          label: '720p · 30fps',
                          sub: 'Render Cepat',
                        },
                      ] as { id: MotionQualityPreset; label: string; sub: string }[]
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        data-motion-quality={q.id}
                        onClick={() => setConfig((prev) => ({ ...prev, quality: q.id }))}
                        className={`py-2 px-2 rounded-xl border text-center ${
                          config.quality === q.id
                            ? 'btn-accent-soft border-accent'
                            : 'ui-surface-deep border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="text-xs font-extrabold">{q.label}</div>
                        <div className="text-[10px] text-slate-400">{q.sub}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Render Spec Summary */}
              <div className="rounded-xl ui-surface-deep border border-slate-800 p-3.5 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Encoder Terdeteksi</span>
                  <span className="font-semibold text-emerald-300 text-right">
                    {capabilities?.recommendedLabel ?? 'Mendeteksi browser...'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Output Target</span>
                  <span className="font-mono text-white">{exportRes.label}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Durasi &amp; Total Frame</span>
                  <span className="font-mono text-slate-200">
                    {formatSec(plan.totalDurationSec)} ({estTotalFrames} frame)
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={isExporting}
                data-motion-export-btn="true"
                onClick={() => void handleStartExport()}
                className="w-full py-3 rounded-xl btn-accent text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Sedang Merender Video ({exportProgress?.percent ?? 0}%)...
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    Render &amp; Unduh Video ({exportRes.label})
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
