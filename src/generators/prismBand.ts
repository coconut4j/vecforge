import { fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

const base = {
  panels: 32,
  folds: 1.5,
  swing: 19,
  band: 33,
  twist: 62,
  phase: 0,
  gap: 8,
  primaryColor: '#4532c8',
  secondaryColor: '#46e4fb',
};
export const prismBand: GeneratorDefinition = {
  id: 'prismBand',
  name: '折面光带',
  enName: 'Prism Band',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '用独立三角切面拼出双色光带，适合车侧腰线、斜切底纹和标题衬底。',
  params: [
    { key: 'panels', label: '切片数', type: 'slider', min: 4, max: 100, step: 1 },
    { key: 'folds', label: '起伏周期', type: 'slider', min: 0, max: 4, step: 0.25 },
    { key: 'swing', label: '起伏幅度', type: 'slider', min: 0, max: 24, step: 1, unit: '%' },
    { key: 'band', label: '带宽', type: 'slider', min: 5, max: 48, step: 1, unit: '%' },
    { key: 'twist', label: '扭转程度', type: 'slider', min: 0, max: 95, step: 1, unit: '%' },
    { key: 'phase', label: '相位', type: 'slider', min: 0, max: 360, step: 5, unit: '°' },
    { key: 'gap', label: '片间留白', type: 'slider', min: 0, max: 70, step: 1, unit: '%' },
    { key: 'primaryColor', label: '暗面', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '亮面', type: 'color', colorRole: 'secondary' },
  ],
  defaultParams: base,
  presets: [
    { name: '极光折带', params: base },
    {
      name: '竞速斜栅',
      params: {
        ...base,
        panels: 50,
        folds: 0.5,
        swing: 12,
        phase: 270,
        band: 22,
        gap: 30,
        twist: 25,
        primaryColor: '#eb2350',
        secondaryColor: '#ffcc36',
      },
    },
    {
      name: '银色棱镜',
      params: {
        ...base,
        panels: 16,
        folds: 2,
        swing: 8,
        band: 46,
        twist: 85,
        gap: 0,
        primaryColor: '#243146',
        secondaryColor: '#ecf8ff',
      },
    },
  ],
  buildScene(p, ctx) {
    const w = ctx.canvasWidth ?? 1000,
      h = ctx.canvasHeight ?? 1000,
      scene = new SceneBuilder(w, h);
    const theta = (t: number) => Math.PI * (2 * p.folds * t + p.phase / 180);
    const point = (t: number, side: number) => {
      const angle = theta(t);
      const span = p.band * 0.005 * (1 - p.twist * 0.01 * Math.sin(angle) ** 2);
      const y = 0.5 + p.swing * 0.01 * Math.sin(angle) + side * span;
      const x = 0.1 + 0.8 * t - (y - 0.5) * 0.2;
      return fmt(x * w) + ' ' + fmt(y * h);
    };
    for (let i = 0; i < p.panels; i++) {
      const a = (i + p.gap / 200) / p.panels,
        b = (i + 1 - p.gap / 200) / p.panels;
      const light = 0.5 + 0.5 * Math.cos(theta((a + b) / 2) * 2 - 0.6);
      const tl = point(a, -1),
        tr = point(b, -1),
        bl = point(a, 1),
        br = point(b, 1);
      scene.path('M' + tl + 'L' + bl + 'L' + tr + 'Z', {
        fill: lerpColor(p.primaryColor, p.secondaryColor, light * 0.69),
      });
      scene.path('M' + bl + 'L' + br + 'L' + tr + 'Z', {
        fill: lerpColor(p.primaryColor, p.secondaryColor, 0.31 + light * 0.69),
      });
    }
    return scene;
  },
};
