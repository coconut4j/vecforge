import { hueShiftedHighlight, hueShiftedShadow } from '../core/aesthetics';
import { sampleImageCell } from '../core/exporter';
import { clamp, createRng, fourPointStarPath, lerpColor, rgbToHex } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';
import { setParamGroups } from './designControls';

/**
 * Cell values in procedural/template pixel grid:
 * 0 = empty
 * 1 = primary body pixel
 * 2 = highlight / shine pixel
 * 3 = secondary accent / core / visor pixel
 * 4 = deep bevel / shade pixel
 */
type CellVal = 0 | 1 | 2 | 3 | 4;

interface PixelTemplate {
  label: string;
  rows: string[]; // '.' = 0, '#' = 1, '*' = 2 (highlight), '@' = 3 (accent)
}

// 4x4 Bayer Matrix normalized to [-0.5 .. +0.5] for authentic pixel art ordered dithering
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((v) => (v + 0.5) / 16 - 0.5));

const RETRO_PALETTES: Record<string, [number, number, number][]> = {
  pico8: [
    [29, 43, 83], [126, 37, 83], [0, 135, 81], [171, 82, 54],
    [95, 87, 79], [194, 195, 199], [255, 241, 232], [255, 0, 77],
    [255, 163, 0], [255, 236, 39], [0, 228, 54], [41, 173, 255],
    [131, 118, 156], [255, 119, 168], [255, 204, 170], [18, 18, 24],
  ],
  gameboy: [
    [15, 56, 15],
    [48, 98, 48],
    [139, 172, 15],
    [155, 188, 15],
  ],
  kiraPastel: [
    [38, 18, 52], [126, 34, 108], [244, 63, 94], [251, 113, 133],
    [249, 168, 212], [254, 240, 138], [134, 239, 172], [56, 189, 248],
    [167, 139, 250], [255, 255, 255],
  ],
  cyberNeon: [
    [9, 9, 15], [36, 16, 68], [124, 58, 237], [232, 121, 249],
    [244, 63, 94], [34, 211, 238], [56, 189, 248], [163, 230, 53],
    [250, 204, 21], [248, 250, 252],
  ],
};

