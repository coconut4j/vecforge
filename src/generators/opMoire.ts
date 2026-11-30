import { Pt } from '../core/curve';
import { clamp, DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface MoireState {
  /** Normalized secondary interference center [0..1, 0..1] */
  poleB: Pt;
}

function defaultMoireState(): MoireState {
  return { poleB: [0.555, 0.475] };
}

export const opMoireGenerator: GeneratorDefinition = {
  id: 'opMoire',
  name: '欧普莫尔波纹',
  enName: 'opMoire',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description:
    '双极几何场光学干涉——两组精密矢量波束通过亚像素偏心、波长微差与交叉相位，涌现迷幻欧普艺术莫尔干涉花纹',
  interactionHint: '直接在画布上轻轻拖拽鼠标，实时移动第二干涉场中心，感受光学莫尔波纹在眼前流动',
  customActions: [
    { id: 'microOffset', label: '黄金微偏心 (最强莫尔)', variant: 'primary' },
    { id: 'wideSplit', label: '双极宽距干涉' },
    { id: 'alignCenter', label: '双场同心对齐' },
  ],
  createInitialInteractiveState: () => defaultMoireState(),
  onAction(actionId) {
    if (actionId === 'microOffset') {
      return { interactiveState: { poleB: [0.548, 0.478] } };
    }
    if (actionId === 'wideSplit') {
      return { interactiveState: { poleB: [0.64, 0.42] } };
    }
    if (actionId === 'alignCenter') {
      return { interactiveState: { poleB: [0.5, 0.5] } };
    }
    return {};
  },
  onRandomize(nextParams, _rawState, rng) {
    const angle = rng() * Math.PI * 2;
    const dist = 0.035 + rng() * 0.11;
    return {
      params: nextParams,
      interactiveState: {
        poleB: [0.5 + Math.cos(angle) * dist, 0.5 + Math.sin(angle) * dist],
      },
    };
  },
  onCanvasInteract(ev, p) {
    if (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging)) {
      const W = p._viewW || 1000;
      const H = p._viewH || 1000;
      return {
        poleB: [clamp(ev.x / W, 0.1, 0.9), clamp(ev.y / H, 0.1, 0.9)],
      };
    }
    return null;
  },
  params: [
    {
      key: 'moireMode',
      label: '双场光学干涉拓扑',
      type: 'segmented',
      options: [
        { label: '偏心同心环', value: 'eccentricRings' },
        { label: '双极放射扇', value: 'radialBurst' },
        { label: '交叉正弦网', value: 'sineWaveMesh' },
        { label: '反向双螺旋', value: 'dualSpiral' },
      ],
    },
    { key: 'lineDensity', label: '波束精密度 (条数)', type: 'slider', min: 18, max: 96, step: 2 },
    { key: 'strokeWidth', label: '干涉线宽', type: 'slider', min: 1, max: 8, step: 0.5 },
    { key: 'freqDelta', label: '双场频率/夹角微差', type: 'slider', min: 0, max: 35, step: 1 },
    { key: 'fieldRadius', label: '干涉场范围', type: 'slider', min: 45, max: 110, step: 5, unit: '%' },
    { key: 'clipFrame', label: '外框裁切造型', type: 'segmented', options: [
      { label: '自由无框', value: 'none' },
      { label: '正圆徽章', value: 'circle' },
      { label: '机能方框', value: 'rect' },
    ]},
    { key: 'showPoleGuide', label: '显示干涉极点准星 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '第一波场色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '第二干涉波场色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '边框 / 中心核高光色', type: 'color', colorRole: 'accent' },
  ],
  defaultParams: {
    moireMode: 'eccentricRings',
    lineDensity: 54,
    strokeWidth: 3,
    freqDelta: 8,
    fieldRadius: 82,
    clipFrame: 'circle',
    showPoleGuide: true,
    primaryColor: '#38bdf8',
    secondaryColor: '#f43f5e',
    accentColor: '#facc15',
  },
  presets: [
    {
      name: '红蓝双色幻视莫尔光环徽章',
      params: {
        moireMode: 'eccentricRings',
        lineDensity: 56,
        strokeWidth: 3,
        freqDelta: 8,
        fieldRadius: 82,
        clipFrame: 'circle',
        primaryColor: '#38bdf8',
        secondaryColor: '#f43f5e',
        accentColor: '#facc15',
      },
      interactiveState: { poleB: [0.548, 0.478] },
    },
    {
      name: '黑白极简欧普艺术放射电弧',
      params: {
        moireMode: 'radialBurst',
        lineDensity: 78,
        strokeWidth: 2.5,
        freqDelta: 6,
        fieldRadius: 88,
        clipFrame: 'rect',
        primaryColor: '#ffffff',
        secondaryColor: '#e4e4e7',
        accentColor: '#f97316',
      },
      interactiveState: { poleB: [0.56, 0.46] },
    },
    {
      name: '千禧赛博丝绸水波正弦干涉网',
      params: {
        moireMode: 'sineWaveMesh',
        lineDensity: 52,
        strokeWidth: 2.2,
        freqDelta: 12,
        fieldRadius: 86,
        clipFrame: 'rect',
        primaryColor: '#a855f7',
        secondaryColor: '#22d3ee',
        accentColor: '#fde047',
      },
      interactiveState: { poleB: [0.54, 0.53] },
    },
    {
      name: '催眠双旋涡反向螺旋干涉场',
      params: {
        moireMode: 'dualSpiral',
        lineDensity: 28,
        strokeWidth: 3.2,
        freqDelta: 10,
        fieldRadius: 84,
        clipFrame: 'circle',
        primaryColor: '#facc15',
        secondaryColor: '#ea580c',
        accentColor: '#ffffff',
      },
      interactiveState: { poleB: [0.53, 0.48] },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultMoireState()) as MoireState;

    const ax = W * 0.5;
    const ay = H * 0.5;
    const bx = (state.poleB?.[0] ?? 0.55) * W;
    const by = (state.poleB?.[1] ?? 0.475) * H;

    const count = clamp(Math.round(p.lineDensity ?? 54), 12, 120);
    const sw = p.strokeWidth ?? 3;
    const delta = p.freqDelta ?? 8;
    const maxR = Math.min(W, H) * 0.5 * ((p.fieldRadius ?? 82) / 100);

    let clipId: string | undefined;
    if (p.clipFrame === 'circle') {
      const cPath = `M ${fmt(ax - maxR)} ${fmt(ay)} A ${fmt(maxR)} ${fmt(maxR)} 0 1 0 ${fmt(ax + maxR)} ${fmt(ay)} A ${fmt(maxR)} ${fmt(maxR)} 0 1 0 ${fmt(ax - maxR)} ${fmt(ay)} Z`;
      clipId = scene.addClipPath('moire-frame-clip', cPath);
    } else if (p.clipFrame === 'rect') {
      const rw = W * ((p.fieldRadius ?? 82) / 100);
      const rh = H * ((p.fieldRadius ?? 82) / 100);
      const rPath = `M ${fmt(ax - rw / 2)} ${fmt(ay - rh / 2)} H ${fmt(ax + rw / 2)} V ${fmt(ay + rh / 2)} H ${fmt(ax - rw / 2)} Z`;
      clipId = scene.addClipPath('moire-frame-clip', rPath);
    }

    const fieldAParts: string[] = [];
    const fieldBParts: string[] = [];

    if (p.moireMode === 'eccentricRings') {
      const stepA = (maxR * 1.35) / count;
      const stepB = stepA * (1 + delta * 0.008);
      for (let i = 1; i <= count; i++) {
        const rA = i * stepA;
        const rB = i * stepB;
        fieldAParts.push(
          `M ${fmt(ax - rA)} ${fmt(ay)} A ${fmt(rA)} ${fmt(rA)} 0 1 0 ${fmt(ax + rA)} ${fmt(ay)} A ${fmt(rA)} ${fmt(rA)} 0 1 0 ${fmt(ax - rA)} ${fmt(ay)} Z`
        );
        fieldBParts.push(
          `M ${fmt(bx - rB)} ${fmt(by)} A ${fmt(rB)} ${fmt(rB)} 0 1 0 ${fmt(bx + rB)} ${fmt(by)} A ${fmt(rB)} ${fmt(rB)} 0 1 0 ${fmt(bx - rB)} ${fmt(by)} Z`
        );
      }
    } else if (p.moireMode === 'radialBurst') {
      const raysA = count * 2;
      const raysB = Math.max(16, Math.round(raysA + delta));
      const reach = Math.hypot(W, H) * 0.72;
      for (let i = 0; i < raysA; i++) {
        const ang = (i / raysA) * Math.PI * 2;
        fieldAParts.push(
          `M ${fmt(ax)} ${fmt(ay)} L ${fmt(ax + Math.cos(ang) * reach)} ${fmt(ay + Math.sin(ang) * reach)}`
        );
      }
      const rotOff = delta * 0.4 * DEG2RAD;
      for (let i = 0; i < raysB; i++) {
        const ang = (i / raysB) * Math.PI * 2 + rotOff;
        fieldBParts.push(
          `M ${fmt(bx)} ${fmt(by)} L ${fmt(bx + Math.cos(ang) * reach)} ${fmt(by + Math.sin(ang) * reach)}`
        );
      }
    } else if (p.moireMode === 'sineWaveMesh') {
      const spanW = W * 1.15;
      const spanH = H * 1.15;
      const pitchA = spanH / count;
      const pitchB = pitchA * (1 + delta * 0.006);
      const rotB = (4 + delta * 0.55) * DEG2RAD;
      const cosB = Math.cos(rotB);
      const sinB = Math.sin(rotB);
      const phaseX = (bx - ax) * 0.04;
      const amp = 22 + Math.hypot(bx - ax, by - ay) * 0.14;
      const STEPS = 54;

      for (let i = -2; i <= count + 2; i++) {
        const baseYA = ay - spanH / 2 + i * pitchA;
        const ptsA: string[] = [];
        for (let s = 0; s <= STEPS; s++) {
          const u = s / STEPS;
          const x = ax - spanW / 2 + u * spanW;
          const y = baseYA + Math.sin(u * Math.PI * 4) * amp;
          ptsA.push(`${s === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`);
        }
        fieldAParts.push(ptsA.join(' '));

        const baseYB = i * pitchB - spanH / 2;
        const ptsB: string[] = [];
        for (let s = 0; s <= STEPS; s++) {
          const u = s / STEPS;
          const lx = -spanW / 2 + u * spanW;
          const ly = baseYB + Math.sin(u * Math.PI * (4 + delta * 0.06) + phaseX) * amp;
          const rx = bx + lx * cosB - ly * sinB;
          const ry = by + lx * sinB + ly * cosB;
          ptsB.push(`${s === 0 ? 'M' : 'L'} ${fmt(rx)} ${fmt(ry)}`);
        }
        fieldBParts.push(ptsB.join(' '));
      }
    } else {
      // 'dualSpiral' Counter-Rotating Archimedean Spiral Arms!
      const arms = clamp(Math.round(count * 0.45), 8, 42);
      const STEPS = 64;
      const twistTurns = 1.15 + delta * 0.045;
      for (let a = 0; a < arms; a++) {
        const baseAng = (a / arms) * Math.PI * 2;
        const ptsA: string[] = [];
        const ptsB: string[] = [];
        for (let s = 0; s <= STEPS; s++) {
          const t = s / STEPS;
          const r = t * maxR * 1.25;
          const angA = baseAng + t * Math.PI * 2 * twistTurns;
          const angB = -baseAng - t * Math.PI * 2 * (twistTurns * 0.96);
          ptsA.push(
            `${s === 0 ? 'M' : 'L'} ${fmt(ax + Math.cos(angA) * r)} ${fmt(ay + Math.sin(angA) * r)}`
          );
          ptsB.push(
            `${s === 0 ? 'M' : 'L'} ${fmt(bx + Math.cos(angB) * r)} ${fmt(by + Math.sin(angB) * r)}`
          );
        }
        fieldAParts.push(ptsA.join(' '));
        fieldBParts.push(ptsB.join(' '));
      }
    }

    if (fieldAParts.length > 0) {
      scene.path(fieldAParts.join(' '), {
        fill: 'none',
        stroke: p.primaryColor || '#38bdf8',
        strokeWidth: sw,
        strokeOpacity: 0.92,
        clipId,
      });
    }
    if (fieldBParts.length > 0) {
      scene.path(fieldBParts.join(' '), {
        fill: 'none',
        stroke: p.secondaryColor || '#f43f5e',
        strokeWidth: sw,
        strokeOpacity: 0.88,
        clipId,
      });
    }

    // Frame Ring / Border Accent
    if (p.clipFrame === 'circle') {
      scene.circle(ax, ay, maxR, {
        stroke: p.accentColor || '#facc15',
        strokeWidth: 4,
      });
    } else if (p.clipFrame === 'rect') {
      const rw = W * ((p.fieldRadius ?? 82) / 100);
      const rh = H * ((p.fieldRadius ?? 82) / 100);
      scene.rect(ax - rw / 2, ay - rh / 2, rw, rh, 0, {
        stroke: p.accentColor || '#facc15',
        strokeWidth: 4,
      });
    }

    // Guide-only Interactive Pole Handle (never exported!)
    if (p.showPoleGuide !== false) {
      scene.circle(bx, by, 9, {
        fill: '#09090b',
        fillOpacity: 0.85,
        stroke: p.accentColor || '#facc15',
        strokeWidth: 2.5,
        guideOnly: true,
      });
    }

    return scene;
  },
};
