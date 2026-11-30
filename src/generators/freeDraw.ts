import { chaikinSmooth, pointsToSmoothPath, Pt } from '../core/curve';
import { DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type DrawShapeItem =
  | { type: 'freehand'; pts: Pt[] }
  | { type: 'polygon'; pts: Pt[] }
  | { type: 'rect'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'ellipse'; x1: number; y1: number; x2: number; y2: number }
  | { type: 'star'; cx: number; cy: number; rx: number; ry: number; rotDeg: number };

interface FreeDrawState {
  isDemo?: boolean;
  items: DrawShapeItem[];
  isDraggingShape?: boolean;
  draggingPolyVertex?: { itemIdx: number; ptIdx: number } | null;
}

function makeDemoItems(): DrawShapeItem[] {
  // Half-heart / wing curve on left side so with mirrorX default it forms a crisp symmetrical heart-wing emblem!
  return [
    {
      type: 'freehand',
      pts: [
        [500, 330],
        [445, 235],
        [330, 215],
        [235, 290],
        [225, 420],
        [305, 555],
        [420, 675],
        [500, 760],
      ],
    },
  ];
}

function snapAnglePt(ax: number, ay: number, bx: number, by: number): Pt {
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const s = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
  return [ax + Math.cos(s) * len, ay + Math.sin(s) * len];
}

function transformPt(pt: Pt, mode: 'id' | 'flipX' | 'flipY' | 'flipXY' | { rotDeg: number }): Pt {
  const [x, y] = pt;
  if (mode === 'id') return [x, y];
  if (mode === 'flipX') return [1000 - x, y];
  if (mode === 'flipY') return [x, 1000 - y];
  if (mode === 'flipXY') return [1000 - x, 1000 - y];
  const rad = mode.rotDeg * DEG2RAD;
  const dx = x - 500;
  const dy = y - 500;
  return [500 + dx * Math.cos(rad) - dy * Math.sin(rad), 500 + dx * Math.sin(rad) + dy * Math.cos(rad)];
}

function starPolygonPoints(
  cx: number,
  cy: number,
  outerR: number,
  innerRatio: number,
  pointsCount: number,
  rotDeg: number
): Pt[] {
  const n = Math.max(3, Math.round(pointsCount));
  const innerR = outerR * innerRatio;
  const res: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (rotDeg + (180 / n) * i) * DEG2RAD;
    res.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return res;
}

export const freeDrawGenerator: GeneratorDefinition = {
  id: 'freeDraw',
  name: '手绘形状',
  enName: 'freeDraw',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description: '直接用鼠标在画布自由手绘平滑曲线、点击多边形或拉出几何星形，支持左右镜像与万花筒对称生成矢量图形',
  interactionHint: '直接在画布按住鼠标绘制形状（折线模式可逐点点击或拖拽顶点，按住 Shift 锁定正比例/45°角）',
  customActions: [
    { id: 'undoItem', label: '撤销上一笔' },
    { id: 'newPolygon', label: '结束当前折线', variant: 'primary' },
    { id: 'clearCanvas', label: '清空画布重画', variant: 'danger' },
  ],
  createInitialInteractiveState: (): FreeDrawState => ({
    isDemo: true,
    items: makeDemoItems(),
    isDraggingShape: false,
    draggingPolyVertex: null,
  }),
  onAction(actionId, _p, rawState) {
    const state = (rawState || { items: [] }) as FreeDrawState;
    if (actionId === 'clearCanvas') {
      return {
        interactiveState: {
          isDemo: false,
          items: [],
          isDraggingShape: false,
          draggingPolyVertex: null,
        },
      };
    }
    if (actionId === 'undoItem') {
      const items = state.isDemo ? [] : [...(state.items || [])];
      if (items.length > 0) {
        const last = items[items.length - 1];
        if (last.type === 'polygon' && last.pts.length > 1) {
          items[items.length - 1] = { ...last, pts: last.pts.slice(0, -1) };
        } else {
          items.pop();
        }
      }
      return {
        interactiveState: {
          ...state,
          isDemo: false,
          items,
        },
      };
    }
    if (actionId === 'newPolygon') {
      // Push an empty polygon slot so next click starts a brand-new separate polygon!
      const items = state.isDemo ? [] : [...(state.items || [])];
      items.push({ type: 'polygon', pts: [] });
      return {
        interactiveState: {
          ...state,
          isDemo: false,
          items,
        },
      };
    }
    return {};
  },
  onRandomize(_nextParams, rawState, rng) {
    const state = (rawState || { isDemo: true, items: makeDemoItems() }) as FreeDrawState;
    // Never overwrite user's own hand-drawn artwork! Only randomize demo emblem curve when in demo mode.
    if (!state.isDemo && state.items && state.items.length > 0) {
      return { interactiveState: state };
    }
    const pts: Pt[] = [];
    const lobes = 2 + Math.floor(rng() * 3);
    const phase = rng() * Math.PI * 2;
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      const y = 210 + t * 580;
      const envelope = Math.sin(t * Math.PI);
      const wave = Math.abs(Math.sin(t * Math.PI * lobes + phase));
      const x = i === 0 || i === 9 ? 500 : 500 - envelope * (110 + wave * 210);
      pts.push([Math.round(x), Math.round(y)]);
    }
    return {
      interactiveState: {
        isDemo: true,
        items: [{ type: 'freehand', pts }],
        isDraggingShape: false,
        draggingPolyVertex: null,
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || { items: [] }) as FreeDrawState;
    const tool = p.tool;

    // Start fresh automatically when user makes their first stroke over the initial demo!
    const baseItems: DrawShapeItem[] = state.isDemo ? [] : [...(state.items || [])];

    if (tool === 'freehand') {
      if (ev.type === 'pointerdown') {
        return {
          isDemo: false,
          items: [...baseItems, { type: 'freehand', pts: [[ev.x, ev.y]] }],
          isDraggingShape: true,
          draggingPolyVertex: null,
        };
      }
      if (ev.type === 'pointermove' && ev.isDragging && state.isDraggingShape) {
        if (baseItems.length === 0) return null;
        const last = baseItems[baseItems.length - 1];
        if (last.type !== 'freehand') return null;
        const prev = last.pts[last.pts.length - 1];
        if (prev && Math.hypot(ev.x - prev[0], ev.y - prev[1]) < 4.5) return null;
        baseItems[baseItems.length - 1] = {
          type: 'freehand',
          pts: [...last.pts, [ev.x, ev.y]],
        };
        return { ...state, isDemo: false, items: baseItems };
      }
      if (ev.type === 'pointerup') {
        return { ...state, isDraggingShape: false };
      }
      return null;
    }

    if (tool === 'polygon') {
      if (ev.type === 'pointerdown') {
        // Check if clicking an existing polygon vertex to drag it
        for (let i = baseItems.length - 1; i >= 0; i--) {
          const it = baseItems[i];
          if (it.type === 'polygon') {
            const pIdx = it.pts.findIndex((pt) => Math.hypot(ev.x - pt[0], ev.y - pt[1]) <= 20);
            if (pIdx !== -1) {
              return {
                ...state,
                isDemo: false,
                items: baseItems,
                draggingPolyVertex: { itemIdx: i, ptIdx: pIdx },
              };
            }
          }
        }

        // Otherwise append vertex to active polygon (or create one)
        let last = baseItems[baseItems.length - 1];
        if (!last || last.type !== 'polygon') {
          const newPoly: DrawShapeItem = { type: 'polygon', pts: [[ev.x, ev.y]] };
          baseItems.push(newPoly);
          return {
            isDemo: false,
            items: baseItems,
            draggingPolyVertex: { itemIdx: baseItems.length - 1, ptIdx: 0 },
          };
        } else {
          let pt: Pt = [ev.x, ev.y];
          if (ev.shiftKey && last.pts.length > 0) {
            const prev = last.pts[last.pts.length - 1];
            pt = snapAnglePt(prev[0], prev[1], ev.x, ev.y);
          }
          const nextPts = [...last.pts, pt];
          baseItems[baseItems.length - 1] = { type: 'polygon', pts: nextPts };
          return {
            isDemo: false,
            items: baseItems,
            draggingPolyVertex: { itemIdx: baseItems.length - 1, ptIdx: nextPts.length - 1 },
          };
        }
      }

      if (ev.type === 'pointermove' && ev.isDragging && state.draggingPolyVertex) {
        const { itemIdx, ptIdx } = state.draggingPolyVertex;
        const target = baseItems[itemIdx];
        if (target && target.type === 'polygon' && ptIdx >= 0 && ptIdx < target.pts.length) {
          const nextPts = [...target.pts];
          let pt: Pt = [ev.x, ev.y];
          if (ev.shiftKey && ptIdx > 0) {
            pt = snapAnglePt(nextPts[ptIdx - 1][0], nextPts[ptIdx - 1][1], ev.x, ev.y);
          }
          nextPts[ptIdx] = pt;
          baseItems[itemIdx] = { type: 'polygon', pts: nextPts };
          return { ...state, items: baseItems };
        }
      }

      if (ev.type === 'pointerup') {
        return { ...state, draggingPolyVertex: null };
      }
      return null;
    }

    // Drag-out geometric shapes: rect, ellipse, star
    if (ev.type === 'pointerdown') {
      const nextItem: DrawShapeItem =
        tool === 'rect'
          ? { type: 'rect', x1: ev.x, y1: ev.y, x2: ev.x + 2, y2: ev.y + 2 }
          : tool === 'ellipse'
            ? { type: 'ellipse', x1: ev.x, y1: ev.y, x2: ev.x + 2, y2: ev.y + 2 }
            : { type: 'star', cx: ev.x, cy: ev.y, rx: 4, ry: 4, rotDeg: -90 };

      return {
        isDemo: false,
        items: [...baseItems, nextItem],
        isDraggingShape: true,
        draggingPolyVertex: null,
      };
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.isDraggingShape) {
      if (baseItems.length === 0) return null;
      const last = baseItems[baseItems.length - 1];
      if (last.type === 'rect' || last.type === 'ellipse') {
        let x2 = ev.x;
        let y2 = ev.y;
        if (ev.shiftKey) {
          const dx = x2 - last.x1;
          const dy = y2 - last.y1;
          const side = Math.max(Math.abs(dx), Math.abs(dy));
          x2 = last.x1 + Math.sign(dx || 1) * side;
          y2 = last.y1 + Math.sign(dy || 1) * side;
        }
        baseItems[baseItems.length - 1] = { ...last, x2, y2 };
        return { ...state, items: baseItems };
      }
      if (last.type === 'star') {
        const dx = ev.x - last.cx;
        const dy = ev.y - last.cy;
        const r = Math.max(6, Math.hypot(dx, dy));
        const rotDeg = ev.shiftKey ? -90 : (Math.atan2(dy, dx) * 180) / Math.PI;
        baseItems[baseItems.length - 1] = { ...last, rx: r, ry: r, rotDeg };
        return { ...state, items: baseItems };
      }
    }

    if (ev.type === 'pointerup') {
      return { ...state, isDraggingShape: false };
    }

    return null;
  },
  params: [
    {
      key: 'tool',
      label: '鼠标绘制工具',
      type: 'segmented',
      options: [
        { label: '自由画笔', value: 'freehand' },
        { label: '点击折线', value: 'polygon' },
        { label: '拉矩形', value: 'rect' },
        { label: '拉圆/椭圆', value: 'ellipse' },
        { label: '拉星芒', value: 'star' },
      ],
    },
    {
      key: 'symmetry',
      label: '对称 / 万花筒辅助',
      type: 'segmented',
      options: [
        { label: '无对称', value: 'none' },
        { label: '左右镜像', value: 'mirrorX' },
        { label: '四向对称', value: 'quad' },
        { label: '万花筒放射', value: 'radial' },
      ],
    },
    {
      key: 'radialCount',
      label: '放射对称重数',
      type: 'slider',
      min: 3,
      max: 12,
      step: 1,
      visibleWhen: (p) => p.symmetry === 'radial',
    },
    {
      key: 'smoothness',
      label: '画笔防抖丝滑度',
      type: 'slider',
      min: 0,
      max: 4,
      step: 1,
      visibleWhen: (p) => p.tool === 'freehand' || p.tool === 'polygon',
    },
    {
      key: 'cornerRadius',
      label: '矩形圆角半径',
      type: 'slider',
      min: 0,
      max: 120,
      step: 2,
      visibleWhen: (p) => p.tool === 'rect',
    },
    {
      key: 'starPoints',
      label: '星芒角数',
      type: 'slider',
      min: 3,
      max: 12,
      step: 1,
      visibleWhen: (p) => p.tool === 'star',
    },
    {
      key: 'starInnerRatio',
      label: '星芒内凹比例',
      type: 'slider',
      min: 0.12,
      max: 0.75,
      step: 0.02,
      visibleWhen: (p) => p.tool === 'star',
    },
    { key: 'closePath', label: '自动闭合手绘/折线路径', type: 'boolean' },

    // Fill & Stroke
    { key: 'fillEnable', label: '开启形状内部填充', type: 'boolean' },
    {
      key: 'fillColor',
      label: '填充颜色',
      type: 'color',
      visibleWhen: (p) => p.fillEnable,
    },
    {
      key: 'fillOpacity',
      label: '填充透明度',
      type: 'slider',
      min: 0.05,
      max: 1,
      step: 0.05,
      visibleWhen: (p) => p.fillEnable,
    },
    { key: 'strokeEnable', label: '开启轮廓描边', type: 'boolean' },
    {
      key: 'strokeWidth',
      label: '描边粗细',
      type: 'slider',
      min: 1,
      max: 28,
      step: 0.5,
      visibleWhen: (p) => p.strokeEnable,
    },
    {
      key: 'lineStyle',
      label: '描边线型',
      type: 'segmented',
      options: [
        { label: '实线', value: 'solid' },
        { label: '虚线', value: 'dashed' },
        { label: '点线', value: 'dotted' },
      ],
      visibleWhen: (p) => p.strokeEnable,
    },
    {
      key: 'strokeColor',
      label: '描边颜色',
      type: 'color',
      visibleWhen: (p) => p.strokeEnable,
    },
    { key: 'dropShadow', label: '贴纸错位硬阴影', type: 'boolean' },
    {
      key: 'shadowOffset',
      label: '硬阴影偏移距离',
      type: 'slider',
      min: 4,
      max: 36,
      step: 1,
      visibleWhen: (p) => p.dropShadow,
    },
    {
      key: 'shadowColor',
      label: '硬阴影颜色',
      type: 'color',
      visibleWhen: (p) => p.dropShadow,
    },
    { key: 'showGuides', label: '显示对称参考线与节点（不导出）', type: 'boolean' },
  ],
  defaultParams: {
    tool: 'freehand',
    symmetry: 'mirrorX',
    radialCount: 6,
    smoothness: 2,
    cornerRadius: 16,
    starPoints: 4,
    starInnerRatio: 0.24,
    closePath: false,
    fillEnable: true,
    fillColor: '#f43f5e',
    fillOpacity: 0.22,
    strokeEnable: true,
    strokeWidth: 6,
    lineStyle: 'solid',
    strokeColor: '#f4f4f5',
    dropShadow: true,
    shadowOffset: 10,
    shadowColor: '#6366f1',
    showGuides: true,
  },
  presets: [
    {
      name: '左右对称贴纸画板',
      params: {
        tool: 'freehand',
        symmetry: 'mirrorX',
        smoothness: 2,
        closePath: false,
        fillEnable: true,
        fillColor: '#f43f5e',
        fillOpacity: 0.22,
        strokeEnable: true,
        strokeWidth: 6,
        lineStyle: 'solid',
        strokeColor: '#f4f4f5',
        dropShadow: true,
        shadowOffset: 10,
        shadowColor: '#6366f1',
      },
    },
    {
      name: '六重万花筒曼陀罗',
      params: {
        tool: 'freehand',
        symmetry: 'radial',
        radialCount: 6,
        smoothness: 2,
        closePath: false,
        fillEnable: false,
        strokeEnable: true,
        strokeWidth: 4,
        lineStyle: 'solid',
        strokeColor: '#38bdf8',
        dropShadow: false,
      },
    },
    {
      name: '自由多边形几何构成',
      params: {
        tool: 'polygon',
        symmetry: 'none',
        smoothness: 0,
        closePath: true,
        fillEnable: true,
        fillColor: '#6366f1',
        fillOpacity: 0.25,
        strokeEnable: true,
        strokeWidth: 4,
        lineStyle: 'dashed',
        strokeColor: '#f4f4f5',
        dropShadow: true,
        shadowOffset: 8,
        shadowColor: '#09090b',
      },
    },
    {
      name: '自由涂鸦纯线条',
      params: {
        tool: 'freehand',
        symmetry: 'none',
        smoothness: 3,
        closePath: false,
        fillEnable: false,
        strokeEnable: true,
        strokeWidth: 8,
        lineStyle: 'solid',
        strokeColor: '#ffffff',
        dropShadow: false,
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const state = (ctx.interactiveState || { items: makeDemoItems(), isDemo: true }) as FreeDrawState;
    const items = state.items || [];

    // Draw non-exported symmetry guide axes
    if (p.showGuides) {
      if (p.symmetry === 'mirrorX' || p.symmetry === 'quad') {
        scene.line(500, 40, 500, 960, {
          stroke: '#6366f1',
          strokeWidth: 1.5,
          strokeOpacity: 0.35,
          dashArray: [6, 6],
          guideOnly: true,
        });
      }
      if (p.symmetry === 'quad') {
        scene.line(40, 500, 960, 500, {
          stroke: '#6366f1',
          strokeWidth: 1.5,
          strokeOpacity: 0.35,
          dashArray: [6, 6],
          guideOnly: true,
        });
      }
      if (p.symmetry === 'radial') {
        const n = Math.max(3, Math.round(p.radialCount));
        for (let i = 0; i < n; i++) {
          const rad = ((360 / n) * i * Math.PI) / 180;
          scene.line(500, 500, 500 + Math.cos(rad) * 440, 500 + Math.sin(rad) * 440, {
            stroke: '#6366f1',
            strokeWidth: 1,
            strokeOpacity: 0.28,
            dashArray: [6, 6],
            guideOnly: true,
          });
        }
      }
    }

    const transforms: ('id' | 'flipX' | 'flipY' | 'flipXY' | { rotDeg: number })[] =
      p.symmetry === 'mirrorX'
        ? ['id', 'flipX']
        : p.symmetry === 'quad'
          ? ['id', 'flipX', 'flipY', 'flipXY']
          : p.symmetry === 'radial'
            ? Array.from({ length: Math.max(3, Math.round(p.radialCount)) }, (_, k) => ({
                rotDeg: (360 / Math.max(3, Math.round(p.radialCount))) * k,
              }))
            : ['id'];

    let dashArray: number[] | undefined;
    if (p.lineStyle === 'dashed') {
      dashArray = [Math.max(8, p.strokeWidth * 2.5), Math.max(6, p.strokeWidth * 1.6)];
    } else if (p.lineStyle === 'dotted') {
      dashArray = [0.1, Math.max(6, p.strokeWidth * 2.4)];
    }

    const buildPathsForItem = (it: DrawShapeItem): { d: string; closed: boolean }[] => {
      if (it.type === 'freehand' || it.type === 'polygon') {
        if (it.pts.length === 0) return [];
        const closed = Boolean(p.closePath) && it.pts.length >= 3;
        const smoothIter = Math.round(p.smoothness || 0);

        // Special seamless symmetric heart/emblem join when mirrorX & endpoints near center X=500!
        if (
          p.symmetry === 'mirrorX' &&
          !closed &&
          it.pts.length >= 2 &&
          Math.abs(it.pts[0][0] - 500) <= 28 &&
          Math.abs(it.pts[it.pts.length - 1][0] - 500) <= 28
        ) {
          const leftPts: Pt[] = it.pts.map(([x, y], idx, arr) =>
            idx === 0 || idx === arr.length - 1 ? [500, y] : [x, y]
          );
          const rightMirror: Pt[] = [...leftPts]
            .reverse()
            .slice(1, -1)
            .map(([x, y]) => [1000 - x, y]);
          const combined = chaikinSmooth([...leftPts, ...rightMirror], smoothIter, true);
          return [
            {
              d: pointsToSmoothPath(combined, true, smoothIter > 0),
              closed: true,
            },
          ];
        }

        return transforms.map((tf) => {
          const tPts = it.pts.map((pt) => transformPt(pt, tf));
          const smoothed = smoothIter > 0 ? chaikinSmooth(tPts, smoothIter, closed) : tPts;
          return {
            d: pointsToSmoothPath(smoothed, closed, smoothIter > 0 && it.type === 'freehand'),
            closed,
          };
        });
      }

      if (it.type === 'rect') {
        const x = Math.min(it.x1, it.x2);
        const y = Math.min(it.y1, it.y2);
        const w = Math.abs(it.x2 - it.x1);
        const h = Math.abs(it.y2 - it.y1);
        if (w < 2 || h < 2) return [];
        const corners: Pt[] = [
          [x, y],
          [x + w, y],
          [x + w, y + h],
          [x, y + h],
        ];
        return transforms.map((tf) => {
          if (tf === 'id' || tf === 'flipX' || tf === 'flipY' || tf === 'flipXY') {
            const tc = corners.map((pt) => transformPt(pt, tf));
            const rx0 = Math.min(...tc.map((c) => c[0]));
            const ry0 = Math.min(...tc.map((c) => c[1]));
            const r = Math.min(p.cornerRadius, w / 2, h / 2);
            if (r <= 0.5) {
              return {
                d: `M ${fmt(rx0)} ${fmt(ry0)} H ${fmt(rx0 + w)} V ${fmt(ry0 + h)} H ${fmt(rx0)} Z`,
                closed: true,
              };
            }
            return {
              d: [
                `M ${fmt(rx0 + r)} ${fmt(ry0)}`,
                `H ${fmt(rx0 + w - r)}`,
                `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(rx0 + w)} ${fmt(ry0 + r)}`,
                `V ${fmt(ry0 + h - r)}`,
                `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(rx0 + w - r)} ${fmt(ry0 + h)}`,
                `H ${fmt(rx0 + r)}`,
                `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(rx0)} ${fmt(ry0 + h - r)}`,
                `V ${fmt(ry0 + r)}`,
                `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(rx0 + r)} ${fmt(ry0)}`,
                'Z',
              ].join(' '),
              closed: true,
            };
          }
          const tc = corners.map((pt) => transformPt(pt, tf));
          return { d: pointsToSmoothPath(tc, true, false), closed: true };
        });
      }

      if (it.type === 'ellipse') {
        const cx = (it.x1 + it.x2) / 2;
        const cy = (it.y1 + it.y2) / 2;
        const rx = Math.abs(it.x2 - it.x1) / 2;
        const ry = Math.abs(it.y2 - it.y1) / 2;
        if (rx < 2 || ry < 2) return [];
        return transforms.map((tf) => {
          const [tcx, tcy] = transformPt([cx, cy], tf);
          const rot = typeof tf === 'object' ? tf.rotDeg : 0;
          const d = [
            `M ${fmt(tcx - rx)} ${fmt(tcy)}`,
            `A ${fmt(rx)} ${fmt(ry)} ${fmt(rot)} 1 0 ${fmt(tcx + rx)} ${fmt(tcy)}`,
            `A ${fmt(rx)} ${fmt(ry)} ${fmt(rot)} 1 0 ${fmt(tcx - rx)} ${fmt(tcy)}`,
            'Z',
          ].join(' ');
          return { d, closed: true };
        });
      }

      if (it.type === 'star') {
        const basePts = starPolygonPoints(
          it.cx,
          it.cy,
          it.rx,
          p.starInnerRatio,
          p.starPoints,
          it.rotDeg
        );
        return transforms.map((tf) => {
          const tPts = basePts.map((pt) => transformPt(pt, tf));
          return { d: pointsToSmoothPath(tPts, true, false), closed: true };
        });
      }

      return [];
    };

    const allPaths: { d: string; closed: boolean }[] = [];
    for (const it of items) {
      allPaths.push(...buildPathsForItem(it));
    }

    // 1. Optional offset hard shadow pass
    if (p.dropShadow) {
      const off = p.shadowOffset;
      for (const sp of allPaths) {
        scene.path(sp.d, {
          fill: p.fillEnable && sp.closed ? p.shadowColor : 'none',
          fillOpacity: p.fillEnable && sp.closed ? 0.5 : 0,
          stroke: p.strokeEnable ? p.shadowColor : 'none',
          strokeWidth: p.strokeEnable ? p.strokeWidth : 0,
          strokeOpacity: 0.65,
          lineCap: 'round',
          lineJoin: 'round',
          dashArray,
          transform: { translateX: off, translateY: off },
        });
      }
    }

    // 2. Main shape fill & stroke pass
    for (const sp of allPaths) {
      scene.path(sp.d, {
        fill: p.fillEnable && sp.closed ? p.fillColor : 'none',
        fillOpacity: p.fillOpacity,
        stroke: p.strokeEnable ? p.strokeColor : 'none',
        strokeWidth: p.strokeEnable ? p.strokeWidth : 0,
        lineCap: 'round',
        lineJoin: 'round',
        dashArray,
      });
    }

    // 3. Polygon vertex handles (guideOnly)
    if (p.showGuides && p.tool === 'polygon') {
      for (const it of items) {
        if (it.type === 'polygon') {
          for (const [vx, vy] of it.pts) {
            scene.circle(vx, vy, 7, {
              stroke: '#6366f1',
              strokeWidth: 2,
              fill: '#18181b',
              guideOnly: true,
            });
          }
        }
      }
    }

    return scene;
  },
};
