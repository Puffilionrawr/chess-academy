/**
 * Procedural Web Audio Chess SFX Synthesizer (100% offline, zero audio file fetches).
 * Shares the tactile wooden board & impact synthesis philosophy of motionAudioEngine.ts.
 */

export type ChessSfxKind =
  | 'move'
  | 'capture'
  | 'castle'
  | 'check'
  | 'promote'
  | 'gameEnd'
  | 'drillCorrect'
  | 'drillWrong'
  | 'clockLow';

interface ChessSfxConfig {
  enabled: boolean;
  volume: number; // 0..1
}

let sfxConfig: ChessSfxConfig = {
  enabled: true,
  volume: 0.7,
};

let sharedAudioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const length = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.025));
  }
  cachedNoiseBuffer = buffer;
  return buffer;
}

export function configureChessSfx(partial: Partial<ChessSfxConfig>): void {
  if (typeof partial.enabled === 'boolean') {
    sfxConfig.enabled = partial.enabled;
  }
  if (typeof partial.volume === 'number' && Number.isFinite(partial.volume)) {
    sfxConfig.volume = Math.max(0, Math.min(1, partial.volume));
  }
}

export function getChessSfxConfig(): ChessSfxConfig {
  return { ...sfxConfig };
}

function scheduleWoodTap(
  ctx: AudioContext,
  masterGain: GainNode,
  startTime: number,
  pitchHz: number,
  gainAmount: number,
  sharpness = 1.0
): void {
  // Warm wooden body thump
  const osc = ctx.createOscillator();
  const bodyGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitchHz * 1.45, startTime);
  osc.frequency.exponentialRampToValueAtTime(Math.max(45, pitchHz * 0.55), startTime + 0.065);

  bodyGain.gain.setValueAtTime(0.0001, startTime);
  bodyGain.gain.linearRampToValueAtTime(gainAmount * 0.55, startTime + 0.004);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.085);

  osc.connect(bodyGain);
  bodyGain.connect(masterGain);
  osc.start(startTime);
  osc.stop(startTime + 0.095);

  // Crisp transient wood-on-wood clack
  const noise = ctx.createBufferSource();
  noise.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(950 * sharpness, startTime);
  filter.Q.setValueAtTime(2.1, startTime);

  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(gainAmount * 0.42, startTime);
  nGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045);

  noise.connect(filter);
  filter.connect(nGain);
  nGain.connect(masterGain);
  noise.start(startTime);
  noise.stop(startTime + 0.055);
}

function scheduleTone(
  ctx: AudioContext,
  masterGain: GainNode,
  startTime: number,
  freqHz: number,
  durationSec: number,
  type: OscillatorType,
  gainAmount: number,
  endFreqHz?: number
): void {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, startTime);
  if (endFreqHz !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreqHz), startTime + durationSec);
  }
  g.gain.setValueAtTime(0.0001, startTime);
  g.gain.linearRampToValueAtTime(gainAmount, startTime + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  osc.connect(g);
  g.connect(masterGain);
  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.015);
}

export function playChessSfx(
  kind: ChessSfxKind,
  overrides?: { force?: boolean; volume?: number }
): void {
  if (!overrides?.force && !sfxConfig.enabled) return;
  const vol = Math.max(0, Math.min(1, overrides?.volume ?? sfxConfig.volume));
  if (vol <= 0.001) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const master = ctx.createGain();
  master.gain.setValueAtTime(vol * 0.65, ctx.currentTime);
  master.connect(ctx.destination);

  const now = ctx.currentTime;

  switch (kind) {
    case 'move':
      scheduleWoodTap(ctx, master, now, 185, 0.9, 1.0);
      break;

    case 'capture':
      scheduleWoodTap(ctx, master, now, 140, 1.1, 1.55);
      scheduleWoodTap(ctx, master, now + 0.022, 230, 0.65, 1.8);
      break;

    case 'castle':
      scheduleWoodTap(ctx, master, now, 195, 0.85, 1.05);
      scheduleWoodTap(ctx, master, now + 0.095, 165, 0.92, 1.15);
      break;

    case 'check':
      scheduleWoodTap(ctx, master, now, 160, 0.85, 1.4);
      scheduleTone(ctx, master, now + 0.015, 740, 0.14, 'triangle', 0.34, 520);
      scheduleTone(ctx, master, now + 0.055, 880, 0.16, 'sine', 0.24, 660);
      break;

    case 'promote':
      scheduleWoodTap(ctx, master, now, 210, 0.75, 1.2);
      scheduleTone(ctx, master, now + 0.02, 523.25, 0.14, 'triangle', 0.28);
      scheduleTone(ctx, master, now + 0.09, 659.25, 0.16, 'triangle', 0.28);
      scheduleTone(ctx, master, now + 0.16, 783.99, 0.24, 'sine', 0.3);
      break;

    case 'gameEnd':
      scheduleTone(ctx, master, now, 392.0, 0.26, 'triangle', 0.28);
      scheduleTone(ctx, master, now + 0.11, 523.25, 0.34, 'triangle', 0.28);
      scheduleTone(ctx, master, now + 0.22, 659.25, 0.44, 'sine', 0.3);
      break;

    case 'drillCorrect':
      scheduleTone(ctx, master, now, 587.33, 0.13, 'triangle', 0.28);
      scheduleTone(ctx, master, now + 0.09, 880.0, 0.24, 'sine', 0.32);
      break;

    case 'drillWrong':
      scheduleTone(ctx, master, now, 210, 0.18, 'sawtooth', 0.16, 155);
      scheduleTone(ctx, master, now + 0.09, 165, 0.22, 'triangle', 0.18, 125);
      break;

    case 'clockLow':
      scheduleTone(ctx, master, now, 980, 0.055, 'sine', 0.18);
      break;
  }
}

export function playMoveSfxFromFlags(flags: {
  isCheckmate?: boolean;
  isCheck?: boolean;
  isPromotion?: boolean;
  isCastling?: boolean;
  isCapture?: boolean;
}): void {
  if (flags.isCheckmate) {
    playChessSfx('gameEnd');
    return;
  }
  if (flags.isCheck) {
    playChessSfx('check');
    return;
  }
  if (flags.isPromotion) {
    playChessSfx('promote');
    return;
  }
  if (flags.isCastling) {
    playChessSfx('castle');
    return;
  }
  if (flags.isCapture) {
    playChessSfx('capture');
    return;
  }
  playChessSfx('move');
}
