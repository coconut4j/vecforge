// All lengths are fractions of the short side, so the preview and exports match.
export const defaults = {
  x: 0.46,
  y: 0.52,
  size: 1,
  radius: 0.24,
  fusion: 0.13,
  depth: 0.105,
  bend: 0.13,
  frost: 0,
  dispersion: 0.04,
  light: 235,
  shine: 0.85,
  tint: '#a8dfff',
  density: 0.08,
  shadow: 0.38,
};
export type Optics = typeof defaults;
export type Shape = 'pill' | 'drop' | 'liquid' | 'tile' | 'dots' | 'text' | 'custom' | 'star';
export type Pass = 'composite' | 'layer' | 'rim' | 'shadow' | 'map' | 'mask';
const clip = (v: number, max = 1) => Math.max(0, Math.min(max, v));

// Separable running sum. Edges repeat instead of bleeding transparent black.
function smooth(a: Float32Array, w: number, h: number, r: number) {
  if (r < 1) return;
  const tmp = new Float32Array(a.length);
  function axis(
    from: Float32Array,
    to: Float32Array,
    n: number,
    lines: number,
    step: number,
    stride: number,
  ) {
    for (let j = 0; j < lines; j++) {
      const base = j * stride;
      let sum = from[base] * (r + 1);
      for (let k = 1; k <= r; k++) sum += from[base + Math.min(n - 1, k) * step];
      for (let k = 0; k < n; k++) {
        to[base + k * step] = sum / (2 * r + 1);
        sum += from[base + Math.min(k + r + 1, n - 1) * step] - from[base + Math.max(k - r, 0) * step];
      }
    }
  }
  axis(a, tmp, w, h, 1, w);
  axis(tmp, a, h, w, w, 1);
}

// Two chamfer sweeps measure distance to the opposite side of a text/selection edge.
function maskField(mask: Uint8Array, w: number, h: number) {
  const f = new Float32Array(w * h);
  f.fill(w + h);
  for (const dir of [1, -1]) {
    for (let k = 0; k < f.length; k++) {
      const i = dir === 1 ? k : f.length - 1 - k;
      const x = i % w,
        j = i - dir * w;
      const visit = (p: number, cost: number) => {
        if (p < 0 || p >= f.length) return;
        const same = mask[i] >= 128 === mask[p] >= 128;
        f[i] = Math.min(f[i], same ? f[p] + cost : cost / 2);
      };
      visit(j, 1);
      if (x > 0) visit(j - 1, Math.SQRT2);
      if (x < w - 1) visit(j + 1, Math.SQRT2);
      if (dir === 1 ? x > 0 : x < w - 1) visit(i - dir, 1);
    }
  }
  for (let i = 0; i < f.length; i++) f[i] = mask[i] < 128 ? -f[i] : f[i];
  smooth(f, w, h, Math.max(1, Math.round(Math.min(w, h) * 0.002)));
  return f;
}

export function field(w: number, h: number, p: Optics, shape: Shape, mask?: Uint8Array) {
  if (mask) return maskField(mask, w, h);
  const f = new Float32Array(w * h),
    s = Math.min(w, h) * p.size;
  const r = Math.min(0.24, p.radius) * s;
  const half = Math.min(w * 0.39, Math.min(w, h) * 0.56) * p.size;
  for (let i = 0; i < f.length; i++) {
    const x = (i % w) - w * p.x,
      y = Math.floor(i / w) - h * p.y;
    if (shape === 'drop') f[i] = s * 0.32 - Math.sqrt(x * x + y * y);
    else if (shape === 'dots') {
      const step = s * 0.21;
      const dx = x - Math.round(clip(x / step + 2, 4)) * step + 2 * step;
      const dy = y - Math.round(clip(y / step + 1, 2) - 1) * step;
      f[i] = s * 0.086 - Math.sqrt(dx * dx + dy * dy);
    } else {
      const u = Math.abs(x) - (shape === 'tile' ? 0.24 * s : half) + r,
        v = Math.abs(y) - 0.24 * s + r;
      let d = r - Math.min(0, Math.max(u, v)) - Math.sqrt(Math.max(0, u) ** 2 + Math.max(0, v) ** 2);
      if (shape === 'liquid') {
        const dx = (i % w) - w * 0.785,
          dy = Math.floor(i / w) - h * 0.295;
        const b = 0.135 * s - Math.sqrt(dx * dx + dy * dy),
          k = p.fusion * s;
        d = Math.max(d, b) + (k > 0 ? Math.max(0, k - Math.abs(d - b)) ** 2 / (4 * k) : 0);
      }
      f[i] = d;
    }
  }
  return f;
}

