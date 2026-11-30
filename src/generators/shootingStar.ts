import { clamp, createRng, DEG2RAD, fmt, fourPointStarPath, roundedPolygonFromPoints } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type Pt = [number, number];

interface ShootingStarState {
  startPt: Pt;
  ctrlPt: Pt;
  endPt: Pt;
  dragKey: 'start' | 'ctrl' | 'end' | null;
}

function defaultArcState(): ShootingStarState {
  return {
    startPt: [155, 690],
    ctrlPt: [430, 260],
    endPt: [805, 420],
    dragKey: null,
  };
}

/**
 * Generates expressive, golden-ratio-framed comet trajectories so every Randomize click
 * produces a dynamic swoop, rising rainbow bridge, diving meteor, or crescent sweep!
 */
function randomCometArc(rng: () => number): ShootingStarState {
  const dirAngle = rng() * Math.PI * 2;
  const span = 560 + rng() * 160;
  const bend = (rng() > 0.5 ? 1 : -1) * (180 + rng() * 160);
  const ux = Math.cos(dirAngle);
  const uy = Math.sin(dirAngle);
  const nx = -uy;
  const ny = ux;

  // Offset center slightly opposite to bend so curve + big head star stay balanced near (500, 500)
  const cx = 500 - ux * 35 - nx * bend * 0.22;
  const cy = 500 - uy * 35 - ny * bend * 0.22;

  const startPt: Pt = [
    clamp(Math.round(cx - ux * span * 0.52), 120, 880),
    clamp(Math.round(cy - uy * span * 0.52), 120, 880),
  ];
  const endPt: Pt = [
    clamp(Math.round(cx + ux * span * 0.48), 210, 790),
    clamp(Math.round(cy + uy * span * 0.48), 210, 790),
  ];
  const ctrlPt: Pt = [
    clamp(Math.round(cx + nx * bend), 110, 890),
    clamp(Math.round(cy + ny * bend), 110, 890),
  ];

  return { startPt, ctrlPt, endPt, dragKey: null };
}

function evalQuad(p0: Pt, p1: Pt, p2: Pt, t: number): { x: number; y: number; nx: number; ny: number; deg: number } {
  const mt = 1 - t;
  const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
  const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
  const tx = 2 * mt * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
  const ty = 2 * mt * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
  const len = Math.hypot(tx, ty) || 1;
  return {
    x,
    y,
    nx: -ty / len,
    ny: tx / len,
    deg: (Math.atan2(ty, tx) * 180) / Math.PI,
  };
}

function buildTaperBandPath(
  p0: Pt,
  p1: Pt,
  p2: Pt,
  tStart: number,
  tEnd: number,
  vOffsetStart: number,
  vOffsetEnd: number,
  halfThickStart: number,
  halfThickEnd: number
): string {
  const steps = 42;
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const t = tStart + (tEnd - tStart) * u;
    const { x, y, nx, ny } = evalQuad(p0, p1, p2, t);
    const vMid = vOffsetStart + (vOffsetEnd - vOffsetStart) * u;
    const ease = Math.pow(u, 0.78);
    const hw = halfThickStart + (halfThickEnd - halfThickStart) * ease;
    top.push([x + nx * (vMid + hw), y + ny * (vMid + hw)]);
    bot.push([x + nx * (vMid - hw), y + ny * (vMid - hw)]);
  }
  const all = [...top, ...bot.reverse()];
  return all.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z';
}

function buildHeadEmblem(
  kind: string,
  cx: number,
  cy: number,
  radius: number,
  rotDeg: number,
  roundness: number
): string {
  if (kind === 'star4') {
    const pts: Pt[] = [];
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? radius : radius * 0.34;
      const a = (rotDeg + i * 45) * DEG2RAD;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
    return roundedPolygonFromPoints(pts, roundness, true);
  }
  if (kind === 'heart') {
    const pts: Pt[] = [];
    const steps = 48;
    const s = radius / 16.5;
    const rad = (rotDeg + 90) * DEG2RAD;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3) * s;
      const hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * s;
      pts.push([cx + hx * cos - hy * sin, cy + hx * sin + hy * cos]);
    }
    return pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z';
  }
  const pts: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.48;
    const a = (rotDeg - 90 + i * 36) * DEG2RAD;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return roundedPolygonFromPoints(pts, roundness, true);
}

