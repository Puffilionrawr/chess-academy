import type { MotionEditConfig, MotionTimelinePlan } from '../types/motionEdit';

export interface AnalyzedAudioTrack {
  fileName: string;
  durationSec: number;
  buffer: AudioBuffer;
  /** Normalized RMS peaks (0..1) for waveform timeline display */
  waveformPeaks: number[];
  /** Auto-estimated energy jump timestamp in seconds */
  suggestedBeatDropSec: number;
}

/**
 * Decodes a user-selected local audio file (MP3, WAV, OGG, M4A) via Web Audio API,
 * computes an 80-bar waveform preview, and detects the sharpest RMS beat-drop jump.
 */
export async function decodeAndAnalyzeAudioFile(file: File): Promise<AnalyzedAudioTrack> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const buffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const channel = buffer.getChannelData(0);
    const numBars = 80;
    const samplesPerBar = Math.max(1, Math.floor(channel.length / numBars));
    const rawRms: number[] = [];
    let maxRms = 0.0001;

    for (let i = 0; i < numBars; i++) {
      const start = i * samplesPerBar;
      const end = Math.min(channel.length, start + samplesPerBar);
      let sumSq = 0;
      const stride = Math.max(1, Math.floor((end - start) / 256));
      let count = 0;
      for (let s = start; s < end; s += stride) {
        const v = channel[s];
        sumSq += v * v;
        count++;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, count));
      rawRms.push(rms);
      if (rms > maxRms) maxRms = rms;
    }

    const waveformPeaks = rawRms.map((v) => Math.min(1, v / maxRms));

    // Estimate beat drop: largest upward energy jump within first 22 seconds (ignoring first 0.8s)
    const searchLimitSec = Math.min(buffer.duration * 0.78, 22);
    const winSamples = Math.max(1, Math.floor(buffer.sampleRate * 0.25));
    const stepSamples = Math.max(1, Math.floor(buffer.sampleRate * 0.1));
    const maxSample = Math.min(channel.length - winSamples, Math.floor(searchLimitSec * buffer.sampleRate));

    let bestJump = 0;
    let bestDropSec = Math.min(4.2, Math.max(1.5, buffer.duration * 0.22));
    let prevEnergy = 0.02;

    for (let pos = Math.floor(buffer.sampleRate * 0.8); pos < maxSample; pos += stepSamples) {
      let sumSq = 0;
      const stride = Math.max(1, Math.floor(winSamples / 180));
      let n = 0;
      for (let k = pos; k < pos + winSamples; k += stride) {
        const v = channel[k];
        sumSq += v * v;
        n++;
      }
      const energy = Math.sqrt(sumSq / Math.max(1, n));
      const jump = (energy - prevEnergy) * (energy / (maxRms + 0.001));
      if (jump > bestJump) {
        bestJump = jump;
        bestDropSec = pos / buffer.sampleRate;
      }
      prevEnergy = prevEnergy * 0.75 + energy * 0.25;
    }

    return {
      fileName: file.name,
      durationSec: buffer.duration,
      buffer,
      waveformPeaks,
      suggestedBeatDropSec: Number(bestDropSec.toFixed(2)),
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Deterministic LCG noise so offline render & live preview match closely
  let seed = 133791;
  for (let i = 0; i < length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}

function scheduleMoveClick(
  ctx: BaseAudioContext,
  dest: AudioNode,
  atSec: number,
  noiseBuf: AudioBuffer,
  intensity: number,
  isCapture: boolean
): void {
  const t = Math.max(0.001, atSec);

  // Woody body thud
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  const startFreq = isCapture ? 210 : 175;
  osc.frequency.setValueAtTime(startFreq, t);
  osc.frequency.exponentialRampToValueAtTime(isCapture ? 52 : 68, t + (isCapture ? 0.13 : 0.08));

  const peak = Math.min(0.85, (isCapture ? 0.55 : 0.34) * (0.65 + intensity * 0.5));
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + (isCapture ? 0.15 : 0.095));

  osc.connect(gain);
  gain.connect(dest);
  osc.start(t);
  osc.stop(t + 0.18);

  // Crisp snap transient
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(isCapture ? 1850 : 1350, t);
  filter.Q.setValueAtTime(1.6, t);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, t);
  nGain.gain.linearRampToValueAtTime(isCapture ? 0.34 : 0.18, t + 0.002);
  nGain.gain.exponentialRampToValueAtTime(0.0001, t + (isCapture ? 0.065 : 0.035));

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(dest);
  noise.start(t);
  noise.stop(t + 0.08);
}

