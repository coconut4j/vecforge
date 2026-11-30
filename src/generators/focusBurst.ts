import { clamp, createRng, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface FocusBurstState {
  /** Normalized focal point in [0..1] artboard coords */
  fx: number;
  fy: number;
  /** Rim handle offset from focal point in normalized coords (controls elliptical safe-zone rx/ry or stream vector) */
  rimDx: number;
  rimDy: number;
  dragMode: null | 'focus' | 'rim';
}

function defaultFocusState(): FocusBurstState {
  return {
    fx: 0.5,
    fy: 0.5,
    rimDx: 0.22,
    rimDy: 0.18,
    dragMode: null,
  };
}

export const focusBurstGenerator: GeneratorDefinition = {
  id: 'focusBurst',
  name: '自由速度线与网点场',
  enName: 'focusBurst',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '纯粹底层的漫画速度线与渐变半调网点母体：支持画布直接拖拽视觉焦点与中心留白椭圆范围，一键输出放射集中线、平行斜冲流与网点渐变层',
  interactionHint:
    '拖拽蓝色准星可把集中线/网点焦点移到画布任意角落 · 拖拽琥珀色圆柄自由捏出中心留白椭圆长短轴（斜冲模式下控制流向角与留白带宽）',
  customActions: [
    { id: 'centerFocus', label: '焦点归中', variant: 'primary' },
    { id: 'cornerFocus', label: '左下黄金焦点' },
    { id: 'wideHollow', label: '扩大中心留白' },
  ],
  createInitialInteractiveState: () => defaultFocusState(),
  onAction(actionId, _p, rawState) {
    const st = (rawState || defaultFocusState()) as FocusBurstState;
    if (actionId === 'centerFocus') {
      return { interactiveState: { ...st, fx: 0.5, fy: 0.5, rimDx: 0.22, rimDy: 0.18, dragMode: null } };
    }
    if (actionId === 'cornerFocus') {
      return { interactiveState: { ...st, fx: 0.32, fy: 0.64, rimDx: 0.2, rimDy: 0.2, dragMode: null } };
    }
    if (actionId === 'wideHollow') {
      return { interactiveState: { ...st, rimDx: 0.34, rimDy: 0.28, dragMode: null } };
    }
    return {};
  },
  onRandomize(nextParams, rawState, rng, options) {
    if (options?.lockStructure) {
      return { params: nextParams, interactiveState: rawState };
    }
    return {
      params: nextParams,
      interactiveState: {
        fx: clamp(0.5 + (rng() - 0.5) * 0.34, 0.2, 0.8),
        fy: clamp(0.5 + (rng() - 0.5) * 0.34, 0.2, 0.8),
        rimDx: 0.15 + rng() * 0.18,
        rimDy: 0.14 + rng() * 0.18,
        dragMode: null,
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultFocusState()) as FocusBurstState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const fwx = state.fx * W;
    const fwy = state.fy * H;
    const rwx = (state.fx + state.rimDx) * W;
    const rwy = (state.fy + state.rimDy) * H;

    if (ev.type === 'pointerdown') {
      if (Math.hypot(ev.x - rwx, ev.y - rwy) < 38) {
        return { ...state, dragMode: 'rim' };
      }
      if (Math.hypot(ev.x - fwx, ev.y - fwy) < 42) {
        return { ...state, dragMode: 'focus' };
      }
      // Clicking anywhere else moves the focus directly for instant responsiveness!
      return {
        ...state,
        fx: clamp(ev.x / W, 0.05, 0.95),
        fy: clamp(ev.y / H, 0.05, 0.95),
        dragMode: 'focus',
      };
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.dragMode) {
      if (state.dragMode === 'focus') {
        return {
          ...state,
          fx: clamp(ev.x / W, 0.05, 0.95),
          fy: clamp(ev.y / H, 0.05, 0.95),
        };
      }
      if (state.dragMode === 'rim') {
        const dx = clamp(ev.x / W - state.fx, -0.46, 0.46);
        const dy = clamp(ev.y / H - state.fy, -0.46, 0.46);
        return {
          ...state,
          rimDx: Math.abs(dx) < 0.04 ? (dx >= 0 ? 0.04 : -0.04) : dx,
          rimDy: Math.abs(dy) < 0.04 ? (dy >= 0 ? 0.04 : -0.04) : dy,
        };
      }
    }

    if (ev.type === 'pointerup') {
      return { ...state, dragMode: null };
    }
    return null;
  },
  params: [
    {
      key: 'fieldMode',
      label: '速度线 / 网点场模式',
      type: 'segmented',
      options: [
        { label: '放射集中线', value: 'radialBurst' },
        { label: '平行斜冲流', value: 'parallelStream' },
        { label: '渐变网点场', value: 'screentone' },
        { label: '线+网复合', value: 'burstAndTone' },
      ],
    },
    {
      key: 'toneShape',
      label: '半调网点颗粒造型',
      type: 'segmented',
      options: [
        { label: '圆点网', value: 'circle' },
        { label: '菱形网', value: 'diamond' },
        { label: '十字星网', value: 'cross' },
      ],
      visibleWhen: (p) => p.fieldMode === 'screentone' || p.fieldMode === 'burstAndTone',
    },
    {
      key: 'lineCount',
      label: '速度线密度',
      type: 'slider',
      min: 24,
      max: 180,
      step: 4,
      visibleWhen: (p) => p.fieldMode !== 'screentone',
    },
    {
      key: 'wedgeThickness',
      label: '楔形锋芒粗细',
      type: 'slider',
      min: 15,
      max: 100,
      step: 5,
      unit: '%',
      visibleWhen: (p) => p.fieldMode !== 'screentone',
    },
    {
      key: 'innerJagged',
      label: '内圈尖端参差张力',
      type: 'slider',
      min: 0,
      max: 100,
      step: 5,
      unit: '%',
      visibleWhen: (p) => p.fieldMode !== 'screentone',
    },
    {
      key: 'tonePitch',
      label: '网点栅格间距',
      type: 'slider',
      min: 14,
      max: 48,
      step: 2,
      visibleWhen: (p) => p.fieldMode === 'screentone' || p.fieldMode === 'burstAndTone',
    },
    {
      key: 'dualColorBurst',
      label: '双色交替霓虹锋线',
      type: 'boolean',
      randomTrueProb: 0.45,
    },
    { key: 'showHandles', label: '显示焦点与留白控制环 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '主线条色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '网点 / 副线条色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '点缀高光锋芒色', type: 'color', colorRole: 'accent' },
    { key: 'seed', label: '参差排布种子', type: 'seed' },
  ],
  defaultParams: {
    fieldMode: 'burstAndTone',
    toneShape: 'circle',
    lineCount: 96,
    wedgeThickness: 50,
    innerJagged: 65,
    tonePitch: 24,
    dualColorBurst: true,
    showHandles: true,
    primaryColor: '#f4f4f5',
    secondaryColor: '#ec4899',
    accentColor: '#38bdf8',
    seed: 4040,
  },
  presets: [
    {
      name: '漫画张力 · 放射集中速度线 + 外围半调网点场',
      params: {
        fieldMode: 'burstAndTone',
        toneShape: 'circle',
        lineCount: 96,
        wedgeThickness: 50,
        innerJagged: 65,
        tonePitch: 24,
        dualColorBurst: true,
        primaryColor: '#ffffff',
        secondaryColor: '#ec4899',
        accentColor: '#38bdf8',
      },
      interactiveState: defaultFocusState(),
    },
    {
      name: '黑白纯享 · 经典高密度漫画冲击集中线',
      params: {
        fieldMode: 'radialBurst',
        lineCount: 136,
        wedgeThickness: 45,
        innerJagged: 75,
        dualColorBurst: false,
        primaryColor: '#18181b',
        secondaryColor: '#52525b',
        accentColor: '#f43f5e',
      },
      interactiveState: { fx: 0.5, fy: 0.5, rimDx: 0.24, rimDy: 0.2, dragMode: null },
    },
    {
      name: '疾风斜切 · 平行对角破空速度流 (中留空通道)',
      params: {
        fieldMode: 'parallelStream',
        lineCount: 84,
        wedgeThickness: 55,
        innerJagged: 70,
        dualColorBurst: true,
        primaryColor: '#38bdf8',
        secondaryColor: '#818cf8',
        accentColor: '#fde047',
      },
      interactiveState: { fx: 0.5, fy: 0.5, rimDx: 0.22, rimDy: -0.14, dragMode: null },
    },
    {
      name: '波普网底 · 中心挖空菱形渐变半调场',
      params: {
        fieldMode: 'screentone',
        toneShape: 'diamond',
        tonePitch: 22,
        dualColorBurst: false,
        primaryColor: '#f43f5e',
        secondaryColor: '#f43f5e',
        accentColor: '#facc15',
      },
      interactiveState: { fx: 0.45, fy: 0.48, rimDx: 0.22, rimDy: 0.22, dragMode: null },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultFocusState()) as FocusBurstState;
    const fx = (state.fx ?? 0.5) * W;
    const fy = (state.fy ?? 0.5) * H;
    const rx = Math.max(36, Math.abs(state.rimDx ?? 0.22) * W * 1.15);
    const ry = Math.max(36, Math.abs(state.rimDy ?? 0.18) * H * 1.15);
    const maxDiag = Math.hypot(W, H) * 1.1;

    const rng = createRng(p.seed ?? 4040);
    const mode = p.fieldMode || 'burstAndTone';
    const wantTone = mode === 'screentone' || mode === 'burstAndTone';
    const wantRadial = mode === 'radialBurst' || mode === 'burstAndTone';
    const wantParallel = mode === 'parallelStream';

    // 1. Gradient Screentone Field (smooth radial falloff around elliptical focal safe-zone!)
    if (wantTone) {
      const pitch = clamp(p.tonePitch ?? 24, 12, 56);
      const shape = p.toneShape || 'circle';
      const tonePathsA: string[] = [];
      const tonePathsB: string[] = [];

      let rowIdx = 0;
      for (let y = pitch * 0.5; y <= H; y += pitch * 0.88) {
        const xShift = rowIdx % 2 === 1 ? pitch * 0.5 : 0;
        rowIdx++;
        for (let x = xShift; x <= W; x += pitch) {
          const normEllip = Math.hypot((x - fx) / rx, (y - fy) / ry);
          if (normEllip <= 1.0) continue;
          const t = clamp((normEllip - 1.0) / 1.45, 0, 1);
          const rad = pitch * 0.46 * Math.pow(t, 0.85);
          if (rad < 1.1) continue;

          let dStr: string;
          if (shape === 'diamond') {
            const dr = rad * 1.15;
            dStr = `M ${fmt(x)} ${fmt(y - dr)} L ${fmt(x + dr)} ${fmt(y)} L ${fmt(x)} ${fmt(y + dr)} L ${fmt(x - dr)} ${fmt(y)} Z`;
          } else if (shape === 'cross') {
            const arm = rad * 1.15;
            const th = Math.max(1.2, rad * 0.36);
            dStr = `M ${fmt(x - th)} ${fmt(y - arm)} H ${fmt(x + th)} V ${fmt(y - th)} H ${fmt(x + arm)} V ${fmt(y + th)} H ${fmt(x + th)} V ${fmt(y + arm)} H ${fmt(x - th)} V ${fmt(y + th)} H ${fmt(x - arm)} V ${fmt(y - th)} H ${fmt(x - th)} Z`;
          } else {
            dStr = `M ${fmt(x - rad)} ${fmt(y)} A ${fmt(rad)} ${fmt(rad)} 0 1 0 ${fmt(x + rad)} ${fmt(y)} A ${fmt(rad)} ${fmt(rad)} 0 1 0 ${fmt(x - rad)} ${fmt(y)} Z`;
          }

          if (p.dualColorBurst && (rowIdx + Math.round(x / pitch)) % 5 === 0) {
            tonePathsB.push(dStr);
          } else {
            tonePathsA.push(dStr);
          }
        }
      }

      if (tonePathsA.length > 0) {
        scene.path(tonePathsA.join(' '), {
          fill: p.secondaryColor || '#ec4899',
          fillOpacity: mode === 'burstAndTone' ? 0.55 : 0.9,
        });
      }
      if (tonePathsB.length > 0) {
        scene.path(tonePathsB.join(' '), {
          fill: p.accentColor || '#38bdf8',
          fillOpacity: 0.78,
        });
      }
    }

    // 2. Radial Focus Burst Speedlines
    if (wantRadial) {
      const count = clamp(Math.round(p.lineCount ?? 96), 16, 200);
      const thickFactor = (p.wedgeThickness ?? 50) / 100;
      const jagFactor = (p.innerJagged ?? 65) / 100;

      const mainWedges: string[] = [];
      const accentWedges: string[] = [];

      for (let i = 0; i < count; i++) {
        const baseAng = (i / count) * Math.PI * 2 + (rng() - 0.5) * ((Math.PI * 1.4) / count);
        const c = Math.cos(baseAng);
        const s = Math.sin(baseAng);

        // Distance from focus to ellipse rim in direction baseAng
        const rimR = 1 / Math.hypot(c / rx, s / ry);
        const rInner = rimR * (0.82 + (rng() - 0.18) * jagFactor * 0.95);
        const rOuter = maxDiag;
        const halfSpread = ((Math.PI / count) * (0.18 + rng() * 0.72) * thickFactor) * 1.35;

        const tipX = fx + c * rInner;
        const tipY = fy + s * rInner;
        const outL_X = fx + Math.cos(baseAng - halfSpread) * rOuter;
        const outL_Y = fy + Math.sin(baseAng - halfSpread) * rOuter;
        const outR_X = fx + Math.cos(baseAng + halfSpread) * rOuter;
        const outR_Y = fy + Math.sin(baseAng + halfSpread) * rOuter;

        const wPath = `M ${fmt(tipX)} ${fmt(tipY)} L ${fmt(outL_X)} ${fmt(outL_Y)} L ${fmt(outR_X)} ${fmt(outR_Y)} Z`;
        if (p.dualColorBurst && i % 5 === 0) {
          accentWedges.push(wPath);
        } else {
          mainWedges.push(wPath);
        }
      }

      const clipBox = scene.addClipPath('focus-artboard-clip', `M 0 0 H ${W} V ${H} H 0 Z`);
      if (mainWedges.length > 0) {
        scene.path(mainWedges.join(' '), {
          fill: p.primaryColor || '#f4f4f5',
          clipId: clipBox,
        });
      }
      if (accentWedges.length > 0) {
        scene.path(accentWedges.join(' '), {
          fill: p.accentColor || '#38bdf8',
          clipId: clipBox,
        });
      }
    }

    // 3. Parallel Action Slash Stream (rim handle vector sets stream angle & central gap!)
    if (wantParallel) {
      const count = clamp(Math.round(p.lineCount ?? 84), 16, 180);
      const thickFactor = (p.wedgeThickness ?? 55) / 100;
      const jagFactor = (p.innerJagged ?? 70) / 100;

      const vdx = (state.rimDx ?? 0.22) * W;
      const vdy = (state.rimDy ?? -0.14) * H;
      const streamAng = Math.atan2(vdy, vdx);
      const clearGap = clamp(Math.hypot(vdx, vdy) * 0.85, 20, Math.min(W, H) * 0.42);

      const ux = Math.cos(streamAng);
      const uy = Math.sin(streamAng);
      const nx = -uy;
      const ny = ux;

      const mainStream: string[] = [];
      const accentStream: string[] = [];
      const spanPerp = Math.hypot(W, H) * 0.65;

      for (let i = 0; i < count; i++) {
        const lat = ((i / (count - 1)) * 2 - 1) * spanPerp + (rng() - 0.5) * 18;
        const side = i % 2 === 0 ? 1 : -1;
        const bx = fx + nx * lat;
        const by = fy + ny * lat;

        const startDist = clearGap * (0.45 + rng() * jagFactor * 1.15);
        const endDist = maxDiag;
        const halfW = (1.5 + rng() * 9.5) * thickFactor;

        const tipX = bx + ux * side * startDist;
        const tipY = by + uy * side * startDist;
        const farX = bx + ux * side * endDist;
        const farY = by + uy * side * endDist;

        const d = `M ${fmt(tipX)} ${fmt(tipY)} L ${fmt(farX + nx * halfW)} ${fmt(farY + ny * halfW)} L ${fmt(farX - ux * 0 + nx * -halfW)} ${fmt(farY - ny * halfW)} Z`;
        if (p.dualColorBurst && i % 4 === 0) {
          accentStream.push(d);
        } else {
          mainStream.push(d);
        }
      }

      const clipBox = scene.addClipPath('stream-artboard-clip', `M 0 0 H ${W} V ${H} H 0 Z`);
      if (mainStream.length > 0) {
        scene.path(mainStream.join(' '), {
          fill: p.primaryColor || '#38bdf8',
          clipId: clipBox,
        });
      }
      if (accentStream.length > 0) {
        scene.path(accentStream.join(' '), {
          fill: p.accentColor || '#fde047',
          clipId: clipBox,
        });
      }
    }

    // Guide-only Interactive Focus & Safe-Zone Rim Handles
    if (p.showHandles !== false) {
      const rwx = (state.fx + state.rimDx) * W;
      const rwy = (state.fy + state.rimDy) * H;

      if (!wantParallel) {
        scene.ellipse(fx, fy, rx, ry, {
          stroke: '#f59e0b',
          strokeWidth: 1.5,
          strokeOpacity: 0.55,
          dashArray: [6, 5],
          guideOnly: true,
        });
      }

      scene.line(fx, fy, rwx, rwy, {
        stroke: '#f59e0b',
        strokeWidth: 1.5,
        strokeOpacity: 0.65,
        dashArray: [4, 4],
        guideOnly: true,
      });

      // Focal crosshair
      scene.line(fx - 14, fy, fx + 14, fy, {
        stroke: '#38bdf8',
        strokeWidth: 2,
        guideOnly: true,
      });
      scene.line(fx, fy - 14, fx, fy + 14, {
        stroke: '#38bdf8',
        strokeWidth: 2,
        guideOnly: true,
      });
      scene.circle(fx, fy, 9, {
        fill: state.dragMode === 'focus' ? '#38bdf8' : '#09090b',
        fillOpacity: 0.9,
        stroke: '#38bdf8',
        strokeWidth: 2.5,
        guideOnly: true,
      });

      scene.circle(rwx, rwy, 8.5, {
        fill: state.dragMode === 'rim' ? '#f59e0b' : '#09090b',
        fillOpacity: 0.9,
        stroke: '#f59e0b',
        strokeWidth: 2.5,
        guideOnly: true,
      });
    }

    return scene;
  },
};
