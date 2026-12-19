import { clamp, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';
import { setParamGroups } from './designControls';

type StickerType = 'bubbleHeart' | 'bubbleStar' | 'bubbleBang' | 'heart' | 'star' | 'plus';
type TailDir = 'bl' | 'br' | 'none';

// Integer palette codes used while composing the pixel grid.
const SHADOW = 1;
const BORDER = 2;
const INK = 3;
const PRIMARY = 4;
const FILL = 5;
const ACCENT = 6;
const SHADE = 7;
const HIGHLIGHT = 8;

const HEART_TEMPLATE = [
  '  ###   ###  ',
  ' ##### ##### ',
  '#############',
  '#############',
  '#############',
  ' ########### ',
  '  #########  ',
  '   #######   ',
  '    #####    ',
  '     ###     ',
  '      #      ',
];

const at = (x: number, y: number, N: number) => y * N + x;
const inBounds = (x: number, y: number, N: number) => x >= 0 && y >= 0 && x < N && y < N;

function dilate(mask: Uint8Array, N: number, radius: number): Uint8Array {
  const out = new Uint8Array(N * N);
  if (radius <= 0) return mask.slice();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (!mask[at(x, y, N)]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (inBounds(nx, ny, N)) out[at(nx, ny, N)] = 1;
        }
      }
    }
  }
  return out;
}

function erode(mask: Uint8Array, N: number, radius: number): Uint8Array {
  const out = new Uint8Array(N * N);
  if (radius <= 0) return mask.slice();
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let solid = 1;
      for (let dy = -radius; dy <= radius && solid; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny, N) || !mask[at(nx, ny, N)]) {
            solid = 0;
            break;
          }
        }
      }
      out[at(x, y, N)] = solid;
    }
  }
  return out;
}

function paintMask(layers: Uint8Array, mask: Uint8Array, code: number): void {
  for (let i = 0; i < layers.length; i++) {
    if (mask[i]) layers[i] = code;
  }
}

function shiftPaint(layers: Uint8Array, mask: Uint8Array, N: number, dx: number, dy: number, code: number): void {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (!mask[at(x, y, N)]) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (inBounds(nx, ny, N)) layers[at(nx, ny, N)] = code;
    }
  }
}

function isBubbleType(t: StickerType): boolean {
  return t === 'bubbleHeart' || t === 'bubbleStar' || t === 'bubbleBang';
}

function insideTriangle(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function roundedRectMask(N: number, x0: number, y0: number, x1: number, y1: number, radius: number): Uint8Array {
  const mask = new Uint8Array(N * N);
  const r = Math.max(0, radius);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (!inBounds(x, y, N)) continue;
      const dl = x - x0;
      const dr = x1 - x;
      const dt = y - y0;
      const db = y1 - y;
      let inside = true;
      if (r > 0) {
        if (dl < r && dt < r) {
          const cx = x0 + r - 0.5;
          const cy = y0 + r - 0.5;
          inside = Math.hypot(x - cx, y - cy) <= r;
        } else if (dr < r && dt < r) {
          const cx = x1 - r + 0.5;
          const cy = y0 + r - 0.5;
          inside = Math.hypot(x - cx, y - cy) <= r;
        } else if (dl < r && db < r) {
          const cx = x0 + r - 0.5;
          const cy = y1 - r + 0.5;
          inside = Math.hypot(x - cx, y - cy) <= r;
        } else if (dr < r && db < r) {
          const cx = x1 - r + 0.5;
          const cy = y1 - r + 0.5;
          inside = Math.hypot(x - cx, y - cy) <= r;
        }
      }
      if (inside) mask[at(x, y, N)] = 1;
    }
  }
  return mask;
}

function buildBubbleMask(N: number, tailDir: TailDir): { mask: Uint8Array; x0: number; x1: number; y0: number; y1: number } {
  const x0 = Math.round(N * 0.1);
  const x1 = Math.round(N * 0.9) - 1;
  const y0 = Math.round(N * 0.08);
  const y1 = Math.round(N * 0.64);
  const r = Math.max(2, Math.round(N * 0.06));
  const mask = roundedRectMask(N, x0, y0, x1, y1, r);

  if (tailDir !== 'none') {
    const tipY = Math.round(N * 0.87);
    const baseW = Math.round(N * 0.23);
    const baseY = y1 + 0.1;
    let ax: number, ay: number, bx: number, by: number, cx: number, cy: number;
    if (tailDir === 'bl') {
      ax = x0 + baseW;
      ay = baseY;
      bx = x0 + Math.round(N * 0.04);
      by = baseY;
      cx = x0 - Math.round(N * 0.012);
      cy = tipY;
    } else {
      ax = x1 - baseW;
      ay = baseY;
      bx = x1 - Math.round(N * 0.04);
      by = baseY;
      cx = x1 + Math.round(N * 0.012);
      cy = tipY;
    }
    for (let y = Math.floor(y1); y <= tipY + 1; y++) {
      for (let x = 0; x < N; x++) {
        if (insideTriangle(x + 0.5, y + 0.5, ax, ay, bx, by, cx, cy)) {
          mask[at(x, y, N)] = 1;
        }
      }
    }
  }
  return { mask, x0, x1, y0, y1 };
}

