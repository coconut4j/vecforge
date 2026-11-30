import { Pt } from '../core/curve';
import { clamp, createRng, DEG2RAD, fmt, lerp, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface WarpedCheckerState {
  /** Normalized focal / vanishing / vortex center [0..1, 0..1] */
  focal: Pt;
}

function defaultWarpedState(): WarpedCheckerState {
  return { focal: [0.52, 0.48] };
}

function quadSubpath(p0: Pt, p1: Pt, p2: Pt, p3: Pt): string {
  return `M ${fmt(p0[0])} ${fmt(p0[1])} L ${fmt(p1[0])} ${fmt(p1[1])} L ${fmt(p2[0])} ${fmt(p2[1])} L ${fmt(p3[0])} ${fmt(p3[1])} Z`;
}

export const warpedCheckerGenerator: GeneratorDefinition = {
  id: 'warpedChecker',
  name: '扭曲空间棋盘',
  enName: 'warpedChecker',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description:
    '非平面曲面参数化 UV 映射——生成飘扬赛车波浪旗、旋涡引力扭曲棋盘、一点透视空间走廊与广角鱼眼凸镜网格',
  interactionHint: '直接在画布上点击或拖拽，实时移动透视走廊灭点、旋涡奇点或波浪相位中心',
  customActions: [
    { id: 'recenter', label: '居中空间焦点', variant: 'primary' },
    { id: 'randomFocal', label: '随机偏移透视点' },
  ],
  createInitialInteractiveState: () => defaultWarpedState(),
  onAction(actionId, p) {
    if (actionId === 'recenter') {
      return { interactiveState: { focal: [0.5, 0.5] } };
    }
    if (actionId === 'randomFocal') {
      const rng = createRng((p.seed ?? 77) + Date.now() % 9999);
      return {
        interactiveState: {
          focal: [0.28 + rng() * 0.44, 0.28 + rng() * 0.44],
        },
      };
    }
    return {};
  },
  onRandomize(nextParams, _rawState, rng) {
    return {
      params: nextParams,
      interactiveState: {
        focal: [0.34 + rng() * 0.32, 0.34 + rng() * 0.32],
      },
    };
  },
  onCanvasInteract(ev, p) {
    if (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging)) {
      const W = p._viewW || 1000;
      const H = p._viewH || 1000;
      return {
        focal: [clamp(ev.x / W, 0.12, 0.88), clamp(ev.y / H, 0.12, 0.88)],
      };
    }
    return null;
  },
  params: [
    {
      key: 'warpMode',
      label: '非平面空间扭曲拓扑',
      type: 'segmented',
      options: [
        { label: '飘扬赛车旗', value: 'racingFlag' },
        { label: '旋涡引力场', value: 'vortexTwist' },
        { label: '透视深渊廊', value: 'corridor3d' },
        { label: '鱼眼凸球面', value: 'fisheyeBulge' },
      ],
    },
    {
      key: 'cellStyle',
      label: '棋盘单元构成',
      type: 'segmented',
      options: [
        { label: '经典棋盘格', value: 'checker' },
        { label: '棋盘+线框混排', value: 'cyberHybrid' },
        { label: '纯空间透视网', value: 'wireOnly' },
      ],
    },
    { key: 'gridCols', label: '横向细分阶数', type: 'slider', min: 6, max: 28, step: 2 },
    { key: 'gridRows', label: '纵向/深度阶数', type: 'slider', min: 6, max: 24, step: 2 },
    { key: 'warpStrength', label: '空间扭曲张力', type: 'slider', min: 10, max: 100, step: 5, unit: '%' },
    { key: 'fieldScale', label: '版面覆盖尺寸', type: 'slider', min: 55, max: 115, step: 5, unit: '%' },
    { key: 'rotateAngle', label: '整体构图倾角', type: 'slider', min: -45, max: 45, step: 1, unit: '°' },
    { key: 'surfaceShading', label: '曲面起伏明暗光影', type: 'boolean', randomTrueProb: 0.78 },
    { key: 'edgeDropout', label: '边缘碎裂消散感', type: 'slider', min: 0, max: 75, step: 5, unit: '%' },
    { key: 'primaryColor', label: '主棋盘色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '偶格撞色 (留透可选)', type: 'color', colorRole: 'secondary' },
    { key: 'fillEvenCells', label: '填充偶格底色 (关则镂空透明)', type: 'boolean', randomTrueProb: 0.35 },
    { key: 'accentColor', label: '高光点缀格 / 线框色', type: 'color', colorRole: 'accent' },
    { key: 'seed', label: '碎裂点缀随机种子', type: 'seed' },
  ],
  defaultParams: {
    warpMode: 'racingFlag',
    cellStyle: 'cyberHybrid',
    gridCols: 16,
    gridRows: 10,
    warpStrength: 65,
    fieldScale: 84,
    rotateAngle: -8,
    surfaceShading: true,
    edgeDropout: 20,
    primaryColor: '#18181b',
    secondaryColor: '#ffffff',
    fillEvenCells: true,
    accentColor: '#ea580c',
    seed: 901,
  },
  presets: [
    {
      name: '痛车飘扬赛车方格旗 (带曲面光影)',
      params: {
        warpMode: 'racingFlag',
        cellStyle: 'cyberHybrid',
        gridCols: 16,
        gridRows: 10,
        warpStrength: 65,
        fieldScale: 84,
        rotateAngle: -8,
        surfaceShading: true,
        edgeDropout: 20,
        primaryColor: '#18181b',
        secondaryColor: '#ffffff',
        fillEvenCells: true,
        accentColor: '#ea580c',
      },
    },
    {
      name: 'Y2K 酸性旋涡引力透明棋盘',
      params: {
        warpMode: 'vortexTwist',
        cellStyle: 'checker',
        gridCols: 18,
        gridRows: 12,
        warpStrength: 75,
        fieldScale: 88,
        rotateAngle: 0,
        surfaceShading: true,
        edgeDropout: 25,
        primaryColor: '#ec4899',
        secondaryColor: '#fde047',
        fillEvenCells: false,
        accentColor: '#38bdf8',
      },
    },
    {
      name: '一点透视赛博空间走廊 (中心留空垫立绘)',
      params: {
        warpMode: 'corridor3d',
        cellStyle: 'cyberHybrid',
        gridCols: 16,
        gridRows: 10,
        warpStrength: 70,
        fieldScale: 96,
        rotateAngle: 0,
        surfaceShading: true,
        edgeDropout: 10,
        primaryColor: '#6366f1',
        secondaryColor: '#09090b',
        fillEvenCells: false,
        accentColor: '#22d3ee',
      },
    },
    {
      name: '超广角鱼眼凸镜欧普格',
      params: {
        warpMode: 'fisheyeBulge',
        cellStyle: 'checker',
        gridCols: 14,
        gridRows: 14,
        warpStrength: 80,
        fieldScale: 82,
        rotateAngle: 12,
        surfaceShading: true,
        edgeDropout: 15,
        primaryColor: '#f43f5e',
        secondaryColor: '#fff1f2',
        fillEvenCells: true,
        accentColor: '#facc15',
      },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultWarpedState()) as WarpedCheckerState;
    const fx = (state.focal?.[0] ?? 0.5) * W;
    const fy = (state.focal?.[1] ?? 0.5) * H;
    const cx = W * 0.5;
    const cy = H * 0.5;

    const cols = clamp(Math.round(p.gridCols ?? 16), 4, 32);
    const rows = clamp(Math.round(p.gridRows ?? 10), 4, 28);
    const strength = clamp((p.warpStrength ?? 65) / 100, 0.05, 1.2);
    const scaleMul = (p.fieldScale ?? 84) / 100;
    const dropout = clamp((p.edgeDropout ?? 20) / 100, 0, 0.85);
    const rotRad = (p.rotateAngle ?? 0) * DEG2RAD;
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);
    const rng = createRng(p.seed ?? 901);

    const rotPt = (x: number, y: number): Pt => {
      const dx = x - cx;
      const dy = y - cy;
      return [cx + dx * cosR - dy * sinR, cy + dx * sinR + dy * cosR];
    };

    if (p.warpMode === 'corridor3d') {
      // True 1-Point Perspective 3D Tunnel / Polar Corridor converging toward (fx, fy)!
      const maxR = Math.hypot(W, H) * 0.56 * scaleMul;
      const innerHoleR = Math.min(W, H) * (0.11 + (1 - strength * 0.45) * 0.12);
      const wireSegs: string[] = [];
      const shadeBuckets: [string[], string[], string[]] = [[], [], []];
      const evenBucket: string[] = [];
      const accentBucket: string[] = [];

      // Rectangular outer frame rays mapped around perimeter so it looks like a real 4-wall room corridor!
      const perimPts: Pt[] = [];
      const nPerim = cols;
      for (let i = 0; i < nPerim; i++) {
        const ang = (i / nPerim) * Math.PI * 2 - Math.PI * 0.75;
        // Project ray onto square box [-1, 1]^2 for crisp architectural corridor corners!
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const m = Math.max(Math.abs(ca), Math.abs(sa));
        const bx = (ca / m) * W * 0.48 * scaleMul;
        const by = (sa / m) * H * 0.48 * scaleMul;
        perimPts.push(rotPt(cx + bx, cy + by));
      }

      for (let d = 0; d < rows; d++) {
        // Exponential perspective depth spacing (smaller near vanishing point, larger near viewer!)
        const t0 = Math.pow(d / rows, 1.75 + strength * 0.9);
        const t1 = Math.pow((d + 1) / rows, 1.75 + strength * 0.9);
        const rFrac0 = lerp(innerHoleR / maxR, 1, t0);
        const rFrac1 = lerp(innerHoleR / maxR, 1, t1);

        for (let i = 0; i < nPerim; i++) {
          const iNext = (i + 1) % nPerim;
          const edgeDist = d / rows;
          if (dropout > 0 && edgeDist > 0.65 && rng() < dropout * (edgeDist - 0.45) * 1.6) {
            continue;
          }

          const outerA = perimPts[i];
          const outerB = perimPts[iNext];

          const q0: Pt = [lerp(fx, outerA[0], rFrac0), lerp(fy, outerA[1], rFrac0)];
          const q1: Pt = [lerp(fx, outerB[0], rFrac0), lerp(fy, outerB[1], rFrac0)];
          const q2: Pt = [lerp(fx, outerB[0], rFrac1), lerp(fy, outerB[1], rFrac1)];
          const q3: Pt = [lerp(fx, outerA[0], rFrac1), lerp(fy, outerA[1], rFrac1)];

          const subD = quadSubpath(q0, q1, q2, q3);
          const isOdd = (d + i) % 2 === 0;

          if (p.cellStyle === 'wireOnly') {
            wireSegs.push(subD);
          } else if (isOdd) {
            if (p.cellStyle === 'cyberHybrid' && rng() < 0.14) {
              accentBucket.push(subD);
            } else {
              const tier = d < rows * 0.33 ? 0 : d < rows * 0.68 ? 1 : 2;
              shadeBuckets[tier].push(subD);
            }
          } else {
            if (p.fillEvenCells) evenBucket.push(subD);
            if (p.cellStyle === 'cyberHybrid') wireSegs.push(subD);
          }
        }
      }

      if (evenBucket.length > 0) {
        scene.path(evenBucket.join(' '), { fill: p.secondaryColor || '#ffffff', fillOpacity: 0.9 });
      }
      const depthColors = p.surfaceShading
        ? [
            lerpColor(p.primaryColor, '#000000', 0.42),
            p.primaryColor,
            lerpColor(p.primaryColor, '#ffffff', 0.14),
          ]
        : [p.primaryColor, p.primaryColor, p.primaryColor];
      const depthAlphas = [0.68, 0.88, 1.0];
      for (let k = 0; k < 3; k++) {
        if (shadeBuckets[k].length > 0) {
          scene.path(shadeBuckets[k].join(' '), {
            fill: depthColors[k],
            fillOpacity: depthAlphas[k],
          });
        }
      }
      if (accentBucket.length > 0) {
        scene.path(accentBucket.join(' '), { fill: p.accentColor || '#22d3ee' });
      }
      if (wireSegs.length > 0) {
        scene.path(wireSegs.join(' '), {
          fill: 'none',
          stroke: p.accentColor || '#22d3ee',
          strokeWidth: 1.4,
          strokeOpacity: 0.58,
        });
      }
      return scene;
    }

    // Planar -> Non-Planar Parametric Surface Map S(u, v) for racingFlag, vortexTwist, fisheyeBulge!
    const spanW = W * 0.78 * scaleMul;
    const spanH = (p.warpMode === 'racingFlag' ? H * 0.54 : H * 0.76) * scaleMul;
    const phaseShift = ((fx - cx) / W) * Math.PI * 3;
    const ampShift = ((fy - cy) / H) * 0.6;

    const evalSurface = (u: number, v: number): { pt: Pt; shade: number } => {
      // u, v in [0..1]
      const su = u - 0.5;
      const sv = v - 0.5;
      let x = cx + su * spanW;
      let y = cy + sv * spanH;
      let shade = 0.5;

      if (p.warpMode === 'racingFlag') {
        const wave1 = Math.sin(u * Math.PI * 2.4 + v * 1.3 + phaseShift);
        const wave2 = Math.cos(v * Math.PI * 1.8 - u * 1.1);
        const dispY = (wave1 * 68 + wave2 * 24) * strength * (0.45 + u * 0.75);
        const dispX = Math.cos(u * Math.PI * 2.4 + phaseShift) * 22 * strength;
        // Perspective flutter pinch along length
        const pinch = 1 + (wave1 * 0.14 + ampShift * 0.2) * strength;
        x = cx + su * spanW + dispX;
        y = cy + sv * spanH * pinch + dispY;
        // Slope derivative approximates surface normal lighting!
        shade = clamp(0.5 + 0.45 * Math.cos(u * Math.PI * 2.4 + v * 1.3 + phaseShift), 0, 1);
      } else if (p.warpMode === 'vortexTwist') {
        const dx = x - fx;
        const dy = y - fy;
        const r = Math.hypot(dx, dy);
        const maxRadius = Math.hypot(spanW, spanH) * 0.58;
        const normR = clamp(r / maxRadius, 0, 1.4);
        const twistAngle = (1 - Math.min(1, normR)) * strength * 4.2;
        const pinchScale = Math.pow(Math.max(0.06, normR), 0.28 * strength);
        const ang = Math.atan2(dy, dx) + twistAngle;
        x = fx + Math.cos(ang) * r * pinchScale;
        y = fy + Math.sin(ang) * r * pinchScale;
        shade = clamp(0.25 + normR * 0.75, 0, 1);
      } else {
        // 'fisheyeBulge' spherical lens distortion anchored at (fx, fy)
        const dx = x - fx;
        const dy = y - fy;
        const r = Math.hypot(dx, dy);
        const lensR = Math.min(spanW, spanH) * 0.58;
        if (r < lensR && r > 0.001) {
          const nr = r / lensR;
          const bulged = Math.pow(nr, 1 - strength * 0.58);
          const ratio = (bulged * lensR) / r;
          x = fx + dx * ratio;
          y = fy + dy * ratio;
          shade = clamp(1 - nr * 0.65, 0, 1);
        } else {
          shade = 0.25;
        }
      }

      return { pt: rotPt(x, y), shade };
    };

    // Precompute vertex mesh (cols + 1) x (rows + 1)
    const meshPts: Pt[][] = [];
    const meshShade: number[][] = [];
    for (let r = 0; r <= rows; r++) {
      const pRow: Pt[] = [];
      const sRow: number[] = [];
      for (let c = 0; c <= cols; c++) {
        const res = evalSurface(c / cols, r / rows);
        pRow.push(res.pt);
        sRow.push(res.shade);
      }
      meshPts.push(pRow);
      meshShade.push(sRow);
    }

    const shadeTiers: [string[], string[], string[]] = [[], [], []];
    const evenQuads: string[] = [];
    const accentQuads: string[] = [];
    const wireQuads: string[] = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const edgeMetric = Math.max(
          Math.abs((c + 0.5) / cols - 0.5) * 2,
          Math.abs((r + 0.5) / rows - 0.5) * 2
        );
        if (dropout > 0 && edgeMetric > 0.55 && rng() < dropout * (edgeMetric - 0.45) * 1.8) {
          continue;
        }

        const p0 = meshPts[r][c];
        const p1 = meshPts[r][c + 1];
        const p2 = meshPts[r + 1][c + 1];
        const p3 = meshPts[r + 1][c];
        const qD = quadSubpath(p0, p1, p2, p3);
        const avgShade =
          (meshShade[r][c] + meshShade[r][c + 1] + meshShade[r + 1][c + 1] + meshShade[r + 1][c]) *
          0.25;

        if (p.cellStyle === 'wireOnly') {
          wireQuads.push(qD);
          continue;
        }

        const isOdd = (r + c) % 2 === 0;
        if (isOdd) {
          if (p.cellStyle === 'cyberHybrid' && rng() < 0.11) {
            accentQuads.push(qD);
          } else {
            const tier = avgShade < 0.38 ? 0 : avgShade < 0.66 ? 1 : 2;
            shadeTiers[tier].push(qD);
          }
        } else {
          if (p.fillEvenCells) evenQuads.push(qD);
          if (p.cellStyle === 'cyberHybrid' && rng() < 0.45) {
            wireQuads.push(qD);
          }
        }
      }
    }

    if (evenQuads.length > 0) {
      scene.path(evenQuads.join(' '), {
        fill: p.secondaryColor || '#ffffff',
        fillOpacity: 0.94,
      });
    }

    const tierFills = p.surfaceShading
      ? [
          lerpColor(p.primaryColor, '#000000', 0.34),
          p.primaryColor,
          lerpColor(p.primaryColor, '#ffffff', 0.22),
        ]
      : [p.primaryColor, p.primaryColor, p.primaryColor];

    for (let t = 0; t < 3; t++) {
      if (shadeTiers[t].length > 0) {
        scene.path(shadeTiers[t].join(' '), {
          fill: tierFills[t],
        });
      }
    }

    if (accentQuads.length > 0) {
      scene.path(accentQuads.join(' '), {
        fill: p.accentColor || '#ea580c',
      });
    }

    if (wireQuads.length > 0) {
      scene.path(wireQuads.join(' '), {
        fill: 'none',
        stroke: p.accentColor || '#ea580c',
        strokeWidth: 1.5,
        strokeOpacity: 0.65,
      });
    }

    return scene;
  },
};
