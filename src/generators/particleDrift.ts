import { buildArcLengthSampler, chaikinSmooth, Pt } from '../core/curve';
import { clamp, createRng, DEG2RAD, fmt, fourPointStarPath, lerpColor, roundedPolygonFromPoints } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface DriftState {
  stroke: Pt[];
  isDrawing: boolean;
}

function defaultDriftCurve(): Pt[] {
  return [
    [130, 740],
    [290, 570],
    [480, 510],
    [680, 410],
    [870, 220],
  ];
}

/**
 * Generates expressive multi-point wind flow curves: S-waves, crescent sweeps, spiral gusts, or diagonal streams!
 */
function randomDriftCurve(rng: () => number): Pt[] {
  const mode = Math.floor(rng() * 4);
  const pts: Pt[] = [];
  if (mode === 0) {
    // Graceful S-wave ribbon
    const ang = (rng() - 0.5) * 1.4;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const amp = (rng() > 0.5 ? 1 : -1) * (120 + rng() * 110);
    for (let i = 0; i <= 6; i++) {
      const u = i / 6 - 0.5;
      const lx = u * 740;
      const ly = Math.sin(u * Math.PI * 2) * amp;
      pts.push([clamp(500 + lx * cos - ly * sin, 90, 910), clamp(500 + lx * sin + ly * cos, 90, 910)]);
    }
    return pts;
  }
  if (mode === 1) {
    // Sweeping crescent arc
    const startA = rng() * Math.PI * 2;
    const spanA = (rng() > 0.5 ? 1 : -1) * (2.1 + rng() * 1.3);
    const R = 290 + rng() * 90;
    for (let i = 0; i <= 6; i++) {
      const a = startA + (spanA * i) / 6;
      pts.push([500 + Math.cos(a) * R, 500 + Math.sin(a) * R]);
    }
    return pts;
  }
  if (mode === 2) {
    // Expanding golden vortex spiral!
    const baseA = rng() * Math.PI * 2;
    const dir = rng() > 0.5 ? 1 : -1;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const a = baseA + dir * t * Math.PI * 2.3;
      const r = 70 + t * 340;
      pts.push([500 + Math.cos(a) * r, 500 + Math.sin(a) * r]);
    }
    return pts;
  }
  // Rising or diving parabolic swoop
  const flipX = rng() > 0.5 ? -1 : 1;
  const flipY = rng() > 0.5 ? -1 : 1;
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const x = 500 + flipX * (-370 + t * 740);
    const y = 500 + flipY * (260 - Math.pow(t, 0.72) * 520 + Math.sin(t * Math.PI) * 90);
    pts.push([x, y]);
  }
  return pts;
}

const DRIFT_PALETTES: Record<string, string[]> = {
  kiraCandy: ['#fb7185', '#60a5fa', '#fde047', '#86efac', '#c084fc'],
  sakuraWind: ['#f472b6', '#fbcfe8', '#fb7185', '#fde68a', '#ffffff'],
  cyberSpark: ['#22d3ee', '#e879f9', '#a3e635', '#38bdf8', '#f43f5e'],
  auroraMint: ['#34d399', '#38bdf8', '#a78bfa', '#fef08a', '#ec4899'],
  sunsetGold: ['#f97316', '#facc15', '#ef4444', '#fde047', '#fffbeb'],
};

function buildParticlePath(
  kind: string,
  cx: number,
  cy: number,
  size: number,
  rotDeg: number
): { d: string; hollow?: boolean } {
  const rad = rotDeg * DEG2RAD;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const xf = (dx: number, dy: number): Pt => [
    cx + dx * cos - dy * sin,
    cy + dx * sin + dy * cos,
  ];

  if (kind === 'star5') {
    const pts: Pt[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? size : size * 0.48;
      const a = (-90 + i * 36) * DEG2RAD;
      pts.push(xf(r * Math.cos(a), r * Math.sin(a)));
    }
    return { d: roundedPolygonFromPoints(pts, size * 0.18, true) };
  }

  if (kind === 'sparkle') {
    return { d: fourPointStarPath(cx, cy, size * 0.85, size * 1.18, 0.2) };
  }

  if (kind === 'plumpX') {
    const L = size * 0.92;
    const t = size * 0.36;
    const raw: Pt[] = [
      [-t, -L], [t, -L], [t, -t], [L, -t], [L, t], [t, t],
      [t, L], [-t, L], [-t, t], [-L, t], [-L, -t], [-t, -t],
    ];
    return { d: roundedPolygonFromPoints(raw.map(([x, y]) => xf(x, y)), t * 0.88, true) };
  }

  if (kind === 'petal') {
    const s = size;
    const pCleft = xf(0, -s * 0.68);
    const pL = xf(-s * 0.72, -s * 0.25);
    const pR = xf(s * 0.72, -s * 0.25);
    const pBase = xf(0, s * 0.95);
    const pTopL = xf(-s * 0.28, -s * 0.98);
    const pTopR = xf(s * 0.28, -s * 0.98);
    const d = [
      `M ${fmt(pCleft[0])} ${fmt(pCleft[1])}`,
      `L ${fmt(pTopR[0])} ${fmt(pTopR[1])}`,
      `Q ${fmt(pR[0])} ${fmt(pR[1])} ${fmt(pBase[0])} ${fmt(pBase[1])}`,
      `Q ${fmt(pL[0])} ${fmt(pL[1])} ${fmt(pTopL[0])} ${fmt(pTopL[1])}`,
      'Z',
    ].join(' ');
    return { d };
  }

  if (kind === 'pill') {
    const hw = size * 0.95;
    const hh = size * 0.48;
    const pts: Pt[] = [xf(-hw, -hh), xf(hw, -hh), xf(hw, hh), xf(-hw, hh)];
    return { d: roundedPolygonFromPoints(pts, hh * 0.92, true) };
  }

  const r = size * 0.68;
  const d = [
    `M ${fmt(cx - r)} ${fmt(cy)}`,
    `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}`,
    `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}`,
    'Z',
  ].join(' ');
  return { d, hollow: true };
}