const TEMPLATES: Record<string, PixelTemplate> = {
  heart: {
    label: '经典像素爱心',
    rows: [
      '................',
      '..####....####..',
      '.##**##..######.',
      '##*#############',
      '##*#############',
      '################',
      '################',
      '.##############.',
      '..############..',
      '...##########...',
      '....########....',
      '.....######.....',
      '......####......',
      '.......##.......',
      '................',
      '................',
    ],
  },
  sparkle: {
    label: 'Y2K 像素四芒星',
    rows: [
      '.......##.......',
      '.......##.......',
      '......####......',
      '......#**#......',
      '.....##**##.....',
      '....###@@###....',
      '..#####@@#####..',
      '######@@@@######',
      '######@@@@######',
      '..#####@@#####..',
      '....###@@###....',
      '.....######.....',
      '......####......',
      '......####......',
      '.......##.......',
      '.......##.......',
    ],
  },
  cat: {
    label: '甜酷像素猫猫头',
    rows: [
      '................',
      '..##........##..',
      '.####......####.',
      '.##@#......#@##.',
      '.##############.',
      '################',
      '###**######**###',
      '###@@######@@###',
      '################',
      '######@@@@######',
      '####..####..####',
      '.##############.',
      '..############..',
      '....########....',
      '................',
      '................',
    ],
  },
  ribbon: {
    label: '痛车蝴蝶结丝带',
    rows: [
      '................',
      '..####....####..',
      '.##**##..##**##.',
      '###**######**###',
      '#####@@@@@@#####',
      '####@@@@@@@@####',
      '.###@@@@@@@@###.',
      '..####@@@@####..',
      '...##########...',
      '...####..####...',
      '..####....####..',
      '..###......###..',
      '.###........###.',
      '................',
      '................',
      '................',
    ],
  },
  gamepad: {
    label: '复古掌机手柄',
    rows: [
      '................',
      '................',
      '...##########...',
      '..############..',
      '.####*#########.',
      '###***#####@@###',
      '####*#####@##@##',
      '###########@@###',
      '################',
      '#####......#####',
      '####........####',
      '.##..........##.',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  musicNote: {
    label: '电音八分音符',
    rows: [
      '......#########.',
      '......#########.',
      '......###....##.',
      '......###....##.',
      '......###....##.',
      '......###....##.',
      '......###....##.',
      '......###..####.',
      '....#####.#####.',
      '...######.#####.',
      '..###*###..###..',
      '..#######.......',
      '...#####........',
      '................',
      '................',
      '................',
    ],
  },
  crown: {
    label: '街机像素皇冠',
    rows: [
      '................',
      '................',
      '.......##.......',
      '.##...####...##.',
      '.##...#**#...##.',
      '.###..####..###.',
      '.####.####.####.',
      '.##############.',
      '..############..',
      '..###@####@###..',
      '..############..',
      '..############..',
      '................',
      '..############..',
      '................',
      '................',
    ],
  },
  lightning: {
    label: '高能像素闪电',
    rows: [
      '........######..',
      '.......##**##...',
      '......######....',
      '.....######.....',
      '....######......',
      '...###########..',
      '..############..',
      '.......######...',
      '......######....',
      '.....#####......',
      '....#####.......',
      '...####.........',
      '..####..........',
      '.###............',
      '##..............',
      '................',
    ],
  },
  arrowDiag: {
    label: '斜向右上箭头',
    rows: [
      '................',
      '................',
      '.....#########..',
      '.....#########..',
      '..........####..',
      '.........#####..',
      '........######..',
      '.......###..##..',
      '......###...##..',
      '.....###....##..',
      '....###.....##..',
      '...###..........',
      '..###...........',
      '..##............',
      '................',
      '................',
    ],
  },
  arrowRight: {
    label: '水平像素箭头',
    rows: [
      '................',
      '........##......',
      '........###.....',
      '........####....',
      '........#####...',
      '.#############..',
      '.##############.',
      '.###############',
      '.##############.',
      '.#############..',
      '........#####...',
      '........####....',
      '........###.....',
      '........##......',
      '................',
      '................',
    ],
  },
  doubleChevron: {
    label: '双层快进箭头',
    rows: [
      '................',
      '................',
      '..###....###....',
      '...###....###...',
      '....###....###..',
      '.....###....###.',
      '......###....###',
      '.......###....##',
      '......###....###',
      '.....###....###.',
      '....###....###..',
      '...###....###...',
      '..###....###....',
      '................',
      '................',
      '................',
    ],
  },
  cursorArrow: {
    label: '复古鼠标指针',
    rows: [
      '..#.............',
      '..##............',
      '..###...........',
      '..####..........',
      '..#####.........',
      '..######........',
      '..#######.......',
      '..########......',
      '..#########.....',
      '..##########....',
      '..######........',
      '..###.###.......',
      '..##..###.......',
      '..#....###......',
      '.......###......',
      '........##......',
    ],
  },
  cursorHand: {
    label: '像素点击小手',
    rows: [
      '.....##.........',
      '.....##.........',
      '.....##.........',
      '.....##.##......',
      '.....##.##.##...',
      '.....##.##.##.#.',
      '.##..##.##.##.##',
      '.###.##.##.##.##',
      '..##############',
      '..##############',
      '...#############',
      '...############.',
      '....###########.',
      '....##########..',
      '.....#########..',
      '.....#########..',
    ],
  },
  smile: {
    label: '复古像素笑脸',
    rows: [
      '....########....',
      '..############..',
      '.##############.',
      '.##############.',
      '####..####..####',
      '####..####..####',
      '################',
      '################',
      '###..######..###',
      '####..####..####',
      '.####......####.',
      '.#####....#####.',
      '..############..',
      '....########....',
      '................',
      '................',
    ],
  },
  speech: {
    label: 'RPG 对话气泡',
    rows: [
      '................',
      '..############..',
      '.##############.',
      '################',
      '################',
      '###@@##@@##@@###',
      '###@@##@@##@@###',
      '################',
      '################',
      '.##############.',
      '..############..',
      '....####........',
      '...####.........',
      '..###...........',
      '................',
      '................',
    ],
  },
  invader: {
    label: '太空像素外星人',
    rows: [
      '................',
      '................',
      '...##......##...',
      '....##....##....',
      '...##########...',
      '..###@####@###..',
      '.##############.',
      '.#.##########.#.',
      '.#.#........#.#.',
      '....###..###....',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  },
};

interface PixelInteractiveState {
  templateSignature?: string;
  overrides?: Record<string, CellVal>;
}

/**
 * EPX / Scale2x pixel-art edge-preserving 2x upscaler!
 * Smooths diagonal staircases cleanly instead of making chunky 2x2 blocks.
 */
function scale2xGrid(src: CellVal[][]): CellVal[][] {
  const h = src.length;
  const w = src[0].length;
  const out: CellVal[][] = Array.from({ length: h * 2 }, () => Array<CellVal>(w * 2).fill(0));
  const at = (r: number, c: number): CellVal =>
    r >= 0 && r < h && c >= 0 && c < w ? src[r][c] : 0;

  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const P = at(r, c);
      const A = at(r - 1, c);
      const B = at(r, c + 1);
      const C = at(r, c - 1);
      const D = at(r + 1, c);

      let p1 = P;
      let p2 = P;
      let p3 = P;
      let p4 = P;
      if (C === A && C !== D && A !== B) p1 = A;
      if (A === B && A !== C && B !== D) p2 = B;
      if (D === C && D !== B && C !== A) p3 = C;
      if (B === D && B !== A && D !== C) p4 = D;

      out[r * 2][c * 2] = p1;
      out[r * 2][c * 2 + 1] = p2;
      out[r * 2 + 1][c * 2] = p3;
      out[r * 2 + 1][c * 2 + 1] = p4;
    }
  }
  return out;
}

function parseTemplateToGrid(
  templateId: string,
  targetSize: number,
  rotSteps: number,
  flipX: boolean,
  flipY: boolean
): CellVal[][] {
  const tpl = TEMPLATES[templateId] || TEMPLATES.heart;
  const srcH = tpl.rows.length;
  const srcW = tpl.rows[0].length;

  let raw: CellVal[][] = Array.from({ length: srcH }, (_, r) =>
    Array.from({ length: srcW }, (__, c) => {
      const ch = tpl.rows[r]?.[c] || '.';
      return ch === '*' ? 2 : ch === '@' ? 3 : ch === '#' ? 1 : 0;
    })
  );

  if (flipX) raw = raw.map((row) => [...row].reverse());
  if (flipY) raw = [...raw].reverse();

  const steps = ((rotSteps % 4) + 4) % 4;
  for (let s = 0; s < steps; s++) {
    const h = raw.length;
    const w = raw[0].length;
    const next: CellVal[][] = Array.from({ length: w }, () => Array<CellVal>(h).fill(0));
    for (let r = 0; r < h; r++) {
      for (let c = 0; c < w; c++) {
        next[c][h - 1 - r] = raw[r][c];
      }
    }
    raw = next;
  }

  // Apply EPX / Scale2x once or twice when grid is larger so diagonals gain authentic high-res pixel crispness!
  while (raw.length * 2 <= targetSize + 4 && raw.length < 64) {
    raw = scale2xGrid(raw);
  }

  if (targetSize === raw.length) return raw;

  const curH = raw.length;
  const curW = raw[0].length;
  const out: CellVal[][] = Array.from({ length: targetSize }, () =>
    Array<CellVal>(targetSize).fill(0)
  );
  for (let r = 0; r < targetSize; r++) {
    for (let c = 0; c < targetSize; c++) {
      const sr = Math.min(curH - 1, Math.floor(((r + 0.5) / targetSize) * curH));
      const sc = Math.min(curW - 1, Math.floor(((c + 0.5) / targetSize) * curW));
      out[r][c] = raw[sr][sc];
    }
  }
  return out;
}

// ============================================================================
// ENGINE A: PROCEDURAL PIXEL SPRITE / CREST / CRYSTAL GENERATOR (Zero Presets!)
// ============================================================================

function generateProceduralSpriteGrid(
  archetype: string,
  N: number,
  seed: number,
  complexity: number
): CellVal[][] {
  const rng = createRng(seed || 2026);
  const grid: CellVal[][] = Array.from({ length: N }, () => Array<CellVal>(N).fill(0));
  const half = Math.ceil(N / 2);
  const density = clamp(0.36 + (complexity / 100) * 0.34, 0.25, 0.78);

  // Smooth low-frequency harmonic basis so shapes form coherent anatomy instead of QR static
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const f1 = 1.6 + rng() * 1.8;
  const f2 = 2.2 + rng() * 2.2;

  for (let r = 1; r < N - 1; r++) {
    const ny = ((r + 0.5) / N) * 2 - 1; // -1 (top) .. +1 (bottom)
    for (let c = 1; c < half; c++) {
      const nx = (Math.abs((c + 0.5) / N - 0.5)) * 2; // 0 (center spine) .. 1 (outer edge)
      const wave =
        Math.sin(ny * f1 * Math.PI + p1) * 0.26 +
        Math.cos((nx + ny) * f2 * Math.PI + p2) * 0.2 +
        (rng() - 0.5) * 0.32;

      let score = 0;

      if (archetype === 'chibiPet') {
        // Plump round mascot / slime / ear silhouette
        const body = 1.05 - Math.hypot(nx * 1.18, (ny - 0.08) * 1.12);
        const ear = 0.42 - Math.hypot((nx - 0.38) * 1.9, (ny + 0.48) * 1.6);
        score = Math.max(body, ear) + wave * 0.45;
      } else if (archetype === 'cyberCrest') {
        // Swept mecha V-wings + central shield core (quad or mirror aesthetic)
        const core = 0.85 - Math.hypot(nx * 1.65, ny * 1.15);
        const wing = 0.68 - Math.abs(ny + nx * 0.72 - 0.12) * 2.1 - nx * 0.32;
        const horn = 0.58 - Math.abs(ny + nx * 1.15 + 0.28) * 2.6 - nx * 0.25;
        score = Math.max(core, wing, horn) + wave * 0.5;
      } else if (archetype === 'crystalGem') {
        // Faceted octagonal / diamond magic crystal with floating shards
        const diamond = 0.96 - (nx * 1.28 + Math.abs(ny) * 0.96);
        const facet = Math.cos(ny * Math.PI * 2 + p3) * 0.12;
        score = diamond + facet + wave * 0.28;
      } else if (archetype === 'potion') {
        // Alchemist potion flask: narrow cork/neck on top, round bulb below!
        const neck = ny > -0.76 && ny < -0.18 && nx < 0.26 ? 0.68 : -1;
        const rim = Math.abs(ny + 0.72) < 0.12 && nx < 0.36 ? 0.72 : -1;
        const bulb = 0.92 - Math.hypot(nx * 1.24, (ny - 0.26) * 1.32);
        score = Math.max(neck, rim, bulb) + wave * 0.22;
      } else {
        // 'guardian': Classic pixel spaceship / mecha armor guardian
        const torso = 0.94 - Math.hypot(nx * 1.45, ny * 1.08);
        const shoulder = ny > -0.35 && ny < 0.35 ? 0.72 - nx * 0.88 : -1;
        score = Math.max(torso, shoulder) + wave * 0.58;
      }

      if (score > 1 - density) {
        grid[r][c] = 1;
        grid[r][N - 1 - c] = 1;
      }
    }
  }

  // Cellular automata cleanup pass: remove isolated 1px dust & fill tiny 1px pinholes!
  const cleaned: CellVal[][] = grid.map((row) => [...row]);
  const countN4 = (r: number, c: number) => {
    let cnt = 0;
    if (r > 0 && grid[r - 1][c]) cnt++;
    if (r < N - 1 && grid[r + 1][c]) cnt++;
    if (c > 0 && grid[r][c - 1]) cnt++;
    if (c < N - 1 && grid[r][c + 1]) cnt++;
    return cnt;
  };
  for (let r = 1; r < N - 1; r++) {
    for (let c = 1; c < N - 1; c++) {
      const n4 = countN4(r, c);
      if (grid[r][c] !== 0 && n4 === 0) cleaned[r][c] = 0;
      else if (grid[r][c] === 0 && n4 >= 3) cleaned[r][c] = 1;
    }
  }

  // Synthesize structured anatomy (accent visor/eyes/core = 3, specular gleams = 2)
  if (archetype === 'chibiPet') {
    const eyeR = clamp(Math.round(N * 0.46), 2, N - 3);
    const eyeOff = Math.max(2, Math.round(N * 0.16));
    const cL = Math.max(1, Math.floor(N / 2) - eyeOff);
    const cR = N - 1 - cL;
    cleaned[eyeR][cL] = 3;
    cleaned[eyeR][cR] = 3;
    if (N >= 22 && eyeR + 1 < N - 1) {
      cleaned[eyeR + 1][cL] = 3;
      cleaned[eyeR + 1][cR] = 3;
      cleaned[eyeR][cL] = 2; // Cute eye catchlight!
      cleaned[eyeR][cR] = 2;
    }
  } else if (archetype === 'potion') {
    // Glowing magic liquid level + glass highlight
    const liquidRow = Math.round(N * (0.48 + (rng() - 0.5) * 0.12));
    for (let r = liquidRow; r < N - 1; r++) {
      for (let c = 1; c < N - 1; c++) {
        if (cleaned[r][c] === 1 && cleaned[r][c - 1] !== 0 && cleaned[r][c + 1] !== 0) {
          cleaned[r][c] = r === liquidRow ? 2 : 3;
        }
      }
    }
  } else {
    // Glowing mecha core / gem heart / visor!
    const coreR = Math.round(N * (0.38 + rng() * 0.16));
    const coreHalfW = Math.max(1, Math.round(N * (archetype === 'guardian' ? 0.14 : 0.08)));
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = 0; dc < coreHalfW; dc++) {
        const rr = clamp(coreR + dr, 2, N - 3);
        const c1 = clamp(Math.floor(N / 2) - dc, 1, N - 2);
        const c2 = N - 1 - c1;
        if (cleaned[rr][c1] !== 0) {
          cleaned[rr][c1] = dr === -1 && dc === 0 ? 2 : 3;
          cleaned[rr][c2] = dr === -1 && dc === 0 ? 2 : 3;
        }
      }
    }
  }

  return cleaned;
}

