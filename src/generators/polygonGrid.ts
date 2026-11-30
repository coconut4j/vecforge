import { createRng, regularPolygonPath, roundedPolygonFromPoints } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface CellData {
  id: string;
  cx: number;
  cy: number;
  pts: [number, number][];
}

function buildTessellation(cellType: string, size: number, boundRadius: number): CellData[] {
  const cells: CellData[] = [];
  const cx0 = 500;
  const cy0 = 500;

  if (cellType === 'hex') {
    const r = size;
    const dx = Math.sqrt(3) * r;
    const dy = 1.5 * r;
    const maxRing = Math.ceil(boundRadius / (r * 1.4)) + 1;

    for (let row = -maxRing; row <= maxRing; row++) {
      for (let col = -maxRing; col <= maxRing; col++) {
        const x = cx0 + col * dx + (Math.abs(row) % 2 === 1 ? dx / 2 : 0);
        const y = cy0 + row * dy;
        if (Math.hypot(x - cx0, y - cy0) > boundRadius) continue;
        const pts: [number, number][] = [];
        for (let i = 0; i < 6; i++) {
          const a = ((-90 + i * 60) * Math.PI) / 180;
          pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
        }
        cells.push({ id: `h:${row},${col}`, cx: x, cy: y, pts });
      }
    }
  } else if (cellType === 'triangle') {
    const side = size * 1.65;
    const h = (side * Math.sqrt(3)) / 2;
    const rows = Math.ceil((boundRadius * 2) / h) + 2;
    const cols = Math.ceil((boundRadius * 2) / (side / 2)) + 2;

    for (let r = -Math.floor(rows / 2); r <= Math.floor(rows / 2); r++) {
      for (let c = -Math.floor(cols / 2); c <= Math.floor(cols / 2); c++) {
        const up = (r + c) & 1 ? false : true;
        const x = cx0 + c * (side / 2);
        const y = cy0 + r * h;
        if (Math.hypot(x - cx0, y - cy0) > boundRadius) continue;
        const pts: [number, number][] = up
          ? [
              [x, y - (2 * h) / 3],
              [x + side / 2, y + h / 3],
              [x - side / 2, y + h / 3],
            ]
          : [
              [x - side / 2, y - h / 3],
              [x + side / 2, y - h / 3],
              [x, y + (2 * h) / 3],
            ];
        cells.push({ id: `t:${r},${c}`, cx: x, cy: y, pts });
      }
    }
  } else {
    const s = size * 1.4;
    const count = Math.ceil(boundRadius / s);
    for (let r = -count; r <= count; r++) {
      for (let c = -count; c <= count; c++) {
        const x = cx0 + c * s;
        const y = cy0 + r * s;
        if (Math.hypot(x - cx0, y - cy0) > boundRadius) continue;
        const half = s / 2;
        cells.push({
          id: `s:${r},${c}`,
          cx: x,
          cy: y,
          pts: [
            [x - half, y - half],
            [x + half, y - half],
            [x + half, y + half],
            [x - half, y + half],
          ],
        });
      }
    }
  }

  return cells;
}

