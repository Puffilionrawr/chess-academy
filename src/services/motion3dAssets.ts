import * as THREE from 'three';
import type { PieceColor, PieceType } from '../types/chess';
import type { MotionPresetId } from '../types/motionEdit';

export type PieceKey = `${PieceColor}${PieceType}`;

/**
 * Synchronously draws crisp Staunton SVG paths (matching ChessPieces.tsx) onto a
 * high-DPI 2D canvas using native Path2D — used for 2D buildup phase and 2.5D Relief tokens.
 */
export function renderPieceToCanvas(
  type: PieceType,
  color: PieceColor,
  size = 384
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const isWhite = color === 'w';
  const scale = size / 45;

  ctx.save();
  ctx.scale(scale, scale);

  ctx.shadowColor = isWhite ? 'rgba(15, 23, 42, 0.55)' : 'rgba(226, 232, 240, 0.34)';
  ctx.shadowBlur = isWhite ? 2.2 : 2.0;
  ctx.shadowOffsetY = 0.7;

  const fill = isWhite ? '#f8fafc' : '#141b2b';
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
      ctx.stroke(new Path2D(d));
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

/**
 * Generates shared, reusable sculpted 3D Staunton geometries (zero external .glb needed).
 * Every piece sits cleanly on y = 0 and has realistic height hierarchy (Pawn < Knight/Bishop/Rook < Queen < King).
 */
export interface SculptedGeometryLibrary {
  geometriesByType: Record<PieceType, THREE.BufferGeometry[]>;
  allGeometries: THREE.BufferGeometry[];
  heightByType: Record<PieceType, number>;
}

function latheFromPairs(pairs: [number, number][], segs = 32): THREE.LatheGeometry {
  const pts = pairs.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, segs);
  geo.computeVertexNormals();
  return geo;
}

function buildKnightHeadGeometry(): THREE.ExtrudeGeometry {
  // Sculpted classical Staunton horse-head profile centered on X=0, rising from y=0.32..1.38
  const s = new THREE.Shape();
  s.moveTo(-0.22, 0.3);
  s.lineTo(0.24, 0.3);
  // Muscular arched back mane curving up to crest
  s.bezierCurveTo(0.32, 0.56, 0.31, 0.96, 0.14, 1.24);
  // Pointed ear tip
  s.lineTo(0.08, 1.38);
  s.lineTo(-0.02, 1.25);
  // Forehead down to nose bridge
  s.bezierCurveTo(-0.14, 1.18, -0.27, 1.05, -0.35, 0.88);
  // Snout & nostrils
  s.bezierCurveTo(-0.38, 0.82, -0.32, 0.74, -0.23, 0.75);
  // Jawline tucked into throat
  s.bezierCurveTo(-0.14, 0.76, -0.08, 0.82, -0.04, 0.76);
  // Front chest descending to pedestal
  s.bezierCurveTo(-0.15, 0.64, -0.24, 0.48, -0.22, 0.3);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.065,
    bevelSize: 0.055,
    bevelSegments: 4,
    curveSegments: 18,
  });
  // Center extrusion depth around Z=0, then rotate Y so snout faces forward along -Z (toward opponent)
  geo.translate(0, 0, -0.11);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

