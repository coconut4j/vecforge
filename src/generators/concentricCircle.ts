import { describeArc, lerp, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const concentricCircleGenerator: GeneratorDefinition = {
  id: 'concentricCircle',
  name: '同心圆',
  enName: 'concentricCircle',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '支持内外圈粗细插值、圆弧跨度与虚点线样式的同心圆环生成器',
  params: [
    { key: 'count', label: '圆数量', type: 'slider', min: 2, max: 80, step: 1 },
    { key: 'minRadius', label: '最小半径', type: 'slider', min: 10, max: 380, step: 1 },
    { key: 'maxRadius', label: '最大半径', type: 'slider', min: 40, max: 480, step: 1 },
    { key: 'innerStroke', label: '最内圈描边', type: 'slider', min: 0.2, max: 28, step: 0.2 },
    { key: 'outerStroke', label: '最外圈描边', type: 'slider', min: 0.1, max: 28, step: 0.1 },
    { key: 'sweepAngle', label: '绘制角度', type: 'slider', min: 15, max: 360, step: 1, unit: '°' },
    { key: 'startAngle', label: '起始角度', type: 'slider', min: 0, max: 360, step: 1, unit: '°' },
    { key: 'angleStep', label: '逐圈旋转偏移', type: 'slider', min: -30, max: 30, step: 0.5, unit: '°' },
    {
      key: 'lineType',
      label: '线条类型',
      type: 'segmented',
      options: [
        { label: '实线', value: 'solid' },
        { label: '虚线', value: 'dashed' },
        { label: '点线', value: 'dotted' },
      ],
    },
    {
      key: 'dashLen',
      label: '虚线长度',
      type: 'slider',
      min: 2,
      max: 80,
      step: 1,
      visibleWhen: (p) => p.lineType === 'dashed',
    },
    {
      key: 'dashGap',
      label: '虚线间隔',
      type: 'slider',
      min: 2,
      max: 80,
      step: 1,
      visibleWhen: (p) => p.lineType !== 'solid',
    },
    {
      key: 'colorMode',
      label: '描边颜色模式',
      type: 'segmented',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '内外渐变', value: 'gradient' },
      ],
    },
    { key: 'color', label: '描边颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '外圈渐变色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'gradient',
    },
  ],
  defaultParams: {
    count: 20,
    minRadius: 50,
    maxRadius: 400,
    innerStroke: 12,
    outerStroke: 0.4,
    sweepAngle: 360,
    startAngle: 0,
    angleStep: 0,
    lineType: 'solid',
    dashLen: 12,
    dashGap: 8,
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#6366f1',
  },
  presets: [
    {
      name: '经典由粗到细',
      params: { count: 20, minRadius: 50, maxRadius: 400, innerStroke: 12, outerStroke: 0.4, sweepAngle: 360, lineType: 'solid' },
    },
    {
      name: '雷达扫描弧',
      params: { count: 16, minRadius: 60, maxRadius: 420, innerStroke: 1.5, outerStroke: 6, sweepAngle: 250, startAngle: -125, angleStep: 6, lineType: 'dashed', dashLen: 18, dashGap: 10 },
    },
    {
      name: '星轨点阵环',
      params: { count: 24, minRadius: 70, maxRadius: 430, innerStroke: 4, outerStroke: 2, sweepAngle: 360, lineType: 'dotted', dashGap: 14, colorMode: 'gradient', color: '#38bdf8', colorEnd: '#a855f7' },
    },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const n = Math.max(1, Math.round(p.count));

    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : i / (n - 1);
      const r = lerp(p.minRadius, p.maxRadius, t);
      const sw = Math.max(0.1, lerp(p.innerStroke, p.outerStroke, t));
      const stroke = p.colorMode === 'gradient' ? lerpColor(p.color, p.colorEnd, t) : p.color;
      const start = p.startAngle + i * p.angleStep;

      let dashArray: number[] | undefined;
      let lineCap: 'butt' | 'round' = 'butt';
      if (p.lineType === 'dashed') {
        dashArray = [p.dashLen, p.dashGap];
      } else if (p.lineType === 'dotted') {
        dashArray = [0.1, Math.max(2, p.dashGap + sw)];
        lineCap = 'round';
      }

      const d = describeArc(cx, cy, r, start, p.sweepAngle);
      scene.path(d, {
        stroke,
        strokeWidth: sw,
        dashArray,
        lineCap,
      });
    }
    return scene;
  },
};
