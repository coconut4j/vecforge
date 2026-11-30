import { clamp, DEG2RAD, fmt } from './math';

export type Pt = [number, number];

export interface GlyphStroke {
  pts: Pt[];
  closed?: boolean;
  /** Optional hint whether to emit gloss highlight on this stroke */
  gloss?: boolean;
}

export interface VectorGlyphDef {
  width: number;
  strokes: GlyphStroke[];
}

/** Sample an elliptical arc (angles in degrees, 0 = right, 90 = down) */
function arcPts(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  steps = 20
): Pt[] {
  const res: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const deg = startDeg + ((endDeg - startDeg) * i) / steps;
    const rad = deg * DEG2RAD;
    res.push([cx + rx * Math.cos(rad), cy + ry * Math.sin(rad)]);
  }
  return res;
}

/** Closed stadium / ellipse loop wound clockwise */
function stadiumLoop(cx: number, cy: number, rx: number, ry: number, steps = 32): Pt[] {
  const res: Pt[] = [];
  for (let i = 0; i < steps; i++) {
    const rad = ((360 * i) / steps) * DEG2RAD;
    res.push([cx + rx * Math.cos(rad), cy + ry * Math.sin(rad)]);
  }
  return res;
}

/** Closed D-bowl loop from xLeft to xRight (semicircle on right) */
function dBowlLoop(xLeft: number, yTop: number, yBot: number, xRight: number): Pt[] {
  const cy = (yTop + yBot) / 2;
  const ry = (yBot - yTop) / 2;
  const flatRight = Math.max(xLeft + 2, xRight - ry);
  const arc = arcPts(flatRight, cy, ry, ry, -90, 90, 18);
  return [[xLeft, yTop], ...arc, [xLeft, yBot]];
}

/**
 * Complete parametric glyph library in [0..width] x [0..100] em-space
 * Designed for plump stroke radii up to r=15 while preserving crisp counter-holes.
 */