export function createSculptedGeometryLibrary(): SculptedGeometryLibrary {
  const allGeometries: THREE.BufferGeometry[] = [];
  const reg = <T extends THREE.BufferGeometry>(g: T): T => {
    allGeometries.push(g);
    return g;
  };

  // 1. PAWN (height ~1.06)
  const pawnBody = reg(
    latheFromPairs([
      [0.0, 0.0],
      [0.34, 0.0],
      [0.34, 0.08],
      [0.29, 0.14],
      [0.31, 0.19],
      [0.23, 0.25],
      [0.15, 0.48],
      [0.12, 0.66],
      [0.21, 0.71],
      [0.14, 0.76],
      [0.19, 0.86],
      [0.2, 0.94],
      [0.14, 1.03],
      [0.0, 1.06],
    ])
  );

  // 2. ROOK (height ~1.24)
  const rookBody = reg(
    latheFromPairs([
      [0.0, 0.0],
      [0.37, 0.0],
      [0.37, 0.09],
      [0.32, 0.16],
      [0.34, 0.21],
      [0.25, 0.28],
      [0.22, 0.86],
      [0.29, 0.94],
      [0.29, 1.12],
      [0.19, 1.12],
      [0.19, 1.03],
      [0.0, 1.03],
    ])
  );
  const rookParts: THREE.BufferGeometry[] = [rookBody];
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const crenel = reg(new THREE.BoxGeometry(0.11, 0.14, 0.095));
    crenel.translate(0, 1.18, 0.235);
    crenel.rotateY(ang);
    rookParts.push(crenel);
  }

  // 3. KNIGHT (height ~1.38)
  const knightBase = reg(
    latheFromPairs([
      [0.0, 0.0],
      [0.37, 0.0],
      [0.37, 0.09],
      [0.32, 0.16],
      [0.34, 0.22],
      [0.26, 0.3],
      [0.24, 0.36],
      [0.0, 0.36],
    ])
  );
  const knightHead = reg(buildKnightHeadGeometry());

  // 4. BISHOP (height ~1.48)
  const bishopBody = reg(
    latheFromPairs([
      [0.0, 0.0],
      [0.37, 0.0],
      [0.37, 0.09],
      [0.31, 0.16],
      [0.33, 0.22],
      [0.24, 0.29],
      [0.17, 0.64],
      [0.15, 0.82],
      [0.25, 0.88],
      [0.17, 0.94],
      [0.24, 1.09],
      [0.22, 1.24],
      [0.11, 1.36],
      [0.06, 1.39],
      [0.095, 1.44],
      [0.0, 1.49],
    ])
  );

  // 5. QUEEN (height ~1.68)
  const queenBody = reg(
    latheFromPairs([
      [0.0, 0.0],
      [0.4, 0.0],
      [0.4, 0.1],
      [0.34, 0.17],
      [0.36, 0.24],
      [0.26, 0.32],
      [0.18, 0.78],
      [0.16, 1.04],
      [0.28, 1.12],
      [0.2, 1.19],
      [0.31, 1.44],
      [0.24, 1.48],
      [0.18, 1.54],
      [0.0, 1.56],
    ])
  );
  const queenOrb = reg(new THREE.SphereGeometry(0.085, 16, 12));
  queenOrb.translate(0, 1.62, 0);
  const queenParts: THREE.BufferGeometry[] = [queenBody, queenOrb];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const spike = reg(new THREE.ConeGeometry(0.055, 0.16, 8));
    spike.translate(0, 1.51, 0.25);
    spike.rotateY(ang);
    queenParts.push(spike);
  }

  // 6. KING (height ~1.88)
  const kingBody = reg(
    latheFromPairs([
      [0.0, 0.0],
      [0.42, 0.0],
      [0.42, 0.11],
      [0.36, 0.18],
      [0.38, 0.26],
      [0.27, 0.35],
      [0.19, 0.88],
      [0.17, 1.14],
      [0.3, 1.22],
      [0.22, 1.3],
      [0.32, 1.55],
      [0.25, 1.6],
      [0.12, 1.64],
      [0.0, 1.65],
    ])
  );
  const crossV = reg(new THREE.BoxGeometry(0.085, 0.28, 0.085));
  crossV.translate(0, 1.77, 0);
  const crossH = reg(new THREE.BoxGeometry(0.24, 0.075, 0.085));
  crossH.translate(0, 1.81, 0);

  return {
    geometriesByType: {
      p: [pawnBody],
      r: rookParts,
      n: [knightBase, knightHead],
      b: [bishopBody],
      q: queenParts,
      k: [kingBody, crossV, crossH],
    },
    allGeometries,
    heightByType: {
      p: 1.06,
      r: 1.26,
      n: 1.38,
      b: 1.49,
      q: 1.68,
      k: 1.9,
    },
  };
}

/**
 * Generates procedural PBR marble/obsidian/metallic textures for the chessboard tiles
 * so spotlights and HDR studio reflections gleam across every beveled square.
 */
