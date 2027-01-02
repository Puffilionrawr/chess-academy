import * as THREE from 'three';
import { Chess } from 'chess.js';
import type { PieceColor, PieceType } from '../types/chess';
import type {
  MotionBadgeType,
  MotionEditConfig,
  MotionEditSource,
  MotionFrameSample,
  MotionPresetId,
  MotionTimelinePlan,
} from '../types/motionEdit';
import { sampleTimelineAtTime, squareToBoardXZ } from '../utils/motionTimeline';

interface PresetVisualPalette {
  bg2dHex: string;
  bg3dTopHex: string;
  bg3dBottomHex: string;
  lightSq2d: number;
  darkSq2d: number;
  lightSq3d: number;
  darkSq3d: number;
  frameColor3d: number;
  frameTrimColor: number;
  highlightFrom: number;
  highlightTo: number;
  accentHex: string;
  secondaryHex: string;
  particleColorA: number;
  particleColorB: number;
  spotLightColor: number;
  rimLightColor: number;
  shatterTilesOnClimax: boolean;
}

const PRESET_PALETTES: Record<MotionPresetId, PresetVisualPalette> = {
  'monochrome-flash': {
    bg2dHex: '#0c0e12',
    bg3dTopHex: '#151922',
    bg3dBottomHex: '#040507',
    lightSq2d: 0xd9dee4,
    darkSq2d: 0x5c6470,
    lightSq3d: 0xb7c0cc,
    darkSq3d: 0x262c36,
    frameColor3d: 0x0d1016,
    frameTrimColor: 0x94a3b8,
    highlightFrom: 0x94a3b8,
    highlightTo: 0x38bdf8,
    accentHex: '#f8fafc',
    secondaryHex: '#22d3ee',
    particleColorA: 0xe2e8f0,
    particleColorB: 0x38bdf8,
    spotLightColor: 0xf8fafc,
    rimLightColor: 0x38bdf8,
    shatterTilesOnClimax: false,
  },
  'fiery-trap': {
    bg2dHex: '#121216',
    bg3dTopHex: '#231107',
    bg3dBottomHex: '#070403',
    lightSq2d: 0xe7e5df,
    darkSq2d: 0x6f7480,
    lightSq3d: 0xc9b594,
    darkSq3d: 0x3b271c,
    frameColor3d: 0x1a0e08,
    frameTrimColor: 0xf59e0b,
    highlightFrom: 0xd97706,
    highlightTo: 0xf97316,
    accentHex: '#fb923c',
    secondaryHex: '#facc15',
    particleColorA: 0xfb923c,
    particleColorB: 0xfde047,
    spotLightColor: 0xffd79e,
    rimLightColor: 0xf97316,
    shatterTilesOnClimax: true,
  },
  'galactic-phonk': {
    bg2dHex: '#090b10',
    bg3dTopHex: '#0c1330',
    bg3dBottomHex: '#03040a',
    lightSq2d: 0xcbd5e1,
    darkSq2d: 0x475569,
    lightSq3d: 0x7c90b8,
    darkSq3d: 0x192340,
    frameColor3d: 0x0a1024,
    frameTrimColor: 0x38bdf8,
    highlightFrom: 0x6366f1,
    highlightTo: 0x38bdf8,
    accentHex: '#38bdf8',
    secondaryHex: '#c084fc',
    particleColorA: 0x38bdf8,
    particleColorB: 0xc084fc,
    spotLightColor: 0xbbe6ff,
    rimLightColor: 0xa855f7,
    shatterTilesOnClimax: true,
  },
  'crimson-mist': {
    bg2dHex: '#10080c',
    bg3dTopHex: '#2b0916',
    bg3dBottomHex: '#070206',
    lightSq2d: 0xd6ccd0,
    darkSq2d: 0x523b44,
    lightSq3d: 0xaa8692,
    darkSq3d: 0x2e1520,
    frameColor3d: 0x16070d,
    frameTrimColor: 0xf43f5e,
    highlightFrom: 0xbe123c,
    highlightTo: 0xf43f5e,
    accentHex: '#fb7185',
    secondaryHex: '#f472b6',
    particleColorA: 0xf43f5e,
    particleColorB: 0xf9a8d4,
    spotLightColor: 0xffc7d4,
    rimLightColor: 0xf43f5e,
    shatterTilesOnClimax: false,
  },
};

type PieceKey = `${PieceColor}${PieceType}`;

/**
 * Synchronously draws crisp Staunton SVG paths (from ChessPieces.tsx) onto a
 * high-DPI 2D canvas using native Path2D — zero async SVG image race conditions!
 */
function renderPieceToCanvas(type: PieceType, color: PieceColor, size = 384): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isWhite = color === 'w';
  const scale = size / 45;

  ctx.save();
  ctx.scale(scale, scale);

  // Subtle rim shadow so both white and obsidian pieces pop strongly on dark 2.5D boards
  ctx.shadowColor = isWhite ? 'rgba(15, 23, 42, 0.55)' : 'rgba(226, 232, 240, 0.32)';
  ctx.shadowBlur = isWhite ? 2.4 : 2.2;
  ctx.shadowOffsetY = 0.8;

  const fill = isWhite ? '#f8fafc' : '#151c2c';
  const stroke = isWhite ? '#0f172a' : '#e2e8f0';
  const accent = isWhite ? '#1e293b' : '#cbd5e1';

  const drawPaths = (paths: string[], fillStyle: string, strokeStyle: string, lw = 1.65) => {
    ctx.fillStyle = fillStyle;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const d of paths) {
      const p = new Path2D(d);
      ctx.fill(p);
      ctx.stroke(p);
    }
  };

  const strokePaths = (paths: string[], strokeStyle: string, lw = 1.2) => {
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const d of paths) {
      const p = new Path2D(d);
      ctx.stroke(p);
    }
  };

  const drawCircle = (
    cx: number,
    cy: number,
    r: number,
    fillStyle: string,
    strokeStyle?: string,
    lw = 1.5
  ) => {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = fillStyle;
    ctx.fill();
    if (strokeStyle) {
      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };

  switch (type) {
    case 'p':
      drawPaths(
        [
          'M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z',
        ],
        fill,
        stroke,
        1.75
      );
      if (!isWhite) {
        ctx.shadowBlur = 0;
        strokePaths(['M15.5 36.5h14'], accent, 1.25);
      }
      break;

    case 'r':
      drawPaths(
        [
          'M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5',
          'M34 14l-3 3H14l-3-3',
          'M31 17v12.5H14V17',
          'M31 29.5l1.5 2.5h-20l1.5-2.5',
        ],
        fill,
        stroke,
        1.6
      );
      ctx.shadowBlur = 0;
      strokePaths(
        ['M12 35.5h21', 'M13 31.5h19', 'M14 29.5h17', 'M14 16.5h17', 'M11 14h23'],
        accent,
        1.15
      );
      break;

    case 'n':
      drawPaths(
        [
          'M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21',
          'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3',
        ],
        fill,
        stroke,
        1.6
      );
      ctx.shadowBlur = 0;
      drawCircle(15, 15.5, 1.35, accent);
      drawCircle(9.3, 25.5, 0.7, accent);
      if (!isWhite) {
        ctx.save();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = accent;
        ctx.fill(
          new Path2D(
            'M24.55 10.4l-.45 1.45.5.15c3.15 1 5.65 2.49 7.9 6.75S35.75 29.06 35.25 39l-.05.5h2.25l.05-.5c.5-10.06-.88-16.85-3.25-21.34-2.37-4.49-5.79-6.64-9.19-7.16l-.51-.1z'
          )
        );
        ctx.restore();
      }
      break;

    case 'b':
      drawPaths(
        [
          'M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z',
          'M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z',
        ],
        fill,
        stroke,
        1.6
      );
      drawCircle(22.5, 8, 2.5, fill, stroke, 1.55);
      ctx.shadowBlur = 0;
      strokePaths(['M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5'], accent, 1.45);
      break;

    case 'q':
      drawCircle(6, 12, 2.2, fill, stroke, 1.5);
      drawCircle(14, 9, 2.2, fill, stroke, 1.5);
      drawCircle(22.5, 8, 2.2, fill, stroke, 1.5);
      drawCircle(31, 9, 2.2, fill, stroke, 1.5);
      drawCircle(39, 12, 2.2, fill, stroke, 1.5);
      drawPaths(
        [
          'M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z',
          'M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z',
        ],
        fill,
        stroke,
        1.55
      );
      ctx.shadowBlur = 0;
      strokePaths(['M11.5 30c3.5-1 18.5-1 22 0', 'M12 33.5c6-1 15-1 21 0'], accent, 1.2);
      break;

    case 'k':
      strokePaths(['M22.5 11.63V6M20 8h5'], stroke, 2.0);
      drawPaths(
        [
          'M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5',
          'M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z',
        ],
        fill,
        stroke,
        1.6
      );
      ctx.shadowBlur = 0;
      strokePaths(
        [
          'M11.5 30c5.5-3 15.5-3 21 0',
          'M11.5 33.5c5.5-3 15.5-3 21 0',
          'M11.5 37c5.5-3 15.5-3 21 0',
        ],
        accent,
        1.25
      );
      break;
  }

  ctx.restore();
  return canvas;
}

function createSoftGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createShadowDiscTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.65, 'rgba(0,0,0,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

interface TileSlot {
  col: number;
  row: number;
  isLight: boolean;
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  baseX: number;
  baseZ: number;
  shatterSeed: number;
  shatterLift: number;
  shatterSpinX: number;
  shatterSpinY: number;
  shatterSpinZ: number;
}

interface PiecePoolItem {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
}

interface BoardPiecePlacement {
  square: string;
  type: PieceType;
  color: PieceColor;
  x: number;
  z: number;
  yLift: number;
  scale: number;
  opacity: number;
}

function deterministicHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function parseBoardPlacements(
  sample: MotionFrameSample,
  orientation: PieceColor
): BoardPiecePlacement[] {
  const placements: BoardPiecePlacement[] = [];
  const chess = new Chess(sample.boardFen);
  const board = chess.board();

  const isSliding = Boolean(sample.activeEvent && sample.moveTravelT < 1);
  const slidingMove = isSliding ? sample.activeEvent!.move : null;
  const landedMove =
    !isSliding && sample.activeEvent && sample.sinceImpactSec >= 0 && sample.sinceImpactSec < 0.25
      ? sample.activeEvent.move
      : null;

  const tEase = slidingMove ? easeOutCubic(sample.moveTravelT) : 1;

  // Castling rook companion squares if currently sliding
  let castlingRookFrom: string | null = null;
  let castlingRookTo: string | null = null;
  if (slidingMove?.isCastling) {
    const rank = slidingMove.color === 'w' ? '1' : '8';
    if (slidingMove.to === `g${rank}`) {
      castlingRookFrom = `h${rank}`;
      castlingRookTo = `f${rank}`;
    } else if (slidingMove.to === `c${rank}`) {
      castlingRookFrom = `a${rank}`;
      castlingRookTo = `d${rank}`;
    }
  }

  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = board[r][f];
      if (!cell) continue;
      const sq = cell.square;
      const pos = squareToBoardXZ(sq, orientation);

      // Sliding primary piece (starts from fenBefore)
      if (slidingMove && sq === slidingMove.from) {
        const dest = squareToBoardXZ(slidingMove.to, orientation);
        const isKnight = cell.type === 'n';
        const hopHeight = isKnight ? 0.85 : 0.22;
        const arc = Math.sin(tEase * Math.PI) * hopHeight;
        placements.push({
          square: sq,
          type: cell.type as PieceType,
          color: cell.color as PieceColor,
          x: pos.x + (dest.x - pos.x) * tEase,
          z: pos.z + (dest.z - pos.z) * tEase,
          yLift: 0.08 + arc,
          scale: 1 + Math.sin(tEase * Math.PI) * 0.14,
          opacity: 1,
        });
        continue;
      }

      // Sliding castling rook
      if (castlingRookFrom && castlingRookTo && sq === castlingRookFrom) {
        const dest = squareToBoardXZ(castlingRookTo, orientation);
        placements.push({
          square: sq,
          type: cell.type as PieceType,
          color: cell.color as PieceColor,
          x: pos.x + (dest.x - pos.x) * tEase,
          z: pos.z + (dest.z - pos.z) * tEase,
          yLift: 0.05 + Math.sin(tEase * Math.PI) * 0.15,
          scale: 1,
          opacity: 1,
        });
        continue;
      }

      // Target piece being captured fades right at impact
      let opacity = 1;
      if (slidingMove && slidingMove.captured && sq === slidingMove.to && sample.moveTravelT > 0.78) {
        opacity = Math.max(0, 1 - (sample.moveTravelT - 0.78) / 0.22);
      }

      // Landing punch scale on just-landed piece
      let scale = 1;
      let yLift = 0;
      if (landedMove && sq === landedMove.to) {
        const k = 1 - sample.sinceImpactSec / 0.25;
        scale = 1 + k * k * 0.2;
        yLift = k * 0.08;
      }

      placements.push({
        square: sq,
        type: cell.type as PieceType,
        color: cell.color as PieceColor,
        x: pos.x,
        z: pos.z,
        yLift,
        scale,
        opacity,
      });
    }
  }

  return placements;
}

/**
 * Dual-layer Three.js WebGL 2.5D/3D Cinema Renderer + 2D HUD/Post-FX Compositor.
 * Completely deterministic for any timestamp `t` so real-time playback, scrubbing,
 * and frame-by-frame WebCodecs MP4 export look 100% identical.
 */
export class MotionChessRenderer {
  public readonly outputCanvas: HTMLCanvasElement;
  public readonly isWebGL: boolean;

  private width: number;
  private height: number;
  private ctx2d: CanvasRenderingContext2D;

  // WebGL resources (nullable if browser blocks WebGL)
  private glCanvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private frameMesh: THREE.Mesh | null = null;
  private frameTrimMesh: THREE.Mesh | null = null;
  private tiles: TileSlot[] = [];
  private piecePool: PiecePoolItem[] = [];
  private spotLight: THREE.SpotLight | null = null;
  private rimLight: THREE.PointLight | null = null;
  private ambientLight: THREE.HemisphereLight | null = null;
  private particles: THREE.Points | null = null;
  private particleSeeds: Float32Array | null = null;
  private particleGeometry: THREE.BufferGeometry | null = null;
  private particleMaterial: THREE.PointsMaterial | null = null;

  // Cached piece canvases (for 2D fallback & oversized fly-by) and Three.js textures
  private pieceCanvases: Record<PieceKey, HTMLCanvasElement>;
  private pieceTextures: Partial<Record<PieceKey, THREE.CanvasTexture>> = {};
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private sharedMaterials: THREE.Material[] = [];
  private sharedTextures: THREE.Texture[] = [];

  // Reusable math objects (avoid GC churn per frame)
  private tmpColorA = new THREE.Color();
  private tmpColorB = new THREE.Color();
  private tmpColorC = new THREE.Color();
  private tmpVec3 = new THREE.Vector3();

  private disposed = false;

