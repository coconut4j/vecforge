import { clamp, DEG2RAD, describeArc, fmt, fourPointStarPath, hexToRgb, rgbToHex } from '../core/math';
import { GeneratorDefinition, SampledImageData } from '../core/types';
import { sceneFor } from './designControls';

const CHANNEL_OPTIONS = [
  { label: '暗部（1 − 亮度）', value: 'dark' },
  { label: '中间调（峰值过渡）', value: 'midtone' },
  { label: '亮部（亮度）', value: 'light' },
  { label: '红通道 R', value: 'red' },
  { label: '绿通道 G', value: 'green' },
  { label: '蓝通道 B', value: 'blue' },
  { label: '反红（1 − R）', value: 'invRed' },
  { label: '反绿（1 − G）', value: 'invGreen' },
  { label: '反蓝（1 − B）', value: 'invBlue' },
];

/**
 * Turn sampled image colour into ink coverage (0..1) for one plate.
 * "dark / midtone / light" are luminance-derived duotone maps;
 * the remaining entries are channel / ink-amount maps for colour separations.
 */
export function overprintChannelCoverage(
  lum: number,
  r: number,
  g: number,
  b: number,
  channel: string
): number {
  switch (channel) {
    case 'midtone': {
      // Peaks at 50% darkness, fades to zero in pure highlights and shadows.
      const darkness = 1 - clamp(lum, 0, 1);
      return 4 * darkness * (1 - darkness);
    }
    case 'light':
      return clamp(lum, 0, 1);
    case 'red':
      return clamp(r, 0, 1);
    case 'green':
      return clamp(g, 0, 1);
    case 'blue':
      return clamp(b, 0, 1);
    case 'invRed':
      return 1 - clamp(r, 0, 1);
    case 'invGreen':
      return 1 - clamp(g, 0, 1);
    case 'invBlue':
      return 1 - clamp(b, 0, 1);
    case 'dark':
    default:
      return 1 - clamp(lum, 0, 1);
  }
}

/**
 * Build a rotated halftone screen for one plate. Each plate has its own angle,
 * coverage channel and optional plate-B misregistration offset.
 */
function buildPhotoPlatePaths(
  img: SampledImageData | undefined,
  p: Record<string, any>,
  angleDeg: number,
  channel: string,
  shiftX: number,
  shiftY: number,
  pw: number,
  ph: number,
  cx: number,
  cy: number,
  cell: number
): string[] {
  const paths: string[] = [];
  const rad = angleDeg * DEG2RAD;
  const cosA = Math.cos(rad);
  const sinA = Math.sin(rad);
  const reach = 0.5 * Math.hypot(pw, ph) + cell;
  const n = Math.ceil(reach / cell);
  const contrast = p.contrast ?? 1;
  const maxDotRadius = cell * 0.5;

  for (let j = -n; j <= n; j++) {
    for (let i = -n; i <= n; i++) {
      const lx = i * cell;
      const ly = j * cell;
      const rx = lx * cosA - ly * sinA;
      const ry = lx * sinA + ly * cosA;
      const u = 0.5 + rx / pw;
      const v = 0.5 + ry / ph;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;

      let coverage: number;
      let alpha = 1;
      if (img) {
        const gx = Math.min(img.gridWidth - 1, Math.max(0, Math.floor(u * img.gridWidth)));
        const gy = Math.min(img.gridHeight - 1, Math.max(0, Math.floor(v * img.gridHeight)));
        const idx = gy * img.gridWidth + gx;
        alpha = img.alpha?.[idx] ?? 1;
        if (alpha < 0.06) continue;
        const lum = img.luminance[idx] ?? 0;
        const r = img.rgb?.[idx * 3] !== undefined ? img.rgb[idx * 3] / 255 : lum;
        const g = img.rgb?.[idx * 3 + 1] !== undefined ? img.rgb[idx * 3 + 1] / 255 : lum;
        const b = img.rgb?.[idx * 3 + 2] !== undefined ? img.rgb[idx * 3 + 2] / 255 : lum;
        coverage = overprintChannelCoverage(lum, r, g, b, channel) * alpha;
      } else {
        // Built-in soft duotone placeholder until the user uploads a photo.
        if (Math.hypot(u - 0.5, v - 0.5) > 0.48) continue;
        const d = clamp(Math.hypot(u - 0.5, v - 0.5) * 2, 0, 1);
        const lum = clamp(0.96 - 0.62 * d - 0.1 * v, 0.05, 1);
        const r = clamp(lum + 0.22 * (u - 0.5), 0, 1);
        const g = clamp(lum * 0.86, 0, 1);
        const b = clamp(lum - 0.22 * (u - 0.5), 0, 1);
        coverage = overprintChannelCoverage(lum, r, g, b, channel);
      }

      coverage = clamp((coverage - 0.5) * contrast + 0.5, 0, 1);
      const radius = maxDotRadius * Math.sqrt(coverage);
      if (radius < 0.12) continue;

      const x = cx + rx + shiftX;
      const y = cy + ry + shiftY;
      paths.push(describeArc(x, y, radius, 0, 360));
    }
  }
  return paths;
}

