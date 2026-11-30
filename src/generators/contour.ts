import { createNoise2D, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Stitch unordered Marching Squares line segments into continuous smooth vector polylines
 */
function stitchSegments(segments: Segment[]): [number, number][][] {
  const keyOf = (x: number, y: number) => `${Math.round(x * 10)},${Math.round(y * 10)}`;
  const adj = new Map<string, { idx: number; end: 0 | 1 }[]>();

  segments.forEach((seg, idx) => {
    const k1 = keyOf(seg.x1, seg.y1);
    const k2 = keyOf(seg.x2, seg.y2);
    if (!adj.has(k1)) adj.set(k1, []);
    if (!adj.has(k2)) adj.set(k2, []);
    adj.get(k1)!.push({ idx, end: 0 });
    adj.get(k2)!.push({ idx, end: 1 });
  });

  const visited = new Uint8Array(segments.length);
  const chains: [number, number][][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const s = segments[i];
    const pts: [number, number][] = [
      [s.x1, s.y1],
      [s.x2, s.y2],
    ];

    // Extend forward
    let growing = true;
    while (growing) {
      growing = false;
      const tail = pts[pts.length - 1];
      const candidates = adj.get(keyOf(tail[0], tail[1])) || [];
      for (const cand of candidates) {
        if (visited[cand.idx]) continue;
        visited[cand.idx] = 1;
        const seg = segments[cand.idx];
        pts.push(cand.end === 0 ? [seg.x2, seg.y2] : [seg.x1, seg.y1]);
        growing = true;
        break;
      }
    }

    // Extend backward
    growing = true;
    while (growing) {
      growing = false;
      const head = pts[0];
      const candidates = adj.get(keyOf(head[0], head[1])) || [];
      for (const cand of candidates) {
        if (visited[cand.idx]) continue;
        visited[cand.idx] = 1;
        const seg = segments[cand.idx];
        pts.unshift(cand.end === 0 ? [seg.x2, seg.y2] : [seg.x1, seg.y1]);
        growing = true;
        break;
      }
    }

    if (pts.length >= 2) chains.push(pts);
  }

  return chains;
}

export const contourGenerator: GeneratorDefinition = {
  id: 'contour',
  name: '等高线',
  enName: 'contour',
  category: 'organic',
  categoryLabel: '有机噪声',
  description: '基于 2D 分形噪声与 Marching Squares 连续路径缝合的矢量地形等高线生成器',
  params: [
    { key: 'levels', label: '等高线层数', type: 'slider', min: 4, max: 28, step: 1 },
    { key: 'scale', label: '地形缩放频率', type: 'slider', min: 1.0, max: 7.5, step: 0.1 },
    { key: 'octaves', label: '倍频复杂度', type: 'slider', min: 1, max: 6, step: 1 },
    { key: 'roughness', label: '细节粗糙度', type: 'slider', min: 0.2, max: 0.85, step: 0.01 },
    { key: 'resolution', label: '网格采样精度', type: 'slider', min: 36, max: 96, step: 4 },
    { key: 'majorEvery', label: '分段主线加粗间隔', type: 'slider', min: 0, max: 8, step: 1 },
    { key: 'strokeWidth', label: '基础线宽', type: 'slider', min: 0.5, max: 5, step: 0.1 },
    {
      key: 'lineType',
      label: '线条类型',
      type: 'segmented',
      options: [
        { label: '实线', value: 'solid' },
        { label: '虚线', value: 'dashed' },
      ],
    },
    {
      key: 'dashLen',
      label: '虚线段长度',
      type: 'slider',
      min: 4,
      max: 32,
      step: 1,
      visibleWhen: (p) => p.lineType === 'dashed',
    },
    { key: 'clipCircle', label: '圆形区域显示', type: 'boolean' },
    { key: 'seed', label: '随机地图种子', type: 'seed' },
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '单色', value: 'solid' },
        { label: '海拔渐变', value: 'elevation' },
      ],
    },
    { key: 'color', label: '等高线颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '高海拔渐变色',
      type: 'color',
      visibleWhen: (p) => p.colorMode === 'elevation',
    },
  ],
  defaultParams: {
    levels: 14,
    scale: 2.6,
    octaves: 4,
    roughness: 0.45,
    resolution: 68,
    majorEvery: 4,
    strokeWidth: 1.6,
    lineType: 'solid',
    dashLen: 10,
    clipCircle: false,
    seed: 7355,
    colorMode: 'elevation',
    color: '#a1a1aa',
    colorEnd: '#ffffff',
  },
  presets: [
    { name: '机能测绘地形图', params: { levels: 14, scale: 2.6, octaves: 4, roughness: 0.45, majorEvery: 4, clipCircle: false, colorMode: 'elevation', color: '#71717a', colorEnd: '#ffffff' } },
    { name: '圆形雷达地貌仪', params: { levels: 16, scale: 3.1, octaves: 3, roughness: 0.4, majorEvery: 5, clipCircle: true, colorMode: 'elevation', color: '#38bdf8', colorEnd: '#f4f4f5' } },
    { name: '流淌有机丝绸纹', params: { levels: 18, scale: 1.6, octaves: 2, roughness: 0.35, majorEvery: 0, clipCircle: false, colorMode: 'solid', color: '#f4f4f5' } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const margin = 60;
    const size = 1000 - margin * 2;

    if (p.clipCircle) {
      const r = 420;
      scene.setClipPath(`M 80 500 A ${r} ${r} 0 1 0 920 500 A ${r} ${r} 0 1 0 80 500 Z`);
      scene.circle(500, 500, r, { stroke: p.colorEnd || p.color, strokeWidth: p.strokeWidth * 1.3, strokeOpacity: 0.55 });
    } else {
      scene.setClipPath(`M ${margin} ${margin} H ${1000 - margin} V ${1000 - margin} H ${margin} Z`);
    }

    const res = Math.max(24, Math.round(p.resolution));
    const { fbm } = createNoise2D(p.seed || 7355);
    const grid = new Float32Array((res + 1) * (res + 1));

    let minV = Infinity;
    let maxV = -Infinity;
    for (let j = 0; j <= res; j++) {
      for (let i = 0; i <= res; i++) {
        const nx = (i / res) * p.scale;
        const ny = (j / res) * p.scale;
        const v = fbm(nx, ny, p.octaves, p.roughness);
        grid[j * (res + 1) + i] = v;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }

    const range = Math.max(0.001, maxV - minV);
    const levels = Math.max(2, Math.round(p.levels));
    const cellPx = size / res;

    const interp = (v1: number, v2: number, iso: number) => {
      const denom = v2 - v1;
      if (Math.abs(denom) < 1e-6) return 0.5;
      return Math.max(0, Math.min(1, (iso - v1) / denom));
    };

    for (let lv = 1; lv <= levels; lv++) {
      const t = lv / (levels + 1);
      const iso = minV + range * t;
      const segs: Segment[] = [];

      for (let j = 0; j < res; j++) {
        const y0 = margin + j * cellPx;
        const y1 = y0 + cellPx;
        for (let i = 0; i < res; i++) {
          const x0 = margin + i * cellPx;
          const x1 = x0 + cellPx;

          const tl = grid[j * (res + 1) + i];
          const tr = grid[j * (res + 1) + i + 1];
          const br = grid[(j + 1) * (res + 1) + i + 1];
          const bl = grid[(j + 1) * (res + 1) + i];

          const idx =
            (tl >= iso ? 8 : 0) |
            (tr >= iso ? 4 : 0) |
            (br >= iso ? 2 : 0) |
            (bl >= iso ? 1 : 0);
          if (idx === 0 || idx === 15) continue;

          const top: [number, number] = [x0 + interp(tl, tr, iso) * cellPx, y0];
          const right: [number, number] = [x1, y0 + interp(tr, br, iso) * cellPx];
          const bottom: [number, number] = [x0 + interp(bl, br, iso) * cellPx, y1];
          const left: [number, number] = [x0, y0 + interp(tl, bl, iso) * cellPx];

          const addSeg = (a: [number, number], b: [number, number]) => {
            segs.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
          };

          switch (idx) {
            case 1:
            case 14:
              addSeg(left, bottom);
              break;
            case 2:
            case 13:
              addSeg(bottom, right);
              break;
            case 3:
            case 12:
              addSeg(left, right);
              break;
            case 4:
            case 11:
              addSeg(top, right);
              break;
            case 5:
              addSeg(left, top);
              addSeg(bottom, right);
              break;
            case 6:
            case 9:
              addSeg(top, bottom);
              break;
            case 7:
            case 8:
              addSeg(left, top);
              break;
            case 10:
              addSeg(top, right);
              addSeg(left, bottom);
              break;
          }
        }
      }

      const chains = stitchSegments(segs);
      if (chains.length === 0) continue;

      const isMajor = p.majorEvery > 0 && lv % Math.round(p.majorEvery) === 0;
      const stroke =
        p.colorMode === 'elevation' ? lerpColor(p.color, p.colorEnd, t) : p.color;
      const d = chains
        .map((pts) =>
          pts.map((pt, k) => `${k === 0 ? 'M' : 'L'} ${fmt(pt[0], 1)} ${fmt(pt[1], 1)}`).join(' ')
        )
        .join(' ');

      scene.path(d, {
        stroke,
        strokeWidth: isMajor ? p.strokeWidth * 1.9 : p.strokeWidth,
        strokeOpacity: isMajor ? 1 : 0.72,
        dashArray: p.lineType === 'dashed' ? [p.dashLen, p.dashLen * 0.75] : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      });
    }

    return scene;
  },
};