const GLYPH_MAP: Record<string, VectorGlyphDef> = {
  // === DIGITS 0 - 9 ===
  '0': {
    width: 68,
    strokes: [
      {
        closed: true,
        pts: [
          ...arcPts(34, 28, 28, 28, 180, 360, 14),
          ...arcPts(34, 72, 28, 28, 0, 180, 14),
        ],
      },
    ],
  },
  '1': {
    width: 44,
    strokes: [
      { pts: [[4, 22], [24, 2]] },
      { pts: [[24, 2], [24, 98]] },
      { pts: [[6, 98], [42, 98]], gloss: false },
    ],
  },
  '2': {
    width: 66,
    strokes: [
      {
        pts: [
          ...arcPts(33, 28, 27, 26, 195, 398, 18),
          [6, 98],
          [62, 98],
        ],
      },
    ],
  },
  '3': {
    width: 66,
    strokes: [
      { pts: [...arcPts(32, 25, 26, 23, 195, 450, 18), [24, 48]] },
      { pts: [[24, 48], ...arcPts(33, 74, 28, 25, -90, 162, 18)] },
    ],
  },
  '4': {
    width: 70,
    strokes: [
      { pts: [[48, 4], [6, 68], [66, 68]] },
      { pts: [[48, 4], [48, 98]] },
    ],
  },
  '5': {
    width: 66,
    strokes: [
      { pts: [[58, 4], [10, 4], [8, 46]] },
      { pts: [[8, 46], ...arcPts(33, 71, 28, 27, -118, 158, 20)] },
    ],
  },
  '6': {
    width: 68,
    strokes: [
      { closed: true, pts: stadiumLoop(34, 71, 28, 27, 28) },
      { pts: [...arcPts(38, 48, 32, 46, -55, -180, 16), [6, 71]] },
    ],
  },
  '7': {
    width: 64,
    strokes: [
      { pts: [[6, 4], [60, 4]] },
      { pts: [[60, 4], [24, 98]] },
    ],
  },
  '8': {
    width: 68,
    strokes: [
      { closed: true, pts: stadiumLoop(34, 25, 25, 23, 26) },
      { closed: true, pts: stadiumLoop(34, 74, 29, 25, 28) },
    ],
  },
  '9': {
    width: 68,
    strokes: [
      { closed: true, pts: stadiumLoop(34, 29, 28, 27, 28) },
      { pts: [[62, 29], ...arcPts(30, 52, 32, 46, 0, 125, 16)] },
    ],
  },

  // === LETTERS A - Z ===
  A: {
    width: 74,
    strokes: [
      { pts: [[6, 98], [37, 2]] },
      { pts: [[37, 2], [68, 98]] },
      { pts: [[17, 66], [57, 66]], gloss: false },
    ],
  },
  B: {
    width: 68,
    strokes: [
      { closed: true, pts: dBowlLoop(8, 2, 49, 60) },
      { closed: true, pts: dBowlLoop(8, 49, 98, 64) },
    ],
  },
  C: {
    width: 68,
    strokes: [{ pts: arcPts(37, 50, 30, 47, -45, -315, 28) }],
  },
  D: {
    width: 70,
    strokes: [{ closed: true, pts: dBowlLoop(8, 2, 98, 64) }],
  },
  E: {
    width: 62,
    strokes: [
      { pts: [[56, 4], [8, 4], [8, 96], [56, 96]] },
      { pts: [[8, 50], [46, 50]], gloss: false },
    ],
  },
  F: {
    width: 60,
    strokes: [
      { pts: [[56, 4], [8, 4], [8, 98]] },
      { pts: [[8, 50], [46, 50]], gloss: false },
    ],
  },
  G: {
    width: 72,
    strokes: [
      { pts: [...arcPts(38, 50, 31, 47, -42, -330, 28), [69, 54], [40, 54]] },
    ],
  },
  H: {
    width: 68,
    strokes: [
      { pts: [[8, 2], [8, 98]] },
      { pts: [[60, 2], [60, 98]] },
      { pts: [[8, 50], [60, 50]], gloss: false },
    ],
  },
  I: {
    width: 34,
    strokes: [{ pts: [[17, 2], [17, 98]] }],
  },
  J: {
    width: 60,
    strokes: [
      { pts: [[50, 2], [50, 68], ...arcPts(28, 68, 22, 29, 0, 165, 16)] },
    ],
  },
  K: {
    width: 68,
    strokes: [
      { pts: [[8, 2], [8, 98]] },
      { pts: [[60, 4], [12, 52]] },
      { pts: [[24, 40], [62, 98]] },
    ],
  },
  L: {
    width: 58,
    strokes: [{ pts: [[8, 2], [8, 96], [54, 96]] }],
  },
  M: {
    width: 86,
    strokes: [
      { pts: [[8, 98], [8, 4]] },
      { pts: [[8, 4], [43, 62]] },
      { pts: [[43, 62], [78, 4]] },
      { pts: [[78, 4], [78, 98]] },
    ],
  },
  N: {
    width: 70,
    strokes: [
      { pts: [[8, 98], [8, 4]] },
      { pts: [[8, 4], [62, 96]] },
      { pts: [[62, 96], [62, 2]] },
    ],
  },
  O: {
    width: 72,
    strokes: [
      {
        closed: true,
        pts: [
          ...arcPts(36, 30, 29, 28, 180, 360, 14),
          ...arcPts(36, 70, 29, 28, 0, 180, 14),
        ],
      },
    ],
  },
  P: {
    width: 66,
    strokes: [
      { pts: [[8, 2], [8, 98]] },
      { closed: true, pts: dBowlLoop(8, 2, 54, 60) },
    ],
  },
  Q: {
    width: 74,
    strokes: [
      {
        closed: true,
        pts: [
          ...arcPts(36, 30, 29, 28, 180, 360, 14),
          ...arcPts(36, 68, 29, 28, 0, 180, 14),
        ],
      },
      { pts: [[44, 72], [68, 98]] },
    ],
  },
  R: {
    width: 68,
    strokes: [
      { pts: [[8, 2], [8, 98]] },
      { closed: true, pts: dBowlLoop(8, 2, 52, 60) },
      { pts: [[34, 52], [62, 98]] },
    ],
  },
  S: {
    width: 66,
    strokes: [
      {
        pts: [
          ...arcPts(34, 26, 26, 23, -25, -262, 18),
          ...arcPts(32, 73, 27, 24, -82, 158, 18),
        ],
      },
    ],
  },
  T: {
    width: 66,
    strokes: [
      { pts: [[4, 4], [62, 4]] },
      { pts: [[33, 4], [33, 98]] },
    ],
  },
  U: {
    width: 68,
    strokes: [
      {
        pts: [
          [8, 2],
          [8, 66],
          ...arcPts(34, 66, 26, 31, 180, 0, 18),
          [60, 2],
        ],
      },
    ],
  },
  V: {
    width: 70,
    strokes: [
      { pts: [[6, 2], [35, 98]] },
      { pts: [[64, 2], [35, 98]] },
    ],
  },
  W: {
    width: 90,
    strokes: [
      { pts: [[6, 2], [24, 98]] },
      { pts: [[24, 98], [45, 34]] },
      { pts: [[45, 34], [66, 98]] },
      { pts: [[66, 98], [84, 2]] },
    ],
  },
  X: {
    width: 68,
    strokes: [
      { pts: [[8, 4], [60, 96]] },
      { pts: [[60, 4], [8, 96]] },
    ],
  },
  Y: {
    width: 68,
    strokes: [
      { pts: [[6, 4], [34, 52]] },
      { pts: [[62, 4], [34, 52]] },
      { pts: [[34, 52], [34, 98]] },
    ],
  },
  Z: {
    width: 66,
    strokes: [
      { pts: [[8, 4], [58, 4]] },
      { pts: [[58, 4], [8, 96]] },
      { pts: [[8, 96], [58, 96]] },
    ],
  },

  // === SYMBOLS & PUNCTUATION ===
  '!': {
    width: 30,
    strokes: [
      { pts: [[15, 2], [15, 64]] },
      { pts: [[15, 92], [15, 95]] },
    ],
  },
  '?': {
    width: 62,
    strokes: [
      { pts: [...arcPts(31, 26, 24, 23, 195, 435, 18), [31, 56], [31, 66]] },
      { pts: [[31, 93], [31, 96]] },
    ],
  },
  '&': {
    width: 76,
    strokes: [
      {
        pts: [
          [66, 96],
          [16, 36],
          ...arcPts(32, 22, 18, 19, 150, 395, 14),
          [12, 62],
          ...arcPts(33, 74, 24, 23, 195, 35, 16),
          [68, 56],
        ],
      },
    ],
  },
  '+': {
    width: 58,
    strokes: [
      { pts: [[29, 22], [29, 78]] },
      { pts: [[4, 50], [54, 50]] },
    ],
  },
  '-': {
    width: 48,
    strokes: [{ pts: [[8, 52], [40, 52]] }],
  },
  '.': {
    width: 28,
    strokes: [{ pts: [[14, 90], [14, 94]] }],
  },
  '#': {
    width: 72,
    strokes: [
      { pts: [[24, 6], [18, 94]] },
      { pts: [[54, 6], [48, 94]] },
      { pts: [[6, 36], [66, 36]], gloss: false },
      { pts: [[4, 66], [64, 66]], gloss: false },
    ],
  },
  '*': {
    width: 64,
    strokes: [
      { pts: [[32, 14], [32, 86]] },
      { pts: [[6, 32], [58, 68]] },
      { pts: [[58, 32], [6, 68]] },
    ],
  },
  ' ': {
    width: 38,
    strokes: [],
  },
};