// ============================================================================
// ENGINE B: NATIVE-RESOLUTION PARAMETRIC PIXEL GEOMETRY (True SDF Rasterizer)
// ============================================================================

function generateParametricPixelGrid(p: Record<string, any>, N: number): CellVal[][] {
  const grid: CellVal[][] = Array.from({ length: N }, () => Array<CellVal>(N).fill(0));
  const kind = p.paramShape || 'star';
  const rotRad = ((p.paramRotate ?? 0) * Math.PI) / 180;
  const cosR = Math.cos(-rotRad);
  const sinR = Math.sin(-rotRad);
  const pinch = clamp(p.paramPinch ?? 0.38, 0.12, 0.88);
  const hollow = Boolean(p.paramHollow);
  const ptsCount = Math.max(4, Math.round(p.paramPoints ?? 5));

  for (let r = 0; r < N; r++) {
    const wy = ((r + 0.5) / N) * 2 - 1;
    for (let c = 0; c < N; c++) {
      const wx = ((c + 0.5) / N) * 2 - 1;
      // Rotate into shape-local coordinates [-1..1]
      const x = (wx * cosR - wy * sinR) * 1.16;
      const y = (wx * sinR + wy * cosR) * 1.16;

      if (kind === 'planet') {
        // Saturn / Y2K ringed planet with front/back ring occlusion!
        const rSphere = 0.56;
        const inSphere = Math.hypot(x, y) <= rSphere;
        const ringY = y * 2.55;
        const ringDist = Math.hypot(x * 0.96, ringY);
        const inRing = ringDist >= 0.72 && ringDist <= 0.98;
        const frontHalfRing = inRing && y >= -0.02;
        const backHalfRing = inRing && y < -0.02;

        if (frontHalfRing) {
          grid[r][c] = ringDist < 0.84 ? 3 : 2;
        } else if (inSphere) {
          grid[r][c] = x < -0.16 && y < -0.16 ? 2 : 1;
        } else if (backHalfRing) {
          grid[r][c] = 3;
        }
        continue;
      }

      let distRatio = 99; // <= 1 means inside shape

      if (kind === 'star') {
        const ang = Math.atan2(y, x) + Math.PI / 2;
        const sector = (Math.PI * 2) / ptsCount;
        const localA = Math.abs((((ang % sector) + sector) % sector) - sector / 2);
        const t = localA / (sector / 2); // 0 at outer tip, 1 at inner valley
        const maxR = (1 - Math.pow(t, 0.78)) * (0.94 - pinch * 0.94) + pinch * 0.94;
        distRatio = Math.hypot(x, y) / Math.max(0.05, maxR);
      } else if (kind === 'heart') {
        const hx = x * 1.22;
        const hy = -y * 1.22 + 0.14;
        const eq = Math.pow(hx * hx + hy * hy - 0.58 * (0.7 + pinch * 0.55), 3) - hx * hx * Math.pow(hy, 3) * 1.65;
        distRatio = eq <= 0 ? (hollow ? 1 + eq * 1.9 : 0.5) : 1.5;
      } else if (kind === 'crossCharm') {
        const armW = 0.18 + pinch * 0.34;
        const armL = 0.88;
        const inV = Math.abs(x) <= armW && Math.abs(y) <= armL;
        const inH = Math.abs(y) <= armW && Math.abs(x) <= armL;
        if (inV || inH) {
          const edgeDist = Math.max(
            inV ? Math.max(Math.abs(x) / armW, Math.abs(y) / armL) : 9,
            inH ? Math.max(Math.abs(y) / armW, Math.abs(x) / armL) : 9
          );
          distRatio = Math.min(
            inV ? Math.max(Math.abs(x) / armW, Math.abs(y) / armL) : 9,
            inH ? Math.max(Math.abs(y) / armW, Math.abs(x) / armL) : 9
          );
          void edgeDist;
        }
      } else if (kind === 'arrow') {
        const stemW = 0.16 + pinch * 0.28;
        const inHead = x >= 0.0 && x <= 0.88 && Math.abs(y) <= (0.88 - x) * 1.08;
        const inStem = x >= -0.86 && x <= 0.16 && Math.abs(y) <= stemW;
        if (inHead || inStem) {
          distRatio = hollow
            ? Math.min(
                inHead ? Math.max(x / 0.88, Math.abs(y) / Math.max(0.08, (0.88 - x) * 1.08)) : 9,
                inStem ? Math.abs(y) / stemW : 9
              )
            : 0.45;
        }
      } else {
        // burstBadge: 12-tooth sticker seal with inner ring
        const ang = Math.atan2(y, x);
        const waveR = 0.82 + Math.cos(ang * ptsCount * 2) * (0.08 + pinch * 0.14);
        distRatio = Math.hypot(x, y) / waveR;
      }

      if (distRatio <= 1) {
        if (hollow && distRatio < 0.56) {
          grid[r][c] = 0;
        } else if (!hollow && distRatio < 0.34 && kind !== 'heart' && kind !== 'arrow') {
          grid[r][c] = 3; // Crisp contrasting core emblem!
        } else {
          grid[r][c] = 1;
        }
      }
    }
  }

  return grid;
}

