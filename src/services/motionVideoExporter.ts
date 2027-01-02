import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type {
  MotionEditConfig,
  MotionEditSource,
  MotionExportProgress,
  MotionExportResult,
  MotionTimelinePlan,
} from '../types/motionEdit';
import { getExportResolution } from '../utils/motionTimeline';
import {
  renderOfflineTimelineAudio,
  scheduleTimelineAudioGraph,
} from './motionAudioEngine';
import { MotionChessRenderer } from './motionRenderer';

export interface ExportCapabilityReport {
  webCodecsVideo: boolean;
  webCodecsAudio: boolean;
  mediaRecorder: boolean;
  recommendedLabel: string;
}

const AVC_CODEC_CANDIDATES = [
  'avc1.64002a', // High Profile Level 4.2 (1080p60)
  'avc1.640028', // High Profile Level 4.0
  'avc1.4d002a', // Main Profile Level 4.2
  'avc1.420028', // Baseline Profile Level 4.0
  'avc1.42001f', // Baseline Profile Level 3.1
];

async function findSupportedAvcCodec(
  width: number,
  height: number,
  fps: number,
  bitrate: number
): Promise<string | null> {
  if (typeof VideoEncoder !== 'function' || typeof VideoFrame !== 'function') {
    return null;
  }
  for (const codec of AVC_CODEC_CANDIDATES) {
    try {
      const check = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        avc: { format: 'avc' },
      });
      if (check.supported) return codec;
    } catch {
      // Try next profile
    }
  }
  return null;
}

async function isAacAudioSupported(sampleRate = 48000): Promise<boolean> {
  if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') {
    return false;
  }
  try {
    const check = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      numberOfChannels: 2,
      sampleRate,
      bitrate: 128_000,
    });
    return Boolean(check.supported);
  } catch {
    return false;
  }
}

export async function detectExportCapabilities(): Promise<ExportCapabilityReport> {
  const avc = await findSupportedAvcCodec(1080, 1920, 60, 8_000_000);
  const avc720 = avc ?? (await findSupportedAvcCodec(720, 1280, 30, 4_000_000));
  const aac = await isAacAudioSupported(48000);
  const hasMR = typeof MediaRecorder === 'function';

  return {
    webCodecsVideo: Boolean(avc720),
    webCodecsAudio: aac,
    mediaRecorder: hasMR,
    recommendedLabel: avc720
      ? aac
        ? 'WebCodecs MP4 (H.264 + AAC · Frame-Akurat)'
        : 'WebCodecs MP4 (H.264 · Video Frame-Akurat)'
      : hasMR
      ? 'MediaRecorder Fallback (WebM/MP4 Real-Time)'
      : 'Browser tidak mendukung ekspor video',
  };
}

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return cleaned || 'karsa-catur-motion-edit';
}

function nextMacrotask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function encodeAudioBufferToMuxer(
  audioBuffer: AudioBuffer,
  muxer: Muxer<ArrayBufferTarget>,
  signal?: AbortSignal
): Promise<void> {
  const sampleRate = audioBuffer.sampleRate;
  const numberOfChannels = Math.min(2, audioBuffer.numberOfChannels);
  const totalFrames = audioBuffer.length;

  let encoderError: Error | null = null;
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      muxer.addAudioChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  audioEncoder.configure({
    codec: 'mp4a.40.2',
    numberOfChannels,
    sampleRate,
    bitrate: 128_000,
  });

  const left = audioBuffer.getChannelData(0);
  const right = numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
  const chunkFrames = 4096;

  try {
    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      if (signal?.aborted) throw new Error('EXPORT_ABORTED');
      if (encoderError) throw encoderError;

      const count = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(count * numberOfChannels);
      planar.set(left.subarray(offset, offset + count), 0);
      if (numberOfChannels > 1) {
        planar.set(right.subarray(offset, offset + count), count);
      }

      const timestampUs = Math.round((offset / sampleRate) * 1_000_000);
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels,
        timestamp: timestampUs,
        data: planar,
      });

      audioEncoder.encode(audioData);
      audioData.close();

      while (audioEncoder.encodeQueueSize > 12) {
        await new Promise((r) => setTimeout(r, 4));
      }
    }

    await audioEncoder.flush();
    if (encoderError) throw encoderError;
  } finally {
    if (audioEncoder.state !== 'closed') {
      audioEncoder.close();
    }
  }
}