function scheduleCheckPing(ctx: BaseAudioContext, dest: AudioNode, atSec: number): void {
  const t = Math.max(0.001, atSec);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(880, t);
  osc.frequency.exponentialRampToValueAtTime(660, t + 0.24);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.24, t + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(t);
  osc.stop(t + 0.3);
}

function scheduleBrilliantShimmer(ctx: BaseAudioContext, dest: AudioNode, atSec: number): void {
  const t = Math.max(0.001, atSec);
  const notes = [587.33, 880, 1174.66]; // D5, A5, D6 shimmer chord
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = t + idx * 0.032;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.14, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + 0.48);
  });
}

function schedulePreDropRiser(
  ctx: BaseAudioContext,
  dest: AudioNode,
  dropSec: number,
  noiseBuf: AudioBuffer
): void {
  const dur = Math.min(0.65, Math.max(0.15, dropSec - 0.05));
  const start = Math.max(0.001, dropSec - dur);

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(3.2, start);
  filter.frequency.setValueAtTime(220, start);
  filter.frequency.exponentialRampToValueAtTime(3600, dropSec);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.28, dropSec - 0.01);
  gain.gain.linearRampToValueAtTime(0.0001, dropSec + 0.03);

  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(start);
  noise.stop(dropSec + 0.04);
}

function scheduleSubBoom(
  ctx: BaseAudioContext,
  dest: AudioNode,
  atSec: number,
  noiseBuf: AudioBuffer,
  power: number
): void {
  const t = Math.max(0.001, atSec);

  // Deep cinema bass drop
  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(125, t);
  sub.frequency.exponentialRampToValueAtTime(34, t + 0.55);

  subGain.gain.setValueAtTime(0.0001, t);
  subGain.gain.linearRampToValueAtTime(0.62 * power, t + 0.01);
  subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.82);

  sub.connect(subGain);
  subGain.connect(dest);
  sub.start(t);
  sub.stop(t + 0.85);

  // Low-passed crash impact
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2200, t);
  lp.frequency.exponentialRampToValueAtTime(240, t + 0.5);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, t);
  nGain.gain.linearRampToValueAtTime(0.32 * power, t + 0.006);
  nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);

  noise.connect(lp);
  lp.connect(nGain);
  nGain.connect(dest);
  noise.start(t);
  noise.stop(t + 0.58);
}

/**
 * Schedules procedural chess edit SFX + optional user music onto ANY BaseAudioContext
 * starting at `originContextTime` for timeline offset `startOffsetSec`.
 */