function pointInPoly(px: number, py: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function makeDefaultHexEmblem(): string[] {
  return [
    'h:0,0', 'h:0,-1', 'h:0,1',
    'h:-1,0', 'h:-1,-1', 'h:1,0', 'h:1,-1',
    'h:-2,0', 'h:2,0', 'h:0,-2', 'h:0,2',
    'h:-2,-1', 'h:-2,1', 'h:2,-1', 'h:2,1',
  ];
}

function generateSymmetricEmblem(
  cellType: string,
  cellSize: number,
  boundRadius: number,
  rng: () => number
): string[] {
  const cells = buildTessellation(cellType, cellSize, boundRadius);
  const picked = new Set<string>();
  const phase = rng() * 100;
  const freqA = 0.02 + rng() * 0.025;
  const freqB = 0.02 + rng() * 0.025;

  for (const cell of cells) {
    const dx = Math.abs(cell.cx - 500);
    const dy = Math.abs(cell.cy - 500);
    const dist = Math.hypot(dx, dy) / Math.max(80, boundRadius);
    const wave =
      (Math.cos(dx * freqA + phase) + Math.cos(dy * freqB - phase * 0.7) + 2) * 0.25;
    const score = wave * (1.08 - dist * 0.78);
    if (score > 0.42 && dist < 0.88) {
      for (const m of cells) {
        if (
          Math.abs(Math.abs(m.cx - 500) - dx) < cellSize * 0.42 &&
          Math.abs(Math.abs(m.cy - 500) - dy) < cellSize * 0.42
        ) {
          picked.add(m.id);
        }
      }
    }
  }
  return Array.from(picked);
}

export const polygonGridGenerator: GeneratorDefinition = {
  id: 'polygonGrid',
  name: '多边形网格',
  enName: 'polygonGrid',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description: '支持六边形蜂巢、正三角形与正方形密铺网格，自动保持镜像对称晶体徽章并支持画布直接点击涂抹',
  interactionHint: '在画布网格上点击或按住拖拽即可涂抹/擦除单元填充',
  customActions: [
    { id: 'symmetricPattern', label: '生成对称徽章', variant: 'primary' },
    { id: 'clearPainted', label: '清空全部涂抹', variant: 'danger' },
  ],
  createInitialInteractiveState: () => ({ filledIds: makeDefaultHexEmblem(), manuallyCleared: false }),
  onAction(actionId, p) {
    if (actionId === 'clearPainted') {
      return { interactiveState: { filledIds: [], manuallyCleared: true } };
    }
    if (actionId === 'symmetricPattern') {
      const rng = createRng(Math.floor(Math.random() * 99999));
      return {
        interactiveState: {
          filledIds: generateSymmetricEmblem(p.cellType, p.cellSize, p.boundRadius, rng),
          manuallyCleared: false,
        },
      };
    }
    return {};
  },
  onRandomize(nextParams, _prev, rng) {
    return {
      interactiveState: {
        filledIds: generateSymmetricEmblem(
          nextParams.cellType,
          nextParams.cellSize,
          nextParams.boundRadius,
          rng
        ),
        manuallyCleared: false,
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    if (ev.type === 'pointerup') return null;
    if (ev.type === 'pointermove' && !ev.isDragging) return null;

    const cells = buildTessellation(p.cellType, p.cellSize, p.boundRadius);
    const hit = cells.find((c) => pointInPoly(ev.x, ev.y, c.pts));
    if (!hit) return null;

    const prefix = p.cellType === 'hex' ? 'h:' : p.cellType === 'triangle' ? 't:' : 's:';
    const rawFilled: string[] = rawState?.filledIds || [];
    const hasMatchingPrefix = rawFilled.some((id) => id.startsWith(prefix));
    const filled =
      hasMatchingPrefix || rawState?.manuallyCleared
        ? rawFilled
        : generateSymmetricEmblem(p.cellType, p.cellSize, p.boundRadius, createRng(2026));

    const exists = filled.includes(hit.id);

    if (p.drawMode === 'toggle' && ev.type === 'pointerdown') {
      return {
        ...rawState,
        manuallyCleared: true,
        filledIds: exists ? filled.filter((id) => id !== hit.id) : [...filled, hit.id],
      };
    }
    if (p.drawMode === 'paint' && !exists) {
      return { ...rawState, manuallyCleared: true, filledIds: [...filled, hit.id] };
    }
    if (p.drawMode === 'erase' && exists) {
      return { ...rawState, manuallyCleared: true, filledIds: filled.filter((id) => id !== hit.id) };
    }
    return null;
  },
  params: [
    {
      key: 'cellType',
      label: '单元形状',
      type: 'segmented',
      options: [
        { label: '正六边形', value: 'hex' },
        { label: '正三角形', value: 'triangle' },
        { label: '正方形', value: 'square' },
      ],
    },
    {
      key: 'drawMode',
      label: '绘制模式',
      type: 'segmented',
      skipRandomize: true,
      options: [
        { label: '按住涂抹', value: 'paint' },
        { label: '点选切换', value: 'toggle' },
        { label: '按住擦除', value: 'erase' },
      ],
    },
    { key: 'cellSize', label: '单元边长', type: 'slider', min: 22, max: 76, step: 1 },
    { key: 'boundRadius', label: '网格分布半径', type: 'slider', min: 220, max: 450, step: 5 },
    { key: 'cellGap', label: '单元内缩间隙', type: 'slider', min: 0, max: 12, step: 0.5 },
    { key: 'fillColor', label: '填充颜色', type: 'color', colorRole: 'primary' },
    { key: 'fillOpacity', label: '填充透明度', type: 'slider', min: 0.55, max: 1, step: 0.05 },
    { key: 'strokeWidth', label: '激活描边宽度', type: 'slider', min: 0, max: 6, step: 0.5 },
    {
      key: 'strokeColor',
      label: '激活描边颜色',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) => p.strokeWidth > 0,
    },
    { key: 'showGrid', label: '显示辅助网格线（随导出）', type: 'boolean' },
    {
      key: 'gridColor',
      label: '辅助网格线颜色',
      type: 'color',
      colorRole: 'grid',
      visibleWhen: (p) => p.showGrid,
    },
  ],
  defaultParams: {
    cellType: 'hex',
    drawMode: 'paint',
    cellSize: 42,
    boundRadius: 390,
    cellGap: 2,
    fillColor: '#f4f4f5',
    fillOpacity: 0.9,
    strokeWidth: 1.5,
    strokeColor: '#38bdf8',
    showGrid: true,
    gridColor: '#52525b',
  },
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const cells = buildTessellation(p.cellType, p.cellSize, p.boundRadius);
    const prefix = p.cellType === 'hex' ? 'h:' : p.cellType === 'triangle' ? 't:' : 's:';
    const rawFilled: string[] = ctx.interactiveState?.filledIds || [];
    const hasMatchingPrefix = rawFilled.some((id) => id.startsWith(prefix));
    const effectiveIds =
      hasMatchingPrefix || ctx.interactiveState?.manuallyCleared
        ? rawFilled
        : generateSymmetricEmblem(p.cellType, p.cellSize, p.boundRadius, createRng(2026));
    const filledSet = new Set<string>(effectiveIds);

    const shrinkPoints = (cell: CellData, gap: number): [number, number][] => {
      if (gap <= 0.1) return cell.pts;
      return cell.pts.map(([px, py]) => {
        const dx = px - cell.cx;
        const dy = py - cell.cy;
        const len = Math.hypot(dx, dy) || 1;
        const scale = Math.max(0.2, (len - gap) / len);
        return [cell.cx + dx * scale, cell.cy + dy * scale];
      });
    };

    if (p.showGrid) {
      for (const cell of cells) {
        if (filledSet.has(cell.id)) continue;
        const d = roundedPolygonFromPoints(shrinkPoints(cell, p.cellGap), 0, true);
        scene.path(d, {
          stroke: p.gridColor,
          strokeWidth: 1,
          strokeOpacity: 0.35,
        });
      }
    }

    for (const cell of cells) {
      if (!filledSet.has(cell.id)) continue;
      const d =
        p.cellType === 'hex' && p.cellGap <= 0.1
          ? regularPolygonPath(cell.cx, cell.cy, p.cellSize, 6, -90, 0)
          : roundedPolygonFromPoints(shrinkPoints(cell, p.cellGap), 0, true);
      scene.path(d, {
        fill: p.fillColor,
        fillOpacity: p.fillOpacity,
        stroke: p.strokeWidth > 0 ? p.strokeColor : 'none',
        strokeWidth: p.strokeWidth,
        lineJoin: 'round',
      });
    }

    return scene;
  },
};
