import { Pt } from '../core/curve';
import { clamp, createRng, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface ComicFrameInteractiveState {
  /** Normalized half-width and half-height relative to artboard [0.15 .. 0.46] */
  halfW: number;
  halfH: number;
  /** Interactive frame rotation in degrees */
  rotDeg: number;
  /** Normalized divider top/bottom X positions inside [-0.85 .. 0.85] of frame width for mangaSlash */
  cutsTop: number[];
  cutsBot: number[];
  dragMode:
    | null
    | 'corner'
    | 'rotate'
    | { cutSide: 'top' | 'bot'; idx: number };
}

function defaultComicFrameState(): ComicFrameInteractiveState {
  return {
    halfW: 0.28,
    halfH: 0.35,
    rotDeg: -8,
    cutsTop: [-0.24, 0.32],
    cutsBot: [-0.36, 0.2],
    dragMode: null,
  };
}

function polyToPath(pts: Pt[]): string {
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${fmt(p[0])} ${fmt(p[1])}`).join(' ') + ' Z';
}

function drawFourPointFiligree(
  scene: SceneBuilder,
  cx: number,
  cy: number,
  rOut: number,
  rIn: number,
  rotDeg: number,
  fill: string,
  stroke?: string
) {
  const pts: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = (i * Math.PI) / 4 + rotDeg * DEG2RAD;
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  scene.path(polyToPath(pts), {
    fill,
    stroke,
    strokeWidth: stroke ? 1.8 : 0,
    lineJoin: 'round',
  });
}

function fillPanelInteriorEffect(
  scene: SceneBuilder,
  clipId: string,
  cx: number,
  cy: number,
  span: number,
  interiorStyle: string,
  _primary: string,
  secondary: string,
  accent: string,
  seed: number
) {
  if (interiorStyle === 'hollow') return;
  const rng = createRng(seed);

  if (interiorStyle === 'speedLines') {
    const linesD: string[] = [];
    const count = 44;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.08;
      const r0 = span * (0.24 + rng() * 0.22);
      const r1 = span * 0.95;
      const spread = 0.018 + rng() * 0.025;
      linesD.push(
        `M ${fmt(cx + Math.cos(ang) * r0)} ${fmt(cy + Math.sin(ang) * r0)} L ${fmt(cx + Math.cos(ang - spread) * r1)} ${fmt(cy + Math.sin(ang - spread) * r1)} L ${fmt(cx + Math.cos(ang + spread) * r1)} ${fmt(cy + Math.sin(ang + spread) * r1)} Z`
      );
    }
    scene.path(linesD.join(' '), {
      fill: accent,
      fillOpacity: 0.42,
      clipId,
    });
  } else if (interiorStyle === 'halftone') {
    const dotsD: string[] = [];
    const step = 22;
    for (let y = cy - span * 0.65; y <= cy + span * 0.65; y += step) {
      for (let x = cx - span * 0.65; x <= cx + span * 0.65; x += step) {
        const t = clamp((y - (cy - span * 0.5)) / span, 0.1, 1);
        const r = step * 0.36 * t;
        if (r < 1.2) continue;
        dotsD.push(
          `M ${fmt(x - r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x + r)} ${fmt(y)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(x - r)} ${fmt(y)} Z`
        );
      }
    }
    if (dotsD.length > 0) {
      scene.path(dotsD.join(' '), {
        fill: secondary,
        fillOpacity: 0.45,
        clipId,
      });
    }
  }
}

export const comicFrameGenerator: GeneratorDefinition = {
  id: 'comicFrame',
  name: '装饰画框与分镜格',
  enName: 'comicFrame',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '支持画布直接拖拽高宽比例与分镜切缝的通用边框母体：涵盖古典角花双线框、自由斜切漫画分镜、多边形折面框与机能视口框，支持全镂空套图',
  interactionHint:
    '拖拽右下蓝色角点自由捏画框宽高比 · 拖拽顶部旋转柄调节倾角（按住 Shift 吸附 15°）· 分镜模式下可拖琥珀色切缝端点',
  customActions: [
    { id: 'portraitBox', label: '竖版塔罗比例', variant: 'primary' },
    { id: 'wideStrip', label: '宽幅横条比例' },
    { id: 'squareBox', label: '方正比例 + 归零旋转' },
  ],
  createInitialInteractiveState: () => defaultComicFrameState(),
  onAction(actionId, _p, rawState) {
    const st = (rawState || defaultComicFrameState()) as ComicFrameInteractiveState;
    if (actionId === 'portraitBox') {
      return { interactiveState: { ...st, halfW: 0.26, halfH: 0.37, dragMode: null } };
    }
    if (actionId === 'wideStrip') {
      return { interactiveState: { ...st, halfW: 0.4, halfH: 0.23, rotDeg: 0, dragMode: null } };
    }
    if (actionId === 'squareBox') {
      return { interactiveState: { ...st, halfW: 0.31, halfH: 0.31, rotDeg: 0, dragMode: null } };
    }
    return {};
  },
  onRandomize(nextParams, rawState, rng, options) {
    if (options?.lockStructure) {
      return { params: nextParams, interactiveState: rawState };
    }
    const isWide = nextParams.frameStyle === 'mangaSlash' || nextParams.frameStyle === 'cyberWindow';
    return {
      params: nextParams,
      interactiveState: {
        halfW: isWide ? 0.38 : 0.27,
        halfH: isWide ? 0.24 : 0.35,
        rotDeg: Math.round((rng() - 0.5) * 24),
        cutsTop: [-0.28 + (rng() - 0.5) * 0.16, 0.28 + (rng() - 0.5) * 0.16],
        cutsBot: [-0.28 + (rng() - 0.5) * 0.2, 0.28 + (rng() - 0.5) * 0.2],
        dragMode: null,
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultComicFrameState()) as ComicFrameInteractiveState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const cx = W * 0.5;
    const cy = H * 0.5;

    const rad = (state.rotDeg || 0) * DEG2RAD;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const toWorld = (lx: number, ly: number): Pt => [
      cx + lx * cosR - ly * sinR,
      cy + lx * sinR + ly * cosR,
    ];
    const toLocal = (wx: number, wy: number): Pt => {
      const dx = wx - cx;
      const dy = wy - cy;
      return [dx * cosR + dy * sinR, -dx * sinR + dy * cosR];
    };

    const hw = state.halfW * W;
    const hh = state.halfH * H;
    const cornerWorld = toWorld(hw, hh);
    const rotHandleWorld = toWorld(0, -hh - 42);

    if (ev.type === 'pointerdown') {
      if (Math.hypot(ev.x - cornerWorld[0], ev.y - cornerWorld[1]) < 40) {
        return { ...state, dragMode: 'corner' };
      }
      if (Math.hypot(ev.x - rotHandleWorld[0], ev.y - rotHandleWorld[1]) < 40) {
        return { ...state, dragMode: 'rotate' };
      }
      if (p.frameStyle === 'mangaSlash') {
        const count = clamp(Math.round(p.panelCount ?? 3), 2, 4);
        for (let i = 0; i < count - 1; i++) {
          const uTop = state.cutsTop[i] ?? (i === 0 ? -0.25 : 0.28);
          const uBot = state.cutsBot[i] ?? (i === 0 ? -0.35 : 0.18);
          const ptTop = toWorld(uTop * hw, -hh);
          const ptBot = toWorld(uBot * hw, hh);
          if (Math.hypot(ev.x - ptTop[0], ev.y - ptTop[1]) < 36) {
            return { ...state, dragMode: { cutSide: 'top', idx: i } };
          }
          if (Math.hypot(ev.x - ptBot[0], ev.y - ptBot[1]) < 36) {
            return { ...state, dragMode: { cutSide: 'bot', idx: i } };
          }
        }
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.dragMode) {
      if (state.dragMode === 'corner') {
        const [lx, ly] = toLocal(ev.x, ev.y);
        return {
          ...state,
          halfW: clamp(Math.abs(lx) / W, 0.12, 0.46),
          halfH: clamp(Math.abs(ly) / H, 0.12, 0.46),
        };
      }
      if (state.dragMode === 'rotate') {
        let deg = (Math.atan2(ev.y - cy, ev.x - cx) * 180) / Math.PI + 90;
        if (deg > 180) deg -= 360;
        if (ev.shiftKey) deg = Math.round(deg / 15) * 15;
        return { ...state, rotDeg: Math.round(deg) };
      }
      if (typeof state.dragMode === 'object') {
        const [lx] = toLocal(ev.x, ev.y);
        const normU = clamp(lx / Math.max(40, hw), -0.82, 0.82);
        const { cutSide, idx } = state.dragMode;
        const nextTop = [...(state.cutsTop || [-0.25, 0.28, 0.55])];
        const nextBot = [...(state.cutsBot || [-0.35, 0.18, 0.55])];
        if (cutSide === 'top') nextTop[idx] = normU;
        else nextBot[idx] = normU;
        return { ...state, cutsTop: nextTop, cutsBot: nextBot };
      }
    }

    if (ev.type === 'pointerup') {
      return { ...state, dragMode: null };
    }
    return null;
  },
  params: [
    {
      key: 'frameStyle',
      label: '边框与分镜结构',
      type: 'segmented',
      options: [
        { label: '古典角花框', value: 'gothicTarot' },
        { label: '自由斜切分镜', value: 'mangaSlash' },
        { label: '多边形折面框', value: 'crystalShards' },
        { label: '机能弹窗框', value: 'cyberWindow' },
      ],
    },
    {
      key: 'interiorMode',
      label: '框内填充模式 (镂空可直接套图)',
      type: 'segmented',
      options: [
        { label: '中心全镂空', value: 'hollow' },
        { label: '放射速度线', value: 'speedLines' },
        { label: '渐变网点底', value: 'halftone' },
      ],
    },
    {
      key: 'panelCount',
      label: '分镜格 / 折面数量',
      type: 'slider',
      min: 2,
      max: 4,
      step: 1,
      visibleWhen: (p) => p.frameStyle === 'mangaSlash' || p.frameStyle === 'crystalShards',
    },
    {
      key: 'gutterGap',
      label: '分镜切缝间距',
      type: 'slider',
      min: 8,
      max: 48,
      step: 2,
      visibleWhen: (p) => p.frameStyle === 'mangaSlash',
    },
    { key: 'borderWidth', label: '主框线粗细', type: 'slider', min: 3, max: 20, step: 1 },
    { key: 'captionTag', label: '底部铭文小标 (留空不显示)', type: 'text', skipRandomize: true },
    { key: 'showHandles', label: '显示画布捏形手柄 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '主框色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '副框 / 投影色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '角花高光 / 速度线色', type: 'color', colorRole: 'accent' },
    {
      key: 'panelBgColor',
      label: '框内底色 (非镂空时生效)',
      type: 'color',
      colorRole: 'bg',
      visibleWhen: (p) => p.interiorMode !== 'hollow',
    },
    { key: 'inkColor', label: '外描边墨色', type: 'color', colorRole: 'ink' },
    { key: 'seed', label: '碎面与线阵种子', type: 'seed' },
  ],
  defaultParams: {
    frameStyle: 'gothicTarot',
    interiorMode: 'speedLines',
    panelCount: 3,
    gutterGap: 20,
    borderWidth: 8,
    captionTag: '',
    showHandles: true,
    primaryColor: '#eab308',
    secondaryColor: '#a855f7',
    accentColor: '#fde047',
    panelBgColor: '#1e1b4b',
    inkColor: '#09090b',
    seed: 1314,
  },
  presets: [
    {
      name: '古典塔罗 · 双层金边与四角星芒雕花框',
      params: {
        frameStyle: 'gothicTarot',
        interiorMode: 'speedLines',
        borderWidth: 8,
        captionTag: 'ARCANA // NO.08',
        primaryColor: '#facc15',
        secondaryColor: '#9333ea',
        accentColor: '#fef08a',
        panelBgColor: '#2e1065',
        inkColor: '#09090b',
      },
      interactiveState: {
        ...defaultComicFrameState(),
        halfW: 0.26,
        halfH: 0.36,
        rotDeg: -8,
      },
    },
    {
      name: '漫画分镜 · 三连自由斜切镂空框 (可拖切缝)',
      params: {
        frameStyle: 'mangaSlash',
        interiorMode: 'hollow',
        panelCount: 3,
        gutterGap: 22,
        borderWidth: 10,
        captionTag: '',
        primaryColor: '#ffffff',
        secondaryColor: '#ec4899',
        accentColor: '#38bdf8',
        panelBgColor: '#09090b',
        inkColor: '#09090b',
      },
      interactiveState: {
        halfW: 0.4,
        halfH: 0.25,
        rotDeg: 0,
        cutsTop: [-0.24, 0.32],
        cutsBot: [-0.38, 0.18],
        dragMode: null,
      },
    },
    {
      name: '几何冰晶 · 多边形折面群边框',
      params: {
        frameStyle: 'crystalShards',
        interiorMode: 'halftone',
        panelCount: 4,
        borderWidth: 6,
        captionTag: '',
        primaryColor: '#bae6fd',
        secondaryColor: '#38bdf8',
        accentColor: '#ffffff',
        panelBgColor: '#0c4a6e',
        inkColor: '#082f49',
      },
      interactiveState: {
        ...defaultComicFrameState(),
        halfW: 0.32,
        halfH: 0.32,
        rotDeg: -6,
      },
    },
    {
      name: '赛博界面 · 切角故障弹窗镂空视口',
      params: {
        frameStyle: 'cyberWindow',
        interiorMode: 'hollow',
        borderWidth: 6,
        captionTag: 'VIEWPORT // 04',
        primaryColor: '#22d3ee',
        secondaryColor: '#e879f9',
        accentColor: '#fde047',
        panelBgColor: '#09090b',
        inkColor: '#1e1b4b',
      },
      interactiveState: {
        ...defaultComicFrameState(),
        halfW: 0.37,
        halfH: 0.23,
        rotDeg: -3,
      },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;
    const cx = W * 0.5;
    const cy = H * 0.5;

    const state = (ctx.interactiveState || defaultComicFrameState()) as ComicFrameInteractiveState;
    const hw = clamp(state.halfW ?? 0.28, 0.12, 0.46) * W;
    const hh = clamp(state.halfH ?? 0.35, 0.12, 0.46) * H;
    const fw = hw * 2;
    const fh = hh * 2;
    const tilt = state.rotDeg ?? -8;

    const scene = new SceneBuilder(W, H);
    const bw = p.borderWidth ?? 8;
    const rng = createRng(p.seed ?? 1314);
    const isHollow = p.interiorMode === 'hollow';

    const rad = tilt * DEG2RAD;
    const cosR = Math.cos(rad);
    const sinR = Math.sin(rad);
    const toWorld = (lx: number, ly: number): Pt => [
      cx + lx * cosR - ly * sinR,
      cy + lx * sinR + ly * cosR,
    ];

    if (p.frameStyle === 'gothicTarot') {
      const cut = Math.min(fw, fh) * 0.085;
      const outerPts: Pt[] = [
        toWorld(-hw + cut, -hh),
        toWorld(hw - cut, -hh),
        toWorld(hw, -hh + cut),
        toWorld(hw, hh - cut),
        toWorld(hw - cut, hh),
        toWorld(-hw + cut, hh),
        toWorld(-hw, hh - cut),
        toWorld(-hw, -hh + cut),
      ];
      const outerD = polyToPath(outerPts);

      const inPad = Math.min(fw, fh) * 0.048;
      const ihw = Math.max(20, hw - inPad);
      const ihh = Math.max(20, hh - inPad);
      const icut = cut * 0.65;
      const innerPts: Pt[] = [
        toWorld(-ihw + icut, -ihh),
        toWorld(ihw - icut, -ihh),
        toWorld(ihw, -ihh + icut),
        toWorld(ihw, ihh - icut),
        toWorld(ihw - icut, ihh),
        toWorld(-ihw + icut, ihh),
        toWorld(-ihw, ihh - icut),
        toWorld(-ihw, -ihh + icut),
      ];
      const innerD = polyToPath(innerPts);

      if (isHollow) {
        scene.path(`${outerD} ${innerD}`, {
          fill: p.secondaryColor || '#9333ea',
          fillOpacity: 0.85,
          fillRule: 'evenodd',
          stroke: p.inkColor || '#09090b',
          strokeWidth: bw + 4,
          lineJoin: 'round',
        });
      } else {
        scene.path(outerD, {
          fill: p.panelBgColor || '#2e1065',
          stroke: p.inkColor || '#09090b',
          strokeWidth: bw + 6,
          lineJoin: 'round',
        });
        const clip = scene.addClipPath('tarot-inner-clip', innerD);
        fillPanelInteriorEffect(
          scene,
          clip,
          cx,
          cy,
          Math.max(fw, fh),
          p.interiorMode,
          p.primaryColor,
          p.secondaryColor,
          p.accentColor,
          p.seed ?? 1314
        );
      }

      const goldGrad = scene.addLinearGradient(
        'gothic-gold-grad',
        cx - hw,
        cy - hh,
        cx + hw,
        cy + hh,
        [
          { offset: 0, color: p.primaryColor || '#facc15' },
          { offset: 0.5, color: p.accentColor || '#fef08a' },
          { offset: 1, color: lerpColor(p.primaryColor || '#facc15', '#78350f', 0.35) },
        ]
      );
      scene.path(outerD, {
        fill: 'none',
        stroke: goldGrad,
        strokeWidth: bw,
        lineJoin: 'round',
      });
      scene.path(innerD, {
        fill: 'none',
        stroke: goldGrad,
        strokeWidth: Math.max(3, bw * 0.55),
        lineJoin: 'round',
      });

      const ornScale = Math.min(fw, fh) / 520;
      const corners: Pt[] = [
        toWorld(-hw + cut * 0.55, -hh + cut * 0.55),
        toWorld(hw - cut * 0.55, -hh + cut * 0.55),
        toWorld(hw - cut * 0.55, hh - cut * 0.55),
        toWorld(-hw + cut * 0.55, hh - cut * 0.55),
      ];
      for (const [fx, fy] of corners) {
        drawFourPointFiligree(
          scene,
          fx,
          fy,
          28 * ornScale,
          8 * ornScale,
          tilt,
          p.accentColor || '#fef08a',
          p.inkColor || '#09090b'
        );
      }
      const topCrown = toWorld(0, -hh - 10 * ornScale);
      const botCrown = toWorld(0, hh + 10 * ornScale);
      drawFourPointFiligree(
        scene,
        topCrown[0],
        topCrown[1],
        40 * ornScale,
        10 * ornScale,
        tilt,
        p.primaryColor || '#facc15',
        p.inkColor || '#09090b'
      );
      drawFourPointFiligree(
        scene,
        botCrown[0],
        botCrown[1],
        32 * ornScale,
        8.5 * ornScale,
        tilt,
        p.primaryColor || '#facc15',
        p.inkColor || '#09090b'
      );
    } else if (p.frameStyle === 'mangaSlash') {
      // True Interactive Slanted Gutter Manga Panels!
      const count = clamp(Math.round(p.panelCount ?? 3), 2, 4);
      const halfGutter = (p.gutterGap ?? 20) * 0.5;

      // Build sorted normalized cut positions in [-1 .. 1]
      const rawTop: number[] = [-1];
      const rawBot: number[] = [-1];
      for (let i = 0; i < count - 1; i++) {
        const defU = -1 + ((i + 1) / count) * 2;
        rawTop.push(state.cutsTop?.[i] ?? defU + 0.08);
        rawBot.push(state.cutsBot?.[i] ?? defU - 0.08);
      }
      rawTop.push(1);
      rawBot.push(1);

      const sortedTop = [
        -1,
        ...rawTop.slice(1, -1).sort((a, b) => a - b),
        1,
      ];
      const sortedBot = [
        -1,
        ...rawBot.slice(1, -1).sort((a, b) => a - b),
        1,
      ];

      for (let i = 0; i < count; i++) {
        const lTop = sortedTop[i] * hw + (i > 0 ? halfGutter : 0);
        const rTop = sortedTop[i + 1] * hw - (i < count - 1 ? halfGutter : 0);
        const lBot = sortedBot[i] * hw + (i > 0 ? halfGutter : 0);
        const rBot = sortedBot[i + 1] * hw - (i < count - 1 ? halfGutter : 0);
        if (rTop <= lTop + 8 && rBot <= lBot + 8) continue;

        const yStep = (i % 2 === 0 ? -1 : 1) * Math.min(20, hh * 0.08);
        const pts: Pt[] = [
          toWorld(lTop, -hh + yStep),
          toWorld(rTop, -hh + yStep),
          toWorld(rBot, hh + yStep),
          toWorld(lBot, hh + yStep),
        ];
        const d = polyToPath(pts);

        if (!isHollow) {
          const shadowPts = pts.map(([x, y]) => [x + 10, y + 12] as Pt);
          scene.path(polyToPath(shadowPts), {
            fill: p.secondaryColor || '#ec4899',
          });
          scene.path(d, {
            fill: p.panelBgColor || '#09090b',
          });
          const clip = scene.addClipPath(`manga-clip-${i}`, d);
          fillPanelInteriorEffect(
            scene,
            clip,
            (pts[0][0] + pts[2][0]) * 0.5,
            (pts[0][1] + pts[2][1]) * 0.5,
            Math.max(fw / count, fh),
            p.interiorMode,
            p.primaryColor,
            p.secondaryColor,
            p.accentColor,
            (p.seed ?? 1314) + i * 37
          );
        }

        scene.path(d, {
          fill: 'none',
          stroke: p.inkColor || '#09090b',
          strokeWidth: bw + 8,
          lineJoin: 'miter',
        });
        scene.path(d, {
          fill: 'none',
          stroke: i === 1 ? p.accentColor || '#38bdf8' : p.primaryColor || '#ffffff',
          strokeWidth: bw,
          lineJoin: 'miter',
        });
      }
    } else if (p.frameStyle === 'crystalShards') {
      const shardCount = clamp(Math.round(p.panelCount ?? 4), 2, 4) + 3;
      for (let s = shardCount - 1; s >= 0; s--) {
        const isMain = s === 0;
        const rxBase = isMain ? hw * 0.95 : (0.25 + rng() * 0.35) * hw;
        const ryBase = isMain ? hh * 0.95 : (0.25 + rng() * 0.35) * hh;
        const angPos = (s / shardCount) * Math.PI * 2 + rng() * 0.5;
        const dist = isMain ? 0 : 0.78 + rng() * 0.32;
        const lcx = Math.cos(angPos) * hw * dist;
        const lcy = Math.sin(angPos) * hh * dist;

        const sides = isMain ? 6 : 3 + Math.floor(rng() * 3);
        const pts: Pt[] = [];
        for (let k = 0; k < sides; k++) {
          const a = (k / sides) * Math.PI * 2 - Math.PI * 0.5 + (rng() - 0.5) * 0.38;
          const mult = isMain ? (k % 2 === 0 ? 1.08 : 0.86) : 0.65 + rng() * 0.55;
          pts.push(toWorld(lcx + Math.cos(a) * rxBase * mult, lcy + Math.sin(a) * ryBase * mult));
        }
        const d = polyToPath(pts);

        if (!isHollow || !isMain) {
          scene.path(d, {
            fill: isMain ? p.panelBgColor || '#0c4a6e' : p.secondaryColor || '#38bdf8',
            fillOpacity: isMain ? 0.9 : 0.38 + rng() * 0.35,
          });
          if (isMain && !isHollow) {
            const clip = scene.addClipPath('crystal-main-clip', d);
            fillPanelInteriorEffect(
              scene,
              clip,
              cx,
              cy,
              Math.max(fw, fh),
              p.interiorMode,
              p.primaryColor,
              p.secondaryColor,
              p.accentColor,
              p.seed ?? 1314
            );
          }
        }

        scene.path(d, {
          fill: 'none',
          stroke: isMain ? p.primaryColor || '#bae6fd' : p.accentColor || '#ffffff',
          strokeWidth: isMain ? bw + 2 : Math.max(2, bw * 0.5),
          lineJoin: 'bevel',
        });
      }
    } else {
      const cut = Math.min(fw, fh) * 0.07;
      const barH = Math.min(48, fh * 0.14);
      const framePts: Pt[] = [
        toWorld(-hw, -hh),
        toWorld(hw - cut, -hh),
        toWorld(hw, -hh + cut),
        toWorld(hw, hh),
        toWorld(-hw + cut, hh),
        toWorld(-hw, hh - cut),
      ];
      const frameD = polyToPath(framePts);

      if (!isHollow) {
        scene.path(frameD, {
          fill: p.panelBgColor || '#09090b',
          fillOpacity: 0.9,
        });
        const clip = scene.addClipPath('cyber-win-clip', frameD);
        fillPanelInteriorEffect(
          scene,
          clip,
          cx,
          cy,
          Math.max(fw, fh),
          p.interiorMode,
          p.primaryColor,
          p.secondaryColor,
          p.accentColor,
          p.seed ?? 1314
        );
      }

      const barPts: Pt[] = [
        toWorld(-hw, -hh),
        toWorld(hw - cut, -hh),
        toWorld(hw, -hh + cut),
        toWorld(hw, -hh + barH),
        toWorld(-hw, -hh + barH),
      ];
      scene.path(polyToPath(barPts), {
        fill: p.primaryColor || '#22d3ee',
      });
      scene.path(frameD, {
        fill: 'none',
        stroke: p.primaryColor || '#22d3ee',
        strokeWidth: bw,
        lineJoin: 'round',
      });

      for (let g = 0; g < 6; g++) {
        const gx = (g < 3 ? -hw - 22 : hw - 16) + (rng() - 0.5) * 28;
        const gy = -hh + fh * (0.2 + rng() * 0.65);
        const gw = 26 + rng() * 52;
        const gh = 9 + rng() * 15;
        const gPts: Pt[] = [
          toWorld(gx, gy),
          toWorld(gx + gw, gy),
          toWorld(gx + gw, gy + gh),
          toWorld(gx, gy + gh),
        ];
        scene.path(polyToPath(gPts), {
          fill: g % 2 === 0 ? p.secondaryColor || '#e879f9' : p.accentColor || '#fde047',
        });
      }
    }

    const cap = String(p.captionTag || '').trim();
    if (cap) {
      const tagPt = toWorld(0, hh + 24);
      const tagW = cap.length * 13 + 34;
      const tagH = 32;
      scene.rect(tagPt[0] - tagW * 0.5, tagPt[1] - tagH * 0.5, tagW, tagH, 4, {
        fill: p.inkColor || '#09090b',
        stroke: p.primaryColor || '#facc15',
        strokeWidth: 2.5,
        transform: { rotateDeg: tilt, rotateCx: tagPt[0], rotateCy: tagPt[1] },
      });
      scene.text(
        {
          content: cap,
          x: tagPt[0],
          y: tagPt[1],
          fontSize: 15,
          fontWeight: 900,
          letterSpacing: 2,
          anchor: 'middle',
        },
        {
          fill: p.accentColor || '#fef08a',
          transform: { rotateDeg: tilt, rotateCx: tagPt[0], rotateCy: tagPt[1] },
        }
      );
    }

    // Guide-only Interactive Sculpting Handles
    if (p.showHandles !== false) {
      const boxOutline: Pt[] = [
        toWorld(-hw, -hh),
        toWorld(hw, -hh),
        toWorld(hw, hh),
        toWorld(-hw, hh),
        toWorld(-hw, -hh),
      ];
      scene.polyline(boxOutline, false, {
        stroke: '#38bdf8',
        strokeWidth: 1.2,
        strokeOpacity: 0.4,
        dashArray: [5, 5],
        guideOnly: true,
      });

      const cornerPt = toWorld(hw, hh);
      scene.circle(cornerPt[0], cornerPt[1], 9, {
        fill: state.dragMode === 'corner' ? '#38bdf8' : '#09090b',
        fillOpacity: 0.9,
        stroke: '#38bdf8',
        strokeWidth: 2.5,
        guideOnly: true,
      });

      const topEdgeMid = toWorld(0, -hh);
      const rotPtHandle = toWorld(0, -hh - 42);
      scene.line(topEdgeMid[0], topEdgeMid[1], rotPtHandle[0], rotPtHandle[1], {
        stroke: '#a855f7',
        strokeWidth: 1.5,
        strokeOpacity: 0.65,
        dashArray: [4, 4],
        guideOnly: true,
      });
      scene.circle(rotPtHandle[0], rotPtHandle[1], 8.5, {
        fill: state.dragMode === 'rotate' ? '#a855f7' : '#09090b',
        fillOpacity: 0.9,
        stroke: '#a855f7',
        strokeWidth: 2.5,
        guideOnly: true,
      });

      if (p.frameStyle === 'mangaSlash') {
        const count = clamp(Math.round(p.panelCount ?? 3), 2, 4);
        for (let i = 0; i < count - 1; i++) {
          const defU = -1 + ((i + 1) / count) * 2;
          const uTop = state.cutsTop?.[i] ?? defU + 0.08;
          const uBot = state.cutsBot?.[i] ?? defU - 0.08;
          const pT = toWorld(uTop * hw, -hh);
          const pB = toWorld(uBot * hw, hh);
          scene.line(pT[0], pT[1], pB[0], pB[1], {
            stroke: '#f59e0b',
            strokeWidth: 1.4,
            strokeOpacity: 0.65,
            dashArray: [5, 4],
            guideOnly: true,
          });
          scene.circle(pT[0], pT[1], 7.5, {
            fill: '#09090b',
            stroke: '#f59e0b',
            strokeWidth: 2.4,
            guideOnly: true,
          });
          scene.circle(pB[0], pB[1], 7.5, {
            fill: '#09090b',
            stroke: '#f59e0b',
            strokeWidth: 2.4,
            guideOnly: true,
          });
        }
      }
    }

    return scene;
  },
};
