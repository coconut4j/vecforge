import { createRng, DEG2RAD, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const scaleCircleGenerator: GeneratorDefinition = {
  id: 'scaleCircle',
  name: '刻度圆',
  enName: 'scaleCircle',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '环形仪表盘刻度盘，支持主副刻度倍率、正弦波浪与噪波调制',
  params: [
    { key: 'count', label: '线段数量', type: 'slider', min: 12, max: 360, step: 1 },
    { key: 'radius', label: '圆环半径', type: 'slider', min: 50, max: 420, step: 1 },
    { key: 'tickLen', label: '线段长度', type: 'slider', min: 4, max: 180, step: 1 },
    {
      key: 'align',
      label: '对齐基准',
      type: 'segmented',
      options: [
        { label: '居中对齐', value: 'center' },
        { label: '向内延展', value: 'inner' },
        { label: '向外延展', value: 'outer' },
      ],
    },
    { key: 'sweepAngle', label: '圆弧跨度', type: 'slider', min: 30, max: 360, step: 1, unit: '°' },
    { key: 'startAngle', label: '起始角度', type: 'slider', min: -180, max: 180, step: 1, unit: '°' },
    { key: 'strokeWidth', label: '线宽', type: 'slider', min: 0.5, max: 16, step: 0.5 },
    {
      key: 'lineCap',
      label: '端点样式',
      type: 'segmented',
      options: [
        { label: '平头', value: 'butt' },
        { label: '圆头', value: 'round' },
      ],
    },
    { key: 'majorInterval', label: '主刻度间隔', type: 'slider', min: 0, max: 20, step: 1 },
    {
      key: 'majorScale',
      label: '主刻度缩放倍率',
      type: 'slider',
      min: 1,
      max: 4,
      step: 0.1,
      visibleWhen: (p) => p.majorInterval > 0,
    },
    { key: 'waveFreq', label: '波浪频次', type: 'slider', min: 0, max: 24, step: 1 },
    {
      key: 'waveAmp',
      label: '波浪振幅',
      type: 'slider',
      min: 0,
      max: 120,
      step: 1,
      visibleWhen: (p) => p.waveFreq > 0,
    },
    { key: 'noiseAmp', label: '随机长度噪波', type: 'slider', min: 0, max: 100, step: 1 },
    {
      key: 'seed',
      label: '随机种子',
      type: 'seed',
      visibleWhen: (p) => p.noiseAmp > 0,
    },
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '单色', value: 'solid' },
        { label: '环形渐变', value: 'gradient' },
      ],
    },
    { key: 'color', label: '线条颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '渐变结束色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'gradient',
    },
  ],
  defaultParams: {
    count: 120,
    radius: 300,
    tickLen: 32,
    align: 'outer',
    sweepAngle: 360,
    startAngle: -90,
    strokeWidth: 2.5,
    lineCap: 'butt',
    majorInterval: 5,
    majorScale: 1.9,
    waveFreq: 0,
    waveAmp: 24,
    noiseAmp: 0,
    seed: 1024,
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#38bdf8',
  },
  presets: [
    {
      name: '精密仪表盘',
      params: { count: 120, radius: 300, tickLen: 26, align: 'inner', majorInterval: 5, majorScale: 2.1, waveFreq: 0, noiseAmp: 0 },
    },
    {
      name: '声波脉冲环',
      params: { count: 180, radius: 260, tickLen: 28, align: 'center', majorInterval: 0, waveFreq: 8, waveAmp: 55, noiseAmp: 30, lineCap: 'round' },
    },
    {
      name: '半弧战术罗盘',
      params: { count: 72, radius: 340, tickLen: 24, align: 'outer', sweepAngle: 220, startAngle: -200, majorInterval: 6, majorScale: 2.4 },
    },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const n = Math.max(2, Math.round(p.count));
    const rng = createRng(p.seed || 1);
    const fullCircle = p.sweepAngle >= 359.9;

    for (let i = 0; i < n; i++) {
      const t = fullCircle ? i / n : i / Math.max(1, n - 1);
      const deg = p.startAngle + t * p.sweepAngle;
      const rad = deg * DEG2RAD;

      let len = p.tickLen;
      let sw = p.strokeWidth;
      if (p.majorInterval > 0 && i % Math.round(p.majorInterval) === 0) {
        len *= p.majorScale;
        sw *= 1.35;
      }
      if (p.waveFreq > 0 && p.waveAmp > 0) {
        len += Math.sin(t * Math.PI * 2 * p.waveFreq) * p.waveAmp * 0.5 + p.waveAmp * 0.5;
      }
      if (p.noiseAmp > 0) {
        len += (rng() - 0.2) * p.noiseAmp;
      }
      len = Math.max(2, len);

      let r1 = p.radius;
      let r2 = p.radius + len;
      if (p.align === 'center') {
        r1 = p.radius - len / 2;
        r2 = p.radius + len / 2;
      } else if (p.align === 'inner') {
        r1 = Math.max(0, p.radius - len);
        r2 = p.radius;
      }

      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const stroke = p.colorMode === 'gradient' ? lerpColor(p.color, p.colorEnd, t) : p.color;

      scene.line(cx + r1 * cos, cy + r1 * sin, cx + r2 * cos, cy + r2 * sin, {
        stroke,
        strokeWidth: sw,
        lineCap: p.lineCap,
      });
    }

    return scene;
  },
};