// ============================================================================
// ENGINE C: FULL-COLOR & RETRO-PALETTE BAYER-DITHERED IMAGE PIXELIZER
// ============================================================================

function nearestPaletteColor(
  r: number,
  g: number,
  b: number,
  palette: [number, number, number][]
): string {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < palette.length; i++) {
    const [pr, pg, pb] = palette[i];
    // Perceptual redmean-weighted RGB distance
    const dr = r - pr;
    const dg = g - pg;
    const db = b - pb;
    const dist = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  const [br, bg, bb] = palette[bestIdx];
  return rgbToHex(br, bg, bb);
}

function buildBuiltinColorLandscapePixelColor(
  r: number,
  c: number,
  N: number,
  bayerVal: number,
  ditherStrength: number
): string | null {
  const nx = (c + 0.5) / N;
  const ny = (r + 0.5) / N;
  const dx = nx - 0.5;
  const dy = ny - 0.5;
  // Circular badge crop so built-in demo looks like a crisp retro game cartridge sticker!
  if (dx * dx + dy * dy > 0.21) return null;

  const d = bayerVal * ditherStrength;
  // Sun disc
  if (Math.hypot(nx - 0.5, ny - 0.38) < 0.18) {
    return ny + d * 0.25 < 0.36 ? '#fef08a' : '#fb923c';
  }
  // Pixel mountains silhouette
  const m1 = 0.62 - Math.max(0, 0.22 - Math.abs(nx - 0.36) * 0.95);
  const m2 = 0.64 - Math.max(0, 0.26 - Math.abs(nx - 0.66) * 0.9);
  if (ny >= Math.min(m1, m2) && ny < 0.68) {
    return nx < 0.5 ? '#312e81' : '#4c1d95';
  }
  // Cyber synthwave horizon grid water
  if (ny >= 0.68) {
    return (r + c) % 2 === 0 && d > -0.1 ? '#38bdf8' : '#1e1b4b';
  }
  // Dithered twilight sky
  const skyT = clamp(ny / 0.68 + d * 0.35, 0, 1);
  if (skyT < 0.33) return '#4c1d95';
  if (skyT < 0.66) return '#c026d3';
  return '#f43f5e';
}

function getLayoutMetrics(gridSize: number) {
  const padCells = 2;
  const totalCells = gridSize + padCells * 2;
  const cell = Math.max(8, Math.floor(860 / totalCells));
  const drawSpan = cell * gridSize;
  const ox = Math.round((1000 - drawSpan) / 2);
  const oy = Math.round((1000 - drawSpan) / 2);
  return { cell, ox, oy, drawSpan };
}

function getSignature(p: Record<string, any>) {
  return [
    p.sourceMode,
    p.spriteArchetype,
    p.seed,
    p.complexity,
    p.paramShape,
    p.paramPoints,
    p.paramPinch,
    p.paramRotate,
    p.paramHollow,
    p.template,
    p.gridSize,
    p.rotSteps,
    p.flipX,
    p.flipY,
  ].join('|');
}