export function getVectorGlyph(ch: string): VectorGlyphDef {
  const upper = ch.toUpperCase();
  if (upper === '★') return GLYPH_MAP['*'];
  return GLYPH_MAP[upper] || GLYPH_MAP['*'];
}

function ensureClockwisePts(pts: Pt[]): Pt[] {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area2 += x1 * y2 - x2 * y1;
  }
  return area2 >= 0 ? pts : [...pts].reverse();
}

/**
 * Splits an open polyline at sharp bends (> 32 deg) so each sub-polyline
 * offsets into a guaranteed simple, non-self-intersecting smooth capsule!
 */
function splitAtSharpCorners(pts: Pt[]): Pt[][] {
  if (pts.length <= 2) return [pts];
  const chunks: Pt[][] = [];
  let cur: Pt[] = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i++) {
    const pPrev = cur[cur.length - 2];
    const pMid = cur[cur.length - 1];
    const pNext = pts[i];
    const v1x = pMid[0] - pPrev[0];
    const v1y = pMid[1] - pPrev[1];
    const v2x = pNext[0] - pMid[0];
    const v2y = pNext[1] - pMid[1];
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 > 0.01 && l2 > 0.01) {
      const cosA = (v1x * v2x + v1y * v2y) / (l1 * l2);
      if (cosA < 0.84) {
        chunks.push(cur);
        cur = [pMid, pNext];
        continue;
      }
    }
    cur.push(pNext);
  }
  chunks.push(cur);
  return chunks;
}

