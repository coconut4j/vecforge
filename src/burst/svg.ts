import { field, defaults } from '../glass/optics';
import DOMPurify from 'dompurify';
import { simplifyMaskLoops, traceMaskLoops } from '../core/silhouette';
import { direction, fragments, trails, type Settings, type Point } from './geometry';

const W = 1400,
  H = 900;
const fmt = (n: number) => +n.toFixed(4);
const path = (pts: Point[]) => 'M' + pts.map(([x, y]) => fmt(x) + ' ' + fmt(y)).join('L') + 'Z';
const svg = (content: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${content}</svg>`;
export const blob = (xml: string) => new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
export const sample = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 780 510">
<defs><linearGradient id="ice" x2="0.8" y2="1"><stop stop-color="#fcffff"/><stop offset=".5" stop-color="#4feaff"/><stop offset="1" stop-color="#455bff"/></linearGradient></defs>
<g transform="translate(90 20) skewX(-15)">
<path fill="#ff3166" d="M20 80H640L740 170H180L30 340H-10L100 170Z M160 370H695L560 440H100Z"/>
<path fill="url(#ice)" fill-rule="evenodd" d="M0 112H126L235 284L354 112H465L258 378H170Z M342 378L520 112H739L683 191H564L543 223H649L601 295H494L439 378Z"/>
<path fill="#fff" d="M50 52H460L485 24H125Z M470 52H520L545 24H495Z M536 52H586L611 24H561Z M80 461H530L510 484H60Z"/>
</g></svg>`;

async function decode(b: Blob) {
  const url = URL.createObjectURL(b),
    img = new Image();
  try {
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function vector(raw: string) {
  // Inline only passive geometry. Reject external resources and embedded bitmaps.
  const clean = DOMPurify.sanitize(raw.replaceAll('vfFX-', 'vfInput-vfFX-'), {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_TAGS: ['use'],
    FORBID_TAGS: [
      'script',
      'foreignObject',
      'style',
      'image',
      'feImage',
      'animate',
      'set',
      'animateTransform',
    ],
  });
  const doc = new DOMParser().parseFromString(clean, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.querySelector('parsererror'))
    throw Error('SVG 格式无效，请导出为标准 SVG。');
  if (/<(?:style|image|feImage)\b/i.test(raw))
    throw Error('请先将 SVG 的样式转为内联属性，并移除嵌入位图。');
  for (const el of [root, ...root.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      if (a.localName === 'href' && !a.value.startsWith('#')) throw Error('请移除外部链接。');
      if (a.localName === 'style' || /url\s*\(/i.test(a.value)) {
        if (/[@\\]|\/\*|url\s*\(/i.test(a.value.replace(/url\(\s*['"]?#[\w:.-]+['"]?\s*\)/gi, '')))
          throw Error('仅支持内部 SVG 引用。');
      }
    }
    if (el.id.startsWith('vfFX-')) throw Error('SVG 含保留 ID，请更改 vfFX- 前缀。');
  }
  const vb = root.getAttribute('viewBox')?.trim().split(/[ ,]+/).map(Number);
  const w = vb?.[2] ?? parseFloat(root.getAttribute('width') || ''),
    h = vb?.[3] ?? parseFloat(root.getAttribute('height') || '');
  if (!(w > 0 && h > 0 && Number.isFinite(w + h))) throw Error('SVG 缺少有效的 viewBox 或宽高。');
  if (!vb) root.setAttribute('viewBox', `0 0 ${w} ${h}`);
  return { root, w, h };
}
export async function prepare(input: File | string) {
  const isVector = typeof input === 'string' || /\.svg$/i.test(input.name);
  let content: string;
  const fit = (w: number, h: number) => {
    const k = Math.min(820 / w, 540 / h);
    return { x: (W - w * k) / 2, y: (H - h * k) / 2, width: w * k, height: h * k };
  };
  if (isVector) {
    const { root, w, h } = vector(typeof input === 'string' ? input : await input.text());
    for (const [key, n] of Object.entries(fit(w, h))) root.setAttribute(key, String(n));
    content = new XMLSerializer().serializeToString(root);
  } else {
    const img = await decode(input as File);
    const { x, y, width, height } = fit(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    const ratio = Math.min(1, 4096 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.max(1, img.naturalWidth * ratio);
    c.height = Math.max(1, img.naturalHeight * ratio);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    content = `<image x="${x}" y="${y}" width="${width}" height="${height}" xlink:href="${c.toDataURL()}"/>`;
  }
  const img = await decode(blob(svg(content)));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const rgba = ctx.getImageData(0, 0, W, H).data,
    mask = new Uint8Array(W * H);
  let x = W,
    y = H,
    r = 0,
    b = 0;
  for (let i = 0; i < mask.length; i++) {
    if (rgba[4 * i + 3] < 32) continue;
    mask[i] = 255;
    const u = i % W,
      v = Math.floor(i / W);
    x = Math.min(x, u);
    y = Math.min(y, v);
    r = Math.max(r, u + 1);
    b = Math.max(b, v + 1);
  }
  if (x >= r) throw Error('没有识别到可见轮廓。');
  return {
    content,
    rgba,
    mask,
    isVector,
    box: { x, y, w: r - x, h: b - y },
    outline: '',
    distance: null as Float32Array | null,
    contours: new Map<number, string>(),
  };
}
export type Art = Awaited<ReturnType<typeof prepare>>;
export function compose(art: Art, p: Settings, effectsOnly: boolean, zoom: number) {
  const use = '<use xlink:href="#vfFX-art"/>';
  let defs = '',
    fx = '',
    base = effectsOnly ? '' : use;
  if (p.mode === 'shards') {
    let stable = '';
    fragments(art.box, p).forEach(({ points, cos, sin, dx, dy, moving, alpha }, i) => {
      if (!moving) {
        stable += path(points);
        return;
      }
      defs += `<clipPath id="vfFX-${i}"><path d="${path(points)}"/></clipPath>`;
      fx += `<g opacity="${fmt(alpha)}" transform="matrix(${[cos, sin, -sin, cos, dx, dy].map(fmt).join(' ')})"><g clip-path="url(#vfFX-${i})">${use}</g></g>`;
    });
    if (!p.original && !effectsOnly) {
      defs += `<clipPath id="vfFX-core"><path d="${stable}"/></clipPath>`;
      base = stable ? `<g clip-path="url(#vfFX-core)">${use}</g>` : '';
    }
  } else if (p.mode === 'trail') {
    const { u, v } = direction(p);
    trails(art.rgba, art.mask, W, art.box, p).forEach(({ points, x, y, l, rgb }, i) => {
      const color = 'rgb(' + rgb.join(',') + ')';
      defs += `<linearGradient id="vfFX-${i}" gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${fmt(x + u * l)}" y2="${fmt(y + v * l)}"><stop stop-color="${color}"/><stop offset="1" stop-color="${color}" stop-opacity="${1 - p.fade / 100}"/></linearGradient>`;
      fx += `<path d="${path(points)}" fill="url(#vfFX-${i})"/>`;
    });
  } else {
    if (!art.outline)
      art.outline = simplifyMaskLoops(traceMaskLoops(art.mask, W, H))
        .map(path)
        .join('');
    const gap = (Math.min(art.box.w, art.box.h) * p.gap) / 100;
    for (let i = p.bands; i > 0; i--) {
      const d = i * gap,
        thick = (gap * p.width) / 100;
      const { u, v } = direction(p);
      const offset = (d * p.offset) / 100;
      const attrs = `transform="translate(${fmt(u * offset)} ${fmt(v * offset)})" opacity="${fmt(1 - (((i - 1) / p.bands) * p.fade) / 100)}"`;
      const color = i % 2 ? p.color : p.accent;
      const style = p.lineStyle === 'mix' ? ['dot', 'solid', 'dash'][i % 3] : p.lineStyle;
      if (style === 'solid') {
        defs += `<mask id="vfFX-${i}" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><use xlink:href="#vfFX-outline" fill="white" stroke="white" stroke-width="${2 * d}"/><use xlink:href="#vfFX-outline" fill="black" stroke="black" stroke-width="${2 * (d - thick)}"/></mask>`;
        fx += `<rect width="${W}" height="${H}" fill="${color}" ${attrs} mask="url(#vfFX-${i})"/>`;
      } else {
        const radius = Math.round(d - thick / 2);
        if (!art.contours.has(radius)) {
          const f = (art.distance ??= field(W, H, defaults, 'custom', art.mask));
          const expanded = Uint8Array.from(f, (n) => (n >= -radius ? 1 : 0));
          if (art.contours.size > 40) art.contours.clear();
          art.contours.set(
            radius,
            simplifyMaskLoops(traceMaskLoops(expanded, W, H))
              .map(path)
              .join(''),
          );
        }
        const dash = style === 'dot' ? '0.01 ' + thick * 2.4 : thick * 3 + ' ' + thick * 2;
        fx += `<path d="${art.contours.get(radius)}" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="${thick}" stroke-dasharray="${dash}" ${attrs}/>`;
      }
    }
    defs += `<path id="vfFX-outline" stroke-linejoin="round" fill-rule="evenodd" d="${art.outline}"/>`;
  }
  if (!effectsOnly || p.mode === 'shards') defs += `<g id="vfFX-art">${art.content}</g>`;
  return svg(
    `<defs>${defs}</defs><g transform="translate(700 450) scale(${zoom / 100}) translate(-700 -450)">${p.mode === 'shards' ? base + fx : fx + base}</g>`,
  );
}
