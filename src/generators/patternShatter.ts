import { clamp, createRng, DEG2RAD, fmt, fourPointStarPath, lerpColor } from '../core/math';
import { hueShiftedShadow } from '../core/aesthetics';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type Pt = [number, number];

interface CutLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

interface ShatterState {
  cuts: CutLine[];
  activeDraft: CutLine | null;
  cellOverrides: Record<number, number>;
}

const PALETTES: Record<string, { name: string; colors: string[]; ink: string }> = {
  kiraPop: {
    name: '甜酷樱粉蓝',
    colors: ['#fb7185', '#60a5fa', '#86efac', '#fde047', '#f472b6'],
    ink: '#f43f5e',
  },
  candyMint: {
    name: '苏打薄荷糖',
    colors: ['#38bdf8', '#a78bfa', '#34d399', '#f9a8d4', '#fde68a'],
    ink: '#6366f1',
  },
  sunsetRace: {
    name: '赛用红黄黑',
    colors: ['#ef4444', '#facc15', '#38bdf8', '#fb923c', '#e4e4e7'],
    ink: '#18181b',
  },
  cyberBerry: {
    name: '电音莓果紫',
    colors: ['#e879f9', '#22d3ee', '#a3e635', '#f43f5e', '#818cf8'],
    ink: '#4c1d95',
  },
  matchaPeach: {
    name: '宇治蜜桃奶',
    colors: ['#fda4af', '#86efac', '#fef08a', '#f9a8d4', '#6ee7b7'],
    ink: '#3f2e3e',
  },
  mechaMono: {
    name: '机能银灰橙',
    colors: ['#f4f4f5', '#a1a1aa', '#f97316', '#e4e4e7', '#52525b'],
    ink: '#18181b',
  },
};

type PatternKind = 'checker' | 'polka' | 'stripes' | 'sparkles' | 'solid';
const RICH_PATTERNS: PatternKind[] = ['checker', 'polka', 'stripes', 'sparkles'];

function defaultCuts(): CutLine[] {
  return [
    { x1: 120, y1: 310, x2: 890, y2: 490 },
    { x1: 250, y1: 870, x2: 690, y2: 130 },
    { x1: 130, y1: 660, x2: 880, y2: 740 },
    { x1: 540, y1: 120, x2: 850, y2: 860 },
  ];
}

/**
 * Generates compositionally balanced livery cut lines using primary flow angle + counter-tension cuts
 * (prevents chaotic tiny slivers while guaranteeing fresh, designer-grade shard proportions!).
 */
function generateCompositionalCuts(rng: () => number): CutLine[] {
  const cuts: CutLine[] = [];
  const mainDeg = -55 + rng() * 110;
  const mainRad = mainDeg * DEG2RAD;
  const ux = Math.cos(mainRad);
  const uy = Math.sin(mainRad);
  const nx = -uy;
  const ny = ux;

  // 2 parallel-ish primary flow cuts with golden-ratio spacing
  const primaryOffsets = [-115 + (rng() - 0.5) * 50, 95 + (rng() - 0.5) * 60];
  for (const off of primaryOffsets) {
    const tiltJitter = (rng() - 0.5) * 14 * DEG2RAD;
    const dx = Math.cos(mainRad + tiltJitter) * 680;
    const dy = Math.sin(mainRad + tiltJitter) * 680;
    const mx = 500 + nx * off;
    const my = 500 + ny * off;
    cuts.push({ x1: mx - dx, y1: my - dy, x2: mx + dx, y2: my + dy });
  }

  // 1 or 2 cross-tension cuts at 65°..115° relative to main flow
  const crossCount = rng() < 0.55 ? 2 : 1;
  for (let i = 0; i < crossCount; i++) {
    const crossRad = mainRad + (72 + rng() * 38) * DEG2RAD;
    const cdx = Math.cos(crossRad) * 680;
    const cdy = Math.sin(crossRad) * 680;
    const along = (i === 0 ? -1 : 1) * (60 + rng() * 95);
    const mx = 500 + ux * along;
    const my = 500 + uy * along;
    cuts.push({ x1: mx - cdx, y1: my - cdy, x2: mx + cdx, y2: my + cdy });
  }

  return cuts;
}

function polyAreaSigned(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a * 0.5;
}

