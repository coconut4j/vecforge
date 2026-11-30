import { createRng, DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface DotEdge {
  from: string;
  to: string;
}

interface DotInteractiveState {
  activeKeys: string[];
  edges: DotEdge[];
  pendingStartKey: string | null;
}

function makeDefaultCircuitState(rows = 13, cols = 13): DotInteractiveState {
  const midR = Math.floor(rows / 2);
  const midC = Math.floor(cols / 2);
  const pts: [number, number][] = [
    [midR, midC - 4],
    [midR - 2, midC - 2],
    [midR - 2, midC + 2],
    [midR, midC + 4],
    [midR + 2, midC + 2],
    [midR + 2, midC - 2],
    [midR, midC],
    [midR - 4, midC],
    [midR + 4, midC],
  ];
  const activeKeys = pts.map(([r, c]) => `${r},${c}`);
  const edges: DotEdge[] = [
    { from: `${midR},${midC - 4}`, to: `${midR - 2},${midC - 2}` },
    { from: `${midR - 2},${midC - 2}`, to: `${midR - 2},${midC + 2}` },
    { from: `${midR - 2},${midC + 2}`, to: `${midR},${midC + 4}` },
    { from: `${midR},${midC + 4}`, to: `${midR + 2},${midC + 2}` },
    { from: `${midR + 2},${midC + 2}`, to: `${midR + 2},${midC - 2}` },
    { from: `${midR + 2},${midC - 2}`, to: `${midR},${midC - 4}` },
    { from: `${midR - 4},${midC}`, to: `${midR},${midC}` },
    { from: `${midR},${midC}`, to: `${midR + 4},${midC}` },
  ];
  return { activeKeys, edges, pendingStartKey: null };
}

function getDotCoords(
  r: number,
  c: number,
  rows: number,
  cols: number,
  spacing: number,
  layout: string
): [number, number] {
  const stepY = layout === 'honeycomb' ? spacing * 0.8660254 : spacing;
  const totalW = (cols - 1) * spacing + (layout === 'honeycomb' ? spacing * 0.5 : 0);
  const totalH = (rows - 1) * stepY;
  const ox = 500 - totalW / 2;
  const oy = 500 - totalH / 2;
  const xShift = layout === 'honeycomb' && r % 2 === 1 ? spacing * 0.5 : 0;
  return [ox + c * spacing + xShift, oy + r * stepY];
}

function generateRandomCircuitState(rows: number, cols: number, rng: () => number): DotInteractiveState {
  const activeSet = new Set<string>();
  const edges: DotEdge[] = [];

  if (rng() < 0.5) {
    // Symmetric tactical HUD circuit!
    const midR = Math.floor(rows / 2);
    const midC = Math.floor(cols / 2);
    const branches = 2 + Math.floor(rng() * 3);
    for (let b = 0; b < branches; b++) {
      let dr = Math.floor(rng() * Math.max(1, Math.floor(rows / 2) - 1));
      let dc = Math.floor(rng() * Math.max(1, Math.floor(cols / 2) - 1));
      const steps = 2 + Math.floor(rng() * 3);
      for (let s = 0; s < steps; s++) {
        const dirs = [[0, 2], [2, 0], [1, 1], [1, -1], [0, 1], [1, 0]];
        const [sr, sc] = dirs[Math.floor(rng() * dirs.length)];
        const ndr = Math.max(0, Math.min(Math.floor(rows / 2), dr + sr));
        const ndc = Math.max(0, Math.min(Math.floor(cols / 2), dc + sc));
        if (ndr !== dr || ndc !== dc) {
          for (const [mr, mc] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const r1 = midR + dr * mr;
            const c1 = midC + dc * mc;
            const r2 = midR + ndr * mr;
            const c2 = midC + ndc * mc;
            if (r1 >= 0 && r1 < rows && c1 >= 0 && c1 < cols && r2 >= 0 && r2 < rows && c2 >= 0 && c2 < cols) {
              activeSet.add(`${r1},${c1}`);
              activeSet.add(`${r2},${c2}`);
              edges.push({ from: `${r1},${c1}`, to: `${r2},${c2}` });
            }
          }
          dr = ndr;
          dc = ndc;
        }
      }
    }
    return { activeKeys: Array.from(activeSet), edges, pendingStartKey: null };
  }

  const chains = 4 + Math.floor(rng() * 2);
  for (let ch = 0; ch < chains; ch++) {
    let r = Math.floor(rng() * Math.max(1, rows - 2)) + 1;
    let c = Math.floor(rng() * Math.max(1, cols - 2)) + 1;
    activeSet.add(`${r},${c}`);
    const steps = 3 + Math.floor(rng() * 4);
    for (let s = 0; s < steps; s++) {
      const dirs = [
        [0, 2], [0, -2], [2, 0], [-2, 0], [1, 1], [-1, 1], [1, -1], [-1, -1],
      ];
      const [dr, dc] = dirs[Math.floor(rng() * dirs.length)];
      const nr = Math.max(0, Math.min(rows - 1, r + dr));
      const nc = Math.max(0, Math.min(cols - 1, c + dc));
      if (nr !== r || nc !== c) {
        edges.push({ from: `${r},${c}`, to: `${nr},${nc}` });
        r = nr;
        c = nc;
        activeSet.add(`${r},${c}`);
      }
    }
  }
  return { activeKeys: Array.from(activeSet), edges, pendingStartKey: null };
}

function findNearestDot(
  wx: number,
  wy: number,
  p: Record<string, any>
): string | null {
  const rows = Math.max(3, Math.round(p.rows));
  const cols = Math.max(3, Math.round(p.cols));
  let bestKey: string | null = null;
  let bestDist = p.spacing * 0.58;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [dx, dy] = getDotCoords(r, c, rows, cols, p.spacing, p.layout);
      const d = Math.hypot(wx - dx, wy - dy);
      if (d < bestDist) {
        bestDist = d;
        bestKey = `${r},${c}`;
      }
    }
  }
  return bestKey;
}

