import type { MotionEditConfig, MotionTimelinePlan } from '../types/motionEdit';

export interface AnalyzedAudioTrack {
  fileName: string;
  durationSec: number;
  buffer: AudioBuffer;
  /** Normalized RMS peaks (0..1) for waveform timeline display */
  waveformPeaks: number[];
  /** Auto-estimated energy jump timestamp in seconds */
  suggestedBeatDropSec: number;
  /** Detected bass/kick beat timestamps across the track (seconds) */
  beatTimesSec: number[];
  /** Estimated tempo in BPM */
  estimatedBpm: number;
}

/**
 * Pure PCM bass-onset beat-grid detector (40–180 Hz single-pole low-pass + positive energy flux).
 * Extracts both the sharpest drop point and an array of rhythmic kick timestamps for beat-quantized cuts.
 */
export function detectAudioBeatsFromPcm(
  samples: Float32Array,
  sampleRate: number
): {
  waveformPeaks: number[];
  suggestedBeatDropSec: number;
  beatTimesSec: number[];
  estimatedBpm: number;
} {
  const durationSec = samples.length / Math.max(1, sampleRate);
  const numBars = 80;
  const samplesPerBar = Math.max(1, Math.floor(samples.length / numBars));
  const rawRms: number[] = [];
  let maxRms = 0.0001;

  for (let i = 0; i < numBars; i++) {
    const start = i * samplesPerBar;
    const end = Math.min(samples.length, start + samplesPerBar);
    let sumSq = 0;
    const stride = Math.max(1, Math.floor((end - start) / 256));
    let count = 0;
    for (let s = start; s < end; s += stride) {
      const v = samples[s];
      sumSq += v * v;
      count++;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, count));
    rawRms.push(rms);
    if (rms > maxRms) maxRms = rms;
  }

  const waveformPeaks = rawRms.map((v) => Math.min(1, v / maxRms));

  // Hop-based low-passed bass energy envelope (20ms hops) for kick/bass onset detection
  const hopSec = 0.02;
  const hopSamples = Math.max(1, Math.floor(sampleRate * hopSec));
  const totalHops = Math.floor(samples.length / hopSamples);
  const lpCutoffHz = 165;
  const dt = 1 / Math.max(1, sampleRate);
  const rc = 1 / (2 * Math.PI * lpCutoffHz);
  const alpha = dt / (rc + dt);

  const bassEnergy = new Float32Array(totalHops);
  let lpState = 0;
  let maxBass = 0.0001;

  for (let h = 0; h < totalHops; h++) {
    const start = h * hopSamples;
    const end = Math.min(samples.length, start + hopSamples);
    let sumSq = 0;
    for (let s = start; s < end; s++) {
      lpState += alpha * (samples[s] - lpState);
      sumSq += lpState * lpState;
    }
    const e = Math.sqrt(sumSq / Math.max(1, end - start));
    bassEnergy[h] = e;
    if (e > maxBass) maxBass = e;
  }

  // Positive flux onset strength
  const flux = new Float32Array(totalHops);
  for (let h = 1; h < totalHops; h++) {
    const diff = bassEnergy[h] - bassEnergy[h - 1];
    flux[h] = diff > 0 ? diff / maxBass : 0;
  }

  // Adaptive local threshold peak picking (min spacing 0.30s -> max 200 BPM)
  const minPeakGapHops = Math.max(1, Math.round(0.3 / hopSec));
  const localWinHops = Math.max(4, Math.round(0.6 / hopSec));
  const beatTimesSec: number[] = [];
  let lastBeatHop = -minPeakGapHops;

  for (let h = 2; h < totalHops - 2; h++) {
    const cur = flux[h];
    if (cur < 0.055) continue;
    if (cur < flux[h - 1] || cur < flux[h + 1]) continue;
    if (h - lastBeatHop < minPeakGapHops) continue;

    let localSum = 0;
    let localCount = 0;
    const wStart = Math.max(0, h - localWinHops);
    const wEnd = Math.min(totalHops - 1, h + localWinHops);
    for (let k = wStart; k <= wEnd; k++) {
      localSum += flux[k];
      localCount++;
    }
    const localAvg = localSum / Math.max(1, localCount);
    if (cur > localAvg * 1.55 + 0.03) {
      beatTimesSec.push(Number((h * hopSec).toFixed(3)));
      lastBeatHop = h;
    }
  }

  // Estimate BPM from median inter-onset interval (clamped 75..175 BPM)
  let estimatedBpm = 124;
  if (beatTimesSec.length >= 4) {
    const intervals: number[] = [];
    for (let i = 1; i < beatTimesSec.length; i++) {
      let gap = beatTimesSec[i] - beatTimesSec[i - 1];
      while (gap > 0.85) gap *= 0.5;
      while (gap < 0.34) gap *= 2;
      intervals.push(gap);
    }
    intervals.sort((a, b) => a - b);
    const medianGap = intervals[Math.floor(intervals.length / 2)] || 0.48;
    estimatedBpm = Math.max(75, Math.min(175, Math.round(60 / medianGap)));
  }

  // Estimate beat drop: largest sustained upward bass jump inside first 24 seconds
  const searchLimitHop = Math.min(totalHops - 12, Math.floor(Math.min(durationSec * 0.78, 24) / hopSec));
  let bestJump = 0;
  let bestDropSec = Math.min(4.2, Math.max(1.5, durationSec * 0.22));
  const startSearchHop = Math.min(searchLimitHop, Math.floor(0.8 / hopSec));

  for (let h = startSearchHop; h < searchLimitHop; h += 2) {
    let before = 0;
    let after = 0;
    const span = 12; // 240ms window
    for (let k = 1; k <= span; k++) {
      before += bassEnergy[Math.max(0, h - k)];
      after += bassEnergy[Math.min(totalHops - 1, h + k)];
    }
    const beforeAvg = before / span;
    const afterAvg = after / span;
    const jump = (afterAvg - beforeAvg) * (afterAvg / maxBass);
    if (jump > bestJump) {
      bestJump = jump;
      bestDropSec = h * hopSec;
    }
  }

  // Snap suggestedBeatDropSec to closest detected beat onset within 0.25s if present
  let snappedDrop = bestDropSec;
  let closestDist = 0.25;
  for (const bt of beatTimesSec) {
    const d = Math.abs(bt - bestDropSec);
    if (d < closestDist) {
      closestDist = d;
      snappedDrop = bt;
    }
  }

  return {
    waveformPeaks,
    suggestedBeatDropSec: Number(snappedDrop.toFixed(2)),
    beatTimesSec,
    estimatedBpm,
  };
}

