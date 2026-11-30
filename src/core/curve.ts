import { clamp, fmt, RAD2DEG } from './math';

export type Pt = [number, number];

/**
 * Chaikin corner-cutting smoothing for freehand strokes & polygons
 */
export function chaikinSmooth(pts: Pt[], iterations = 2, closed = false): Pt[] {
  if (pts.length < 3 || iterations <= 0) return pts;
  let current = pts;

  for (let it = 0; it < iterations; it++) {
    const next: Pt[] = [];
    const n = current.length;
    if (closed) {
      for (let i = 0; i < n; i++) {
        const p0 = current[i];
        const p1 = current[(i + 1) % n];
        next.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
        next.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
      }
    } else {
      next.push(current[0]);
      for (let i = 0; i < n - 1; i++) {
        const p0 = current[i];
        const p1 = current[i + 1];
        next.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
        next.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
      }
      next.push(current[n - 1]);
    }
    current = next;
  }

  return current;
}

/**
 * Convert polyline points into a smooth SVG path using midpoint quadratic Beziers
 */
export function pointsToSmoothPath(pts: Pt[], closed = false, smooth = true): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) {
    return `M ${fmt(pts[0][0])} ${fmt(pts[0][1])} L ${fmt(pts[0][0] + 0.1)} ${fmt(pts[0][1])}`;
  }
  if (!smooth || pts.length === 2) {
    const cmds = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p[0])} ${fmt(p[1])}`);
    if (closed) cmds.push('Z');
    return cmds.join(' ');
  }

  if (closed) {
    const n = pts.length;
    const mid0: Pt = [(pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2];
    const parts: string[] = [`M ${fmt(mid0[0])} ${fmt(mid0[1])}`];
    for (let i = 0; i < n; i++) {
      const curr = pts[i];
      const next = pts[(i + 1) % n];
      const mid: Pt = [(curr[0] + next[0]) / 2, (curr[1] + next[1]) / 2];
      parts.push(`Q ${fmt(curr[0])} ${fmt(curr[1])} ${fmt(mid[0])} ${fmt(mid[1])}`);
    }
    parts.push('Z');
    return parts.join(' ');
  }

  const parts: string[] = [`M ${fmt(pts[0][0])} ${fmt(pts[0][1])}`];
  for (let i = 1; i < pts.length - 1; i++) {
    const curr = pts[i];
    const next = pts[i + 1];
    const midX = (curr[0] + next[0]) / 2;
    const midY = (curr[1] + next[1]) / 2;
    parts.push(`Q ${fmt(curr[0])} ${fmt(curr[1])} ${fmt(midX)} ${fmt(midY)}`);
  }
  const last = pts[pts.length - 1];
  parts.push(`L ${fmt(last[0])} ${fmt(last[1])}`);
  return parts.join(' ');
}

/**
 * Exact arc-length parameterization & sub-curve slicer for marching dashes/dots along arbitrary paths
 */
export function buildArcLengthSampler(rawPts: Pt[], closed = false) {
  const pts: Pt[] = closed && rawPts.length >= 3 ? [...rawPts, rawPts[0]] : [...rawPts];
  const cumLen = new Float64Array(pts.length);
  cumLen[0] = 0;

  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    cumLen[i] = cumLen[i - 1] + d;
  }

  const totalLength = pts.length > 0 ? cumLen[pts.length - 1] : 0;

  function findSegmentIndex(s: number): number {
    let lo = 0;
    let hi = pts.length - 2;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (cumLen[mid + 1] < s) lo = mid + 1;
      else if (cumLen[mid] > s) hi = mid - 1;
      else return mid;
    }
    return clamp(lo, 0, Math.max(0, pts.length - 2));
  }

  function sampleAt(sDist: number): { x: number; y: number; deg: number } {
    if (pts.length === 0) return { x: 500, y: 500, deg: 0 };
    if (pts.length === 1 || totalLength < 1e-4) {
      return { x: pts[0][0], y: pts[0][1], deg: 0 };
    }
    const s = clamp(sDist, 0, totalLength);
    const idx = findSegmentIndex(s);
    const segStart = cumLen[idx];
    const segLen = Math.max(1e-6, cumLen[idx + 1] - segStart);
    const t = clamp((s - segStart) / segLen, 0, 1);

    const p0 = pts[idx];
    const p1 = pts[idx + 1];
    return {
      x: p0[0] + (p1[0] - p0[0]) * t,
      y: p0[1] + (p1[1] - p0[1]) * t,
      deg: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]) * RAD2DEG,
    };
  }

  function sliceBetween(sStart: number, sEnd: number): Pt[] {
    if (pts.length < 2 || totalLength < 1e-4) return [];
    const a = clamp(sStart, 0, totalLength);
    const b = clamp(sEnd, 0, totalLength);
    if (b - a <= 0.1) return [];

    const idxA = findSegmentIndex(a);
    const idxB = findSegmentIndex(b);
    const pA = sampleAt(a);
    const pB = sampleAt(b);

    const sub: Pt[] = [[pA.x, pA.y]];
    for (let k = idxA + 1; k <= idxB; k++) {
      sub.push(pts[k]);
    }
    sub.push([pB.x, pB.y]);
    return sub;
  }

  return { totalLength, sampleAt, sliceBetween };
}