export function scheduleTimelineAudioGraph(params: {
  ctx: BaseAudioContext;
  destination: AudioNode;
  plan: MotionTimelinePlan;
  config: MotionEditConfig;
  userAudioBuffer?: AudioBuffer | null;
  originContextTime?: number;
  startOffsetSec?: number;
}): AudioNode[] {
  const {
    ctx,
    destination,
    plan,
    config,
    userAudioBuffer,
    originContextTime = 0,
    startOffsetSec = 0,
  } = params;

  const activeNodes: AudioNode[] = [];
  const master = ctx.createGain();
  master.gain.value = 0.92;
  master.connect(destination);
  activeNodes.push(master);

  // 1. Optional user-uploaded music track
  if (userAudioBuffer && config.musicVolume > 0.005) {
    const remainingDur = Math.max(0.05, plan.totalDurationSec - startOffsetSec);
    const trackOffset = Math.max(0, config.musicOffsetSec + startOffsetSec);
    if (trackOffset < userAudioBuffer.duration) {
      const musicSource = ctx.createBufferSource();
      musicSource.buffer = userAudioBuffer;
      const musicGain = ctx.createGain();
      const targetVol = Math.min(1, config.musicVolume);
      const fadeOutStart = Math.max(
        originContextTime,
        originContextTime + remainingDur - 0.75
      );
      musicGain.gain.setValueAtTime(targetVol, originContextTime);
      musicGain.gain.setValueAtTime(targetVol, fadeOutStart);
      musicGain.gain.linearRampToValueAtTime(0.0001, originContextTime + remainingDur);

      musicSource.connect(musicGain);
      musicGain.connect(master);
      musicSource.start(
        originContextTime,
        trackOffset,
        Math.min(remainingDur, userAudioBuffer.duration - trackOffset)
      );
      activeNodes.push(musicSource, musicGain);
    }
  }

  // 2. Procedural chess & cinematic SFX
  if (config.sfxVolume > 0.005) {
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = Math.min(1, config.sfxVolume);
    sfxBus.connect(master);
    activeNodes.push(sfxBus);

    const noiseBuf = createNoiseBuffer(ctx, 0.75);

    // Pre-drop riser
    if (plan.dropTimeSec > startOffsetSec + 0.12) {
      schedulePreDropRiser(
        ctx,
        sfxBus,
        originContextTime + (plan.dropTimeSec - startOffsetSec),
        noiseBuf
      );
    }

    for (const ev of plan.events) {
      if (ev.impactSec < startOffsetSec - 0.02) continue;
      const at = originContextTime + Math.max(0.001, ev.impactSec - startOffsetSec);

      scheduleMoveClick(
        ctx,
        sfxBus,
        at,
        noiseBuf,
        ev.impactIntensity,
        Boolean(ev.move.captured)
      );

      if (ev.isDropMove) {
        scheduleSubBoom(ctx, sfxBus, at, noiseBuf, 0.9);
      }
      if (ev.isClimaxMove && config.enableClimaxFx) {
        scheduleSubBoom(ctx, sfxBus, at, noiseBuf, 1.08);
        scheduleBrilliantShimmer(ctx, sfxBus, at + 0.04);
      } else if (ev.move.classification === 'brilliant') {
        scheduleBrilliantShimmer(ctx, sfxBus, at);
      } else if (ev.move.isCheck) {
        scheduleCheckPing(ctx, sfxBus, at);
      }
    }
  }

  return activeNodes;
}

/**
 * Renders the complete stereo timeline mixdown offline (sample-accurate)
 * for direct AAC encoding in WebCodecs MP4 export.
 */
export async function renderOfflineTimelineAudio(
  plan: MotionTimelinePlan,
  config: MotionEditConfig,
  userAudioBuffer?: AudioBuffer | null,
  sampleRate = 48000
): Promise<AudioBuffer> {
  const durationSec = Math.max(0.5, plan.totalDurationSec);
  const frameCount = Math.ceil(durationSec * sampleRate);
  const offline = new OfflineAudioContext(2, frameCount, sampleRate);

  scheduleTimelineAudioGraph({
    ctx: offline,
    destination: offline.destination,
    plan,
    config,
    userAudioBuffer,
    originContextTime: 0,
    startOffsetSec: 0,
  });

  return offline.startRendering();
}

/**
 * Live audio preview player synced to the Motion Studio playhead.
 */
export class MotionPreviewAudioPlayer {
  private ctx: AudioContext | null = null;
  private isPlaying = false;

  start(
    plan: MotionTimelinePlan,
    config: MotionEditConfig,
    startOffsetSec: number,
    userAudioBuffer?: AudioBuffer | null
  ): void {
    this.stop();
    if (config.sfxVolume <= 0.005 && (!userAudioBuffer || config.musicVolume <= 0.005)) {
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.isPlaying = true;

    const origin = ctx.currentTime + 0.025;
    scheduleTimelineAudioGraph({
      ctx,
      destination: ctx.destination,
      plan,
      config,
      userAudioBuffer,
      originContextTime: origin,
      startOffsetSec: Math.max(0, startOffsetSec),
    });
  }

  stop(): void {
    this.isPlaying = false;
    if (this.ctx) {
      const prev = this.ctx;
      this.ctx = null;
      prev.close().catch(() => undefined);
    }
  }

  get active(): boolean {
    return this.isPlaying;
  }
}
