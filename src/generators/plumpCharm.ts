import { hueShiftedShadow } from '../core/aesthetics';
import { clamp, DEG2RAD, fmt, lerpColor, roundedPolygonFromPoints } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type Pt = [number, number];

const CHARM_PALETTES: Record<string, { colors: string[]; rim: string }> = {
  macaron: {
    colors: ['#fb7185', '#60a5fa', '#86efac', '#fde047', '#c084fc'],
    rim: '#f43f5e',
  },
  berrySoda: {
    colors: ['#f43f5e', '#38bdf8', '#f472b6', '#2dd4bf', '#facc15'],
    rim: '#18181b',
  },
  pastelMilk: {
    colors: ['#f9a8d4', '#93c5fd', '#a7f3d0', '#fde68a', '#ddd6fe'],
    rim: '#9d174d',
  },
  cyberCandy: {
    colors: ['#e879f9', '#22d3ee', '#a3e635', '#fb7185', '#f8fafc'],
    rim: '#1e1b4b',
  },
};

function rotatePt(x: number, y: number, cx: number, cy: number, deg: number): Pt {
  const r = deg * DEG2RAD;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
}

function roundedRectPathRot(
  cx: number,
  cy: number,
  w: number,
  h: number,
  rx: number,
  rotDeg: number
): string {
  const hw = w / 2;
  const hh = h / 2;
  const r = Math.min(rx, hw, hh);
  const pts: Pt[] = [];
  const corners: [number, number, number][] = [
    [cx + hw - r, cy - hh + r, -90],
    [cx + hw - r, cy + hh - r, 0],
    [cx - hw + r, cy + hh - r, 90],
    [cx - hw + r, cy - hh + r, 180],
  ];
  for (const [ox, oy, startDeg] of corners) {
    for (let i = 0; i <= 7; i++) {
      const a = (startDeg + (90 * i) / 7) * DEG2RAD;
      pts.push(rotatePt(ox + r * Math.cos(a), oy + r * Math.sin(a), cx, cy, rotDeg));
    }
  }
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p[0])} ${fmt(p[1])}`).join(' ') + ' Z';
}

function circlePath(cx: number, cy: number, r: number): string {
  return [
    `M ${fmt(cx - r)} ${fmt(cy)}`,
    `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}`,
    `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}`,
    'Z',
  ].join(' ');
}

function buildPlumpStarPath(cx: number, cy: number, size: number, plumpness: number, rotDeg: number): string {
  const rOut = size * 0.62;
  const rIn = rOut * (0.4 + plumpness * 0.22);
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = (rotDeg - 90 + i * 36) * DEG2RAD;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return roundedPolygonFromPoints(pts, size * (0.06 + plumpness * 0.14), true);
}

function buildPlumpHeartPath(cx: number, cy: number, size: number, rotDeg: number): string {
  const pts: Pt[] = [];
  const steps = 40;
  const s = (size * 0.56) / 16.5;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const hx = 16 * Math.pow(Math.sin(t), 3) * s;
    const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s;
    pts.push(rotatePt(cx + hx, cy + hy, cx, cy, rotDeg));
  }
  return pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z';
}

function buildPlumpCrossPath(cx: number, cy: number, size: number, plumpness: number, rotDeg: number): string {
  const L = size * 0.54;
  const t = size * (0.18 + plumpness * 0.16);
  const raw: Pt[] = [
    [-t, -L], [t, -L], [t, -t], [L, -t], [L, t], [t, t],
    [t, L], [-t, L], [-t, t], [-L, t], [-L, -t], [-t, -t],
  ];
  const rotated = raw.map(([nx, ny]) => rotatePt(cx + nx, cy + ny, cx, cy, rotDeg + 45));
  return roundedPolygonFromPoints(rotated, t * 0.92, true);
}

interface CharmPiece {
  paths: { d: string; colorIdx: number; isHighlight?: boolean }[];
}

function buildCharmUnit(
  mode: string,
  cx: number,
  cy: number,
  size: number,
  plump: number,
  rotDeg: number,
  colorSeedIdx: number,
  seqIdx: number
): CharmPiece {
  if (mode === 'kiraBeads') {
    // Signature Kira-pop A-B-C-D beading rhythm: Star ★ -> Plump X ✖ -> Heart ♥ -> Pill Capsule!
    const slot = seqIdx % 4;
    if (slot === 0) {
      return { paths: [{ d: buildPlumpStarPath(cx, cy, size * 1.05, plump, rotDeg), colorIdx: colorSeedIdx }] };
    }
    if (slot === 1) {
      return { paths: [{ d: buildPlumpCrossPath(cx, cy, size * 0.96, plump, rotDeg), colorIdx: colorSeedIdx }] };
    }
    if (slot === 2) {
      return { paths: [{ d: buildPlumpHeartPath(cx, cy, size * 1.02, rotDeg), colorIdx: colorSeedIdx }] };
    }
    const w = size * 1.08;
    const h = size * (0.48 + plump * 0.22);
    return {
      paths: [{ d: roundedRectPathRot(cx, cy, w, h, h * 0.48, rotDeg), colorIdx: colorSeedIdx }],
    };
  }

  if (mode === 'heartStar') {
    if (seqIdx % 2 === 0) {
      return { paths: [{ d: buildPlumpHeartPath(cx, cy, size * 1.05, rotDeg), colorIdx: colorSeedIdx }] };
    }
    return { paths: [{ d: buildPlumpStarPath(cx, cy, size * 1.05, plump, rotDeg), colorIdx: colorSeedIdx }] };
  }

  if (mode === 'plumpX') {
    return {
      paths: [{ d: buildPlumpCrossPath(cx, cy, size, plump, rotDeg), colorIdx: colorSeedIdx }],
    };
  }

  if (mode === 'pillDot') {
    if (seqIdx % 2 === 0) {
      const w = size * 1.18;
      const h = size * (0.52 + plump * 0.24);
      return {
        paths: [{ d: roundedRectPathRot(cx, cy, w, h, h * 0.48, rotDeg), colorIdx: colorSeedIdx }],
      };
    } else {
      const r = size * (0.34 + plump * 0.14);
      return {
        paths: [{ d: circlePath(cx, cy, r), colorIdx: colorSeedIdx }],
      };
    }
  }

  if (mode === 'ringBadge') {
    const r = size * 0.56;
    const pillW = size * 1.38;
    const pillH = size * (0.44 + plump * 0.18);
    const [px, py] = rotatePt(cx, cy + r * 0.24, cx, cy, rotDeg);
    return {
      paths: [
        { d: circlePath(cx, cy, r), colorIdx: colorSeedIdx },
        { d: circlePath(cx, cy, r * 0.68), colorIdx: colorSeedIdx + 2 },
        {
          d: roundedRectPathRot(px, py, pillW, pillH, pillH * 0.48, rotDeg - 8),
          colorIdx: colorSeedIdx + 1,
        },
      ],
    };
  }

  // flower: 4-petal plump clover + center button
  const petalDist = size * 0.28;
  const petalR = size * (0.28 + plump * 0.08);
  const paths: CharmPiece['paths'] = [];
  for (let k = 0; k < 4; k++) {
    const [px, py] = rotatePt(cx + petalDist, cy, cx, cy, rotDeg + k * 90 + 45);
    paths.push({ d: circlePath(px, py, petalR), colorIdx: colorSeedIdx });
  }
  paths.push({ d: circlePath(cx, cy, size * 0.22), colorIdx: colorSeedIdx + 2 });
  return { paths };
}

export const plumpCharmGenerator: GeneratorDefinition = {
  id: 'plumpCharm',
  name: '圆润几何挂件',
  enName: 'plumpCharm',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description:
    '支持混搭串珠（★+✖+♥+胶囊）、甜心星链、胖叉串与圆章叠牌，可沿轮眉拱弧、S 流线或花环圆阵排布并支持自定义应援色',
  interactionHint: '点击画布上的任意挂件单元，可单独切换它的马卡龙跳色',
  customActions: [{ id: 'resetColors', label: '复位单颗改色' }],
  createInitialInteractiveState: () => ({ colorBumps: {} as Record<number, number> }),
  onAction(actionId) {
    if (actionId === 'resetColors') {
      return { interactiveState: { colorBumps: {} } };
    }
    return {};
  },
  onRandomize(nextParams) {
    // Keep unitSize proportional to count & span so charms stay distinct and rhythmic
    if (nextParams.layout !== 'single') {
      const cnt = Math.max(3, Math.round(nextParams.count || 5));
      const ideal = Math.round((nextParams.span || 620) / cnt * 0.96);
      nextParams.unitSize = clamp(Math.round(ideal / 4) * 4, 88, 220);
    } else {
      nextParams.unitSize = 310;
    }
    return {
      params: nextParams,
      interactiveState: { colorBumps: {} },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    if (ev.type !== 'pointerdown') return null;
    const state = rawState || { colorBumps: {} };
    const count = p.layout === 'single' ? 1 : Math.max(2, Math.round(p.count));
    const centers = computeCharmCenters(count, p.layout, p.span, p.arcBend);
    let hit = -1;
    let best = p.unitSize * 0.7;
    centers.forEach((c, idx) => {
      const d = Math.hypot(ev.x - c.x, ev.y - c.y);
      if (d < best) {
        best = d;
        hit = idx;
      }
    });
    if (hit >= 0) {
      const next = { ...(state.colorBumps || {}) };
      next[hit] = (next[hit] ?? 0) + 1;
      return { ...state, colorBumps: next };
    }
    return null;
  },
  params: [
    {
      key: 'charmMode',
      label: '挂件串珠组合',
      type: 'select',
      options: [
        { label: 'Kira 混搭串珠链 (★+✖+♥+胶囊)', value: 'kiraBeads' },
        { label: '甜心 × 五角星交替链', value: 'heartStar' },
        { label: '经典胖叉串 ✖', value: 'plumpX' },
        { label: '圆 + 圆边矩形交替链', value: 'pillDot' },
        { label: '圆套胶囊叠牌章', value: 'ringBadge' },
        { label: '四叶花扣串', value: 'flower' },
      ],
    },
    {
      key: 'layout',
      label: '排列轨迹',
      type: 'segmented',
      options: [
        { label: '轮眉拱弧', value: 'arch' },
        { label: 'S 型流线', value: 'sWave' },
        { label: '圆环花冠', value: 'ring' },
        { label: '单枚大章', value: 'single' },
      ],
    },
    {
      key: 'count',
      label: '串联数量',
      type: 'slider',
      min: 3,
      max: 10,
      step: 1,
      visibleWhen: (p) => p.layout !== 'single',
    },
    {
      key: 'span',
      label: '队列跨度 / 花环直径',
      type: 'slider',
      min: 300,
      max: 820,
      step: 10,
      visibleWhen: (p) => p.layout !== 'single',
    },
    {
      key: 'arcBend',
      label: '弯曲拱度 / 波幅',
      type: 'slider',
      min: -240,
      max: 240,
      step: 5,
      visibleWhen: (p) => p.layout === 'arch' || p.layout === 'sWave',
    },
    { key: 'unitSize', label: '单个尺寸', type: 'slider', min: 70, max: 360, step: 4 },
    { key: 'plumpness', label: '圆胖饱满度', type: 'slider', min: 0.1, max: 1, step: 0.05 },
    { key: 'tiltStep', label: '俏皮歪斜角', type: 'slider', min: -35, max: 35, step: 1, unit: '°' },
    { key: 'whiteBorder', label: '贴纸粗白边', type: 'slider', min: 0, max: 30, step: 1 },
    { key: 'outerRim', label: '外层果冻勾边', type: 'slider', min: 0, max: 18, step: 1 },
    { key: 'jellyGloss', label: '糖果高光点缀', type: 'boolean' },
    {
      key: 'palette',
      label: '马卡龙 / 应援色盘',
      type: 'select',
      options: [
        { label: '粉蓝薄荷 (参考图轮眉)', value: 'macaron' },
        { label: '莓果苏打黑边', value: 'berrySoda' },
        { label: '奶油粉彩', value: 'pastelMilk' },
        { label: '电音赛博糖', value: 'cyberCandy' },
        { label: '自定义角色应援色', value: 'custom' },
      ],
    },
    {
      key: 'customC1',
      label: '自定义色 1',
      type: 'color',
      colorRole: 'primary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC2',
      label: '自定义色 2',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC3',
      label: '自定义色 3',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customInk',
      label: '外层果冻边色',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => p.palette === 'custom',
    },
  ],
  defaultParams: {
    charmMode: 'kiraBeads',
    layout: 'arch',
    count: 5,
    span: 660,
    arcBend: 135,
    unitSize: 148,
    plumpness: 0.65,
    tiltStep: 10,
    whiteBorder: 18,
    outerRim: 8,
    jellyGloss: true,
    palette: 'macaron',
    customC1: '#fb7185',
    customC2: '#38bdf8',
    customC3: '#fde047',
    customInk: '#2e1065',
  },
  presets: [
    {
      name: 'Kira 混搭串珠拱弧链 (★+✖+♥+胶囊)',
      params: {
        charmMode: 'kiraBeads',
        layout: 'arch',
        count: 5,
        span: 660,
        arcBend: 135,
        unitSize: 148,
        plumpness: 0.65,
        tiltStep: 10,
        whiteBorder: 18,
        outerRim: 8,
        jellyGloss: true,
        palette: 'macaron',
      },
    },
    {
      name: '轮眉粉蓝薄荷胖叉串 (参考图同款)',
      params: {
        charmMode: 'plumpX',
        layout: 'arch',
        count: 4,
        span: 620,
        arcBend: 145,
        unitSize: 156,
        plumpness: 0.65,
        tiltStep: 12,
        whiteBorder: 18,
        outerRim: 8,
        jellyGloss: true,
        palette: 'macaron',
      },
    },
    {
      name: 'S 型流线甜心星链',
      params: {
        charmMode: 'heartStar',
        layout: 'sWave',
        count: 6,
        span: 700,
        arcBend: 110,
        unitSize: 132,
        plumpness: 0.6,
        tiltStep: 8,
        whiteBorder: 16,
        outerRim: 8,
        jellyGloss: true,
        palette: 'pastelMilk',
      },
    },
    {
      name: '单枚大号圆环叠圆边矩形章',
      params: {
        charmMode: 'ringBadge',
        layout: 'single',
        unitSize: 340,
        plumpness: 0.55,
        tiltStep: -6,
        whiteBorder: 24,
        outerRim: 12,
        jellyGloss: true,
        palette: 'berrySoda',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const pal =
      p.palette === 'custom'
        ? {
            colors: [
              p.customC1 || '#fb7185',
              p.customC2 || '#38bdf8',
              p.customC3 || '#fde047',
              lerpColor(p.customC1 || '#fb7185', '#ffffff', 0.35),
            ],
            rim: p.customInk || '#2e1065',
          }
        : CHARM_PALETTES[p.palette] || CHARM_PALETTES.macaron;

    const bumps: Record<number, number> = ctx.interactiveState?.colorBumps || {};
    const count = p.layout === 'single' ? 1 : Math.max(2, Math.round(p.count));
    const centers = computeCharmCenters(count, p.layout, p.span, p.arcBend);

    const units = centers.map((c, idx) => {
      const wobble = p.layout === 'single' ? p.tiltStep : (idx % 2 === 0 ? 1 : -1) * p.tiltStep;
      const rot = c.tangentDeg + wobble;
      const piece = buildCharmUnit(
        p.charmMode,
        c.x,
        c.y,
        p.unitSize,
        p.plumpness,
        rot,
        idx + (bumps[idx] || 0),
        idx
      );
      return { center: c, rot, piece, idx };
    });

    if (p.outerRim > 0) {
      const sw = (p.whiteBorder + p.outerRim) * 2;
      for (const u of units) {
        for (const sub of u.piece.paths) {
          scene.path(sub.d, {
            fill: pal.rim,
            stroke: pal.rim,
            strokeWidth: sw,
            lineJoin: 'round',
          });
        }
      }
    }

    if (p.whiteBorder > 0) {
      const sw = p.whiteBorder * 2;
      for (const u of units) {
        for (const sub of u.piece.paths) {
          scene.path(sub.d, {
            fill: '#ffffff',
            stroke: '#ffffff',
            strokeWidth: sw,
            lineJoin: 'round',
          });
        }
      }
    }

    for (const u of units) {
      for (let sIdx = 0; sIdx < u.piece.paths.length; sIdx++) {
        const sub = u.piece.paths[sIdx];
        const col = pal.colors[sub.colorIdx % pal.colors.length];
        if (sIdx > 0 && u.piece.paths.length > 1) {
          scene.path(sub.d, {
            fill: '#ffffff',
            stroke: '#ffffff',
            strokeWidth: Math.max(10, p.whiteBorder * 0.9),
            lineJoin: 'round',
          });
        }
        scene.path(sub.d, {
          fill: col,
          stroke: hueShiftedShadow(col, 0.24),
          strokeWidth: 2,
          lineJoin: 'round',
        });
      }

      if (p.jellyGloss) {
        const gx = u.center.x - p.unitSize * 0.14;
        const gy = u.center.y - p.unitSize * 0.16;
        scene.ellipse(gx, gy, p.unitSize * 0.085, p.unitSize * 0.045, {
          fill: '#ffffff',
          fillOpacity: 0.75,
          transform: {
            rotateDeg: -28,
            rotateCx: gx,
            rotateCy: gy,
          },
        });
        scene.circle(gx + p.unitSize * 0.12, gy + p.unitSize * 0.055, p.unitSize * 0.026, {
          fill: '#ffffff',
          fillOpacity: 0.75,
        });
      }
    }

    return scene;
  },
};

function computeCharmCenters(
  count: number,
  layout: string,
  span: number,
  arcBend: number
): { x: number; y: number; tangentDeg: number }[] {
  if (layout === 'single' || count <= 1) {
    return [{ x: 500, y: 500, tangentDeg: 0 }];
  }
  if (layout === 'ring') {
    const R = span * 0.44;
    const res: { x: number; y: number; tangentDeg: number }[] = [];
    for (let i = 0; i < count; i++) {
      const deg = -90 + (360 / count) * i;
      const rad = deg * DEG2RAD;
      res.push({
        x: 500 + R * Math.cos(rad),
        y: 500 + R * Math.sin(rad),
        tangentDeg: deg + 90,
      });
    }
    return res;
  }

  const res: { x: number; y: number; tangentDeg: number }[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const u = t - 0.5; // -0.5 .. +0.5
    const x = 500 + u * span;
    if (layout === 'arch') {
      const y = 500 + arcBend * 0.35 - (1 - 4 * u * u) * arcBend;
      const dydx = (8 * u * arcBend) / (span || 1);
      const deg = (Math.atan(dydx) * 180) / Math.PI;
      res.push({ x, y, tangentDeg: deg });
    } else if (layout === 'sWave') {
      const theta = u * Math.PI * 2;
      const y = 500 - Math.sin(theta) * arcBend * 0.65;
      const dydx = (-Math.cos(theta) * Math.PI * 2 * arcBend * 0.65) / (span || 1);
      const deg = (Math.atan(dydx) * 180) / Math.PI;
      res.push({ x, y, tangentDeg: deg * 0.55 });
    } else {
      res.push({ x, y: 500, tangentDeg: 0 });
    }
  }
  return res;
}
