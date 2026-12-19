import { Pt } from '../core/curve';
import { DEG2RAD, fmt, regularPolygonPath, roundedPolygonFromPoints, starPath } from '../core/math';

export type HalftoneClipPreset = 'star5' | 'heart' | 'bolt' | 'flower' | 'hexagon' | 'diamond';

/** Rewrite every numeric coordinate pair in a simple M/L/C/Q/Z path. */
function mapPathCoordinates(
  path: string,
  map: (x: number, y: number) => [number, number]
): string {
  const tokens = path.match(/[MLCQZ]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const out: string[] = [];
  let i = 0;
  let command = '';
  while (i < tokens.length) {
    const token = tokens[i];
    if (/[MLCQZ]/.test(token)) {
      command = token;
      out.push(command);
      i++;
      continue;
    }
    const x = Number(token);
    const y = Number(tokens[i + 1]);
    const [mx, my] = map(x, y);
    out.push(fmt(mx), fmt(my));
    i += 2;
  }
  return out.join(' ');
}

// Material Design "favorite" heart, absolute coordinates in a 24x24 viewBox.
const HEART_PATH =
  'M 12 21.35 L 10.55 20.03 C 5.4 15.36 2 12.28 2 8.5 C 2 5.42 4.42 3 7.5 3 ' +
  'C 9.24 3 10.91 3.81 12 5.09 C 13.09 3.81 14.76 3 16.5 3 C 19.58 3 22 5.42 22 8.5 ' +
  'C 22 12.28 18.6 15.36 13.45 20.03 L 12 21.35 Z';

const BOLT_POINTS: Pt[] = [
  [0.15, -1],
  [-0.6, 0.05],
  [-0.05, 0.05],
  [-0.3, 1],
  [0.6, -0.15],
  [0.05, -0.15],
];

/**
 * Large poster silhouettes for the halftone generator. All shapes are centered
 * around (cx, cy) and fit inside a square of half-size `half`, preserving
 * their natural proportions. These are the OUTER shapes filled with dots,
 * not the individual dot glyphs.
 */
export function buildPresetSilhouettePath(
  shape: HalftoneClipPreset,
  cx: number,
  cy: number,
  half: number,
  starInner = 0.45
): string {
  switch (shape) {
    case 'star5': {
      // A classic upright five-pointed star. The width is the limiting
      // dimension (2 * R * sin72), and the circumcenter is shifted so that the
      // bounding box itself is centered in the available square.
      const outerRadius = half / Math.sin(72 * DEG2RAD);
      const cos36 = Math.cos(36 * DEG2RAD);
      const centeredY = cy + ((1 - cos36) / 2) * outerRadius;
      const innerRatio = Math.min(0.8, Math.max(0.2, starInner));
      return starPath(cx, centeredY, outerRadius, outerRadius * innerRatio, 5, -90);
    }
    case 'heart': {
      // Heart artwork spans x:2..22 and y:3..21.35 in its source viewBox.
      const scale = (half * 2) / 20;
      return mapPathCoordinates(HEART_PATH, (x, y) => [
        cx + (x - 12) * scale,
        cy + (y - 12.175) * scale,
      ]);
    }
    case 'bolt': {
      const pts: Pt[] = BOLT_POINTS.map(([x, y]) => [cx + x * half, cy + y * half]);
      return roundedPolygonFromPoints(pts, Math.max(0.2, half * 0.015), true);
    }
    case 'flower': {
      // Six-petal daisy built from a smooth polar curve (one petal points up).
      const petals = 6;
      const steps = 144;
      const points: Pt[] = [];
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const r = half * (0.62 + 0.38 * Math.cos(petals * (a + Math.PI / 2)));
        points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      return roundedPolygonFromPoints(points, 0, true);
    }
    case 'hexagon':
      // Rotation 0 fills the square horizontally: flat top/bottom, side tips.
      return regularPolygonPath(cx, cy, half, 6, 0, 0);
    case 'diamond':
      return regularPolygonPath(cx, cy, half, 4, -90, 0);
  }
}

/**
 * 24x24 preview glyphs for the silhouette picker buttons. The actual clip
 * geometry above is built in artboard coordinates (1000x1000).
 */
export const HALFTONE_CLIP_PREVIEWS: Record<string, string> = (() => {
  const size = 9.5;
  return {
    circle: 'M 2 12 A 10 10 0 1 0 22 12 A 10 10 0 1 0 2 12 Z',
    all: 'M 3 3 H 21 V 21 H 3 Z',
    rounded: 'M 7 2 H 17 Q 22 2 22 7 V 17 Q 22 22 17 22 H 7 Q 2 22 2 17 V 7 Q 2 2 7 2 Z',
    star5: buildPresetSilhouettePath('star5', 12, 12, size, 0.45),
    heart: buildPresetSilhouettePath('heart', 12, 12, size),
    bolt: buildPresetSilhouettePath('bolt', 12, 12, size),
    flower: buildPresetSilhouettePath('flower', 12, 12, size),
    hexagon: buildPresetSilhouettePath('hexagon', 12, 12, size),
    diamond: buildPresetSilhouettePath('diamond', 12, 12, size),
    image: 'M 9 16 H 15 V 10 H 19 L 12 3 L 5 10 H 9 Z M 5 18 H 19 V 20 H 5 Z',
  };
})();
