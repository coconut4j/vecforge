import { createRng, DEG2RAD, fourPointStarPath, lerpColor, regularPolygonPath } from '../core/math';
import { choice, slider } from './designControls';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const ringArrayGenerator: GeneratorDefinition = {
  id: 'ringArray',
  name: '环形排列',
  enName: 'ringArray',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: '将任意基础几何图元沿圆环阵列排布，支持朝外/切线旋转、大小递变与首尾渐变',
  params: [
    {
      key: 'shape',
      label: '图形形状',
      type: 'select',
      options: [
        { label: '四芒星', value: 'star4' },
        { label: '胶囊条', value: 'capsule' },
        { label: '正圆点', value: 'circle' },
        { label: '正三角形', value: 'triangle' },
        { label: '正方形', value: 'square' },
        { label: '菱形', value: 'diamond' },
      ],
    },
    choice('rhythm', '排列节奏', {uniform:'单环', alternate:'大小交替', zigzag:'内外交错', double:'双环'}),
    { ...slider('ringGap','内外间距',8,120), visibleWhen:p => p.rhythm === 'zigzag' || p.rhythm === 'double' },
    { ...slider('secondarySize','副图形大小 (%)',20,100), visibleWhen:p => !!p.rhythm && p.rhythm !== 'uniform' },
    { key: 'count', label: '排列数量', type: 'slider', min: 3, max: 64, step: 1 },
    { key: 'radius', label: '环形半径', type: 'slider', min: 60, max: 400, step: 2 },
    { key: 'itemSize', label: '图形大小', type: 'slider', min: 8, max: 110, step: 1 },
    { key: 'startAngle', label: '起始角度', type: 'slider', min: -180, max: 180, step: 1, unit: '°' },
    { key: 'sweepAngle', label: '排列跨度角', type: 'slider', min: 30, max: 360, step: 1, unit: '°' },
    { key: 'sizeDecay', label: '首尾大小递减', type: 'slider', min: 0, max: 85, step: 1, unit: '%' },
    { key: 'radiusJitter', label: '随机半径扰动', type: 'slider', min: 0, max: 100, step: 1 },
    {
      key: 'seed',
      label: '随机种子',
      type: 'seed',
      visibleWhen: (p) => p.radiusJitter > 0,
    },
    {
      key: 'rotMode',
      label: '图形旋转模式',
      type: 'segmented',
      options: [
        { label: '朝外放射', value: 'outward' },
        { label: '圆环切线', value: 'tangent' },
        { label: '固定角度', value: 'fixed' },
      ],
    },
    {
      key: 'fixedAngle',
      label: '固定旋转角',
      type: 'slider',
      min: -180,
      max: 180,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.rotMode === 'fixed',
    },
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '首尾渐变', value: 'gradient' },
      ],
    },
    { key: 'color', label: '填充颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '渐变结束色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'gradient',
    },
  ],
  defaultParams: {
    rhythm: 'uniform', ringGap: 54, secondarySize: 55,
    shape: 'star4',
    count: 16,
    radius: 300,
    itemSize: 42,
    startAngle: -90,
    sweepAngle: 360,
    sizeDecay: 0,
    radiusJitter: 0,
    seed: 42,
    rotMode: 'outward',
    fixedAngle: 0,
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#6366f1',
  },
  presets: [
    { name: '星芒王冠环', params: { shape: 'star4', count: 16, radius: 300, itemSize: 42, sweepAngle: 360, sizeDecay: 0, rotMode: 'outward' } },
    { name: '双环星冠', params: { rhythm: 'double', ringGap: 62, shape: 'star4', count: 24, secondarySize: 48 } },
    { name: '彗星拖尾圆阵', params: { shape: 'circle', count: 24, radius: 310, itemSize: 38, sweepAngle: 300, sizeDecay: 80, colorMode: 'gradient', color: '#38bdf8', colorEnd: '#a855f7' } },
    { name: '切线胶囊齿轮', params: { shape: 'capsule', count: 28, radius: 300, itemSize: 46, sweepAngle: 360, rotMode: 'outward', sizeDecay: 0 } },
  ],
  onRandomize(p, _state, rng, options) {
    if (options?.lockStructure) return {};
    if (rng() < 0.5) p.sweepAngle = 360;
    if (p.sweepAngle === 360 && ['alternate','zigzag'].includes(p.rhythm)) p.count += p.count % 2;
    if (p.rhythm === 'double' || p.rhythm === 'zigzag') {
      p.ringGap = Math.min(p.ringGap, p.radius - 32);
      p.radiusJitter = Math.min(p.radiusJitter, Math.floor(p.ringGap / 4));
    }
    const pitch = p.radius * p.sweepAngle * DEG2RAD / p.count;
    p.itemSize = Math.max(8, Math.min(p.itemSize, Math.round(pitch * 0.9)));
    return { params:p };
  },
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const n = Math.max(1, Math.round(p.count));
    const rng = createRng(p.seed || 42);
    const full = p.sweepAngle >= 359.9;

    const total = p.rhythm === 'double' ? n * 2 : n;
    for (let index = 0; index < total; index++) {
      const i = index % n;
      const inner = index >= n || (p.rhythm === 'zigzag' && i % 2 === 1);
      const secondary = inner || (p.rhythm === 'alternate' && i % 2 === 1);
      const t = full ? i / n : i / Math.max(1, n - 1);
      const deg = p.startAngle + t * p.sweepAngle;
      const rad = deg * DEG2RAD;
      const r = (inner ? Math.max(4, p.radius - (p.ringGap ?? 54)) : p.radius) + (p.radiusJitter > 0 ? (rng() - 0.5) * 2 * p.radiusJitter : 0);
      const px = cx + r * Math.cos(rad);
      const py = cy + r * Math.sin(rad);

      const scale = secondary ? (p.secondarySize ?? 55) / 100 : 1;
      const sz = Math.max(2, p.itemSize * scale * (1 - (p.sizeDecay / 100) * t));
      const fill = p.colorMode === 'gradient' ? lerpColor(p.color, p.colorEnd, t) : p.color;

      let rot = 0;
      if (p.rotMode === 'outward') rot = deg + 90;
      else if (p.rotMode === 'tangent') rot = deg;
      else rot = p.fixedAngle;

      const transform = rot ? { rotateDeg: rot, rotateCx: px, rotateCy: py } : undefined;

      switch (p.shape) {
        case 'circle':
          scene.circle(px, py, sz / 2, { fill });
          break;
        case 'star4':
          scene.path(fourPointStarPath(px, py, sz * 0.5, sz * 0.68, 0.18), { fill, transform });
          break;
        case 'capsule':
          scene.rect(px - sz * 0.18, py - sz * 0.55, sz * 0.36, sz * 1.1, sz * 0.18, {
            fill,
            transform,
          });
          break;
        case 'triangle':
          scene.path(regularPolygonPath(px, py, sz * 0.58, 3, -90, 2), { fill, transform });
          break;
        case 'square':
          scene.rect(px - sz * 0.45, py - sz * 0.45, sz * 0.9, sz * 0.9, sz * 0.1, {
            fill,
            transform,
          });
          break;
        case 'diamond':
          scene.path(fourPointStarPath(px, py, sz * 0.42, sz * 0.65, 0.5), { fill, transform });
          break;
      }
    }

    return scene;
  },
};