export const pixelIconGenerator: GeneratorDefinition = {
  id: 'pixelIcon',
  name: '像素工作台',
  enName: 'pixelIcon',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description:
    '全能像素生成与图片像素化引擎：支持无模板程序化像素精灵/纹章、任意角度参数化像素星芒、真彩/Pico-8/GameBoy 图片 Bayer 抖动像素化与手绘微调',
  interactionHint: '可直接在画布网格上点击或拖动改画任意像素，外描边与插画级冷暖阴影会实时自动包裹',
  customActions: [
    { id: 'newSpriteSeed', label: '换一批程序化像素灵感', variant: 'primary' },
    { id: 'resetPixels', label: '清空手绘涂改' },
    { id: 'clearCanvas', label: '空白画板自己画', variant: 'danger' },
  ],
  createInitialInteractiveState: () => ({}),
  onAction(actionId, p) {
    const sig = getSignature(p);
    if (actionId === 'resetPixels') {
      return { interactiveState: { templateSignature: sig, overrides: {} } };
    }
    if (actionId === 'newSpriteSeed') {
      const nextParams = {
        ...p,
        sourceMode: p.sourceMode === 'image' ? 'procedural' : p.sourceMode === 'template' ? 'procedural' : p.sourceMode,
        seed: Math.floor(Math.random() * 99999) + 1,
      };
      return {
        params: nextParams,
        interactiveState: { templateSignature: getSignature(nextParams), overrides: {} },
      };
    }
    if (actionId === 'clearCanvas') {
      const N = clamp(Math.round(p.gridSize), 8, 64);
      const overrides: Record<string, CellVal> = {};
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          overrides[`${r},${c}`] = 0;
        }
      }
      return {
        interactiveState: {
          templateSignature: sig,
          overrides,
        },
      };
    }
    return {};
  },
  onRandomize(nextParams, _prevState, rng) {
    // Prefer procedural & parametric modes during Randomize so results are endlessly unique (not stuck on 12 fixed templates!)
    if (nextParams.sourceMode !== 'image') {
      const roll = rng();
      nextParams.sourceMode = roll < 0.46 ? 'procedural' : roll < 0.82 ? 'parametric' : 'template';
    }
    // Snap gridSize to clean pixel-art resolutions
    const cleanGrids = [16, 20, 24, 28, 32, 40];
    nextParams.gridSize = cleanGrids[Math.floor(rng() * cleanGrids.length)];
    // Keep crisp sprites ~75% of the time; showcase 8-bit Bayer dissolve ~25% of the time
    nextParams.pixelDissolve =
      rng() < 0.75 ? 'none' : rng() < 0.65 ? 'down' : 'radial';
    return {
      params: nextParams,
      interactiveState: { overrides: {} },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    if (ev.type === 'pointerup') return null;
    if (ev.type === 'pointermove' && !ev.isDragging) return null;

    const N = clamp(Math.round(p.gridSize), 8, 64);
    const { cell, ox, oy } = getLayoutMetrics(N);
    const col = Math.floor((ev.x - ox) / cell);
    const row = Math.floor((ev.y - oy) / cell);
    if (row < 0 || row >= N || col < 0 || col >= N) return null;

    const sig = getSignature(p);
    const sameSig = rawState?.templateSignature === sig;
    const overrides: Record<string, CellVal> = sameSig ? { ...(rawState?.overrides || {}) } : {};

    const targetVal: CellVal =
      p.brushMode === 'erase'
        ? 0
        : p.brushMode === 'highlight'
          ? 2
          : p.brushMode === 'accent'
            ? 3
            : 1;

    const key1 = `${row},${col}`;
    let changed = false;
    if (overrides[key1] !== targetVal) {
      overrides[key1] = targetVal;
      changed = true;
    }

    if (p.mirrorDraw) {
      const mirrorCol = N - 1 - col;
      const key2 = `${row},${mirrorCol}`;
      if (overrides[key2] !== targetVal) {
        overrides[key2] = targetVal;
        changed = true;
      }
    }

    if (!changed) return null;
    return {
      templateSignature: sig,
      overrides,
    };
  },
  params: [
    {
      key: 'sourceMode',
      label: '像素生成引擎',
      type: 'segmented',
      options: [
        { label: '生成精灵', value: 'procedural' },
        { label: '参数几何', value: 'parametric' },
        { label: '传图像素化', value: 'image' },
        { label: '经典图标', value: 'template' },
      ],
    },

    // --- Mode 1: Procedural Sprite / Crest ---
    {
      key: 'spriteArchetype',
      label: '程序化生成母题',
      type: 'select',
      options: [
        { label: '机甲守护灵 (对称装甲+核心)', value: 'guardian' },
        { label: '赛博翼章 (V翼徽标)', value: 'cyberCrest' },
        { label: 'Q萌史莱姆灵宠 (自带高光眼)', value: 'chibiPet' },
        { label: '棱镜魔法晶石', value: 'crystalGem' },
        { label: 'RPG 炼金魔药瓶', value: 'potion' },
      ],
      visibleWhen: (p) => p.sourceMode === 'procedural',
    },
    {
      key: 'complexity',
      label: '体块饱满复杂度',
      type: 'slider',
      min: 15,
      max: 90,
      step: 5,
      unit: '%',
      visibleWhen: (p) => p.sourceMode === 'procedural',
    },
    {
      key: 'seed',
      label: '无限精灵拓扑种子',
      type: 'seed',
      visibleWhen: (p) => p.sourceMode === 'procedural',
    },

    // --- Mode 2: Native Parametric Pixel Geometry ---
    {
      key: 'paramShape',
      label: '参数化像素图形',
      type: 'select',
      options: [
        { label: '任意角像素星芒 ★', value: 'star' },
        { label: '千禧土星环行星 🪐', value: 'planet' },
        { label: '可调饱满度像素心 ♥', value: 'heart' },
        { label: '像素胖叉挂件 ✖', value: 'crossCharm' },
        { label: '参数化方向箭头 ➔', value: 'arrow' },
        { label: '锯齿爆炸贴纸章', value: 'burstBadge' },
      ],
      visibleWhen: (p) => p.sourceMode === 'parametric',
    },
    {
      key: 'paramPoints',
      label: '星芒 / 徽章角数',
      type: 'slider',
      min: 4,
      max: 10,
      step: 1,
      visibleWhen: (p) =>
        p.sourceMode === 'parametric' && (p.paramShape === 'star' || p.paramShape === 'burstBadge'),
    },
    {
      key: 'paramPinch',
      label: '胖瘦饱满度 / 柄宽',
      type: 'slider',
      min: 0.16,
      max: 0.82,
      step: 0.02,
      visibleWhen: (p) => p.sourceMode === 'parametric' && p.paramShape !== 'planet',
    },
    {
      key: 'paramRotate',
      label: '360° 像素实时旋转',
      type: 'slider',
      min: -180,
      max: 180,
      step: 5,
      unit: '°',
      visibleWhen: (p) => p.sourceMode === 'parametric',
    },
    {
      key: 'paramHollow',
      label: '镂空像素环模式',
      type: 'boolean',
      visibleWhen: (p) => p.sourceMode === 'parametric' && p.paramShape !== 'planet',
    },

    // --- Mode 3: Full-Color & Dithered Image Pixelizer ---
    {
      key: 'pixelImage',
      label: '上传立绘 / 照片 / 图标 (自动保留真彩)',
      type: 'image',
      visibleWhen: (p) => p.sourceMode === 'image',
    },
    {
      key: 'imgColorMode',
      label: '图片像素色彩风格',
      type: 'select',
      options: [
        { label: '原图真彩阶量化 (True Color)', value: 'trueQuant' },
        { label: 'PICO-8 街机 16 色盘', value: 'pico8' },
        { label: '甜酷马卡龙像素色盘', value: 'kiraPastel' },
        { label: '赛博电光霓虹色盘', value: 'cyberNeon' },
        { label: 'GameBoy 复古四阶绿', value: 'gameboy' },
        { label: '双色自定义抖动映射', value: 'duotone' },
      ],
      visibleWhen: (p) => p.sourceMode === 'image',
    },
    {
      key: 'imgBgMode',
      label: '背景抠除策略',
      type: 'segmented',
      options: [
        { label: '保留原图', value: 'autoAlpha' },
        { label: '去浅白底', value: 'cutLight' },
        { label: '去纯黑底', value: 'cutDark' },
        { label: '单色剪影', value: 'silhouette' },
      ],
      visibleWhen: (p) => p.sourceMode === 'image',
    },
    {
      key: 'lumThreshold',
      label: '抠底 / 剪影亮度阈值',
      type: 'slider',
      min: 0.08,
      max: 0.95,
      step: 0.02,
      visibleWhen: (p) => p.sourceMode === 'image' && p.imgBgMode !== 'autoAlpha',
    },
    {
      key: 'colorLevels',
      label: '单通道色阶精简度',
      type: 'slider',
      min: 2,
      max: 8,
      step: 1,
      visibleWhen: (p) => p.sourceMode === 'image' && p.imgColorMode === 'trueQuant',
    },
    {
      key: 'ditherStrength',
      label: 'Bayer 像素网点抖动强度',
      type: 'slider',
      min: 0,
      max: 1,
      step: 0.05,
      visibleWhen: (p) => p.sourceMode === 'image',
    },

    // --- Mode 4: Classic Templates ---
    {
      key: 'template',
      label: '选择经典像素模板 (含 EPX 平滑放大)',
      type: 'select',
      options: Object.entries(TEMPLATES).map(([value, t]) => ({
        label: t.label,
        value,
      })),
      visibleWhen: (p) => p.sourceMode === 'template',
    },
    {
      key: 'rotSteps',
      label: '90° 方向旋转',
      type: 'segmented',
      options: [
        { label: '0°', value: 0 },
        { label: '90°', value: 1 },
        { label: '180°', value: 2 },
        { label: '270°', value: 3 },
      ],
      visibleWhen: (p) => p.sourceMode === 'template',
    },
    {
      key: 'flipX',
      label: '水平镜像翻转',
      type: 'boolean',
      visibleWhen: (p) => p.sourceMode === 'template',
    },
    {
      key: 'flipY',
      label: '垂直镜像翻转',
      type: 'boolean',
      visibleWhen: (p) => p.sourceMode === 'template',
    },

    // --- Shared Resolution & Pixel Craftsmanship ---
    {
      key: 'gridSize',
      label: '像素网格精度 (N×N)',
      type: 'slider',
      min: 12,
      max: 64,
      step: 2,
    },
    {
      key: 'outlineMode',
      label: '自动像素外描边',
      type: 'segmented',
      options: [
        { label: '无描边', value: 'none' },
        { label: '4向细边', value: '4dir' },
        { label: '8向全包', value: '8dir' },
      ],
    },
    {
      key: 'shadingMode',
      label: '插画级明暗与抖动着色',
      type: 'segmented',
      options: [
        { label: '冷暖浮雕', value: 'retro3d' },
        { label: '抖动网点', value: 'ditherGrad' },
        { label: '果冻高光', value: 'glossy' },
        { label: '阶梯渐变', value: 'vGrad' },
      ],
      visibleWhen: (p) => p.sourceMode !== 'image' || p.imgBgMode === 'silhouette',
    },
    {
      key: 'pixelShape',
      label: '像素颗粒形状',
      type: 'segmented',
      options: [
        { label: '无缝方格', value: 'square' },
        { label: '圆角软糖', value: 'rounded' },
        { label: 'LED圆点', value: 'circle' },
        { label: '拼豆空心', value: 'bead' },
      ],
    },
    { key: 'pixelGap', label: '颗粒呼吸间隙', type: 'slider', min: 0, max: 10, step: 0.5 },
    {
      key: 'pixelRadius',
      label: '方格圆角比例',
      type: 'slider',
      min: 0,
      max: 45,
      step: 1,
      unit: '%',
      visibleWhen: (p) => p.pixelShape === 'rounded',
    },
    { key: 'dropShadow', label: '像素错位硬投影', type: 'boolean' },
    {
      key: 'shadowOffset',
      label: '投影偏移格数',
      type: 'slider',
      min: 1,
      max: 3,
      step: 1,
      visibleWhen: (p) => p.dropShadow,
    },
    {
      key: 'pixelDissolve',
      label: '像素颗粒风化消散 (8-bit 抖动渐隐)',
      type: 'segmented',
      options: [
        { label: '关闭', value: 'none' },
        { label: '向下消散', value: 'down' },
        { label: '向上消散', value: 'up' },
        { label: '四周消散', value: 'radial' },
      ],
    },
    {
      key: 'dissolveStart',
      label: '颗粒消散实心保留区',
      type: 'slider',
      min: 10,
      max: 75,
      step: 5,
      unit: '%',
      visibleWhen: (p) => p.pixelDissolve && p.pixelDissolve !== 'none',
    },

    // --- Semantic Colors ---
    { key: 'fillColor', label: '主体主色', type: 'color', colorRole: 'primary' },
    {
      key: 'accentColor',
      label: '副色 / 核心点缀 / 渐变尾色',
      type: 'color',
      colorRole: 'secondary',
    },
    {
      key: 'highlightColor',
      label: '高光提亮色',
      type: 'color',
      colorRole: 'highlight',
      visibleWhen: (p) => p.sourceMode !== 'image',
    },
    {
      key: 'outlineColor',
      label: '外描边深墨色',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => p.outlineMode !== 'none',
    },
    {
      key: 'shadowColor',
      label: '错位硬投影色',
      type: 'color',
      colorRole: 'shadow',
      visibleWhen: (p) => p.dropShadow,
    },

    // --- Interactive Brush ---
    {
      key: 'brushMode',
      label: '画布手绘画笔',
      type: 'segmented',
      options: [
        { label: '主色笔', value: 'paint' },
        { label: '点缀色', value: 'accent' },
        { label: '点高光', value: 'highlight' },
        { label: '橡皮擦', value: 'erase' },
      ],
      skipRandomize: true,
    },
    { key: 'mirrorDraw', label: '左右对称手绘辅助', type: 'boolean', skipRandomize: true },
    { key: 'showGuideGrid', label: '显示辅助像素网格（不导出）', type: 'boolean', skipRandomize: true },
  ],
  defaultParams: {
    sourceMode: 'procedural',
    spriteArchetype: 'guardian',
    complexity: 55,
    seed: 2026,
    paramShape: 'planet',
    paramPoints: 5,
    paramPinch: 0.36,
    paramRotate: -18,
    paramHollow: false,
    imgColorMode: 'pico8',
    imgBgMode: 'autoAlpha',
    lumThreshold: 0.88,
    colorLevels: 4,
    ditherStrength: 0.45,
    template: 'cat',
    gridSize: 24,
    rotSteps: 0,
    flipX: false,
    flipY: false,
    outlineMode: '8dir',
    shadingMode: 'retro3d',
    pixelShape: 'square',
    pixelGap: 0,
    pixelRadius: 24,
    dropShadow: true,
    shadowOffset: 1,
    pixelDissolve: 'none',
    dissolveStart: 35,
    fillColor: '#fb7185',
    accentColor: '#38bdf8',
    highlightColor: '#ffffff',
    outlineColor: '#241232',
    shadowColor: '#09090b',
    brushMode: 'paint',
    mirrorDraw: true,
    showGuideGrid: false,
  },
  presets: [
    {
      name: '程序化机甲守护灵 (每次种子全新)',
      params: {
        sourceMode: 'procedural',
        spriteArchetype: 'guardian',
        complexity: 55,
        seed: 2026,
        gridSize: 24,
        outlineMode: '8dir',
        shadingMode: 'retro3d',
        pixelShape: 'square',
        pixelGap: 0,
        dropShadow: true,
        fillColor: '#f4f4f5',
        accentColor: '#38bdf8',
        highlightColor: '#ffffff',
        outlineColor: '#18181b',
      },
    },
    {
      name: 'Y2K 千禧像素土星环 (参数化几何)',
      params: {
        sourceMode: 'parametric',
        paramShape: 'planet',
        paramRotate: -22,
        gridSize: 28,
        outlineMode: '8dir',
        shadingMode: 'ditherGrad',
        pixelShape: 'square',
        pixelGap: 0,
        dropShadow: true,
        fillColor: '#c084fc',
        accentColor: '#38bdf8',
        highlightColor: '#ffffff',
        outlineColor: '#1e1b4b',
      },
    },
    {
      name: 'Bayer 抖动网点参数星芒',
      params: {
        sourceMode: 'parametric',
        paramShape: 'star',
        paramPoints: 4,
        paramPinch: 0.26,
        paramRotate: 15,
        paramHollow: false,
        gridSize: 32,
        outlineMode: '8dir',
        shadingMode: 'ditherGrad',
        pixelShape: 'square',
        pixelGap: 0,
        dropShadow: true,
        fillColor: '#f43f5e',
        accentColor: '#facc15',
        highlightColor: '#ffffff',
        outlineColor: '#261024',
      },
    },
    {
      name: 'Q萌史莱姆像素灵宠',
      params: {
        sourceMode: 'procedural',
        spriteArchetype: 'chibiPet',
        complexity: 60,
        seed: 808,
        gridSize: 20,
        outlineMode: '8dir',
        shadingMode: 'retro3d',
        pixelShape: 'rounded',
        pixelRadius: 26,
        pixelGap: 1,
        dropShadow: true,
        fillColor: '#60a5fa',
        accentColor: '#1e1b4b',
        highlightColor: '#ffffff',
        outlineColor: '#1e1b4b',
      },
    },
    {
      name: '甜酷痛车像素猫猫贴纸',
      params: {
        sourceMode: 'template',
        template: 'cat',
        gridSize: 32,
        outlineMode: '8dir',
        shadingMode: 'retro3d',
        pixelShape: 'square',
        pixelGap: 0,
        dropShadow: true,
        fillColor: '#fb7185',
        accentColor: '#fde047',
        highlightColor: '#ffffff',
        outlineColor: '#2e1065',
      },
    },
    {
      name: '传图真彩 / PICO-8 抖动像素化',
      params: {
        sourceMode: 'image',
        imgColorMode: 'pico8',
        imgBgMode: 'autoAlpha',
        ditherStrength: 0.45,
        gridSize: 36,
        outlineMode: '8dir',
        pixelShape: 'square',
        pixelGap: 0,
        dropShadow: true,
        pixelDissolve: 'none',
        outlineColor: '#09090b',
      },
    },
    {
      name: '像素星尘颗粒渐隐 (Bayer 抖动消散)',
      params: {
        sourceMode: 'parametric',
        paramShape: 'star',
        paramPoints: 5,
        paramPinch: 0.42,
        paramRotate: -12,
        gridSize: 36,
        outlineMode: '4dir',
        shadingMode: 'ditherGrad',
        pixelShape: 'square',
        pixelGap: 1,
        dropShadow: false,
        pixelDissolve: 'down',
        dissolveStart: 25,
        fillColor: '#38bdf8',
        accentColor: '#c084fc',
        highlightColor: '#ffffff',
        outlineColor: '#1e1b4b',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const N = clamp(Math.round(p.gridSize), 8, 64);
    const { cell, ox, oy, drawSpan } = getLayoutMetrics(N);

    const state = (ctx.interactiveState || {}) as PixelInteractiveState;
    const sig = getSignature(p);
    const sameSig = state.templateSignature === sig;

    const pad = 2;
    const M = N + pad * 2;
    const extOx = ox - pad * cell;
    const extOy = oy - pad * cell;

    // Direct per-pixel hex color table for full-color image mode (or null if empty)
    const directBodyHex: (string | null)[][] = Array.from({ length: N }, () =>
      Array<string | null>(N).fill(null)
    );
    let grid: CellVal[][] = Array.from({ length: N }, () => Array<CellVal>(N).fill(0));

    const isDirectColorImageMode = p.sourceMode === 'image' && p.imgBgMode !== 'silhouette';

    if (p.sourceMode === 'image') {
      const img = ctx.images.pixelImage;
      const ditherAmt = p.ditherStrength ?? 0.4;
      const levels = Math.max(2, Math.round(p.colorLevels ?? 4));

      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          const bayer = BAYER_4X4[r & 3][c & 3];

          if (!img) {
            // Inspiring built-in synthwave pixel badge when user hasn't uploaded an image yet
            const demoHex = buildBuiltinColorLandscapePixelColor(r, c, N, bayer, ditherAmt);
            if (demoHex) {
              directBodyHex[r][c] = demoHex;
              grid[r][c] = 1;
            }
            continue;
          }

          const s = sampleImageCell(img, c, r, N);
          if (s.alpha < 0.22) continue;
          if (p.imgBgMode === 'cutLight' && s.lum > p.lumThreshold) continue;
          if (p.imgBgMode === 'cutDark' && s.lum < 1 - p.lumThreshold) continue;

          if (p.imgBgMode === 'silhouette') {
            // Ordered dithered 1-bit / 2-tone silhouette extraction (fixes old s.alpha > 0.8 solid block bug!)
            const effLum = s.lum + bayer * ditherAmt * 0.45;
            if (effLum <= p.lumThreshold) {
              grid[r][c] = effLum < p.lumThreshold * 0.45 ? 1 : 3;
            }
            continue;
          }

          // Apply Bayer ordered dithering in RGB space before palette quantization!
          const spread = ditherAmt * 56;
          const dr = clamp(s.r + bayer * spread, 0, 255);
          const dg = clamp(s.g + bayer * spread, 0, 255);
          const db = clamp(s.b + bayer * spread, 0, 255);

          let hex: string;
          if (p.imgColorMode === 'duotone') {
            const lumD = clamp(s.lum + bayer * ditherAmt * 0.5, 0, 1);
            const q = Math.round(lumD * 3) / 3;
            hex = lerpColor(hueShiftedShadow(p.fillColor, 0.35), p.accentColor || '#ffffff', q);
          } else if (RETRO_PALETTES[p.imgColorMode]) {
            hex = nearestPaletteColor(dr, dg, db, RETRO_PALETTES[p.imgColorMode]);
          } else {
            // True-color quantized pixel art
            const step = 255 / (levels - 1);
            const qr = Math.round(dr / step) * step;
            const qg = Math.round(dg / step) * step;
            const qb = Math.round(db / step) * step;
            hex = rgbToHex(qr, qg, qb);
          }

          directBodyHex[r][c] = hex;
          grid[r][c] = 1;
        }
      }
    } else if (p.sourceMode === 'procedural') {
      grid = generateProceduralSpriteGrid(
        p.spriteArchetype || 'guardian',
        N,
        p.seed ?? 2026,
        p.complexity ?? 55
      );
    } else if (p.sourceMode === 'parametric') {
      grid = generateParametricPixelGrid(p, N);
    } else {
      grid = parseTemplateToGrid(
        p.template,
        N,
        p.rotSteps,
        Boolean(p.flipX),
        Boolean(p.flipY)
      );
    }

    // Apply user interactive brush overrides on top of ANY engine!
    if (sameSig && state.overrides) {
      for (const [k, val] of Object.entries(state.overrides)) {
        const [rs, cs] = k.split(',');
        const r = Number(rs);
        const c = Number(cs);
        if (r >= 0 && r < N && c >= 0 && c < N) {
          grid[r][c] = val;
          if (isDirectColorImageMode) {
            directBodyHex[r][c] =
              val === 0
                ? null
                : val === 2
                  ? p.highlightColor || '#ffffff'
                  : val === 3
                    ? p.accentColor
                    : p.fillColor;
          }
        }
      }
    }

    // Optional 8-bit Bayer 4×4 pixel particle dissolve!
    if (p.pixelDissolve && p.pixelDissolve !== 'none') {
      const startFrac = clamp((p.dissolveStart ?? 35) / 100, 0.05, 0.85);
      const span = Math.max(0.12, 1 - startFrac);
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) {
          if (grid[r][c] === 0) continue;
          const nx = N > 1 ? c / (N - 1) : 0.5;
          const ny = N > 1 ? r / (N - 1) : 0.5;
          let prog = 0;
          if (p.pixelDissolve === 'down') prog = ny;
          else if (p.pixelDissolve === 'up') prog = 1 - ny;
          else prog = Math.hypot(nx - 0.5, ny - 0.5) * 1.48;

          if (prog > startFrac) {
            const t = clamp((prog - startFrac) / span, 0, 1);
            const keepProb = 1 - t * 0.96;
            const bayer01 = BAYER_4X4[r & 3][c & 3] + 0.5; // 0.03125 .. 0.96875
            if (bayer01 > keepProb) {
              grid[r][c] = 0;
              directBodyHex[r][c] = null;
            }
          }
        }
      }
    }

    const bodyAt = (mr: number, mc: number): CellVal => {
      const r = mr - pad;
      const c = mc - pad;
      if (r < 0 || r >= N || c < 0 || c >= N) return 0;
      return grid[r][c];
    };

    // 2. Compute Outline Layer on M×M grid
    const isOutline: boolean[][] = Array.from({ length: M }, () => Array(M).fill(false));
    if (p.outlineMode !== 'none') {
      const dirs =
        p.outlineMode === '8dir'
          ? [
              [-1, 0], [1, 0], [0, -1], [0, 1],
              [-1, -1], [-1, 1], [1, -1], [1, 1],
            ]
          : [
              [-1, 0], [1, 0], [0, -1], [0, 1],
            ];

      for (let mr = 0; mr < M; mr++) {
        for (let mc = 0; mc < M; mc++) {
          if (bodyAt(mr, mc) !== 0) continue;
          for (const [dr, dc] of dirs) {
            if (bodyAt(mr + dr, mc + dc) !== 0) {
              isOutline[mr][mc] = true;
              break;
            }
          }
        }
      }
    }

    const isOccupied = (mr: number, mc: number) =>
      mr >= 0 && mr < M && mc >= 0 && mc < M && (bodyAt(mr, mc) !== 0 || isOutline[mr][mc]);

    // 3. Resolve final color string per cell using Illustration Hue-Shifted Shading!
    const colorGrid: (string | null)[][] = Array.from({ length: M }, () => Array(M).fill(null));
    const opacityGrid: number[][] = Array.from({ length: M }, () => Array(M).fill(1));

    if (p.dropShadow) {
      const off = Math.max(1, Math.round(p.shadowOffset));
      for (let mr = 0; mr < M; mr++) {
        for (let mc = 0; mc < M; mc++) {
          if (isOccupied(mr - off, mc - off)) {
            colorGrid[mr][mc] = p.shadowColor;
            opacityGrid[mr][mc] = 0.42;
          }
        }
      }
    }

    // Hue-shifted cool shadow instead of muddy black lerp!
    const bodyShade = hueShiftedShadow(p.fillColor, 0.34);
    const bodyRimLight = hueShiftedHighlight(p.fillColor, 0.58);
    const accentCol = p.accentColor || '#38bdf8';
    const accentShade = hueShiftedShadow(accentCol, 0.32);

    for (let mr = 0; mr < M; mr++) {
      for (let mc = 0; mc < M; mc++) {
        if (isOutline[mr][mc]) {
          colorGrid[mr][mc] = p.outlineColor;
          opacityGrid[mr][mc] = 1;
          continue;
        }
        const bv = bodyAt(mr, mc);
        if (bv === 0) continue;

        opacityGrid[mr][mc] = 1;
        const r = mr - pad;
        const c = mc - pad;

        if (isDirectColorImageMode && directBodyHex[r]?.[c]) {
          colorGrid[mr][mc] = directBodyHex[r][c];
          continue;
        }

        if (bv === 2) {
          colorGrid[mr][mc] = p.highlightColor || '#ffffff';
          continue;
        }

        const baseHue = bv === 3 ? accentCol : p.fillColor;
        const darkHue = bv === 3 ? accentShade : bodyShade;

        if (p.shadingMode === 'glossy') {
          colorGrid[mr][mc] = baseHue;
        } else if (p.shadingMode === 'vGrad') {
          const rNorm = clamp(r / Math.max(1, N - 1), 0, 1);
          const stepped = Math.round(rNorm * 5) / 5;
          colorGrid[mr][mc] = bv === 3 ? accentCol : lerpColor(p.fillColor, accentCol, stepped);
        } else if (p.shadingMode === 'ditherGrad') {
          // Authentic 90s Bayer 4x4 ordered dither gradient!
          const rNorm = clamp((r * 0.75 + c * 0.25) / Math.max(1, N - 1), 0, 1);
          const bayer = BAYER_4X4[r & 3][c & 3];
          const band = clamp(Math.round((rNorm + bayer * 0.38) * 3) / 3, 0, 1);
          colorGrid[mr][mc] =
            bv === 3
              ? band < 0.4
                ? p.highlightColor || '#ffffff'
                : accentCol
              : lerpColor(p.fillColor, accentCol, band);
        } else {
          // retro3d: Top-left luminous bevel + bottom-right hue-shifted cool shadow
          const topEmpty = bodyAt(mr - 1, mc) === 0;
          const leftEmpty = bodyAt(mr, mc - 1) === 0;
          const bottomEmpty = bodyAt(mr + 1, mc) === 0;
          const rightEmpty = bodyAt(mr, mc + 1) === 0;

          if ((bottomEmpty || rightEmpty) && !(topEmpty && leftEmpty)) {
            colorGrid[mr][mc] = darkHue;
          } else if (topEmpty && leftEmpty) {
            colorGrid[mr][mc] = bv === 3 ? p.highlightColor || '#ffffff' : bodyRimLight;
          } else {
            colorGrid[mr][mc] = baseHue;
          }
        }
      }
    }

    // 4. Emit crisp vector primitives (RLE run-length merged when square + zero gap!)
    const gap = p.pixelGap;
    if (p.pixelShape === 'square' && gap <= 0.05) {
      for (let mr = 0; mr < M; mr++) {
        let mc = 0;
        while (mc < M) {
          const colColor = colorGrid[mr][mc];
          const colOp = opacityGrid[mr][mc];
          if (!colColor) {
            mc++;
            continue;
          }
          let endMc = mc + 1;
          while (
            endMc < M &&
            colorGrid[mr][endMc] === colColor &&
            opacityGrid[mr][endMc] === colOp
          ) {
            endMc++;
          }
          const x = extOx + mc * cell;
          const y = extOy + mr * cell;
          const w = (endMc - mc) * cell;
          scene.rect(x, y, w, cell, 0, {
            fill: colColor,
            fillOpacity: colOp,
          });
          mc = endMc;
        }
      }
    } else {
      const inner = Math.max(2, cell - gap);
      const inset = (cell - inner) / 2;
      for (let mr = 0; mr < M; mr++) {
        for (let mc = 0; mc < M; mc++) {
          const colColor = colorGrid[mr][mc];
          if (!colColor) continue;
          const colOp = opacityGrid[mr][mc];
          const x = extOx + mc * cell + inset;
          const y = extOy + mr * cell + inset;
          const cx = x + inner / 2;
          const cy = y + inner / 2;

          if (p.pixelShape === 'square') {
            scene.rect(x, y, inner, inner, 0, { fill: colColor, fillOpacity: colOp });
          } else if (p.pixelShape === 'rounded') {
            const rx = inner * (p.pixelRadius / 100);
            scene.rect(x, y, inner, inner, rx, { fill: colColor, fillOpacity: colOp });
          } else if (p.pixelShape === 'circle') {
            scene.circle(cx, cy, inner / 2, { fill: colColor, fillOpacity: colOp });
          } else if (p.pixelShape === 'bead') {
            scene.circle(cx, cy, inner * 0.39, {
              stroke: colColor,
              strokeWidth: Math.max(1.8, inner * 0.22),
              strokeOpacity: colOp,
            });
          } else {
            scene.path(fourPointStarPath(cx, cy, inner / 2, inner / 2, 0.5), {
              fill: colColor,
              fillOpacity: colOp,
            });
          }
        }
      }
    }

    if (p.showGuideGrid) {
      for (let i = 0; i <= N; i++) {
        scene.line(ox + i * cell, oy, ox + i * cell, oy + drawSpan, {
          stroke: '#71717a',
          strokeWidth: 1,
          strokeOpacity: 0.28,
          guideOnly: true,
        });
        scene.line(ox, oy + i * cell, ox + drawSpan, oy + i * cell, {
          stroke: '#71717a',
          strokeWidth: 1,
          strokeOpacity: 0.28,
          guideOnly: true,
        });
      }
    }

    return scene;
  },
};

setParamGroups(pixelIconGenerator, {
  sourceMode: '生成',
  spriteArchetype: '生成',
  complexity: '生成',
  seed: '生成',
  paramShape: '生成',
  paramPoints: '生成',
  paramPinch: '生成',
  paramRotate: '生成',
  paramHollow: '生成',
  template: '生成',
  rotSteps: '生成',
  flipX: '生成',
  flipY: '生成',
  pixelImage: '传图',
  imgColorMode: '传图',
  imgBgMode: '传图',
  lumThreshold: '传图',
  colorLevels: '传图',
  ditherStrength: '传图',
  gridSize: '颗粒',
  outlineMode: '颗粒',
  shadingMode: '颗粒',
  pixelShape: '颗粒',
  pixelGap: '颗粒',
  pixelRadius: '颗粒',
  dropShadow: '颗粒',
  shadowOffset: '颗粒',
  pixelDissolve: '颗粒',
  dissolveStart: '颗粒',
  fillColor: '配色',
  accentColor: '配色',
  highlightColor: '配色',
  outlineColor: '配色',
  shadowColor: '配色',
  brushMode: '手绘',
  mirrorDraw: '手绘',
  showGuideGrid: '手绘',
});
