import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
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
import {
  type PieceKey,
  type ProceduralBoardTextures,
  type SculptedGeometryLibrary,
  createBoardPbrTextures,
  createSculptedGeometryLibrary,
  renderPieceToCanvas,
} from './motion3dAssets';
import { CinemaPostShader, createSaberBeamMaterial } from './motionPostShader';

interface PresetVisualPalette {
  skyTop2d: number;
  skyBot2d: number;
  skyTop3d: number;
  skyMid3d: number;
  skyBot3d: number;
  lightSq2d: number;
  darkSq2d: number;
  frameColor3d: number;
  frameTrimColor: number;
  highlightFrom: number;
  highlightTo: number;
  accentHex: string;
  accentNum: number;
  secondaryHex: string;
  secondaryNum: number;
  inkColorNum: number;
  particleColorA: number;
  particleColorB: number;
  keyLightColor: number;
  rimLightColor: number;
  bloomStrength: number;
  bloomThreshold: number;
  tintStrength: number;
  saturation3d: number;
  shatterTilesOnClimax: boolean;
}

const PRESET_PALETTES: Record<MotionPresetId, PresetVisualPalette> = {
  'monochrome-flash': {
    skyTop2d: 0x0b0d12,
    skyBot2d: 0x080a0e,
    skyTop3d: 0x0b0f17,
    skyMid3d: 0x06080d,
    skyBot3d: 0x020305,
    lightSq2d: 0xd9dee4,
    darkSq2d: 0x5c6470,
    frameColor3d: 0x0c0f15,
    frameTrimColor: 0x94a3b8,
    highlightFrom: 0x475569,
    highlightTo: 0x38bdf8,
    accentHex: '#f8fafc',
    accentNum: 0xe2e8f0,
    secondaryHex: '#22d3ee',
    secondaryNum: 0x22d3ee,
    inkColorNum: 0xffffff,
    particleColorA: 0xe2e8f0,
    particleColorB: 0x38bdf8,
    keyLightColor: 0xf8fafc,
    rimLightColor: 0x38bdf8,
    bloomStrength: 0.2,
    bloomThreshold: 1.28,
    tintStrength: 0.08,
    saturation3d: 0.72,
    shatterTilesOnClimax: false,
  },
  'fiery-trap': {
    skyTop2d: 0x111116,
    skyBot2d: 0x0c0c10,
    skyTop3d: 0x1a0903,
    skyMid3d: 0x0d0402,
    skyBot3d: 0x030101,
    lightSq2d: 0xe7e5df,
    darkSq2d: 0x6f7480,
    frameColor3d: 0x1a0e07,
    frameTrimColor: 0xf59e0b,
    highlightFrom: 0xb45309,
    highlightTo: 0xf97316,
    accentHex: '#fb923c',
    accentNum: 0xfb923c,
    secondaryHex: '#facc15',
    secondaryNum: 0xfacc15,
    inkColorNum: 0xffedd5,
    particleColorA: 0xfb923c,
    particleColorB: 0xfde047,
    keyLightColor: 0xffe4bc,
    rimLightColor: 0xf97316,
    bloomStrength: 0.36,
    bloomThreshold: 1.16,
    tintStrength: 0.14,
    saturation3d: 1.15,
    shatterTilesOnClimax: true,
  },
  'galactic-phonk': {
    skyTop2d: 0x090b10,
    skyBot2d: 0x06080d,
    skyTop3d: 0x070d24,
    skyMid3d: 0x050614,
    skyBot3d: 0x010206,
    lightSq2d: 0xcbd5e1,
    darkSq2d: 0x475569,
    frameColor3d: 0x080e24,
    frameTrimColor: 0x38bdf8,
    highlightFrom: 0x4f46e5,
    highlightTo: 0x38bdf8,
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
    secondaryHex: '#c084fc',
    secondaryNum: 0xc084fc,
    inkColorNum: 0xbae6fd,
    particleColorA: 0x38bdf8,
    particleColorB: 0xc084fc,
    keyLightColor: 0xd8f0ff,
    rimLightColor: 0xa855f7,
    bloomStrength: 0.38,
    bloomThreshold: 1.16,
    tintStrength: 0.14,
    saturation3d: 1.18,
    shatterTilesOnClimax: true,
  },
  'crimson-mist': {
    skyTop2d: 0x10080c,
    skyBot2d: 0x0a0508,
    skyTop3d: 0x200510,
    skyMid3d: 0x100309,
    skyBot3d: 0x040103,
    lightSq2d: 0xd6ccd0,
    darkSq2d: 0x523b44,
    frameColor3d: 0x18070f,
    frameTrimColor: 0xf43f5e,
    highlightFrom: 0x9f1239,
    highlightTo: 0xf43f5e,
    accentHex: '#fb7185',
    accentNum: 0xfb7185,
    secondaryHex: '#f472b6',
    secondaryNum: 0xf472b6,
    inkColorNum: 0xffe4e6,
    particleColorA: 0xf43f5e,
    particleColorB: 0xf9a8d4,
    keyLightColor: 0xffd5df,
    rimLightColor: 0xf43f5e,
    bloomStrength: 0.36,
    bloomThreshold: 1.16,
    tintStrength: 0.16,
    saturation3d: 1.12,
    shatterTilesOnClimax: false,
  },
};

function createSoftGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.32, 'rgba(255,255,255,0.68)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createSkyBackdropMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x0c1330) },
      uMidColor: { value: new THREE.Color(0x090b18) },
      uBotColor: { value: new THREE.Color(0x020308) },
      uGlowColor: { value: new THREE.Color(0x38bdf8) },
      uGlowIntensity: { value: 0.2 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBotColor;
      uniform vec3 uGlowColor;
      uniform float uGlowIntensity;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = h > 0.5
          ? mix(uMidColor, uTopColor, (h - 0.5) * 2.0)
          : mix(uBotColor, uMidColor, h * 2.0);
        float horizonGlow = exp(-pow((h - 0.45) / 0.22, 2.0)) * uGlowIntensity;
        col += uGlowColor * horizonGlow;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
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

interface Flat2DPieceSlot {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
}

interface SculptedPieceSlot {
  root: THREE.Group;
  byType: Record<PieceType, THREE.Group>;
  meshesByType: Record<PieceType, THREE.Mesh[]>;
}

interface ReliefPieceSlot {
  root: THREE.Group;
  coinMesh: THREE.Mesh;
  faceMesh: THREE.Mesh;
  faceMat: THREE.MeshBasicMaterial;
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
  isHero: boolean;
}

function deterministicHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function easeOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}

function easeOutExpo(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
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
    !isSliding && sample.activeEvent && sample.sinceImpactSec >= 0 && sample.sinceImpactSec < 0.3
      ? sample.activeEvent.move
      : null;
  const lastToSquare = sample.lastLandedEvent?.move.to ?? null;

  const tEase = slidingMove ? easeOutExpo(sample.moveTravelT) : 1;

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

      if (slidingMove && sq === slidingMove.from) {
        const dest = squareToBoardXZ(slidingMove.to, orientation);
        const isKnight = cell.type === 'n';
        const hopHeight = isKnight ? 1.15 : 0.28;
        const arc = Math.sin(tEase * Math.PI) * hopHeight;
        placements.push({
          square: sq,
          type: cell.type as PieceType,
          color: cell.color as PieceColor,
          x: pos.x + (dest.x - pos.x) * tEase,
          z: pos.z + (dest.z - pos.z) * tEase,
          yLift: 0.04 + arc,
          scale: 1 + Math.sin(tEase * Math.PI) * 0.12,
          opacity: 1,
          isHero: true,
        });
        continue;
      }

      if (castlingRookFrom && castlingRookTo && sq === castlingRookFrom) {
        const dest = squareToBoardXZ(castlingRookTo, orientation);
        placements.push({
          square: sq,
          type: cell.type as PieceType,
          color: cell.color as PieceColor,
          x: pos.x + (dest.x - pos.x) * tEase,
          z: pos.z + (dest.z - pos.z) * tEase,
          yLift: 0.04 + Math.sin(tEase * Math.PI) * 0.18,
          scale: 1,
          opacity: 1,
          isHero: false,
        });
        continue;
      }

      let opacity = 1;
      if (slidingMove && slidingMove.captured && sq === slidingMove.to && sample.moveTravelT > 0.78) {
        opacity = Math.max(0, 1 - (sample.moveTravelT - 0.78) / 0.22);
      }

      let scale = 1;
      let yLift = 0;
      if (landedMove && sq === landedMove.to) {
        const k = 1 - sample.sinceImpactSec / 0.3;
        scale = 1 + k * k * 0.18;
        yLift = k * 0.06;
      }

      const isHero =
        sq === lastToSquare &&
        sample.camera.perspectiveMix > 0.15 &&
        Boolean(sample.lastLandedEvent?.isClimaxMove || sample.lastLandedEvent?.badge === 'brilliant');

      placements.push({
        square: sq,
        type: cell.type as PieceType,
        color: cell.color as PieceColor,
        x: pos.x,
        z: pos.z,
        yLift,
        scale,
        opacity,
        isHero,
      });
    }
  }

  return placements;
}

