export type Point = [number, number];
export type Box = { x: number; y: number; w: number; h: number };
export const preset = {
  mode: 'shards' as 'shards' | 'trail' | 'pulse',
  kind: 'triangle' as 'triangle' | 'block' | 'strip',
  angle: -12,
  length: 48,
  start: 42,
  spread: 24,
  turn: 52,
  fade: 35,
  count: 220,
  seed: 17,
  lineStyle: 'solid' as 'solid' | 'dash' | 'dot' | 'mix',
  offset: 0,
  bands: 5,
  gap: 4,
  width: 40,
  color: '#39d9ff',
  accent: '#ff427c',
  original: false,
};
export type Settings = typeof preset;
export const unit = (n: number) => Math.min(1, Math.max(0, n));
function generator(seed: number) {
  let z = seed >>> 0;
  return () => {
    z = (Math.imul(z, 1664525) + 1013904223) >>> 0;
    return z / 4294967296;
  };
}
export function direction(p: Settings) {
  const a = (p.angle * Math.PI) / 180;
  return { u: Math.cos(a), v: Math.sin(a) };
}
export function fragments(b: Box, p: Settings) {
  const rand = generator(p.seed),
    { u, v } = direction(p);
  const { x, y, w, h } = b,
    s = Math.max(w, h);
  const nx = Math.max(1, Math.round(Math.sqrt((p.count * w) / h / (p.kind === 'triangle' ? 2 : 1))));
  const cols = Math.min(p.count, p.kind === 'strip' ? Math.max(1, Math.round(nx / 3)) : nx);
  const rows = Math.max(1, Math.round(p.count / cols / (p.kind === 'triangle' ? 2 : 1)));
  const grid = Array.from({ length: rows + 1 }, (_, j) =>
    Array.from({ length: cols + 1 }, (_, i): Point => {
      const jitter = p.kind === 'triangle' ? 0.6 : 0;
      return [
        x + ((i + (i && i < cols ? (rand() - 0.5) * jitter : 0)) * w) / cols,
        y + ((j + (j && j < rows ? (rand() - 0.5) * jitter : 0)) * h) / rows,
      ];
    }),
  );
  const cells: Point[][] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = grid[j][i],
        c = grid[j + 1][i + 1],
        d = grid[j + 1][i],
        e = grid[j][i + 1];
      if (p.kind !== 'triangle') cells.push([a, e, c, d]);
      else if (rand() < 0.5) cells.push([a, e, c], [a, c, d]);
      else cells.push([a, e, d], [e, c, d]);
    }
  return cells.map((points) => {
    const cx = points.reduce((n, a) => n + a[0], 0) / points.length;
    const cy = points.reduce((n, a) => n + a[1], 0) / points.length;
    const progress =
      0.5 + ((cx - x - w / 2) * u + (cy - y - h / 2) * v) / (Math.abs(u) * w + Math.abs(v) * h);
    const t = unit((progress - p.start / 100 + (rand() - 0.5) * 0.16) / (1 - p.start / 100));
    const distance = (t * (0.1 + 0.9 * rand()) * p.length * s) / 100;
    const side = (distance * (rand() - 0.5) * p.spread) / 50;
    const a = (t * (rand() - 0.5) * 2 * p.turn * Math.PI) / 180;
    const cos = Math.cos(a),
      sin = Math.sin(a);
    const dx = cx + distance * u - side * v - cos * cx + sin * cy,
      dy = cy + distance * v + side * u - sin * cx - cos * cy;
    return {
      points,
      cos,
      sin,
      dx,
      dy,
      moving: t > 0 && !!(p.length || p.turn || p.fade),
      alpha: 1 - (t * p.fade) / 100,
    };
  });
}

// Project the silhouette onto a line perpendicular to travel. Keep the last
// visible source pixel in each band so the streaks inherit the artwork's colors.
export function trails(rgba: ArrayLike<number>, mask: Uint8Array, w: number, b: Box, p: Settings) {
  const { u, v } = direction(p),
    rand = generator(p.seed);
  const step = (b.w * Math.abs(v) + b.h * Math.abs(u)) / p.count;
  const origin = -v * (b.x + (v > 0 ? b.w : 0)) + u * (b.y + (u < 0 ? b.h : 0));
  const edges = new Map<number, { d: number; i: number }>();
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] < 128) continue;
    const x = (i % w) + 0.5,
      y = Math.floor(i / w) + 0.5;
    const j = Math.floor((-v * x + u * y - origin) / step),
      d = u * x + v * y;
    if (d > (edges.get(j)?.d ?? -Infinity)) edges.set(j, { d, i });
  }
  return [...edges.values()].map(({ i }) => {
    const x = (i % w) + 0.5,
      y = Math.floor(i / w) + 0.5;
    const l = ((Math.max(b.w, b.h) * p.length) / 100) * (0.06 + rand() ** 1.6);
    const r = step * (0.12 + 0.38 * rand()),
      s = r * (1 - p.spread / 100);
    const point = (a: number, b: number): Point => [x + a * u - b * v, y + a * v + b * u];
    return {
      points: [point(-r, -r), point(l, -s), point(l, s), point(-r, r)],
      x,
      y,
      l,
      rgb: [rgba[4 * i], rgba[4 * i + 1], rgba[4 * i + 2]],
    };
  });
}