function stampHeart(
  N: number,
  centerX: number,
  centerY: number,
  width: number
): { mask: Uint8Array; box: { x0: number; y0: number; w: number; h: number } } {
  const mask = new Uint8Array(N * N);
  const rows = HEART_TEMPLATE.length;
  const cols = HEART_TEMPLATE[0].length;
  const w = Math.max(7, Math.round(width));
  const h = Math.max(6, Math.round((w * rows) / cols));
  const x0 = Math.round(centerX - w / 2);
  const y0 = Math.round(centerY - h / 2);
  for (let r = 0; r < h; r++) {
    const tr = Math.min(rows - 1, Math.floor(((r + 0.5) * rows) / h));
    for (let c = 0; c < w; c++) {
      const tc = Math.min(cols - 1, Math.floor(((c + 0.5) * cols) / w));
      if (HEART_TEMPLATE[tr][tc] === '#') {
        const x = x0 + c;
        const y = y0 + r;
        if (inBounds(x, y, N)) mask[at(x, y, N)] = 1;
      }
    }
  }
  return { mask, box: { x0, y0, w, h } };
}

function stampSparkle(N: number, centerX: number, centerY: number, diameter: number): Uint8Array {
  const mask = new Uint8Array(N * N);
  const half = diameter / 2;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5 - centerX) / half;
      const v = (y + 0.5 - centerY) / half;
      if (Math.abs(u) > 1 || Math.abs(v) > 1) continue;
      if (Math.pow(Math.abs(u), 0.56) + Math.pow(Math.abs(v), 0.56) <= 1.02) {
        mask[at(x, y, N)] = 1;
      }
    }
  }
  return mask;
}

function stampPlus(N: number, cx: number, cy: number): Uint8Array {
  const mask = new Uint8Array(N * N);
  const armW = Math.max(3, Math.round(N * 0.2));
  const len = Math.max(9, Math.round(N * 0.64));
  const x0 = Math.round(cx - len / 2);
  const y0 = Math.round(cy - len / 2);
  const ax0 = Math.round(cx - armW / 2);
  const ay0 = Math.round(cy - armW / 2);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const inH = x >= x0 && x < x0 + len && y >= ay0 && y < ay0 + armW;
      const inV = y >= y0 && y < y0 + len && x >= ax0 && x < ax0 + armW;
      if (inH || inV) mask[at(x, y, N)] = 1;
    }
  }
  return mask;
}

function stampBang(N: number, cx: number, cy: number): Uint8Array {
  const mask = new Uint8Array(N * N);
  const w = Math.max(2, Math.round(N * 0.065));
  const x0 = Math.round(cx - w / 2);
  const barY0 = Math.round(N * 0.2);
  const barY1 = Math.round(N * 0.39);
  const dotY0 = Math.round(N * 0.45);
  const dot = Math.max(2, w);
  for (let y = barY0; y < barY1; y++) {
    for (let x = x0; x < x0 + w; x++) if (inBounds(x, y, N)) mask[at(x, y, N)] = 1;
  }
  for (let y = dotY0; y < dotY0 + dot; y++) {
    for (let x = x0; x < x0 + w; x++) if (inBounds(x, y, N)) mask[at(x, y, N)] = 1;
  }
  return mask;
}