async function exportWithWebCodecsMp4(params: {
  source: MotionEditSource;
  plan: MotionTimelinePlan;
  config: MotionEditConfig;
  userAudioBuffer?: AudioBuffer | null;
  avcCodec: string;
  includeAudio: boolean;
  onProgress?: (progress: MotionExportProgress) => void;
  signal?: AbortSignal;
}): Promise<MotionExportResult> {
  const {
    source,
    plan,
    config,
    userAudioBuffer,
    avcCodec,
    includeAudio,
    onProgress,
    signal,
  } = params;

  const res = getExportResolution(config.aspectRatio, config.quality);
  const totalFrames = Math.max(1, Math.ceil(plan.totalDurationSec * res.fps));
  const frameDurationUs = Math.round(1_000_000 / res.fps);

  onProgress?.({
    phase: 'preparing',
    frame: 0,
    totalFrames,
    percent: 2,
    etaSec: null,
    message: `Menyiapkan renderer ${res.label}...`,
  });

  let offlineAudio: AudioBuffer | null = null;
  const wantAudio =
    includeAudio &&
    (config.sfxVolume > 0.005 || Boolean(userAudioBuffer && config.musicVolume > 0.005));

  if (wantAudio) {
    onProgress?.({
      phase: 'rendering-audio',
      frame: 0,
      totalFrames,
      percent: 6,
      etaSec: null,
      message: 'Merender mixdown audio & SFX sinematik...',
    });
    offlineAudio = await renderOfflineTimelineAudio(plan, config, userAudioBuffer, 48000);
    if (signal?.aborted) throw new Error('EXPORT_ABORTED');
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: {
      codec: 'avc',
      width: res.width,
      height: res.height,
      frameRate: res.fps,
    },
    ...(offlineAudio
      ? {
          audio: {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: offlineAudio.sampleRate,
          },
        }
      : {}),
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: avcCodec,
    width: res.width,
    height: res.height,
    bitrate: res.videoBitrate,
    framerate: res.fps,
    avc: { format: 'avc' },
  });

  const renderer = new MotionChessRenderer(res.width, res.height);
  const startWallMs = performance.now();

  try {
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) throw new Error('EXPORT_ABORTED');
      if (encoderError) throw encoderError;

      const timeSec = i / res.fps;
      renderer.renderAtTime(source, plan, config, timeSec);

      const timestampUs = Math.round((i * 1_000_000) / res.fps);
      const frame = new VideoFrame(renderer.outputCanvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });

      const isKeyFrame = i % (res.fps * 2) === 0;
      videoEncoder.encode(frame, { keyFrame: isKeyFrame });
      frame.close();

      while (videoEncoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
        if (signal?.aborted) throw new Error('EXPORT_ABORTED');
      }

      if (i % 4 === 0 || i === totalFrames - 1) {
        const elapsedSec = (performance.now() - startWallMs) / 1000;
        const framesDone = i + 1;
        const rate = framesDone / Math.max(0.05, elapsedSec);
        const remainingFrames = totalFrames - framesDone;
        const etaSec = remainingFrames / Math.max(0.5, rate);
        const videoFraction = framesDone / totalFrames;
        const percent = Math.min(92, Math.round(8 + videoFraction * 84));

        onProgress?.({
          phase: 'encoding-video',
          frame: framesDone,
          totalFrames,
          percent,
          etaSec,
          message: `Merender frame ${framesDone}/${totalFrames} (${res.label})`,
        });
        await nextMacrotask();
      }
    }

    onProgress?.({
      phase: 'muxing',
      frame: totalFrames,
      totalFrames,
      percent: 94,
      etaSec: 1,
      message: 'Menyelesaikan encoding H.264 & muxing MP4...',
    });

    await videoEncoder.flush();
    if (encoderError) throw encoderError;

    if (offlineAudio) {
      await encodeAudioBufferToMuxer(offlineAudio, muxer, signal);
    }

    muxer.finalize();

    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const filename = `${sanitizeFilename(config.customTitle || source.title)}-${config.preset}.mp4`;

    onProgress?.({
      phase: 'done',
      frame: totalFrames,
      totalFrames,
      percent: 100,
      etaSec: 0,
      message: 'Ekspor MP4 selesai!',
    });

    return {
      blob,
      filename,
      mimeType: 'video/mp4',
      extension: 'mp4',
      method: 'webcodecs-mp4',
      durationSec: plan.totalDurationSec,
      width: res.width,
      height: res.height,
      fps: res.fps,
      sizeBytes: blob.size,
    };
  } finally {
    renderer.dispose();
    if (videoEncoder.state !== 'closed') {
      videoEncoder.close();
    }
  }
}

