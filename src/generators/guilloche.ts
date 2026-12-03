import { fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

const TAU = 2 * Math.PI;
const rosette = {
  form: 'rosette', repeats: 12, lines: 18, depth: 45, phase: 240,
  strokeWidth: 1.8, primaryColor: '#c69a53',
};

export const guillocheGenerator: GeneratorDefinition = {
  id: 'guilloche',
  name: '玑镂曲线',
  enName: 'Guilloché',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description: '用交错的周期曲线绘制票券圆章、扇形角花与编织边饰。',
  params: [
    { key: 'form', label: '构图', type: 'segmented', options: [
      { label: '圆章', value: 'rosette' }, { label: '角花', value: 'corner' },
      { label: '长边饰', value: 'border' },
    ] },
    { key: 'repeats', label: '花纹重复数', type: 'slider', min: 2, max: 24, step: 1 },
    { key: 'lines', label: '曲线条数', type: 'slider', min: 3, max: 40, step: 1 },
    { key: 'depth', label: '起伏幅度', type: 'slider', min: 5, max: 85, step: 1, unit: '%' },
    { key: 'phase', label: '首末曲线相位差', type: 'slider', min: 0, max: 360, step: 5, unit: '°' },
    { key: 'strokeWidth', label: '线宽', type: 'slider', min: 0.5, max: 5, step: 0.1 },
    { key: 'primaryColor', label: '线色', type: 'color', colorRole: 'primary' },
  ],
  defaultParams: rosette,
  presets: [
    { name: '票券圆章', params: rosette },
    { name: '证书角花', params: { ...rosette, form: 'corner', repeats: 3, lines: 16, phase: 180, primaryColor: '#4e998a' } },
    { name: '编织长边饰', params: { ...rosette, form: 'border', repeats: 5, lines: 14, phase: 310, primaryColor: '#8d85cb' } },
  ],
  buildScene(p, ctx) {
    const width = ctx.canvasWidth ?? 1000;
    const height = ctx.canvasHeight ?? 1000;
    const size = Math.min(width, height);
    const scene = new SceneBuilder(width, height);
    const isBorder = p.form === 'border';
    const isCorner = p.form === 'corner';
    const sweep = isCorner ? Math.PI / 2 : TAU;
    const extent = size * (isCorner ? 0.87 : 0.45);
    const frequency = TAU * p.repeats;
    const segments = p.repeats * 8;
    const amplitude = p.depth / 100;

    for (let line = 0; line < p.lines; line++) {
      const layer = line / (p.lines - 1);
      const offset = layer * p.phase * Math.PI / 180;
      // Return position and tangent so each editable cubic joins its neighbour smoothly.
      const sample = (t: number) => {
        const angle = frequency * t + offset;
        const wave = Math.sin(angle) * amplitude;
        const slope = Math.cos(angle) * amplitude * frequency;
        if (isBorder) {
          const band = Math.min(height * 0.44, width * 0.16);
          return {
            x: width * (0.05 + 0.9 * t), y: height / 2 + band * (0.6 * (layer - 0.5) + 0.8 * wave),
            dx: width * 0.9, dy: band * 0.8 * slope,
          };
        }
        const radius = extent * (0.45 + 0.27 * layer + 0.31 * wave);
        const dr = extent * 0.31 * slope;
        const theta = sweep * t;
        const cos = Math.cos(theta), sin = Math.sin(theta);
        return {
          x: (isCorner ? width * 0.06 : width / 2) + radius * cos,
          y: (isCorner ? height * 0.06 : height / 2) + radius * sin,
          dx: dr * cos - radius * sweep * sin,
          dy: dr * sin + radius * sweep * cos,
        };
      };
      let start = sample(0);
      const path = [`M${fmt(start.x)} ${fmt(start.y)}`];
      const handle = 1 / (3 * segments);
      for (let step = 1; step <= segments; step++) {
        const end = sample(step / segments);
        path.push(`C${fmt(start.x + handle * start.dx)} ${fmt(start.y + handle * start.dy)} ${fmt(end.x - handle * end.dx)} ${fmt(end.y - handle * end.dy)} ${fmt(end.x)} ${fmt(end.y)}`);
        start = end;
      }
      if (!isCorner && !isBorder) path.push('Z');
      scene.path(path.join(' '), { fill: 'none', stroke: p.primaryColor, strokeWidth: p.strokeWidth, lineCap: 'round' });
    }
    return scene;
  },
};
