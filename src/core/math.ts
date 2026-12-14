/**
 * Deterministic PRNG (Mulberry32) + 2D Simplex/Value Fractal Noise + Geometry Helpers
 */
export function createRng(seed: number): () => number {
  let s = (Math.floor(seed) || 1) >>> 0;
  return function () {
    s += 0x6d2b79f5;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function fmt(n: number, digits = 2): string {
  const f = Number(n.toFixed(digits));
  return Object.is(f, -0) ? '0' : String(f);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [r || 0, g || 0, b || 0];
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [isNaN(r) ? 255 : r, isNaN(g) ? 255 : g, isNaN(b) ? 255 : b];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (c: number) => clamp(Math.round(c), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function lerpColor(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const k = clamp(t, 0, 1);
  return rgbToHex(lerp(r1, r2, k), lerp(g1, g2, k), lerp(b1, b2, k));
}

/**
 * SVG circular arc path helper (angles in degrees, 0 deg = right/+X, clockwise)
 */
export function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  sweepDeg: number
): string {
  if (r <= 0.01 || Math.abs(sweepDeg) <= 0.01) return '';
  if (Math.abs(sweepDeg) >= 359.99) {
    return [
      `M ${fmt(cx - r)} ${fmt(cy)}`,
      `A ${fmt(r)} ${fmt(r)} 0 1 1 ${fmt(cx + r)} ${fmt(cy)}`,
      `A ${fmt(r)} ${fmt(r)} 0 1 1 ${fmt(cx - r)} ${fmt(cy)}`,
      'Z',
    ].join(' ');
  }
  const startRad = startDeg * DEG2RAD;
  const endRad = (startDeg + sweepDeg) * DEG2RAD;
  const x1 = cx + r * Math.cos(startRad);
  const y1 = cy + r * Math.sin(startRad);
  const x2 = cx + r * Math.cos(endRad);
  const y2 = cy + r * Math.sin(endRad);
  const largeArc = Math.abs(sweepDeg) > 180 ? 1 : 0;
  const sweepFlag = sweepDeg >= 0 ? 1 : 0;
  return `M ${fmt(x1)} ${fmt(y1)} A ${fmt(r)} ${fmt(r)} 0 ${largeArc} ${sweepFlag} ${fmt(x2)} ${fmt(y2)}`;
}

/**
 * Regular polygon or rounded polygon path
 */
export function regularPolygonPath(
  cx: number,
  cy: number,
  r: number,
  sides: number,
  rotationDeg = -90,
  cornerRadius = 0
): string {
  const n = Math.max(3, Math.floor(sides));
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (rotationDeg + (360 / n) * i) * DEG2RAD;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return roundedPolygonFromPoints(pts, cornerRadius, true);
}

export function roundedPolygonFromPoints(
  pts: [number, number][],
  cornerRadius: number,
  closed = true
): string {
  if (pts.length < 2) return '';
  if (cornerRadius <= 0.1 || pts.length < 3) {
    const head = `M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`;
    const tail = pts
      .slice(1)
      .map((p) => `L ${fmt(p[0])} ${fmt(p[1])}`)
      .join(' ');
    return closed ? `${head} ${tail} Z` : `${head} ${tail}`;
  }

  const parts: string[] = [];
  const count = pts.length;
  for (let i = 0; i < count; i++) {
    if (!closed && (i === 0 || i === count - 1)) {
      if (i === 0) parts.push(`M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`);
      else parts.push(`L ${fmt(pts[i][0])} ${fmt(pts[i][1])}`);
      continue;
    }
    const prev = pts[(i - 1 + count) % count];
    const curr = pts[i];
    const next = pts[(i + 1) % count];

    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y);
    const len2 = Math.hypot(v2x, v2y);
    const d = Math.min(cornerRadius, len1 * 0.45, len2 * 0.45);

    const p1x = curr[0] + (v1x / (len1 || 1)) * d;
    const p1y = curr[1] + (v1y / (len1 || 1)) * d;
    const p2x = curr[0] + (v2x / (len2 || 1)) * d;
    const p2y = curr[1] + (v2y / (len2 || 1)) * d;

    if (i === 0) {
      parts.push(`M ${fmt(p1x)} ${fmt(p1y)}`);
    } else {
      parts.push(`L ${fmt(p1x)} ${fmt(p1y)}`);
    }
    parts.push(`Q ${fmt(curr[0])} ${fmt(curr[1])} ${fmt(p2x)} ${fmt(p2y)}`);
  }
  if (closed) parts.push('Z');
  return parts.join(' ');
}

/**
 * 4-point Y2K sparkle / star path centered at (cx, cy)
 */
export function fourPointStarPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  pinch = 0.18
): string {
  const ix = rx * pinch;
  const iy = ry * pinch;
  return [
    `M ${fmt(cx)} ${fmt(cy - ry)}`,
    `Q ${fmt(cx + ix)} ${fmt(cy - iy)} ${fmt(cx + rx)} ${fmt(cy)}`,
    `Q ${fmt(cx + ix)} ${fmt(cy + iy)} ${fmt(cx)} ${fmt(cy + ry)}`,
    `Q ${fmt(cx - ix)} ${fmt(cy + iy)} ${fmt(cx - rx)} ${fmt(cy)}`,
    `Q ${fmt(cx - ix)} ${fmt(cy - iy)} ${fmt(cx)} ${fmt(cy - ry)}`,
    'Z',
  ].join(' ');
}

/**
 * Fast 2D Gradient Noise + FBM for organic contours & procedural modulation
 */
export function createNoise2D(seed: number) {
  const rng = createRng(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  const grads: [number, number][] = [
    [1, 1], [-1, 1], [1, -1], [-1, -1],
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];

  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

  function noise(x: number, y: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf);
    const v = fade(yf);

    const g00 = grads[perm[X + perm[Y]] & 7];
    const g10 = grads[perm[X + 1 + perm[Y]] & 7];
    const g01 = grads[perm[X + perm[Y + 1]] & 7];
    const g11 = grads[perm[X + 1 + perm[Y + 1]] & 7];

    const n00 = g00[0] * xf + g00[1] * yf;
    const n10 = g10[0] * (xf - 1) + g10[1] * yf;
    const n01 = g01[0] * xf + g01[1] * (yf - 1);
    const n11 = g11[0] * (xf - 1) + g11[1] * (yf - 1);

    const nx0 = lerp(n00, n10, u);
    const nx1 = lerp(n01, n11, u);
    return lerp(nx0, nx1, v); // approx [-0.7, 0.7]
  }

  function fbm(
    x: number,
    y: number,
    octaves = 4,
    roughness = 0.5,
    lacunarity = 2.0
  ): number {
    let total = 0;
    let amp = 1;
    let freq = 1;
    let maxAmp = 0;
    for (let i = 0; i < octaves; i++) {
      total += noise(x * freq, y * freq) * amp;
      maxAmp += amp;
      amp *= roughness;
      freq *= lacunarity;
    }
    return clamp((total / (maxAmp || 1)) * 0.85 + 0.5, 0, 1);
  }

  return { noise, fbm };
}

export function starPath(cx: number, cy: number, r: number, ir: number, n: number, rotDeg = -90): string {
  const cmds: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? r : ir;
    const a = (rotDeg + (180 / n) * i) * DEG2RAD;
    cmds.push(`${i === 0 ? 'M' : 'L'} ${fmt(cx + rad * Math.cos(a))} ${fmt(cy + rad * Math.sin(a))}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}