export const particleDriftGenerator: GeneratorDefinition = {
  id: 'particleDrift',
  name: '散景粒子流',
  enName: 'particleDrift',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '直接在画布随手画风向曲线或一键随机漩涡/S流线，撒出由大到小带糖果白边的五角星、四芒星、胖叉、花瓣与胶囊粒子流',
  interactionHint: '直接在画布按住鼠标随手画一条曲线，粒子群会立即沿着你的手势风向飘散！',
  customActions: [
    { id: 'randomFlow', label: '随机风向流场轨迹', variant: 'primary' },
    { id: 'resetFlow', label: '恢复默认上扬风向' },
  ],
  createInitialInteractiveState: (): DriftState => ({
    stroke: defaultDriftCurve(),
    isDrawing: false,
  }),
  onAction(actionId) {
    if (actionId === 'resetFlow') {
      return { interactiveState: { stroke: defaultDriftCurve(), isDrawing: false } };
    }
    if (actionId === 'randomFlow') {
      const rng = createRng(Math.floor(Math.random() * 99999));
      return { interactiveState: { stroke: randomDriftCurve(rng), isDrawing: false } };
    }
    return {};
  },
  onRandomize(_nextParams, _prev, rng) {
    return {
      interactiveState: {
        stroke: randomDriftCurve(rng),
        isDrawing: false,
      },
    };
  },
  onCanvasInteract(ev, _p, rawState) {
    const state = (rawState || { stroke: defaultDriftCurve(), isDrawing: false }) as DriftState;
    if (ev.type === 'pointerdown') {
      return { stroke: [[ev.x, ev.y]], isDrawing: true };
    }
    if (ev.type === 'pointermove' && ev.isDragging && state.isDrawing) {
      const prev = state.stroke[state.stroke.length - 1];
      if (prev && Math.hypot(ev.x - prev[0], ev.y - prev[1]) < 12) return null;
      return { ...state, stroke: [...state.stroke, [ev.x, ev.y]] };
    }
    if (ev.type === 'pointerup') {
      if (state.stroke.length < 2) {
        return { stroke: defaultDriftCurve(), isDrawing: false };
      }
      return { ...state, isDrawing: false };
    }
    return null;
  },
  params: [
    {
      key: 'mixTheme',
      label: '粒子图元组合',
      type: 'segmented',
      options: [
        { label: '星糖混搭', value: 'kiraMix' },
        { label: '落樱星尘', value: 'sakura' },
        { label: '几何碎晶', value: 'geo' },
      ],
    },
    { key: 'count', label: '粒子总数量', type: 'slider', min: 12, max: 68, step: 1 },
    { key: 'spread', label: '流场扩散带宽', type: 'slider', min: 30, max: 280, step: 4 },
    { key: 'maxSize', label: '最大粒子尺寸', type: 'slider', min: 22, max: 78, step: 2 },
    { key: 'taper', label: '首尾大小衰减', type: 'slider', min: 0, max: 85, step: 5, unit: '%' },
    { key: 'whiteBorder', label: '贴纸白边厚度', type: 'slider', min: 0, max: 16, step: 1 },
    { key: 'windRibbons', label: '伴随细风轨丝线', type: 'boolean' },
    {
      key: 'palette',
      label: '色彩主题',
      type: 'select',
      options: [
        { label: '甜酷马卡龙', value: 'kiraCandy' },
        { label: '樱花柔粉', value: 'sakuraWind' },
        { label: '赛博霓虹', value: 'cyberSpark' },
        { label: '极光薄荷', value: 'auroraMint' },
        { label: '落日流金', value: 'sunsetGold' },
        { label: '自定义角色应援色', value: 'custom' },
      ],
    },
    {
      key: 'customC1',
      label: '自定义主色 (60%)',
      type: 'color',
      colorRole: 'primary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC2',
      label: '自定义辅色 (30%)',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC3',
      label: '自定义跳色 (10%)',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) => p.palette === 'custom',
    },
    { key: 'seed', label: '散落随机种子', type: 'seed' },
  ],
  defaultParams: {
    mixTheme: 'kiraMix',
    count: 34,
    spread: 145,
    maxSize: 46,
    taper: 60,
    whiteBorder: 8,
    windRibbons: true,
    palette: 'kiraCandy',
    customC1: '#fb7185',
    customC2: '#38bdf8',
    customC3: '#fde047',
    seed: 520,
  },
  presets: [
    {
      name: 'Kira 偶像星糖飘带 (混搭五角星/胖叉/胶囊)',
      params: {
        mixTheme: 'kiraMix',
        count: 34,
        spread: 145,
        maxSize: 46,
        taper: 60,
        whiteBorder: 8,
        windRibbons: true,
        palette: 'kiraCandy',
      },
    },
    {
      name: '和风痛车落樱吹雪',
      params: {
        mixTheme: 'sakura',
        count: 42,
        spread: 180,
        maxSize: 40,
        taper: 50,
        whiteBorder: 6,
        windRibbons: true,
        palette: 'sakuraWind',
      },
    },
    {
      name: '电音舞台碎晶喷流',
      params: {
        mixTheme: 'geo',
        count: 46,
        spread: 130,
        maxSize: 42,
        taper: 70,
        whiteBorder: 5,
        windRibbons: true,
        palette: 'cyberSpark',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const state = (ctx.interactiveState || {}) as DriftState;
    const rawPts = state.stroke && state.stroke.length >= 2 ? state.stroke : defaultDriftCurve();
    const smoothSpine = chaikinSmooth(rawPts, 3, false);
    const sampler = buildArcLengthSampler(smoothSpine, false);
    const totalLen = Math.max(10, sampler.totalLength);

    const rng = createRng(p.seed || 1);
    const pal =
      p.palette === 'custom'
        ? [
            p.customC1 || '#fb7185',
            p.customC2 || '#38bdf8',
            p.customC1 || '#fb7185',
            p.customC3 || '#fde047',
            lerpColor(p.customC2 || '#38bdf8', '#ffffff', 0.42),
          ]
        : DRIFT_PALETTES[p.palette] || DRIFT_PALETTES.kiraCandy;

    const pool =
      p.mixTheme === 'sakura'
        ? ['petal', 'petal', 'petal', 'sparkle', 'ring']
        : p.mixTheme === 'geo'
          ? ['sparkle', 'pill', 'plumpX', 'ring']
          : ['star5', 'sparkle', 'plumpX', 'pill', 'ring'];

    if (p.windRibbons && smoothSpine.length >= 3) {
      for (const offsetRatio of [-0.35, 0.05, 0.38]) {
        const ribbonPts: Pt[] = [];
        const steps = 36;
        for (let i = 0; i <= steps; i++) {
          const u = i / steps;
          const s = sampler.sampleAt(u * totalLen);
          const rad = s.deg * DEG2RAD;
          const nx = -Math.sin(rad);
          const ny = Math.cos(rad);
          const wave = Math.sin(u * Math.PI * 2.5 + offsetRatio * 4) * p.spread * 0.22;
          const off = offsetRatio * p.spread * 0.55 + wave;
          ribbonPts.push([s.x + nx * off, s.y + ny * off]);
        }
        scene.polyline(ribbonPts, false, {
          stroke: pal[Math.abs(Math.round(offsetRatio * 10)) % pal.length],
          strokeWidth: offsetRatio === 0.05 ? 3 : 2,
          dashArray: offsetRatio === 0.05 ? undefined : [12, 9],
          lineCap: 'round',
          strokeOpacity: 0.65,
        });
      }
    }

    const items: { d: string; color: string; hollow?: boolean; size: number }[] = [];
    const n = Math.round(p.count);

    for (let i = 0; i < n; i++) {
      const u = clamp((i + (rng() - 0.5) * 0.65) / n, 0.01, 0.99);
      const s = sampler.sampleAt(u * totalLen);
      const rad = s.deg * DEG2RAD;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);

      const g = (rng() + rng() - 1) * p.spread * (0.55 + u * 0.65);
      const px = s.x + nx * g;
      const py = s.y + ny * g;

      const taperScale = 1 - (p.taper / 100) * u * 0.78;
      const size = Math.max(8, p.maxSize * taperScale * (0.52 + rng() * 0.62));
      const kind = pool[Math.floor(rng() * pool.length)];
      const rot = s.deg + (rng() - 0.5) * 140;
      const built = buildParticlePath(kind, px, py, size, rot);
      const color = pal[i % pal.length];
      items.push({ ...built, color, size });
    }

    if (p.whiteBorder > 0) {
      for (const it of items) {
        scene.path(it.d, {
          fill: it.hollow ? 'none' : '#ffffff',
          stroke: '#ffffff',
          strokeWidth: p.whiteBorder * 2 + (it.hollow ? 5 : 0),
          lineJoin: 'round',
        });
      }
    }

    for (const it of items) {
      if (it.hollow) {
        scene.path(it.d, {
          fill: 'none',
          stroke: it.color,
          strokeWidth: Math.max(3, it.size * 0.24),
        });
      } else {
        scene.path(it.d, { fill: it.color });
      }
    }

    return scene;
  },
};
