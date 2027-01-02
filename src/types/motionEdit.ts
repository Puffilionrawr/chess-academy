import type { MoveClassification, PieceColor, PieceType } from './chess';

export type MotionPresetId =
  | 'monochrome-flash'
  | 'fiery-trap'
  | 'galactic-phonk'
  | 'crimson-mist';

export type MotionAspectRatio = '9:16' | '1:1' | '16:9';

export type MotionQualityPreset = 'hd-1080p60' | 'fast-720p30';

export type MotionPace = 'hype' | 'balanced' | 'cinematic';

export type MotionPieceStyle = 'sculpted-3d' | 'relief-25d';

export type MotionCameraShotId =
  | 'top-2d'
  | 'drop-hero'
  | 'dutch-left'
  | 'dutch-right'
  | 'low-sweep'
  | 'climax-orbit';

export interface MotionPresetMeta {
  id: MotionPresetId;
  name: string;
  tagline: string;
  badgeText: string;
  accentHex: string;
  secondaryHex: string;
  referenceStyle: string;
  defaultPace: MotionPace;
  defaultShowcaseId: string;
  defaultBpm: number;
}

export interface MotionEditMove {
  ply: number;
  moveNumber: number;
  color: PieceColor;
  san: string;
  uci: string;
  from: string;
  to: string;
  piece: PieceType;
  fenBefore: string;
  fenAfter: string;
  captured?: PieceType;
  promotion?: PieceType;
  isCheck: boolean;
  isCheckmate: boolean;
  isCastling: boolean;
  isSacrifice?: boolean;
  classification?: MoveClassification;
}

export interface MotionEditSource {
  id: string;
  title: string;
  subtitle?: string;
  whiteName: string;
  blackName: string;
  openingName?: string;
  result?: string;
  startFen: string;
  pgn: string;
  moves: MotionEditMove[];
  recommendedOrientation: PieceColor;
  recommendedStartPly?: number;
  recommendedEndPly?: number;
  recommendedDropPly?: number;
  hasStockfishAnalysis: boolean;
}

export interface MotionEditConfig {
  preset: MotionPresetId;
  pieceStyle: MotionPieceStyle;
  aspectRatio: MotionAspectRatio;
  quality: MotionQualityPreset;
  orientation: PieceColor;
  pace: MotionPace;
  /** 1-based inclusive ply range into source.moves */
  startPly: number;
  endPly: number;
  /** Optional beat-drop timestamp in seconds (relative to timeline start) */
  beatDropSec: number | null;
  /** Snap post-drop moves and visual pulses to detected audio beats */
  beatSyncEnabled: boolean;
  /** Optional detected bass-onset beat timestamps in seconds (track-relative) */
  audioBeatTimesSec?: number[];
  /** Audio trim offset in seconds into uploaded music track */
  musicOffsetSec: number;
  /** Relative gain for uploaded music (0..1) */
  musicVolume: number;
  /** Relative gain for procedural chess & cinematic SFX (0..1) */
  sfxVolume: number;
  /** Enable full WebGL HDR Bloom + Tilt-Shift DoF + Motion Blur + Ink-Wash shader */
  cinematicPostFx: boolean;
  /** Show Chess.com-style eval badges (Book, !, ★, !!, ??) */
  showBadges: boolean;
  /** Show intro title card & kinetic typography callouts */
  showTitleCard: boolean;
  /** Custom title override (falls back to source.title) */
  customTitle: string;
  /** Show subtle Karsa Catur watermark at bottom */
  showWatermark: boolean;
  /** Show dramatic checkmate / finale shatter & energy FX */
  enableClimaxFx: boolean;
}

export type MotionBadgeType =
  | 'book'
  | 'brilliant'
  | 'great'
  | 'best'
  | 'blunder'
  | 'checkmate';

export interface MotionTimelineEvent {
  /** Index inside sliced clip moves (0-based) */
  clipIndex: number;
  move: MotionEditMove;
  /** Timestamp when piece starts sliding */
  startSec: number;
  /** Timestamp when piece lands on target square */
  impactSec: number;
  /** Timestamp when hold ends and next move starts */
  endSec: number;
  /** Duration of piece travel animation */
  slideDurSec: number;
  /** True if this move is the 2D -> 3D beat-drop trigger */
  isDropMove: boolean;
  /** True if this move is the dramatic finale / checkmate move */
  isClimaxMove: boolean;
  /** Visual emphasis intensity 0..1 */
  impactIntensity: number;
  /** Badge to display upon landing (if showBadges is enabled) */
  badge: MotionBadgeType | null;
  /** Camera angle assigned to this post-drop beat */
  cameraShot: MotionCameraShotId;
}