/** Add two top-left highlight squares and a bottom-right shade rim to a heart mask. */
function applyHeartDetails(
  layers: Uint8Array,
  heartMask: Uint8Array,
  box: { x0: number; y0: number; w: number; h: number },
  N: number,
  highlight: boolean,
  shade: boolean
): void {
  const { x0, y0, w, h } = box;
  if (shade) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const i = at(x, y, N);
        if (!heartMask[i] || layers[i] !== ACCENT && layers[i] !== PRIMARY) continue;
        const dx = x - x0;
        const dy = y - y0;
        if (dx + dy < (w + h) * 0.42) continue;
        // Darker rim on the bottom / right-facing edge.
        const rightOut = x + 1 >= N || !heartMask[i + 1];
        const bottomOut = y + 1 >= N || !heartMask[i + N];
        const leftOut = x - 1 < 0 || !heartMask[i - 1];
        if (rightOut || bottomOut || (leftOut && dy > h * 0.5)) layers[i] = SHADE;
      }
    }
  }
  if (highlight) {
    // Two distinct highlight pixels on the upper-left lobe (classic pixel heart).
    const targets = [
      { tx: x0 + Math.round(w * 0.2), ty: y0 + Math.round(h * 0.17) },
      { tx: x0 + Math.round(w * 0.35), ty: y0 + Math.round(h * 0.17) },
    ];
    const used: number[] = [];
    for (const target of targets) {
      let best = -1;
      let bestScore = Infinity;
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = at(x, y, N);
          if (!heartMask[i] || used.includes(i)) continue;
          if (layers[i] !== ACCENT && layers[i] !== PRIMARY && layers[i] !== SHADE) continue;
          const score = Math.hypot(x - target.tx, y - target.ty);
          if (score < bestScore) {
            bestScore = score;
            best = i;
          }
        }
      }
      if (best >= 0) {
        layers[best] = HIGHLIGHT;
        used.push(best);
      }
    }
  }
}

function cellRectPath(x: number, y: number, w: number, h: number, r: number): string {
  if (r <= 0.01) return `M ${fmt(x)} ${fmt(y)} H ${fmt(x + w)} V ${fmt(y + h)} H ${fmt(x)} Z`;
  const rr = Math.min(r, w / 2, h / 2);
  return [
    `M ${fmt(x + rr)} ${fmt(y)}`,
    `H ${fmt(x + w - rr)}`,
    `Q ${fmt(x + w)} ${fmt(y)} ${fmt(x + w)} ${fmt(y + rr)}`,
    `V ${fmt(y + h - rr)}`,
    `Q ${fmt(x + w)} ${fmt(y + h)} ${fmt(x + w - rr)} ${fmt(y + h)}`,
    `H ${fmt(x + rr)}`,
    `Q ${fmt(x)} ${fmt(y + h)} ${fmt(x)} ${fmt(y + h - rr)}`,
    `V ${fmt(y + rr)}`,
    `Q ${fmt(x)} ${fmt(y)} ${fmt(x + rr)} ${fmt(y)} Z`,
  ].join(' ');
}

function renderPixelGrid(
  scene: SceneBuilder,
  layers: Uint8Array,
  N: number,
  palette: Record<number, string>,
  pixelShape: string
): void {
  const cell = Math.max(5, Math.floor(880 / (N + 4)));
  const span = cell * N;
  const ox = Math.round((1000 - span) / 2);
  const oy = Math.round((1000 - span) / 2);
  const rounded = pixelShape === 'rounded';
  const circle = pixelShape === 'circle';

  for (const code of [SHADOW, BORDER, INK, PRIMARY, FILL, ACCENT, SHADE, HIGHLIGHT]) {
    const color = palette[code];
    if (!color) continue;
    let d = '';
    if (!rounded && !circle) {
      for (let y = 0; y < N; y++) {
        let x = 0;
        while (x < N) {
          if (layers[at(x, y, N)] !== code) {
            x++;
            continue;
          }
          const start = x;
          while (x < N && layers[at(x, y, N)] === code) x++;
          d += `${cellRectPath(ox + start * cell, oy + y * cell, (x - start) * cell, cell, 0)} `;
        }
      }
    } else {
      const inset = circle ? cell * 0.045 : 0;
      const radius = circle ? cell * 0.455 : cell * 0.23;
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (layers[at(x, y, N)] !== code) continue;
          d += `${cellRectPath(ox + x * cell + inset, oy + y * cell + inset, cell - inset * 2, cell - inset * 2, radius)} `;
        }
      }
    }
    if (d.trim()) scene.path(d, { fill: color });
  }
}

