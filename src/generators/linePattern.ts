import { sampleImageAt } from '../core/exporter';
import { DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const linePatternGenerator: GeneratorDefinition = {
  id: 'linePattern',
  name: '重复线',
  enName: 'linePattern',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '平行线、斜线填充与点阵斜纹，支持圆环、矩形及自定义图片亮度遮罩裁切',
  params: [
    {
      key: 'direction',
      label: '线条方向',
      type: 'segmented',
      options: [
        { label: '斜线', value: 'diagonal' },
        { label: '横线', value: 'horizontal' },
        { label: '竖线', value: 'vertical' },
        { label: '点阵斜线', value: 'dotted' },
      ],
    },
    {
      key: 'angle',
      label: '斜线角度',
      type: 'slider',
      min: -80,
      max: 80,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.direction === 'diagonal' || p.direction === 'dotted',
    },
    { key: 'strokeWidth', label: '线宽', type: 'slider', min: 0.5, max: 32, step: 0.5 },
    { key: 'spacing', label: '间距', type: 'slider', min: 8, max: 90, step: 1 },
    {
      key: 'clipMode',
      label: '裁切范围',
      type: 'segmented',
      options: [
        { label: '全部', value: 'all' },
        { label: '圆形', value: 'circle' },
        { label: '圆环', value: 'ring' },
        { label: '矩形', value: 'rect' },
        { label: '图片', value: 'image' },
      ],
    },
    {
      key: 'outerRadius',
      label: '外半径',
      type: 'slider',
      min: 60,
      max: 470,
      step: 1,
      visibleWhen: (p) => p.clipMode === 'circle' || p.clipMode === 'ring',
    },
    {
      key: 'innerRadius',
      label: '内半径',
      type: 'slider',
      min: 20,
      max: 400,
      step: 1,
      visibleWhen: (p) => p.clipMode === 'ring',
    },
    {
      key: 'rectWidth',
      label: '矩形宽度',
      type: 'slider',
      min: 100,
      max: 920,
      step: 5,
      visibleWhen: (p) => p.clipMode === 'rect',
    },
    {
      key: 'rectHeight',
      label: '矩形高度',
      type: 'slider',
      min: 100,
      max: 920,
      step: 5,
      visibleWhen: (p) => p.clipMode === 'rect',
    },
    {
      key: 'maskImage',
      label: '上传裁切参考图',
      type: 'image',
      visibleWhen: (p) => p.clipMode === 'image',
    },
    {
      key: 'lumThreshold',
      label: '图片亮度阈值',
      type: 'slider',
      min: 0.05,
      max: 0.95,
      step: 0.02,
      visibleWhen: (p) => p.clipMode === 'image',
    },
    { key: 'color', label: '线条颜色', type: 'color' },
  ],
  defaultParams: {
    direction: 'diagonal',
    angle: -45,
    strokeWidth: 5,
    spacing: 22,
    clipMode: 'ring',
    outerRadius: 400,
    innerRadius: 170,
    rectWidth: 760,
    rectHeight: 520,
    lumThreshold: 0.5,
    color: '#f4f4f5',
  },
  presets: [
    { name: '机能斜纹圆环', params: { direction: 'diagonal', angle: -45, strokeWidth: 6, spacing: 22, clipMode: 'ring', outerRadius: 400, innerRadius: 180 } },
    { name: '全画布扫描横线', params: { direction: 'horizontal', strokeWidth: 3, spacing: 16, clipMode: 'all' } },
    { name: '点阵斜向阴影', params: { direction: 'dotted', angle: -35, strokeWidth: 5, spacing: 24, clipMode: 'circle', outerRadius: 390 } },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const spacing = Math.max(6, p.spacing);
    const sw = p.strokeWidth;

    let deg = 0;
    if (p.direction === 'vertical') deg = 90;
    else if (p.direction === 'diagonal' || p.direction === 'dotted') deg = p.angle;

    if (p.clipMode === 'circle') {
      const r = p.outerRadius;
      scene.setClipPath(
        `M ${cx - r} ${cy} A ${r} ${r} 0 1 0 ${cx + r} ${cy} A ${r} ${r} 0 1 0 ${cx - r} ${cy} Z`
      );
    } else if (p.clipMode === 'ring') {
      const ro = Math.max(p.outerRadius, p.innerRadius + 10);
      const ri = Math.min(p.innerRadius, ro - 10);
      scene.setClipPath(
        [
          `M ${cx - ro} ${cy} A ${ro} ${ro} 0 1 0 ${cx + ro} ${cy} A ${ro} ${ro} 0 1 0 ${cx - ro} ${cy} Z`,
          `M ${cx - ri} ${cy} A ${ri} ${ri} 0 1 0 ${cx + ri} ${cy} A ${ri} ${ri} 0 1 0 ${cx - ri} ${cy} Z`,
        ].join(' '),
        'evenodd'
      );
    } else if (p.clipMode === 'rect') {
      const x = cx - p.rectWidth / 2;
      const y = cy - p.rectHeight / 2;
      scene.setClipPath(`M ${x} ${y} H ${x + p.rectWidth} V ${y + p.rectHeight} H ${x} Z`);
    } else {
      scene.setClipPath('M 60 60 H 940 V 940 H 60 Z');
    }

    const rad = deg * DEG2RAD;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const nx = -sin;
    const ny = cos;

    const diag = 750;
    const img = p.clipMode === 'image' ? ctx.images.maskImage : undefined;

    for (let offset = -diag; offset <= diag; offset += spacing) {
      const ox = cx + nx * offset;
      const oy = cy + ny * offset;

      if (img) {
        // Segment line where uploaded image alpha > 0.2 and luminance passes threshold
        const step = 8;
        let inSeg = false;
        let sx = 0;
        let sy = 0;
        for (let s = -diag; s <= diag; s += step) {
          const px = ox + cos * s;
          const py = oy + sin * s;
          const inside = px >= 60 && px <= 940 && py >= 60 && py <= 940;
          let active = false;
          if (inside) {
            const sample = sampleImageAt(img, (px - 60) / 880, (py - 60) / 880);
            active = sample.alpha > 0.2 && sample.lum < p.lumThreshold;
          }
          if (active && !inSeg) {
            inSeg = true;
            sx = px;
            sy = py;
          } else if (!active && inSeg) {
            inSeg = false;
            scene.line(sx, sy, px, py, {
              stroke: p.color,
              strokeWidth: sw,
              lineCap: p.direction === 'dotted' ? 'round' : 'butt',
              dashArray: p.direction === 'dotted' ? [0.1, spacing] : undefined,
            });
          }
        }
      } else {
        const x1 = ox - cos * diag;
        const y1 = oy - sin * diag;
        const x2 = ox + cos * diag;
        const y2 = oy + sin * diag;
        scene.path(`M ${fmt(x1)} ${fmt(y1)} L ${fmt(x2)} ${fmt(y2)}`, {
          stroke: p.color,
          strokeWidth: sw,
          lineCap: p.direction === 'dotted' ? 'round' : 'butt',
          dashArray: p.direction === 'dotted' ? [0.1, spacing] : undefined,
        });
      }
    }

    return scene;
  },
};