  constructor(width: number, height: number, targetCanvas?: HTMLCanvasElement) {
    this.width = Math.max(16, Math.round(width));
    this.height = Math.max(16, Math.round(height));

    this.outputCanvas = targetCanvas ?? document.createElement('canvas');
    this.outputCanvas.width = this.width;
    this.outputCanvas.height = this.height;
    const ctx2d = this.outputCanvas.getContext('2d');
    if (!ctx2d) {
      throw new Error('Gagal membuat 2D Canvas Context untuk Motion Chess Renderer.');
    }
    this.ctx2d = ctx2d;

    // Pre-generate crisp Staunton piece bitmaps synchronously
    const colors: PieceColor[] = ['w', 'b'];
    const types: PieceType[] = ['p', 'n', 'b', 'r', 'q', 'k'];
    const canvases = {} as Record<PieceKey, HTMLCanvasElement>;
    for (const c of colors) {
      for (const t of types) {
        canvases[`${c}${t}`] = renderPieceToCanvas(t, c, 384);
      }
    }
    this.pieceCanvases = canvases;

    this.isWebGL = this.initThreeScene();
  }

  private initThreeScene(): boolean {
    try {
      const glCanvas = document.createElement('canvas');
      glCanvas.width = this.width;
      glCanvas.height = this.height;

      const renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(this.width, this.height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(36, this.width / this.height, 0.1, 120);

      // Lights
      const ambientLight = new THREE.HemisphereLight(0xf8fafc, 0x0f172a, 1.35);
      scene.add(ambientLight);

      const spotLight = new THREE.SpotLight(0xffffff, 48, 45, Math.PI * 0.34, 0.55, 1.3);
      spotLight.position.set(0, 14, 3);
      scene.add(spotLight);
      scene.add(spotLight.target);

      const rimLight = new THREE.PointLight(0x38bdf8, 16, 28, 1.4);
      rimLight.position.set(-5.5, 4.5, -5.5);
      scene.add(rimLight);

      const boardGroup = new THREE.Group();
      scene.add(boardGroup);

      // Sleek beveled board frame & glowing trim strip
      const frameGeo = new THREE.BoxGeometry(8.62, 0.28, 8.62);
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.45,
        metalness: 0.35,
        transparent: true,
        opacity: 1,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.position.y = -0.22;
      boardGroup.add(frameMesh);

      const trimGeo = new THREE.BoxGeometry(8.72, 0.06, 8.72);
      const trimMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.45,
      });
      const frameTrimMesh = new THREE.Mesh(trimGeo, trimMat);
      frameTrimMesh.position.y = -0.15;
      boardGroup.add(frameTrimMesh);

      this.sharedGeometries.push(frameGeo, trimGeo);
      this.sharedMaterials.push(frameMat, trimMat);

      // 64 individual 3D extruded tile meshes (for glowing highlights + 3D shatter finale)
      const tileGeo = new THREE.BoxGeometry(0.985, 0.24, 0.985);
      this.sharedGeometries.push(tileGeo);

      const tiles: TileSlot[] = [];
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const isLight = (row + col) % 2 === 0;
          const mat = new THREE.MeshStandardMaterial({
            color: isLight ? 0xe2e8f0 : 0x334155,
            roughness: 0.42,
            metalness: 0.14,
            emissive: 0x000000,
            emissiveIntensity: 0,
          });
          this.sharedMaterials.push(mat);

          const mesh = new THREE.Mesh(tileGeo, mat);
          const baseX = col - 3.5;
          const baseZ = row - 3.5;
          mesh.position.set(baseX, -0.12, baseZ);
          boardGroup.add(mesh);

          const idx = row * 8 + col;
          tiles.push({
            col,
            row,
            isLight,
            mesh,
            material: mat,
            baseX,
            baseZ,
            shatterSeed: deterministicHash(idx + 3),
            shatterLift: 0.4 + deterministicHash(idx + 17) * 2.1,
            shatterSpinX: (deterministicHash(idx + 31) - 0.5) * 1.9,
            shatterSpinY: (deterministicHash(idx + 47) - 0.5) * 1.4,
            shatterSpinZ: (deterministicHash(idx + 61) - 0.5) * 1.9,
          });
        }
      }

      // Piece textures from synchronous canvases
      (Object.keys(this.pieceCanvases) as PieceKey[]).forEach((key) => {
        const tex = new THREE.CanvasTexture(this.pieceCanvases[key]);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        tex.needsUpdate = true;
        this.pieceTextures[key] = tex;
        this.sharedTextures.push(tex);
      });

      // Pool of 34 piece planes + ground shadows (supports max 32 pieces + spare)
      const pieceGeo = new THREE.PlaneGeometry(0.94, 0.94);
      const shadowGeo = new THREE.PlaneGeometry(0.84, 0.84);
      const shadowTex = createShadowDiscTexture();
      const shadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.7,
      });
      this.sharedGeometries.push(pieceGeo, shadowGeo);
      this.sharedMaterials.push(shadowMat);
      this.sharedTextures.push(shadowTex);

      const piecePool: PiecePoolItem[] = [];
      for (let i = 0; i < 34; i++) {
        const mat = new THREE.MeshBasicMaterial({
          map: this.pieceTextures.wp,
          transparent: true,
          alphaTest: 0.04,
          side: THREE.DoubleSide,
          depthWrite: true,
        });
        this.sharedMaterials.push(mat);

        const mesh = new THREE.Mesh(pieceGeo, mat);
        mesh.visible = false;
        mesh.renderOrder = 10;
        boardGroup.add(mesh);

        const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
        shadowMesh.rotation.x = -Math.PI / 2;
        shadowMesh.visible = false;
        shadowMesh.renderOrder = 5;
        boardGroup.add(shadowMesh);

        piecePool.push({ mesh, material: mat, shadowMesh });
      }

      // Deterministic 3D atmospheric particle field (180 particles)
      const particleCount = 180;
      const positions = new Float32Array(particleCount * 3);
      const colorsArr = new Float32Array(particleCount * 3);
      const seeds = new Float32Array(particleCount * 4);

      for (let i = 0; i < particleCount; i++) {
        seeds[i * 4 + 0] = (deterministicHash(i * 5 + 1) - 0.5) * 16; // x
        seeds[i * 4 + 1] = deterministicHash(i * 5 + 2) * 9 - 1.5; // y
        seeds[i * 4 + 2] = (deterministicHash(i * 5 + 3) - 0.5) * 16; // z
        seeds[i * 4 + 3] = 0.4 + deterministicHash(i * 5 + 4) * 1.1; // speed/mix
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(colorsArr, 3));

      const glowTex = createSoftGlowTexture();
      const pMat = new THREE.PointsMaterial({
        size: 0.34,
        map: glowTex,
        transparent: true,
        opacity: 0.78,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });

      const particles = new THREE.Points(pGeo, pMat);
      scene.add(particles);

      this.sharedGeometries.push(pGeo);
      this.sharedMaterials.push(pMat);
      this.sharedTextures.push(glowTex);

      this.glCanvas = glCanvas;
      this.renderer = renderer;
      this.scene = scene;
      this.camera = camera;
      this.frameMesh = frameMesh;
      this.frameTrimMesh = frameTrimMesh;
      this.tiles = tiles;
      this.piecePool = piecePool;
      this.spotLight = spotLight;
      this.rimLight = rimLight;
      this.ambientLight = ambientLight;
      this.particles = particles;
      this.particleSeeds = seeds;
      this.particleGeometry = pGeo;
      this.particleMaterial = pMat;

      return true;
    } catch {
      return false;
    }
  }

  public resize(width: number, height: number): void {
    const w = Math.max(16, Math.round(width));
    const h = Math.max(16, Math.round(height));
    if (w === this.width && h === this.height) return;

    this.width = w;
    this.height = h;
    this.outputCanvas.width = w;
    this.outputCanvas.height = h;

    if (this.renderer && this.camera && this.glCanvas) {
      this.glCanvas.width = w;
      this.glCanvas.height = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Projects a 3D board point into 2D compositor canvas pixel coordinates.
   */
  private projectBoardPoint(x: number, y: number, z: number): { x: number; y: number } {
    if (this.camera && this.isWebGL) {
      this.tmpVec3.set(x, y, z);
      this.tmpVec3.project(this.camera);
      return {
        x: (this.tmpVec3.x * 0.5 + 0.5) * this.width,
        y: (-this.tmpVec3.y * 0.5 + 0.5) * this.height,
      };
    }
    // 2D fallback projection
    const boardPx = Math.min(this.width, this.height) * 0.84;
    const cellPx = boardPx / 8;
    return {
      x: this.width * 0.5 + x * cellPx,
      y: this.height * 0.5 + z * cellPx,
    };
  }

  /**
   * Renders a single deterministic frame at `timeSec` onto `this.outputCanvas`.
   */
  public renderAtTime(
    source: MotionEditSource,
    plan: MotionTimelinePlan,
    config: MotionEditConfig,
    timeSec: number
  ): MotionFrameSample {
    const sample = sampleTimelineAtTime(plan, config, timeSec);
    if (this.disposed) return sample;

    const palette = PRESET_PALETTES[config.preset];
    const ctx = this.ctx2d;
    const w = this.width;
    const h = this.height;

    // 1. Background gradient / volumetric cinema backdrop
    this.drawBackdrop(ctx, w, h, palette, sample, config.preset);

    // 2. Render 3D WebGL board layer (or 2D fallback if WebGL unavailable)
    if (this.isWebGL && this.renderer && this.scene && this.camera && this.glCanvas) {
      this.updateThreeScene(sample, config, palette);
      this.renderer.render(this.scene, this.camera);
      ctx.drawImage(this.glCanvas, 0, 0, w, h);

      // Subtle chromatic aberration edge pulse in crimson-mist or on heavy drop
      const caAmount =
        config.preset === 'crimson-mist'
          ? sample.camera.perspectiveMix * 0.32 + sample.dropFlash * 0.85 + sample.impactPulse * 0.45
          : sample.dropFlash * 0.55;
      if (caAmount > 0.12) {
        const shift = Math.round(caAmount * w * 0.0085);
        if (shift >= 1) {
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha = Math.min(0.26, caAmount * 0.22);
          ctx.drawImage(this.glCanvas, shift, 0, w, h);
          ctx.drawImage(this.glCanvas, -shift, 0, w, h);
          ctx.restore();
        }
      }
    } else {
      this.drawFallback2DBoard(ctx, w, h, sample, config, palette);
    }

    // 3. Preset-specific screen-space VFX (impact rings, laser, chains, slash, sakura, fly-by)
    this.drawPostVfx(ctx, w, h, sample, config, palette);

    // 4. Projected Chess.com-style ripple evaluation badge
    if (sample.activeBadge && config.showBadges) {
      this.drawProjectedBadge(ctx, w, h, sample.activeBadge, config.orientation);
    }

    // 5. Cinematic vignette + beat-drop ink-wash flash
    this.drawVignetteAndFlash(ctx, w, h, sample, config.preset, palette);

    // 6. Title card, live notation badge, and watermark
    this.drawHudOverlays(ctx, w, h, source, sample, config, palette);

    return sample;
  }

  private drawBackdrop(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    palette: PresetVisualPalette,
    sample: MotionFrameSample,
    preset: MotionPresetId
  ): void {
    const pMix = sample.camera.perspectiveMix;

    if (pMix < 0.02) {
      ctx.fillStyle = palette.bg2dHex;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const grad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.42,
      w * 0.05,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.78
    );
    grad.addColorStop(0, palette.bg3dTopHex);
    grad.addColorStop(1, palette.bg3dBottomHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Volumetric mist / spotlight beams in 2.5D mode
    ctx.save();
    ctx.globalAlpha = pMix * 0.42;

    if (preset === 'fiery-trap') {
      const aura = ctx.createRadialGradient(w * 0.5, h * 0.52, w * 0.04, w * 0.5, h * 0.52, w * 0.65);
      aura.addColorStop(0, 'rgba(251, 146, 60, 0.48)');
      aura.addColorStop(0.5, 'rgba(234, 88, 12, 0.16)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    } else if (preset === 'crimson-mist') {
      const drift = Math.sin(sample.timeSec * 0.9) * w * 0.08;
      const mistTop = ctx.createRadialGradient(
        w * 0.35 + drift,
        h * 0.28,
        w * 0.04,
        w * 0.35 + drift,
        h * 0.28,
        w * 0.72
      );
      mistTop.addColorStop(0, 'rgba(244, 63, 94, 0.45)');
      mistTop.addColorStop(0.6, 'rgba(159, 18, 57, 0.15)');
      mistTop.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mistTop;
      ctx.fillRect(0, 0, w, h);

      const mistBot = ctx.createRadialGradient(
        w * 0.68 - drift,
        h * 0.76,
        w * 0.03,
        w * 0.68 - drift,
        h * 0.76,
        w * 0.68
      );
      mistBot.addColorStop(0, 'rgba(236, 72, 153, 0.36)');
      mistBot.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = mistBot;
      ctx.fillRect(0, 0, w, h);
    } else if (preset === 'galactic-phonk') {
      const nebula = ctx.createRadialGradient(
        w * 0.5,
        h * 0.48,
        w * 0.05,
        w * 0.5,
        h * 0.48,
        w * 0.76
      );
      nebula.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
      nebula.addColorStop(0.45, 'rgba(139, 92, 246, 0.22)');
      nebula.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, w, h);
    } else {
      // monochrome-flash cool spotlight haze
      const haze = ctx.createRadialGradient(w * 0.5, h * 0.48, w * 0.04, w * 0.5, h * 0.48, w * 0.62);
      haze.addColorStop(0, 'rgba(226, 232, 240, 0.24)');
      haze.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  private updateThreeScene(
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): void {
    const camera = this.camera!;
    const camState = sample.camera;
    const pMix = camState.perspectiveMix;

    // Fit entire 8.6-unit board cleanly inside any aspect ratio (9:16, 1:1, 16:9)
    const aspect = this.width / this.height;
    const vFovRad = (camera.fov * Math.PI) / 180;
    const halfV = Math.tan(vFovRad / 2);
    const halfH = halfV * aspect;
    const desiredHalfExtent = 4.65; // 8.6 board + breathing room
    const distFitH = desiredHalfExtent / Math.max(0.18, halfH);
    const distFitV = desiredHalfExtent / Math.max(0.18, halfV);
    const baseDistance = Math.max(distFitH, distFitV) * (aspect < 0.8 ? 1.06 : 1.12);
    const dist = baseDistance / Math.max(0.7, camState.zoom);

    // Spherical orbit from pure top-down (pitch = 0.001) to dramatic tilted 2.5D
    const pitch = Math.max(0.0015, camState.pitchRad);
    const yaw = camState.yawRad;

    const camX = camState.focusX + Math.sin(yaw) * Math.sin(pitch) * dist + camState.shakeX;
    const camY = Math.cos(pitch) * dist;
    const camZ = camState.focusZ + Math.cos(yaw) * Math.sin(pitch) * dist + camState.shakeY;

    camera.position.set(camX, camY, camZ);
    camera.up.set(0, 1, 0);
    camera.lookAt(camState.focusX, 0, camState.focusZ);
    if (Math.abs(camState.rollRad) > 0.0005) {
      camera.rotateZ(camState.rollRad);
    }
    camera.updateMatrixWorld();

    // Update lights
    if (this.ambientLight && this.spotLight && this.rimLight) {
      // Bright flat light in 2D mode, moody directional spotlight in 2.5D mode
      this.ambientLight.intensity = 2.05 - pMix * 1.15;
      this.spotLight.color.setHex(palette.spotLightColor);
      this.spotLight.intensity = 22 + pMix * 48 + sample.impactPulse * 24 + sample.dropFlash * 35;
      this.spotLight.position.set(
        camState.focusX + Math.sin(sample.timeSec * 0.6) * 2.4,
        13.5,
        camState.focusZ + 3.5
      );
      this.spotLight.target.position.set(camState.focusX, 0, camState.focusZ);
      this.spotLight.target.updateMatrixWorld();

      this.rimLight.color.setHex(palette.rimLightColor);
      this.rimLight.intensity = pMix * 24 + sample.climaxProgress * 22;
    }

    // Update frame & glowing trim
    const shatterMix =
      palette.shatterTilesOnClimax && sample.climaxProgress > 0
        ? easeOutCubic(sample.climaxProgress)
        : 0;

    if (this.frameMesh && this.frameTrimMesh) {
      const fMat = this.frameMesh.material as THREE.MeshStandardMaterial;
      fMat.color.setHex(palette.frameColor3d);
      fMat.opacity = Math.max(0, 1 - shatterMix * 1.5);
      this.frameMesh.visible = fMat.opacity > 0.02;

      const tMat = this.frameTrimMesh.material as THREE.MeshBasicMaterial;
      tMat.color.setHex(palette.frameTrimColor);
      tMat.opacity = Math.max(0, (0.2 + pMix * 0.65) * (1 - shatterMix * 1.6));
      this.frameTrimMesh.visible = tMat.opacity > 0.02;
    }

    // Active highlight squares
    const hlEvent = sample.lastLandedEvent ?? sample.activeEvent;
    const fromSq = hlEvent?.move.from ?? null;
    const toSq = hlEvent?.move.to ?? null;
    const fromXZ = fromSq ? squareToBoardXZ(fromSq, config.orientation) : null;
    const toXZ = toSq ? squareToBoardXZ(toSq, config.orientation) : null;
    const checkedXZ = sample.checkedKingSquare
      ? squareToBoardXZ(sample.checkedKingSquare, config.orientation)
      : null;

    // Climax epicenter for 3D tile shatter
    const epicX = checkedXZ?.x ?? toXZ?.x ?? 0;
    const epicZ = checkedXZ?.z ?? toXZ?.z ?? 0;

    // Update 64 individual tiles
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i];
      this.tmpColorA.setHex(tile.isLight ? palette.lightSq2d : palette.darkSq2d);
      this.tmpColorB.setHex(tile.isLight ? palette.lightSq3d : palette.darkSq3d);
      this.tmpColorA.lerp(this.tmpColorB, pMix);

      tile.material.color.copy(this.tmpColorA);
      tile.material.emissive.setHex(0x000000);
      tile.material.emissiveIntensity = 0;

      const isFrom =
        fromXZ !== null &&
        Math.abs(tile.baseX - fromXZ.x) < 0.1 &&
        Math.abs(tile.baseZ - fromXZ.z) < 0.1;
      const isTo =
        toXZ !== null &&
        Math.abs(tile.baseX - toXZ.x) < 0.1 &&
        Math.abs(tile.baseZ - toXZ.z) < 0.1;
      const isChecked =
        checkedXZ !== null &&
        Math.abs(tile.baseX - checkedXZ.x) < 0.1 &&
        Math.abs(tile.baseZ - checkedXZ.z) < 0.1;

      if (isFrom) {
        tile.material.emissive.setHex(palette.highlightFrom);
        tile.material.emissiveIntensity = 0.25 + pMix * 0.22;
      }
      if (isTo) {
        tile.material.emissive.setHex(palette.highlightTo);
        tile.material.emissiveIntensity = 0.35 + pMix * 0.35 + sample.impactPulse * 0.55;
      }
      if (isChecked) {
        tile.material.emissive.setHex(0xef4444);
        tile.material.emissiveIntensity = 0.55 + Math.sin(sample.timeSec * 14) * 0.25 + sample.climaxProgress * 0.5;
      }

      // 3D Shatter & floating tiles on checkmate (galactic-phonk & fiery-trap)
      if (shatterMix > 0.005) {
        const dx = tile.baseX - epicX;
        const dz = tile.baseZ - epicZ;
        const distFromEpic = Math.hypot(dx, dz);
        // Keep epicenter tiles hovering majestically while outer tiles blow outward & tilt
        const radialWeight = Math.min(1.4, Math.max(0.06, (distFromEpic - 0.55) / 4.2));
        const blast = shatterMix * radialWeight;
        const dirX = distFromEpic > 0.05 ? dx / distFromEpic : 0;
        const dirZ = distFromEpic > 0.05 ? dz / distFromEpic : 0;

        tile.mesh.position.set(
          tile.baseX + dirX * blast * (1.2 + tile.shatterSeed * 1.6),
          -0.12 +
            (tile.shatterSeed > 0.38 ? 1 : -0.65) * blast * tile.shatterLift +
            Math.sin(sample.timeSec * 2.5 + tile.shatterSeed * 6.28) * 0.15 * shatterMix,
          tile.baseZ + dirZ * blast * (1.2 + tile.shatterSeed * 1.6)
        );
        tile.mesh.rotation.set(
          blast * tile.shatterSpinX,
          blast * tile.shatterSpinY,
          blast * tile.shatterSpinZ
        );
      } else {
        tile.mesh.position.set(tile.baseX, -0.12, tile.baseZ);
        tile.mesh.rotation.set(0, 0, 0);
      }
    }

    // Update 3D chess pieces
    const placements = parseBoardPlacements(sample, config.orientation);
    const pieceTilt = -Math.PI / 2 + pMix * 0.24;

    for (let i = 0; i < this.piecePool.length; i++) {
      const slot = this.piecePool[i];
      if (i >= placements.length) {
        slot.mesh.visible = false;
        slot.shadowMesh.visible = false;
        continue;
      }
      const p = placements[i];
      const key: PieceKey = `${p.color}${p.type}`;
      const tex = this.pieceTextures[key];
      if (tex && slot.material.map !== tex) {
        slot.material.map = tex;
        slot.material.needsUpdate = true;
      }
      slot.material.opacity = p.opacity;
      slot.mesh.visible = p.opacity > 0.02;
      slot.shadowMesh.visible = p.opacity > 0.15 && shatterMix < 0.45;

      // Ride along slightly if the tile beneath is shattering
      let tileOffsetY = 0;
      if (shatterMix > 0.005) {
        const dx = p.x - epicX;
        const dz = p.z - epicZ;
        const d = Math.hypot(dx, dz);
        if (d > 1.35) {
          tileOffsetY = shatterMix * Math.min(1.1, (d - 1.35) * 0.32);
        }
      }

      slot.mesh.position.set(p.x, 0.04 + p.yLift + pMix * 0.11 + tileOffsetY, p.z);
      slot.mesh.rotation.set(pieceTilt, camState.yawRad * pMix * 0.35, 0);
      slot.mesh.scale.set(p.scale, p.scale, 1);

      slot.shadowMesh.position.set(p.x, 0.012 + tileOffsetY * 0.2, p.z + 0.05);
      slot.shadowMesh.scale.setScalar(Math.max(0.5, 1 - p.yLift * 0.45));
    }

    // Update deterministic 3D particles
    if (this.particles && this.particleSeeds && this.particleGeometry && this.particleMaterial) {
      const posAttr = this.particleGeometry.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = this.particleGeometry.getAttribute('color') as THREE.BufferAttribute;
      const count = posAttr.count;

      this.tmpColorA.setHex(palette.particleColorA);
      this.tmpColorB.setHex(palette.particleColorB);

      const t = sample.timeSec;
      const isWarp = config.preset === 'galactic-phonk' && sample.climaxProgress > 0;

      for (let i = 0; i < count; i++) {
        const bx = this.particleSeeds[i * 4 + 0];
        const by = this.particleSeeds[i * 4 + 1];
        const bz = this.particleSeeds[i * 4 + 2];
        const spd = this.particleSeeds[i * 4 + 3];

        let px = bx;
        let py = by;
        let pz = bz;

        if (config.preset === 'fiery-trap') {
          // Rising fire embers
          py = ((by + t * spd * 1.9 + 3) % 10) - 1.5;
          px = bx + Math.sin(t * 2.1 + i) * 0.55;
        } else if (config.preset === 'crimson-mist') {
          // Drifting sakura & embers
          px = ((bx + t * spd * 1.15 + 8) % 16) - 8;
          py = ((by - t * spd * 0.65 + 10) % 9) - 1.2;
          pz = bz + Math.cos(t * 1.4 + i) * 0.45;
        } else if (isWarp) {
          const boost = 1 + sample.climaxProgress * 2.2;
          px = bx * boost;
          py = by + sample.climaxProgress * spd * 2.5;
          pz = bz * boost;
        } else {
          // Gentle bokeh / starfield drift
          py = by + Math.sin(t * spd + i) * 0.65;
          px = bx + Math.cos(t * spd * 0.7 + i) * 0.35;
        }

        posAttr.setXYZ(i, px, py, pz);

        const mix = (i % 7) / 6;
        this.tmpColorC.copy(this.tmpColorA).lerp(this.tmpColorB, mix);
        colAttr.setXYZ(i, this.tmpColorC.r, this.tmpColorC.g, this.tmpColorC.b);
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      this.particleMaterial.opacity = Math.min(0.95, 0.1 + pMix * 0.72 + sample.climaxProgress * 0.25);
      this.particleMaterial.size =
        config.preset === 'monochrome-flash' ? 0.42 : config.preset === 'fiery-trap' ? 0.32 : 0.28;
    }
  }

  /**
   * Safe 2D Canvas fallback if WebGL is unavailable on the host browser.
   */
  private drawFallback2DBoard(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): void {
    const boardSize = Math.min(w, h) * 0.84 * sample.camera.zoom;
    const cell = boardSize / 8;
    const left = (w - boardSize) * 0.5 + sample.camera.shakeX * 30;
    const top = (h - boardSize) * 0.5 + sample.camera.shakeY * 30;

    ctx.save();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        const hex =
          sample.camera.perspectiveMix > 0.5
            ? isLight
              ? palette.lightSq3d
              : palette.darkSq3d
            : isLight
            ? palette.lightSq2d
            : palette.darkSq2d;
        ctx.fillStyle = `#${hex.toString(16).padStart(6, '0')}`;
        ctx.fillRect(left + c * cell, top + r * cell, cell + 0.5, cell + 0.5);
      }
    }

    const placements = parseBoardPlacements(sample, config.orientation);
    for (const p of placements) {
      const img = this.pieceCanvases[`${p.color}${p.type}`];
      const cx = left + (p.x + 4) * cell;
      const cy = top + (p.z + 4) * cell;
      const sz = cell * 0.94 * p.scale;
      ctx.globalAlpha = p.opacity;
      ctx.drawImage(img, cx - sz * 0.5, cy - sz * 0.5, sz, sz);
    }
    ctx.restore();
  }

  private drawPostVfx(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): void {
    const minDim = Math.min(w, h);
    const pMix = sample.camera.perspectiveMix;

    // 1. Expanding shockwave ring on post-drop move impacts
    if (sample.lastLandedEvent && sample.sinceImpactSec >= 0 && sample.sinceImpactSec < 0.65 && pMix > 0.1) {
      const tRing = sample.sinceImpactSec / 0.65;
      const dest = squareToBoardXZ(sample.lastLandedEvent.move.to, config.orientation);
      const pt = this.projectBoardPoint(dest.x, 0.1, dest.z);
      const maxR = minDim * (sample.lastLandedEvent.isClimaxMove ? 0.52 : 0.26);
      const r = maxR * easeOutCubic(tRing);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = palette.accentHex;
      ctx.lineWidth = Math.max(2, minDim * 0.008 * (1 - tRing));
      ctx.globalAlpha = (1 - tRing) * 0.85 * sample.lastLandedEvent.impactIntensity;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.stroke();

      if (sample.lastLandedEvent.move.captured || sample.lastLandedEvent.isDropMove) {
        // Secondary fiery/electric shard burst radiating from impact
        const shardCount = 14;
        ctx.fillStyle = palette.secondaryHex;
        for (let i = 0; i < shardCount; i++) {
          const ang = (i / shardCount) * Math.PI * 2 + sample.lastLandedEvent.clipIndex * 0.7;
          const dist = r * (0.55 + deterministicHash(i + 19) * 0.7);
          const sx = pt.x + Math.cos(ang) * dist;
          const sy = pt.y + Math.sin(ang) * dist;
          const sz = Math.max(2, minDim * 0.008 * (1 - tRing));
          ctx.beginPath();
          ctx.arc(sx, sy, sz, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // 2. Oversized foreground piece fly-by (galactic-phonk & crimson-mist)
    if (sample.flybyPiece && sample.flybyProgress > 0 && sample.flybyProgress < 1) {
      const f = sample.flybyProgress;
      const img = this.pieceCanvases[`${sample.flybyPiece.color}${sample.flybyPiece.type}`];
      const size = minDim * (0.68 + Math.sin(f * Math.PI) * 0.42);
      const startX = -size * 0.55;
      const endX = w + size * 0.55;
      const x = startX + (endX - startX) * easeOutCubic(f);
      const y = h * (0.62 - f * 0.22);
      const rot = -0.35 + f * 0.7;
      const alpha = Math.sin(f * Math.PI) * 0.86;

      ctx.save();
      ctx.globalAlpha = alpha * 0.35;
      ctx.translate(x - minDim * 0.06, y + minDim * 0.02);
      ctx.rotate(rot - 0.08);
      ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.shadowColor = palette.accentHex;
      ctx.shadowBlur = minDim * 0.04;
      ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
      ctx.restore();
    }

    // 3. Drifting foreground sakura petals for crimson-mist
    if (config.preset === 'crimson-mist' && pMix > 0.15) {
      ctx.save();
      const petalCount = 16;
      for (let i = 0; i < petalCount; i++) {
        const seedX = deterministicHash(i * 11 + 2);
        const seedY = deterministicHash(i * 11 + 5);
        const spd = 0.08 + deterministicHash(i * 11 + 8) * 0.14;
        const px = ((seedX + sample.timeSec * spd * 0.7) % 1.2 - 0.1) * w;
        const py = ((seedY + sample.timeSec * spd) % 1.2 - 0.1) * h;
        const rot = sample.timeSec * (1.2 + seedX * 2) + i;
        const sz = minDim * (0.011 + seedY * 0.012);

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(rot);
        ctx.globalAlpha = pMix * 0.72;
        ctx.fillStyle = i % 2 === 0 ? '#fda4af' : '#fb7185';
        ctx.beginPath();
        ctx.ellipse(0, 0, sz, sz * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    // 4. Dramatic Climax / Checkmate Signature VFX per preset!
    if (sample.climaxProgress > 0 && config.enableClimaxFx && sample.lastLandedEvent) {
      const cp = sample.climaxProgress;
      const attackerXZ = squareToBoardXZ(sample.lastLandedEvent.move.to, config.orientation);
      const kingSq = sample.checkedKingSquare ?? sample.lastLandedEvent.move.to;
      const kingXZ = squareToBoardXZ(kingSq, config.orientation);
      const pAtt = this.projectBoardPoint(attackerXZ.x, 0.25, attackerXZ.z);
      const pKing = this.projectBoardPoint(kingXZ.x, 0.25, kingXZ.z);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';

      if (config.preset === 'monochrome-flash') {
        // Blinding white energy laser beam + radial speed-lines
        const beamFade = Math.max(0, 1 - cp * 0.78);
        if (beamFade > 0.02) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = minDim * 0.05;
          ctx.lineWidth = Math.max(3, minDim * 0.026 * beamFade);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pAtt.x, pAtt.y);
          ctx.lineTo(pKing.x, pKing.y);
          ctx.stroke();

          // Radial starburst around king
          const flareR = minDim * (0.14 + easeOutCubic(Math.min(1, cp * 2)) * 0.34);
          const flare = ctx.createRadialGradient(pKing.x, pKing.y, 2, pKing.x, pKing.y, flareR);
          flare.addColorStop(0, `rgba(255,255,255,${0.95 * beamFade})`);
          flare.addColorStop(0.35, `rgba(186,230,253,${0.55 * beamFade})`);
          flare.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = flare;
          ctx.beginPath();
          ctx.arc(pKing.x, pKing.y, flareR, 0, Math.PI * 2);
          ctx.fill();

          // Anime/edit speed-lines converging onto checkmate square
          ctx.strokeStyle = `rgba(255,255,255,${0.32 * beamFade})`;
          ctx.lineWidth = Math.max(1.5, minDim * 0.003);
          for (let i = 0; i < 24; i++) {
            const ang = (i / 24) * Math.PI * 2;
            const rIn = minDim * (0.16 + deterministicHash(i + 9) * 0.14);
            const rOut = Math.max(w, h) * 0.85;
            ctx.beginPath();
            ctx.moveTo(pKing.x + Math.cos(ang) * rIn, pKing.y + Math.sin(ang) * rIn);
            ctx.lineTo(pKing.x + Math.cos(ang) * rOut, pKing.y + Math.sin(ang) * rOut);
            ctx.stroke();
          }
        }
      } else if (config.preset === 'fiery-trap') {
        // Blazing fiery shockwave rings + golden X-chains locking down the King
        const wave = easeOutCubic(Math.min(1, cp * 1.4));
        const glowR = minDim * (0.22 + wave * 0.35);
        const fire = ctx.createRadialGradient(pKing.x, pKing.y, 4, pKing.x, pKing.y, glowR);
        fire.addColorStop(0, `rgba(254, 240, 138, ${0.9 * (1 - cp * 0.55)})`);
        fire.addColorStop(0.4, `rgba(249, 115, 22, ${0.62 * (1 - cp * 0.55)})`);
        fire.addColorStop(1, 'rgba(234, 88, 12, 0)');
        ctx.fillStyle = fire;
        ctx.beginPath();
        ctx.arc(pKing.x, pKing.y, glowR, 0, Math.PI * 2);
        ctx.fill();

        // Twin glowing golden chains crossing the checkmated King
        const chainAlpha = Math.min(1, cp * 3.5) * (1 - Math.max(0, cp - 0.78) * 3);
        if (chainAlpha > 0.02) {
          ctx.strokeStyle = `rgba(251, 191, 36, ${chainAlpha * 0.9})`;
          ctx.shadowColor = '#f97316';
          ctx.shadowBlur = minDim * 0.022;
          ctx.lineWidth = Math.max(3, minDim * 0.009);
          ctx.setLineDash([minDim * 0.024, minDim * 0.012]);
          const span = minDim * 0.24 * Math.min(1, cp * 2.5);
          ctx.beginPath();
          ctx.moveTo(pKing.x - span, pKing.y - span * 0.72);
          ctx.lineTo(pKing.x + span, pKing.y + span * 0.72);
          ctx.moveTo(pKing.x + span, pKing.y - span * 0.72);
          ctx.lineTo(pKing.x - span, pKing.y + span * 0.72);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      } else if (config.preset === 'galactic-phonk') {
        // Cosmic plasma lightning arcs + twin cyan/violet shockwaves
        const wave = easeOutCubic(Math.min(1, cp * 1.6));
        const fade = Math.max(0, 1 - cp * 0.65);

        ctx.strokeStyle = `rgba(56, 189, 248, ${0.85 * fade})`;
        ctx.lineWidth = Math.max(2.5, minDim * 0.01 * fade);
        ctx.beginPath();
        ctx.arc(pKing.x, pKing.y, minDim * (0.08 + wave * 0.44), 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(192, 132, 252, ${0.75 * fade})`;
        ctx.lineWidth = Math.max(2, minDim * 0.007 * fade);
        ctx.beginPath();
        ctx.arc(pKing.x, pKing.y, minDim * (0.05 + wave * 0.3), 0, Math.PI * 2);
        ctx.stroke();

        // Jagged cosmic lightning arc from attacker to king
        if (Math.hypot(pKing.x - pAtt.x, pKing.y - pAtt.y) > 8 && fade > 0.08) {
          ctx.strokeStyle = `rgba(224, 242, 254, ${0.92 * fade})`;
          ctx.shadowColor = '#38bdf8';
          ctx.shadowBlur = minDim * 0.03;
          ctx.lineWidth = Math.max(2, minDim * 0.008 * fade);
          ctx.beginPath();
          ctx.moveTo(pAtt.x, pAtt.y);
          const segs = 7;
          for (let s = 1; s < segs; s++) {
            const f = s / segs;
            const jitter = (deterministicHash(s * 13 + Math.floor(sample.timeSec * 24)) - 0.5) * minDim * 0.055;
            ctx.lineTo(
              pAtt.x + (pKing.x - pAtt.x) * f + jitter,
              pAtt.y + (pKing.y - pAtt.y) * f - jitter * 0.7
            );
          }
          ctx.lineTo(pKing.x, pKing.y);
          ctx.stroke();
        }
      } else if (config.preset === 'crimson-mist') {
        // Dramatic crimson-white comet slash across the checkmated King
        const slashT = Math.min(1, cp * 2.8);
        const fade = Math.max(0, 1 - cp * 0.72);
        const span = minDim * 0.42;
        const x1 = pKing.x - span;
        const y1 = pKing.y + span * 0.62;
        const x2 = x1 + span * 2 * easeOutCubic(slashT);
        const y2 = y1 - span * 1.24 * easeOutCubic(slashT);

        ctx.strokeStyle = `rgba(255, 241, 242, ${0.95 * fade})`;
        ctx.shadowColor = '#f43f5e';
        ctx.shadowBlur = minDim * 0.045;
        ctx.lineWidth = Math.max(3, minDim * 0.022 * fade);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawProjectedBadge(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    badge: NonNullable<MotionFrameSample['activeBadge']>,
    orientation: PieceColor
  ): void {
    const minDim = Math.min(w, h);
    const sq = squareToBoardXZ(badge.square, orientation);
    const pt = this.projectBoardPoint(sq.x + 0.44, 0.26, sq.z - 0.44);

    const styleMap: Record<
      MotionBadgeType,
      { bg: string; ring: string; label: string }
    > = {
      book: { bg: '#a88865', ring: '#d6b994', label: 'BK' },
      brilliant: { bg: '#1baca6', ring: '#22d3ee', label: '!!' },
      great: { bg: '#3b82f6', ring: '#60a5fa', label: '!' },
      best: { bg: '#65a30d', ring: '#84cc16', label: '★' },
      blunder: { bg: '#dc2626', ring: '#f87171', label: '??' },
      checkmate: { bg: '#f59e0b', ring: '#fde047', label: '#' },
    };

    const st = styleMap[badge.type];
    const popScale =
      badge.ageSec < 0.18
        ? 0.3 + easeOutCubic(badge.ageSec / 0.18) * 0.85
        : badge.ageSec < 0.32
        ? 1.15 - ((badge.ageSec - 0.18) / 0.14) * 0.15
        : 1.0;

    const baseR = minDim * 0.037;
    const r = baseR * popScale;

    ctx.save();
    ctx.globalAlpha = badge.opacity;

    // Dual expanding concentric Chess.com-style ripples
    for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
      const ringAge = badge.ageSec - ringIdx * 0.14;
      if (ringAge > 0 && ringAge < 0.72) {
        const k = ringAge / 0.72;
        ctx.strokeStyle = st.ring;
        ctx.lineWidth = Math.max(2, minDim * 0.005 * (1 - k));
        ctx.globalAlpha = badge.opacity * (1 - k) * 0.85;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseR * (1 + easeOutCubic(k) * 2.1), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Core badge circle
    ctx.globalAlpha = badge.opacity;
    ctx.shadowColor = st.ring;
    ctx.shadowBlur = minDim * 0.025;
    ctx.fillStyle = st.bg;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = Math.max(2, minDim * 0.004);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Badge glyph
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.round(r * (st.label.length >= 2 ? 1.05 : 1.25));
    ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(st.label, pt.x, pt.y + fontSize * 0.04);

    ctx.restore();
  }

  private drawVignetteAndFlash(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sample: MotionFrameSample,
    preset: MotionPresetId,
    palette: PresetVisualPalette
  ): void {
    // Deep cinematic vignette in 2.5D mode
    const vigAlpha = 0.25 + sample.camera.perspectiveMix * 0.52;
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.34,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, `rgba(0, 0, 0, ${vigAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Beat-drop flash / ink-wash burst
    if (sample.dropFlash > 0.01) {
      ctx.save();
      const flashAlpha =
        preset === 'monochrome-flash'
          ? Math.min(0.92, sample.dropFlash * 0.95)
          : Math.min(0.72, sample.dropFlash * 0.75);
      ctx.fillStyle =
        preset === 'monochrome-flash'
          ? `rgba(255, 255, 255, ${flashAlpha})`
          : preset === 'fiery-trap'
          ? `rgba(254, 215, 170, ${flashAlpha})`
          : preset === 'crimson-mist'
          ? `rgba(251, 113, 133, ${flashAlpha * 0.85})`
          : `rgba(186, 230, 253, ${flashAlpha})`;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    // Subtle pre-drop radial pulse border
    if (sample.preDropTension > 0.15) {
      ctx.save();
      ctx.strokeStyle = palette.accentHex;
      ctx.globalAlpha = sample.preDropTension * 0.35;
      ctx.lineWidth = Math.min(w, h) * 0.012;
      ctx.strokeRect(0, 0, w, h);
      ctx.restore();
    }
  }

  private drawHudOverlays(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    source: MotionEditSource,
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): void {
    const minDim = Math.min(w, h);
    const isVertical = h > w * 1.1;

    // 1. Top title banner (positioned safely for 9:16 TikTok / Shorts)
    if (config.showTitleCard) {
      const title = (config.customTitle || source.title).trim();
      const topY = isVertical ? h * 0.1 : h * 0.065;
      const titleSize = Math.round(minDim * (isVertical ? 0.052 : 0.042));
      const subSize = Math.round(minDim * (isVertical ? 0.026 : 0.022));

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Subtle dark glow behind title text
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = minDim * 0.025;
      ctx.fillStyle = '#ffffff';
      ctx.font = `800 ${titleSize}px Inter, system-ui, sans-serif`;
      const clippedTitle = title.length > 34 ? `${title.slice(0, 33)}…` : title;
      ctx.fillText(clippedTitle, w * 0.5, topY);

      const rawSub =
        source.subtitle ||
        (source.openingName && source.openingName !== title
          ? `${source.whiteName} vs ${source.blackName} · ${source.openingName}`
          : `${source.whiteName} vs ${source.blackName}`);
      if (rawSub && rawSub.trim() !== title) {
        ctx.fillStyle = palette.accentHex;
        ctx.globalAlpha = 0.92;
        ctx.font = `600 ${subSize}px Inter, system-ui, sans-serif`;
        const clippedSub = rawSub.length > 48 ? `${rawSub.slice(0, 47)}…` : rawSub;
        ctx.fillText(clippedSub, w * 0.5, topY + titleSize * 0.95);
      }
      ctx.restore();
    }

    // 2. Live SAN move callout pill (e.g. "16. Qb8+ !!")
    const moveEvt = sample.lastLandedEvent;
    if (moveEvt) {
      const pillY = isVertical ? h * 0.82 : h * 0.88;
      const badgeSuffix =
        moveEvt.badge === 'brilliant'
          ? ' !!'
          : moveEvt.badge === 'great'
          ? ' !'
          : moveEvt.badge === 'blunder'
          ? ' ??'
          : '';
      const moveNumStr =
        moveEvt.move.color === 'w'
          ? `${moveEvt.move.moveNumber}. `
          : `${moveEvt.move.moveNumber}... `;
      const label = `${moveNumStr}${moveEvt.move.san}${badgeSuffix}`;

      const fontSize = Math.round(minDim * (isVertical ? 0.044 : 0.036));
      ctx.save();
      ctx.font = `800 ${fontSize}px "JetBrains Mono", Inter, monospace`;
      const textW = ctx.measureText(label).width;
      const padX = fontSize * 0.85;
      const pillW = textW + padX * 2;
      const pillH = fontSize * 1.65;
      const rx = w * 0.5 - pillW * 0.5;
      const ry = pillY - pillH * 0.5;

      // Rounded pill container
      ctx.fillStyle = 'rgba(7, 10, 18, 0.78)';
      ctx.strokeStyle =
        moveEvt.isClimaxMove || moveEvt.badge === 'brilliant'
          ? palette.accentHex
          : 'rgba(148, 163, 184, 0.35)';
      ctx.lineWidth = Math.max(1.5, minDim * 0.003);
      ctx.beginPath();
      ctx.roundRect(rx, ry, pillW, pillH, pillH * 0.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle =
        moveEvt.isClimaxMove || moveEvt.badge === 'brilliant' ? palette.accentHex : '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, w * 0.5, pillY + fontSize * 0.04);
      ctx.restore();
    }

    // 3. Subtle Karsa Catur watermark at bottom
    if (config.showWatermark) {
      const wmSize = Math.round(minDim * 0.021);
      const wmY = isVertical ? h * 0.91 : h * 0.95;
      ctx.save();
      ctx.font = `700 ${wmSize}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('KARSA CATUR · MOTION STUDIO', w * 0.5, wmY);
      ctx.restore();
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    for (const geo of this.sharedGeometries) {
      geo.dispose();
    }
    for (const mat of this.sharedMaterials) {
      mat.dispose();
    }
    for (const tex of this.sharedTextures) {
      tex.dispose();
    }
    this.sharedGeometries = [];
    this.sharedMaterials = [];
    this.sharedTextures = [];

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.glCanvas = null;
  }
}
