import { buildArcLengthSampler, chaikinSmooth, Pt } from '../core/curve';
import { DEG2RAD, describeArc, fourPointStarPath, lerpColor, starPath } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

import { choice, slider } from './designControls';

type TokenKind = 'dash' | 'dot' | 'ring' | 'tick' | 'slash' | 'cross' | 'space';

interface PatternToken {
  kind: TokenKind;
  mult: number;
}

function parseDashPattern(raw: string): PatternToken[] {
  const str = (raw || '-').trim();
  if (!str) return [{ kind: 'dash', mult: 1 }];

  const tokens: PatternToken[] = [];
  const regex = /\d+(?:\.\d+)?|[-—–]+|[.·•]+|\|+|\++|\/+|o+|_+/gi;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(str)) !== null) {
    const seg = match[0];
    const first = seg[0];

    if (first >= '0' && first <= '9') {
      const num = parseFloat(seg);
      if (num <= 0.05) {
        tokens.push({ kind: 'dot', mult: 1 });
      } else {
        tokens.push({ kind: 'dash', mult: Math.min(20, num) });
      }
    } else if (first === '-' || first === '—' || first === '–') {
      tokens.push({ kind: 'dash', mult: seg.length });
    } else if (first === '.' || first === '·' || first === '•') {
      for (let i = 0; i < seg.length; i++) tokens.push({ kind: 'dot', mult: 1 });
    } else if (first === '|') {
      for (let i = 0; i < seg.length; i++) tokens.push({ kind: 'tick', mult: 1 });
    } else if (first === '/') {
      for (let i = 0; i < seg.length; i++) tokens.push({ kind: 'slash', mult: 1 });
    } else if (first === '+') {
      for (let i = 0; i < seg.length; i++) tokens.push({ kind: 'cross', mult: 1 });
    } else if (first === 'o' || first === 'O') {
      for (let i = 0; i < seg.length; i++) tokens.push({ kind: 'ring', mult: 1 });
    } else if (first === '_') {
      tokens.push({ kind: 'space', mult: seg.length });
    }
  }

  return tokens.length > 0 ? tokens : [{ kind: 'dash', mult: 1 }];
}

function makeDefaultFreehandCurve(): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = i / 28;
    const x = 140 + t * 720;
    const y = 500 - Math.sin(t * Math.PI * 2) * 180;
    pts.push([x, y]);
  }
  return pts;
}

function makeDefaultPolygon(): Pt[] {
  return [
    [220, 320],
    [500, 180],
    [780, 320],
    [720, 720],
    [280, 720],
  ];
}

interface DashInteractiveState {
  sliderSig?: string;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  dragMode?: 'p1' | 'p2' | 'new' | null;
  anchorX?: number;
  anchorY?: number;
  // Freehand strokes
  strokes?: Pt[][];
  isCustomFreehand?: boolean;
  drawingActive?: boolean;
  // Polyline / Polygon vertices
  polyPoints?: Pt[];
  draggingPolyIdx?: number | null;
}

function getSliderSig(p: Record<string, any>) {
  return `${p.lineLength}|${p.angle}`;
}

function resolveLineEndpoints(
  p: Record<string, any>,
  state?: DashInteractiveState
): [number, number, number, number] {
  const sig = getSliderSig(p);
  if (
    state &&
    state.sliderSig === sig &&
    typeof state.x1 === 'number' &&
    typeof state.y1 === 'number' &&
    typeof state.x2 === 'number' &&
    typeof state.y2 === 'number'
  ) {
    return [state.x1, state.y1, state.x2, state.y2];
  }
  const half = p.lineLength / 2;
  const rad = p.angle * DEG2RAD;
  const dx = Math.cos(rad) * half;
  const dy = Math.sin(rad) * half;
  return [500 - dx, 500 - dy, 500 + dx, 500 + dy];
}

function snapEndpoint(ax: number, ay: number, bx: number, by: number, snap: boolean): Pt {
  if (!snap) return [bx, by];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  const ang = Math.atan2(dy, dx);
  const snappedAng = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
  return [ax + Math.cos(snappedAng) * len, ay + Math.sin(snappedAng) * len];
}