function polyCentroid(pts: Pt[]): Pt {
  let cx = 0;
  let cy = 0;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    const cross = x1 * y2 - x2 * y1;
    a += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(a) < 1e-4) {
    const sx = pts.reduce((s, p) => s + p[0], 0) / (pts.length || 1);
    const sy = pts.reduce((s, p) => s + p[1], 0) / (pts.length || 1);
    return [sx, sy];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

function pointInPoly(px: number, py: number, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function splitConvexPolyByLine(
  poly: Pt[],
  ax: number,
  ay: number,
  bx: number,
  by: number
): [Pt[], Pt[]] {
  const dx = bx - ax;
  const dy = by - ay;
  const side = (p: Pt) => dx * (p[1] - ay) - dy * (p[0] - ax);

  const clipHalf = (keepPositive: boolean): Pt[] => {
    const out: Pt[] = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const curr = poly[i];
      const prev = poly[(i - 1 + n) % n];
      const sc = keepPositive ? side(curr) : -side(curr);
      const sp = keepPositive ? side(prev) : -side(prev);
      if (sc >= -1e-6) {
        if (sp < -1e-6) {
          const t = sp / (sp - sc);
          out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
        }
        out.push(curr);
      } else if (sp >= -1e-6) {
        const t = sp / (sp - sc);
        out.push([prev[0] + (curr[0] - prev[0]) * t, prev[1] + (curr[1] - prev[1]) * t]);
      }
    }
    return out;
  };

  return [clipHalf(true), clipHalf(false)];
}

function buildBaseConvexShape(shape: string, size: number): Pt[] {
  const cx = 500;
  const cy = 500;
  const r = size / 2;
  if (shape === 'arch') {
    const hw = r * 0.86;
    const hh = r * 0.96;
    const pts: Pt[] = [];
    const steps = 28;
    const archCy = cy - hh + hw;
    for (let i = 0; i <= steps; i++) {
      const a = Math.PI + (Math.PI * i) / steps;
      pts.push([cx + hw * Math.cos(a), archCy + hw * Math.sin(a)]);
    }
    pts.push([cx + hw, cy + hh]);
    pts.push([cx - hw, cy + hh]);
    return pts;
  }
  if (shape === 'circle') {
    const pts: Pt[] = [];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return pts;
  }
  if (shape === 'diamond') {
    return [
      [cx, cy - r * 1.02],
      [cx + r * 0.96, cy],
      [cx, cy + r * 1.02],
      [cx - r * 0.96, cy],
    ];
  }
  if (shape === 'wing') {
    return [
      [cx - r * 1.02, cy - r * 0.56],
      [cx + r * 0.88, cy - r * 0.82],
      [cx + r * 1.04, cy + r * 0.48],
      [cx - r * 0.78, cy + r * 0.84],
    ];
  }
  const hw = r * 0.95;
  const hh = r * 0.82;
  return [
    [cx - hw, cy - hh],
    [cx + hw, cy - hh],
    [cx + hw, cy + hh],
    [cx - hw, cy + hh],
  ];
}

function ptsToPath(pts: Pt[], cornerRadius = 0): string {
  if (pts.length < 3) return '';
  if (cornerRadius <= 0.5) {
    return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p[0])} ${fmt(p[1])}`).join(' ') + ' Z';
  }
  const n = pts.length;
  const parts: string[] = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const cr = Math.min(cornerRadius, l1 * 0.42, l2 * 0.42);
    const p1x = curr[0] + (v1x / l1) * cr;
    const p1y = curr[1] + (v1y / l1) * cr;
    const p2x = curr[0] + (v2x / l2) * cr;
    const p2y = curr[1] + (v2y / l2) * cr;
    parts.push(`${i === 0 ? 'M' : 'L'} ${fmt(p1x)} ${fmt(p1y)}`);
    parts.push(`Q ${fmt(curr[0])} ${fmt(curr[1])} ${fmt(p2x)} ${fmt(p2y)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function bboxOf(pts: Pt[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of pts) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, maxX, maxY };
}

function computeShards(baseShape: string, baseSize: number, cuts: CutLine[]): Pt[][] {
  let shards: Pt[][] = [buildBaseConvexShape(baseShape, baseSize)];
  for (const cut of cuts) {
    if (Math.hypot(cut.x2 - cut.x1, cut.y2 - cut.y1) < 18) continue;
    const next: Pt[][] = [];
    for (const poly of shards) {
      const [a, b] = splitConvexPolyByLine(poly, cut.x1, cut.y1, cut.x2, cut.y2);
      if (a.length >= 3 && Math.abs(polyAreaSigned(a)) > 350) next.push(a);
      if (b.length >= 3 && Math.abs(polyAreaSigned(b)) > 350) next.push(b);
    }
    if (next.length > 0) shards = next;
  }
  return shards;
}

export const patternShatterGenerator: GeneratorDefinition = {
  id: 'patternShatter',
  name: '花纹切割拼布',
  enName: 'patternShatter',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    'Kira 甜酷痛车核心底纹：支持画布手划刀线与主次黄金分割，内置 60-30-10 疏密留白节奏与无限自定义应援色盘',
  interactionHint: '按住鼠标划直线直接切一刀！单击任意碎片可单独切换它的花纹与跳色',
  customActions: [
    { id: 'randomCuts', label: '黄金比例重切几刀', variant: 'primary' },
    { id: 'undoCut', label: '撤销上一刀' },
    { id: 'clearCuts', label: '清空全部刀线', variant: 'danger' },
  ],
  createInitialInteractiveState: (): ShatterState => ({
    cuts: defaultCuts(),
    activeDraft: null,
    cellOverrides: {},
  }),
  onAction(actionId, _p, rawState) {
    const state = (rawState || { cuts: defaultCuts(), cellOverrides: {} }) as ShatterState;
    if (actionId === 'clearCuts') {
      return { interactiveState: { cuts: [], activeDraft: null, cellOverrides: {} } };
    }
    if (actionId === 'undoCut') {
      return {
        interactiveState: {
          ...state,
          cuts: (state.cuts || []).slice(0, -1),
          activeDraft: null,
        },
      };
    }
    if (actionId === 'randomCuts') {
      const rng = createRng(Math.floor(Math.random() * 99999));
      return {
        interactiveState: {
          cuts: generateCompositionalCuts(rng),
          activeDraft: null,
          cellOverrides: {},
        },
      };
    }
    return {};
  },
  onRandomize(_nextParams, _prevState, rng) {
    return {
      interactiveState: {
        cuts: generateCompositionalCuts(rng),
        activeDraft: null,
        cellOverrides: {},
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || { cuts: defaultCuts(), cellOverrides: {} }) as ShatterState;
    const cuts = state.cuts || defaultCuts();

    if (ev.type === 'pointerdown') {
      return {
        ...state,
        cuts,
        activeDraft: { x1: ev.x, y1: ev.y, x2: ev.x, y2: ev.y },
      };
    }
    if (ev.type === 'pointermove' && ev.isDragging && state.activeDraft) {
      return {
        ...state,
        activeDraft: { ...state.activeDraft, x2: ev.x, y2: ev.y },
      };
    }
    if (ev.type === 'pointerup' && state.activeDraft) {
      const d = state.activeDraft;
      const dist = Math.hypot(d.x2 - d.x1, d.y2 - d.y1);
      if (dist >= 32) {
        const ux = (d.x2 - d.x1) / dist;
        const uy = (d.y2 - d.y1) / dist;
        const mx = (d.x1 + d.x2) / 2;
        const my = (d.y1 + d.y2) / 2;
        const fullCut: CutLine = {
          x1: mx - ux * 700,
          y1: my - uy * 700,
          x2: mx + ux * 700,
          y2: my + uy * 700,
        };
        return {
          ...state,
          cuts: [...cuts, fullCut],
          activeDraft: null,
        };
      }
      const shards = computeShards(p.baseShape, p.baseSize, cuts);
      const nextOverrides = { ...(state.cellOverrides || {}) };
      for (let i = 0; i < shards.length; i++) {
        if (pointInPoly(ev.x, ev.y, shards[i])) {
          nextOverrides[i] = (nextOverrides[i] ?? 0) + 1;
          break;
        }
      }
      return { ...state, activeDraft: null, cellOverrides: nextOverrides };
    }
    return null;
  },
  params: [
    {
      key: 'baseShape',
      label: '底板轮廓',
      type: 'segmented',
      options: [
        { label: '翼子板斜块', value: 'wing' },
        { label: '方形画幅', value: 'rect' },
        { label: '圆拱徽章', value: 'arch' },
        { label: '正圆形', value: 'circle' },
        { label: '菱形', value: 'diamond' },
      ],
    },
    { key: 'baseSize', label: '整体尺寸', type: 'slider', min: 420, max: 820, step: 10 },
    { key: 'explode', label: '切缝炸开间距', type: 'slider', min: 0, max: 46, step: 1 },
    { key: 'shearSlip', label: '错位滑移张力', type: 'slider', min: 0, max: 40, step: 1 },
    { key: 'cornerRadius', label: '碎片糖果圆角', type: 'slider', min: 0, max: 32, step: 1 },
    {
      key: 'solidRatio',
      label: '纯色呼吸留白块占比 (疏密节奏)',
      type: 'slider',
      min: 0,
      max: 70,
      step: 5,
      unit: '%',
    },
    { key: 'patternScale', label: '内部花纹密度', type: 'slider', min: 16, max: 52, step: 2 },
    { key: 'patternContrast', label: '花纹对比度', type: 'slider', min: 15, max: 65, step: 1, unit: '%' },
    { key: 'whiteBorder', label: '内层贴纸粗白边', type: 'slider', min: 0, max: 28, step: 1 },
    { key: 'outerHalo', label: '外层彩色套边', type: 'slider', min: 0, max: 24, step: 1 },
    {
      key: 'palette',
      label: '痛车主题色盘',
      type: 'select',
      options: [
        { label: '甜酷樱粉蓝 (参考图同款)', value: 'kiraPop' },
        { label: '苏打薄荷糖', value: 'candyMint' },
        { label: '宇治蜜桃奶', value: 'matchaPeach' },
        { label: '赛用红黄黑', value: 'sunsetRace' },
        { label: '电音莓果紫', value: 'cyberBerry' },
        { label: '机能银灰橙', value: 'mechaMono' },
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
    {
      key: 'customInk',
      label: '外框套边色',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => p.palette === 'custom',
    },
    { key: 'stitchLine', label: '块内虚线缝纫边', type: 'boolean' },
    { key: 'sparkleDecor', label: '切缝散落闪星贴纸', type: 'boolean' },
    { key: 'seed', label: '花纹与闪星种子', type: 'seed' },
  ],
  defaultParams: {
    baseShape: 'wing',
    baseSize: 680,
    explode: 16,
    shearSlip: 12,
    cornerRadius: 16,
    solidRatio: 30,
    patternScale: 28,
    patternContrast: 34,
    whiteBorder: 14,
    outerHalo: 10,
    palette: 'kiraPop',
    customC1: '#fb7185',
    customC2: '#38bdf8',
    customC3: '#fde047',
    customInk: '#2e1065',
    stitchLine: true,
    sparkleDecor: true,
    seed: 2026,
  },
  presets: [
    {
      name: 'Kira 偶像翼子板拼布 (参考图同款)',
      params: {
        baseShape: 'wing',
        baseSize: 680,
        explode: 16,
        shearSlip: 12,
        cornerRadius: 16,
        solidRatio: 30,
        patternScale: 28,
        patternContrast: 34,
        whiteBorder: 14,
        outerHalo: 10,
        palette: 'kiraPop',
        stitchLine: true,
        sparkleDecor: true,
      },
    },
    {
      name: '苏打糖果圆拱切片',
      params: {
        baseShape: 'arch',
        baseSize: 660,
        explode: 20,
        shearSlip: 6,
        cornerRadius: 18,
        solidRatio: 35,
        patternScale: 26,
        patternContrast: 36,
        whiteBorder: 16,
        outerHalo: 12,
        palette: 'candyMint',
        stitchLine: true,
        sparkleDecor: true,
      },
    },
    {
      name: '机能重工银橙破片',
      params: {
        baseShape: 'wing',
        baseSize: 700,
        explode: 14,
        shearSlip: 28,
        cornerRadius: 4,
        solidRatio: 45,
        patternScale: 22,
        patternContrast: 40,
        whiteBorder: 8,
        outerHalo: 8,
        palette: 'mechaMono',
        stitchLine: false,
        sparkleDecor: false,
      },
    },
    {
      name: '赛用利刃错位破片',
      params: {
        baseShape: 'diamond',
        baseSize: 700,
        explode: 12,
        shearSlip: 32,
        cornerRadius: 4,
        solidRatio: 35,
        patternScale: 24,
        patternContrast: 42,
        whiteBorder: 10,
        outerHalo: 8,
        palette: 'sunsetRace',
        stitchLine: false,
        sparkleDecor: false,
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const state = (ctx.interactiveState || {}) as ShatterState;
    const cuts = state.cuts ?? defaultCuts();
    const overrides = state.cellOverrides || {};
    const rng = createRng(p.seed || 1);

    const pal =
      p.palette === 'custom'
        ? {
            name: '自定义',
            // 60-30-10 weighted color slots: C1 appears twice for dominant mass!
            colors: [
              p.customC1 || '#fb7185',
              p.customC2 || '#38bdf8',
              p.customC1 || '#fb7185',
              p.customC3 || '#fde047',
              lerpColor(p.customC2 || '#38bdf8', '#ffffff', 0.35),
            ],
            ink: p.customInk || '#2e1065',
          }
        : PALETTES[p.palette] || PALETTES.kiraPop;

    const shards = computeShards(p.baseShape, p.baseSize, cuts);

    // Rank shards by area so we can apply 60-30-10 figure-ground breathing space!
    const areas = shards.map((pts, idx) => ({ idx, area: Math.abs(polyAreaSigned(pts)) }));
    const sortedByArea = [...areas].sort((a, b) => b.area - a.area);
    const solidTargetCount = Math.round(shards.length * ((p.solidRatio ?? 30) / 100));
    const breathingSet = new Set<number>();
    // Keep largest shard as focal hero pattern; assign solid breathing room to secondary/small shards
    for (let k = 1; k < sortedByArea.length && breathingSet.size < solidTargetCount; k += 2) {
      breathingSet.add(sortedByArea[k].idx);
    }

    const ALL_PATTERNS: PatternKind[] = ['checker', 'polka', 'stripes', 'sparkles', 'solid'];

    const prepared = shards.map((rawPts, idx) => {
      const [cx, cy] = polyCentroid(rawPts);
      const dx = cx - 500;
      const dy = cy - 500;
      const dist = Math.hypot(dx, dy) || 1;
      const slipSign = idx % 2 === 0 ? 1 : -1;
      const ox = (dx / dist) * p.explode + (-dy / dist) * p.shearSlip * slipSign * 0.55;
      const oy = (dy / dist) * p.explode + (dx / dist) * p.shearSlip * slipSign * 0.55;
      const pts: Pt[] = rawPts.map(([x, y]) => [x + ox, y + oy]);
      const d = ptsToPath(pts, p.cornerRadius);
      const bump = overrides[idx] || 0;
      const baseColor = pal.colors[(idx + bump) % pal.colors.length];
      const patKind: PatternKind =
        bump > 0
          ? ALL_PATTERNS[(idx + bump) % ALL_PATTERNS.length]
          : breathingSet.has(idx)
            ? 'solid'
            : RICH_PATTERNS[idx % RICH_PATTERNS.length];
      return { idx, pts, d, baseColor, patKind, centroid: [cx + ox, cy + oy] as Pt };
    });

    // Pass 1: Unified outer candy colored halo behind all shards
    if (p.outerHalo > 0) {
      const totalStroke = (p.whiteBorder + p.outerHalo) * 2;
      for (const s of prepared) {
        scene.path(s.d, {
          fill: pal.ink,
          stroke: pal.ink,
          strokeWidth: totalStroke,
          lineJoin: 'round',
        });
      }
    }

    // Pass 2: Crisp die-cut white sticker border
    if (p.whiteBorder > 0) {
      for (const s of prepared) {
        scene.path(s.d, {
          fill: '#ffffff',
          stroke: '#ffffff',
          strokeWidth: p.whiteBorder * 2,
          lineJoin: 'round',
        });
      }
    }

    // Pass 3: Each shard's base color + clipped internal pattern!
    const contrast = clamp(p.patternContrast / 100, 0.08, 0.85);
    const step = Math.max(12, p.patternScale);

    for (const s of prepared) {
      scene.path(s.d, { fill: s.baseColor });

      const clipId = scene.addClipPath(`shard-clip-${s.idx}`, s.d);
      const patColor = lerpColor(s.baseColor, '#ffffff', contrast);
      const darkTone = hueShiftedShadow(s.baseColor, 0.28);
      const bb = bboxOf(s.pts);

      if (s.patKind === 'checker') {
        const cs = step * 0.95;
        const c0 = Math.floor(bb.minX / cs);
        const c1 = Math.ceil(bb.maxX / cs);
        const r0 = Math.floor(bb.minY / cs);
        const r1 = Math.ceil(bb.maxY / cs);
        let checkerD = '';
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            if ((r + c) % 2 === 0) {
              const x = c * cs;
              const y = r * cs;
              checkerD += `M ${fmt(x)} ${fmt(y)} H ${fmt(x + cs)} V ${fmt(y + cs)} H ${fmt(x)} Z `;
            }
          }
        }
        if (checkerD) {
          scene.path(checkerD, { fill: patColor, clipId });
        }
      } else if (s.patKind === 'polka') {
        const sp = step * 0.92;
        const rowH = sp * 0.866;
        const r0 = Math.floor(bb.minY / rowH) - 1;
        const r1 = Math.ceil(bb.maxY / rowH) + 1;
        const c0 = Math.floor(bb.minX / sp) - 1;
        const c1 = Math.ceil(bb.maxX / sp) + 1;
        const dotR = sp * 0.24;
        for (let r = r0; r <= r1; r++) {
          const shift = r % 2 === 0 ? 0 : sp * 0.5;
          for (let c = c0; c <= c1; c++) {
            scene.circle(c * sp + shift, r * rowH, dotR, {
              fill: patColor,
              clipId,
            });
          }
        }
      } else if (s.patKind === 'stripes') {
        const ang = (s.idx % 2 === 0 ? -38 : 42) * DEG2RAD;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const pitch = step * 0.78;
        const midX = (bb.minX + bb.maxX) / 2;
        const midY = (bb.minY + bb.maxY) / 2;
        const diag = Math.hypot(bb.maxX - bb.minX, bb.maxY - bb.minY);
        const n = Math.ceil(diag / pitch);
        for (let k = -n; k <= n; k++) {
          const ox = midX - sin * k * pitch;
          const oy = midY + cos * k * pitch;
          scene.line(ox - cos * diag, oy - sin * diag, ox + cos * diag, oy + sin * diag, {
            stroke: patColor,
            strokeWidth: pitch * 0.44,
            clipId,
          });
        }
      } else if (s.patKind === 'sparkles') {
        const sp = step * 1.45;
        const c0 = Math.floor(bb.minX / sp);
        const c1 = Math.ceil(bb.maxX / sp);
        const r0 = Math.floor(bb.minY / sp);
        const r1 = Math.ceil(bb.maxY / sp);
        for (let r = r0; r <= r1; r++) {
          for (let c = c0; c <= c1; c++) {
            const sx = (c + (r % 2) * 0.5) * sp;
            const sy = r * sp * 0.88;
            scene.path(fourPointStarPath(sx, sy, sp * 0.26, sp * 0.34, 0.2), {
              fill: patColor,
              clipId,
            });
            scene.circle(sx + sp * 0.42, sy + sp * 0.36, 2.4, {
              fill: '#ffffff',
              fillOpacity: 0.7,
              clipId,
            });
          }
        }
      }

      scene.path(s.d, {
        stroke: darkTone,
        strokeWidth: 2.5,
        fill: 'none',
        strokeOpacity: 0.48,
      });

      if (p.stitchLine) {
        const [scx, scy] = s.centroid;
        const insetPts: Pt[] = s.pts.map(([x, y]) => [
          scx + (x - scx) * 0.88,
          scy + (y - scy) * 0.88,
        ]);
        scene.path(ptsToPath(insetPts, p.cornerRadius * 0.8), {
          stroke: '#ffffff',
          strokeWidth: 2.2,
          dashArray: [7, 6],
          fill: 'none',
          strokeOpacity: 0.85,
          clipId,
        });
      }
    }

    if (p.sparkleDecor && prepared.length > 1) {
      const count = Math.min(7, prepared.length + 1);
      for (let i = 0; i < count; i++) {
        const host = prepared[i % prepared.length];
        const vtx = host.pts[Math.floor(rng() * host.pts.length)];
        const sr = 18 + rng() * 16;
        const starD = fourPointStarPath(vtx[0], vtx[1], sr, sr * 1.22, 0.22);
        const sColor = pal.colors[(i + 2) % pal.colors.length];
        scene.path(starD, {
          fill: '#ffffff',
          stroke: '#ffffff',
          strokeWidth: 9,
          lineJoin: 'round',
        });
        scene.path(starD, { fill: sColor });
      }
    }

    if (state.activeDraft) {
      const d = state.activeDraft;
      scene.line(d.x1, d.y1, d.x2, d.y2, {
        stroke: '#ffffff',
        strokeWidth: 5,
        lineCap: 'round',
        guideOnly: true,
      });
      scene.line(d.x1, d.y1, d.x2, d.y2, {
        stroke: '#f43f5e',
        strokeWidth: 2.5,
        dashArray: [8, 6],
        lineCap: 'round',
        guideOnly: true,
      });
    }

    return scene;
  },
};
