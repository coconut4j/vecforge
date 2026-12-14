import { DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

import { choice } from './designControls';

function waveHeight(shape: string, theta: number) {
  const sine = Math.sin(theta);
  switch (shape) {
    case 'triangle': return 2 * Math.asin(sine) / Math.PI;
    case 'scallop': return 1 - 2 * Math.abs(Math.cos(theta / 2));
    case 'harmonic': return 0.7 * sine + 0.3 * Math.sin(3 * theta);
    default: return sine;
  }
}

export const waveTextureGenerator: GeneratorDefinition = {
  id: 'waveTexture',
  name: '波浪',
  enName: 'waveTexture',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '正弦波、折线波、扇贝纹与复合波纹理，支持相位偏移与可无缝平铺的重复单元导出',
  params: [
    choice('waveShape', '波形', { sine: '正弦波', triangle: '折线波', scallop: '扇贝纹', harmonic: '复合波' }),
    { key: 'spacing', label: '线条间距', type: 'slider', min: 10, max: 140, step: 1 },
    { key: 'amplitude', label: '波浪幅度', type: 'slider', min: 2, max: 160, step: 1 },
    { key: 'frequency', label: '波浪频率', type: 'slider', min: 1, max: 16, step: 1 },
    { key: 'phaseStep', label: '层间相位偏移', type: 'slider', min: -60, max: 60, step: 1, unit: '°' },
    { key: 'strokeWidth', label: '线宽', type: 'slider', min: 0.5, max: 28, step: 0.5 },
    { key: 'seamlessTile', label: '重复单元模式（无缝平铺）', type: 'boolean' },
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '纵向渐变', value: 'gradient' },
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
    waveShape: 'sine',
    spacing: 32,
    amplitude: 34,
    frequency: 4,
    phaseStep: 0,
    strokeWidth: 4,
    seamlessTile: false,
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#38bdf8',
  },
  presets: [
    { name: '层叠扇贝纹', params: { waveShape: 'scallop', spacing: 52, amplitude: 24, phaseStep: 0, frequency: 7 } },
    { name: '标准海浪纹', params: { spacing: 32, amplitude: 34, frequency: 4, phaseStep: 0, strokeWidth: 4, seamlessTile: false } },
    { name: '欧普干涉莫列波', params: { spacing: 18, amplitude: 55, frequency: 3, phaseStep: 14, strokeWidth: 2.2, seamlessTile: false } },
    { name: '无缝平铺图案块', params: { spacing: 40, amplitude: 32, frequency: 2, phaseStep: 0, strokeWidth: 6, seamlessTile: true } },
  ],
  buildScene(p) {
    const freq = Math.max(1, Math.round(p.frequency));
    const spacing = Math.max(6, p.spacing);
    const amp = p.amplitude;

    const width = p.seamlessTile ? Math.round(800 / freq) * freq : 1000;
    const height = p.seamlessTile ? Math.round(800 / spacing) * spacing : 1000;
    const scene = new SceneBuilder(width, height);

    if (p.seamlessTile) {
      scene.setClipPath(`M 0 0 H ${width} V ${height} H 0 Z`);
    }

    const padY = amp + p.strokeWidth + spacing;
    const overlap = Math.ceil(padY / spacing) * spacing;
    const startY = p.seamlessTile ? -overlap : 80;
    const endY = p.seamlessTile ? height + overlap : height - 80;
    const marginX = p.seamlessTile ? 0 : 60;
    const drawW = width - marginX * 2;
    const steps = Math.max(80, freq * 36);

    const rows: number[] = [];
    for (let y = startY; y <= endY + 0.1; y += spacing) {
      if (!p.seamlessTile && (y < -padY || y > height + padY)) continue;
      rows.push(y);
    }

    rows.forEach((baseY, rowIdx) => {
      const t = rows.length <= 1 ? 0 : rowIdx / (rows.length - 1);
      const phase = p.seamlessTile ? 0 : rowIdx * p.phaseStep * DEG2RAD;
      const cmds: string[] = [];

      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const x = marginX + u * drawW;
        const theta = u * Math.PI * 2 * freq + phase;
        const y = baseY + waveHeight(p.waveShape, theta) * amp;
        cmds.push(`${s === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`);
      }

      const stroke = p.colorMode === 'gradient' ? lerpColor(p.color, p.colorEnd, t) : p.color;
      scene.path(cmds.join(' '), {
        stroke,
        strokeWidth: p.strokeWidth,
        lineCap: p.seamlessTile ? 'square' : 'round',
        lineJoin: 'round',
      });
    });

    return scene;
  },
};