export interface MotionTimelinePlan {
  startFen: string;
  events: MotionTimelineEvent[];
  introEndSec: number;
  dropTimeSec: number;
  climaxTimeSec: number;
  totalDurationSec: number;
  dropClipIndex: number;
  climaxClipIndex: number;
  /** Timeline-aligned bass beat timestamps used for live FOV/Bloom pump */
  beatGridSec: number[];
}

export interface MotionCameraState {
  shotId: MotionCameraShotId;
  /** 0 = flat top-down 2D, 1 = full 3D cinema perspective */
  perspectiveMix: number;
  /** Camera pitch tilt in radians (0 = straight down, ~1.1 = low dramatic angle) */
  pitchRad: number;
  /** Dutch angle roll in radians */
  rollRad: number;
  /** Horizontal orbit yaw in radians */
  yawRad: number;
  /** Zoom factor (> 1 punches closer to board) */
  zoom: number;
  /** Vertical field-of-view in degrees (telephoto hero vs wide punch) */
  fov: number;
  /** Board focus target in normalized board coordinates (-4..4) */
  focusX: number;
  focusZ: number;
  /** Screen-space camera shake offsets */
  shakeX: number;
  shakeY: number;
  /** 0..1 Tilt-shift depth-of-field bokeh strength */
  dofStrength: number;
  /** 0..1 Radial whip/zoom motion blur intensity */
  motionBlur: number;
}

export interface MotionKineticCallout {
  word: string;
  sub: string;
  ageSec: number;
  durationSec: number;
  accent: 'cyan' | 'amber' | 'rose' | 'white';
}

export interface MotionCaptureBurst {
  square: string;
  ageSec: number;
  seed: number;
  color: PieceColor;
  isClimax: boolean;
}

export interface MotionFrameSample {
  timeSec: number;
  progress: number;
  phase: 'intro' | 'buildup-2d' | 'drop-3d' | 'climax';
  /** Current board FEN to render */
  boardFen: string;
  /** Active move currently sliding or recently landed */
  activeEvent: MotionTimelineEvent | null;
  /** 0..1 travel progress of activeEvent piece (1 once landed) */
  moveTravelT: number;
  /** Seconds elapsed since activeEvent impact (< 0 while still sliding) */
  sinceImpactSec: number;
  /** Last landed move (for persistent square highlight) */
  lastLandedEvent: MotionTimelineEvent | null;
  /** 0..1 flash burst intensity right on the beat drop */
  dropFlash: number;
  /** 0..1 GLSL organic ink-wash transition wave around the beat drop */
  inkWashProgress: number;
  /** 0..1 expanding refractive shockwave wave on drop/impact/climax */
  shockwaveWave: number;
  /** 0..1 tension riser intensity right before beat drop */
  preDropTension: number;
  /** 0..1 impact pulse right after each post-drop move lands */
  impactPulse: number;
  /** 0..1 rhythmic kick/bass pulse synced to audio beat-grid or preset BPM */
  beatPump: number;
  /** 0..1 climax progression starting at climax impact */
  climaxProgress: number;
  /** 0..1 foreground 3D piece fly-by sweep progress */
  flybyProgress: number;
  /** Piece type & color used for foreground fly-by */
  flybyPiece: { type: PieceType; color: PieceColor } | null;
  /** Active 3D capture / checkmate crystal shatter burst */
  captureBurst: MotionCaptureBurst | null;
  /** Camera rig state */
  camera: MotionCameraState;
  /** Active badge overlay if within display window */
  activeBadge: {
    type: MotionBadgeType;
    square: string;
    ageSec: number;
    opacity: number;
  } | null;
  /** Kinetic typography callout burst */
  kineticCallout: MotionKineticCallout | null;
  /** Square of king currently in check or checkmated */
  checkedKingSquare: string | null;
  /** True when the board is in checkmate at this frame */
  isCheckmatedFrame: boolean;
}

export interface ExportResolution {
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  label: string;
}

export interface MotionExportProgress {
  phase: 'preparing' | 'rendering-audio' | 'encoding-video' | 'muxing' | 'done';
  frame: number;
  totalFrames: number;
  percent: number;
  etaSec: number | null;
  message: string;
}

export interface MotionExportResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  extension: 'mp4' | 'webm';
  method: 'webcodecs-mp4' | 'mediarecorder';
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  sizeBytes: number;
}