export const overprint: GeneratorDefinition = {
  id: 'overprint',
  name: '双色错版海报',
  enName: 'Riso two-ink misprint',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description:
    'Risograph 风格双色孔版：两版独立网角、通道映射与错位叠印，支持上传照片生成双色半调，并可一键导出 A 版、B 版与合印预览。',
  params: [
    {
      key: 'motif',
      label: '图稿类型',
      type: 'segmented',
      options: [
        { label: '星芒', value: 'spark' },
        { label: '日轮', value: 'solar' },
        { label: '照片网点', value: 'photo' },
      ],
    },
    {
      key: 'source',
      label: '上传照片（亮度 / 颜色分版）',
      type: 'image',
      visibleWhen: (p) => p.motif === 'photo',
      description: '建议选择明暗层次清楚、主体与背景反差较大的照片，双色错版效果最明显。',
    },
    {
      key: 'channelA',
      label: 'A 版取色 / 墨量来源',
      type: 'select',
      options: CHANNEL_OPTIONS,
      description:
        '取值越亮，该色版的网点越大。反红 / 反绿 / 反蓝适合彩色照片分版；暗部 / 中间调 / 亮部适合单色明暗双色。',
      visibleWhen: (p) => p.motif === 'photo',
    },
    {
      key: 'channelB',
      label: 'B 版取色 / 墨量来源',
      type: 'select',
      options: CHANNEL_OPTIONS,
      visibleWhen: (p) => p.motif === 'photo',
    },
    {
      key: 'contrast',
      label: '墨量对比度',
      type: 'slider',
      min: 0.6,
      max: 2,
      step: 0.05,
      visibleWhen: (p) => p.motif === 'photo',
    },
    {
      key: 'angleA',
      label: 'A 版网角',
      type: 'slider',
      min: 0,
      max: 180,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.motif === 'photo',
    },
    {
      key: 'angleB',
      label: 'B 版网角',
      type: 'slider',
      min: 0,
      max: 180,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.motif === 'photo',
    },
    {
      key: 'density',
      label: '每版网点密度（列）',
      type: 'slider',
      min: 14,
      max: 72,
      step: 1,
      visibleWhen: (p) => p.motif === 'photo',
    },
    {
      key: 'offsetX',
      label: 'B 版横向错位 (%)',
      type: 'slider',
      min: -30,
      max: 30,
      step: 0.5,
    },
    {
      key: 'offsetY',
      label: 'B 版纵向错位 (%)',
      type: 'slider',
      min: -30,
      max: 30,
      step: 0.5,
    },
    {
      key: 'plate',
      label: '查看色版',
      type: 'segmented',
      skipRandomize: true,
      options: [
        { label: '两版叠印', value: 'both' },
        { label: '仅 A 版', value: 'first' },
        { label: '仅 B 版', value: 'second' },
      ],
    },
    { key: 'ink', label: 'A 版墨色', type: 'color', colorRole: 'primary' },
    { key: 'accent', label: 'B 版墨色', type: 'color', colorRole: 'secondary' },
  ],
  defaultParams: {
    motif: 'spark',
    offsetX: 2.2,
    offsetY: -1.4,
    density: 48,
    plate: 'both',
    ink: '#ff6b35',
    accent: '#ffd23f',
    angleA: 15,
    angleB: 75,
    channelA: 'invRed',
    channelB: 'invGreen',
    contrast: 1.15,
  },
  presets: [
    {
      name: '橙黄星芒 · 错版海报',
      params: { motif: 'spark', ink: '#ff6b35', accent: '#ffd23f', offsetX: 2.2, offsetY: -1.4 },
    },
    {
      name: '粉青日轮 · 孔版叠印',
      params: { motif: 'solar', ink: '#ff4d8d', accent: '#009e9a', offsetX: 9, offsetY: -6 },
    },
    {
      name: '橘青人像 · 通道分色',
      params: {
        motif: 'photo',
        ink: '#ff6b35',
        accent: '#0f7b8a',
        offsetX: 1.4,
        offsetY: -1,
        density: 56,
        angleA: 15,
        angleB: 75,
        channelA: 'invRed',
        channelB: 'invGreen',
        contrast: 1.15,
      },
    },
    {
      name: '荧光粉蓝 · 波普人像',
      params: {
        motif: 'photo',
        ink: '#ff3d9a',
        accent: '#2f6bff',
        offsetX: -1.6,
        offsetY: 1.2,
        density: 54,
        angleA: 45,
        angleB: 15,
        channelA: 'invRed',
        channelB: 'invGreen',
        contrast: 1.1,
      },
    },
  ],
  onRandomize(nextParams, _state, rng, options) {
    if (options?.lockStructure) return {};
    if (nextParams.motif === 'photo') {
      const pairs: Array<[string, string]> = [
        ['dark', 'midtone'],
        ['dark', 'light'],
        ['invRed', 'invGreen'],
        ['invRed', 'invBlue'],
        ['invGreen', 'invBlue'],
        ['red', 'invRed'],
        ['green', 'invGreen'],
        ['blue', 'invBlue'],
      ];
      const pair = pairs[Math.floor(rng() * pairs.length)];
      nextParams.channelA = pair[0];
      nextParams.channelB = pair[1];
    }
    return { params: nextParams };
  },
  buildScene(p, ctx) {
    const scene = sceneFor(ctx);
    const w = scene.width;
    const h = scene.height;
    const s = Math.min(w, h);
    const cx = w / 2;
    const cy = h / 2;
    const dx = (p.offsetX * s) / 100;
    const dy = (p.offsetY * s) / 100;
    const pathsA: string[] = [];
    const pathsB: string[] = [];

    if (p.motif === 'photo') {
      const img = ctx.images.source;
      const ratio = img ? img.width / Math.max(1, img.height) : 1;
      const pw = Math.min(w * 0.78, (h * 0.78 * ratio) || w * 0.78);
      const ph = pw / ratio;
      const density = clamp(Math.round(p.density ?? 44), 8, 96);
      const cell = Math.max(pw, ph) / density;
      pathsA.push(
        ...buildPhotoPlatePaths(
          img,
          p,
          p.angleA ?? 15,
          p.channelA ?? 'dark',
          0,
          0,
          pw,
          ph,
          cx,
          cy,
          cell
        )
      );
      pathsB.push(
        ...buildPhotoPlatePaths(
          img,
          p,
          p.angleB ?? 75,
          p.channelB ?? 'midtone',
          dx,
          dy,
          pw,
          ph,
          cx,
          cy,
          cell
        )
      );
    } else if (p.motif === 'spark') {
      pathsA.push(fourPointStarPath(cx, cy, s * 0.35, s * 0.37, 0.32));
      pathsB.push(fourPointStarPath(cx + dx, cy + dy, s * 0.36, s * 0.31, 0.42));
    } else {
      pathsA.push(describeArc(cx, cy, s * 0.32, 0, 360));
      // A striped circular plate cut directly into filled horizontal bands.
      const r = s * 0.32;
      for (let i = 0; i < 14; i++) {
        const a = -r + (i * 2 * r) / 14 + r * 0.018;
        const b = a + r * 0.084;
        const xa = Math.sqrt(Math.max(0, r * r - a * a));
        const xb = Math.sqrt(Math.max(0, r * r - b * b));
        const x = cx + dx;
        const y = cy + dy;
        pathsB.push(
          `M${fmt(x - xa)} ${fmt(y + a)} H${fmt(x + xa)} L${fmt(x + xb)} ${fmt(y + b)} H${fmt(x - xb)}Z`
        );
      }
    }

    const first = pathsA.join(' ');
    const second = pathsB.join(' ');
    if (p.plate !== 'second' && first.trim()) {
      scene.path(first, { fill: p.ink });
    }
    if (p.plate !== 'first' && second.trim()) {
      scene.path(second, { fill: p.accent });
    }
    if (p.plate === 'both' && first.trim() && second.trim()) {
      const a = hexToRgb(p.ink);
      const b = hexToRgb(p.accent);
      const overlap = rgbToHex((a[0] * b[0]) / 255, (a[1] * b[1]) / 255, (a[2] * b[2]) / 255);
      scene.path(second, { fill: overlap, clipId: scene.addClipPath('first-ink', first) });
    }
    return scene;
  },
};
