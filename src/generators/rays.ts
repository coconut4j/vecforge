import { createRng, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const raysGenerator: GeneratorDefinition = {
  id: 'rays',
  name: '射线',
  enName: 'rays',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '放射光芒、日出扇面与漫画速度线，支持点击画布单条射线独立高亮改色',
  interactionHint: '点击画布上的任意射线可切换选中高亮色',
  customActions: [{ id: 'clearSelection', label: '清空选中射线' }],
  createInitialInteractiveState: () => ({ selectedIndices: [] as number[] }),
  onAction(actionId, _params, state) {
    if (actionId === 'clearSelection') {
      return { interactiveState: { ...state, selectedIndices: [] } };
    }
    return {};
  },
  onRandomize(nextParams, _prev, rng) {
    const count = Math.max(3, Math.round(nextParams.count || 16));
    if (rng() < 0.5) {
      return { interactiveState: { selectedIndices: [] } };
    }
    // Rhythmic accent highlight (10% focal rays!)
    const step = Math.max(3, Math.round(count / (2 + Math.floor(rng() * 3))));
    const selected: number[] = [];
    for (let i = 0; i < count; i += step) selected.push(i);
    return { interactiveState: { selectedIndices: selected } };
  },
  onCanvasInteract(ev, p, state) {
    if (ev.type !== 'pointerdown') return null;
    const dx = ev.x - 500;
    const dy = ev.y - 500;
    const dist = Math.hypot(dx, dy);
    if (dist < Math.max(15, p.innerRadius * 0.5)) return null;

    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    let rel = (deg - p.sectorStart) % 360;
    if (rel < 0) rel += 360;
    if (rel > p.sectorSweep) return null;

    const count = Math.max(3, Math.round(p.count));
    const idx = Math.min(count - 1, Math.floor((rel / p.sectorSweep) * count));
    const prev: number[] = state.selectedIndices || [];
    const next = prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx];
    return { ...state, selectedIndices: next };
  },
  params: [
    {
      key: 'mode',
      label: '射线模式',
      type: 'segmented',
      options: [
        { label: '等宽扇叶', value: 'wedge' },
        { label: '速度尖刺', value: 'speedline' },
        { label: '定宽线束', value: 'beam' },
        { label: '随机放射', value: 'random' },
      ],
    },
    { key: 'count', label: '射线数量', type: 'slider', min: 6, max: 180, step: 1 },
    { key: 'innerRadius', label: '中心留白半径', type: 'slider', min: 0, max: 360, step: 2 },
    { key: 'fillCanvas', label: '延伸至画布边缘', type: 'boolean' },
    {
      key: 'outerRadius',
      label: '外半径',
      type: 'slider',
      min: 120,
      max: 680,
      step: 2,
      visibleWhen: (p) => !p.fillCanvas,
    },
    { key: 'dutyCycle', label: '射线粗细占比', type: 'slider', min: 8, max: 85, step: 1, unit: '%' },
    { key: 'randomLen', label: '随机长度扰动', type: 'slider', min: 0, max: 80, step: 1, unit: '%' },
    { key: 'sectorStart', label: '扇形起始角', type: 'slider', min: 0, max: 360, step: 1, unit: '°' },
    { key: 'sectorSweep', label: '扇形跨度角', type: 'slider', min: 30, max: 360, step: 1, unit: '°' },
    {
      key: 'seed',
      label: '随机种子',
      type: 'seed',
      visibleWhen: (p) => p.randomLen > 0 || p.mode === 'random' || p.mode === 'speedline',
    },
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '单色', value: 'solid' },
        { label: '环形渐变', value: 'ring' },
      ],
    },
    { key: 'color', label: '射线颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '渐变结束色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'ring',
    },
    { key: 'selectedColor', label: '点选高亮色', type: 'color' },
  ],
  defaultParams: {
    mode: 'wedge',
    count: 36,
    innerRadius: 95,
    fillCanvas: false,
    outerRadius: 430,
    dutyCycle: 42,
    randomLen: 0,
    sectorStart: 0,
    sectorSweep: 360,
    seed: 2026,
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#38bdf8',
    selectedColor: '#f43f5e',
  },
  presets: [
    { name: '经典徽章放射', params: { mode: 'wedge', count: 32, innerRadius: 90, fillCanvas: false, outerRadius: 430, dutyCycle: 45, randomLen: 0 } },
    { name: '漫画集中速度线', params: { mode: 'speedline', count: 110, innerRadius: 190, fillCanvas: true, dutyCycle: 32, randomLen: 55 } },
    { name: '半圆落日光芒', params: { mode: 'wedge', count: 24, innerRadius: 80, fillCanvas: false, outerRadius: 440, dutyCycle: 48, sectorStart: 180, sectorSweep: 180 } },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const count = Math.max(3, Math.round(p.count));
    const rng = createRng(p.seed || 1);
    const selected = new Set<number>(ctx.interactiveState?.selectedIndices || []);

    if (p.fillCanvas) {
      scene.setClipPath('M 40 40 H 960 V 960 H 40 Z');
    }

    const baseOuter = p.fillCanvas ? 720 : p.outerRadius;
    const stepDeg = p.sectorSweep / count;

    for (let i = 0; i < count; i++) {
      const t = count <= 1 ? 0 : i / (count - 1);
      const jitterDeg = p.mode === 'random' ? (rng() - 0.5) * stepDeg * 0.7 : 0;
      const centerDeg = p.sectorStart + (i + 0.5) * stepDeg + jitterDeg;

      const lenFactor = 1 - (p.randomLen / 100) * rng();
      const rIn =
        p.mode === 'speedline'
          ? p.innerRadius + rng() * 90
          : p.innerRadius;
      const rOut = Math.max(rIn + 15, rIn + (baseOuter - rIn) * lenFactor);

      const halfAng = (stepDeg * (p.dutyCycle / 100)) / 2;
      const fill = selected.has(i)
        ? p.selectedColor
        : p.colorMode === 'ring'
          ? lerpColor(p.color, p.colorEnd, t)
          : p.color;

      if (p.mode === 'beam') {
        const rad = centerDeg * DEG2RAD;
        const w = Math.max(1.5, (p.dutyCycle / 100) * 18);
        scene.line(
          cx + rIn * Math.cos(rad),
          cy + rIn * Math.sin(rad),
          cx + rOut * Math.cos(rad),
          cy + rOut * Math.sin(rad),
          { stroke: fill, strokeWidth: w, lineCap: 'round' }
        );
      } else if (p.mode === 'speedline') {
        // Sharp tip at inner radius, wider base at outer radius
        const radC = centerDeg * DEG2RAD;
        const radL = (centerDeg - halfAng * (0.4 + rng() * 0.8)) * DEG2RAD;
        const radR = (centerDeg + halfAng * (0.4 + rng() * 0.8)) * DEG2RAD;
        const tipX = cx + rIn * Math.cos(radC);
        const tipY = cy + rIn * Math.sin(radC);
        const outLX = cx + rOut * Math.cos(radL);
        const outLY = cy + rOut * Math.sin(radL);
        const outRX = cx + rOut * Math.cos(radR);
        const outRY = cy + rOut * Math.sin(radR);
        scene.path(
          `M ${fmt(tipX)} ${fmt(tipY)} L ${fmt(outLX)} ${fmt(outLY)} L ${fmt(outRX)} ${fmt(outRY)} Z`,
          { fill }
        );
      } else {
        // Wedge sector (with optional inner radius arc)
        const a1 = (centerDeg - halfAng) * DEG2RAD;
        const a2 = (centerDeg + halfAng) * DEG2RAD;
        if (rIn <= 1) {
          const x1 = cx + rOut * Math.cos(a1);
          const y1 = cy + rOut * Math.sin(a1);
          const x2 = cx + rOut * Math.cos(a2);
          const y2 = cy + rOut * Math.sin(a2);
          scene.path(
            `M ${cx} ${cy} L ${fmt(x1)} ${fmt(y1)} A ${fmt(rOut)} ${fmt(rOut)} 0 0 1 ${fmt(x2)} ${fmt(y2)} Z`,
            { fill }
          );
        } else {
          const ix1 = cx + rIn * Math.cos(a1);
          const iy1 = cy + rIn * Math.sin(a1);
          const ix2 = cx + rIn * Math.cos(a2);
          const iy2 = cy + rIn * Math.sin(a2);
          const ox1 = cx + rOut * Math.cos(a1);
          const oy1 = cy + rOut * Math.sin(a1);
          const ox2 = cx + rOut * Math.cos(a2);
          const oy2 = cy + rOut * Math.sin(a2);
          const d = [
            `M ${fmt(ix1)} ${fmt(iy1)}`,
            `L ${fmt(ox1)} ${fmt(oy1)}`,
            `A ${fmt(rOut)} ${fmt(rOut)} 0 0 1 ${fmt(ox2)} ${fmt(oy2)}`,
            `L ${fmt(ix2)} ${fmt(iy2)}`,
            `A ${fmt(rIn)} ${fmt(rIn)} 0 0 0 ${fmt(ix1)} ${fmt(iy1)}`,
            'Z',
          ].join(' ');
          scene.path(d, { fill });
        }
      }
    }

    return scene;
  },
};
