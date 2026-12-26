import svgpath from 'svgpath';
import { simplifyMaskLoops, traceMaskLoops } from '../core/silhouette';
import { envelope, palettes, stops, type Params } from './kernel';
export const W = 1400,
  H = 760;
const fmt = (v: number) => +v.toFixed(2);
export const wrap = (s: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>`;
export function sheet(w = W, h = H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
}
export function letters(word: string, font: string, tracking: number) {
  const c = sheet(W * 2, H * 2);
  c.font = '900 540px ' + font;
  c.letterSpacing = tracking + 'px';
  const str = word.trim() || 'FLOW';
  const m = c.measureText(str);
  const s = Math.min(
    2350 / (m.actualBoundingBoxLeft + m.actualBoundingBoxRight || m.width),
    550 / (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || 540),
  );
  c.translate(W, H);
  c.scale(s, s);
  c.fillText(
    str,
    (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
    (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
  );
  return c;
}
export function outline(c: CanvasRenderingContext2D) {
  const { width: w, height: h } = c.canvas,
    data = c.getImageData(0, 0, w, h).data,
    mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] >= 96 ? 1 : 0;
  return simplifyMaskLoops(traceMaskLoops(mask, w, h))
    .map((loop) => 'M' + loop.map(([x, y]) => fmt((x * W) / w) + ' ' + fmt((y * H) / h)).join('L') + 'Z')
    .join('');
}
type Point = (x: number, y: number) => number[];
// Subdivide straight segments too, so a long horizontal stroke can bend.
function bend(d: string, project: Point) {
  const path = svgpath(d).abs().unshort().unarc();
  if (path.err) throw Error('路径解析失败，请将图形转为路径。');
  let sx = 0,
    sy = 0,
    out = '';
  const pair = (x: number, y: number) => project(x, y).map(fmt).join(' ');
  path.iterate((seg, _, x, y) => {
    const type = seg[0],
      a = seg.slice(1) as number[];
    if (type === 'M') {
      sx = a[0];
      sy = a[1];
      out += 'M' + pair(sx, sy);
      return;
    }
    const close = type.toUpperCase() === 'Z';
    const X = close ? sx : type === 'V' ? x : type === 'H' ? a[0] : a[a.length - 2];
    const Y = close ? sy : type === 'H' ? y : a[a.length - 1];
    const n = Math.min(
      1600,
      Math.max(type === 'C' || type === 'Q' ? 24 : 1, Math.ceil(Math.hypot(X - x, Y - y) / 4)),
    );
    for (let i = 1; i <= n; i++) {
      const t = i / n,
        u = 1 - t;
      const coord = (v: number, z: number, j: number) =>
        type === 'C'
          ? u ** 3 * v + 3 * u * u * t * a[j] + 3 * u * t * t * a[j + 2] + t ** 3 * z
          : type === 'Q'
            ? u * u * v + 2 * u * t * a[j] + t * t * z
            : u * v + t * z;
      out += 'L' + pair(coord(x, X, 0), coord(y, Y, 1));
    }
    if (close) out += 'Z';
  });
  return out;
}
export function title(d: string, p: Params, ink: string, accent: string, repeat: number) {
  const warped = bend(d, (x, y) => {
    const [off, k] = envelope((x - 700) / 1180 + 0.5, p);
    const Y = 380 + (y - 380) * k + off * 275;
    return [x - ((Y - 380) * p.angle) / 100, Y];
  });
  return wrap(
    `<defs><path id="word" fill-rule="evenodd" d="${warped}"/></defs>` +
      Array.from(
        { length: repeat },
        (_, i) =>
          `<use href="#word" transform="translate(${(repeat - i) * 3} ${(repeat - i) * 8})" fill="none" stroke="${accent}" stroke-width="2" opacity="${(i + 1) / repeat}"/>`,
      ).join('') +
      `<use href="#word" fill="${ink}"/>`,
  );
}
export function metal(d: string, p: Params) {
  const colors = palettes[p.finish];
  const grad = (id: string, rev: boolean) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1" gradientTransform="rotate(${p.angle - 90} .5 .5)">${colors.map((color, i) => `<stop offset="${stops[i]}" stop-color="${rev ? colors[colors.length - i - 1] : color}"/>`).join('')}</linearGradient>`;
  const bevel = p.bevel * 2;
  const waves = Array.from({ length: 4 }, (_, i) => {
    const y = 300 + i * 52,
      delta = p.amount * 1.6 * Math.cos(((p.phase + i * 24) * Math.PI) / 180);
    return `<path d="M-100 ${y} Q300 ${y + delta} 700 ${y} T1500 ${y} v${i % 2 ? 7 : 28} Q1100 ${y - delta + 10} 700 ${y + 10} T-100 ${y + 10}Z" fill="${i % 2 ? 'white' : colors[0]}" opacity=".36"/>`;
  }).join('');
  return wrap(`<defs>${grad('face', false)}${grad('rim', true)}<path id="form" d="${d}" fill-rule="evenodd"/><clipPath id="cut"><use href="#form" clip-rule="evenodd"/></clipPath></defs>
 <g stroke-linejoin="round"><use href="#form" transform="translate(0 ${bevel * 0.52})" fill="${colors[0]}" stroke="${colors[0]}" stroke-width="${bevel * 0.4}"/>
 <use href="#form" fill="url(#face)" stroke="url(#rim)" stroke-width="${bevel * 0.42}"/>
 <g clip-path="url(#cut)">${waves}<use href="#form" fill="none" stroke="url(#rim)" stroke-width="${bevel}"/></g>
 <use href="#form" fill="none" stroke="${colors[2]}" stroke-width="1.7"/></g>`);
}
