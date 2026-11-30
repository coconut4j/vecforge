import { DEG2RAD, fmt, fourPointStarPath } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const y2kRingGenerator: GeneratorDefinition = {
  id: 'y2kRing',
  name: '星环',
  enName: 'y2kRing',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: 'Y2K 酸性千禧风倾斜椭圆星轨，支持星点自动断口留白、切线四芒星与伴生小卫星',
  params: [
    { key: 'rx', label: '长半轴', type: 'slider', min: 140, max: 460, step: 2 },
    { key: 'ry', label: '短半轴', type: 'slider', min: 30, max: 380, step: 2 },
    { key: 'tilt', label: '倾斜角度', type: 'slider', min: -85, max: 85, step: 1, unit: '°' },
    { key: 'strokeWidth', label: '描边宽度', type: 'slider', min: 1, max: 16, step: 0.5 },
    {
      key: 'lineType',
      label: '线条类型',
      type: 'segmented',
      options: [
        { label: '实线', value: 'solid' },
        { label: '虚线', value: 'dashed' },
        { label: '点线', value: 'dotted' },
      ],
    },
    {
      key: 'dashLen',
      label: '虚线长度',
      type: 'slider',
      min: 3,
      max: 40,
      step: 1,
      visibleWhen: (p) => p.lineType === 'dashed',
    },
    { key: 'doubleRing', label: '双层交错副环', type: 'boolean' },
    { key: 'starCount', label: '四芒星数量', type: 'slider', min: 0, max: 6, step: 1 },
    {
      key: 'starStartAngle',
      label: '星点角度偏移',
      type: 'slider',
      min: 0,
      max: 360,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.starCount > 0,
    },
    {
      key: 'gapAngle',
      label: '星点轨道断开距离',
      type: 'slider',
      min: 0,
      max: 32,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.starCount > 0,
    },
    {
      key: 'starW',
      label: '四芒星宽',
      type: 'slider',
      min: 16,
      max: 150,
      step: 2,
      visibleWhen: (p) => p.starCount > 0,
    },
    {
      key: 'starH',
      label: '四芒星高',
      type: 'slider',
      min: 16,
      max: 180,
      step: 2,
      visibleWhen: (p) => p.starCount > 0,
    },
    {
      key: 'starRotMode',
      label: '星旋转模式',
      type: 'segmented',
      options: [
        { label: '正立垂直', value: 'upright' },
        { label: '轨道切线', value: 'tangent' },
        { label: '手动角度', value: 'manual' },
      ],
      visibleWhen: (p) => p.starCount > 0,
    },
    {
      key: 'starAngle',
      label: '星旋转角度',
      type: 'slider',
      min: -90,
      max: 90,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.starCount > 0 && p.starRotMode === 'manual',
    },
    { key: 'satellites', label: '附属卫星数量', type: 'slider', min: 0, max: 6, step: 1 },
    { key: 'ringColor', label: '轨道颜色', type: 'color' },
    { key: 'starColor', label: '四芒星填充色', type: 'color' },
  ],
  defaultParams: {
    rx: 410,
    ry: 145,
    tilt: -24,
    strokeWidth: 4,
    lineType: 'solid',
    dashLen: 14,
    doubleRing: true,
    starCount: 2,
    starStartAngle: 28,
    gapAngle: 14,
    starW: 72,
    starH: 105,
    starRotMode: 'upright',
    starAngle: 0,
    satellites: 3,
    ringColor: '#f4f4f5',
    starColor: '#ffffff',
  },
  presets: [
    { name: '千禧双子星环', params: { rx: 410, ry: 145, tilt: -24, strokeWidth: 4, doubleRing: true, starCount: 2, starStartAngle: 28, gapAngle: 14, starW: 72, starH: 105, satellites: 3 } },
    { name: '酸性单星疾速轨', params: { rx: 430, ry: 110, tilt: -32, strokeWidth: 6, doubleRing: false, starCount: 1, starStartAngle: 35, gapAngle: 18, starW: 96, starH: 130, starRotMode: 'tangent', satellites: 2 } },
    { name: '虚线行星星系', params: { rx: 380, ry: 210, tilt: 18, strokeWidth: 3, lineType: 'dashed', dashLen: 12, doubleRing: true, starCount: 4, gapAngle: 12, starW: 54, starH: 76, satellites: 4 } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const tiltRad = p.tilt * DEG2RAD;
    const cosT = Math.cos(tiltRad);
    const sinT = Math.sin(tiltRad);

    function ellipsePoint(rx: number, ry: number, deg: number, rotRad: number): [number, number] {
      const a = deg * DEG2RAD;
      const lx = rx * Math.cos(a);
      const ly = ry * Math.sin(a);
      return [
        cx + lx * Math.cos(rotRad) - ly * Math.sin(rotRad),
        cy + lx * Math.sin(rotRad) + ly * Math.cos(rotRad),
      ];
    }

    const starAngles: number[] = [];
    for (let i = 0; i < Math.round(p.starCount); i++) {
      starAngles.push((p.starStartAngle + (360 / p.starCount) * i) % 360);
    }

    // Helper: check if deg is within gapAngle of any star
    const inStarGap = (deg: number) => {
      if (p.gapAngle <= 0 || starAngles.length === 0) return false;
      for (const sa of starAngles) {
        let diff = Math.abs(((deg - sa + 540) % 360) - 180);
        if (diff < p.gapAngle) return true;
      }
      return false;
    };

    // Sample primary ellipse segments skipping star gaps
    const segs: string[] = [];
    let cur: string[] = [];
    const steps = 360;
    for (let s = 0; s <= steps; s++) {
      const deg = (s / steps) * 360;
      if (inStarGap(deg)) {
        if (cur.length > 1) segs.push(cur.join(' '));
        cur = [];
      } else {
        const [px, py] = ellipsePoint(p.rx, p.ry, deg, tiltRad);
        cur.push(`${cur.length === 0 ? 'M' : 'L'} ${fmt(px)} ${fmt(py)}`);
      }
    }
    if (cur.length > 1) segs.push(cur.join(' '));

    let dashArray: number[] | undefined;
    let lineCap: 'butt' | 'round' = 'round';
    if (p.lineType === 'dashed') dashArray = [p.dashLen, p.dashLen * 0.7];
    else if (p.lineType === 'dotted') dashArray = [0.1, p.strokeWidth * 3.2];

    if (p.doubleRing) {
      // Secondary slightly offset companion orbit
      const subPts: string[] = [];
      for (let s = 0; s <= 180; s++) {
        const deg = (s / 180) * 360;
        const [px, py] = ellipsePoint(p.rx * 0.93, p.ry * 1.12, deg, tiltRad + 7 * DEG2RAD);
        subPts.push(`${s === 0 ? 'M' : 'L'} ${fmt(px)} ${fmt(py)}`);
      }
      scene.path(`${subPts.join(' ')} Z`, {
        stroke: p.ringColor,
        strokeWidth: Math.max(1, p.strokeWidth * 0.4),
        strokeOpacity: 0.45,
      });
    }

    for (const d of segs) {
      scene.path(d, {
        stroke: p.ringColor,
        strokeWidth: p.strokeWidth,
        dashArray,
        lineCap,
      });
    }

    // Draw stars
    for (const sa of starAngles) {
      const a = sa * DEG2RAD;
      const lx = p.rx * Math.cos(a);
      const ly = p.ry * Math.sin(a);
      const sx = cx + lx * cosT - ly * sinT;
      const sy = cy + lx * sinT + ly * cosT;

      let rot = 0;
      if (p.starRotMode === 'tangent') {
        const tx = -p.rx * Math.sin(a);
        const ty = p.ry * Math.cos(a);
        const wx = tx * cosT - ty * sinT;
        const wy = tx * sinT + ty * cosT;
        rot = (Math.atan2(wy, wx) * 180) / Math.PI;
      } else if (p.starRotMode === 'manual') {
        rot = p.starAngle;
      }

      scene.path(fourPointStarPath(sx, sy, p.starW / 2, p.starH / 2, 0.16), {
        fill: p.starColor,
        transform: rot ? { rotateDeg: rot, rotateCx: sx, rotateCy: sy } : undefined,
      });
    }

    // Draw small orbiting satellites
    const satCount = Math.round(p.satellites);
    for (let k = 0; k < satCount; k++) {
      const deg = (p.starStartAngle + 95 + k * (360 / Math.max(1, satCount))) % 360;
      const [px, py] = ellipsePoint(p.rx * 1.04, p.ry * 1.04, deg, tiltRad);
      const r = Math.max(4, p.strokeWidth * (k % 2 === 0 ? 2.2 : 1.4));
      if (k % 2 === 0) {
        scene.circle(px, py, r, { fill: p.starColor });
      } else {
        scene.circle(px, py, r * 1.2, { stroke: p.ringColor, strokeWidth: Math.max(1.5, p.strokeWidth * 0.6) });
      }
    }

    return scene;
  },
};
