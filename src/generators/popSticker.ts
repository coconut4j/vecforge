import {
  clamp,
  DEG2RAD,
  describeArc,
  fmt,
  fourPointStarPath,
  regularPolygonPath,
  roundedPolygonFromPoints,
  starPath,
} from '../core/math';
import { Pt } from '../core/curve';
import { SceneBuilder } from '../core/scene';
import { getSilhouetteLoops, silhouetteLoopsToPath, SilhouetteMode } from '../core/silhouette';
import { GeneratorDefinition } from '../core/types';
import { buildPresetSilhouettePath, HALFTONE_CLIP_PREVIEWS } from './halftoneShapes';
import { setParamGroups } from './designControls';

type StickerShape = 'star5' | 'star4' | 'burst' | 'heart' | 'bolt' | 'arrow' | 'bubble' | 'flower';
type StickerFillMode = 'solid' | 'gradient' | 'halftone' | 'checker' | 'stripes';

const SHAPE_LABELS: Array<[StickerShape, string]> = [
  ['star5', '五角星'],
  ['star4', '四芒星'],
  ['burst', '爆炸星'],
  ['heart', '爱心'],
  ['bolt', '闪电'],
  ['arrow', '箭头'],
  ['bubble', '对话框'],
  ['flower', '花朵'],
];

/** Single closed vector outline for one pop sticker, centred on cx/cy. */
export function buildStickerShapePath(
  shape: StickerShape | string,
  cx: number,
  cy: number,
  half: number
): string {
  switch (shape) {
    case 'star4':
      return fourPointStarPath(cx, cy, half, half, 0.3);
    case 'burst':
      return starPath(cx, cy, half, half * 0.8, 14, -90);
    case 'heart':
    case 'bolt':
    case 'flower':
    case 'star5':
      return buildPresetSilhouettePath(shape, cx, cy, half, 0.45);
    case 'arrow': {
      const pts: Pt[] = [
        [-1, -0.34],
        [-0.16, -0.34],
        [-0.06, -0.9],
        [1, 0],
        [-0.06, 0.9],
        [-0.16, 0.34],
        [-1, 0.34],
      ].map(([x, y]) => [cx + x * half, cy + y * half]);
      return roundedPolygonFromPoints(pts, half * 0.035, true);
    }
    case 'bubble': {
      const pts: Pt[] = [
        [-1, -0.8],
        [1, -0.8],
        [1, 0.5],
        [-0.18, 0.5],
        [-0.62, 0.88],
        [-0.56, 0.5],
        [-1, 0.5],
      ].map(([x, y]) => [cx + x * half, cy + y * half]);
      return roundedPolygonFromPoints(pts, half * 0.13, true);
    }
    default:
      return starPath(cx, cy, half, half * 0.45, 5, -90);
  }
}

const STICKER_PREVIEWS: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [key] of SHAPE_LABELS) {
    out[key] = buildStickerShapePath(key, 12, 12, 9.3);
  }
  return out;
})();

function rotatedRect(lx: number, ly: number, lw: number, lh: number, cx: number, cy: number, cosA: number, sinA: number): string {
  const corners: Pt[] = [
    [lx, ly],
    [lx + lw, ly],
    [lx + lw, ly + lh],
    [lx, ly + lh],
  ];
  return (
    corners
      .map(([x, y], i) => {
        const rx = cx + x * cosA - y * sinA;
        const ry = cy + x * sinA + y * cosA;
        return `${i === 0 ? 'M' : 'L'} ${fmt(rx)} ${fmt(ry)}`;
      })
      .join(' ') + ' Z'
  );
}

/**
 * Generate the fill for the core shape: solid, gradient, fading halftone,
 * fading checkerboard or fading stripes. Patterns are clipped by the caller.
 */
type CoreFillSpec =
  | { kind: 'solid'; color: string }
  | { kind: 'gradient' }
  | { kind: 'pattern'; color: string; patternD: string };