export const dotMatrixGenerator: GeneratorDefinition = {
  id: 'dotMatrix',
  name: '点阵',
  enName: 'dotMatrix',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description: '交互式战术点阵面板，支持直接在画布上点选切换、涂抹擦除与两点带箭头连线',
  interactionHint: '支持直接在画布上点击/拖拽点位，或切换「两点连线」依次点击起点和终点',
  customActions: [
    { id: 'randomCircuit', label: '随机电路连线', variant: 'primary' },
    { id: 'clearAll', label: '清空全部绘制', variant: 'danger' },
  ],
  createInitialInteractiveState: () => makeDefaultCircuitState(13, 13),
  onAction(actionId, p) {
    if (actionId === 'clearAll') {
      return {
        interactiveState: { activeKeys: [], edges: [], pendingStartKey: null },
      };
    }
    if (actionId === 'randomCircuit') {
      const rows = Math.max(3, Math.round(p.rows));
      const cols = Math.max(3, Math.round(p.cols));
      const rng = createRng(Math.floor(Math.random() * 99999));
      return {
        interactiveState: generateRandomCircuitState(rows, cols, rng),
      };
    }
    return {};
  },
  onRandomize(nextParams, _prev, rng) {
    const rows = Math.max(5, Math.min(19, Math.round(nextParams.rows)));
    const cols = Math.max(5, Math.min(19, Math.round(nextParams.cols)));
    nextParams.rows = rows;
    nextParams.cols = cols;
    const maxSpan = Math.max(rows - 1, cols - 1, 4);
    nextParams.spacing = Math.max(28, Math.min(72, Math.round(760 / maxSpan / 2) * 2));
    nextParams.activeSize = Math.max(nextParams.dotSize + 3.5, nextParams.activeSize);
    return {
      params: nextParams,
      interactiveState: generateRandomCircuitState(rows, cols, rng),
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state: DotInteractiveState = {
      activeKeys: rawState?.activeKeys || [],
      edges: rawState?.edges || [],
      pendingStartKey: rawState?.pendingStartKey || null,
    };

    const hitKey = findNearestDot(ev.x, ev.y, p);
    if (!hitKey) return null;

    const mode = p.drawMode;
    if (mode === 'toggle' && ev.type === 'pointerdown') {
      const exists = state.activeKeys.includes(hitKey);
      return {
        ...state,
        activeKeys: exists
          ? state.activeKeys.filter((k) => k !== hitKey)
          : [...state.activeKeys, hitKey],
      };
    }

    if (mode === 'paint' && (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging))) {
      if (state.activeKeys.includes(hitKey)) return null;
      return { ...state, activeKeys: [...state.activeKeys, hitKey] };
    }

    if (mode === 'erase' && (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging))) {
      const hasDot = state.activeKeys.includes(hitKey);
      const hasEdge = state.edges.some((e) => e.from === hitKey || e.to === hitKey);
      if (!hasDot && !hasEdge) return null;
      return {
        ...state,
        activeKeys: state.activeKeys.filter((k) => k !== hitKey),
        edges: state.edges.filter((e) => e.from !== hitKey && e.to !== hitKey),
      };
    }

    if (mode === 'connect' && ev.type === 'pointerdown') {
      if (!state.pendingStartKey) {
        const nextActive = state.activeKeys.includes(hitKey)
          ? state.activeKeys
          : [...state.activeKeys, hitKey];
        return { ...state, activeKeys: nextActive, pendingStartKey: hitKey };
      } else if (state.pendingStartKey === hitKey) {
        return { ...state, pendingStartKey: null };
      } else {
        const nextActive = state.activeKeys.includes(hitKey)
          ? state.activeKeys
          : [...state.activeKeys, hitKey];
        return {
          ...state,
          activeKeys: nextActive,
          edges: [...state.edges, { from: state.pendingStartKey, to: hitKey }],
          pendingStartKey: null,
        };
      }
    }

    return null;
  },
  params: [
    {
      key: 'drawMode',
      label: '画布交互模式',
      type: 'segmented',
      skipRandomize: true,
      options: [
        { label: '两点连线', value: 'connect' },
        { label: '点选切换', value: 'toggle' },
        { label: '涂抹点亮', value: 'paint' },
        { label: '按住擦除', value: 'erase' },
      ],
    },
    {
      key: 'layout',
      label: '排列方式',
      type: 'segmented',
      options: [
        { label: '矩阵排列', value: 'matrix' },
        { label: '蜂窝排列', value: 'honeycomb' },
      ],
    },
    { key: 'rows', label: '行数', type: 'slider', min: 5, max: 27, step: 1 },
    { key: 'cols', label: '列数', type: 'slider', min: 5, max: 27, step: 1 },
    { key: 'spacing', label: '点间距', type: 'slider', min: 22, max: 76, step: 2 },
    { key: 'dotSize', label: '背景点大小', type: 'slider', min: 2, max: 18, step: 0.5 },
    { key: 'activeSize', label: '激活点大小', type: 'slider', min: 4, max: 28, step: 0.5 },
    {
      key: 'dotShape',
      label: '点形状',
      type: 'segmented',
      options: [
        { label: '圆点', value: 'circle' },
        { label: '方点', value: 'square' },
        { label: '十字', value: 'cross' },
      ],
    },
    { key: 'lineWidth', label: '连线宽度', type: 'slider', min: 1, max: 10, step: 0.5 },
    { key: 'arrowSize', label: '连线箭头大小', type: 'slider', min: 0, max: 24, step: 1 },
    { key: 'baseOpacity', label: '背景点阵透明度', type: 'slider', min: 0, max: 1, step: 0.05 },
    { key: 'baseColor', label: '背景点颜色', type: 'color', colorRole: 'grid' },
    { key: 'activeColor', label: '激活与连线颜色', type: 'color', colorRole: 'primary' },
  ],
  defaultParams: {
    drawMode: 'connect',
    layout: 'matrix',
    rows: 13,
    cols: 13,
    spacing: 54,
    dotSize: 3.5,
    activeSize: 9,
    dotShape: 'circle',
    lineWidth: 3,
    arrowSize: 12,
    baseOpacity: 0.35,
    baseColor: '#a1a1aa',
    activeColor: '#ffffff',
  },
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const rows = Math.max(3, Math.round(p.rows));
    const cols = Math.max(3, Math.round(p.cols));
    const state = (ctx.interactiveState || {}) as DotInteractiveState;
    const activeSet = new Set(state.activeKeys || []);
    const edges = state.edges || [];

    const parseCoord = (key: string): [number, number] | null => {
      const [rs, cs] = key.split(',');
      const r = Number(rs);
      const c = Number(cs);
      if (isNaN(r) || isNaN(c) || r < 0 || r >= rows || c < 0 || c >= cols) return null;
      return getDotCoords(r, c, rows, cols, p.spacing, p.layout);
    };

    // Draw base & active dots
    const drawDot = (x: number, y: number, r: number, color: string, opacity: number) => {
      if (opacity <= 0.01) return;
      if (p.dotShape === 'square') {
        scene.rect(x - r, y - r, r * 2, r * 2, r * 0.15, { fill: color, fillOpacity: opacity });
      } else if (p.dotShape === 'cross') {
        scene.line(x - r, y, x + r, y, { stroke: color, strokeWidth: Math.max(1.5, r * 0.5), strokeOpacity: opacity });
        scene.line(x, y - r, x, y + r, { stroke: color, strokeWidth: Math.max(1.5, r * 0.5), strokeOpacity: opacity });
      } else {
        scene.circle(x, y, r, { fill: color, fillOpacity: opacity });
      }
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const key = `${r},${c}`;
        const [x, y] = getDotCoords(r, c, rows, cols, p.spacing, p.layout);
        if (activeSet.has(key)) {
          drawDot(x, y, p.activeSize, p.activeColor, 1);
          if (state.pendingStartKey === key) {
            scene.circle(x, y, p.activeSize + 7, {
              stroke: '#38bdf8',
              strokeWidth: 2,
              dashArray: [4, 3],
            });
          }
        } else {
          drawDot(x, y, p.dotSize, p.baseColor, p.baseOpacity);
        }
      }
    }

    // Draw edges + optional arrowheads
    for (const edge of edges) {
      const p1 = parseCoord(edge.from);
      const p2 = parseCoord(edge.to);
      if (!p1 || !p2) continue;
      scene.line(p1[0], p1[1], p2[0], p2[1], {
        stroke: p.activeColor,
        strokeWidth: p.lineWidth,
        lineCap: 'round',
      });

      if (p.arrowSize > 0) {
        const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
        const backDist = p.activeSize + 3;
        const tipX = p2[0] - Math.cos(ang) * backDist;
        const tipY = p2[1] - Math.sin(ang) * backDist;
        const sz = p.arrowSize;
        const wing1X = tipX - Math.cos(ang - 28 * DEG2RAD) * sz;
        const wing1Y = tipY - Math.sin(ang - 28 * DEG2RAD) * sz;
        const wing2X = tipX - Math.cos(ang + 28 * DEG2RAD) * sz;
        const wing2Y = tipY - Math.sin(ang + 28 * DEG2RAD) * sz;
        scene.path(
          `M ${fmt(wing1X)} ${fmt(wing1Y)} L ${fmt(tipX)} ${fmt(tipY)} L ${fmt(wing2X)} ${fmt(wing2Y)}`,
          {
            stroke: p.activeColor,
            strokeWidth: p.lineWidth,
            lineCap: 'round',
            lineJoin: 'round',
          }
        );
      }
    }

    return scene;
  },
};
