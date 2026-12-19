import { chaikinSmooth, Pt } from './curve';
import { clamp, fmt } from './math';
import { SampledImageData } from './types';

export type SilhouetteMode = 'auto' | 'alpha' | 'bright' | 'dark';

export interface SilhouetteOptions {
  mode?: SilhouetteMode;
  /** Luminance threshold used by bright/dark modes (0..1). */
  threshold?: number;
  invert?: boolean;
}

/**
 * Build a foreground mask from the sampled image grid.
 *
 * - auto: if the image has a transparent background, use the alpha channel.
 *         otherwise estimate the flat background color from the border pixels
 *         and keep pixels that clearly differ from that color.
 * - alpha: keep non-transparent pixels.
 * - bright / dark: luminance thresholding.
 */
export function buildSilhouetteMask(
  img: SampledImageData,
  options: SilhouetteOptions = {}
): { mask: Uint8Array; width: number; height: number } {
  const width = img.gridWidth;
  const height = img.gridHeight;
  const total = width * height;
  const mask = new Uint8Array(total);
  const mode = options.mode ?? 'auto';
  const threshold = clamp(options.threshold ?? 0.5, 0.01, 0.99);
  const thresholdSq = threshold * threshold;

  let useAlpha = mode === 'alpha';
  if (mode === 'auto') {
    let transparent = 0;
    for (let i = 0; i < total; i++) {
      if ((img.alpha?.[i] ?? 1) < 0.5) transparent++;
    }
    useAlpha = transparent > Math.max(total * 0.002, 2);
  }

  if (useAlpha) {
    for (let i = 0; i < total; i++) {
      mask[i] = (img.alpha?.[i] ?? 1) >= 0.5 ? 1 : 0;
    }
  } else if (mode === 'bright') {
    for (let i = 0; i < total; i++) mask[i] = img.luminance[i] >= threshold ? 1 : 0;
  } else if (mode === 'dark') {
    for (let i = 0; i < total; i++) mask[i] = img.luminance[i] <= threshold ? 1 : 0;
  } else if (mode === 'auto') {
    // Opaque image: assume a flat-colour background around the silhouette.
    // Average the border colour so near-white photo/JPEG noise still works.
    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let count = 0;
    const addBorderPixel = (x: number, y: number) => {
      const idx = y * width + x;
      if (img.rgb && img.rgb.length >= total * 3) {
        sumR += img.rgb[idx * 3];
        sumG += img.rgb[idx * 3 + 1];
        sumB += img.rgb[idx * 3 + 2];
      } else {
        const v = img.luminance[idx] * 255;
        sumR += v;
        sumG += v;
        sumB += v;
      }
      count++;
    };
    for (let x = 0; x < width; x++) {
      addBorderPixel(x, 0);
      if (height > 1) addBorderPixel(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      addBorderPixel(0, y);
      if (width > 1) addBorderPixel(width - 1, y);
    }
    const bgR = sumR / Math.max(1, count);
    const bgG = sumG / Math.max(1, count);
    const bgB = sumB / Math.max(1, count);
    // Normalized RGB distance. 0.12 keeps anti-aliased edges out while still
    // picking up pale icons placed on a white background.
    const AUTO_DISTANCE = 0.12;
    const autoDistanceSq = AUTO_DISTANCE * AUTO_DISTANCE * 3 * 255 * 255;
    for (let i = 0; i < total; i++) {
      let r: number;
      let g: number;
      let b: number;
      if (img.rgb && img.rgb.length >= total * 3) {
        r = img.rgb[i * 3];
        g = img.rgb[i * 3 + 1];
        b = img.rgb[i * 3 + 2];
      } else {
        r = g = b = img.luminance[i] * 255;
      }
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      mask[i] = dr * dr + dg * dg + db * db > autoDistanceSq ? 1 : 0;
    }
  } else {
    // 'alpha' is handled above; retained as a safe fallback.
    for (let i = 0; i < total; i++) mask[i] = (img.alpha?.[i] ?? 1) >= threshold ? 1 : 0;
  }

  if (options.invert) {
    for (let i = 0; i < total; i++) mask[i] = mask[i] ? 0 : 1;
  }

  return { mask, width, height };
}

const DIR_X = [1, 0, -1, 0];
const DIR_Y = [0, 1, 0, -1];

/**
 * Trace the exact boundary of a binary mask into closed loops on a pixel-corner
 * lattice. Every foreground cell contributes its exposed sides as clockwise
 * directed edges; holes therefore naturally get the opposite orientation.
 * Use fill-rule="evenodd" when rendering the returned loops as a clip path.
 */
export function traceMaskLoops(
  mask: Uint8Array | ArrayLike<number>,
  width: number,
  height: number
): Pt[][] {
  const stride = width + 1;
  const outgoing = new Uint8Array(stride * (height + 1));
  const setEdge = (x: number, y: number, dir: number) => {
    outgoing[y * stride + x] |= 1 << dir;
  };
  const solid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < width && y < height && Boolean(mask[y * width + x]);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!solid(x, y)) continue;
      if (!solid(x, y - 1)) setEdge(x, y, 0);
      if (!solid(x + 1, y)) setEdge(x + 1, y, 1);
      if (!solid(x, y + 1)) setEdge(x + 1, y + 1, 2);
      if (!solid(x - 1, y)) setEdge(x, y + 1, 3);
    }
  }

  const loops: Pt[][] = [];
  for (let start = 0; start < outgoing.length; start++) {
    while (outgoing[start]) {
      let cur = start;
      let prevDir = -1;
      const pts: Pt[] = [];
      for (let guard = 0; guard < outgoing.length * 2; guard++) {
        const bits = outgoing[cur];
        if (!bits) break;
        let dir = -1;
        if (prevDir < 0) {
          dir = Math.log2(bits & -bits);
        } else {
          // Always turn right first at diagonal-touch vertices so each lobe
          // stays a clean, non-crossing boundary.
          const preferences = [
            (prevDir + 1) & 3,
            prevDir,
            (prevDir + 3) & 3,
            (prevDir + 2) & 3,
          ];
          for (const candidate of preferences) {
            if (bits & (1 << candidate)) {
              dir = candidate;
              break;
            }
          }
        }
        if (dir < 0) break;
        outgoing[cur] &= ~(1 << dir);
        const x = cur % stride;
        const y = Math.floor(cur / stride);
        pts.push([x, y]);
        cur = (y + DIR_Y[dir]) * stride + (x + DIR_X[dir]);
        prevDir = dir;
        if (cur === start) break;
      }
      if (pts.length >= 3) loops.push(pts);
    }
  }
  return loops;
}

