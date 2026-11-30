import { DEG2RAD, fmt, roundedPolygonFromPoints } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const normalShapeGenerator: GeneratorDefinition = {
  id: 'normalShape',
  name: '常见图形',
  enName: 'normalShape',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: '机能风箭头阵列、工业斜方警示带、直角取景角标与战术准星图元',
  params: [
    {
      key: 'shape',
      label: '图形类型',
      type: 'segmented',
      options: [
        { label: '箭头阵列', value: 'chevron' },
        { label: '斜方条纹', value: 'hazard' },
        { label: '直角角标', value: 'brackets' },
        { label: '十字准星', value: 'crosshair' },
      ],
    },
    {
      key: 'arrangeMode',
      label: '排列模式',
      type: 'segmented',
      options: [
        { label: '同向递进', value: 'same' },
        { label: '双向发散', value: 'diverge' },
        { label: '对向聚焦', value: 'converge' },
      ],
      visibleWhen: (p) => p.shape === 'chevron',
    },
    {
      key: 'count',
      label: '重复数量',
      type: 'slider',
      min: 1,
      max: 18,
      step: 1,
      visibleWhen: (p) => p.shape === 'chevron' || p.shape === 'hazard',
    },
    { key: 'size', label: '整体尺寸', type: 'slider', min: 60, max: 420, step: 4 },
    { key: 'thickness', label: '粗细 / 条宽', type: 'slider', min: 6, max: 90, step: 2 },
    {
      key: 'spacing',
      label: '水平间距',
      type: 'slider',
      min: 16,
      max: 140,
      step: 2,
      visibleWhen: (p) => p.shape === 'chevron' || p.shape === 'hazard',
    },
    {
      key: 'skewAngle',
      label: '折角 / 倾斜角度',
      type: 'slider',
      min: 15,
      max: 65,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.shape === 'chevron' || p.shape === 'hazard',
    },
    { key: 'cornerRadius', label: '圆角半径', type: 'slider', min: 0, max: 30, step: 1 },
    { key: 'fillEnable', label: '开启填充', type: 'boolean' },
    {
      key: 'fillColor',
      label: '填充颜色',
      type: 'color',
      visibleWhen: (p) => p.fillEnable,
    },
    { key: 'strokeEnable', label: '开启描边', type: 'boolean' },
    {
      key: 'strokeWidth',
      label: '描边宽度',
      type: 'slider',
      min: 1,
      max: 12,
      step: 0.5,
      visibleWhen: (p) => p.strokeEnable,
    },
    {
      key: 'strokeColor',
      label: '描边颜色',
      type: 'color',
      visibleWhen: (p) => p.strokeEnable,
    },
  ],
  defaultParams: {
    shape: 'chevron',
    arrangeMode: 'same',
    count: 5,
    size: 200,
    thickness: 44,
    spacing: 88,
    skewAngle: 38,
    cornerRadius: 4,
    fillEnable: true,
    fillColor: '#f4f4f5',
    strokeEnable: false,
    strokeWidth: 2.5,
    strokeColor: '#38bdf8',
  },
  presets: [
    { name: '机能推进箭头', params: { shape: 'chevron', arrangeMode: 'same', count: 5, size: 200, thickness: 44, spacing: 88, skewAngle: 38, fillEnable: true, strokeEnable: false } },
    { name: '工业警示斜条纹', params: { shape: 'hazard', count: 8, size: 180, thickness: 42, spacing: 84, skewAngle: 32, fillEnable: true, strokeEnable: false } },
    { name: '相机取景四角标', params: { shape: 'brackets', size: 340, thickness: 18, cornerRadius: 0, fillEnable: true, strokeEnable: false } },
    { name: '战术瞄准准星', params: { shape: 'crosshair', size: 300, thickness: 10, fillEnable: true, strokeEnable: true } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;

    const style = {
      fill: p.fillEnable ? p.fillColor : 'none',
      stroke: p.strokeEnable ? p.strokeColor : 'none',
      strokeWidth: p.strokeEnable ? p.strokeWidth : 0,
      lineJoin: 'round' as const,
    };

    if (p.shape === 'chevron') {
      const n = Math.max(1, Math.round(p.count));
      const totalSpan = (n - 1) * p.spacing;
      const halfH = p.size / 2;
      const dx = Math.tan(p.skewAngle * DEG2RAD) * halfH;
      const w = p.thickness;

      for (let i = 0; i < n; i++) {
        const baseX = cx - totalSpan / 2 + i * p.spacing;
        let dir = 1;
        if (p.arrangeMode === 'diverge') {
          dir = i < n / 2 ? -1 : 1;
          if (n % 2 === 1 && i === Math.floor(n / 2)) dir = 1;
        } else if (p.arrangeMode === 'converge') {
          dir = i < n / 2 ? 1 : -1;
        }

        const pts: [number, number][] = [
          [baseX - (dx * dir) / 2 - (w * dir) / 2, cy - halfH],
          [baseX - (dx * dir) / 2 + (w * dir) / 2, cy - halfH],
          [baseX + (dx * dir) / 2 + (w * dir) / 2, cy],
          [baseX - (dx * dir) / 2 + (w * dir) / 2, cy + halfH],
          [baseX - (dx * dir) / 2 - (w * dir) / 2, cy + halfH],
          [baseX + (dx * dir) / 2 - (w * dir) / 2, cy],
        ];
        scene.path(roundedPolygonFromPoints(pts, p.cornerRadius, true), style);
      }
    } else if (p.shape === 'hazard') {
      const n = Math.max(1, Math.round(p.count));
      const totalSpan = (n - 1) * p.spacing;
      const halfH = p.size / 2;
      const skewX = Math.tan(p.skewAngle * DEG2RAD) * halfH;
      const halfW = p.thickness / 2;

      for (let i = 0; i < n; i++) {
        const bx = cx - totalSpan / 2 + i * p.spacing;
        const pts: [number, number][] = [
          [bx - halfW + skewX, cy - halfH],
          [bx + halfW + skewX, cy - halfH],
          [bx + halfW - skewX, cy + halfH],
          [bx - halfW - skewX, cy + halfH],
        ];
        scene.path(roundedPolygonFromPoints(pts, p.cornerRadius, true), style);
      }
    } else if (p.shape === 'brackets') {
      const half = p.size;
      const arm = Math.min(half * 0.55, Math.max(30, p.size * 0.34));
      const t = Math.min(arm * 0.6, p.thickness);
      const corners: [number, number][] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const [sx, sy] of corners) {
        const ox = cx + sx * half;
        const oy = cy + sy * half;
        const pts: [number, number][] = [
          [ox, oy],
          [ox - sx * arm, oy],
          [ox - sx * arm, oy - sy * t],
          [ox - sx * t, oy - sy * t],
          [ox - sx * t, oy - sy * arm],
          [ox, oy - sy * arm],
        ];
        scene.path(roundedPolygonFromPoints(pts, p.cornerRadius, true), style);
      }
    } else {
      // Tactical crosshair
      const R = p.size;
      const gap = R * 0.24;
      const t = p.thickness;
      // 4 directional bars
      scene.rect(cx - t / 2, cy - R, t, R - gap, p.cornerRadius, style);
      scene.rect(cx - t / 2, cy + gap, t, R - gap, p.cornerRadius, style);
      scene.rect(cx - R, cy - t / 2, R - gap, t, p.cornerRadius, style);
      scene.rect(cx + gap, cy - t / 2, R - gap, t, p.cornerRadius, style);
      // Outer ring + center dot
      scene.circle(cx, cy, R * 0.68, {
        stroke: p.fillEnable ? p.fillColor : p.strokeColor,
        strokeWidth: Math.max(2, t * 0.45),
      });
      scene.path(`M ${fmt(cx)} ${fmt(cy - t * 0.7)} L ${fmt(cx + t * 0.7)} ${fmt(cy)} L ${fmt(cx)} ${fmt(cy + t * 0.7)} L ${fmt(cx - t * 0.7)} ${fmt(cy)} Z`, style);
    }

    return scene;
  },
};