function buildCoreFillPath(
  p: Record<string, any>,
  cx: number,
  cy: number,
  half: number
): CoreFillSpec {
  const mode = (p.fillMode ?? 'gradient') as StickerFillMode;
  const fillA = p.fillColor || '#ffd23f';
  const patternColor = p.patternColor || '#a5f3fc';
  const angle = (p.fillAngle ?? 35) * DEG2RAD;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);

  if (mode === 'solid') {
    return { kind: 'solid', color: fillA };
  }
  if (mode === 'gradient') {
    return { kind: 'gradient' };
  }

  const scale = clamp(p.patternScale ?? 16, 6, 48);
  const patternAngle = (p.patternAngle ?? 30) * DEG2RAD;
  const cosP = Math.cos(patternAngle);
  const sinP = Math.sin(patternAngle);
  const fade = clamp((p.fade ?? 80) / 100, 0, 1);
  const reach = half * Math.SQRT2 + scale;
  const n = Math.ceil(reach / scale);
  const strengthAt = (x: number, y: number) => {
    const t = clamp(0.5 + ((x - cx) * ux + (y - cy) * uy) / (2 * half), 0, 1);
    return 1 - fade * t;
  };
  const pieces: string[] = [];

  if (mode === 'halftone') {
    const maxR = scale * 0.47;
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const lx = i * scale;
        const ly = j * scale;
        const x = cx + lx * cosP - ly * sinP;
        const y = cy + lx * sinP + ly * cosP;
        if (Math.abs(x - cx) > half || Math.abs(y - cy) > half) continue;
        const strength = strengthAt(x, y);
        const r = maxR * Math.sqrt(Math.max(0, strength));
        if (r < 0.22) continue;
        pieces.push(describeArc(x, y, r, 0, 360));
      }
    }
  } else if (mode === 'checker') {
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        if ((i + j) % 2 !== 0) continue;
        const lx = i * scale;
        const ly = j * scale;
        const mx = lx + scale * 0.5;
        const my = ly + scale * 0.5;
        const x = cx + mx * cosP - my * sinP;
        const y = cy + mx * sinP + my * cosP;
        if (Math.abs(x - cx) > half + scale || Math.abs(y - cy) > half + scale) continue;
        pieces.push(rotatedRect(lx, ly, scale, scale, cx, cy, cosP, sinP));
      }
    }
  } else {
    const period = scale;
    const band = Math.max(1, scale * (0.55 - fade * 0.28));
    for (let i = -n; i <= n; i++) {
      const lx = i * period;
      pieces.push(rotatedRect(lx, -reach, band, reach * 2, cx, cy, cosP, sinP));
    }
  }

  return { kind: 'pattern', color: patternColor, patternD: pieces.join(' ') };
}

function addCoreFillAndStroke(
  scene: SceneBuilder,
  p: Record<string, any>,
  cx: number,
  cy: number,
  half: number,
  shapeD: string,
  coreD: string,
  coreRule: 'nonzero' | 'evenodd'
): void {
  const centerMode = p.centerMode ?? 'solid';
  const inkWidth = Math.max(0, p.inkOutline ?? 6);

  if (centerMode !== 'hollow') {
    const spec = buildCoreFillPath(p, cx, cy, half);
    if (spec.kind === 'gradient') {
      const id = 'pop-sticker-grad';
      const angle = (p.fillAngle ?? 35) * DEG2RAD;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const fill = scene.addLinearGradient(
        id,
        cx - ux * half,
        cy - uy * half,
        cx + ux * half,
        cy + uy * half,
        [
          { offset: 0, color: p.fillColor || '#ffd23f' },
          { offset: 1, color: p.fillColor2 || '#ff6b35' },
        ]
      );
      scene.path(coreD, { fill, fillRule: coreRule });
    } else if (spec.kind === 'pattern') {
      const angle = (p.fillAngle ?? 35) * DEG2RAD;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const gx1 = cx - ux * half;
      const gy1 = cy - uy * half;
      const gx2 = cx + ux * half;
      const gy2 = cy + uy * half;
      const endOpacity = clamp(1 - clamp((p.fade ?? 80) / 100, 0, 1), 0, 1);
      const fill = scene.addLinearGradient(
        'pop-sticker-fade',
        gx1,
        gy1,
        gx2,
        gy2,
        [
          { offset: 0, color: spec.color, opacity: 1 },
          { offset: 1, color: spec.color, opacity: endOpacity },
        ]
      );
      scene.path(coreD, { fill: p.fillColor || '#ffd23f', fillRule: coreRule });
      if (spec.patternD) {
        const cid = scene.addClipPath('pop-sticker-core', coreD, coreRule);
        scene.path(spec.patternD, { fill, clipId: cid });
      }
    } else {
      scene.path(coreD, { fill: spec.color, fillRule: coreRule });
    }
  }

  if (inkWidth > 0) {
    scene.path(centerMode === 'hollow' ? shapeD : coreD, {
      stroke: p.inkColor || '#1e1b4b',
      strokeWidth: inkWidth,
      fill: 'none',
      lineJoin: 'round',
    });
  }
}