const SHARD_COUNT = 48;
const CHAIN_LINK_COUNT = 16;

/**
 * Cinema-grade Three.js WebGL 3D Renderer + EffectComposer Post-Processing
 * (HDR UnrealBloom + GLSL Tilt-Shift DoF / Radial Motion Blur / Chromatic Aberration /
 * Organic Ink-Wash Transition + 3D Sculpted Staunton Pieces + Procedural PBR Reflective Board
 * + Real Shadows + Volumetric 3D VFX + Kinetic Cinema Typography).
 */
export class MotionChessRenderer {
  public readonly outputCanvas: HTMLCanvasElement;
  public readonly isWebGL: boolean;

  private width: number;
  private height: number;
  private ctx2d: CanvasRenderingContext2D;

  // WebGL & Post-Processing pipeline
  private glCanvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private cinemaPass: ShaderPass | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private skyMat: THREE.ShaderMaterial | null = null;
  private frameMesh: THREE.Mesh | null = null;
  private frameTrimMesh: THREE.Mesh | null = null;
  private tiles: TileSlot[] = [];

  // PBR textures per preset
  private pbrByPreset: Partial<Record<MotionPresetId, ProceduralBoardTextures>> = {};
  private activePbrPreset: MotionPresetId | null = null;

  // Piece rendering pools (2D flat buildup + 3D sculpted + 2.5D metallic relief)
  private sculptedLib: SculptedGeometryLibrary | null = null;
  private flat2dPool: Flat2DPieceSlot[] = [];
  private sculptedPool: SculptedPieceSlot[] = [];
  private reliefPool: ReliefPieceSlot[] = [];
  private whiteSculptMat: THREE.MeshPhysicalMaterial | null = null;
  private blackSculptMat: THREE.MeshPhysicalMaterial | null = null;
  private heroWhiteMat: THREE.MeshPhysicalMaterial | null = null;
  private heroBlackMat: THREE.MeshPhysicalMaterial | null = null;
  private whiteReliefBodyMat: THREE.MeshStandardMaterial | null = null;
  private blackReliefBodyMat: THREE.MeshStandardMaterial | null = null;

  // Lighting rig
  private ambientLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLight: THREE.SpotLight | null = null;
  private actionLight: THREE.PointLight | null = null;

  // 3D Volumetric VFX objects
  private particles: THREE.Points | null = null;
  private particleSeeds: Float32Array | null = null;
  private particleGeometry: THREE.BufferGeometry | null = null;
  private particleMaterial: THREE.PointsMaterial | null = null;

  private shockwaveRingMesh: THREE.Mesh | null = null;
  private shockwaveRingMat: THREE.MeshBasicMaterial | null = null;

  private saberBeamMesh: THREE.Mesh | null = null;
  private saberBeamMat: THREE.ShaderMaterial | null = null;
  private lightningGroup: THREE.Group | null = null;
  private lightningSegments: THREE.Mesh[] = [];

  private shatterShardsMesh: THREE.InstancedMesh | null = null;
  private shatterShardsMat: THREE.MeshStandardMaterial | null = null;

  private chainsGroup: THREE.Group | null = null;
  private chainLinkMeshes: THREE.Mesh[] = [];
  private chainMat: THREE.MeshStandardMaterial | null = null;

  private slashMesh: THREE.Mesh | null = null;
  private slashMat: THREE.MeshBasicMaterial | null = null;

  private flybySlot: SculptedPieceSlot | null = null;

  // Cached 2D piece canvases & Three textures
  private pieceCanvases: Record<PieceKey, HTMLCanvasElement>;
  private pieceTextures: Partial<Record<PieceKey, THREE.CanvasTexture>> = {};
  private sharedGeometries: THREE.BufferGeometry[] = [];
  private sharedMaterials: THREE.Material[] = [];
  private sharedTextures: THREE.Texture[] = [];