/**
 * Converts a smooth open polyline into a clockwise closed capsule polygon of radius r.
 */
function smoothPolylineToCapsule(pts: Pt[], r: number): Pt[] {
  if (pts.length === 0) return [];
  if (pts.length === 1 || Math.hypot(pts[pts.length - 1][0] - pts[0][0], pts[pts.length - 1][1] - pts[0][1]) < 0.5) {
    return stadiumLoop(pts[0][0], pts[0][1], r, r, 16);
  }

  const n = pts.length;
  const tangents: Pt[] = [];
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      const dx = pts[1][0] - pts[0][0];
      const dy = pts[1][1] - pts[0][1];
      const len = Math.max(0.001, Math.hypot(dx, dy));
      tangents.push([dx / len, dy / len]);
    } else if (i === n - 1) {
      const dx = pts[n - 1][0] - pts[n - 2][0];
      const dy = pts[n - 1][1] - pts[n - 2][1];
      const len = Math.max(0.001, Math.hypot(dx, dy));
      tangents.push([dx / len, dy / len]);
    } else {
      const d1x = pts[i][0] - pts[i - 1][0];
      const d1y = pts[i][1] - pts[i - 1][1];
      const l1 = Math.max(0.001, Math.hypot(d1x, d1y));
      const d2x = pts[i + 1][0] - pts[i][0];
      const d2y = pts[i + 1][1] - pts[i][1];
      const l2 = Math.max(0.001, Math.hypot(d2x, d2y));
      const sx = d1x / l1 + d2x / l2;
      const sy = d1y / l1 + d2y / l2;
      const sl = Math.max(0.001, Math.hypot(sx, sy));
      tangents.push([sx / sl, sy / sl]);
    }
  }

  // Left/top normal (ty, -tx) going forward -> end cap semicircle -> right/bottom normal (-ty, tx) going backward -> start cap semicircle
  const poly: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [tx, ty] = tangents[i];
    poly.push([pts[i][0] + ty * r, pts[i][1] - tx * r]);
  }

  // End cap at pts[n-1] from angle of (ty, -tx) clockwise by +180 deg to (-ty, tx)
  const [etx, ety] = tangents[n - 1];
  const endStartAngle = Math.atan2(-etx, ety);
  const capSteps = 8;
  for (let s = 1; s < capSteps; s++) {
    const a = endStartAngle + (Math.PI * s) / capSteps;
    poly.push([pts[n - 1][0] + Math.cos(a) * r, pts[n - 1][1] + Math.sin(a) * r]);
  }

  for (let i = n - 1; i >= 0; i--) {
    const [tx, ty] = tangents[i];
    poly.push([pts[i][0] - ty * r, pts[i][1] + tx * r]);
  }

  // Start cap at pts[0] from (-ty, tx) clockwise by +180 deg to (ty, -tx)
  const [stx, sty] = tangents[0];
  const startCapAngle = Math.atan2(stx, -sty);
  for (let s = 1; s < capSteps; s++) {
    const a = startCapAngle + (Math.PI * s) / capSteps;
    poly.push([pts[0][0] + Math.cos(a) * r, pts[0][1] + Math.sin(a) * r]);
  }

  return ensureClockwisePts(poly);
}