export const shootingStarGenerator: GeneratorDefinition = {
  id: 'shootingStar',
  name: '流星弧线星',
  enName: 'shootingStar',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description:
    '痛车高频挂件「弧形拉线 + 多层五角星」：多道彩虹分色锥形弧线尾迹 + 同心多层套边主星 + 伴飞小星串 + 整体模切大白边',
  interactionHint: '拖拽画布上的 3 个控制圆点，可自由弯曲流星弧线轨迹与方向',
  customActions: [
    { id: 'randomArc', label: '随机流星弧轨迹', variant: 'primary' },
    { id: 'flipArc', label: '左右镜像翻转' },
    { id: 'resetArc', label: '复位默认流星弧' },
  ],
  createInitialInteractiveState: () => defaultArcState(),
  onAction(actionId, _p, rawState) {
    const state = (rawState || defaultArcState()) as ShootingStarState;
    if (actionId === 'resetArc') {
      return { interactiveState: defaultArcState() };
    }
    if (actionId === 'randomArc') {
      const rng = createRng(Math.floor(Math.random() * 99999));
      return { interactiveState: randomCometArc(rng) };
    }
    if (actionId === 'flipArc') {
      return {
        interactiveState: {
          startPt: [1000 - state.startPt[0], state.startPt[1]],
          ctrlPt: [1000 - state.ctrlPt[0], state.ctrlPt[1]],
          endPt: [1000 - state.endPt[0], state.endPt[1]],
          dragKey: null,
        },
      };
    }
    return {};
  },
  onRandomize(_nextParams, _prev, rng) {
    return { interactiveState: randomCometArc(rng) };
  },
  onCanvasInteract(ev, _p, rawState) {
    const state = (rawState || defaultArcState()) as ShootingStarState;
    if (ev.type === 'pointerdown') {
      const candidates: [ShootingStarState['dragKey'], Pt][] = [
        ['end', state.endPt],
        ['ctrl', state.ctrlPt],
        ['start', state.startPt],
      ];
      for (const [k, pt] of candidates) {
        if (Math.hypot(ev.x - pt[0], ev.y - pt[1]) <= 28) {
          return { ...state, dragKey: k };
        }
      }
      return null;
    }
    if (ev.type === 'pointermove' && ev.isDragging && state.dragKey) {
      const pt: Pt = [clamp(ev.x, 50, 950), clamp(ev.y, 50, 950)];
      if (state.dragKey === 'start') return { ...state, startPt: pt };
      if (state.dragKey === 'ctrl') return { ...state, ctrlPt: pt };
      if (state.dragKey === 'end') return { ...state, endPt: pt };
    }
    if (ev.type === 'pointerup') {
      return { ...state, dragKey: null };
    }
    return null;
  },
  params: [
    {
      key: 'headKind',
      label: '头部星章形状',
      type: 'segmented',
      options: [
        { label: '五角星 ★', value: 'star5' },
        { label: '四芒星 ✦', value: 'star4' },
        { label: '甜心 ♥', value: 'heart' },
      ],
    },
    { key: 'starRadius', label: '主星大小', type: 'slider', min: 70, max: 210, step: 2 },
    { key: 'starRound', label: '星角圆润度', type: 'slider', min: 0, max: 28, step: 1 },
    { key: 'starRings', label: '主星同心套层', type: 'slider', min: 1, max: 3, step: 1 },
    { key: 'tailBands', label: '彩虹弧线道数', type: 'slider', min: 1, max: 4, step: 1 },
    { key: 'tailWidth', label: '弧线尾部总宽', type: 'slider', min: 28, max: 150, step: 2 },
    { key: 'tailGap', label: '分道留白间隙', type: 'slider', min: 0, max: 14, step: 1 },
    { key: 'dashOrbit', label: '伴随虚线星轨', type: 'boolean' },
    { key: 'miniStars', label: '伴飞小星星数量', type: 'slider', min: 0, max: 6, step: 1 },
    { key: 'stickerBorder', label: '整体模切大白边', type: 'slider', min: 0, max: 28, step: 1 },
    { key: 'showHandles', label: '显示轨迹控制点', type: 'boolean', skipRandomize: true },
    { key: 'color1', label: '主星 / 弧线色 1', type: 'color', colorRole: 'primary' },
    { key: 'color2', label: '弧线 / 内芯色 2', type: 'color', colorRole: 'secondary' },
    { key: 'color3', label: '弧线色 3', type: 'color', colorRole: 'tertiary' },
    { key: 'outlineColor', label: '外框勾边色', type: 'color', colorRole: 'ink' },
    { key: 'seed', label: '伴飞小星排布种子', type: 'seed' },
  ],
  defaultParams: {
    headKind: 'star5',
    starRadius: 128,
    starRound: 12,
    starRings: 3,
    tailBands: 3,
    tailWidth: 86,
    tailGap: 6,
    dashOrbit: true,
    miniStars: 4,
    stickerBorder: 16,
    showHandles: true,
    color1: '#fb7185',
    color2: '#fde047',
    color3: '#60a5fa',
    outlineColor: '#f43f5e',
    seed: 108,
  },
  presets: [
    {
      name: '甜酷三色彩虹流星 (参考图同款)',
      params: {
        headKind: 'star5',
        starRadius: 128,
        starRound: 12,
        starRings: 3,
        tailBands: 3,
        tailWidth: 86,
        tailGap: 6,
        dashOrbit: true,
        miniStars: 4,
        stickerBorder: 16,
        color1: '#fb7185',
        color2: '#fde047',
        color3: '#60a5fa',
        outlineColor: '#f43f5e',
      },
    },
    {
      name: 'Y2K 电光锐角四芒彗星',
      params: {
        headKind: 'star4',
        starRadius: 145,
        starRound: 0,
        starRings: 2,
        tailBands: 2,
        tailWidth: 64,
        tailGap: 8,
        dashOrbit: true,
        miniStars: 5,
        stickerBorder: 12,
        color1: '#38bdf8',
        color2: '#e879f9',
        color3: '#a3e635',
        outlineColor: '#18181b',
      },
    },
    {
      name: '草莓甜心拖尾贴纸',
      params: {
        headKind: 'heart',
        starRadius: 120,
        starRound: 10,
        starRings: 2,
        tailBands: 3,
        tailWidth: 92,
        tailGap: 4,
        dashOrbit: true,
        miniStars: 4,
        stickerBorder: 18,
        color1: '#f43f5e',
        color2: '#fbcfe8',
        color3: '#fb923c',
        outlineColor: '#be123c',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const state = (ctx.interactiveState || defaultArcState()) as ShootingStarState;
    const p0 = state.startPt || [155, 690];
    const p1 = state.ctrlPt || [430, 260];
    const p2 = state.endPt || [805, 420];
    const rng = createRng(p.seed || 1);

    const colors = [p.color1, p.color2, p.color3, '#86efac'];
    const bands = Math.max(1, Math.round(p.tailBands));
    const totalW = p.tailWidth;
    const gap = p.tailGap;
    const eachW = Math.max(4, (totalW - gap * (bands - 1)) / bands);

    const bandItems: { d: string; color: string }[] = [];
    for (let b = 0; b < bands; b++) {
      const vCenterEnd = -totalW / 2 + eachW / 2 + b * (eachW + gap);
      const vCenterStart = vCenterEnd * 0.12;
      const tStart = b * 0.045;
      const d = buildTaperBandPath(
        p0,
        p1,
        p2,
        tStart,
        0.96,
        vCenterStart,
        vCenterEnd,
        0.8,
        eachW / 2
      );
      bandItems.push({ d, color: colors[b % colors.length] });
    }

    const headEval = evalQuad(p0, p1, p2, 1);
    const headRot = headEval.deg * 0.35;
    const outerStarD = buildHeadEmblem(
      p.headKind,
      p2[0],
      p2[1],
      p.starRadius,
      headRot,
      p.starRound
    );

    const minis: { d: string; color: string }[] = [];
    const miniCount = Math.round(p.miniStars);
    for (let m = 0; m < miniCount; m++) {
      const tm = 0.16 + (m / Math.max(1, miniCount)) * 0.68;
      const ev = evalQuad(p0, p1, p2, tm);
      const side = m % 2 === 0 ? 1 : -1;
      const dist = totalW * 0.62 + 26 + rng() * 28;
      const mx = ev.x + ev.nx * dist * side;
      const my = ev.y + ev.ny * dist * side;
      const mr = 20 + rng() * 18;
      const md =
        m % 3 === 1
          ? fourPointStarPath(mx, my, mr * 0.85, mr * 1.1, 0.22)
          : buildHeadEmblem('star5', mx, my, mr, rng() * 60, mr * 0.22);
      minis.push({ d: md, color: colors[(m + 1) % colors.length] });
    }

    if (p.stickerBorder > 0) {
      const rimW = (p.stickerBorder + 5) * 2;
      const whiteW = p.stickerBorder * 2;

      for (const b of bandItems) {
        scene.path(b.d, {
          fill: p.outlineColor,
          stroke: p.outlineColor,
          strokeWidth: rimW,
          lineJoin: 'round',
        });
      }
      scene.path(outerStarD, {
        fill: p.outlineColor,
        stroke: p.outlineColor,
        strokeWidth: rimW,
        lineJoin: 'round',
      });
      for (const m of minis) {
        scene.path(m.d, {
          fill: p.outlineColor,
          stroke: p.outlineColor,
          strokeWidth: rimW * 0.78,
          lineJoin: 'round',
        });
      }

      for (const b of bandItems) {
        scene.path(b.d, {
          fill: '#ffffff',
          stroke: '#ffffff',
          strokeWidth: whiteW,
          lineJoin: 'round',
        });
      }
      scene.path(outerStarD, {
        fill: '#ffffff',
        stroke: '#ffffff',
        strokeWidth: whiteW,
        lineJoin: 'round',
      });
      for (const m of minis) {
        scene.path(m.d, {
          fill: '#ffffff',
          stroke: '#ffffff',
          strokeWidth: whiteW * 0.78,
          lineJoin: 'round',
        });
      }
    }

    for (const b of bandItems) {
      scene.path(b.d, { fill: b.color });
    }

    if (p.dashOrbit) {
      const orbitPts: Pt[] = [];
      for (let i = 0; i <= 36; i++) {
        const u = i / 36;
        const ev = evalQuad(p0, p1, p2, u * 0.9);
        const off = -(totalW * 0.5 + 22) * Math.pow(u, 0.55);
        orbitPts.push([ev.x + ev.nx * off, ev.y + ev.ny * off]);
      }
      scene.polyline(orbitPts, false, {
        stroke: p.color1,
        strokeWidth: 3.5,
        dashArray: [10, 9],
        lineCap: 'round',
      });
    }

    if (p.stickerBorder > 0) {
      scene.path(outerStarD, {
        fill: '#ffffff',
        stroke: '#ffffff',
        strokeWidth: Math.max(12, p.stickerBorder * 1.15),
        lineJoin: 'round',
      });
    }

    scene.path(outerStarD, { fill: p.color1 });

    if (p.starRings >= 2) {
      const midStarWhite = buildHeadEmblem(
        p.headKind,
        p2[0],
        p2[1],
        p.starRadius * 0.72,
        headRot,
        p.starRound * 0.72
      );
      scene.path(midStarWhite, { fill: '#ffffff' });

      const innerColorStar = buildHeadEmblem(
        p.headKind,
        p2[0],
        p2[1],
        p.starRadius * 0.54,
        headRot,
        p.starRound * 0.54
      );
      scene.path(innerColorStar, { fill: p.starRings >= 3 ? p.color2 : p.color3 });
    }

    if (p.starRings >= 3) {
      const coreStar = buildHeadEmblem(
        p.headKind,
        p2[0],
        p2[1],
        p.starRadius * 0.28,
        headRot,
        p.starRound * 0.3
      );
      scene.path(coreStar, { fill: '#ffffff' });
    }

    for (const m of minis) {
      scene.path(m.d, { fill: m.color });
    }

    if (p.showHandles) {
      scene.polyline([p0, p1, p2], false, {
        stroke: '#fbbf24',
        strokeWidth: 1.5,
        dashArray: [5, 5],
        strokeOpacity: 0.7,
        guideOnly: true,
      });
      for (const [hx, hy] of [p0, p1, p2]) {
        scene.circle(hx, hy, 8.5, {
          fill: '#fbbf24',
          stroke: '#ffffff',
          strokeWidth: 2.2,
          guideOnly: true,
        });
      }
    }

    return scene;
  },
};
