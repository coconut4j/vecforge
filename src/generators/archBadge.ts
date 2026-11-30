import { clamp, DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface ArchBadgeState {
  starOffset?: [number, number];
  isDragging?: boolean;
}

/**
 * Builds an exact concentric-insettable frame path centered at (cx, cy) with width w, height h.
 */
function buildFramePath(
  type: string,
  cx: number,
  cy: number,
  w: number,
  h: number,
  bottomRadius: number,
  notchRadius: number
): string {
  const hw = Math.max(12, w / 2);
  const hh = Math.max(12, h / 2);
  const x0 = cx - hw;
  const x1 = cx + hw;
  const y0 = cy - hh;
  const y1 = cy + hh;

  if (type === 'arch') {
    // Semicircular arch on top (radius = hw), rounded bottom corners
    const rTop = Math.min(hw, hh * 0.95);
    const archCenterY = y0 + rTop;
    const rb = clamp(bottomRadius, 0, Math.min(hw, y1 - archCenterY));
    const parts: string[] = [];
    // Start at left spring point of top arch
    parts.push(`M ${fmt(x0)} ${fmt(archCenterY)}`);
    // Top semicircular arch (if rTop < hw, flat top segment between quarter arcs, here hw <= hh usually)
    if (rTop >= hw - 0.5) {
      parts.push(`A ${fmt(hw)} ${fmt(hw)} 0 0 1 ${fmt(x1)} ${fmt(archCenterY)}`);
    } else {
      parts.push(`A ${fmt(rTop)} ${fmt(rTop)} 0 0 1 ${fmt(x0 + rTop)} ${fmt(y0)}`);
      parts.push(`H ${fmt(x1 - rTop)}`);
      parts.push(`A ${fmt(rTop)} ${fmt(rTop)} 0 0 1 ${fmt(x1)} ${fmt(archCenterY)}`);
    }
    // Right wall down to bottom-right corner
    if (rb > 0.5) {
      parts.push(`V ${fmt(y1 - rb)}`);
      parts.push(`A ${fmt(rb)} ${fmt(rb)} 0 0 1 ${fmt(x1 - rb)} ${fmt(y1)}`);
      parts.push(`H ${fmt(x0 + rb)}`);
      parts.push(`A ${fmt(rb)} ${fmt(rb)} 0 0 1 ${fmt(x0)} ${fmt(y1 - rb)}`);
    } else {
      parts.push(`V ${fmt(y1)}`);
      parts.push(`H ${fmt(x0)}`);
    }
    parts.push('Z');
    return parts.join(' ');
  }

  if (type === 'pill') {
    const r = Math.min(hw, hh);
    return [
      `M ${fmt(x0 + r)} ${fmt(y0)}`,
      `H ${fmt(x1 - r)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x1)} ${fmt(y0 + r)}`,
      `V ${fmt(y1 - r)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x1 - r)} ${fmt(y1)}`,
      `H ${fmt(x0 + r)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x0)} ${fmt(y1 - r)}`,
      `V ${fmt(y0 + r)}`,
      `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x0 + r)} ${fmt(y0)}`,
      'Z',
    ].join(' ');
  }

  if (type === 'ticket') {
    // Cinema ticket with inward-curving circular corner notches!
    const rn = clamp(notchRadius, 10, Math.min(hw * 0.45, hh * 0.35));
    return [
      `M ${fmt(x0 + rn)} ${fmt(y0)}`,
      `H ${fmt(x1 - rn)}`,
      `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x1)} ${fmt(y0 + rn)}`,
      `V ${fmt(y1 - rn)}`,
      `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x1 - rn)} ${fmt(y1)}`,
      `H ${fmt(x0 + rn)}`,
      `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x0)} ${fmt(y1 - rn)}`,
      `V ${fmt(y0 + rn)}`,
      `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x0 + rn)} ${fmt(y0)}`,
      'Z',
    ].join(' ');
  }

  if (type === 'stamp') {
    // Postage stamp with semicircular perforations around all 4 edges
    const perfStep = 44;
    const nx = Math.max(3, Math.round(w / perfStep));
    const ny = Math.max(4, Math.round(h / perfStep));
    const dx = w / nx;
    const dy = h / ny;
    const pr = Math.min(dx, dy) * 0.26;
    const cmds: string[] = [`M ${fmt(x0)} ${fmt(y0)}`];

    // Top edge: left -> right
    for (let i = 0; i < nx; i++) {
      const sx = x0 + i * dx;
      const mx = sx + dx / 2;
      cmds.push(`H ${fmt(mx - pr)}`);
      cmds.push(`A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(mx + pr)} ${fmt(y0)}`);
    }
    cmds.push(`H ${fmt(x1)}`);

    // Right edge: top -> bottom
    for (let i = 0; i < ny; i++) {
      const sy = y0 + i * dy;
      const my = sy + dy / 2;
      cmds.push(`V ${fmt(my - pr)}`);
      cmds.push(`A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(x1)} ${fmt(my + pr)}`);
    }
    cmds.push(`V ${fmt(y1)}`);

    // Bottom edge: right -> left
    for (let i = 0; i < nx; i++) {
      const sx = x1 - i * dx;
      const mx = sx - dx / 2;
      cmds.push(`H ${fmt(mx + pr)}`);
      cmds.push(`A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(mx - pr)} ${fmt(y1)}`);
    }
    cmds.push(`H ${fmt(x0)}`);

    // Left edge: bottom -> top
    for (let i = 0; i < ny; i++) {
      const sy = y1 - i * dy;
      const my = sy - dy / 2;
      cmds.push(`V ${fmt(my + pr)}`);
      cmds.push(`A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(x0)} ${fmt(my - pr)}`);
    }
    cmds.push(`V ${fmt(y0)} Z`);
    return cmds.join(' ');
  }

  // Heraldic shield
  const shoulderY = y0 + h * 0.12;
  const waistY = y0 + h * 0.56;
  return [
    `M ${fmt(cx)} ${fmt(y0)}`,
    `Q ${fmt(cx + hw * 0.52)} ${fmt(shoulderY)} ${fmt(x1)} ${fmt(y0 + h * 0.08)}`,
    `V ${fmt(waistY)}`,
    `Q ${fmt(x1)} ${fmt(y1 - h * 0.16)} ${fmt(cx)} ${fmt(y1)}`,
    `Q ${fmt(x0)} ${fmt(y1 - h * 0.16)} ${fmt(x0)} ${fmt(waistY)}`,
    `V ${fmt(y0 + h * 0.08)}`,
    `Q ${fmt(cx - hw * 0.52)} ${fmt(shoulderY)} ${fmt(cx)} ${fmt(y0)}`,
    'Z',
  ].join(' ');
}

function buildEmblemPath(
  starType: string,
  cx: number,
  cy: number,
  r: number,
  innerRatio: number,
  rotDeg = -90
): string {
  if (starType === 'heart') {
    const s = r * 1.05;
    return [
      `M ${fmt(cx)} ${fmt(cy + s * 0.82)}`,
      `C ${fmt(cx - s * 0.18)} ${fmt(cy + s * 0.62)}, ${fmt(cx - s)} ${fmt(cy + s * 0.1)}, ${fmt(cx - s)} ${fmt(cy - s * 0.32)}`,
      `C ${fmt(cx - s)} ${fmt(cy - s * 0.78)}, ${fmt(cx - s * 0.42)} ${fmt(cy - s * 0.95)}, ${fmt(cx)} ${fmt(cy - s * 0.42)}`,
      `C ${fmt(cx + s * 0.42)} ${fmt(cy - s * 0.95)}, ${fmt(cx + s)} ${fmt(cy - s * 0.78)}, ${fmt(cx + s)} ${fmt(cy - s * 0.32)}`,
      `C ${fmt(cx + s)} ${fmt(cy + s * 0.1)}, ${fmt(cx + s * 0.18)} ${fmt(cy + s * 0.62)}, ${fmt(cx)} ${fmt(cy + s * 0.82)}`,
      'Z',
    ].join(' ');
  }

  const ptsCount = starType === 'star4' ? 4 : starType === 'star8' ? 8 : 5;
  const ir =
    starType === 'star4'
      ? r * Math.min(0.45, innerRatio * 0.68)
      : r * innerRatio;
  const cmds: string[] = [];
  for (let i = 0; i < ptsCount * 2; i++) {
    const rad = i % 2 === 0 ? r : ir;
    const a = (rotDeg + (180 / ptsCount) * i) * DEG2RAD;
    const px = cx + rad * Math.cos(a);
    const py = cy + rad * Math.sin(a);
    cmds.push(`${i === 0 ? 'M' : 'L'} ${fmt(px)} ${fmt(py)}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

function buildRibbonPath(cx: number, cy: number, w: number, h: number): {
  main: string;
  wings: string[];
} {
  const hw = w / 2;
  const hh = h / 2;
  const wingW = Math.max(36, h * 0.68);
  const wingDrop = h * 0.22;
  const notch = wingW * 0.42;

  const leftWing = [
    `M ${fmt(cx - hw + 12)} ${fmt(cy - hh + wingDrop)}`,
    `H ${fmt(cx - hw - wingW)}`,
    `L ${fmt(cx - hw - wingW + notch)} ${fmt(cy + wingDrop)}`,
    `L ${fmt(cx - hw - wingW)} ${fmt(cy + hh + wingDrop)}`,
    `H ${fmt(cx - hw + 12)}`,
    'Z',
  ].join(' ');

  const rightWing = [
    `M ${fmt(cx + hw - 12)} ${fmt(cy - hh + wingDrop)}`,
    `H ${fmt(cx + hw + wingW)}`,
    `L ${fmt(cx + hw + wingW - notch)} ${fmt(cy + wingDrop)}`,
    `L ${fmt(cx + hw + wingW)} ${fmt(cy + hh + wingDrop)}`,
    `H ${fmt(cx + hw - 12)}`,
    'Z',
  ].join(' ');

  const r = 10;
  const main = [
    `M ${fmt(cx - hw + r)} ${fmt(cy - hh)}`,
    `H ${fmt(cx + hw - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(cx + hw)} ${fmt(cy - hh + r)}`,
    `V ${fmt(cy + hh - r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(cx + hw - r)} ${fmt(cy + hh)}`,
    `H ${fmt(cx - hw + r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(cx - hw)} ${fmt(cy + hh - r)}`,
    `V ${fmt(cy - hh + r)}`,
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(cx - hw + r)} ${fmt(cy - hh)}`,
    'Z',
  ].join(' ');

  return { main, wings: [leftWing, rightWing] };
}

export const archBadgeGenerator: GeneratorDefinition = {
  id: 'archBadge',
  name: '拱门徽章',
  enName: 'archBadge',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description: '五角星/四芒星与圆拱门矩形、内凹票根、邮票框的参数化穿插组合，自动计算同心内缩框、留白切口与放射底纹',
  interactionHint: '在画布上按住鼠标可直接拖动主星芒的位置（实现破框偏心构图）',
  customActions: [{ id: 'resetStarPos', label: '星芒复位回正' }],
  createInitialInteractiveState: (): ArchBadgeState => ({
    starOffset: [0, 0],
    isDragging: false,
  }),
  onAction(actionId) {
    if (actionId === 'resetStarPos') {
      return { interactiveState: { starOffset: [0, 0], isDragging: false } };
    }
    return {};
  },
  onRandomize(_nextParams, _prev, rng) {
    // 65% classic centered emblem, 35% editorial crown/offset tension
    const offset: [number, number] =
      rng() < 0.65
        ? [0, 0]
        : [0, Math.round((rng() < 0.5 ? -1 : 1) * (24 + rng() * 44))];
    return { interactiveState: { starOffset: offset, isDragging: false } };
  },
  onCanvasInteract(ev, _p, rawState) {
    const state = (rawState || {}) as ArchBadgeState;
    if (ev.type === 'pointerdown') {
      return {
        ...state,
        isDragging: true,
        starOffset: [clamp(ev.x - 500, -380, 380), clamp(ev.y - 500, -400, 400)],
      };
    }
    if (ev.type === 'pointermove' && ev.isDragging && state.isDragging) {
      return {
        ...state,
        starOffset: [clamp(ev.x - 500, -380, 380), clamp(ev.y - 500, -400, 400)],
      };
    }
    if (ev.type === 'pointerup') {
      return { ...state, isDragging: false };
    }
    return null;
  },
  params: [
    {
      key: 'frameType',
      label: '主体外框造型',
      type: 'segmented',
      options: [
        { label: '圆拱门', value: 'arch' },
        { label: '双拱胶囊', value: 'pill' },
        { label: '内凹票根', value: 'ticket' },
        { label: '邮票齿孔', value: 'stamp' },
        { label: '纹章盾牌', value: 'shield' },
      ],
    },
    { key: 'frameWidth', label: '外框宽度', type: 'slider', min: 280, max: 760, step: 10 },
    { key: 'frameHeight', label: '外框高度', type: 'slider', min: 340, max: 820, step: 10 },
    {
      key: 'bottomRadius',
      label: '底部圆角半径',
      type: 'slider',
      min: 0,
      max: 160,
      step: 4,
      visibleWhen: (p) => p.frameType === 'arch',
    },
    {
      key: 'notchRadius',
      label: '票根内凹缺口半径',
      type: 'slider',
      min: 20,
      max: 110,
      step: 2,
      visibleWhen: (p) => p.frameType === 'ticket',
    },

    // Star / Emblem combination
    {
      key: 'starType',
      label: '组合徽标图形',
      type: 'segmented',
      options: [
        { label: '五角星 ★', value: 'star5' },
        { label: '四芒星 ✦', value: 'star4' },
        { label: '八芒星 ✴', value: 'star8' },
        { label: '爱心 ♥', value: 'heart' },
      ],
    },
    {
      key: 'starLayout',
      label: '星芒穿插布局',
      type: 'segmented',
      options: [
        { label: '拱顶皇冠', value: 'topCrown' },
        { label: '中心破框', value: 'centerHero' },
        { label: '拱弧环绕', value: 'archOrbit' },
        { label: '上下对称', value: 'topBottom' },
        { label: '鼠标自由拖', value: 'freeDrag' },
      ],
    },
    { key: 'starSize', label: '主星芒尺寸', type: 'slider', min: 36, max: 280, step: 4 },
    {
      key: 'starInnerRatio',
      label: '星角胖瘦比例',
      type: 'slider',
      min: 0.24,
      max: 0.62,
      step: 0.02,
      visibleWhen: (p) => p.starType !== 'heart',
    },
    { key: 'starHaloGap', label: '星芒穿插留白宽度', type: 'slider', min: 0, max: 32, step: 2 },

    // Inner frame & decorative texture
    { key: 'showInset', label: '同心等距内缩框', type: 'boolean' },
    {
      key: 'insetMargin',
      label: '内缩框边距',
      type: 'slider',
      min: 14,
      max: 64,
      step: 2,
      visibleWhen: (p) => p.showInset,
    },
    {
      key: 'insetDashed',
      label: '内缩框使用虚点线',
      type: 'boolean',
      visibleWhen: (p) => p.showInset,
    },
    {
      key: 'innerPattern',
      label: '框内装饰底纹',
      type: 'segmented',
      options: [
        { label: '太阳放射线', value: 'sunburst' },
        { label: '瑞士方格', value: 'grid' },
        { label: '复古斜纹', value: 'stripes' },
        { label: '纯净留白', value: 'none' },
      ],
    },
    { key: 'showRibbon', label: '底部横跨燕尾飘带', type: 'boolean' },

    // Styling & Colors
    { key: 'strokeWidth', label: '线条描边粗细', type: 'slider', min: 2, max: 14, step: 0.5 },
    { key: 'bgFill', label: '框体底色', type: 'color' },
    { key: 'accentColor', label: '星芒强调色', type: 'color' },
    { key: 'strokeColor', label: '线条与边框色', type: 'color' },
    { key: 'haloColor', label: '穿插切口留白色', type: 'color' },
    { key: 'dropShadow', label: '整体波普硬投影', type: 'boolean' },
    {
      key: 'shadowOffset',
      label: '硬投影偏移',
      type: 'slider',
      min: 6,
      max: 32,
      step: 2,
      visibleWhen: (p) => p.dropShadow,
    },
  ],
  defaultParams: {
    frameType: 'arch',
    frameWidth: 500,
    frameHeight: 660,
    bottomRadius: 24,
    notchRadius: 52,
    starType: 'star5',
    starLayout: 'topCrown',
    starSize: 96,
    starInnerRatio: 0.42,
    starHaloGap: 14,
    showInset: true,
    insetMargin: 28,
    insetDashed: true,
    innerPattern: 'sunburst',
    showRibbon: true,
    strokeWidth: 5,
    bgFill: '#18181b',
    accentColor: '#facc15',
    strokeColor: '#f4f4f5',
    haloColor: '#09090b',
    dropShadow: true,
    shadowOffset: 14,
  },
  presets: [
    {
      name: '经典五角星 + 圆拱门徽章',
      params: {
        frameType: 'arch',
        frameWidth: 500,
        frameHeight: 660,
        bottomRadius: 24,
        starType: 'star5',
        starLayout: 'topCrown',
        starSize: 96,
        starInnerRatio: 0.42,
        starHaloGap: 14,
        showInset: true,
        insetMargin: 28,
        insetDashed: true,
        innerPattern: 'sunburst',
        showRibbon: true,
        strokeWidth: 5,
        bgFill: '#18181b',
        accentColor: '#facc15',
        strokeColor: '#f4f4f5',
        haloColor: '#09090b',
        dropShadow: true,
        shadowOffset: 14,
      },
    },
    {
      name: 'Y2K 巨型四芒星破框胶囊',
      params: {
        frameType: 'pill',
        frameWidth: 420,
        frameHeight: 700,
        starType: 'star4',
        starLayout: 'centerHero',
        starSize: 250,
        starInnerRatio: 0.34,
        starHaloGap: 16,
        showInset: true,
        insetMargin: 24,
        insetDashed: false,
        innerPattern: 'grid',
        showRibbon: false,
        strokeWidth: 5,
        bgFill: '#312e81',
        accentColor: '#38bdf8',
        strokeColor: '#ffffff',
        haloColor: '#09090b',
        dropShadow: true,
        shadowOffset: 16,
      },
    },
    {
      name: '复古电影院内凹票根',
      params: {
        frameType: 'ticket',
        frameWidth: 680,
        frameHeight: 440,
        notchRadius: 56,
        starType: 'star5',
        starLayout: 'topBottom',
        starSize: 64,
        starInnerRatio: 0.44,
        starHaloGap: 12,
        showInset: true,
        insetMargin: 26,
        insetDashed: true,
        innerPattern: 'stripes',
        showRibbon: false,
        strokeWidth: 4.5,
        bgFill: '#f43f5e',
        accentColor: '#facc15',
        strokeColor: '#fff1f2',
        haloColor: '#09090b',
        dropShadow: true,
        shadowOffset: 14,
      },
    },
    {
      name: '拱弧环星邮票贴纸',
      params: {
        frameType: 'stamp',
        frameWidth: 540,
        frameHeight: 640,
        starType: 'star8',
        starLayout: 'archOrbit',
        starSize: 68,
        starInnerRatio: 0.42,
        starHaloGap: 10,
        showInset: true,
        insetMargin: 36,
        insetDashed: false,
        innerPattern: 'sunburst',
        showRibbon: true,
        strokeWidth: 4,
        bgFill: '#065f46',
        accentColor: '#fb923c',
        strokeColor: '#ecfdf5',
        haloColor: '#09090b',
        dropShadow: true,
        shadowOffset: 12,
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = p.showRibbon ? 485 : 500;
    const w = p.frameWidth;
    const h = p.frameHeight;
    const sw = p.strokeWidth;

    const state = (ctx.interactiveState || {}) as ArchBadgeState;
    const [dragDx, dragDy] = state.starOffset || [0, 0];

    const outerPath = buildFramePath(
      p.frameType,
      cx,
      cy,
      w,
      h,
      p.bottomRadius ?? 20,
      p.notchRadius ?? 48
    );

    const inset = p.showInset ? p.insetMargin : 18;
    const innerW = Math.max(60, w - inset * 2);
    const innerH = Math.max(60, h - inset * 2);
    const innerBottomR = Math.max(0, (p.bottomRadius ?? 20) - inset);
    const innerNotchR =
      p.frameType === 'ticket' ? (p.notchRadius ?? 48) + inset * 0.65 : 48;
    const innerPath = buildFramePath(
      p.frameType === 'stamp' ? 'pill' : p.frameType,
      cx,
      cy,
      innerW,
      innerH,
      innerBottomR,
      innerNotchR
    );

    // Determine emblem star instances: { x, y, r, rot }
    const stars: { x: number; y: number; r: number; rot: number }[] = [];
    const topY = cy - h / 2;
    const botY = cy + h / 2;

    if (p.starLayout === 'freeDrag' || (dragDx !== 0 || dragDy !== 0)) {
      const baseX = cx + dragDx;
      const baseY = (p.starLayout === 'topCrown' ? topY + dragDy : cy + dragDy);
      stars.push({ x: baseX, y: baseY, r: p.starSize, rot: -90 });
    } else if (p.starLayout === 'topCrown') {
      stars.push({ x: cx, y: topY + 6, r: p.starSize, rot: -90 });
      // Two smaller companion stars flanking the arch shoulders
      const sideAngle = 42 * DEG2RAD;
      const archR = w / 2;
      const archCy = topY + Math.min(w / 2, h * 0.45);
      stars.push({
        x: cx - Math.sin(sideAngle) * archR,
        y: archCy - Math.cos(sideAngle) * archR,
        r: p.starSize * 0.44,
        rot: -90 - 18,
      });
      stars.push({
        x: cx + Math.sin(sideAngle) * archR,
        y: archCy - Math.cos(sideAngle) * archR,
        r: p.starSize * 0.44,
        rot: -90 + 18,
      });
    } else if (p.starLayout === 'centerHero') {
      stars.push({ x: cx, y: cy - h * 0.04, r: p.starSize, rot: -90 });
    } else if (p.starLayout === 'topBottom') {
      stars.push({ x: cx, y: topY, r: p.starSize, rot: -90 });
      stars.push({ x: cx, y: botY, r: p.starSize * 0.85, rot: 90 });
    } else if (p.starLayout === 'archOrbit') {
      const count = 5;
      const orbitR = w / 2 + p.starSize * 0.25;
      const archCy = topY + Math.min(w / 2, h * 0.42);
      for (let i = 0; i < count; i++) {
        const deg = -150 + (120 / (count - 1)) * i;
        const rad = deg * DEG2RAD;
        stars.push({
          x: cx + Math.cos(rad) * orbitR,
          y: archCy + Math.sin(rad) * orbitR,
          r: i === 2 ? p.starSize : p.starSize * 0.68,
          rot: -90,
        });
      }
    }

    const starPaths = stars.map((s) =>
      buildEmblemPath(p.starType, s.x, s.y, s.r, p.starInnerRatio ?? 0.42, s.rot)
    );

    const ribbonY = cy + h / 2 - 22;
    const ribbon = p.showRibbon ? buildRibbonPath(cx, ribbonY, w * 0.88, 76) : null;

    // 1. Unified Pop Offset Hard Shadow (Frame + Ribbon + Stars)
    if (p.dropShadow) {
      const off = p.shadowOffset;
      const shadowTf = { translateX: off, translateY: off };
      scene.path(outerPath, {
        fill: p.strokeColor,
        fillOpacity: 0.22,
        stroke: p.haloColor,
        strokeWidth: sw + 4,
        lineJoin: 'round',
        transform: shadowTf,
      });
      scene.path(outerPath, {
        fill: p.haloColor,
        transform: shadowTf,
      });
      if (ribbon) {
        for (const wing of ribbon.wings) {
          scene.path(wing, { fill: p.haloColor, transform: shadowTf });
        }
        scene.path(ribbon.main, { fill: p.haloColor, transform: shadowTf });
      }
      for (const sd of starPaths) {
        scene.path(sd, {
          fill: p.haloColor,
          stroke: p.haloColor,
          strokeWidth: p.starHaloGap > 0 ? p.starHaloGap : sw,
          lineJoin: 'round',
          transform: shadowTf,
        });
      }
    }

    // 2. Main Outer Frame Fill & Stroke
    scene.path(outerPath, {
      fill: p.bgFill,
      stroke: p.strokeColor,
      strokeWidth: sw,
      lineJoin: 'round',
    });

    // 3. Clipped Interior Decorative Pattern inside Inner Frame!
    if (p.innerPattern !== 'none') {
      const clipId = scene.addClipPath('arch-inner-clip', innerPath);
      const focalX = stars[0] ? stars[0].x : cx;
      const focalY =
        p.starLayout === 'centerHero' && stars[0]
          ? stars[0].y
          : cy - h * 0.12;

      if (p.innerPattern === 'sunburst') {
        const rayCount = 28;
        for (let i = 0; i < rayCount; i++) {
          const a1 = ((360 / rayCount) * i * Math.PI) / 180;
          const a2 = ((360 / rayCount) * (i + 0.42) * Math.PI) / 180;
          const R = 950;
          const dRay = [
            `M ${fmt(focalX)} ${fmt(focalY)}`,
            `L ${fmt(focalX + Math.cos(a1) * R)} ${fmt(focalY + Math.sin(a1) * R)}`,
            `L ${fmt(focalX + Math.cos(a2) * R)} ${fmt(focalY + Math.sin(a2) * R)}`,
            'Z',
          ].join(' ');
          scene.path(dRay, {
            fill: p.strokeColor,
            fillOpacity: 0.11,
            clipId,
          });
        }
      } else if (p.innerPattern === 'grid') {
        const step = 42;
        const gx0 = cx - innerW / 2;
        const gy0 = cy - innerH / 2;
        const linesD: string[] = [];
        for (let x = gx0; x <= gx0 + innerW; x += step) {
          linesD.push(`M ${fmt(x)} ${fmt(gy0)} V ${fmt(gy0 + innerH)}`);
        }
        for (let y = gy0; y <= gy0 + innerH; y += step) {
          linesD.push(`M ${fmt(gx0)} ${fmt(y)} H ${fmt(gx0 + innerW)}`);
        }
        scene.path(linesD.join(' '), {
          stroke: p.strokeColor,
          strokeWidth: 1.5,
          strokeOpacity: 0.18,
          clipId,
        });
      } else if (p.innerPattern === 'stripes') {
        const step = 28;
        const linesD: string[] = [];
        for (let t = -800; t <= 800; t += step) {
          linesD.push(`M ${fmt(cx + t - 400)} ${fmt(cy + 500)} L ${fmt(cx + t + 400)} ${fmt(cy - 500)}`);
        }
        scene.path(linesD.join(' '), {
          stroke: p.strokeColor,
          strokeWidth: 6,
          strokeOpacity: 0.12,
          clipId,
        });
      }
    }

    // 4. Concentric Inset Frame Border (plus ticket tear line if ticket!)
    if (p.showInset) {
      scene.path(innerPath, {
        fill: 'none',
        stroke: p.strokeColor,
        strokeWidth: Math.max(1.5, sw * 0.55),
        strokeOpacity: 0.85,
        dashArray: p.insetDashed ? [12, 9, 2, 9] : undefined,
        lineCap: 'round',
        lineJoin: 'round',
      });
    }

    if (p.frameType === 'ticket') {
      // Classic cinema ticket stub perforation line on the right 26%
      const stubX = cx + w * 0.24;
      scene.line(stubX, cy - innerH / 2 + 10, stubX, cy + innerH / 2 - 10, {
        stroke: p.strokeColor,
        strokeWidth: Math.max(2, sw * 0.55),
        strokeOpacity: 0.7,
        dashArray: [8, 10],
        lineCap: 'round',
      });
    }

    // 5. Optional Bottom Ribbon Banner
    if (ribbon) {
      for (const wing of ribbon.wings) {
        scene.path(wing, {
          fill: p.bgFill,
          stroke: p.strokeColor,
          strokeWidth: sw * 0.9,
          lineJoin: 'round',
        });
      }
      // Halo behind main ribbon bar
      if (p.starHaloGap > 0) {
        scene.path(ribbon.main, {
          fill: p.haloColor,
          stroke: p.haloColor,
          strokeWidth: p.starHaloGap,
          lineJoin: 'round',
        });
      }
      scene.path(ribbon.main, {
        fill: p.accentColor,
        stroke: p.strokeColor,
        strokeWidth: sw,
        lineJoin: 'round',
      });
    }

    // 6. Star / Emblem Layer with Boolean-style Knockout Halo!
    for (const sd of starPaths) {
      if (p.starHaloGap > 0) {
        scene.path(sd, {
          fill: p.haloColor,
          stroke: p.haloColor,
          strokeWidth: p.starHaloGap * 2 + sw,
          lineJoin: 'round',
        });
      }
      scene.path(sd, {
        fill: p.accentColor,
        stroke: p.strokeColor,
        strokeWidth: sw,
        lineJoin: 'round',
      });
    }

    return scene;
  },
};