/**
 * Offsets a closed clockwise loop into an outer clockwise contour (+1 winding)
 * and an optional inner counter-clockwise hole contour (-1 winding).
 */
function closedLoopToRingPolygons(rawPts: Pt[], r: number): Pt[][] {
  if (rawPts.length < 3) return [];
  const pts = ensureClockwisePts(rawPts);
  const n = pts.length;

  // Check bounding box to see if an inner hole fits cleanly
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const outer: Pt[] = [];
  const inner: Pt[] = [];

  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const v1x = curr[0] - prev[0];
    const v1y = curr[1] - prev[1];
    const l1 = Math.max(0.001, Math.hypot(v1x, v1y));
    const n1x = v1y / l1;
    const n1y = -v1x / l1;

    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const l2 = Math.max(0.001, Math.hypot(v2x, v2y));
    const n2x = v2y / l2;
    const n2y = -v2x / l2;

    const bx = n1x + n2x;
    const by = n1y + n2y;
    const bLen = Math.hypot(bx, by);

    if (bLen < 0.1) {
      outer.push([curr[0] + n1x * r, curr[1] + n1y * r]);
      inner.push([curr[0] - n1x * r, curr[1] - n1y * r]);
    } else {
      const ux = bx / bLen;
      const uy = by / bLen;
      const cosHalf = clamp(ux * n1x + uy * n1y, 0.55, 1);
      const miter = r / cosHalf;

      // For sharp outer corners, insert a mini round arc so outer stays plump & round!
      if (cosHalf < 0.85) {
        const a1 = Math.atan2(n1y, n1x);
        let a2 = Math.atan2(n2y, n2x);
        while (a2 < a1) a2 += Math.PI * 2;
        if (a2 - a1 <= Math.PI * 1.1) {
          const steps = 4;
          for (let s = 0; s <= steps; s++) {
            const a = a1 + ((a2 - a1) * s) / steps;
            outer.push([curr[0] + Math.cos(a) * r, curr[1] + Math.sin(a) * r]);
          }
        } else {
          outer.push([curr[0] + ux * r, curr[1] + uy * r]);
        }
      } else {
        outer.push([curr[0] + ux * miter, curr[1] + uy * miter]);
      }

      inner.push([curr[0] - ux * miter, curr[1] - uy * miter]);
    }
  }

  const res: Pt[][] = [ensureClockwisePts(outer)];
  if (maxX - minX > r * 2.25 && maxY - minY > r * 2.25) {
    // Counter-clockwise winding for nonzero hole!
    const ccwInner = [...ensureClockwisePts(inner)].reverse();
    res.push(ccwInner);
  }
  return res;
}