function pointSegmentDistSq(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2;
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq;
  t = clamp(t, 0, 1);
  const qx = a[0] + t * dx;
  const qy = a[1] + t * dy;
  return (p[0] - qx) ** 2 + (p[1] - qy) ** 2;
}

/** Ramer–Douglas–Peucker for an open polyline. */
function rdpOpen(points: Pt[], epsilon: number): Pt[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  const epsilonSq = epsilon * epsilon;
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let maxDistSq = -1;
    let maxIndex = -1;
    for (let i = first + 1; i < last; i++) {
      const distSq = pointSegmentDistSq(points[i], points[first], points[last]);
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        maxIndex = i;
      }
    }
    if (maxDistSq > epsilonSq && maxIndex > first) {
      keep[maxIndex] = 1;
      stack.push([first, maxIndex], [maxIndex, last]);
    }
  }
  return points.filter((_, idx) => keep[idx]);
}

/** Ramer–Douglas–Peucker on a closed polygon, splitting at its farthest pair. */
function rdpClosed(points: Pt[], epsilon: number): Pt[] {
  if (points.length <= 4) return points;
  let farIndex = 1;
  let farDist = -1;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[0][0];
    const dy = points[i][1] - points[0][1];
    const dist = dx * dx + dy * dy;
    if (dist > farDist) {
      farDist = dist;
      farIndex = i;
    }
  }
  if (farDist <= 0) return points;
  const chainA = points.slice(0, farIndex + 1);
  const chainB = [...points.slice(farIndex), points[0]];
  const simplifiedA = rdpOpen(chainA, epsilon);
  const simplifiedB = rdpOpen(chainB, epsilon);
  return [...simplifiedA.slice(0, -1), ...simplifiedB.slice(0, -1)];
}

export function simplifyMaskLoops(loops: Pt[][]): Pt[][] {
  const result: Pt[][] = [];
  for (const raw of loops) {
    // The raw staircase has one vertex per mask pixel. Smooth it first, then
    // simplify to keep the exported SVG clip path compact.
    const smoothed = raw.length >= 3 ? chaikinSmooth(raw, 2, true) : raw;
    const simplified = rdpClosed(smoothed, 0.46);
    if (simplified.length >= 3) result.push(simplified);
  }
  return result;
}

const silhouetteCache = new WeakMap<object, Map<string, Pt[][]>>();

/**
 * Extract cached vector loops for an uploaded image. Coordinates are in the
 * sampled image grid (0..gridWidth, 0..gridHeight); use silhouetteLoopsToPath
 * to fit them to the artboard.
 */
export function getSilhouetteLoops(
  img: SampledImageData,
  options: SilhouetteOptions = {}
): Pt[][] {
  const mode = options.mode ?? 'auto';
  const threshold = clamp(options.threshold ?? 0.5, 0.01, 0.99);
  const invert = Boolean(options.invert);
  const key = `${mode}|${threshold.toFixed(3)}|${invert ? 1 : 0}`;
  let byOptions = silhouetteCache.get(img);
  if (!byOptions) {
    byOptions = new Map();
    silhouetteCache.set(img, byOptions);
  }
  const cached = byOptions.get(key);
  if (cached) return cached;

  const { mask, width, height } = buildSilhouetteMask(img, { mode, threshold, invert });
  const loops = simplifyMaskLoops(traceMaskLoops(mask, width, height));
  byOptions.set(key, loops);
  return loops;
}

/**
 * Fit traced loops (preserving aspect ratio) into a centered square and emit
 * one SVG path. Intended to be used with fill-rule="evenodd" so holes work.
 */
export function silhouetteLoopsToPath(
  loops: Pt[][],
  cx: number,
  cy: number,
  half: number
): string {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const loop of loops) {
    for (const p of loop) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
  }
  if (!isFinite(minX) || !isFinite(minY) || maxX <= minX || maxY <= minY) return '';
  const scale = Math.min((half * 2) / (maxX - minX), (half * 2) / (maxY - minY));
  const srcCx = (minX + maxX) / 2;
  const srcCy = (minY + maxY) / 2;
  const parts: string[] = [];
  for (const loop of loops) {
    if (loop.length < 3) continue;
    const cmds: string[] = [];
    for (let i = 0; i < loop.length; i++) {
      const x = cx + (loop[i][0] - srcCx) * scale;
      const y = cy + (loop[i][1] - srcCy) * scale;
      cmds.push(`${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`);
    }
    cmds.push('Z');
    parts.push(cmds.join(' '));
  }
  return parts.join(' ');
}