export const dashLineGenerator: GeneratorDefinition = {
  id: 'dashLine',
  name: '虚点线',
  enName: 'dashLine',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '自由编排 · - - · -- / - -- 等循环节奏，支持鼠标自由手绘曲线、点击折线多边形与直接拖拽拉线',
  interactionHint: '支持画布鼠标交互：单线可拽端点，手绘模式按住鼠标任意画形状，折线模式依次点击或拖拽节点',
  customActions: [
    { id: 'undoPath', label: '撤销上一步' },
    { id: 'clearCustomPath', label: '清空画布重画', variant: 'danger' },
    { id: 'centerHorizontal', label: '复位示例', variant: 'primary' },
  ],
  createInitialInteractiveState: () => ({
    strokes: [makeDefaultFreehandCurve()],
    isCustomFreehand: false,
    polyPoints: makeDefaultPolygon(),
  }),
  onAction(actionId, p, rawState) {
    const state: DashInteractiveState = { ...(rawState || {}) };
    if (actionId === 'centerHorizontal') {
      return {
        params: { ...p, angle: 0 },
        interactiveState: {
          strokes: [makeDefaultFreehandCurve()],
          isCustomFreehand: false,
          polyPoints: makeDefaultPolygon(),
        },
      };
    }
    if (actionId === 'undoPath') {
      if (p.carrier === 'freehand') {
        const cur = state.strokes || [];
        return {
          interactiveState: {
            ...state,
            strokes: cur.slice(0, -1),
            isCustomFreehand: true,
          },
        };
      }
      if (p.carrier === 'polyline') {
        const pts = state.polyPoints || [];
        return {
          interactiveState: {
            ...state,
            polyPoints: pts.slice(0, -1),
          },
        };
      }
    }
    if (actionId === 'clearCustomPath') {
      return {
        interactiveState: {
          ...state,
          strokes: [],
          isCustomFreehand: true,
          polyPoints: [],
        },
      };
    }
    return {};
  },
  onRandomize(p, prevState, rng, options) {
    if (options?.lockStructure) return {};
    const state = { ...prevState };
    if (!state.polyPoints?.length) state.polyPoints = makeDefaultPolygon();
    if (!state.strokes?.length) state.strokes = [makeDefaultFreehandCurve()];
    if (p.carrier === 'line' && p.pendant !== 'none') {
      if (rng() < 0.5) p.angle = 90;
      p.lineLength = Math.min(p.lineLength, 980 - 4 * p.pendantRadius);
      p.strokeWidth = Math.min(p.strokeWidth, Math.max(2, Math.floor(p.pendantRadius / 4)));
    }
    return { params: p, interactiveState: state };
  },
  onCanvasInteract(ev, p, rawState) {
    const state: DashInteractiveState = { ...(rawState || {}) };

    // 1. Freehand Mouse Curve Drawing!
    if (p.carrier === 'freehand') {
      if (ev.type === 'pointerdown') {
        const baseStrokes = state.isCustomFreehand ? state.strokes || [] : [];
        return {
          ...state,
          isCustomFreehand: true,
          drawingActive: true,
          strokes: [...baseStrokes, [[ev.x, ev.y]]],
        };
      }
      if (ev.type === 'pointermove' && ev.isDragging && state.drawingActive) {
        const strokes = [...(state.strokes || [])];
        if (strokes.length === 0) return null;
        const lastStroke = [...strokes[strokes.length - 1]];
        const prevPt = lastStroke[lastStroke.length - 1];
        if (prevPt && Math.hypot(ev.x - prevPt[0], ev.y - prevPt[1]) < 5) {
          return null;
        }
        lastStroke.push([ev.x, ev.y]);
        strokes[strokes.length - 1] = lastStroke;
        return { ...state, strokes };
      }
      if (ev.type === 'pointerup') {
        return { ...state, drawingActive: false };
      }
      return null;
    }

    // 2. Click-to-draw Polyline / Polygon + Vertex Dragging!
    if (p.carrier === 'polyline') {
      const pts = [...(state.polyPoints || [])];
      if (ev.type === 'pointerdown') {
        const hitIdx = pts.findIndex((pt) => Math.hypot(ev.x - pt[0], ev.y - pt[1]) <= 22);
        if (hitIdx !== -1) {
          return { ...state, polyPoints: pts, draggingPolyIdx: hitIdx };
        }
        let nextPt: Pt = [ev.x, ev.y];
        if (ev.shiftKey && pts.length > 0) {
          const prev = pts[pts.length - 1];
          nextPt = snapEndpoint(prev[0], prev[1], ev.x, ev.y, true);
        }
        pts.push(nextPt);
        return { ...state, polyPoints: pts, draggingPolyIdx: pts.length - 1 };
      }
      if (
        ev.type === 'pointermove' &&
        ev.isDragging &&
        typeof state.draggingPolyIdx === 'number'
      ) {
        const idx = state.draggingPolyIdx;
        if (idx >= 0 && idx < pts.length) {
          let nextPt: Pt = [ev.x, ev.y];
          if (ev.shiftKey && idx > 0) {
            nextPt = snapEndpoint(pts[idx - 1][0], pts[idx - 1][1], ev.x, ev.y, true);
          }
          pts[idx] = nextPt;
          return { ...state, polyPoints: pts };
        }
      }
      if (ev.type === 'pointerup') {
        return { ...state, draggingPolyIdx: null };
      }
      return null;
    }

    // 3. Single Straight Line Dragging
    if (p.carrier !== 'line') return null;
    const sig = getSliderSig(p);
    const [x1, y1, x2, y2] = resolveLineEndpoints(p, state);

    if (ev.type === 'pointerdown') {
      const d1 = Math.hypot(ev.x - x1, ev.y - y1);
      const d2 = Math.hypot(ev.x - x2, ev.y - y2);
      if (d1 <= 32) {
        return { sliderSig: sig, x1, y1, x2, y2, dragMode: 'p1', anchorX: x2, anchorY: y2 };
      }
      if (d2 <= 32) {
        return { sliderSig: sig, x1, y1, x2, y2, dragMode: 'p2', anchorX: x1, anchorY: y1 };
      }
      return {
        sliderSig: sig,
        x1: ev.x,
        y1: ev.y,
        x2: ev.x + 1,
        y2: ev.y,
        dragMode: 'new',
        anchorX: ev.x,
        anchorY: ev.y,
      };
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.dragMode) {
      const ax = state.anchorX ?? x1;
      const ay = state.anchorY ?? y1;
      const [nx, ny] = snapEndpoint(ax, ay, ev.x, ev.y, ev.shiftKey);
      if (Math.hypot(nx - ax, ny - ay) < 12) return null;

      if (state.dragMode === 'p1') {
        return { ...state, sliderSig: sig, x1: nx, y1: ny, x2: ax, y2: ay };
      }
      return { ...state, sliderSig: sig, x1: ax, y1: ay, x2: nx, y2: ny };
    }

    if (ev.type === 'pointerup') {
      return { ...state, dragMode: null };
    }

    return null;
  },
  params: [
    {
      key: 'pattern',
      label: '循环节奏序列（自由输入）',
      type: 'text',
      placeholder: '例如: · - - · --  或  - --',
      description:
        '语法：· 或 . 圆点，- 短线，-- 双倍长线，--- 三倍长线，| 竖刻度，+ 十字，o 空心圈，也可填数字倍数如 1 3',
      quickValues: [
        { label: '· - - · --', value: '· - - · --' },
        { label: '- - - -', value: '- - - -' },
        { label: '- --', value: '- --' },
        { label: '· · ---', value: '· · ---' },
        { label: '| - - | --', value: '| - - | --' },
        { label: '+ · -- ·', value: '+ · -- ·' },
        { label: 'o - o --', value: 'o - o --' },
      ],
    },
    {
      key: 'carrier',
      label: '路径 / 形状载体',
      type: 'segmented',
      options: [
        { label: '单条拉线', value: 'line' },
        { label: '手绘曲线', value: 'freehand' },
        { label: '点击折线', value: 'polyline' },
        { label: '多行平行', value: 'multiLine' },
        { label: '圆形线圈', value: 'circle' },
        { label: '矩形边框', value: 'rect' },
      ],
    },
    {
      key: 'smoothLevel',
      label: '手绘曲线丝滑度',
      type: 'slider',
      min: 0,
      max: 4,
      step: 1,
      visibleWhen: (p) => p.carrier === 'freehand' || p.carrier === 'polyline',
    },
    {
      key: 'closeCustomPath',
      label: '首尾闭合为完整形状',
      type: 'boolean',
      visibleWhen: (p) => p.carrier === 'freehand' || p.carrier === 'polyline',
    },
    {
      key: 'fillCustomShape',
      label: '开启形状内部填充',
      type: 'boolean',
      visibleWhen: (p) =>
        (p.carrier === 'freehand' || p.carrier === 'polyline') && Boolean(p.closeCustomPath),
    },
    {
      key: 'shapeFillColor',
      label: '内部填充颜色',
      type: 'color',
      visibleWhen: (p) =>
        (p.carrier === 'freehand' || p.carrier === 'polyline') &&
        Boolean(p.closeCustomPath) &&
        Boolean(p.fillCustomShape),
    },
    {
      key: 'shapeFillOpacity',
      label: '内部填充透明度',
      type: 'slider',
      min: 0.05,
      max: 1,
      step: 0.05,
      visibleWhen: (p) =>
        (p.carrier === 'freehand' || p.carrier === 'polyline') &&
        Boolean(p.closeCustomPath) &&
        Boolean(p.fillCustomShape),
    },
    {
      key: 'lineLength',
      label: '拉线总长度',
      type: 'slider',
      min: 80,
      max: 900,
      step: 4,
      unit: 'px',
      visibleWhen: (p) => p.carrier === 'line' || p.carrier === 'multiLine',
    },
    { ...choice('shaft', '单线样式', { rhythm: '点划节奏', solid: '实线', outline: '空心线' }),
      visibleWhen: p => p.carrier === 'line' },
    { ...choice('pendant', '线尾挂饰', { none: '无', star: '五角星', circle: '圆形' }),
      visibleWhen: p => p.carrier === 'line' },
    { ...choice('pendantSide', '挂饰位置', {end:'终点', start:'起点', both:'两端'}),
      visibleWhen: p => p.carrier === 'line' && !!p.pendant && p.pendant !== 'none' },
    { ...slider('pendantRadius', '挂饰半径', 5, 80), visibleWhen: p => p.carrier === 'line' && !!p.pendant && p.pendant !== 'none' },
    { key: 'pendantHollow', label: '空心挂饰', type: 'boolean', visibleWhen: p => p.carrier === 'line' && !!p.pendant && p.pendant !== 'none' },
    {
      key: 'angle',
      label: '拉线角度',
      type: 'slider',
      min: -180,
      max: 180,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.carrier === 'line' || p.carrier === 'multiLine',
    },
    {
      key: 'rowCount',
      label: '平行线行数',
      type: 'slider',
      min: 2,
      max: 24,
      step: 1,
      visibleWhen: (p) => p.carrier === 'multiLine',
    },
    {
      key: 'rowGap',
      label: '平行线行距',
      type: 'slider',
      min: 14,
      max: 140,
      step: 2,
      visibleWhen: (p) => p.carrier === 'multiLine',
    },
    {
      key: 'rowPhase',
      label: '行间错位偏移',
      type: 'slider',
      min: 0,
      max: 100,
      step: 2,
      visibleWhen: (p) => p.carrier === 'multiLine',
    },
    {
      key: 'circleRadius',
      label: '圆环半径',
      type: 'slider',
      min: 60,
      max: 430,
      step: 2,
      visibleWhen: (p) => p.carrier === 'circle',
    },
    {
      key: 'rectW',
      label: '矩形宽度',
      type: 'slider',
      min: 120,
      max: 860,
      step: 4,
      visibleWhen: (p) => p.carrier === 'rect',
    },
    {
      key: 'rectH',
      label: '矩形高度',
      type: 'slider',
      min: 100,
      max: 860,
      step: 4,
      visibleWhen: (p) => p.carrier === 'rect',
    },

    // Core stroke & rhythm sizing
    { key: 'strokeWidth', label: '线条粗细', type: 'slider', min: 1, max: 32, step: 0.5, unit: 'px' },
    { key: 'dashLen', label: '基准短线长度 (-)', type: 'slider', min: 4, max: 120, step: 1, unit: 'px' },
    { key: 'unitGap', label: '元素间隔', type: 'slider', min: 3, max: 80, step: 1, unit: 'px' },
    { key: 'cycleExtraGap', label: '每组循环额外间隔', type: 'slider', min: 0, max: 100, step: 1, unit: 'px' },
    { key: 'dotScale', label: '圆点 / 符号缩放倍率', type: 'slider', min: 0.6, max: 3.0, step: 0.05, unit: '×' },
    {
      key: 'lineCap',
      label: '线段端点样式',
      type: 'segmented',
      options: [
        { label: '圆头', value: 'round' },
        { label: '平头', value: 'butt' },
      ],
    },
    {
      key: 'dotShape',
      label: '圆点 (·) 形状',
      type: 'segmented',
      options: [
        { label: '圆点', value: 'circle' },
        { label: '方点', value: 'square' },
        { label: '菱形', value: 'diamond' },
      ],
    },
    {
      key: 'fitMode',
      label: '首尾循环对齐',
      type: 'segmented',
      options: [
        { label: '整周期均分对齐', value: 'stretch' },
        { label: '真实像素裁切', value: 'exact' },
      ],
    },
    {
      key: 'showHandles',
      label: '显示辅助控制点（不导出）',
      type: 'boolean',
      visibleWhen: (p) => p.carrier === 'line' || p.carrier === 'polyline',
    },

    // Colors
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '首尾渐变', value: 'gradient' },
        { label: '点线分色', value: 'split' },
      ],
    },
    {
      key: 'alternateRows', label: '隔行双色', type: 'boolean',
      visibleWhen: p => p.carrier === 'multiLine' && p.colorMode === 'solid',
    },
    { key: 'color', label: '主线条颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '副色 / 渐变色',
      type: 'color',
      visibleWhen: (p) => p.colorMode !== 'solid' || (p.carrier === 'multiLine' && p.alternateRows),
    },
  ],
  defaultParams: {
    shaft: 'rhythm',
    pendant: 'none',
    pendantSide: 'end',
    pendantRadius: 35,
    pendantHollow: false,
    pattern: '· - - · --',
    carrier: 'line',
    smoothLevel: 2,
    closeCustomPath: false,
    fillCustomShape: false,
    shapeFillColor: '#6366f1',
    shapeFillOpacity: 0.2,
    lineLength: 780,
    angle: 0,
    rowCount: 7,
    rowGap: 68,
    rowPhase: 24,
    circleRadius: 340,
    rectW: 720,
    rectH: 460,
    strokeWidth: 8,
    dashLen: 26,
    unitGap: 18,
    cycleExtraGap: 10,
    dotScale: 1.15,
    lineCap: 'round',
    dotShape: 'circle',
    fitMode: 'stretch',
    showHandles: true,
    colorMode: 'split',
    alternateRows: false,
    color: '#f4f4f5',
    colorEnd: '#38bdf8',
  },
  presets: [
    {
      name: '双色流星 · 逐线渐亮',
      params: {
        carrier: 'multiLine', rowCount: 2, rowGap: 150, rowPhase: 0, angle: 42,
        lineLength: 520, pattern: '-----', dashLen: 104, strokeWidth: 30,
        lineCap: 'round', colorMode: 'solid', alternateRows: true, color: '#ff1769', colorEnd: '#fff520',
        _fadeMode: 'linear', _fadeRender: 'itemGradient', _fadeItemDirection: 'reverse',
        _fadeStart: 0, _fadeMinOpacity: 0,
      },
    },
    { name: '垂线金星挂饰', params: { angle: 90, lineLength: 620, shaft: 'solid', pendant: 'star',
      strokeWidth: 3, colorMode: 'solid', color: '#edbc67' }, interactiveState: {} },
    {
      name: '点划节奏 · - - · --',
      params: {
        pattern: '· - - · --',
        carrier: 'line',
        lineLength: 780,
        angle: 0,
        strokeWidth: 8,
        dashLen: 26,
        unitGap: 18,
        cycleExtraGap: 10,
        dotScale: 1.15,
        lineCap: 'round',
        fitMode: 'stretch',
        colorMode: 'split',
        color: '#f4f4f5',
        colorEnd: '#38bdf8',
      },
    },
    {
      name: '鼠标手绘曲线虚点线',
      params: {
        pattern: '· - - · --',
        carrier: 'freehand',
        smoothLevel: 3,
        closeCustomPath: false,
        strokeWidth: 7,
        dashLen: 26,
        unitGap: 18,
        cycleExtraGap: 8,
        dotScale: 1.25,
        lineCap: 'round',
        fitMode: 'stretch',
        colorMode: 'split',
        color: '#f4f4f5',
        colorEnd: '#38bdf8',
      },
    },
    {
      name: '点击多边形虚点框',
      params: {
        pattern: '- --',
        carrier: 'polyline',
        smoothLevel: 0,
        closeCustomPath: true,
        fillCustomShape: true,
        shapeFillColor: '#6366f1',
        shapeFillOpacity: 0.16,
        strokeWidth: 6,
        dashLen: 24,
        unitGap: 16,
        cycleExtraGap: 4,
        lineCap: 'round',
        fitMode: 'stretch',
        colorMode: 'gradient',
        color: '#38bdf8',
        colorEnd: '#a855f7',
      },
    },
    {
      name: '标准均匀虚线 - - - -',
      params: {
        pattern: '- - - -',
        carrier: 'line',
        lineLength: 780,
        angle: 0,
        strokeWidth: 6,
        dashLen: 28,
        unitGap: 18,
        cycleExtraGap: 0,
        lineCap: 'round',
        fitMode: 'stretch',
        colorMode: 'solid',
        color: '#f4f4f5',
      },
    },
    {
      name: '长短交替 - -- - --',
      params: {
        pattern: '- --',
        carrier: 'line',
        lineLength: 800,
        angle: 0,
        strokeWidth: 7,
        dashLen: 22,
        unitGap: 16,
        cycleExtraGap: 6,
        lineCap: 'butt',
        fitMode: 'stretch',
        colorMode: 'gradient',
        color: '#38bdf8',
        colorEnd: '#a855f7',
      },
    },
    {
      name: '机能卡槽分割 | - - | --',
      params: {
        pattern: '| - - | --',
        carrier: 'line',
        lineLength: 800,
        angle: 0,
        strokeWidth: 5,
        dashLen: 28,
        unitGap: 16,
        cycleExtraGap: 8,
        dotScale: 2.0,
        lineCap: 'butt',
        fitMode: 'stretch',
        colorMode: 'split',
        color: '#f4f4f5',
        colorEnd: '#f43f5e',
      },
    },
    {
      name: '无缝点划圆环',
      params: {
        pattern: '· - - · --',
        carrier: 'circle',
        circleRadius: 340,
        strokeWidth: 6,
        dashLen: 24,
        unitGap: 16,
        cycleExtraGap: 8,
        dotScale: 1.3,
        lineCap: 'round',
        fitMode: 'stretch',
        colorMode: 'split',
        color: '#f4f4f5',
        colorEnd: '#38bdf8',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const tokens = parseDashPattern(p.pattern);
    const sw = Math.max(0.5, p.strokeWidth);
    const dotSize = sw * p.dotScale;

    const rawWidths = tokens.map((tk) => {
      switch (tk.kind) {
        case 'dash':
          return tk.mult * p.dashLen;
        case 'space':
          return tk.mult * p.unitGap;
        case 'dot':
          return dotSize;
        case 'ring':
          return dotSize * 1.3;
        case 'cross':
          return dotSize * 1.4;
        case 'tick':
        case 'slash':
          return sw;
      }
    });

    const rawBodySpan =
      rawWidths.reduce((a, b) => a + b, 0) + Math.max(0, tokens.length - 1) * p.unitGap;
    const rawTrailingGap = p.unitGap + p.cycleExtraGap;
    const rawCycleSpan = Math.max(4, rawBodySpan + rawTrailingGap);

    const resolveTokenColor = (tk: PatternToken, progressT: number, row = 0): string => {
      if (p.colorMode === 'solid' && p.alternateRows && row % 2) return p.colorEnd;
      if (p.colorMode === 'gradient') {
        return lerpColor(p.color, p.colorEnd, progressT);
      }
      if (p.colorMode === 'split') {
        return tk.kind === 'dash' ? p.color : p.colorEnd;
      }
      return p.color;
    };

    const drawSymbolAt = (
      tk: PatternToken,
      px: number,
      py: number,
      tangentDeg: number,
      color: string
    ) => {
      const r = dotSize / 2;
      const transform = tangentDeg
        ? { rotateDeg: tangentDeg, rotateCx: px, rotateCy: py }
        : undefined;

      switch (tk.kind) {
        case 'dot':
          if (p.dotShape === 'square') {
            scene.rect(px - r, py - r, r * 2, r * 2, 0, { fill: color, transform });
          } else if (p.dotShape === 'diamond') {
            scene.path(fourPointStarPath(px, py, r * 1.2, r * 1.2, 0.5), {
              fill: color,
              transform,
            });
          } else {
            scene.circle(px, py, r, { fill: color });
          }
          break;
        case 'ring':
          scene.circle(px, py, r * 1.05, {
            stroke: color,
            strokeWidth: Math.max(1.5, sw * 0.42),
          });
          break;
        case 'tick': {
          const halfH = Math.max(sw * 1.1, r * 1.8);
          scene.line(px, py - halfH, px, py + halfH, {
            stroke: color,
            strokeWidth: Math.max(1.5, sw * 0.65),
            lineCap: p.lineCap,
            transform,
          });
          break;
        }
        case 'slash': {
          const halfH = Math.max(sw * 1.1, r * 1.8);
          scene.line(px, py - halfH, px, py + halfH, {
            stroke: color,
            strokeWidth: Math.max(1.5, sw * 0.65),
            lineCap: p.lineCap,
            transform: { rotateDeg: tangentDeg + 35, rotateCx: px, rotateCy: py },
          });
          break;
        }
        case 'cross': {
          const arm = Math.max(sw * 0.95, r * 1.45);
          const cw = Math.max(1.5, sw * 0.55);
          scene.line(px - arm, py, px + arm, py, {
            stroke: color,
            strokeWidth: cw,
            lineCap: p.lineCap,
            transform,
          });
          scene.line(px, py - arm, px, py + arm, {
            stroke: color,
            strokeWidth: cw,
            lineCap: p.lineCap,
            transform,
          });
          break;
        }
      }
    };

    // Emit rhythm along ANY arbitrary polyline/curve!
    const emitAlongPolyline = (pts: Pt[], closed = false, phaseOffset = 0, row = 0) => {
      if (pts.length === 0) return;
      if (pts.length === 1) {
        drawSymbolAt({ kind: 'dot', mult: 1 }, pts[0][0], pts[0][1], 0, p.color);
        return;
      }

      const sampler = buildArcLengthSampler(pts, closed);
      const L = sampler.totalLength;
      if (L < 4) return;

      let scale = 1;
      if (p.fitMode === 'stretch' && phaseOffset === 0) {
        if (closed) {
          const nCycles = Math.max(1, Math.round(L / rawCycleSpan));
          scale = L / (nCycles * rawCycleSpan);
        } else {
          const nCycles = Math.max(1, Math.round((L + rawTrailingGap) / rawCycleSpan));
          const ideal = Math.max(4, nCycles * rawCycleSpan - rawTrailingGap);
          scale = L / ideal;
        }
      }

      const widths = rawWidths.map((w) => w * scale);
      const gap = p.unitGap * scale;
      const trail = rawTrailingGap * scale;
      const maxS = closed && p.fitMode === 'stretch' ? L - 0.1 : L + 0.5;

      let s = -((phaseOffset % rawCycleSpan) * scale);
      let guard = 0;

      while (s <= maxS && guard < 2500) {
        guard++;
        for (let i = 0; i < tokens.length; i++) {
          const tk = tokens[i];
          const w = widths[i];
          const sStart = s;
          const sEnd = s + w;

          if (tk.kind === 'dash') {
            const drawA = Math.max(0, sStart);
            const drawB = Math.min(L, sEnd);
            if (drawB - drawA > 0.4) {
              const capInset =
                p.lineCap === 'round' ? Math.min((drawB - drawA) * 0.25, sw * 0.35) : 0;
              const sub = sampler.sliceBetween(drawA + capInset, drawB - capInset);
              if (sub.length >= 2) {
                const midT = Math.max(0, Math.min(1, ((drawA + drawB) * 0.5) / L));
                const col = resolveTokenColor(tk, midT, row);
                scene.polyline(sub, false, {
                  stroke: col,
                  strokeWidth: sw,
                  lineCap: p.lineCap,
                  lineJoin: 'round',
                });
              }
            }
          } else if (tk.kind !== 'space') {
            const sMid = (sStart + sEnd) * 0.5;
            if (sMid >= -0.5 && sMid <= maxS) {
              const ptInfo = sampler.sampleAt(sMid);
              const midT = Math.max(0, Math.min(1, sMid / L));
              const col = resolveTokenColor(tk, midT, row);
              drawSymbolAt(tk, ptInfo.x, ptInfo.y, ptInfo.deg, col);
            }
          }

          s += w + (i < tokens.length - 1 ? gap : trail);
          if (s > maxS) break;
        }
      }
    };

    const state = ctx.interactiveState as DashInteractiveState | undefined;

    if (p.carrier === 'freehand') {
      const strokes = state?.strokes || [makeDefaultFreehandCurve()];
      const closed = Boolean(p.closeCustomPath);

      for (const rawStroke of strokes) {
        if (rawStroke.length === 0) continue;
        const smoothed = chaikinSmooth(rawStroke, Math.round(p.smoothLevel || 0), closed);
        if (closed && p.fillCustomShape && smoothed.length >= 3) {
          scene.polyline(smoothed, true, {
            fill: p.shapeFillColor,
            fillOpacity: p.shapeFillOpacity,
          });
        }
        emitAlongPolyline(smoothed, closed, 0);
      }
    } else if (p.carrier === 'polyline') {
      const rawPts = state?.polyPoints || [];
      const closed = Boolean(p.closeCustomPath) && rawPts.length >= 3;
      const smoothed =
        p.smoothLevel > 0 && rawPts.length >= 3
          ? chaikinSmooth(rawPts, Math.round(p.smoothLevel), closed)
          : rawPts;

      if (closed && p.fillCustomShape && smoothed.length >= 3) {
        scene.polyline(smoothed, true, {
          fill: p.shapeFillColor,
          fillOpacity: p.shapeFillOpacity,
        });
      }
      emitAlongPolyline(smoothed, closed, 0);

      if (p.showHandles) {
        for (const [hx, hy] of rawPts) {
          scene.circle(hx, hy, 7.5, {
            stroke: '#6366f1',
            strokeWidth: 2,
            fill: '#18181b',
            fillOpacity: 0.85,
            guideOnly: true,
          });
          scene.circle(hx, hy, 2.5, { fill: '#818cf8', guideOnly: true });
        }
      }
    } else if (p.carrier === 'line') {
      const [x1, y1, x2, y2] = resolveLineEndpoints(p, state);
      const dx = x2 - x1, dy = y2 - y1;
      const length = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx) / DEG2RAD;
      if (p.shaft === 'solid' || p.shaft === 'outline') {
        const color = p.colorMode === 'gradient' && length > 0
          ? scene.addLinearGradient('shaft', x1, y1, p.shaft === 'outline' ? x1 + length : x2, p.shaft === 'outline' ? y1 : y2, [{ offset: 0, color: p.color }, { offset: 1, color: p.colorEnd }])
          : p.color;
        if (p.shaft === 'outline') {
          scene.rect(x1, y1 - sw / 2, length, sw, p.lineCap === 'round' ? Math.min(length, sw) / 2 : 0, {
            stroke: color, strokeWidth: sw * 0.22,
            transform: { rotateDeg: angle, rotateCx: x1, rotateCy: y1 },
          });
        } else {
          scene.line(x1, y1, x2, y2, { stroke: color, strokeWidth: sw, lineCap: p.lineCap });
        }
      } else {
        emitAlongPolyline([[x1, y1], [x2, y2]]);
      }
      if (length > 0 && (p.pendant === 'star' || p.pendant === 'circle')) {
        const r = p.pendantRadius ?? 35;
        const drawPendant = (x: number, y: number, direction: number) => {
          const cx = x + direction * dx / length * r;
          const cy = y + direction * dy / length * r;
          const useStart = p.colorMode === 'solid' || (p.colorMode === 'gradient' && direction < 0);
          const color = useStart ? p.color : p.colorEnd;
          const style = p.pendantHollow ? { stroke: color, strokeWidth: r * 0.1 } : { fill: color };
          if (p.pendant === 'circle') scene.circle(cx, cy, r, style);
          else scene.path(starPath(cx, cy, r, r * 0.42, 5, direction > 0 ? angle - 180 : angle), style);
        };
        if (p.pendantSide !== 'start') drawPendant(x2, y2, 1);
        if (p.pendantSide === 'start' || p.pendantSide === 'both') drawPendant(x1, y1, -1);
      }

      if (p.showHandles) {
        for (const [hx, hy] of [
          [x1, y1],
          [x2, y2],
        ]) {
          scene.circle(hx, hy, 9, {
            stroke: '#6366f1',
            strokeWidth: 2,
            fill: '#18181b',
            fillOpacity: 0.75,
            guideOnly: true,
          });
          scene.circle(hx, hy, 3, { fill: '#818cf8', guideOnly: true });
        }
      }
    } else if (p.carrier === 'multiLine') {
      const rows = Math.max(2, Math.round(p.rowCount));
      const totalSpan = (rows - 1) * p.rowGap;
      const rad = p.angle * DEG2RAD;
      const ux = Math.cos(rad);
      const uy = Math.sin(rad);
      const nx = -uy;
      const ny = ux;
      const halfL = p.lineLength / 2;

      for (let r = 0; r < rows; r++) {
        const offset = -totalSpan / 2 + r * p.rowGap;
        const cx = 500 + nx * offset;
        const cy = 500 + ny * offset;
        emitAlongPolyline(
          [
            [cx - ux * halfL, cy - uy * halfL],
            [cx + ux * halfL, cy + uy * halfL],
          ],
          false,
          r * p.rowPhase, r
        );
      }
    } else if (p.carrier === 'circle') {
      const R = p.circleRadius;
      const L = 2 * Math.PI * R;
      const nCycles = Math.max(1, Math.round(L / rawCycleSpan));
      const scale = p.fitMode === 'stretch' ? L / (nCycles * rawCycleSpan) : 1;

      const widths = rawWidths.map((w) => w * scale);
      const gap = p.unitGap * scale;
      const trail = rawTrailingGap * scale;

      let s = 0;
      let guard = 0;
      const maxS = p.fitMode === 'stretch' ? L - 0.1 : L;

      while (s < maxS && guard < 2000) {
        guard++;
        for (let i = 0; i < tokens.length; i++) {
          if (s >= maxS) break;
          const tk = tokens[i];
          const w = widths[i];
          const sEnd = Math.min(L, s + w);

          if (tk.kind === 'dash' && sEnd - s > 0.4) {
            const capInset =
              p.lineCap === 'round' ? Math.min((sEnd - s) * 0.25, sw * 0.35) : 0;
            const aDeg = -90 + ((s + capInset) / L) * 360;
            const sweepDeg = ((sEnd - s - capInset * 2) / L) * 360;
            const col = resolveTokenColor(tk, (s + w * 0.5) / L);
            if (sweepDeg > 0.05) {
              const start = aDeg * DEG2RAD, end = (aDeg + sweepDeg) * DEG2RAD;
              scene.path(describeArc(500, 500, R, aDeg, sweepDeg), {
                fadeAxis: [
                  500 + R * Math.cos(start), 500 + R * Math.sin(start),
                  500 + R * Math.cos(end), 500 + R * Math.sin(end),
                ],
                stroke: col,
                strokeWidth: sw,
                lineCap: p.lineCap,
              });
            }
          } else if (tk.kind !== 'space') {
            const sMid = s + w * 0.5;
            if (sMid <= L) {
              const deg = -90 + (sMid / L) * 360;
              const rad = deg * DEG2RAD;
              const px = 500 + R * Math.cos(rad);
              const py = 500 + R * Math.sin(rad);
              const col = resolveTokenColor(tk, sMid / L);
              drawSymbolAt(tk, px, py, deg + 90, col);
            }
          }

          s += w + (i < tokens.length - 1 ? gap : trail);
        }
      }
    } else if (p.carrier === 'rect') {
      const w = p.rectW;
      const h = p.rectH;
      const left = 500 - w / 2;
      const top = 500 - h / 2;
      const right = left + w;
      const bottom = top + h;

      emitAlongPolyline([[left, top], [right, top]], false, 0);
      emitAlongPolyline([[right, top], [right, bottom]], false, 0);
      emitAlongPolyline([[right, bottom], [left, bottom]], false, 0);
      emitAlongPolyline([[left, bottom], [left, top]], false, 0);
    }

    return scene;
  },
};