export const popStickerGenerator: GeneratorDefinition = {
  id: 'popSticker',
  name: '波普叠层贴纸',
  enName: 'Pop layered sticker',
  category: 'geometric',
  categoryLabel: '波普贴纸',
  description:
    '把任意形状做成模切贴纸：五角星、箭头、对话框、爱心、闪电等外形，支持实心/镂空/挖空中心，1–6 层彩色描边、硬投影，以及渐隐半调、棋盘、斜纹、渐变填充。',
  params: [
    {
      key: 'shape',
      label: '贴纸外形',
      type: 'segmented',
      options: [
        ...SHAPE_LABELS.map(([value, label]) => ({
          value,
          label,
          previewPath: STICKER_PREVIEWS[value],
        })),
        { value: 'image', label: '上传剪影', previewPath: HALFTONE_CLIP_PREVIEWS.image },
      ],
    },
    {
      key: 'shapeImage',
      label: '上传自定义剪影图片',
      type: 'image',
      accept: 'image/png,image/jpeg,image/webp,image/svg+xml',
      sampleResolution: 384,
      description: '推荐透明底 PNG 或纯色底剪影；提取后会套上同样的多层描边并填充渐隐半调 / 棋盘 / 斜纹。',
      visibleWhen: (p) => p.shape === 'image',
    },
    {
      key: 'shapeMode',
      label: '剪影提取方式',
      type: 'segmented',
      visibleWhen: (p) => p.shape === 'image',
      options: [
        { label: '自动识别', value: 'auto' },
        { label: '亮部为图形', value: 'bright' },
        { label: '暗部为图形', value: 'dark' },
      ],
    },
    {
      key: 'shapeThreshold',
      label: '明暗阈值',
      type: 'slider',
      min: 0.05,
      max: 0.95,
      step: 0.01,
      visibleWhen: (p) => p.shape === 'image' && (p.shapeMode ?? 'auto') !== 'auto',
    },
    {
      key: 'shapeInvert',
      label: '反转剪影内外',
      type: 'boolean',
      visibleWhen: (p) => p.shape === 'image',
    },
    { key: 'size', label: '贴纸大小 (%)', type: 'slider', min: 35, max: 100, step: 1 },
    {
      key: 'centerMode',
      label: '中心镂空模式',
      type: 'segmented',
      options: [
        { label: '实心', value: 'solid' },
        { label: '空心·只描边', value: 'hollow' },
        { label: '镂空·挖窗口', value: 'cutout' },
      ],
    },
    {
      key: 'holeScale',
      label: '镂空窗口大小 (%)',
      type: 'slider',
      min: 20,
      max: 70,
      step: 1,
      visibleWhen: (p) => p.centerMode === 'cutout',
    },
    { key: 'layerCount', label: '叠层数量（含中心层）', type: 'slider', min: 1, max: 6, step: 1 },
    {
      key: 'ringWidth',
      label: '每层描边厚度 (px)',
      type: 'slider',
      min: 4,
      max: 30,
      step: 1,
      visibleWhen: (p) => (p.layerCount ?? 5) > 1,
    },
    { key: 'inkOutline', label: '中心墨线宽度 (px)', type: 'slider', min: 0, max: 20, step: 1 },
    { key: 'shadowX', label: '硬投影横向偏移 (px)', type: 'slider', min: -40, max: 40, step: 1 },
    { key: 'shadowY', label: '硬投影纵向偏移 (px)', type: 'slider', min: -40, max: 40, step: 1 },
    {
      key: 'fillMode',
      label: '主体内部填充',
      type: 'segmented',
      visibleWhen: (p) => p.centerMode !== 'hollow',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '渐变', value: 'gradient' },
        { label: '渐隐半调', value: 'halftone' },
        { label: '渐隐棋盘', value: 'checker' },
        { label: '渐隐斜纹', value: 'stripes' },
      ],
    },
    {
      key: 'fillAngle',
      label: '渐变 / 渐隐方向',
      type: 'slider',
      min: 0,
      max: 360,
      step: 1,
      unit: '°',
      visibleWhen: (p) => (p.centerMode ?? 'solid') !== 'hollow' && p.fillMode !== 'solid',
    },
    { key: 'fillColor', label: '主体底色 / 渐变起始色', type: 'color', colorRole: 'primary' },
    {
      key: 'fillColor2',
      label: '渐变终止色',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.fillMode === 'gradient',
    },
    {
      key: 'patternColor',
      label: '纹理色（半调 / 棋盘 / 斜纹）',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) =>
        (p.centerMode ?? 'solid') !== 'hollow' &&
        ['halftone', 'checker', 'stripes'].includes(p.fillMode),
    },
    {
      key: 'patternScale',
      label: '纹理颗粒 / 间距 (px)',
      type: 'slider',
      min: 8,
      max: 40,
      step: 1,
      visibleWhen: (p) =>
        (p.centerMode ?? 'solid') !== 'hollow' &&
        ['halftone', 'checker', 'stripes'].includes(p.fillMode),
    },
    {
      key: 'patternAngle',
      label: '纹理排列角度',
      type: 'slider',
      min: 0,
      max: 180,
      step: 1,
      unit: '°',
      visibleWhen: (p) =>
        (p.centerMode ?? 'solid') !== 'hollow' &&
        ['halftone', 'checker', 'stripes'].includes(p.fillMode),
    },
    {
      key: 'fade',
      label: '渐隐强度 (%)',
      type: 'slider',
      min: 0,
      max: 100,
      step: 5,
      visibleWhen: (p) =>
        (p.centerMode ?? 'solid') !== 'hollow' &&
        ['halftone', 'checker', 'stripes'].includes(p.fillMode),
    },
    {
      key: 'borderColor',
      label: '最外层模切白边色',
      type: 'color',
      colorRole: 'sticker',
      visibleWhen: (p) => (p.layerCount ?? 5) > 1,
    },
    {
      key: 'ringColor1',
      label: '内圈色 1',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => (p.layerCount ?? 5) >= 3,
    },
    {
      key: 'ringColor2',
      label: '内圈色 2',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) => (p.layerCount ?? 5) >= 4,
    },
    {
      key: 'ringColor3',
      label: '内圈色 3',
      type: 'color',
      colorRole: 'highlight',
      visibleWhen: (p) => (p.layerCount ?? 5) >= 5,
    },
    { key: 'inkColor', label: '中心深色墨线', type: 'color', colorRole: 'ink' },
    { key: 'shadowColor', label: '硬投影颜色', type: 'color', colorRole: 'shadow' },
  ],
  defaultParams: {
    shape: 'star5',
    shapeMode: 'auto',
    shapeThreshold: 0.5,
    shapeInvert: false,
    size: 92,
    centerMode: 'solid',
    holeScale: 42,
    layerCount: 5,
    ringWidth: 12,
    inkOutline: 6,
    shadowX: 14,
    shadowY: 16,
    fillMode: 'gradient',
    fillAngle: 35,
    fillColor: '#ffd23f',
    fillColor2: '#ff6b35',
    patternColor: '#a5f3fc',
    patternScale: 16,
    patternAngle: 30,
    fade: 80,
    borderColor: '#ffffff',
    ringColor1: '#38bdf8',
    ringColor2: '#f472b6',
    ringColor3: '#fde047',
    inkColor: '#1e1b4b',
    shadowColor: '#0b1026',
  },
  presets: [
    {
      name: '五层金橙渐变星 · 波普模切',
      params: {},
    },
    {
      name: '霓虹镂空星 · 渐隐半调窗口',
      params: {
        shape: 'star5',
        centerMode: 'cutout',
        holeScale: 40,
        fillMode: 'halftone',
        fillAngle: 55,
        fade: 85,
        patternScale: 13,
        patternAngle: 20,
        fillColor: '#1e1b4b',
        patternColor: '#a5f3fc',
        borderColor: '#ffffff',
        ringColor1: '#60a5fa',
        ringColor2: '#c084fc',
        ringColor3: '#f472b6',
        inkColor: '#11103a',
        shadowColor: '#080b1c',
      },
    },
    {
      name: '渐隐半调箭头 · 粉紫波普',
      params: {
        shape: 'arrow',
        size: 95,
        centerMode: 'solid',
        layerCount: 4,
        ringWidth: 11,
        inkOutline: 6,
        shadowX: 12,
        shadowY: 15,
        fillMode: 'halftone',
        fillAngle: 0,
        fade: 88,
        patternScale: 15,
        patternAngle: 24,
        fillColor: '#3b0764',
        patternColor: '#67e8f9',
        borderColor: '#ffffff',
        ringColor1: '#f472b6',
        ringColor2: '#fde047',
        inkColor: '#172554',
        shadowColor: '#0b1026',
      },
    },
    {
      name: '空心星 · 五层纯描边',
      params: {
        shape: 'star4',
        centerMode: 'hollow',
        layerCount: 6,
        ringWidth: 9,
        inkOutline: 5,
        borderColor: '#ffffff',
        ringColor1: '#38bdf8',
        ringColor2: '#c084fc',
        ringColor3: '#fb7185',
        inkColor: '#1e1b4b',
        shadowColor: '#0b1026',
      },
    },
    {
      name: '棋盘渐隐爱心 · 糖果贴纸',
      params: {
        shape: 'heart',
        centerMode: 'solid',
        layerCount: 4,
        fillMode: 'checker',
        fillAngle: 65,
        fade: 62,
        patternScale: 14,
        patternAngle: 15,
        fillColor: '#fdf2f8',
        patternColor: '#fb7185',
        borderColor: '#ffffff',
        ringColor1: '#fbcfe8',
        ringColor2: '#fb7185',
        inkColor: '#4c1d3d',
        shadowColor: '#1e102a',
      },
    },
    {
      name: '斜纹爆炸星 · 电光青柠',
      params: {
        shape: 'burst',
        layerCount: 4,
        fillMode: 'stripes',
        fillAngle: 210,
        fade: 72,
        patternScale: 16,
        patternAngle: 40,
        fillColor: '#0f172a',
        patternColor: '#bef264',
        borderColor: '#ffffff',
        ringColor1: '#22d3ee',
        ringColor2: '#a3e635',
        inkColor: '#0c1a2e',
        shadowColor: '#050914',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(ctx.canvasWidth ?? 1000, ctx.canvasHeight ?? 1000);
    const W = scene.width;
    const H = scene.height;
    const cx = W / 2;
    const cy = H / 2;
    const half = 345 * clamp((p.size ?? 92) / 100, 0.2, 1);
    const shape = (p.shape ?? 'star5') as StickerShape | 'image';
    let shapeD: string;
    const baseRule: 'nonzero' | 'evenodd' = shape === 'image' ? 'evenodd' : 'nonzero';
    let customImage: any = null;
    if (shape === 'image') {
      customImage = ctx.images.shapeImage;
      if (!customImage) return scene;
      const loops = getSilhouetteLoops(customImage, {
        mode: (p.shapeMode ?? 'auto') as SilhouetteMode,
        threshold: p.shapeThreshold ?? 0.5,
        invert: Boolean(p.shapeInvert),
      });
      if (loops.length === 0) return scene;
      shapeD = silhouetteLoopsToPath(loops, cx, cy, half);
      if (!shapeD) return scene;
    } else {
      shapeD = buildStickerShapePath(shape, cx, cy, half);
    }
    const layerCount = clamp(Math.round(p.layerCount ?? 5), 1, 6);
    const ringWidth = Math.max(0, p.ringWidth ?? 12);
    const inkWidth = Math.max(0, p.inkOutline ?? 6);
    const outerWidth = inkWidth + 2 * ringWidth * Math.max(0, layerCount - 1);
    const shadowX = p.shadowX ?? 14;
    const shadowY = p.shadowY ?? 16;
    const centerMode = p.centerMode ?? 'solid';

    if (shadowX !== 0 || shadowY !== 0) {
      scene.path(shapeD, {
        fill: centerMode === 'hollow' ? 'none' : p.shadowColor || '#0b1026',
        stroke: p.shadowColor || '#0b1026',
        strokeWidth: Math.max(outerWidth, 1),
        lineJoin: 'round',
        fillRule: baseRule,
        transform: { translateX: shadowX, translateY: shadowY },
      });
    }

    const ringColors = [
      p.ringColor1 || '#38bdf8',
      p.ringColor2 || '#f472b6',
      p.ringColor3 || '#fde047',
    ];
    for (let j = layerCount - 1; j >= 1; j--) {
      const color = j === layerCount - 1 ? p.borderColor || '#ffffff' : ringColors[(j - 1) % ringColors.length];
      scene.path(shapeD, {
        stroke: color,
        strokeWidth: inkWidth + 2 * ringWidth * j,
        fill: 'none',
        lineJoin: 'round',
      });
    }

    let coreD = shapeD;
    let coreRule: 'nonzero' | 'evenodd' = baseRule;
    if (centerMode === 'cutout') {
      const holeScale = clamp((p.holeScale ?? 42) / 100, 0.1, 0.85);
      const holeD =
        shape === 'image' && customImage
          ? silhouetteLoopsToPath(
              getSilhouetteLoops(customImage, {
                mode: (p.shapeMode ?? 'auto') as SilhouetteMode,
                threshold: p.shapeThreshold ?? 0.5,
                invert: Boolean(p.shapeInvert),
              }),
              cx,
              cy,
              half * holeScale
            )
          : buildStickerShapePath(shape as StickerShape, cx, cy, half * holeScale);
      coreD = `${shapeD} ${holeD}`;
      coreRule = 'evenodd';
    }
    addCoreFillAndStroke(scene, p, cx, cy, half, shapeD, coreD, coreRule);
    return scene;
  },
};

setParamGroups(popStickerGenerator, {
  shape: '外形',
  shapeImage: '外形',
  shapeMode: '外形',
  shapeThreshold: '外形',
  shapeInvert: '外形',
  size: '外形',
  centerMode: '外形',
  holeScale: '外形',
  layerCount: '叠层投影',
  ringWidth: '叠层投影',
  inkOutline: '叠层投影',
  shadowX: '叠层投影',
  shadowY: '叠层投影',
  fillMode: '填充纹理',
  fillAngle: '填充纹理',
  fillColor: '填充纹理',
  fillColor2: '填充纹理',
  patternColor: '填充纹理',
  patternScale: '填充纹理',
  patternAngle: '填充纹理',
  fade: '填充纹理',
  borderColor: '配色',
  ringColor1: '配色',
  ringColor2: '配色',
  ringColor3: '配色',
  inkColor: '配色',
  shadowColor: '配色',
});
