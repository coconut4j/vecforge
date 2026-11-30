import { lerpColor, regularPolygonPath } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const nestedPolygonsGenerator: GeneratorDefinition = {
  id: 'nestedPolygons',
  name: '嵌套图形',
  enName: 'nestedPolygons',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '层层递进旋转的正多边形隧道几何结构，支持圆角与双色渐变描边',
  params: [
    { key: 'sides', label: '边数', type: 'slider', min: 3, max: 12, step: 1 },
    { key: 'maxRadius', label: '最大外接圆半径', type: 'slider', min: 100, max: 460, step: 2 },
    { key: 'radiusStep', label: '半径步差', type: 'slider', min: 4, max: 60, step: 1 },
    { key: 'count', label: '嵌套圈数', type: 'slider', min: 2, max: 60, step: 1 },
    { key: 'rotationStep', label: '旋转角度步差', type: 'slider', min: -25, max: 25, step: 0.5, unit: '°' },
    { key: 'cornerRadius', label: '圆角半径', type: 'slider', min: 0, max: 60, step: 1 },
    { key: 'strokeWidth', label: '描边宽度', type: 'slider', min: 0.5, max: 14, step: 0.2 },
    {
      key: 'colorMode',
      label: '描边颜色模式',
      type: 'segmented',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '渐变', value: 'gradient' },
      ],
    },
    { key: 'color', label: '描边颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '内层渐变色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'gradient',
    },
  ],
  defaultParams: {
    sides: 6,
    maxRadius: 410,
    radiusStep: 16,
    count: 22,
    rotationStep: 5,
    cornerRadius: 0,
    strokeWidth: 2,
    colorMode: 'gradient',
    color: '#f4f4f5',
    colorEnd: '#6366f1',
  },
  presets: [
    { name: '六边形旋涡隧道', params: { sides: 6, maxRadius: 410, radiusStep: 16, count: 22, rotationStep: 5, cornerRadius: 0 } },
    { name: '三角棱镜阵列', params: { sides: 3, maxRadius: 430, radiusStep: 14, count: 26, rotationStep: 4.5, cornerRadius: 8 } },
    { name: '方形递归几何', params: { sides: 4, maxRadius: 400, radiusStep: 15, count: 24, rotationStep: 6, cornerRadius: 0 } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const n = Math.max(1, Math.round(p.count));

    for (let i = 0; i < n; i++) {
      const r = p.maxRadius - i * p.radiusStep;
      if (r <= 4) break;
      const t = n <= 1 ? 0 : i / (n - 1);
      const rot = -90 + i * p.rotationStep;
      const stroke = p.colorMode === 'gradient' ? lerpColor(p.color, p.colorEnd, t) : p.color;
      const d = regularPolygonPath(cx, cy, r, p.sides, rot, p.cornerRadius);

      scene.path(d, {
        stroke,
        strokeWidth: p.strokeWidth,
        lineJoin: 'round',
      });
    }

    return scene;
  },
};