export interface ProceduralBoardTextures {
  lightMap: THREE.CanvasTexture;
  darkMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

function pseudoNoise2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function drawTileAlbedo(
  baseHex: string,
  veinHex: string,
  borderHex: string,
  seed: number,
  metallicGrid: boolean
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // Subtle organic marble / brushed obsidian clouding
    for (let i = 0; i < 42; i++) {
      const rx = pseudoNoise2D(i, 1, seed) * size;
      const ry = pseudoNoise2D(i, 2, seed) * size;
      const rad = 28 + pseudoNoise2D(i, 3, seed) * 78;
      const g = ctx.createRadialGradient(rx, ry, 2, rx, ry, rad);
      g.addColorStop(0, veinHex);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }

    // Crisp marble diagonal veins
    ctx.save();
    ctx.strokeStyle = veinHex;
    ctx.lineWidth = 1.6;
    for (let v = 0; v < 5; v++) {
      ctx.beginPath();
      let x = pseudoNoise2D(v, 10, seed) * size;
      let y = 0;
      ctx.moveTo(x, y);
      for (let step = 1; step <= 8; step++) {
        x += (pseudoNoise2D(v * 9 + step, 11, seed) - 0.45) * 46;
        y = (step / 8) * size;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();

    if (metallicGrid) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let p = 32; p < size; p += 32) {
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
      }
    }

    // Subtle recessed chamfer bevel border around each square
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, size - 8, size - 8);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function drawTileRoughnessAndBump(): {
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d');

  if (rCtx && bCtx) {
    // Base glossy polished surface (dark = glossy, light = matte)
    rCtx.fillStyle = '#484848';
    rCtx.fillRect(0, 0, size, size);

    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, size, size);

    // Subtle surface sheen variation
    for (let i = 0; i < 65; i++) {
      const rx = pseudoNoise2D(i, 21, 9) * size;
      const ry = pseudoNoise2D(i, 22, 9) * size;
      const rad = 18 + pseudoNoise2D(i, 23, 9) * 56;
      const shade = i % 2 === 0 ? 'rgba(130,130,130,0.16)' : 'rgba(20,20,20,0.22)';
      const g = rCtx.createRadialGradient(rx, ry, 2, rx, ry, rad);
      g.addColorStop(0, shade);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      rCtx.fillStyle = g;
      rCtx.fillRect(0, 0, size, size);
    }

    // Bevel edge in bump map
    bCtx.strokeStyle = '#383838';
    bCtx.lineWidth = 10;
    bCtx.strokeRect(5, 5, size - 10, size - 10);
    bCtx.strokeStyle = '#c8c8c8';
    bCtx.lineWidth = 3;
    bCtx.strokeRect(11, 11, size - 22, size - 22);
  }

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.needsUpdate = true;
  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.needsUpdate = true;

  return { roughnessMap, bumpMap };
}

export function createBoardPbrTextures(preset: MotionPresetId): ProceduralBoardTextures {
  const shared = drawTileRoughnessAndBump();

  switch (preset) {
    case 'fiery-trap':
      return {
        lightMap: drawTileAlbedo('#9e896c', 'rgba(255, 224, 178, 0.16)', 'rgba(92, 56, 22, 0.45)', 11, false),
        darkMap: drawTileAlbedo('#1e120c', 'rgba(249, 115, 22, 0.14)', 'rgba(245, 158, 11, 0.22)', 12, false),
        ...shared,
      };
    case 'galactic-phonk':
      return {
        lightMap: drawTileAlbedo('#4c5f85', 'rgba(186, 230, 253, 0.16)', 'rgba(56, 189, 248, 0.28)', 21, true),
        darkMap: drawTileAlbedo('#0c1224', 'rgba(139, 92, 246, 0.18)', 'rgba(99, 102, 241, 0.26)', 22, true),
        ...shared,
      };
    case 'crimson-mist':
      return {
        lightMap: drawTileAlbedo('#866370', 'rgba(255, 228, 230, 0.16)', 'rgba(136, 19, 55, 0.35)', 31, false),
        darkMap: drawTileAlbedo('#190810', 'rgba(244, 63, 94, 0.18)', 'rgba(244, 63, 94, 0.22)', 32, false),
        ...shared,
      };
    case 'monochrome-flash':
    default:
      return {
        lightMap: drawTileAlbedo('#8c96a4', 'rgba(255, 255, 255, 0.18)', 'rgba(51, 65, 85, 0.38)', 1, false),
        darkMap: drawTileAlbedo('#141820', 'rgba(148, 163, 184, 0.14)', 'rgba(148, 163, 184, 0.18)', 2, false),
        ...shared,
      };
  }
}