export function polyToPathD(pts: Pt[], closed = true): string {
  if (pts.length === 0) return '';
  const body = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p[0])} ${fmt(p[1])}`).join(' ');
  return closed ? `${body} Z` : body;
}

export interface TransformedGlyphData {
  /** Combined open/closed spine path for round-cap stroke rendering */
  spineD: string;
  /** Individual stroke spine paths */
  strokeDs: string[];
  /** Nonzero-winding closed silhouette polygons (outer CW, holes CCW) for clipPath & 3D extrusion */
  silhouettePolygons: Pt[][];
  /** Combined silhouette path D (nonzero rule) */
  silhouetteD: string;
  /** Specular gloss highlight sub-paths */
  glossD: string;
}

export function buildTransformedGlyph(
  ch: string,
  strokeRadius: number,
  transformPt: (x: number, y: number) => Pt
): TransformedGlyphData {
  const def = getVectorGlyph(ch);
  const strokeDs: string[] = [];
  const silhouettePolygons: Pt[][] = [];
  const glossParts: string[] = [];

  for (const st of def.strokes) {
    const tPts = st.pts.map(([x, y]) => transformPt(x, y));
    if (tPts.length === 0) continue;

    if (st.closed) {
      strokeDs.push(polyToPathD(tPts, true));
      silhouettePolygons.push(...closedLoopToRingPolygons(tPts, strokeRadius));

      if (st.gloss !== false && tPts.length >= 8) {
        // Upper-left 28% arc of closed loop as glossy highlight!
        const subLen = Math.max(3, Math.floor(tPts.length * 0.26));
        const sub = tPts.slice(0, subLen).map(([x, y]) => [
          x - strokeRadius * 0.22,
          y - strokeRadius * 0.22,
        ] as Pt);
        glossParts.push(polyToPathD(sub, false));
      }
    } else {
      strokeDs.push(polyToPathD(tPts, false));
      const smoothChunks = splitAtSharpCorners(tPts);
      for (const chunk of smoothChunks) {
        silhouettePolygons.push(smoothPolylineToCapsule(chunk, strokeRadius));
      }

      if (st.gloss !== false) {
        const subEnd = Math.max(2, Math.ceil(tPts.length * 0.65));
        const sub = tPts.slice(0, subEnd).map(([x, y]) => [
          x - strokeRadius * 0.24,
          y - strokeRadius * 0.24,
        ] as Pt);
        if (sub.length >= 2) {
          glossParts.push(polyToPathD(sub, false));
        }
      }
    }
  }

  return {
    spineD: strokeDs.join(' '),
    strokeDs,
    silhouettePolygons,
    silhouetteD: silhouettePolygons.map((p) => polyToPathD(p, true)).join(' '),
    glossD: glossParts.join(' '),
  };
}

// ============================================================================
// BAUHAUS MODULAR STENCIL GLYPH ENGINE (Geometric Blocks + Arcs + Stencil Gaps)
// ============================================================================

export interface BauhausPiece {
  d: string;
  colorSlot: 0 | 1 | 2;
}

/**
 * Builds modular geometric Bauhaus / Art-Deco stencil pieces in [0..72] x [0..100]
 * transformed via transformPt.
 */
export function buildBauhausGlyphPieces(
  ch: string,
  transformPt: (x: number, y: number) => Pt
): { width: number; pieces: BauhausPiece[] } {
  const upper = ch.toUpperCase();
  if (upper === ' ') return { width: 36, pieces: [] };

  const pieces: BauhausPiece[] = [];
  const addPoly = (pts: Pt[], slot: 0 | 1 | 2) => {
    const tp = pts.map(([x, y]) => transformPt(x, y));
    pieces.push({ d: polyToPathD(tp, true), colorSlot: slot });
  };

  const rect = (x: number, y: number, w: number, h: number, slot: 0 | 1 | 2) => {
    addPoly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], slot);
  };

  const disc = (cx: number, cy: number, r: number, slot: 0 | 1 | 2) => {
    addPoly(stadiumLoop(cx, cy, r, r, 24), slot);
  };

  // Pie / sector from startDeg to endDeg
  const sector = (
    cx: number,
    cy: number,
    r: number,
    startDeg: number,
    endDeg: number,
    slot: 0 | 1 | 2
  ) => {
    addPoly([[cx, cy], ...arcPts(cx, cy, r, r, startDeg, endDeg, 18)], slot);
  };

  // Half-ring or arc-band from rIn to rOut
  const ringArc = (
    cx: number,
    cy: number,
    rIn: number,
    rOut: number,
    startDeg: number,
    endDeg: number,
    slot: 0 | 1 | 2
  ) => {
    const outer = arcPts(cx, cy, rOut, rOut, startDeg, endDeg, 18);
    const inner = arcPts(cx, cy, rIn, rIn, endDeg, startDeg, 18);
    addPoly([...outer, ...inner], slot);
  };

  const W = 72;
  const g = 5; // crisp stencil gap!

  switch (upper) {
    case '0':
    case 'O':
      ringArc(34, 50, 12, 34, 95, 265, 0);
      ringArc(38, 50, 12, 34, -85, 85, 1);
      if (upper === '0') disc(36, 50, 7, 2);
      break;
    case '1':
      sector(26, 26, 24, 180, 270, 1);
      rect(28, 0, 22, 100, 0);
      rect(8, 82, 56, 18, 2);
      break;
    case '2':
      ringArc(36, 30, 10, 30, 180, 390, 0);
      addPoly([[62, 42], [6, 80], [6, 100], [66, 100], [66, 80], [32, 80]], 1);
      disc(22, 30, 7, 2);
      break;
    case '3':
      ringArc(34, 26, 8, 26, -150, 85, 0);
      ringArc(34, 73, 9, 27, -85, 155, 1);
      disc(20, 50, 8, 2);
      break;
    case '4':
      addPoly([[42, 0], [4, 66], [42, 66]], 1);
      rect(46, 0, 20, 100, 0);
      rect(4, 52, 38, 16, 2);
      break;
    case '5':
      rect(8, 0, 56, 18, 1);
      rect(8, 22, 20, 28, 0);
      ringArc(34, 68, 10, 32, -100, 150, 2);
      break;
    case '6':
      addPoly([[46, 0], [66, 0], [32, 48], [10, 48]], 1);
      ringArc(36, 68, 10, 32, 0, 360, 0);
      disc(36, 68, 7, 2);
      break;
    case '7':
      rect(6, 0, 60, 20, 1);
      addPoly([[44, 24], [66, 24], [32, 100], [10, 100]], 0);
      disc(20, 54, 8, 2);
      break;
    case '8':
      sector(36, 24, 24, 0, 360, 1);
      disc(36, 24, 8, 2);
      ringArc(36, 73, 10, 27, 0, 360, 0);
      break;
    case '9':
      ringArc(36, 32, 10, 32, 0, 360, 0);
      disc(36, 32, 7, 2);
      addPoly([[40, 56], [62, 56], [30, 100], [8, 100]], 1);
      break;

    case 'A':
      sector(36, 36, 34, 180, 360, 0);
      rect(2, 40, 22, 60, 1);
      rect(50, 40, 22, 60, 1);
      disc(36, 64, 10, 2);
      break;
    case 'B':
      rect(4, 0, 22, 100, 0);
      sector(30, 24, 24, -90, 90, 1);
      sector(30, 74, 26, -90, 90, 2);
      break;
    case 'C':
      sector(42, 50, 42, 90, 270, 0);
      ringArc(44, 50, 16, 42, -82, 82, 1);
      disc(46, 50, 9, 2);
      break;
    case 'D':
      rect(4, 0, 20, 100, 1);
      sector(28, 50, 44, -90, 90, 0);
      break;
    case 'E':
      rect(4, 0, 22, 100, 0);
      rect(30, 0, 38, 22, 1);
      rect(30, 39, 30, 22, 2);
      rect(30, 78, 38, 22, 1);
      break;
    case 'F':
      rect(4, 0, 22, 100, 0);
      rect(30, 0, 38, 22, 1);
      rect(30, 40, 30, 22, 2);
      break;
    case 'G':
      ringArc(38, 50, 15, 38, 35, 320, 0);
      rect(38, 48, 32, 20, 1);
      disc(38, 50, 8, 2);
      break;
    case 'H':
      rect(4, 0, 22, 100, 0);
      rect(46, 0, 22, 100, 1);
      disc(36, 50, 11, 2);
      break;
    case 'I':
      rect(20, 0, 24, 72, 0);
      disc(32, 88, 12, 1);
      return { width: 60, pieces };
    case 'J':
      rect(42, 0, 22, 64, 0);
      ringArc(34, 64, 10, 30, 0, 180, 1);
      disc(16, 46, 9, 2);
      break;
    case 'K':
      rect(4, 0, 22, 100, 0);
      addPoly([[30, 48], [66, 0], [66, 28], [44, 54]], 1);
      addPoly([[30, 52], [46, 48], [68, 100], [44, 100]], 2);
      break;
    case 'L':
      rect(6, 0, 22, 100, 0);
      rect(32, 76, 36, 24, 1);
      disc(46, 54, 10, 2);
      break;
    case 'M':
      rect(2, 0, 20, 100, 0);
      addPoly([[24, 0], [42, 54], [60, 0]], 2);
      rect(62, 0, 20, 100, 1);
      return { width: 84, pieces };
    case 'N':
      rect(4, 0, 20, 100, 0);
      addPoly([[26, 0], [46, 100], [46, 56], [26, 0]], 2);
      addPoly([[26, 0], [46, 44], [46, 100], [26, 56]], 2);
      rect(48, 0, 20, 100, 1);
      break;
    case 'P':
      rect(4, 0, 22, 100, 0);
      sector(30, 28, 28, -90, 90, 1);
      disc(38, 76, 9, 2);
      break;
    case 'Q':
      ringArc(36, 48, 13, 35, 0, 360, 0);
      addPoly([[40, 62], [60, 62], [72, 100], [50, 100]], 1);
      disc(36, 48, 8, 2);
      break;
    case 'R':
      rect(4, 0, 22, 100, 0);
      sector(30, 27, 27, -90, 90, 1);
      addPoly([[30, 56], [52, 56], [68, 100], [44, 100]], 2);
      break;
    case 'S':
      ringArc(36, 27, 9, 27, 90, 340, 0);
      ringArc(36, 73, 9, 27, -90, 160, 1);
      disc(36, 50, 8, 2);
      break;
    case 'T':
      rect(2, 0, 68, 22, 1);
      rect(25, 26, 22, 74, 0);
      break;
    case 'U':
      rect(4, 0, 22, 62, 0);
      rect(46, 0, 22, 62, 1);
      ringArc(36, 64, 10, 32, 0, 180, 2);
      break;
    case 'V':
      addPoly([[2, 0], [24, 0], [36, 68], [26, 100]], 0);
      addPoly([[48, 0], [70, 0], [46, 100], [38, 72]], 1);
      break;
    case 'W':
      rect(2, 0, 18, 100, 0);
      addPoly([[22, 100], [42, 42], [62, 100]], 2);
      rect(64, 0, 18, 100, 1);
      return { width: 84, pieces };
    case 'X':
      addPoly([[4, 0], [28, 0], [68, 100], [44, 100]], 0);
      addPoly([[44, 0], [68, 0], [28, 100], [4, 100]], 1);
      disc(36, 50, 11, 2);
      break;
    case 'Y':
      addPoly([[2, 0], [26, 0], [36, 44], [24, 52]], 1);
      addPoly([[46, 0], [70, 0], [48, 52], [36, 44]], 2);
      rect(25, 54, 22, 46, 0);
      break;
    case 'Z':
      rect(4, 0, 64, 20, 1);
      addPoly([[44, 20 + g], [68, 20 + g], [28, 80 - g], [4, 80 - g]], 0);
      rect(4, 80, 64, 20, 2);
      break;
    default:
      disc(36, 32, 14, 0);
      disc(36, 76, 14, 1);
      break;
  }

  return { width: W, pieces };
}