export function render(
  src: Uint8Array | Uint8ClampedArray,
  w: number,
  h: number,
  f: Float32Array,
  p: Optics,
  pass: Pass,
  scale = Math.min(w, h),
  preserveAlpha = false,
) {
  const pixels = w * h,
    out = new Uint8ClampedArray(pixels * 4);
  const depth = Math.max(1, p.depth * scale),
    angle = (p.light * Math.PI) / 180;
  const lx = Math.cos(angle),
    ly = Math.sin(angle);
  const tint = [1, 3, 5].map((i) => parseInt(p.tint.slice(i, i + 2), 16));
  const offsetX = Math.round(lx * scale * 0.022),
    offsetY = Math.round(ly * scale * 0.022);
  // Filter premultiplied colour and coverage together at transparent edges.
  const transparent = preserveAlpha && pass === 'layer';
  const bg = transparent || (p.frost > 0 && (pass === 'composite' || pass === 'layer')) ? src.slice() : src;
  if (transparent)
    for (let k = 0; k < bg.length; k += 4) {
      const opacity = bg[k + 3] / 255;
      for (let c = 0; c < 3; c++) bg[k + c] = Math.round(bg[k + c] * opacity);
    }
  const blur = Math.round(p.frost * scale);
  if (blur && (pass === 'composite' || pass === 'layer')) {
    const channel = new Float32Array(pixels);
    for (let c = 0; c < (transparent ? 4 : 3); c++) {
      for (let i = 0; i < pixels; i++) channel[i] = bg[4 * i + c];
      smooth(channel, w, h, blur);
      smooth(channel, w, h, blur);
      for (let i = 0; i < pixels; i++) bg[4 * i + c] = channel[i];
    }
  }
  for (let i = 0; i < pixels; i++) {
    const x = i % w,
      y = Math.floor(i / w),
      k = 4 * i,
      d = f[i],
      a = clip(d + 0.5);
    const shadow =
      p.shadow *
      Math.exp(Math.min(0, f[clip(y + offsetY, h - 1) * w + clip(x + offsetX, w - 1)]) / (scale * 0.032)) *
      (1 - a);
    if (pass === 'shadow') {
      out[k + 3] = 255 * shadow;
      continue;
    }
    if (pass === 'mask') {
      out[k] = out[k + 1] = out[k + 2] = 255 * a;
      out[k + 3] = 255;
      continue;
    }
    if (!a && pass !== 'map') {
      if (pass === 'composite') {
        for (let c = 0; c < 3; c++) out[k + c] = src[k + c] * (1 - shadow);
        out[k + 3] = 255;
      } else if (pass === 'layer') out[k + 3] = 255 * shadow;
      continue;
    }
    const nx = (f[x ? i - 1 : i] - f[x < w - 1 ? i + 1 : i]) * 0.5;
    const ny = (f[y ? i - w : i] - f[y < h - 1 ? i + w : i]) * 0.5;
    const t = clip(1 - d / depth),
      shift = p.bend * scale * t * t;
    if (pass === 'map') {
      out[k] = 128 - (127 * nx * shift * a) / (0.25 * scale);
      out[k + 1] = 128 - (127 * ny * shift * a) / (0.25 * scale);
      out[k + 2] = 128;
      out[k + 3] = 255;
      continue;
    }
    const dot = nx * lx + ny * ly,
      gleam = Math.abs(dot) ** 5;
    const rim = Math.exp(-Math.max(0, d) / Math.max(0.8, scale * 0.004));
    const shine = clip(
      p.shine *
        ((0.24 + gleam) * rim +
          (0.04 + gleam * 0.37) * Math.exp(-(((t - 0.74) * 5) ** 2)) +
          0.1 * Math.max(0, dot) * t),
    );
    const shade = 0.36 * t * t,
      alpha = 1 - (1 - shade) * (1 - p.density) * (1 - shine);
    let coverage = 1;
    if (transparent) {
      const u = clip(x - nx * shift, w - 1),
        v = clip(y - ny * shift, h - 1);
      const X = Math.floor(u),
        Y = Math.floor(v),
        dx = u - X,
        dy = v - Y;
      const l = (Y * w + X) * 4 + 3,
        right = X < w - 1 ? 4 : 0,
        down = Y < h - 1 ? 4 * w : 0;
      coverage =
        (((1 - dx) * bg[l] + dx * bg[l + right]) * (1 - dy) +
          ((1 - dx) * bg[l + down] + dx * bg[l + down + right]) * dy) /
        255;
    }
    const layerAlpha = (alpha + (1 - alpha) * coverage) * a + shadow;
    for (let c = 0; c < 3; c++) {
      const coat = tint[c] * p.density * (1 - shine) + 255 * shine;
      if (pass === 'rim') {
        out[k + c] = coat / Math.max(0.0001, alpha);
        continue;
      }
      const warp = shift * (1 + (c - 1) * p.dispersion);
      const u = clip(x - nx * warp, w - 1),
        v = clip(y - ny * warp, h - 1);
      const X = Math.floor(u),
        Y = Math.floor(v),
        dx = u - X,
        dy = v - Y;
      const l = (Y * w + X) * 4 + c,
        right = X < w - 1 ? 4 : 0,
        down = Y < h - 1 ? 4 * w : 0;
      const sample =
        ((1 - dx) * bg[l] + dx * bg[l + right]) * (1 - dy) +
        ((1 - dx) * bg[l + down] + dx * bg[l + down + right]) * dy;
      const glass = sample * (1 - alpha) + coat;
      out[k + c] =
        pass === 'layer'
          ? (glass * a) / Math.max(1e-8, layerAlpha)
          : glass * a + src[k + c] * (1 - a - shadow);
    }
    out[k + 3] = pass === 'rim' ? 255 * alpha * a : pass === 'layer' ? 255 * layerAlpha : 255;
  }
  return out;
}
