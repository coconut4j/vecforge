import { sampleImageAt } from '../core/exporter';
import { clamp, createRng, DEG2RAD, fourPointStarPath, lerp, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const halftoneGenerator: GeneratorDefinition = {
  id: 'halftone',
  name: '波普半调',
  enName: 'halftone',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description: '波普网点半调渐变与拼豆图纸生成器，支持标准/蜂窝排布、自定义波点形状及上传图片亮度采样',
  params: [
    {
      key: 'gradType',
      label: '渐变 / 采样类型',
      type: 'segmented',
      options: [
        { label: '中心放射', value: 'radial' },
        { label: '单向渐变', value: 'linear' },
        { label: '角落随机', value: 'scatter' },
        { label: '图片采样', value: 'image' },
      ],
    },
    { key: 'origin', label: '密集区域', type: 'segmented', visibleWhen: p => p.gradType === 'scatter',
      options: [{label:'左上',value:'tl'},{label:'右上',value:'tr'},{label:'左下',value:'bl'},{label:'右下',value:'br'},
        {label:'对角',value:'diagonal'},{label:'四角',value:'corners'}] },
    { key: 'scatterSeed', label: '散点种子', type: 'seed', visibleWhen: p => p.gradType === 'scatter' },
    { key: 'scatterFloor', label: '稀疏区保留密度 (%)', type: 'slider', min: 2, max: 50, step: 1,
      visibleWhen: p => p.gradType === 'scatter' },
    {
      key: 'maskImage',
      label: '上传采样图片',
      type: 'image',
      visibleWhen: (p) => p.gradType === 'image',
    },
    {
      key: 'angle',
      label: '渐变角度',
      type: 'slider',
      min: 0,
      max: 360,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.gradType === 'linear',
    },
    {
      key: 'layout',
      label: '排列模式',
      type: 'segmented',
      options: [
        { label: '蜂窝交错', value: 'honeycomb' },
        { label: '标准网格', value: 'grid' },
      ],
    },
    {
      key: 'curve',
      label: '渐变规律',
      type: 'segmented',
      options: [
        { label: '线性', value: 'linear' },
        { label: '指数聚拢', value: 'exp' },
        { label: '正弦波纹', value: 'sine' },
      ],
    },
    { key: 'invert', label: '反转大小规律', type: 'boolean' },
    { key: 'spacing', label: '波点间距', type: 'slider', min: 14, max: 64, step: 1 },
    { key: 'maxRadius', label: '最大半径', type: 'slider', min: 3, max: 34, step: 0.5 },
    { key: 'minRadius', label: '最小半径', type: 'slider', min: 0, max: 16, step: 0.5 },
    {
      key: 'dotShape',
      label: '波点形状',
      type: 'select',
      options: [
        { label: '实心圆点', value: 'circle' },
        { label: '方形像素', value: 'square' },
        { label: '菱形网点', value: 'diamond' },
        { label: '四芒星点', value: 'star' },
        { label: '十字准星', value: 'cross' },
        { label: '拼豆空心圈', value: 'bead' },
      ],
    },
    {
      key: 'clipShape',
      label: '整体轮廓范围',
      type: 'segmented',
      options: [
        { label: '圆形', value: 'circle' },
        { label: '全画布', value: 'all' },
        { label: '圆角框', value: 'rounded' },
      ],
    },
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '单色', value: 'solid' },
        { label: '按大小渐变', value: 'gradient' },
      ],
    },
    { key: 'color', label: '波点主色', type: 'color' },
    {
      key: 'colorEnd',
      label: '小点渐变色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'gradient',
    },
  ],
  defaultParams: {
    origin: 'tl',
    scatterSeed: 2026,
    scatterFloor: 8,
    gradType: 'radial',
    angle: 45,
    layout: 'honeycomb',
    curve: 'linear',
    invert: false,
    spacing: 26,
    maxRadius: 11.5,
    minRadius: 1,
    dotShape: 'circle',
    clipShape: 'circle',
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#6366f1',
  },
  presets: [
    { name: '角落星屑 · 随机波普', params: { gradType: 'scatter', spacing: 44, maxRadius: 19, minRadius: 3, dotShape: 'star', clipShape: 'all', color: '#edb35f' } },
    { name: '中心放射蜂窝半调', params: { gradType: 'radial', layout: 'honeycomb', curve: 'linear', spacing: 26, maxRadius: 11.5, minRadius: 1, dotShape: 'circle', clipShape: 'circle' } },
    { name: '斜向波普印刷网点', params: { gradType: 'linear', angle: 35, layout: 'grid', curve: 'linear', spacing: 24, maxRadius: 11, minRadius: 0.5, dotShape: 'circle', clipShape: 'all' } },
    { name: '涟漪同心波点阵', params: { gradType: 'radial', layout: 'honeycomb', curve: 'sine', spacing: 22, maxRadius: 9.5, minRadius: 1.5, dotShape: 'diamond', clipShape: 'circle' } },
  ],
  onRandomize(p, _state, rng, options) {
    if (options?.lockStructure || p.gradType !== 'scatter') return {};
    p.clipShape = 'all';
    p.minRadius = Math.min(p.minRadius, 4);
    p.maxRadius = Math.min(p.maxRadius, Math.round(p.spacing * 0.55));
    p.scatterFloor = 3 + Math.floor(rng() * 20);
    return { params: p };
  },
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const margin = 80;
    const span = 1000 - margin * 2;
    const stepX = Math.max(10, p.spacing);
    const stepY = p.layout === 'honeycomb' ? stepX * 0.8660254 : stepX;
    const rad = p.angle * DEG2RAD;
    const cosA = Math.cos(rad);
    const sinA = Math.sin(rad);
    const img = p.gradType === 'image' ? ctx.images.maskImage : undefined;

    const scatter = p.gradType === 'scatter';
    const rng = createRng(p.scatterSeed ?? 2026);
    const centerRow = Math.round((cy - margin) / stepY);
    let rowIdx = 0;
    for (let gridY = margin; gridY <= 1000 - margin + 0.1; gridY += stepY, rowIdx++) {
      const xOffset = p.layout === 'honeycomb' && rowIdx % 2 === 1 ? stepX * 0.5 : 0;
      for (let gridX = margin + xOffset; gridX <= 1000 - margin + 0.1; gridX += stepX) {
        const x = gridX + (scatter ? (rng() - 0.5) * stepX * 0.7 : 0);
        const y = gridY + (scatter ? (rng() - 0.5) * stepY * 0.7 : 0);
        const dx = x - cx;
        const dy = y - cy;
        if (p.clipShape === 'circle' && Math.hypot(dx, dy) > 420) continue;
        if (p.clipShape === 'rounded') {
          const ax = Math.max(0, Math.abs(dx) - 320);
          const ay = Math.max(0, Math.abs(dy) - 320);
          if (Math.hypot(ax, ay) > 90) continue;
        }

        let val = 0.5;
        if (scatter) {
          const u = (x - margin) / span;
          const v = (y - margin) / span;
          let distance = Math.hypot(u, v);
          if (p.origin === 'tr') distance = Math.hypot(1-u, v);
          if (p.origin === 'bl') distance = Math.hypot(u, 1-v);
          if (p.origin === 'br') distance = Math.hypot(1-u, 1-v);
          if (p.origin === 'diagonal') distance = Math.min(distance, Math.hypot(1-u, 1-v));
          if (p.origin === 'corners') distance = Math.hypot(Math.min(u, 1-u), Math.min(v, 1-v));
          const density = Math.pow(clamp(1 - distance, 0, 1), 1.8);
          const centerCell = rowIdx === centerRow && Math.abs(gridX - cx) <= stepX / 2;
          if (rng() > lerp((p.scatterFloor ?? 8) / 100, 1, density) && !centerCell) continue;
          val = (0.3 + density * 0.7) * (0.2 + rng() * 0.8);
        } else if (p.gradType === 'radial') {
          val = 1 - clamp(Math.hypot(dx, dy) / 420, 0, 1);
        } else if (p.gradType === 'linear') {
          const proj = (dx * cosA + dy * sinA) / 420;
          val = clamp((proj + 1) * 0.5, 0, 1);
        } else if (img) {
          const sample = sampleImageAt(img, (x - margin) / span, (y - margin) / span);
          if (sample.alpha < 0.1) continue;
          val = (1 - sample.lum) * sample.alpha;
        } else {
          // Fallback emblem pattern when image not yet uploaded
          const d = Math.hypot(dx, dy) / 400;
          val = clamp(Math.cos(d * Math.PI * 1.5) * 0.5 + 0.5, 0, 1);
        }

        if (p.curve === 'exp') {
          val = Math.pow(val, 2.1);
        } else if (p.curve === 'sine') {
          val = Math.sin(val * Math.PI * 3) * 0.5 + 0.5;
        }

        if (p.invert) val = 1 - val;

        const r = lerp(p.minRadius, p.maxRadius, val);
        if (r < 0.4) continue;

        const color = p.colorMode === 'gradient' ? lerpColor(p.colorEnd, p.color, val) : p.color;

        switch (p.dotShape) {
          case 'circle':
            scene.circle(x, y, r, { fill: color });
            break;
          case 'square':
            scene.rect(x - r, y - r, r * 2, r * 2, r * 0.15, { fill: color });
            break;
          case 'diamond':
            scene.path(fourPointStarPath(x, y, r * 1.1, r * 1.1, 0.5), { fill: color });
            break;
          case 'star':
            scene.path(fourPointStarPath(x, y, r * 1.25, r * 1.25, 0.2), { fill: color });
            break;
          case 'cross':
            scene.line(x - r, y, x + r, y, { stroke: color, strokeWidth: Math.max(1.5, r * 0.55) });
            scene.line(x, y - r, x, y + r, { stroke: color, strokeWidth: Math.max(1.5, r * 0.55) });
            break;
          case 'bead':
            scene.circle(x, y, r * 0.78, {
              stroke: color,
              strokeWidth: Math.max(1.5, r * 0.42),
            });
            break;
        }
      }
    }

    return scene;
  },
};
