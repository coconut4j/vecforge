// A common range keeps the three passes aligned, including on cropped documents.
export const interactionDefaults = {
  reachPx: 120,
  sun: -135,
  glow: 80,
  cast: 65,
  drift: 46,
  bleed: 70,
  pass: 0,
  tint: 0,
};
export const passes = ['综合', '光影', '扭曲', '融合'];
const clip = (v) => Math.max(0, Math.min(1, v));
function smooth(t) {
  t = clip(t);
  return t * t * (3 - 2 * t);
}

// Distance to either side of the alpha edge. Never treat a canvas edge as a silhouette.
function field(f, w, h) {
  const d = new Float32Array(w * h);
  let edge = false;
  for (let i = 0; i < d.length; i++) {
    const k = i * 4 + 3,
      solid = f[k] >= 128;
    if ((i % w && solid !== f[k - 4] >= 128) || (i >= w && solid !== f[k - 4 * w] >= 128)) {
      d[i] = 0.5;
      edge = true;
      if (i % w && solid !== f[k - 4] >= 128) d[i - 1] = 0.5;
      if (i >= w && solid !== f[k - 4 * w] >= 128) d[i - w] = 0.5;
    } else d[i] = w + h;
  }
  if (!edge) throw Error('未找到透明边缘，请检查上层立绘或扩大选区。');
  for (const step of [1, -1]) {
    for (let i = step > 0 ? 0 : d.length - 1; i >= 0 && i < d.length; i += step) {
      const x = i % w,
        j = i - step * w;
      if (x - step >= 0 && x - step < w) d[i] = Math.min(d[i], d[i - step] + 1);
      if (j < 0 || j >= d.length) continue;
      d[i] = Math.min(
        d[i],
        d[j] + 1,
        x ? d[j - 1] + Math.SQRT2 : Infinity,
        x < w - 1 ? d[j + 1] + Math.SQRT2 : Infinity,
      );
    }
  }
  for (let i = 0; i < d.length; i++) if (f[i * 4 + 3] >= 128) d[i] = -d[i];
  return d;
}

// Smooth only the displacement field, never the artwork. Fine flyaway hair
// should catch light without putting a separate kink in every background line.
function flowField(d, w, h, r) {
  const stride = Math.max(2, Math.floor(r / 24));
  const cols = Math.ceil((w - 1) / stride) + 1,
    rows = Math.ceil((h - 1) / stride) + 1;
  let grid = new Float32Array(cols * rows),
    temp = new Float32Array(grid.length);
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const z = d[Math.min(h - 1, y * stride) * w + Math.min(w - 1, x * stride)];
      grid[y * cols + x] = smooth(1 - Math.max(0, z) / r);
    }
  const radius = Math.max(1, Math.round((0.21 * r) / stride));
  for (let pass = 0; pass < 4; pass++) {
    const horizontal = pass % 2 === 0;
    const step = horizontal ? 1 : cols,
      n = horizontal ? cols : rows;
    for (let line = 0; line < (horizontal ? rows : cols); line++) {
      const start = horizontal ? line * cols : line;
      const get = (i) => grid[start + step * Math.max(0, Math.min(n - 1, i))];
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += get(k);
      for (let i = 0; i < n; i++) {
        temp[start + i * step] = sum / (2 * radius + 1);
        sum += get(i + radius + 1) - get(i - radius);
      }
    }
    const previous = grid;
    grid = temp;
    temp = previous;
  }
  return (x, y) => {
    const u = x / stride,
      v = y / stride,
      i = Math.floor(u),
      j = Math.floor(v);
    const a = u - i,
      b = v - j,
      k = j * cols + i;
    const next = Math.min(i + 1, cols - 1) - i,
      down = j < rows - 1 ? cols : 0;
    return (
      (1 - b) * ((1 - a) * grid[k] + a * grid[k + next]) +
      b * ((1 - a) * grid[k + down] + a * grid[k + down + next])
    );
  };
}

export const tints = ['冰蓝', '霓虹粉', '暖金', '白光'];
const lights = [
  [104, 218, 255],
  [255, 92, 177],
  [255, 187, 75],
  [255, 255, 255],
];

export function interact(bg, fg, w, h, p, mask) {
  const d = field(fg, w, h),
    out = new Uint8ClampedArray(bg.length);
  const r = p.reachPx,
    light = p.pass === 0 || p.pass === 1;
  const glow = light ? p.glow / 100 : 0,
    shadow = light ? p.cast / 100 : 0;
  const drift = p.pass === 0 || p.pass === 2 ? (p.drift * r) / 100 : 0;
  const flow = drift ? flowField(d, w, h, r) : null;
  const lightColor = lights[p.tint] ?? lights[0];
  const blend = p.pass === 0 || p.pass === 3 ? p.bleed / 100 : 0;
  const sx = Math.cos((p.sun * Math.PI) / 180),
    sy = Math.sin((p.sun * Math.PI) / 180);
  const at = (x, y) =>
    d[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))];
  const step = Math.max(2, r * 0.055);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x,
        k = 4 * i;
      if (mask && !mask[i]) continue;
      const z = d[i],
        a = fg[k + 3] / 255;
      // Pull the background along one vertical direction; preserve the portrait itself.
      const travel = flow ? drift * flow(x, y) : 0;
      const margin = travel > 0 ? h - 1 - y : y;
      const v = y + travel * smooth(margin / (1.6 * Math.abs(drift) + 1));
      const j = (Math.floor(v) * w + x) * 4,
        l = Math.min(j + w * 4, bg.length - 4 * w + 4 * x),
        t = v - Math.floor(v);
      const b0 = ((1 - t) * bg[j + 3]) / 255,
        b1 = (t * bg[l + 3]) / 255,
        b = b0 + b1;
      const facing = glow
        ? clip(
            0.24 +
              (0.76 * (at(x + sx * step, y + sy * step) - at(x - sx * step, y - sy * step))) / (2 * step),
          )
        : 0;
      const rim =
        glow *
        facing *
        (0.8 * Math.exp(-Math.abs(z) / (r * 0.052)) + 0.25 * Math.exp(-Math.abs(z) / (r * 0.22)));
      const shade = shadow * smooth(0.5 - at(x + sx * r * 0.26, y + sy * r * 0.26) / (r * 0.33));
      // Transmit the local background colour through the silhouette, keeping the centre detailed.
      const edge = smooth(1 - Math.abs(z) / (r * 0.145));
      const mix = blend * (0.045 + 0.955 * edge) * b;
      const lum = (0.299 * fg[k] + 0.587 * fg[k + 1] + 0.114 * fg[k + 2]) / 255;
      const alpha = a + (1 - a) * b;
      if (!alpha) continue;
      out[k + 3] = alpha * (mask ? mask[i] : 255);
      for (let c = 0; c < 3; c++) {
        const base = b ? (bg[j + c] * b0 + bg[l + c] * b1) / b : 0;
        const tint = lum < 0.5 ? base * 2 * lum : 255 - (255 - base) * 2 * (1 - lum);
        const pigment = fg[k + c] * (1 - mix) + (tint * 0.62 + base * 0.38) * mix;
        const rgb = (pigment * a + base * (1 - shade) * (1 - a) * b) / alpha;
        out[k + c] = rgb + (255 - rgb) * rim * (0.12 + (0.88 * lightColor[c]) / 255);
      }
    }
  return out;
}
