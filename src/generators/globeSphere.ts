import { DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const globeSphereGenerator: GeneratorDefinition = {
  id: 'globeSphere',
  name: '经纬球',
  enName: 'globeSphere',
  category: 'geometric',
  categoryLabel: '几何与曲线',
  description: '三维正交投影经纬线球体，支持俯仰/偏航/倾斜视角与背面虚线消隐',
  params: [
    { key: 'radius', label: '球体半径', type: 'slider', min: 100, max: 450, step: 2 },
    { key: 'meridians', label: '经线数量', type: 'slider', min: 2, max: 32, step: 1 },
    { key: 'parallels', label: '纬线数量', type: 'slider', min: 1, max: 21, step: 1 },
    { key: 'pitch', label: '纬线视角偏移', type: 'slider', min: -85, max: 85, step: 1, unit: '°' },
    { key: 'yaw', label: '经线旋转角度', type: 'slider', min: 0, max: 180, step: 1, unit: '°' },
    { key: 'roll', label: '球体轴倾角', type: 'slider', min: -90, max: 90, step: 1, unit: '°' },
    {
      key: 'backMode',
      label: '背面线条显示',
      type: 'segmented',
      options: [
        { label: '完整透视', value: 'full' },
        { label: '半透明', value: 'faint' },
        { label: '虚线', value: 'dashed' },
        { label: '隐藏', value: 'hidden' },
      ],
    },
    { key: 'showOutline', label: '显示外轮廓圆', type: 'boolean' },
    { key: 'strokeWidth', label: '线条粗细', type: 'slider', min: 0.5, max: 10, step: 0.2 },
    { key: 'color', label: '线条颜色', type: 'color' },
  ],
  defaultParams: {
    radius: 370,
    meridians: 12,
    parallels: 9,
    pitch: 24,
    yaw: 18,
    roll: -16,
    backMode: 'faint',
    showOutline: true,
    strokeWidth: 2,
    color: '#f4f4f5',
  },
  presets: [
    { name: '经典半隐经纬球', params: { radius: 370, meridians: 12, parallels: 9, pitch: 24, yaw: 18, roll: -16, backMode: 'faint' } },
    { name: '极地俯视网格', params: { radius: 380, meridians: 18, parallels: 11, pitch: 68, yaw: 0, roll: 0, backMode: 'dashed' } },
    { name: '线框全透视球', params: { radius: 360, meridians: 10, parallels: 7, pitch: -20, yaw: 32, roll: 22, backMode: 'full' } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const R = p.radius;

    const pitch = p.pitch * DEG2RAD;
    const yaw = p.yaw * DEG2RAD;
    const roll = p.roll * DEG2RAD;

    const cosP = Math.cos(pitch);
    const sinP = Math.sin(pitch);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);

    // Project 3D unit sphere point (x, y, z) -> (sx, sy, depthZ)
    function project(ux: number, uy: number, uz: number): [number, number, number] {
      // Rotate around Y (yaw)
      const x1 = ux * cosY + uz * sinY;
      const y1 = uy;
      const z1 = -ux * sinY + uz * cosY;

      // Rotate around X (pitch)
      const x2 = x1;
      const y2 = y1 * cosP - z1 * sinP;
      const z2 = y1 * sinP + z1 * cosP;

      // Rotate around Z (roll)
      const x3 = x2 * cosR - y2 * sinR;
      const y3 = x2 * sinR + y2 * cosR;

      return [cx + x3 * R, cy + y3 * R, z2];
    }

    const frontPaths: string[] = [];
    const backPaths: string[] = [];

    function traceCurve(sampleFn: (t: number) => [number, number, number], steps = 120) {
      let curFront: string[] = [];
      let curBack: string[] = [];

      for (let i = 0; i <= steps; i++) {
        const [ux, uy, uz] = sampleFn(i / steps);
        const [sx, sy, sz] = project(ux, uy, uz);
        if (p.backMode === 'full') {
          curFront.push(`${curFront.length === 0 ? 'M' : 'L'} ${fmt(sx)} ${fmt(sy)}`);
        } else if (sz >= 0) {
          if (curBack.length > 1) backPaths.push(curBack.join(' '));
          curBack = [];
          curFront.push(`${curFront.length === 0 ? 'M' : 'L'} ${fmt(sx)} ${fmt(sy)}`);
        } else {
          if (curFront.length > 1) frontPaths.push(curFront.join(' '));
          curFront = [];
          curBack.push(`${curBack.length === 0 ? 'M' : 'L'} ${fmt(sx)} ${fmt(sy)}`);
        }
      }
      if (curFront.length > 1) frontPaths.push(curFront.join(' '));
      if (curBack.length > 1) backPaths.push(curBack.join(' '));
    }

    // Meridians (great circles passing through poles)
    const mCount = Math.max(1, Math.round(p.meridians));
    for (let m = 0; m < mCount; m++) {
      const phi = (m / mCount) * Math.PI;
      const cPhi = Math.cos(phi);
      const sPhi = Math.sin(phi);
      traceCurve((t) => {
        const theta = t * Math.PI * 2;
        const sTheta = Math.sin(theta);
        return [sTheta * cPhi, Math.cos(theta), sTheta * sPhi];
      });
    }

    // Parallels (latitude rings)
    const pCount = Math.max(1, Math.round(p.parallels));
    for (let k = 1; k <= pCount; k++) {
      const v = k / (pCount + 1);
      const lat = (v - 0.5) * Math.PI;
      const y = Math.sin(lat);
      const ringR = Math.cos(lat);
      traceCurve((t) => {
        const lon = t * Math.PI * 2;
        return [ringR * Math.cos(lon), y, ringR * Math.sin(lon)];
      });
    }

    if (p.backMode !== 'hidden' && backPaths.length > 0) {
      scene.path(backPaths.join(' '), {
        stroke: p.color,
        strokeWidth: p.strokeWidth * 0.85,
        strokeOpacity: p.backMode === 'faint' ? 0.25 : 0.45,
        dashArray: p.backMode === 'dashed' ? [6, 6] : undefined,
        lineCap: 'round',
      });
    }

    if (frontPaths.length > 0) {
      scene.path(frontPaths.join(' '), {
        stroke: p.color,
        strokeWidth: p.strokeWidth,
        lineCap: 'round',
        lineJoin: 'round',
      });
    }

    if (p.showOutline) {
      scene.circle(cx, cy, R, {
        stroke: p.color,
        strokeWidth: p.strokeWidth * 1.25,
      });
    }

    return scene;
  },
};
