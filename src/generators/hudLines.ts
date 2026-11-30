import { DEG2RAD, describeArc, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const hudLinesGenerator: GeneratorDefinition = {
  id: 'hudLines',
  name: 'HUD 线',
  enName: 'hudLines',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: '明日方舟/科幻机能风 UI 装饰线，支持圆弧与直边、折角台阶、凹槽补充与多种端点闭合卡槽',
  params: [
    {
      key: 'shapeMode',
      label: '形状模式',
      type: 'segmented',
      options: [
        { label: '圆弧 HUD', value: 'circle' },
        { label: '直边折线', value: 'straight' },
        { label: '对称战术框', value: 'frame' },
      ],
    },
    {
      key: 'radius',
      label: '基础半径 / 半长',
      type: 'slider',
      min: 100,
      max: 430,
      step: 2,
    },
    {
      key: 'sweepAngle',
      label: '弧度跨度',
      type: 'slider',
      min: 45,
      max: 330,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.shapeMode === 'circle',
    },
    { key: 'rotation', label: '旋转角度', type: 'slider', min: -180, max: 180, step: 1, unit: '°' },
    { key: 'stepSpan', label: '台阶宽度 / 跨度', type: 'slider', min: 10, max: 65, step: 1, unit: '%' },
    { key: 'stepOffset', label: '台阶深度 / 偏移', type: 'slider', min: -60, max: 60, step: 1 },
    { key: 'bevel', label: '斜角过渡', type: 'slider', min: 2, max: 45, step: 1 },
    { key: 'notchWidth', label: '中心凹槽宽度', type: 'slider', min: 0, max: 160, step: 2 },
    {
      key: 'notchDepth',
      label: '凹槽深度',
      type: 'slider',
      min: 4,
      max: 40,
      step: 1,
      visibleWhen: (p) => p.notchWidth > 0,
    },
    {
      key: 'fillNotch',
      label: '凹槽高亮补充条',
      type: 'boolean',
      visibleWhen: (p) => p.notchWidth > 0,
    },
    {
      key: 'endCapStyle',
      label: '两端闭合样式',
      type: 'select',
      options: [
        { label: '垂直卡槽线', value: 'tick' },
        { label: '端点实心圆点', value: 'dot' },
        { label: '端点空心圆圈', value: 'ring' },
        { label: '端点实心方点', value: 'square' },
        { label: '端点空心方框', value: 'box' },
        { label: '斜向出角钩', value: 'hook' },
        { label: '无装饰', value: 'none' },
      ],
    },
    {
      key: 'endCapSize',
      label: '端点装饰尺寸',
      type: 'slider',
      min: 4,
      max: 36,
      step: 1,
      visibleWhen: (p) => p.endCapStyle !== 'none',
    },
    { key: 'subLine', label: '伴随细虚线辅轨', type: 'boolean' },
    { key: 'strokeWidth', label: '主线宽', type: 'slider', min: 1, max: 12, step: 0.5 },
    { key: 'color', label: '主线条颜色', type: 'color' },
    { key: 'accentColor', label: '点缀高亮色', type: 'color' },
  ],
  defaultParams: {
    shapeMode: 'circle',
    radius: 330,
    sweepAngle: 210,
    rotation: -105,
    stepSpan: 36,
    stepOffset: 26,
    bevel: 14,
    notchWidth: 64,
    notchDepth: 14,
    fillNotch: true,
    endCapStyle: 'box',
    endCapSize: 14,
    subLine: true,
    strokeWidth: 3,
    color: '#f4f4f5',
    accentColor: '#38bdf8',
  },
  presets: [
    { name: '机能瞄准圆弧', params: { shapeMode: 'circle', radius: 330, sweepAngle: 210, rotation: -105, stepSpan: 36, stepOffset: 26, notchWidth: 64, endCapStyle: 'box', subLine: true } },
    { name: '战术标题分割条', params: { shapeMode: 'straight', radius: 400, rotation: 0, stepSpan: 42, stepOffset: -24, bevel: 22, notchWidth: 110, notchDepth: 14, fillNotch: true, endCapStyle: 'tick' } },
    { name: '双翼装甲取景框', params: { shapeMode: 'frame', radius: 340, rotation: 0, stepSpan: 38, stepOffset: 22, bevel: 18, notchWidth: 90, notchDepth: 12, endCapStyle: 'square', subLine: true } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const sw = p.strokeWidth;

    function drawEndCap(x: number, y: number, tangentDeg: number, dirSign: 1 | -1) {
      const sz = p.endCapSize;
      const rad = tangentDeg * DEG2RAD;
      const nx = -Math.sin(rad);
      const ny = Math.cos(rad);
      const tx = Math.cos(rad) * dirSign;
      const ty = Math.sin(rad) * dirSign;

      switch (p.endCapStyle) {
        case 'tick':
          scene.line(x - nx * sz, y - ny * sz, x + nx * sz, y + ny * sz, {
            stroke: p.accentColor,
            strokeWidth: sw * 1.2,
          });
          break;
        case 'dot':
          scene.circle(x, y, sz * 0.55, { fill: p.accentColor });
          break;
        case 'ring':
          scene.circle(x, y, sz * 0.65, { stroke: p.accentColor, strokeWidth: sw });
          break;
        case 'square':
          scene.rect(x - sz * 0.55, y - sz * 0.55, sz * 1.1, sz * 1.1, 0, {
            fill: p.accentColor,
            transform: { rotateDeg: tangentDeg, rotateCx: x, rotateCy: y },
          });
          break;
        case 'box':
          scene.rect(x - sz * 0.65, y - sz * 0.65, sz * 1.3, sz * 1.3, 0, {
            stroke: p.accentColor,
            strokeWidth: sw,
            transform: { rotateDeg: tangentDeg, rotateCx: x, rotateCy: y },
          });
          break;
        case 'hook':
          scene.polyline(
            [
              [x, y],
              [x + tx * sz + nx * sz * 0.9, y + ty * sz + ny * sz * 0.9],
              [x + tx * sz * 2.1 + nx * sz * 0.9, y + ty * sz * 2.1 + ny * sz * 0.9],
            ],
            false,
            { stroke: p.accentColor, strokeWidth: sw }
          );
          break;
      }
    }

    function buildStraightHud(baseY: number, flipY: 1 | -1) {
      const halfL = p.radius;
      const stepHalf = halfL * (p.stepSpan / 100);
      const offset = p.stepOffset * flipY;
      const bev = Math.min(p.bevel, Math.abs(halfL - stepHalf) * 0.8);
      const nw = Math.min(p.notchWidth / 2, Math.max(0, stepHalf - bev - 8));
      const nd = p.notchDepth * flipY;

      const pts: [number, number][] = [
        [cx - halfL, baseY],
        [cx - stepHalf - bev, baseY],
        [cx - stepHalf, baseY - offset],
      ];

      if (nw > 2) {
        const nb = Math.min(8, nw * 0.4);
        pts.push(
          [cx - nw - nb, baseY - offset],
          [cx - nw, baseY - offset + nd],
          [cx + nw, baseY - offset + nd],
          [cx + nw + nb, baseY - offset]
        );
      }

      pts.push(
        [cx + stepHalf, baseY - offset],
        [cx + stepHalf + bev, baseY],
        [cx + halfL, baseY]
      );

      const d = pts
        .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`)
        .join(' ');
      scene.path(d, {
        stroke: p.color,
        strokeWidth: sw,
        lineJoin: 'miter',
        transform: { rotateDeg: p.rotation, rotateCx: cx, rotateCy: cy },
      });

      if (nw > 2 && p.fillNotch) {
        const barY = baseY - offset + nd * 0.42;
        scene.line(cx - nw * 0.82, barY, cx + nw * 0.82, barY, {
          stroke: p.accentColor,
          strokeWidth: Math.max(3, sw * 1.5),
          transform: { rotateDeg: p.rotation, rotateCx: cx, rotateCy: cy },
        });
      }

      if (p.subLine) {
        const subY = baseY + 14 * flipY;
        scene.line(cx - halfL * 0.82, subY, cx + halfL * 0.82, subY, {
          stroke: p.color,
          strokeWidth: Math.max(1, sw * 0.45),
          strokeOpacity: 0.55,
          dashArray: [8, 6],
          transform: { rotateDeg: p.rotation, rotateCx: cx, rotateCy: cy },
        });
      }

      if (p.endCapStyle !== 'none') {
        const rad = p.rotation * DEG2RAD;
        const rotPt = (px: number, py: number): [number, number] => {
          const dx = px - cx;
          const dy = py - cy;
          return [
            cx + dx * Math.cos(rad) - dy * Math.sin(rad),
            cy + dx * Math.sin(rad) + dy * Math.cos(rad),
          ];
        };
        const [lx, ly] = rotPt(cx - halfL, baseY);
        const [rx, ry] = rotPt(cx + halfL, baseY);
        drawEndCap(lx, ly, p.rotation, -1);
        drawEndCap(rx, ry, p.rotation, 1);
      }
    }

    if (p.shapeMode === 'straight') {
      buildStraightHud(cy, 1);
    } else if (p.shapeMode === 'frame') {
      buildStraightHud(cy - p.radius * 0.62, 1);
      buildStraightHud(cy + p.radius * 0.62, -1);
      // Side corner ticks
      const sideH = p.radius * 0.25;
      for (const sx of [-1, 1]) {
        const x = cx + sx * p.radius;
        scene.line(x, cy - sideH, x, cy + sideH, {
          stroke: p.accentColor,
          strokeWidth: sw * 0.8,
          dashArray: [10, 6],
          transform: { rotateDeg: p.rotation, rotateCx: cx, rotateCy: cy },
        });
      }
    } else {
      // Circular HUD arc with stepped middle radius and center notch
      const R = p.radius;
      const Rstep = R + p.stepOffset;
      const start = p.rotation;
      const sweep = p.sweepAngle;
      const midDeg = start + sweep / 2;
      const stepSweep = sweep * (p.stepSpan / 100);
      const bevDeg = Math.max(2, (p.bevel / R) * 57.3);
      const notchDeg = p.notchWidth > 0 ? (p.notchWidth / R) * 57.3 : 0;

      const a0 = start;
      const a1 = midDeg - stepSweep / 2 - bevDeg;
      const a2 = midDeg - stepSweep / 2;
      const a5 = midDeg + stepSweep / 2;
      const a6 = midDeg + stepSweep / 2 + bevDeg;
      const a7 = start + sweep;

      const pt = (r: number, deg: number): [number, number] => [
        cx + r * Math.cos(deg * DEG2RAD),
        cy + r * Math.sin(deg * DEG2RAD),
      ];

      const segs: string[] = [];
      // Left outer arc a0 -> a1
      if (a1 > a0 + 0.5) {
        segs.push(describeArc(cx, cy, R, a0, a1 - a0));
      } else {
        const [x0, y0] = pt(R, a0);
        segs.push(`M ${fmt(x0)} ${fmt(y0)}`);
      }

      const [x2, y2] = pt(Rstep, a2);
      segs.push(`L ${fmt(x2)} ${fmt(y2)}`);

      if (notchDeg > 1 && notchDeg < stepSweep - 4) {
        const nHalf = notchDeg / 2;
        const Rnotch = Rstep - p.notchDepth;
        const an1 = midDeg - nHalf - 1.8;
        const an2 = midDeg - nHalf;
        const an3 = midDeg + nHalf;
        const an4 = midDeg + nHalf + 1.8;

        // Arc along Rstep from a2 to an1
        const arcLeft = describeArc(cx, cy, Rstep, a2, an1 - a2).replace(/^M [^A]+/, '');
        segs.push(arcLeft);
        const [xn2, yn2] = pt(Rnotch, an2);
        segs.push(`L ${fmt(xn2)} ${fmt(yn2)}`);
        const arcNotch = describeArc(cx, cy, Rnotch, an2, an3 - an2).replace(/^M [^A]+/, '');
        segs.push(arcNotch);
        const [xn4, yn4] = pt(Rstep, an4);
        segs.push(`L ${fmt(xn4)} ${fmt(yn4)}`);
        const arcRight = describeArc(cx, cy, Rstep, an4, a5 - an4).replace(/^M [^A]+/, '');
        segs.push(arcRight);

        if (p.fillNotch) {
          const Rfill = Rstep - p.notchDepth * 0.42;
          scene.path(describeArc(cx, cy, Rfill, an2 + 0.8, an3 - an2 - 1.6), {
            stroke: p.accentColor,
            strokeWidth: Math.max(3, sw * 1.5),
            lineCap: 'butt',
          });
        }
      } else {
        const arcMid = describeArc(cx, cy, Rstep, a2, a5 - a2).replace(/^M [^A]+/, '');
        segs.push(arcMid);
      }

      const [x6, y6] = pt(R, a6);
      segs.push(`L ${fmt(x6)} ${fmt(y6)}`);
      if (a7 > a6 + 0.5) {
        const arcEnd = describeArc(cx, cy, R, a6, a7 - a6).replace(/^M [^A]+/, '');
        segs.push(arcEnd);
      }

      scene.path(segs.join(' '), {
        stroke: p.color,
        strokeWidth: sw,
        lineJoin: 'round',
      });

      if (p.subLine) {
        scene.path(describeArc(cx, cy, R - 18, a0 + 6, sweep - 12), {
          stroke: p.color,
          strokeWidth: Math.max(1, sw * 0.45),
          strokeOpacity: 0.5,
          dashArray: [8, 6],
        });
      }

      if (p.endCapStyle !== 'none') {
        const [sx, sy] = pt(R, a0);
        const [ex, ey] = pt(R, a7);
        drawEndCap(sx, sy, a0 + 90, -1);
        drawEndCap(ex, ey, a7 + 90, 1);
      }
    }

    return scene;
  },
};