  // Reusable math temporaries
  private tmpColorA = new THREE.Color();
  private tmpColorB = new THREE.Color();
  private tmpColorC = new THREE.Color();
  private tmpVec3 = new THREE.Vector3();
  private tmpVec3B = new THREE.Vector3();
  private tmpVec3Up = new THREE.Vector3(0, 1, 0);
  private tmpQuat = new THREE.Quaternion();
  private tmpObj = new THREE.Object3D();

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
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(this.width, this.height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const scene = new THREE.Scene();

      // Studio HDR Environment Map via PMREMGenerator + RoomEnvironment (glossy reflections!)
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.42;
      roomEnv.dispose();
      pmrem.dispose();
      this.envRenderTarget = envRT;

      const camera = new THREE.PerspectiveCamera(36, this.width / this.height, 0.1, 160);

      // Sky gradient dome rendered inside the HDR scene so DoF & Bloom blend seamlessly
      const skyGeo = new THREE.SphereGeometry(75, 24, 16);
      const skyMat = createSkyBackdropMaterial();
      const skyMesh = new THREE.Mesh(skyGeo, skyMat);
      scene.add(skyMesh);
      this.sharedGeometries.push(skyGeo);
      this.sharedMaterials.push(skyMat);

      // Lighting Rig with Real Cast Shadows
      const ambientLight = new THREE.HemisphereLight(0xf8fafc, 0x0b1020, 1.1);
      scene.add(ambientLight);

      const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
      keyLight.position.set(4.5, 13.5, 5.5);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 32;
      keyLight.shadow.camera.left = -6.2;
      keyLight.shadow.camera.right = 6.2;
      keyLight.shadow.camera.top = 6.2;
      keyLight.shadow.camera.bottom = -6.2;
      keyLight.shadow.bias = -0.0005;
      scene.add(keyLight);

      const rimLight = new THREE.SpotLight(0x38bdf8, 55, 38, Math.PI * 0.42, 0.65, 1.2);
      rimLight.position.set(-5.8, 6.2, -7.2);
      scene.add(rimLight);
      scene.add(rimLight.target);

      const actionLight = new THREE.PointLight(0x38bdf8, 0, 14, 1.5);
      actionLight.position.set(0, 2.2, 0);
      scene.add(actionLight);

      // Board pedestal & metallic neon trim
      const boardGroup = new THREE.Group();
      scene.add(boardGroup);

      const frameGeo = new THREE.BoxGeometry(8.72, 0.34, 8.72);
      const frameMat = new THREE.MeshStandardMaterial({
        color: 0x0c0f16,
        roughness: 0.28,
        metalness: 0.65,
        transparent: true,
        opacity: 1,
      });
      const frameMesh = new THREE.Mesh(frameGeo, frameMat);
      frameMesh.position.y = -0.26;
      frameMesh.receiveShadow = true;
      boardGroup.add(frameMesh);

      const trimGeo = new THREE.BoxGeometry(8.84, 0.065, 8.84);
      const trimMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.6,
      });
      const frameTrimMesh = new THREE.Mesh(trimGeo, trimMat);
      frameTrimMesh.position.y = -0.15;
      boardGroup.add(frameTrimMesh);
      this.sharedGeometries.push(frameGeo, trimGeo);
      this.sharedMaterials.push(frameMat, trimMat);

      // 64 individual PBR beveled tiles
      const tileGeo = new THREE.BoxGeometry(0.986, 0.26, 0.986);
      this.sharedGeometries.push(tileGeo);

      const tiles: TileSlot[] = [];
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const isLight = (row + col) % 2 === 0;
          const mat = new THREE.MeshStandardMaterial({
            color: 0xffffff,
            roughness: 0.32,
            metalness: 0.22,
            bumpScale: 0.028,
            emissive: 0x000000,
            emissiveIntensity: 0,
          });
          this.sharedMaterials.push(mat);

          const mesh = new THREE.Mesh(tileGeo, mat);
          const baseX = col - 3.5;
          const baseZ = row - 3.5;
          mesh.position.set(baseX, -0.13, baseZ);
          mesh.receiveShadow = true;
          mesh.castShadow = false;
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
            shatterLift: 0.55 + deterministicHash(idx + 17) * 2.35,
            shatterSpinX: (deterministicHash(idx + 31) - 0.5) * 2.1,
            shatterSpinY: (deterministicHash(idx + 47) - 0.5) * 1.5,
            shatterSpinZ: (deterministicHash(idx + 61) - 0.5) * 2.1,
          });
        }
      }

      // Piece 2D textures
      (Object.keys(this.pieceCanvases) as PieceKey[]).forEach((key) => {
        const tex = new THREE.CanvasTexture(this.pieceCanvases[key]);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        tex.needsUpdate = true;
        this.pieceTextures[key] = tex;
        this.sharedTextures.push(tex);
      });

      // Sculpted 3D Staunton geometry library & glossy physical materials
      const sculptedLib = createSculptedGeometryLibrary();
      this.sculptedLib = sculptedLib;
      this.sharedGeometries.push(...sculptedLib.allGeometries);

      const whiteSculptMat = new THREE.MeshPhysicalMaterial({
        color: 0xf4f7fb,
        roughness: 0.2,
        metalness: 0.14,
        clearcoat: 0.9,
        clearcoatRoughness: 0.14,
        reflectivity: 0.9,
      });
      const blackSculptMat = new THREE.MeshPhysicalMaterial({
        color: 0x1b2232,
        roughness: 0.16,
        metalness: 0.48,
        clearcoat: 1.0,
        clearcoatRoughness: 0.1,
        reflectivity: 1.0,
      });
      const heroWhiteMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.16,
        metalness: 0.22,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35,
      });
      const heroBlackMat = new THREE.MeshPhysicalMaterial({
        color: 0x20293e,
        roughness: 0.14,
        metalness: 0.55,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.42,
      });
      const whiteReliefBodyMat = new THREE.MeshStandardMaterial({
        color: 0xdce4f0,
        roughness: 0.25,
        metalness: 0.65,
      });
      const blackReliefBodyMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.22,
        metalness: 0.78,
      });

      this.sharedMaterials.push(
        whiteSculptMat,
        blackSculptMat,
        heroWhiteMat,
        heroBlackMat,
        whiteReliefBodyMat,
        blackReliefBodyMat
      );

      // Build reusable piece pools (34 slots each)
      const flatGeo = new THREE.PlaneGeometry(0.94, 0.94);
      const reliefCoinGeo = new THREE.CylinderGeometry(0.42, 0.45, 0.18, 28);
      const reliefFaceGeo = new THREE.CircleGeometry(0.39, 28);
      this.sharedGeometries.push(flatGeo, reliefCoinGeo, reliefFaceGeo);

      const pieceTypes: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];

      const buildSculptedSlot = (): SculptedPieceSlot => {
        const root = new THREE.Group();
        root.visible = false;
        const byType = {} as Record<PieceType, THREE.Group>;
        const meshesByType = {} as Record<PieceType, THREE.Mesh[]>;

        for (const pt of pieceTypes) {
          const sub = new THREE.Group();
          sub.visible = false;
          const meshes: THREE.Mesh[] = [];
          for (const g of sculptedLib.geometriesByType[pt]) {
            const m = new THREE.Mesh(g, whiteSculptMat);
            m.castShadow = true;
            m.receiveShadow = true;
            sub.add(m);
            meshes.push(m);
          }
          root.add(sub);
          byType[pt] = sub;
          meshesByType[pt] = meshes;
        }
        return { root, byType, meshesByType };
      };

      const flat2dPool: Flat2DPieceSlot[] = [];
      const sculptedPool: SculptedPieceSlot[] = [];
      const reliefPool: ReliefPieceSlot[] = [];

      for (let i = 0; i < 34; i++) {
        // 1. Flat 2D icon slot (for crisp 2D intro)
        const fMat = new THREE.MeshBasicMaterial({
          map: this.pieceTextures.wp,
          transparent: true,
          alphaTest: 0.04,
          side: THREE.DoubleSide,
        });
        this.sharedMaterials.push(fMat);
        const fMesh = new THREE.Mesh(flatGeo, fMat);
        fMesh.rotation.x = -Math.PI / 2;
        fMesh.visible = false;
        boardGroup.add(fMesh);
        flat2dPool.push({ mesh: fMesh, material: fMat });

        // 2. Full 3D Sculpted Staunton slot
        const sSlot = buildSculptedSlot();
        boardGroup.add(sSlot.root);
        sculptedPool.push(sSlot);

        // 3. 2.5D Metallic Beveled Relief Token slot
        const rRoot = new THREE.Group();
        rRoot.visible = false;
        const coinMesh = new THREE.Mesh(reliefCoinGeo, whiteReliefBodyMat);
        coinMesh.position.y = 0.09;
        coinMesh.castShadow = true;
        coinMesh.receiveShadow = true;
        rRoot.add(coinMesh);

        const faceMat = new THREE.MeshBasicMaterial({
          map: this.pieceTextures.wp,
          transparent: true,
          alphaTest: 0.05,
        });
        this.sharedMaterials.push(faceMat);
        const faceMesh = new THREE.Mesh(reliefFaceGeo, faceMat);
        faceMesh.rotation.x = -Math.PI / 2;
        faceMesh.position.y = 0.185;
        rRoot.add(faceMesh);
        boardGroup.add(rRoot);
        reliefPool.push({ root: rRoot, coinMesh, faceMesh, faceMat });
      }

      // Dedicated 3D sculpted fly-by hero piece
      const flybySlot = buildSculptedSlot();
      scene.add(flybySlot.root);
      this.flybySlot = flybySlot;

      // 3D Volumetric Shockwave Ring on board plane
      const ringGeo = new THREE.TorusGeometry(1.0, 0.055, 16, 64);
      ringGeo.rotateX(Math.PI / 2);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const shockwaveRingMesh = new THREE.Mesh(ringGeo, ringMat);
      shockwaveRingMesh.visible = false;
      scene.add(shockwaveRingMesh);
      this.sharedGeometries.push(ringGeo);
      this.sharedMaterials.push(ringMat);

      // 3D Saber Energy Beam (unit cylinder scaled/oriented between attacker and king)
      const beamGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.0, 16, 1, true);
      const beamMat = createSaberBeamMaterial(0xffffff, 0x38bdf8);
      const saberBeamMesh = new THREE.Mesh(beamGeo, beamMat);
      saberBeamMesh.visible = false;
      scene.add(saberBeamMesh);
      this.sharedGeometries.push(beamGeo);
      this.sharedMaterials.push(beamMat);

      // 3D Cosmic Lightning Bolt multi-segment chain (7 glowing rods)
      const lightningGroup = new THREE.Group();
      lightningGroup.visible = false;
      const rodGeo = new THREE.CylinderGeometry(0.055, 0.055, 1.0, 8, 1, true);
      this.sharedGeometries.push(rodGeo);
      const lightningSegments: THREE.Mesh[] = [];
      for (let s = 0; s < 7; s++) {
        const rod = new THREE.Mesh(rodGeo, beamMat);
        lightningGroup.add(rod);
        lightningSegments.push(rod);
      }
      scene.add(lightningGroup);

      // 3D InstancedMesh Crystal/Obsidian Shatter Shards (captures + checkmate)
      const shardGeo = new THREE.OctahedronGeometry(0.16, 0);
      const shardMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.6,
        roughness: 0.18,
        metalness: 0.72,
      });
      const shatterShardsMesh = new THREE.InstancedMesh(shardGeo, shardMat, SHARD_COUNT);
      shatterShardsMesh.visible = false;
      shatterShardsMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(shatterShardsMesh);
      this.sharedGeometries.push(shardGeo);
      this.sharedMaterials.push(shardMat);

      // 3D Golden Interlocking Checkmate Chains (fiery-trap)
      const chainsGroup = new THREE.Group();
      chainsGroup.visible = false;
      const linkGeo = new THREE.TorusGeometry(0.18, 0.055, 10, 20);
      const chainMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf97316,
        emissiveIntensity: 1.45,
        roughness: 0.2,
        metalness: 0.92,
      });
      const chainLinkMeshes: THREE.Mesh[] = [];
      for (let i = 0; i < CHAIN_LINK_COUNT; i++) {
        const link = new THREE.Mesh(linkGeo, chainMat);
        chainsGroup.add(link);
        chainLinkMeshes.push(link);
      }
      scene.add(chainsGroup);
      this.sharedGeometries.push(linkGeo);
      this.sharedMaterials.push(chainMat);

      // 3D Glowing Katana Comet Slash Crescent (crimson-mist)
      const slashGeo = new THREE.TorusGeometry(2.1, 0.095, 12, 48, Math.PI * 0.78);
      const slashMat = new THREE.MeshBasicMaterial({
        color: 0xffe4e6,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const slashMesh = new THREE.Mesh(slashGeo, slashMat);
      slashMesh.visible = false;
      scene.add(slashMesh);
      this.sharedGeometries.push(slashGeo);
      this.sharedMaterials.push(slashMat);

      // Deterministic 3D Atmospheric Particle Field (240 particles)
      const particleCount = 240;
      const positions = new Float32Array(particleCount * 3);
      const colorsArr = new Float32Array(particleCount * 3);
      const seeds = new Float32Array(particleCount * 4);
      for (let i = 0; i < particleCount; i++) {
        seeds[i * 4 + 0] = (deterministicHash(i * 5 + 1) - 0.5) * 18;
        seeds[i * 4 + 1] = deterministicHash(i * 5 + 2) * 10 - 1.5;
        seeds[i * 4 + 2] = (deterministicHash(i * 5 + 3) - 0.5) * 18;
        seeds[i * 4 + 3] = 0.4 + deterministicHash(i * 5 + 4) * 1.15;
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(colorsArr, 3));

      const glowTex = createSoftGlowTexture();
      const pMat = new THREE.PointsMaterial({
        size: 0.34,
        map: glowTex,
        transparent: true,
        opacity: 0.82,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const particles = new THREE.Points(pGeo, pMat);
      scene.add(particles);
      this.sharedGeometries.push(pGeo);
      this.sharedMaterials.push(pMat);
      this.sharedTextures.push(glowTex);

      // EffectComposer Multi-Pass HDR Post-Processing Pipeline!
      // OutputPass MUST run right after UnrealBloomPass (tone-mapping + Linear->sRGB)
      // BEFORE CinemaPostShader so DoF, Ink-Wash, Contrast, and Vignette operate in accurate display sRGB!
      const composer = new EffectComposer(renderer);
      const renderPass = new RenderPass(scene, camera);
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.45,
        0.42,
        1.06
      );
      const outputPass = new OutputPass();
      const cinemaPass = new ShaderPass(CinemaPostShader);
      cinemaPass.uniforms.uResolution.value.set(this.width, this.height);

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(outputPass);
      composer.addPass(cinemaPass);

      this.glCanvas = glCanvas;
      this.renderer = renderer;
      this.composer = composer;
      this.bloomPass = bloomPass;
      this.cinemaPass = cinemaPass;

      this.scene = scene;
      this.camera = camera;
      this.skyMat = skyMat;
      this.frameMesh = frameMesh;
      this.frameTrimMesh = frameTrimMesh;
      this.tiles = tiles;
      this.flat2dPool = flat2dPool;
      this.sculptedPool = sculptedPool;
      this.reliefPool = reliefPool;
      this.whiteSculptMat = whiteSculptMat;
      this.blackSculptMat = blackSculptMat;
      this.heroWhiteMat = heroWhiteMat;
      this.heroBlackMat = heroBlackMat;
      this.whiteReliefBodyMat = whiteReliefBodyMat;
      this.blackReliefBodyMat = blackReliefBodyMat;
      this.ambientLight = ambientLight;
      this.keyLight = keyLight;
      this.rimLight = rimLight;
      this.actionLight = actionLight;
      this.particles = particles;
      this.particleSeeds = seeds;
      this.particleGeometry = pGeo;
      this.particleMaterial = pMat;
      this.shockwaveRingMesh = shockwaveRingMesh;
      this.shockwaveRingMat = ringMat;
      this.saberBeamMesh = saberBeamMesh;
      this.saberBeamMat = beamMat;
      this.lightningGroup = lightningGroup;
      this.lightningSegments = lightningSegments;
      this.shatterShardsMesh = shatterShardsMesh;
      this.shatterShardsMat = shardMat;
      this.chainsGroup = chainsGroup;
      this.chainLinkMeshes = chainLinkMeshes;
      this.chainMat = chainMat;
      this.slashMesh = slashMesh;
      this.slashMat = slashMat;

      return true;
    } catch {
      return false;
    }
  }

  private ensurePresetPbrTextures(preset: MotionPresetId): ProceduralBoardTextures {
    let pack = this.pbrByPreset[preset];
    if (!pack) {
      pack = createBoardPbrTextures(preset);
      this.pbrByPreset[preset] = pack;
      this.sharedTextures.push(pack.lightMap, pack.darkMap, pack.roughnessMap, pack.bumpMap);
    }
    return pack;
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
      this.composer?.setSize(w, h);
      this.bloomPass?.setSize(w, h);
      this.cinemaPass?.uniforms.uResolution.value.set(w, h);
    }
  }

  private projectBoardPoint(x: number, y: number, z: number): { x: number; y: number; uvX: number; uvY: number } {
    if (this.camera && this.isWebGL) {
      this.tmpVec3.set(x, y, z);
      this.tmpVec3.project(this.camera);
      const uvX = this.tmpVec3.x * 0.5 + 0.5;
      const uvY = this.tmpVec3.y * 0.5 + 0.5; // WebGL UV bottom-left origin
      return {
        x: uvX * this.width,
        y: (1 - uvY) * this.height,
        uvX: Math.max(0.05, Math.min(0.95, uvX)),
        uvY: Math.max(0.05, Math.min(0.95, uvY)),
      };
    }
    const boardPx = Math.min(this.width, this.height) * 0.84;
    const cellPx = boardPx / 8;
    const px = this.width * 0.5 + x * cellPx;
    const py = this.height * 0.5 + z * cellPx;
    return {
      x: px,
      y: py,
      uvX: px / Math.max(1, this.width),
      uvY: 1 - py / Math.max(1, this.height),
    };
  }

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

    if (this.isWebGL && this.renderer && this.scene && this.camera && this.glCanvas) {
      const focusUv = this.updateThreeScene(sample, config, palette);

      if (config.cinematicPostFx && this.composer && this.bloomPass && this.cinemaPass) {
        const pMix = sample.camera.perspectiveMix;
        // Dynamic Selective HDR UnrealBloom (threshold > 1.0 so ONLY emissive VFX bloom, never normal tiles!)
        this.bloomPass.threshold = palette.bloomThreshold;
        this.bloomPass.strength =
          pMix < 0.05
            ? 0.04
            : palette.bloomStrength *
              (0.72 + pMix * 0.28 + sample.beatPump * 0.22 + sample.impactPulse * 0.25 + sample.climaxProgress * 0.22);
        this.bloomPass.radius = 0.42 + sample.climaxProgress * 0.16;

        const u = this.cinemaPass.uniforms;
        u.uTime.value = sample.timeSec;
        u.uFocusUv.value.set(focusUv.uvX, focusUv.uvY);
        u.uDofStrength.value = sample.camera.dofStrength * 0.65;
        u.uMotionBlur.value = sample.camera.motionBlur;
        u.uChromatic.value =
          pMix < 0.05
            ? 0
            : (config.preset === 'crimson-mist' ? 0.42 : 0.16) * pMix +
              sample.dropFlash * 1.15 +
              sample.impactPulse * 0.55 +
              sample.beatPump * 0.2;
        u.uShockwave.value = pMix > 0.08 ? sample.shockwaveWave : 0;
        u.uInkWash.value = sample.inkWashProgress;
        u.uInkColor.value.setHex(palette.inkColorNum);
        u.uVignette.value = 0.18 + pMix * 0.5 + sample.beatPump * 0.08;
        u.uContrast.value = 1.04 + pMix * 0.12 + sample.beatPump * 0.04;
        u.uSaturation.value =
          pMix < 0.08
            ? config.preset === 'monochrome-flash' || config.preset === 'galactic-phonk'
              ? 0.12
              : 0.96
            : palette.saturation3d;
        u.uGrain.value = 0.015 + pMix * 0.028;
        u.uTintColor.value.setHex(palette.accentNum);
        u.uTintStrength.value = pMix * palette.tintStrength;

        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      ctx.drawImage(this.glCanvas, 0, 0, w, h);
    } else {
      this.drawFallback2DBoard(ctx, w, h, sample, config, palette);
    }

    // Crisp projected Chess.com-style evaluation badge (always positioned cleanly above 3D piece crown!)
    if (sample.activeBadge && config.showBadges) {
      const pieceH =
        sample.camera.perspectiveMix >= 0.08 && config.pieceStyle === 'sculpted-3d'
          ? (this.sculptedLib?.heightByType[sample.lastLandedEvent?.move.piece ?? 'n'] ?? 1.3) + 0.15
          : 0.28;
      this.drawProjectedBadge(ctx, w, h, sample.activeBadge, config.orientation, pieceH);
    }

    // Kinetic Cinema Typography & minimal watermark
    this.drawKineticHud(ctx, w, h, source, plan, sample, config, palette);

    return sample;
  }

  private orientTubeBetween(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, radiusScale = 1): void {
    const dir = this.tmpVec3B.subVectors(to, from);
    const len = dir.length();
    if (len < 0.001) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    this.tmpQuat.setFromUnitVectors(this.tmpVec3Up, dir.normalize());
    mesh.quaternion.copy(this.tmpQuat);
    mesh.scale.set(radiusScale, len, radiusScale);
  }

  private updateThreeScene(
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): { uvX: number; uvY: number } {
    const camera = this.camera!;
    const camState = sample.camera;
    const pMix = camState.perspectiveMix;
    const in3dMode = pMix >= 0.08;

    // Update dynamic FOV (telephoto hero close-up vs wide beat punch!)
    if (Math.abs(camera.fov - camState.fov) > 0.05) {
      camera.fov = camState.fov;
      camera.updateProjectionMatrix();
    }

    // Fit board cleanly into any aspect ratio
    const aspect = this.width / this.height;
    const vFovRad = (camera.fov * Math.PI) / 180;
    const halfV = Math.tan(vFovRad / 2);
    const halfH = halfV * aspect;
    const desiredHalfExtent = 4.65;
    const distFitH = desiredHalfExtent / Math.max(0.18, halfH);
    const distFitV = desiredHalfExtent / Math.max(0.18, halfV);
    const baseDistance = Math.max(distFitH, distFitV) * (aspect < 0.8 ? 1.04 : 1.1);
    const dist = baseDistance / Math.max(0.7, camState.zoom);

    const pitch = Math.max(0.0015, camState.pitchRad);
    const yaw = camState.yawRad;

    const camX = camState.focusX + Math.sin(yaw) * Math.sin(pitch) * dist + camState.shakeX;
    const camY = Math.cos(pitch) * dist;
    const camZ = camState.focusZ + Math.cos(yaw) * Math.sin(pitch) * dist + camState.shakeY;

    camera.position.set(camX, camY, camZ);
    camera.up.set(0, 1, 0);
    camera.lookAt(camState.focusX, in3dMode ? 0.45 : 0, camState.focusZ);
    if (Math.abs(camState.rollRad) > 0.0005) {
      camera.rotateZ(camState.rollRad);
    }
    camera.updateMatrixWorld();

    // Update HDR Sky Gradient Dome
    if (this.skyMat) {
      this.tmpColorA.setHex(palette.skyTop2d).lerp(this.tmpColorB.setHex(palette.skyTop3d), pMix);
      this.skyMat.uniforms.uTopColor.value.copy(this.tmpColorA);
      this.tmpColorA.setHex(palette.skyBot2d).lerp(this.tmpColorB.setHex(palette.skyMid3d), pMix);
      this.skyMat.uniforms.uMidColor.value.copy(this.tmpColorA);
      this.tmpColorA.setHex(palette.skyBot2d).lerp(this.tmpColorB.setHex(palette.skyBot3d), pMix);
      this.skyMat.uniforms.uBotColor.value.copy(this.tmpColorA);
      this.skyMat.uniforms.uGlowColor.value.setHex(palette.accentNum);
      this.skyMat.uniforms.uGlowIntensity.value = pMix * (0.28 + sample.beatPump * 0.22 + sample.climaxProgress * 0.25);
    }

    // Update Lighting Rig (calibrated for moody high-contrast 3D cinema without blowing out HDR!)
    if (this.ambientLight && this.keyLight && this.rimLight && this.actionLight) {
      this.ambientLight.intensity = 1.65 - pMix * 1.1;
      this.keyLight.color.setHex(palette.keyLightColor);
      this.keyLight.intensity = 1.1 + pMix * 0.55 + sample.impactPulse * 0.2;
      this.keyLight.castShadow = in3dMode;

      this.rimLight.color.setHex(palette.rimLightColor);
      this.rimLight.intensity = pMix * (20 + sample.beatPump * 12 + sample.climaxProgress * 16);
      this.rimLight.target.position.set(camState.focusX, 0.4, camState.focusZ);
      this.rimLight.target.updateMatrixWorld();
    }

    // Ensure Procedural PBR Board Textures are bound for active preset
    const pbr = this.ensurePresetPbrTextures(config.preset);
    const needTextureBind = this.activePbrPreset !== config.preset;
    if (needTextureBind) {
      this.activePbrPreset = config.preset;
    }

    // Update board pedestal & neon trim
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
      tMat.opacity = Math.max(0, (0.25 + pMix * 0.7 + sample.beatPump * 0.25) * (1 - shatterMix * 1.6));
      this.frameTrimMesh.visible = tMat.opacity > 0.02;
    }

    // Highlight squares & climax epicenter
    const hlEvent = sample.lastLandedEvent ?? sample.activeEvent;
    const fromXZ = hlEvent ? squareToBoardXZ(hlEvent.move.from, config.orientation) : null;
    const toXZ = hlEvent ? squareToBoardXZ(hlEvent.move.to, config.orientation) : null;
    const checkedXZ = sample.checkedKingSquare
      ? squareToBoardXZ(sample.checkedKingSquare, config.orientation)
      : null;

    const epicX = checkedXZ?.x ?? toXZ?.x ?? 0;
    const epicZ = checkedXZ?.z ?? toXZ?.z ?? 0;

    // Position dynamic Action PointLight right over the active / checkmate square
    if (this.actionLight) {
      this.actionLight.position.set(epicX, 2.0, epicZ);
      this.actionLight.color.setHex(sample.checkedKingSquare ? 0xf43f5e : palette.accentNum);
      this.actionLight.intensity = in3dMode
        ? 2.2 + sample.impactPulse * 4.5 + sample.beatPump * 1.8 + sample.climaxProgress * 5.2
        : 0;
    }

    // Update 64 PBR tiles
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i];
      if (needTextureBind || (in3dMode && !tile.material.map)) {
        tile.material.map = tile.isLight ? pbr.lightMap : pbr.darkMap;
        tile.material.roughnessMap = pbr.roughnessMap;
        tile.material.bumpMap = pbr.bumpMap;
        tile.material.needsUpdate = true;
      }

      if (!in3dMode) {
        // Crisp clean 2D flat squares before beat drop
        tile.material.map = null;
        tile.material.color.setHex(tile.isLight ? palette.lightSq2d : palette.darkSq2d);
        tile.material.roughness = 0.85;
        tile.material.metalness = 0.0;
        tile.material.needsUpdate = true;
      } else {
        tile.material.color.setHex(0xffffff);
        tile.material.roughness = 0.28;
        tile.material.metalness = 0.22;
      }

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
        tile.material.emissiveIntensity = 0.2 + pMix * 0.22;
      }
      if (isTo) {
        tile.material.emissive.setHex(palette.highlightTo);
        tile.material.emissiveIntensity = 0.35 + pMix * 0.38 + sample.impactPulse * 0.55 + sample.beatPump * 0.18;
      }
      if (isChecked) {
        tile.material.emissive.setHex(0xef4444);
        tile.material.emissiveIntensity =
          0.75 + Math.sin(sample.timeSec * 16) * 0.25 + sample.climaxProgress * 0.85;
      }

      if (shatterMix > 0.005) {
        const dx = tile.baseX - epicX;
        const dz = tile.baseZ - epicZ;
        const distFromEpic = Math.hypot(dx, dz);
        const radialWeight = Math.min(1.45, Math.max(0.05, (distFromEpic - 0.55) / 4.1));
        const blast = shatterMix * radialWeight;
        const dirX = distFromEpic > 0.05 ? dx / distFromEpic : 0;
        const dirZ = distFromEpic > 0.05 ? dz / distFromEpic : 0;

        tile.mesh.position.set(
          tile.baseX + dirX * blast * (1.35 + tile.shatterSeed * 1.75),
          -0.13 +
            (tile.shatterSeed > 0.38 ? 1 : -0.7) * blast * tile.shatterLift +
            Math.sin(sample.timeSec * 2.4 + tile.shatterSeed * 6.28) * 0.16 * shatterMix,
          tile.baseZ + dirZ * blast * (1.35 + tile.shatterSeed * 1.75)
        );
        tile.mesh.rotation.set(
          blast * tile.shatterSpinX,
          blast * tile.shatterSpinY,
          blast * tile.shatterSpinZ
        );
      } else {
        tile.mesh.position.set(tile.baseX, -0.13, tile.baseZ);
        tile.mesh.rotation.set(0, 0, 0);
      }
    }

    // Hero piece subtle emissive rim sync (stays below bloom blow-out while giving crisp highlight!)
    if (this.heroWhiteMat && this.heroBlackMat) {
      this.heroWhiteMat.emissive.setHex(palette.accentNum);
      this.heroWhiteMat.emissiveIntensity = 0.2 + sample.beatPump * 0.18 + sample.climaxProgress * 0.28;
      this.heroBlackMat.emissive.setHex(palette.accentNum);
      this.heroBlackMat.emissiveIntensity = 0.28 + sample.beatPump * 0.22 + sample.climaxProgress * 0.34;
    }

    // Update Piece Pools: Seamless 2D Icon -> 3D Sculpted Staunton / 2.5D Metallic Relief Morph!
    const placements = parseBoardPlacements(sample, config.orientation);
    const use3dSculpted = in3dMode && config.pieceStyle === 'sculpted-3d';
    const use25dRelief = in3dMode && config.pieceStyle === 'relief-25d';
    const popYScale = in3dMode ? easeOutCubic(Math.min(1, (pMix - 0.08) / 0.28)) : 1;
    const pieceTypes: PieceType[] = ['p', 'r', 'n', 'b', 'q', 'k'];

    for (let i = 0; i < 34; i++) {
      const fSlot = this.flat2dPool[i];
      const sSlot = this.sculptedPool[i];
      const rSlot = this.reliefPool[i];

      if (i >= placements.length) {
        fSlot.mesh.visible = false;
        sSlot.root.visible = false;
        rSlot.root.visible = false;
        continue;
      }

      const p = placements[i];
      let tileOffsetY = 0;
      if (shatterMix > 0.005) {
        const d = Math.hypot(p.x - epicX, p.z - epicZ);
        if (d > 1.35) {
          tileOffsetY = shatterMix * Math.min(1.2, (d - 1.35) * 0.35);
        }
      }

      if (!in3dMode) {
        // Pure crisp 2D Chess.com style buildup
        sSlot.root.visible = false;
        rSlot.root.visible = false;
        const tex = this.pieceTextures[`${p.color}${p.type}`];
        if (tex && fSlot.material.map !== tex) {
          fSlot.material.map = tex;
          fSlot.material.needsUpdate = true;
        }
        fSlot.material.opacity = p.opacity;
        fSlot.mesh.visible = p.opacity > 0.02;
        fSlot.mesh.position.set(p.x, 0.025 + p.yLift * 0.3, p.z);
        fSlot.mesh.scale.set(p.scale, p.scale, 1);
      } else if (use3dSculpted) {
        fSlot.mesh.visible = false;
        rSlot.root.visible = false;
        sSlot.root.visible = p.opacity > 0.08;
        if (sSlot.root.visible) {
          const mat =
            p.color === 'w'
              ? p.isHero
                ? this.heroWhiteMat!
                : this.whiteSculptMat!
              : p.isHero
              ? this.heroBlackMat!
              : this.blackSculptMat!;

          for (const pt of pieceTypes) {
            const active = pt === p.type;
            sSlot.byType[pt].visible = active;
            if (active) {
              for (const m of sSlot.meshesByType[pt]) {
                if (m.material !== mat) m.material = mat;
              }
            }
          }

          // Orient Knights gracefully toward opponent side
          const forwardWhite = config.orientation === 'w';
          const knightYaw =
            p.type === 'n'
              ? (p.color === 'w' ? (forwardWhite ? 0 : Math.PI) : forwardWhite ? Math.PI : 0)
              : 0;

          sSlot.root.position.set(p.x, p.yLift + tileOffsetY, p.z);
          sSlot.root.rotation.set(0, knightYaw, 0);
          sSlot.root.scale.set(
            p.scale * (0.9 + popYScale * 0.1),
            p.scale * (0.25 + popYScale * 0.75),
            p.scale * (0.9 + popYScale * 0.1)
          );
        }
      } else if (use25dRelief) {
        fSlot.mesh.visible = false;
        sSlot.root.visible = false;
        rSlot.root.visible = p.opacity > 0.08;
        if (rSlot.root.visible) {
          const tex = this.pieceTextures[`${p.color}${p.type}`];
          if (tex && rSlot.faceMat.map !== tex) {
            rSlot.faceMat.map = tex;
            rSlot.faceMat.needsUpdate = true;
          }
          rSlot.coinMesh.material =
            p.color === 'w' ? this.whiteReliefBodyMat! : this.blackReliefBodyMat!;
          rSlot.root.position.set(p.x, p.yLift + tileOffsetY, p.z);
          rSlot.root.scale.set(p.scale, p.scale * (0.3 + popYScale * 0.7), p.scale);
        }
      }
    }

    // 3D Foreground Oversized Sculpted Piece Fly-By (galactic-phonk & crimson-mist)
    if (this.flybySlot) {
      if (sample.flybyPiece && sample.flybyProgress > 0 && sample.flybyProgress < 1 && in3dMode) {
        const f = sample.flybyProgress;
        this.flybySlot.root.visible = true;
        const mat = sample.flybyPiece.color === 'w' ? this.heroWhiteMat! : this.heroBlackMat!;
        for (const pt of pieceTypes) {
          const active = pt === sample.flybyPiece.type;
          this.flybySlot.byType[pt].visible = active;
          if (active) {
            for (const m of this.flybySlot.meshesByType[pt]) {
              m.material = mat;
            }
          }
        }
        // Sweep dramatically right across the foreground in camera-local space!
        const localX = (-2.6 + easeOutCubic(f) * 5.2);
        const localY = -1.2 + Math.sin(f * Math.PI) * 0.65;
        const localZ = -4.2;
        this.tmpVec3.set(localX, localY, localZ).applyQuaternion(camera.quaternion).add(camera.position);
        this.flybySlot.root.position.copy(this.tmpVec3);
        this.flybySlot.root.rotation.set(0.35, f * 3.4 - 1.2, -0.35 + f * 0.7);
        this.flybySlot.root.scale.setScalar(1.55);
      } else {
        this.flybySlot.root.visible = false;
      }
    }

    // 3D Emissive Shockwave Torus Ring on Board Plane
    if (this.shockwaveRingMesh && this.shockwaveRingMat) {
      if (in3dMode && sample.shockwaveWave > 0.01 && sample.shockwaveWave < 0.99) {
        const wv = sample.shockwaveWave;
        const rad = 0.45 + easeOutCubic(wv) * (sample.climaxProgress > 0 ? 5.6 : 3.2);
        this.shockwaveRingMesh.visible = true;
        this.shockwaveRingMesh.position.set(epicX, 0.09, epicZ);
        this.shockwaveRingMesh.scale.set(rad, 1, rad);
        this.shockwaveRingMat.color.setHex(palette.accentNum).multiplyScalar(1.55);
        this.shockwaveRingMat.opacity = Math.pow(1 - wv, 1.8) * 0.95;
      } else {
        this.shockwaveRingMesh.visible = false;
      }
    }

    // 3D InstancedMesh Crystal/Obsidian Shatter Shards (captures + checkmate!)
    if (this.shatterShardsMesh && this.shatterShardsMat) {
      if (in3dMode && sample.captureBurst) {
        const b = sample.captureBurst;
        const origin = squareToBoardXZ(b.square, config.orientation);
        const t = b.ageSec;
        const fade = Math.max(0, 1 - t / 1.35);

        this.shatterShardsMesh.visible = fade > 0.02;
        this.shatterShardsMat.color.setHex(b.color === 'w' ? 0xf8fafc : 0x1e293b);
        this.shatterShardsMat.emissive.setHex(b.isClimax ? palette.secondaryNum : palette.accentNum);
        this.shatterShardsMat.emissiveIntensity = (b.isClimax ? 2.4 : 1.4) * fade;

        for (let i = 0; i < SHARD_COUNT; i++) {
          const ang = deterministicHash(b.seed + i * 3) * Math.PI * 2;
          const speed = (b.isClimax ? 2.4 : 1.4) + deterministicHash(b.seed + i * 7) * (b.isClimax ? 5.2 : 3.4);
          const vy = (b.isClimax ? 4.2 : 2.8) + deterministicHash(b.seed + i * 11) * 4.2;
          const px = origin.x + Math.cos(ang) * speed * t;
          const py = Math.max(0.06, 0.55 + vy * t - 4.9 * t * t);
          const pz = origin.z + Math.sin(ang) * speed * t;
          const sc = (0.45 + deterministicHash(b.seed + i * 13) * 0.95) * fade;

          this.tmpObj.position.set(px, py, pz);
          this.tmpObj.rotation.set(t * 7.5 + i, t * 5.2 + i * 2, t * 6.1);
          this.tmpObj.scale.set(sc, sc * 1.45, sc * 0.7);
          this.tmpObj.updateMatrix();
          this.shatterShardsMesh.setMatrixAt(i, this.tmpObj.matrix);
        }
        this.shatterShardsMesh.instanceMatrix.needsUpdate = true;
      } else {
        this.shatterShardsMesh.visible = false;
      }
    }

    // 3D Preset Climax VFX (Saber Laser, Cosmic Lightning Rods, Golden Chains, Crimson Comet Slash!)
    if (this.saberBeamMesh && this.saberBeamMat && this.lightningGroup && this.chainsGroup && this.slashMesh && this.slashMat) {
      this.saberBeamMesh.visible = false;
      this.lightningGroup.visible = false;
      this.chainsGroup.visible = false;
      this.slashMesh.visible = false;

      if (in3dMode && sample.climaxProgress > 0 && config.enableClimaxFx && sample.lastLandedEvent) {
        const cp = sample.climaxProgress;
        const attXZ = squareToBoardXZ(sample.lastLandedEvent.move.to, config.orientation);
        const kingXZ = checkedXZ ?? attXZ;
        const attPos = new THREE.Vector3(attXZ.x, 1.05, attXZ.z);
        const kingPos = new THREE.Vector3(kingXZ.x, 1.15, kingXZ.z);

        this.saberBeamMat.uniforms.uTime.value = sample.timeSec;

        if (config.preset === 'monochrome-flash') {
          const beamFade = Math.max(0, 1 - cp * 0.75);
          this.saberBeamMat.uniforms.uCoreColor.value.setHex(0xffffff);
          this.saberBeamMat.uniforms.uGlowColor.value.setHex(0x38bdf8);
          this.saberBeamMat.uniforms.uOpacity.value = beamFade;
          if (attPos.distanceTo(kingPos) > 0.2) {
            this.orientTubeBetween(this.saberBeamMesh, attPos, kingPos, 0.9 + beamFade * 1.4);
          } else {
            // Vertical sky laser pillar on checkmate square!
            this.orientTubeBetween(
              this.saberBeamMesh,
              new THREE.Vector3(kingXZ.x, 0.05, kingXZ.z),
              new THREE.Vector3(kingXZ.x, 12.0, kingXZ.z),
              1.6 * beamFade
            );
          }
        } else if (config.preset === 'galactic-phonk') {
          const boltFade = Math.max(0, 1 - cp * 0.72);
          this.saberBeamMat.uniforms.uCoreColor.value.setHex(0xe0f2fe);
          this.saberBeamMat.uniforms.uGlowColor.value.setHex(0xa855f7);
          this.saberBeamMat.uniforms.uOpacity.value = boltFade;
          const startBolt =
            attPos.distanceTo(kingPos) > 0.25
              ? attPos
              : new THREE.Vector3(kingXZ.x, 7.5, kingXZ.z);

          this.lightningGroup.visible = boltFade > 0.05;
          if (this.lightningGroup.visible) {
            const segs = this.lightningSegments.length;
            const pts: THREE.Vector3[] = [];
            const jitterFrame = Math.floor(sample.timeSec * 22);
            for (let k = 0; k <= segs; k++) {
              const f = k / segs;
              const p = new THREE.Vector3().lerpVectors(startBolt, kingPos, f);
              if (k > 0 && k < segs) {
                p.x += (deterministicHash(k * 13 + jitterFrame) - 0.5) * 0.95;
                p.y += (deterministicHash(k * 29 + jitterFrame) - 0.5) * 0.75 + 0.35;
                p.z += (deterministicHash(k * 43 + jitterFrame) - 0.5) * 0.95;
              }
              pts.push(p);
            }
            for (let k = 0; k < segs; k++) {
              this.orientTubeBetween(this.lightningSegments[k], pts[k], pts[k + 1], 0.7 + boltFade * 0.8);
            }
          }
        } else if (config.preset === 'fiery-trap') {
          // 3D Interlocking Golden Chains forming an X cage over the checkmated King!
          const grow = Math.min(1, easeOutCubic(cp * 2.2));
          const fade = Math.max(0, 1 - Math.max(0, cp - 0.82) * 5);
          this.chainsGroup.visible = fade > 0.02;
          if (this.chainsGroup.visible && this.chainMat) {
            this.chainMat.emissiveIntensity = 1.65 * fade + sample.beatPump * 0.6;
            const half = CHAIN_LINK_COUNT / 2;
            const span = 2.1 * grow;
            for (let i = 0; i < CHAIN_LINK_COUNT; i++) {
              const isFirstDiag = i < half;
              const idxInStrand = isFirstDiag ? i : i - half;
              const frac = (idxInStrand / (half - 1)) * 2 - 1; // -1..1
              const diagSign = isFirstDiag ? 1 : -1;
              const link = this.chainLinkMeshes[i];
              link.position.set(
                kingXZ.x + frac * span,
                0.85 + Math.cos(frac * Math.PI * 0.5) * 0.55,
                kingXZ.z + frac * span * diagSign
              );
              link.rotation.set(
                idxInStrand % 2 === 0 ? 0.3 : Math.PI * 0.5,
                isFirstDiag ? Math.PI * 0.25 : -Math.PI * 0.25,
                0
              );
              link.scale.setScalar(0.75 * grow);
            }
          }
        } else if (config.preset === 'crimson-mist') {
          // Sweeping 3D Crimson-White Comet Slash Crescent right through the King!
          const slashT = easeOutExpo(Math.min(1, cp * 2.4));
          const fade = Math.max(0, 1 - cp * 0.78);
          this.slashMesh.visible = fade > 0.02;
          this.slashMesh.position.set(kingXZ.x, 1.05, kingXZ.z);
          this.slashMesh.rotation.set(0.55, -0.8 + slashT * 2.2, 0.42);
          this.slashMesh.scale.setScalar(0.55 + slashT * 0.95);
          this.slashMat.color.setHex(0xffe4e6).multiplyScalar(1.65);
          this.slashMat.opacity = fade * 0.95;
        }
      }
    }

    // Update 3D Emissive Atmospheric Particles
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
          py = ((by + t * spd * 2.2 + 3) % 10.5) - 1.5;
          px = bx + Math.sin(t * 2.4 + i) * 0.65;
        } else if (config.preset === 'crimson-mist') {
          px = ((bx + t * spd * 1.25 + 9) % 18) - 9;
          py = ((by - t * spd * 0.72 + 10.5) % 9.5) - 1.2;
          pz = bz + Math.cos(t * 1.5 + i) * 0.55;
        } else if (isWarp) {
          const boost = 1 + sample.climaxProgress * 2.4;
          px = bx * boost;
          py = by + sample.climaxProgress * spd * 2.8;
          pz = bz * boost;
        } else {
          py = by + Math.sin(t * spd + i) * 0.75;
          px = bx + Math.cos(t * spd * 0.7 + i) * 0.42;
        }

        posAttr.setXYZ(i, px, py, pz);

        const mix = (i % 7) / 6;
        this.tmpColorC.copy(this.tmpColorA).lerp(this.tmpColorB, mix);
        colAttr.setXYZ(i, this.tmpColorC.r, this.tmpColorC.g, this.tmpColorC.b);
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      this.particleMaterial.opacity = Math.min(0.96, 0.08 + pMix * 0.78 + sample.climaxProgress * 0.2);
      this.particleMaterial.size =
        config.preset === 'monochrome-flash' ? 0.44 : config.preset === 'fiery-trap' ? 0.36 : 0.3;
    }

    // Project active action point to screen UV for DoF focus & Shockwave/Ink-Wash origin!
    const focusProj = this.projectBoardPoint(epicX, in3dMode ? 0.85 : 0.1, epicZ);
    return { uvX: focusProj.uvX, uvY: focusProj.uvY };
  }

  private drawFallback2DBoard(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): void {
    ctx.fillStyle = `#${palette.skyBot3d.toString(16).padStart(6, '0')}`;
    ctx.fillRect(0, 0, w, h);

    const boardSize = Math.min(w, h) * 0.84 * sample.camera.zoom;
    const cell = boardSize / 8;
    const left = (w - boardSize) * 0.5 + sample.camera.shakeX * 30;
    const top = (h - boardSize) * 0.5 + sample.camera.shakeY * 30;

    ctx.save();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const isLight = (r + c) % 2 === 0;
        ctx.fillStyle = `#${(isLight ? palette.lightSq2d : palette.darkSq2d)
          .toString(16)
          .padStart(6, '0')}`;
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

  private drawProjectedBadge(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    badge: NonNullable<MotionFrameSample['activeBadge']>,
    orientation: PieceColor,
    pieceCrownY: number
  ): void {
    const minDim = Math.min(w, h);
    const sq = squareToBoardXZ(badge.square, orientation);
    const pt = this.projectBoardPoint(sq.x + 0.42, pieceCrownY, sq.z - 0.36);

    const styleMap: Record<MotionBadgeType, { bg: string; ring: string; label: string }> = {
      book: { bg: '#a88865', ring: '#d6b994', label: 'BK' },
      brilliant: { bg: '#1baca6', ring: '#22d3ee', label: '!!' },
      great: { bg: '#3b82f6', ring: '#60a5fa', label: '!' },
      best: { bg: '#65a30d', ring: '#84cc16', label: '★' },
      blunder: { bg: '#dc2626', ring: '#f87171', label: '??' },
      checkmate: { bg: '#f59e0b', ring: '#fde047', label: '#' },
    };

    const st = styleMap[badge.type];
    const popScale =
      badge.ageSec < 0.16
        ? 0.28 + easeOutCubic(badge.ageSec / 0.16) * 0.88
        : badge.ageSec < 0.3
        ? 1.16 - ((badge.ageSec - 0.16) / 0.14) * 0.16
        : 1.0;

    const baseR = minDim * 0.036;
    const r = baseR * popScale;

    ctx.save();
    ctx.globalAlpha = badge.opacity;

    for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
      const ringAge = badge.ageSec - ringIdx * 0.13;
      if (ringAge > 0 && ringAge < 0.68) {
        const k = ringAge / 0.68;
        ctx.strokeStyle = st.ring;
        ctx.lineWidth = Math.max(2, minDim * 0.0045 * (1 - k));
        ctx.globalAlpha = badge.opacity * (1 - k) * 0.82;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, baseR * (1 + easeOutCubic(k) * 2.15), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = badge.opacity;
    ctx.shadowColor = st.ring;
    ctx.shadowBlur = minDim * 0.024;
    ctx.fillStyle = st.bg;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = Math.max(1.8, minDim * 0.0035);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = Math.round(r * (st.label.length >= 2 ? 1.02 : 1.24));
    ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.fillText(st.label, pt.x, pt.y + fontSize * 0.04);

    ctx.restore();
  }

  /**
   * Kinetic Cinema Typography:
   * - Clean wide-tracked Intro Title that gracefully fades away on the Beat Drop so 3D action dominates!
   * - Punchy Kinetic Callout bursts ("SACRIFICE", "BRILLIANT", "CHECKMATE") with smooth scale-in + glow.
   */
  private drawKineticHud(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    source: MotionEditSource,
    plan: MotionTimelinePlan,
    sample: MotionFrameSample,
    config: MotionEditConfig,
    palette: PresetVisualPalette
  ): void {
    const minDim = Math.min(w, h);
    const isVertical = h > w * 1.1;
    const isLandscape = w > h * 1.15;
    const hasActiveCallout = Boolean(sample.kineticCallout && config.showTitleCard);

    // 1. TOP SAFE ZONE: Intro Title Slam (fades out cleanly BEFORE beat drop / callout so zero collision ever occurs)
    if (config.showTitleCard && !hasActiveCallout) {
      const sinceDrop = sample.timeSec - plan.dropTimeSec;
      const introFade =
        sinceDrop < -0.22
          ? 1.0
          : sinceDrop < 0.04
          ? Math.max(0, 1 - (sinceDrop + 0.22) / 0.26)
          : 0;

      if (introFade > 0.02) {
        const title = (config.customTitle || source.title).trim().toUpperCase();
        const topY = isVertical ? h * 0.095 : isLandscape ? h * 0.085 : h * 0.08;
        const titleSize = Math.round(minDim * (isVertical ? 0.044 : 0.036));
        const subSize = Math.round(minDim * (isVertical ? 0.023 : 0.019));
        const slideY = (1 - introFade) * -minDim * 0.03;

        ctx.save();
        ctx.globalAlpha = introFade;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // Subtle dark readability scrim in top safe zone
        const scrimH = titleSize * 2.75;
        const grad = ctx.createLinearGradient(0, topY - titleSize * 1.2, 0, topY + scrimH);
        grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
        grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, Math.max(0, topY - titleSize * 1.2), w, scrimH);

        ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
        ctx.shadowBlur = minDim * 0.028;
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${titleSize}px Inter, system-ui, sans-serif`;
        const clippedTitle = title.length > 30 ? `${title.slice(0, 29)}…` : title;
        ctx.fillText(clippedTitle, w * 0.5, topY + slideY);

        const rawSub =
          source.subtitle ||
          (source.openingName && source.openingName.toUpperCase() !== title
            ? `${source.whiteName} vs ${source.blackName} · ${source.openingName}`
            : `${source.whiteName} vs ${source.blackName}`);
        if (rawSub && rawSub.trim().toUpperCase() !== title) {
          ctx.fillStyle = palette.accentHex;
          ctx.globalAlpha = introFade * 0.9;
          ctx.font = `600 ${subSize}px Inter, system-ui, sans-serif`;
          const clippedSub = rawSub.length > 44 ? `${rawSub.slice(0, 43)}…` : rawSub;
          ctx.fillText(clippedSub, w * 0.5, topY + slideY + titleSize * 0.98);
        }
        ctx.restore();
      }
    }

    // 2. LOWER SAFE ZONE: Kinetic Impact Typography Burst (SACRIFICE / BRILLIANT / CHECKMATE)
    // Placed strictly in dedicated lower safe zone across 9:16, 1:1, and 16:9 so it never overlaps Top Title or board center!
    if (sample.kineticCallout && config.showTitleCard) {
      const kc = sample.kineticCallout;
      const tIn = Math.min(1, kc.ageSec / 0.18);
      const tOut =
        kc.ageSec > kc.durationSec - 0.3
          ? Math.max(0, (kc.durationSec - kc.ageSec) / 0.3)
          : 1;
      const alpha = easeOutCubic(tIn) * tOut;
      const scale = 1.24 - easeOutExpo(tIn) * 0.24;

      const accentColors = {
        cyan: '#38bdf8',
        amber: '#fbbf24',
        rose: '#fb7185',
        white: '#f8fafc',
      };
      const accentColor = accentColors[kc.accent];
      const wordY = isVertical ? h * 0.815 : isLandscape ? h * 0.81 : h * 0.825;
      const wordSize = Math.round(minDim * (isVertical ? 0.056 : 0.048));
      const subSize = Math.round(minDim * (isVertical ? 0.032 : 0.026));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(w * 0.5, wordY);
      ctx.scale(scale, scale);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Soft dark pill scrim behind kinetic callout for guaranteed legibility over light/monochrome tiles
      const trackedWord = kc.word.split('').join(' ');
      ctx.font = `900 ${wordSize}px Inter, system-ui, sans-serif`;
      const textW = Math.min(w * 0.88, Math.max(ctx.measureText(trackedWord).width + minDim * 0.08, minDim * 0.42));
      const boxH = wordSize * 2.15;
      ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
      ctx.beginPath();
      ctx.roundRect(-textW * 0.5, -wordSize * 0.72, textW, boxH, minDim * 0.022);
      ctx.fill();

      ctx.shadowColor = accentColor;
      ctx.shadowBlur = minDim * 0.032;
      ctx.fillStyle = '#ffffff';
      ctx.fillText(trackedWord, 0, 0);

      // Crisp monospace SAN notation underneath with dark halo for guaranteed legibility
      ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
      ctx.shadowBlur = minDim * 0.02;
      ctx.fillStyle = accentColor;
      ctx.font = `800 ${subSize}px "JetBrains Mono", Inter, monospace`;
      ctx.fillText(kc.sub, 0, wordSize * 0.82);
      ctx.restore();
    }

    // 3. WATERMARK SAFE ZONE: Minimal subtle bottom watermark below lower callout zone
    if (config.showWatermark) {
      const wmSize = Math.round(minDim * 0.018);
      const wmY = isVertical ? h * 0.945 : h * 0.958;
      ctx.save();
      ctx.font = `700 ${wmSize}px Inter, system-ui, sans-serif`;
      ctx.fillStyle = 'rgba(226, 232, 240, 0.46)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('K A R S A  C A T U R', w * 0.5, wmY);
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
    this.pbrByPreset = {};

    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.glCanvas = null;
  }
}