/**
 * Decodes a user-selected local audio file (MP3, WAV, OGG, M4A) via Web Audio API,
 * computes an 80-bar waveform preview, detects BPM + bass beat-grid, and estimates beat drop.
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
    const analysis = detectAudioBeatsFromPcm(channel, buffer.sampleRate);

    return {
      fileName: file.name,
      durationSec: buffer.duration,
      buffer,
      waveformPeaks: analysis.waveformPeaks,
      suggestedBeatDropSec: analysis.suggestedBeatDropSec,
      beatTimesSec: analysis.beatTimesSec,
      estimatedBpm: analysis.estimatedBpm,
    };
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

function createNoiseBuffer(ctx: BaseAudioContext, durationSec: number): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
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

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  const startFreq = isCapture ? 220 : 180;
  osc.frequency.setValueAtTime(startFreq, t);
  osc.frequency.exponentialRampToValueAtTime(isCapture ? 48 : 66, t + (isCapture ? 0.14 : 0.08));

  const peak = Math.min(0.88, (isCapture ? 0.58 : 0.35) * (0.65 + intensity * 0.5));
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + (isCapture ? 0.16 : 0.095));

  osc.connect(gain);
  gain.connect(dest);
  osc.start(t);
  osc.stop(t + 0.18);

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(isCapture ? 1950 : 1400, t);
  filter.Q.setValueAtTime(1.6, t);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, t);
  nGain.gain.linearRampToValueAtTime(isCapture ? 0.38 : 0.18, t + 0.002);
  nGain.gain.exponentialRampToValueAtTime(0.0001, t + (isCapture ? 0.075 : 0.035));

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(dest);
  noise.start(t);
  noise.stop(t + 0.09);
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
  const notes = [587.33, 880, 1174.66, 1760];
  notes.forEach((freq, idx) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    const start = t + idx * 0.028;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.13, start + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.48);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(start);
    osc.stop(start + 0.5);
  });
}

function schedulePreDropRiser(
  ctx: BaseAudioContext,
  dest: AudioNode,
  dropSec: number,
  noiseBuf: AudioBuffer
): void {
  const dur = Math.min(0.75, Math.max(0.18, dropSec - 0.05));
  const start = Math.max(0.001, dropSec - dur);

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  noise.loop = true;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(3.4, start);
  filter.frequency.setValueAtTime(200, start);
  filter.frequency.exponentialRampToValueAtTime(4200, dropSec);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.32, dropSec - 0.01);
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

  const sub = ctx.createOscillator();
  const subGain = ctx.createGain();
  sub.type = 'sine';
  sub.frequency.setValueAtTime(132, t);
  sub.frequency.exponentialRampToValueAtTime(32, t + 0.62);

  subGain.gain.setValueAtTime(0.0001, t);
  subGain.gain.linearRampToValueAtTime(0.68 * power, t + 0.01);
  subGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);

  sub.connect(subGain);
  subGain.connect(dest);
  sub.start(t);
  sub.stop(t + 0.94);

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2600, t);
  lp.frequency.exponentialRampToValueAtTime(210, t + 0.55);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.0001, t);
  nGain.gain.linearRampToValueAtTime(0.36 * power, t + 0.006);
  nGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);

  noise.connect(lp);
  lp.connect(nGain);
  nGain.connect(dest);
  noise.start(t);
  noise.stop(t + 0.64);
}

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

  if (config.sfxVolume > 0.005) {
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = Math.min(1, config.sfxVolume);
    sfxBus.connect(master);
    activeNodes.push(sfxBus);

    const noiseBuf = createNoiseBuffer(ctx, 0.8);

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
        scheduleSubBoom(ctx, sfxBus, at, noiseBuf, 0.95);
      }
      if (ev.isClimaxMove && config.enableClimaxFx) {
        scheduleSubBoom(ctx, sfxBus, at, noiseBuf, 1.12);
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