async function exportWithMediaRecorder(params: {
  source: MotionEditSource;
  plan: MotionTimelinePlan;
  config: MotionEditConfig;
  userAudioBuffer?: AudioBuffer | null;
  onProgress?: (progress: MotionExportProgress) => void;
  signal?: AbortSignal;
}): Promise<MotionExportResult> {
  const { source, plan, config, userAudioBuffer, onProgress, signal } = params;
  if (typeof MediaRecorder !== 'function') {
    throw new Error('Browser ini tidak mendukung WebCodecs maupun MediaRecorder.');
  }

  const res = getExportResolution(config.aspectRatio, config.quality);
  const fps = Math.min(30, res.fps); // Real-time MediaRecorder stays smooth at 30fps
  const totalFrames = Math.max(1, Math.ceil(plan.totalDurationSec * fps));

  const mimeCandidates = [
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
  const extension: 'mp4' | 'webm' = chosenMime.startsWith('video/mp4') ? 'mp4' : 'webm';

  const renderer = new MotionChessRenderer(res.width, res.height);
  const videoStream = renderer.outputCanvas.captureStream(fps);

  let audioCtx: AudioContext | null = null;
  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));

  const wantAudio =
    config.sfxVolume > 0.005 || Boolean(userAudioBuffer && config.musicVolume > 0.005);

  if (wantAudio && typeof AudioContext === 'function') {
    audioCtx = new AudioContext();
    const audioDest = audioCtx.createMediaStreamDestination();
    scheduleTimelineAudioGraph({
      ctx: audioCtx,
      destination: audioDest,
      plan,
      config,
      userAudioBuffer,
      originContextTime: audioCtx.currentTime + 0.05,
      startOffsetSec: 0,
    });
    audioDest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
  }

  const chunks: Blob[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: chosenMime,
    videoBitsPerSecond: res.videoBitrate,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise<MotionExportResult>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      cancelAnimationFrame(rafId);
      renderer.dispose();
      combinedStream.getTracks().forEach((t) => t.stop());
      if (audioCtx) {
        audioCtx.close().catch(() => undefined);
        audioCtx = null;
      }
    };

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
      reject(err);
    };

    recorder.onerror = () => fail(new Error('MediaRecorder gagal merekam stream video.'));
    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const blob = new Blob(chunks, { type: chosenMime });
      const filename = `${sanitizeFilename(config.customTitle || source.title)}-${config.preset}.${extension}`;
      onProgress?.({
        phase: 'done',
        frame: totalFrames,
        totalFrames,
        percent: 100,
        etaSec: 0,
        message: `Ekspor ${extension.toUpperCase()} selesai!`,
      });
      resolve({
        blob,
        filename,
        mimeType: chosenMime,
        extension,
        method: 'mediarecorder',
        durationSec: plan.totalDurationSec,
        width: res.width,
        height: res.height,
        fps,
        sizeBytes: blob.size,
      });
    };

    const startMs = performance.now();
    renderer.renderAtTime(source, plan, config, 0);
    recorder.start(250);

    const tick = () => {
      if (signal?.aborted) {
        fail(new Error('EXPORT_ABORTED'));
        return;
      }
      const elapsedSec = (performance.now() - startMs) / 1000;
      renderer.renderAtTime(source, plan, config, Math.min(elapsedSec, plan.totalDurationSec));

      const frame = Math.min(totalFrames, Math.floor(elapsedSec * fps));
      const pct = Math.min(96, Math.round((elapsedSec / Math.max(0.1, plan.totalDurationSec)) * 96));
      onProgress?.({
        phase: 'encoding-video',
        frame,
        totalFrames,
        percent: pct,
        etaSec: Math.max(0, plan.totalDurationSec - elapsedSec),
        message: `Merekam real-time ${elapsedSec.toFixed(1)}s / ${plan.totalDurationSec.toFixed(1)}s`,
      });

      if (elapsedSec >= plan.totalDurationSec + 0.08) {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
  });
}

/**
 * Exports the Motion Chess Edit video to MP4 (preferred via deterministic WebCodecs + mp4-muxer),
 * automatically falling back to MediaRecorder when WebCodecs H.264 isn't available.
 */
export async function exportMotionChessVideo(params: {
  source: MotionEditSource;
  plan: MotionTimelinePlan;
  config: MotionEditConfig;
  userAudioBuffer?: AudioBuffer | null;
  onProgress?: (progress: MotionExportProgress) => void;
  signal?: AbortSignal;
}): Promise<MotionExportResult> {
  const { config } = params;
  const res = getExportResolution(config.aspectRatio, config.quality);
  const avcCodec = await findSupportedAvcCodec(res.width, res.height, res.fps, res.videoBitrate);

  if (avcCodec) {
    const aacOk = await isAacAudioSupported(48000);
    return exportWithWebCodecsMp4({
      ...params,
      avcCodec,
      includeAudio: aacOk,
    });
  }

  return exportWithMediaRecorder(params);
}

export function triggerMotionVideoDownload(result: MotionExportResult): void {
  const url = URL.createObjectURL(result.blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = result.filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