export const pixelStickerGenerator: GeneratorDefinition = {
  id: 'pixelSticker',
  name: '像素对话框贴纸',
  enName: 'Pixel bubble sticker',
  category: 'tech',
  categoryLabel: '像素贴纸',
  description:
    '痛车风像素贴纸工坊：生成像素对话框、像素爱心、自动双白点高光、深色像素轮廓与白边模切贴纸，支持圆角/圆点颗粒与独立图形镂空。',
  params: [
    {
      key: 'stickerType',
      label: '像素贴纸图形',
      type: 'select',
      options: [
        { label: '对话框 · 像素爱心', value: 'bubbleHeart' },
        { label: '对话框 · 像素四芒星', value: 'bubbleStar' },
        { label: '对话框 · 像素感叹号', value: 'bubbleBang' },
        { label: '独立 · 像素爱心', value: 'heart' },
        { label: '独立 · 像素四芒星', value: 'star' },
        { label: '独立 · 像素加号', value: 'plus' },
      ],
    },
    { key: 'gridSize', label: '像素网格精度 (N×N)', type: 'slider', min: 24, max: 56, step: 4 },
    {
      key: 'tailDir',
      label: '对话框尾巴方向',
      type: 'segmented',
      options: [
        { label: '左下', value: 'bl' },
        { label: '右下', value: 'br' },
        { label: '无尾巴', value: 'none' },
      ],
      visibleWhen: (p) => ['bubbleHeart', 'bubbleStar', 'bubbleBang'].includes(p.stickerType),
    },
    {
      key: 'bubbleFrame',
      label: '对话框边框厚度（格）',
      type: 'slider',
      min: 1,
      max: 4,
      step: 1,
      visibleWhen: (p) => ['bubbleHeart', 'bubbleStar', 'bubbleBang'].includes(p.stickerType),
    },
    {
      key: 'hollow',
      label: '独立图形中心镂空',
      type: 'boolean',
      visibleWhen: (p) => ['heart', 'star', 'plus'].includes(p.stickerType),
    },
    {
      key: 'autoHighlight',
      label: '左上角双白点像素高光',
      type: 'boolean',
      visibleWhen: (p) =>
        ['heart', 'bubbleHeart'].includes(p.stickerType) && (p.stickerType === 'bubbleHeart' || !p.hollow),
    },
    {
      key: 'autoShade',
      label: '右下角像素暗部',
      type: 'boolean',
      visibleWhen: (p) =>
        ['heart', 'bubbleHeart'].includes(p.stickerType) && (p.stickerType === 'bubbleHeart' || !p.hollow),
    },
    {
      key: 'pixelShape',
      label: '像素颗粒形状',
      type: 'segmented',
      options: [
        { label: '无缝方格', value: 'square' },
        { label: '圆角软糖', value: 'rounded' },
        { label: 'LED圆点', value: 'circle' },
      ],
    },
    { key: 'outlineWidth', label: '深色像素描边（格）', type: 'slider', min: 0, max: 2, step: 1 },
    { key: 'stickerBorder', label: '外圈白色模切贴纸边', type: 'boolean' },
    { key: 'dropShadow', label: '像素错位硬投影', type: 'boolean' },
    {
      key: 'shadowOffset',
      label: '投影偏移（格）',
      type: 'slider',
      min: 1,
      max: 4,
      step: 1,
      visibleWhen: (p) => p.dropShadow,
    },
    { key: 'primaryColor', label: '气泡边框 / 独立图形主色', type: 'color', colorRole: 'primary' },
    {
      key: 'fillColor',
      label: '气泡内底色',
      type: 'color',
      colorRole: 'bg',
      visibleWhen: (p) => ['bubbleHeart', 'bubbleStar', 'bubbleBang'].includes(p.stickerType),
    },
    {
      key: 'accentColor',
      label: '内部图标主色',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => ['bubbleHeart', 'bubbleStar', 'bubbleBang'].includes(p.stickerType),
    },
    {
      key: 'shadeColor',
      label: '爱心暗部色',
      type: 'color',
      colorRole: 'shadow',
      visibleWhen: (p) =>
        ['heart', 'bubbleHeart'].includes(p.stickerType) &&
        (p.stickerType === 'bubbleHeart' || !p.hollow) &&
        Boolean(p.autoShade),
    },
    {
      key: 'highlightColor',
      label: '像素高光色',
      type: 'color',
      colorRole: 'highlight',
      visibleWhen: (p) =>
        ['heart', 'bubbleHeart'].includes(p.stickerType) &&
        (p.stickerType === 'bubbleHeart' || !p.hollow) &&
        Boolean(p.autoHighlight),
    },
    {
      key: 'outlineColor',
      label: '深色像素描边色',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => (p.outlineWidth ?? 1) > 0,
    },
    {
      key: 'borderColor',
      label: '最外圈白边色',
      type: 'color',
      colorRole: 'sticker',
      visibleWhen: (p) => Boolean(p.stickerBorder),
    },
    {
      key: 'shadowColor',
      label: '错位硬投影色',
      type: 'color',
      colorRole: 'shadow',
      visibleWhen: (p) => Boolean(p.dropShadow),
    },
  ],
  defaultParams: {
    stickerType: 'bubbleHeart',
    gridSize: 40,
    tailDir: 'bl',
    bubbleFrame: 2,
    hollow: false,
    autoHighlight: true,
    autoShade: true,
    pixelShape: 'square',
    outlineWidth: 1,
    stickerBorder: true,
    dropShadow: true,
    shadowOffset: 2,
    primaryColor: '#38bdf8',
    fillColor: '#172554',
    accentColor: '#93c5fd',
    shadeColor: '#2563eb',
    highlightColor: '#ffffff',
    outlineColor: '#0b1026',
    borderColor: '#f8fafc',
    shadowColor: '#020617',
  },
  presets: [
    {
      name: '蓝白像素对话框 · 爱心贴纸',
      params: {},
    },
    {
      name: '粉色气泡 · 双白点像素爱心',
      params: {
        primaryColor: '#ff8fc7',
        fillColor: '#3b0a2a',
        accentColor: '#ffd1e8',
        shadeColor: '#f472b6',
        outlineColor: '#3b0a2a',
        shadowColor: '#1f0718',
      },
    },
    {
      name: '独立像素爱心 · 蓝白高光',
      params: {
        stickerType: 'heart',
        gridSize: 44,
        primaryColor: '#60a5fa',
        shadeColor: '#2563eb',
        outlineColor: '#0f172a',
        shadowColor: '#020617',
      },
    },
    {
      name: '荧光四芒星 · 对话框贴纸',
      params: {
        stickerType: 'bubbleStar',
        primaryColor: '#a3e635',
        fillColor: '#052e16',
        accentColor: '#fde047',
        outlineColor: '#142b0b',
        shadowColor: '#04130a',
      },
    },
    {
      name: '霓虹青像素加号 · 模切贴纸',
      params: {
        stickerType: 'plus',
        gridSize: 36,
        primaryColor: '#2dd4bf',
        shadeColor: '#0f766e',
        outlineColor: '#083344',
        shadowColor: '#042f2e',
      },
    },
    {
      name: '空心像素爱心 · 霓虹描边',
      params: {
        stickerType: 'heart',
        gridSize: 44,
        hollow: true,
        autoHighlight: false,
        autoShade: false,
        primaryColor: '#fb7185',
        outlineColor: '#4c0519',
        shadowColor: '#1f0718',
      },
    },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const N = clamp(Math.round(p.gridSize ?? 40), 20, 64);
    const type = (p.stickerType ?? 'bubbleHeart') as StickerType;
    const bubble = isBubbleType(type);
    const layers = new Uint8Array(N * N);
    const palette: Record<number, string> = {
      [SHADOW]: p.shadowColor || '#020617',
      [BORDER]: p.borderColor || '#f8fafc',
      [INK]: p.outlineColor || '#0b1026',
      [PRIMARY]: p.primaryColor || '#38bdf8',
      [FILL]: p.fillColor || '#172554',
      [ACCENT]: p.accentColor || '#93c5fd',
      [SHADE]: p.shadeColor || '#2563eb',
      [HIGHLIGHT]: p.highlightColor || '#ffffff',
    };
    const cx = (N - 1) / 2;
    const cy = (N - 1) / 2;
    let silhouette: Uint8Array;
    let heartMask: Uint8Array | null = null;
    let heartBox: { x0: number; y0: number; w: number; h: number } | null = null;
    let basePrimary: Uint8Array;
    let bubbleInfo: { mask: Uint8Array; x0: number; x1: number; y0: number; y1: number } | null = null;
    let iconMask: Uint8Array | null = null;

    if (bubble) {
      const frameW = clamp(Math.round(p.bubbleFrame ?? 2), 1, 5);
      bubbleInfo = buildBubbleMask(N, (p.tailDir ?? 'bl') as TailDir);
      silhouette = bubbleInfo.mask;
      basePrimary = bubbleInfo.mask;
      const inner = erode(bubbleInfo.mask, N, frameW);
      const bcx = (bubbleInfo.x0 + bubbleInfo.x1) / 2;
      const bcy = (bubbleInfo.y0 + bubbleInfo.y1) / 2;
      if (type === 'bubbleHeart') {
        const stamped = stampHeart(N, bcx, bcy, N * 0.42);
        heartMask = stamped.mask;
        heartBox = stamped.box;
        iconMask = heartMask;
      } else if (type === 'bubbleStar') {
        iconMask = stampSparkle(N, bcx + 0.5, bcy + 0.5, N * 0.42);
      } else {
        iconMask = stampBang(N, bcx + 0.5, bcy + 0.5);
      }
      // Paint only pixels that are fully inside the bubble frame.
      for (let i = 0; i < N * N; i++) {
        iconMask[i] = iconMask[i] && inner[i] ? 1 : 0;
      }
      if (heartMask) for (let i = 0; i < N * N; i++) heartMask[i] = heartMask[i] && inner[i] ? 1 : 0;
    } else {
      if (type === 'heart') {
        const stamped = stampHeart(N, cx + 0.5, cy + 0.5, N * 0.64);
        heartMask = stamped.mask;
        heartBox = { ...stamped.box };
        basePrimary = heartMask;
        if (p.hollow) {
          const hole = erode(heartMask, N, Math.max(2, Math.round(N * 0.07)));
          const ring = new Uint8Array(N * N);
          for (let i = 0; i < N * N; i++) ring[i] = heartMask[i] && !hole[i] ? 1 : 0;
          basePrimary = ring;
        }
      } else if (type === 'star') {
        const full = stampSparkle(N, cx + 0.5, cy + 0.5, N * 0.66);
        basePrimary = full;
        if (p.hollow) {
          const hole = erode(full, N, Math.max(2, Math.round(N * 0.065)));
          const ring = new Uint8Array(N * N);
          for (let i = 0; i < N * N; i++) ring[i] = full[i] && !hole[i] ? 1 : 0;
          basePrimary = ring;
        }
      } else {
        const full = stampPlus(N, cx + 0.5, cy + 0.5);
        basePrimary = full;
        if (p.hollow) {
          const hole = erode(full, N, Math.max(2, Math.round(N * 0.06)));
          const ring = new Uint8Array(N * N);
          for (let i = 0; i < N * N; i++) ring[i] = full[i] && !hole[i] ? 1 : 0;
          basePrimary = ring;
        }
      }
      silhouette = basePrimary;
    }

    const outlineWidth = clamp(Math.round(p.outlineWidth ?? 1), 0, 3);
    const borderOn = Boolean(p.stickerBorder);

    if (p.dropShadow) {
      const off = clamp(Math.round(p.shadowOffset ?? 2), 1, 5);
      shiftPaint(layers, silhouette, N, off, off, SHADOW);
    }
    if (borderOn) {
      paintMask(layers, dilate(silhouette, N, outlineWidth + 1), BORDER);
    }
    if (outlineWidth > 0) {
      paintMask(layers, dilate(silhouette, N, outlineWidth), INK);
    }

    if (bubble) {
      const info = bubbleInfo!;
      const inner = erode(info.mask, N, clamp(Math.round(p.bubbleFrame ?? 2), 1, 5));
      paintMask(layers, info.mask, PRIMARY);
      paintMask(layers, inner, FILL);
      if (iconMask) paintMask(layers, iconMask, ACCENT);
      if (heartMask && heartBox) {
        applyHeartDetails(
          layers,
          heartMask,
          heartBox,
          N,
          Boolean(p.autoHighlight),
          Boolean(p.autoShade)
        );
      }
    } else {
      paintMask(layers, basePrimary, PRIMARY);
      if (type === 'heart' && !p.hollow && heartMask && heartBox) {
        applyHeartDetails(
          layers,
          heartMask,
          heartBox,
          N,
          Boolean(p.autoHighlight),
          Boolean(p.autoShade)
        );
      }
    }

    renderPixelGrid(scene, layers, N, palette, p.pixelShape || 'square');
    return scene;
  },
};

setParamGroups(pixelStickerGenerator, {
  stickerType: '造型',
  gridSize: '造型',
  tailDir: '造型',
  bubbleFrame: '造型',
  hollow: '造型',
  autoHighlight: '描边高光',
  autoShade: '描边高光',
  pixelShape: '描边高光',
  outlineWidth: '描边高光',
  stickerBorder: '描边高光',
  dropShadow: '描边高光',
  shadowOffset: '描边高光',
  primaryColor: '配色',
  fillColor: '配色',
  accentColor: '配色',
  shadeColor: '配色',
  highlightColor: '配色',
  outlineColor: '配色',
  borderColor: '配色',
  shadowColor: '配色',
});
