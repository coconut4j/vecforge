import { field, defaults } from '../glass/optics';
export const initial = {
  amount: 42,
  cycles: 2,
  phase: 0,
  angle: 90,
  bevel: 8,
  contrast: 110,
  finish: 0,
  style: 0,
};
export type Params = typeof initial;
export const finishes = ['冷银', '香槟金', '玫瑰铬', '蓝钛'];
export const styles = ['波浪', '拱形', '旗帜', '鱼眼', '透视'];
export const palettes = [
  ['#152443', '#657ca3', '#faffff', '#91a7ca', '#283353', '#060818', '#99c5ec', '#ffffff', '#425787'],
  ['#441700', '#b97820', '#fffde3', '#ffdd86', '#995216', '#311006', '#ecaa49', '#fffadd', '#aa510c'],
  ['#4e103c', '#e57194', '#fff5fc', '#ffbadc', '#9a3163', '#360e3a', '#fa809c', '#fff6ed', '#9b365f'],
  ['#050f40', '#2145d3', '#b9ffff', '#509ffe', '#351da0', '#030422', '#216eff', '#f4ffff', '#323ca0'],
];
export const stops = [0, 0.16, 0.29, 0.43, 0.485, 0.51, 0.66, 0.83, 1];
type Data = Uint8Array | Uint8ClampedArray;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
export function envelope(u: number, p: Params) {
  const t = 2 * u - 1,
    a = p.amount / 100,
    s = Math.sin((u * p.cycles + p.phase / 360) * Math.PI * 2);
  switch (p.style) {
    case 1:
      return [a * (t * t - 0.5), 1];
    case 2:
      return [a * s * 0.38, 1 + a * 0.44 * Math.cos((u * p.cycles + p.phase / 360) * Math.PI * 2)];
    case 3:
      return [0, 1 + a * (1 - 2 * t * t) * 0.82];
    case 4:
      return [0, 1 + a * t * 0.84];
    default:
      return [a * s * 0.65, 1];
  }
}
export function deform(
  src: Data,
  w: number,
  h: number,
  p: Params,
  text: boolean,
  map?: Data,
  box = { x: 0, y: 0, w, h },
) {
  if (!p.amount) return new Uint8ClampedArray(src);
  const out = new Uint8ClampedArray(w * h * 4);
  // Use the source bounds, not the variable padding clipped by the document.
  const size = Math.min(box.w, box.h);
  const cx = box.x + (box.w - 1) / 2, cy = box.y + (box.h - 1) / 2;
  const angle = (p.angle * Math.PI) / 180;
  const amplitude = p.amount * 0.002 * size;
  const dx = Math.cos(angle) * amplitude, dy = Math.sin(angle) * amplitude;
  const frequency = (Math.PI * 2 * p.cycles) / size, phase = (p.phase * Math.PI) / 180;
  const offsets = text ? new Float64Array(w) : null;
  const scales = text ? new Float64Array(w) : null;
  if (offsets && scales) {
    for (let x = 0; x < w; x++) {
      const [offset, scale] = envelope((x + 0.5 - box.x) / box.w, p);
      offsets[x] = box.h * offset;
      scales[x] = scale;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const k = 4 * (y * w + x);
      let u = x, v = y;
      if (offsets && scales) v = cy + (y - cy - offsets[x]) / scales[x];
      else {
        const n = map
          ? ((299 * map[k] + 587 * map[k + 1] + 114 * map[k + 2] - 128000) * map[k + 3]) / (128000 * 255)
          : Math.sin(Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) * frequency + phase);
        u -= dx * n;
        v -= dy * n;
      }
      if (u <= -1 || v <= -1 || u >= w || v >= h) continue;
      // Retain fractional coverage where the sample straddles the canvas.
      const coverage = Math.min(1, u + 1, w - u) * Math.min(1, v + 1, h - v);
      u = Math.max(0, Math.min(w - 1, u));
      v = Math.max(0, Math.min(h - 1, v));
      const X = Math.floor(u), Y = Math.floor(v), a = u - X, b = v - Y;
      const i = (Y * w + X) * 4,
        r = X < w - 1 ? 4 : 0,
        d = Y < h - 1 ? w * 4 : 0;
      // Interpolate premultiplied colors so transparent margins do not add a dark rim.
      const q0 = (1 - b) * (1 - a) * src[i + 3],
        q1 = (1 - b) * a * src[i + r + 3],
        q2 = b * (1 - a) * src[i + d + 3],
        q3 = b * a * src[i + r + d + 3];
      const alpha = q0 + q1 + q2 + q3;
      if (alpha > 0) {
        out[k + 3] = alpha * coverage;
        for (let c = 0; c < 3; c++)
          out[k + c] =
            (q0 * src[i + c] + q1 * src[i + r + c] + q2 * src[i + d + c] + q3 * src[i + r + d + c]) /
            alpha;
      }
    }
  }
  return out;
}

export function chrome(mask: Uint8Array, w: number, h: number, p: Params) {
  const f = field(w, h, defaults, 'custom', mask),
    out = new Uint8ClampedArray(w * h * 4);
  const colors = palettes[p.finish].map((hex) =>
    [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16)),
  );
  const a = (p.angle * Math.PI) / 180,
    ux = Math.cos(a),
    uy = Math.sin(a);
  let low = Infinity,
    high = -Infinity;
  for (let i = 0; i < f.length; i++)
    if (mask[i]) {
      const t = (i % w) * ux + Math.floor(i / w) * uy;
      low = Math.min(low, t);
      high = Math.max(high, t);
    }
  const span = Math.max(1, high - low),
    depth = Math.max(1, (p.bevel * span) / 100);
  for (let i = 0; i < f.length; i++) {
    if (!mask[i]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    const nx = (f[x ? i - 1 : i] - f[x < w - 1 ? i + 1 : i]) * 0.5;
    const ny = (f[y ? i - w : i] - f[y < h - 1 ? i + w : i]) * 0.5;
    const edge = clamp(1 - f[i] / depth),
      n = nx * ux + ny * uy;
    const wave = Math.sin(((x * uy - y * ux) / span) * 3 + (p.phase * Math.PI) / 180);
    const t =
      (x * ux + y * uy - low) / span +
      ((0.44 * n * edge + 0.15 * wave + 0.08 * Math.sin((f[i] / depth) * 2)) * p.amount) / 50;
    const z = 1 - Math.abs(1 - (((t % 2) + 2) % 2));
    let j = 1;
    while (j < stops.length - 1 && z > stops[j]) j++;
    const k = (z - stops[j - 1]) / (stops[j] - stops[j - 1]);
    for (let c = 0; c < 3; c++) {
      const color = colors[j - 1][c] * (1 - k) + colors[j][c] * k;
      out[4 * i + c] = 128 + ((color - 128) * p.contrast) / 100 + edge ** 4 * (55 - 65 * n);
    }
    out[4 * i + 3] = mask[i];
  }
  return out;
}
