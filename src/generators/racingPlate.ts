import { clamp, createRng, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface BadgeScatterPose {
  nx: number;
  ny: number;
  rotDeg: number;
}

interface RacingPlateInteractiveState {
  /** Custom half-width / half-height for index badge (`doorNumber`) in [0..1] artboard coords */
  boxHalfW: number;
  boxHalfH: number;
  /** Individual draggable positions & angles for multi-badge scatter mode */
  scatterPoses: BadgeScatterPose[];
  dragTarget: null | 'boxCorner' | { badgeIdx: number };
}

function buildScatterPoses(seed: number, count = 8): BadgeScatterPose[] {
  const rng = createRng(seed);
  const out: BadgeScatterPose[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    out.push({
      nx: clamp(0.32 + col * 0.36 + (rng() - 0.5) * 0.14, 0.16, 0.84),
      ny: clamp(0.24 + row * 0.19 + (rng() - 0.5) * 0.08, 0.14, 0.86),
      rotDeg: Math.round((rng() - 0.5) * 26),
    });
  }
  return out;
}

function defaultPlateState(seed = 8686): RacingPlateInteractiveState {
  return {
    boxHalfW: 0.25,
    boxHalfH: 0.32,
    scatterPoses: buildScatterPoses(seed),
    dragTarget: null,
  };
}

function drawSingleSponsorDecal(
  scene: SceneBuilder,
  label: string,
  styleIdx: number,
  cx: number,
  cy: number,
  boxW: number,
  boxH: number,
  rotDeg: number,
  primary: string,
  secondary: string,
  accent: string,
  ink: string,
  sticker: string,
  dieCut: boolean
) {
  const variant = styleIdx % 5;
  const fSize = clamp(
    Math.round(Math.min(boxH * 0.52, (boxW * 1.42) / Math.max(4, label.length))),
    14,
    48
  );
  const tf = Math.abs(rotDeg) > 0.1 ? { rotateDeg: rotDeg, rotateCx: cx, rotateCy: cy } : undefined;

  if (dieCut) {
    scene.rect(cx - boxW * 0.5 - 5, cy - boxH * 0.5 - 5, boxW + 10, boxH + 10, 8, {
      fill: sticker,
      stroke: ink,
      strokeWidth: 2,
      transform: tf,
    });
  }

  if (variant === 0) {
    const stripeW = boxW * 0.16;
    const skew = boxH * 0.28;
    scene.rect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, 4, {
      fill: ink,
      transform: tf,
    });
    scene.path(
      `M ${fmt(cx - boxW * 0.46 + skew)} ${fmt(cy - boxH * 0.38)} L ${fmt(cx - boxW * 0.46 + stripeW + skew)} ${fmt(cy - boxH * 0.38)} L ${fmt(cx - boxW * 0.46 + stripeW)} ${fmt(cy + boxH * 0.38)} L ${fmt(cx - boxW * 0.46)} ${fmt(cy + boxH * 0.38)} Z`,
      { fill: primary, transform: tf }
    );
    scene.path(
      `M ${fmt(cx - boxW * 0.46 + stripeW * 1.2 + skew)} ${fmt(cy - boxH * 0.38)} L ${fmt(cx - boxW * 0.46 + stripeW * 1.7 + skew)} ${fmt(cy - boxH * 0.38)} L ${fmt(cx - boxW * 0.46 + stripeW * 1.7)} ${fmt(cy + boxH * 0.38)} L ${fmt(cx - boxW * 0.46 + stripeW * 1.2)} ${fmt(cy + boxH * 0.38)} Z`,
      { fill: accent, transform: tf }
    );
    scene.text(
      {
        content: label,
        x: cx + stripeW * 0.55,
        y: cy,
        fontSize: fSize,
        fontWeight: 900,
        italic: true,
        letterSpacing: 1.5,
        anchor: 'middle',
      },
      { fill: sticker, transform: tf }
    );
  } else if (variant === 1) {
    scene.rect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, boxH * 0.48, {
      fill: primary,
      stroke: ink,
      strokeWidth: 3.5,
      transform: tf,
    });
    scene.rect(
      cx - boxW * 0.5 + 6,
      cy - boxH * 0.5 + 6,
      boxW - 12,
      boxH - 12,
      (boxH - 12) * 0.48,
      {
        stroke: sticker,
        strokeWidth: 2,
        transform: tf,
      }
    );
    scene.text(
      {
        content: label,
        x: cx,
        y: cy,
        fontSize: fSize * 0.94,
        fontWeight: 900,
        letterSpacing: 2,
        anchor: 'middle',
      },
      { fill: sticker, transform: tf }
    );
  } else if (variant === 2) {
    scene.line(cx - boxW * 0.48, cy - boxH * 0.42, cx + boxW * 0.48, cy - boxH * 0.42, {
      stroke: secondary,
      strokeWidth: 4,
      transform: tf,
    });
    scene.line(cx - boxW * 0.48, cy + boxH * 0.42, cx + boxW * 0.48, cy + boxH * 0.42, {
      stroke: primary,
      strokeWidth: 4,
      transform: tf,
    });
    scene.text(
      {
        content: label,
        x: cx,
        y: cy,
        fontSize: fSize * 1.05,
        fontWeight: 900,
        italic: true,
        letterSpacing: 2.5,
        anchor: 'middle',
      },
      {
        fill: sticker,
        stroke: ink,
        strokeWidth: 5,
        lineJoin: 'round',
        transform: tf,
      }
    );
  } else if (variant === 3) {
    scene.rect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH, 4, {
      fill: sticker,
      stroke: ink,
      strokeWidth: 3,
      transform: tf,
    });
    const chkSize = boxH * 0.25;
    const chkX0 = cx + boxW * 0.5 - chkSize * 2.4;
    const chkY0 = cy - boxH * 0.5 + 3;
    const chkD: string[] = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 2; c++) {
        if ((r + c) % 2 === 0) {
          chkD.push(
            `M ${fmt(chkX0 + c * chkSize)} ${fmt(chkY0 + r * chkSize)} h ${fmt(chkSize)} v ${fmt(chkSize)} h ${fmt(-chkSize)} Z`
          );
        }
      }
    }
    scene.path(chkD.join(' '), { fill: ink, transform: tf });
    scene.text(
      {
        content: label,
        x: cx - chkSize * 0.9,
        y: cy,
        fontSize: fSize * 0.92,
        fontWeight: 900,
        italic: true,
        letterSpacing: 1,
        anchor: 'middle',
      },
      { fill: ink, transform: tf }
    );
  } else {
    const cut = 10;
    const x = cx - boxW * 0.5;
    const y = cy - boxH * 0.5;
    const d = `M ${fmt(x + cut)} ${fmt(y)} H ${fmt(x + boxW)} V ${fmt(y + boxH - cut)} L ${fmt(x + boxW - cut)} ${fmt(y + boxH)} H ${fmt(x)} V ${fmt(y + cut)} Z`;
    scene.path(d, {
      fill: secondary,
      stroke: ink,
      strokeWidth: 3,
      transform: tf,
    });
    scene.text(
      {
        content: label,
        x: cx,
        y: cy,
        fontSize: fSize * 0.95,
        fontWeight: 900,
        italic: true,
        letterSpacing: 1.8,
        anchor: 'middle',
      },
      { fill: ink, transform: tf }
    );
  }
}

export const racingPlateGenerator: GeneratorDefinition = {
  id: 'racingPlate',
  name: '编号牌与胶囊标签组',
  enName: 'racingPlate',
  category: 'tech',
  categoryLabel: '机能与科技',
  description:
    '通用参数化编号铭牌与多版式徽章贴纸生成器：输入逗号分隔词条即可自动套用 5 种不同胶囊/斜切/反白徽章版式，支持画布自由拖拽单张贴纸',
  interactionHint:
    '编号牌模式下拖右下角点自由改长宽比例 · 自由散排模式下可直接拖动每张贴纸（按住 Shift 拖动可旋转单张贴纸）',
  customActions: [
    { id: 'rescatterBadges', label: '随机重排贴纸位置', variant: 'primary' },
    { id: 'neatGrid', label: '整齐双列排布' },
  ],
  createInitialInteractiveState: () => defaultPlateState(8686),
  onAction(actionId, p, rawState) {
    const st = (rawState || defaultPlateState(p.seed ?? 8686)) as RacingPlateInteractiveState;
    if (actionId === 'rescatterBadges') {
      const nextSeed = Math.floor(Math.random() * 99999) + 1;
      return {
        params: { ...p, plateMode: 'freeScatter', seed: nextSeed },
        interactiveState: { ...st, scatterPoses: buildScatterPoses(nextSeed), dragTarget: null },
      };
    }
    if (actionId === 'neatGrid') {
      const neat: BadgeScatterPose[] = Array.from({ length: 8 }, (_, i) => ({
        nx: i % 2 === 0 ? 0.31 : 0.69,
        ny: 0.24 + Math.floor(i / 2) * 0.18,
        rotDeg: 0,
      }));
      return {
        params: { ...p, plateMode: 'freeScatter' },
        interactiveState: { ...st, scatterPoses: neat, dragTarget: null },
      };
    }
    return {};
  },
  onRandomize(nextParams, rawState, rng, options) {
    const nums = ['01', '04', '07', '12', '26', '39', '86', '99'];
    nextParams.raceNumber = nums[Math.floor(rng() * nums.length)];
    if (nextParams.plateBgColor === nextParams.inkColor) {
      nextParams.plateBgColor = '#ffffff';
      nextParams.inkColor = '#09090b';
    }
    if (options?.lockStructure) {
      return { params: nextParams, interactiveState: rawState };
    }
    return {
      params: nextParams,
      interactiveState: {
        boxHalfW: 0.22 + rng() * 0.1,
        boxHalfH: 0.24 + rng() * 0.12,
        scatterPoses: buildScatterPoses(nextParams.seed ?? Math.floor(rng() * 9999)),
        dragTarget: null,
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultPlateState(p.seed ?? 8686)) as RacingPlateInteractiveState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const cx = W * 0.5;
    const cy = H * 0.5;

    if (ev.type === 'pointerdown') {
      if (p.plateMode === 'doorNumber') {
        const cornerX = cx + state.boxHalfW * W;
        const cornerY = cy + state.boxHalfH * H;
        if (Math.hypot(ev.x - cornerX, ev.y - cornerY) < 42) {
          return { ...state, dragTarget: 'boxCorner' };
        }
      } else if (p.plateMode === 'freeScatter') {
        const poses = state.scatterPoses || buildScatterPoses(p.seed ?? 8686);
        for (let i = poses.length - 1; i >= 0; i--) {
          const bx = poses[i].nx * W;
          const by = poses[i].ny * H;
          if (Math.abs(ev.x - bx) < 135 && Math.abs(ev.y - by) < 52) {
            return { ...state, dragTarget: { badgeIdx: i } };
          }
        }
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.dragTarget) {
      if (state.dragTarget === 'boxCorner') {
        return {
          ...state,
          boxHalfW: clamp(Math.abs(ev.x - cx) / W, 0.14, 0.44),
          boxHalfH: clamp(Math.abs(ev.y - cy) / H, 0.16, 0.44),
        };
      }
      if (typeof state.dragTarget === 'object' && 'badgeIdx' in state.dragTarget) {
        const idx = state.dragTarget.badgeIdx;
        const poses = [...(state.scatterPoses || buildScatterPoses(p.seed ?? 8686))];
        const cur = poses[idx] || { nx: 0.5, ny: 0.5, rotDeg: 0 };
        if (ev.shiftKey) {
          const ang = (Math.atan2(ev.y - cur.ny * H, ev.x - cur.nx * W) * 180) / Math.PI;
          poses[idx] = { ...cur, rotDeg: Math.round(ang) };
        } else {
          poses[idx] = {
            ...cur,
            nx: clamp(ev.x / W, 0.12, 0.88),
            ny: clamp(ev.y / H, 0.08, 0.92),
          };
        }
        return { ...state, scatterPoses: poses };
      }
    }

    if (ev.type === 'pointerup') {
      return { ...state, dragTarget: null };
    }
    return null;
  },
  params: [
    {
      key: 'plateMode',
      label: '组件排版结构',
      type: 'segmented',
      options: [
        { label: '重装编号牌', value: 'doorNumber' },
        { label: '横排徽章条', value: 'sponsorHoriz' },
        { label: '竖排标签列', value: 'sponsorVert' },
        { label: '自由散排贴纸', value: 'freeScatter' },
      ],
    },

    // --- Index Number Box Params ---
    {
      key: 'raceNumber',
      label: '核心大编号',
      type: 'text',
      quickValues: [
        { label: '01', value: '01' },
        { label: '07', value: '07' },
        { label: '26', value: '26' },
        { label: '86', value: '86' },
        { label: 'A1', value: 'A1' },
      ],
      visibleWhen: (p) => p.plateMode === 'doorNumber',
    },
    {
      key: 'classHeader',
      label: '顶栏分类标题',
      type: 'text',
      quickValues: [
        { label: 'ARCHIVE // INDEX', value: 'ARCHIVE // INDEX' },
        { label: 'EDITION // 2026', value: 'EDITION // 2026' },
        { label: 'SERIES // PRO', value: 'SERIES // PRO' },
      ],
      visibleWhen: (p) => p.plateMode === 'doorNumber',
    },
    {
      key: 'teamSub1',
      label: '中部副标题 A (可留空)',
      type: 'text',
      skipRandomize: true,
      visibleWhen: (p) => p.plateMode === 'doorNumber',
    },
    {
      key: 'teamSub2',
      label: '底部括号规格 B (可留空)',
      type: 'text',
      skipRandomize: true,
      visibleWhen: (p) => p.plateMode === 'doorNumber',
    },
    {
      key: 'slantBox',
      label: '平行斜切动感框体',
      type: 'boolean',
      randomTrueProb: 0.35,
      visibleWhen: (p) => p.plateMode === 'doorNumber',
    },

    // --- Tag / Pill Strip Params ---
    {
      key: 'sponsorList',
      label: '胶囊/徽章词条 (英文逗号 , 分隔)',
      type: 'text',
      placeholder: 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB',
      quickValues: [
        {
          label: '视觉设计词组',
          value: 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB',
        },
        {
          label: '机能档案词组',
          value: 'ARCHIVE, SYSTEM, VER.02, PROTO, CORE',
        },
        {
          label: '街头潮流词组',
          value: 'HYPER, ACID, SPARK, TOKYO, 2026',
        },
      ],
      visibleWhen: (p) => p.plateMode !== 'doorNumber',
    },
    {
      key: 'decalGap',
      label: '标签排列间距',
      type: 'slider',
      min: 8,
      max: 56,
      step: 2,
      visibleWhen: (p) => p.plateMode === 'sponsorHoriz' || p.plateMode === 'sponsorVert',
    },

    { key: 'scalePct', label: '单件缩放比例', type: 'slider', min: 55, max: 130, step: 5, unit: '%' },
    { key: 'dieCutBorder', label: '外围模切贴纸底边', type: 'boolean', randomTrueProb: 0.7 },
    { key: 'showHandles', label: '显示画布交互手柄 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '主强调色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '副徽章色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '点缀高光色', type: 'color', colorRole: 'accent' },
    { key: 'plateBgColor', label: '底板/白边色', type: 'color', colorRole: 'sticker' },
    { key: 'inkColor', label: '文字与边框墨色', type: 'color', colorRole: 'ink' },
    { key: 'seed', label: '徽章版式混排种子', type: 'seed' },
  ],
  defaultParams: {
    plateMode: 'freeScatter',
    raceNumber: '01',
    classHeader: 'ARCHIVE // INDEX',
    teamSub1: '-GRAPHIC LAB-',
    teamSub2: 'LIMITED EDITION',
    slantBox: false,
    sponsorList: 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB, 2026',
    decalGap: 20,
    scalePct: 95,
    dieCutBorder: true,
    showHandles: true,
    primaryColor: '#e11d48',
    secondaryColor: '#facc15',
    accentColor: '#38bdf8',
    plateBgColor: '#f4f4f5',
    inkColor: '#18181b',
    seed: 8686,
  },
  presets: [
    {
      name: '自由贴纸板 · 六枚多版式胶囊徽章 (可单独拖拽旋转)',
      params: {
        plateMode: 'freeScatter',
        sponsorList: 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB, 2026',
        scalePct: 95,
        dieCutBorder: true,
        primaryColor: '#ec4899',
        secondaryColor: '#14b8a6',
        accentColor: '#facc15',
        plateBgColor: '#ffffff',
        inkColor: '#18181b',
      },
      interactiveState: defaultPlateState(8686),
    },
    {
      name: '重装索引牌 · 红黑高对比编号铭牌框',
      params: {
        plateMode: 'doorNumber',
        raceNumber: '01',
        classHeader: 'ARCHIVE // INDEX',
        teamSub1: '-GRAPHIC STUDIO-',
        teamSub2: 'SERIES 2026',
        slantBox: false,
        scalePct: 95,
        dieCutBorder: true,
        primaryColor: '#e11d48',
        secondaryColor: '#f472b6',
        accentColor: '#facc15',
        plateBgColor: '#f4f4f5',
        inkColor: '#09090b',
      },
      interactiveState: defaultPlateState(1024),
    },
    {
      name: '横排页脚条 · 五联多版式徽章阵列',
      params: {
        plateMode: 'sponsorHoriz',
        sponsorList: 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB',
        decalGap: 20,
        scalePct: 95,
        dieCutBorder: true,
        primaryColor: '#6366f1',
        secondaryColor: '#2dd4bf',
        accentColor: '#facc15',
        plateBgColor: '#ffffff',
        inkColor: '#18181b',
      },
    },
    {
      name: '竖向侧栏组 · 黑橙工业标签叠阵',
      params: {
        plateMode: 'sponsorVert',
        sponsorList: 'ARCHIVE, SYSTEM, VER.02, PROTO, CORE',
        decalGap: 18,
        scalePct: 95,
        dieCutBorder: false,
        primaryColor: '#ea580c',
        secondaryColor: '#facc15',
        accentColor: '#ffffff',
        plateBgColor: '#ffffff',
        inkColor: '#09090b',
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
    const scene = new SceneBuilder(W, H);
    const scale = (p.scalePct ?? 95) / 100;
    const rng = createRng(p.seed ?? 8686);
    const state = (ctx.interactiveState || defaultPlateState(p.seed ?? 8686)) as RacingPlateInteractiveState;

    if (p.plateMode === 'doorNumber') {
      const hw = clamp(state.boxHalfW ?? 0.25, 0.14, 0.44) * W;
      const hh = clamp(state.boxHalfH ?? 0.32, 0.16, 0.44) * H;
      const boxW = hw * 2;
      const boxH = hh * 2;
      const x0 = cx - hw;
      const y0 = cy - hh;
      const skewTf = p.slantBox ? { skewXDeg: -9, rotateCx: cx, rotateCy: cy } : undefined;
      const rCorner = Math.min(28, Math.min(boxW, boxH) * 0.06);

      if (p.dieCutBorder) {
        scene.rect(x0 - 14, y0 - 14, boxW + 28, boxH + 28, rCorner + 10, {
          fill: p.plateBgColor || '#ffffff',
          stroke: p.inkColor || '#18181b',
          strokeWidth: 3.5,
          transform: skewTf,
        });
      }

      scene.rect(x0, y0, boxW, boxH, rCorner, {
        fill: p.plateBgColor || '#f4f4f5',
        stroke: p.inkColor || '#18181b',
        strokeWidth: 10,
        transform: skewTf,
      });

      const headerH = boxH * 0.16;
      const headClipD = `M ${fmt(x0 + 4)} ${fmt(y0 + rCorner)} Q ${fmt(x0 + 4)} ${fmt(y0 + 4)} ${fmt(x0 + rCorner)} ${fmt(y0 + 4)} H ${fmt(x0 + boxW - rCorner)} Q ${fmt(x0 + boxW - 4)} ${fmt(y0 + 4)} ${fmt(x0 + boxW - 4)} ${fmt(y0 + rCorner)} V ${fmt(y0 + headerH)} H ${fmt(x0 + 4)} Z`;
      scene.path(headClipD, {
        fill: p.primaryColor || '#e11d48',
        transform: skewTf,
      });
      scene.line(x0 + 4, y0 + headerH, x0 + boxW - 4, y0 + headerH, {
        stroke: p.inkColor || '#18181b',
        strokeWidth: 6,
        transform: skewTf,
      });

      const classStr = String(p.classHeader || '').trim();
      if (classStr) {
        scene.text(
          {
            content: classStr,
            x: cx,
            y: y0 + headerH * 0.52,
            fontSize: Math.max(13, Math.round(headerH * 0.38)),
            fontWeight: 900,
            italic: true,
            letterSpacing: 2,
            anchor: 'middle',
          },
          { fill: '#ffffff', transform: skewTf }
        );
      }

      const numStr = String(p.raceNumber || '01').slice(0, 4);
      const numFontSize = Math.round(
        Math.min(boxH * 0.52, (boxW * 1.38) / Math.max(1.5, numStr.length * 0.85))
      );
      const numY = y0 + headerH + (boxH - headerH) * (p.teamSub1 || p.teamSub2 ? 0.39 : 0.5);

      scene.text(
        {
          content: numStr,
          x: cx,
          y: numY,
          fontSize: numFontSize,
          fontWeight: 900,
          letterSpacing: -numFontSize * 0.04,
          anchor: 'middle',
          fontFamily: "'Impact', 'Arial Narrow', 'DIN Alternate', system-ui, sans-serif",
        },
        {
          fill: p.inkColor || '#18181b',
          transform: skewTf,
        }
      );

      const sub1 = String(p.teamSub1 || '').trim();
      if (sub1) {
        const sub1Y = y0 + boxH * 0.74;
        scene.text(
          {
            content: sub1,
            x: cx,
            y: sub1Y,
            fontSize: clamp(Math.round(boxH * 0.05), 14, 34),
            fontWeight: 900,
            letterSpacing: 3,
            anchor: 'middle',
          },
          { fill: p.inkColor || '#18181b', transform: skewTf }
        );
      }

      const sub2 = String(p.teamSub2 || '').trim();
      if (sub2) {
        const brY = y0 + boxH * 0.875;
        const brW = boxW * 0.74;
        const brH = Math.min(48, boxH * 0.085);
        const bx0 = cx - brW * 0.5;
        const bx1 = cx + brW * 0.5;
        const by0 = brY - brH * 0.5;
        const by1 = brY + brH * 0.5;
        const leg = 16;

        scene.path(
          [
            `M ${fmt(bx0 + leg)} ${fmt(by0)} H ${fmt(bx0)} V ${fmt(by1)} H ${fmt(bx0 + leg)}`,
            `M ${fmt(bx1 - leg)} ${fmt(by0)} H ${fmt(bx1)} V ${fmt(by1)} H ${fmt(bx1 - leg)}`,
          ].join(' '),
          {
            fill: 'none',
            stroke: p.inkColor || '#18181b',
            strokeWidth: 4,
            transform: skewTf,
          }
        );

        scene.text(
          {
            content: sub2,
            x: cx,
            y: brY,
            fontSize: clamp(Math.round(boxH * 0.033), 12, 24),
            fontWeight: 900,
            letterSpacing: 2.5,
            anchor: 'middle',
          },
          { fill: p.inkColor || '#18181b', transform: skewTf }
        );
      }

      if (p.showHandles !== false) {
        scene.circle(cx + hw, cy + hh, 9, {
          fill: state.dragTarget === 'boxCorner' ? '#38bdf8' : '#09090b',
          fillOpacity: 0.9,
          stroke: '#38bdf8',
          strokeWidth: 2.5,
          guideOnly: true,
        });
      }

      return scene;
    }

    const items = String(p.sponsorList || 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB')
      .split(/[,，/]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (items.length === 0) items.push('VECTOR');

    const gap = (p.decalGap ?? 20) * scale;
    const styleOffset = Math.floor(rng() * 5);

    if (p.plateMode === 'freeScatter') {
      const poses =
        state.scatterPoses && state.scatterPoses.length >= 8
          ? state.scatterPoses
          : buildScatterPoses(p.seed ?? 8686);
      const boxW = 248 * scale;
      const boxH = 76 * scale;

      items.forEach((lbl, idx) => {
        const pose = poses[idx % poses.length];
        const bx = pose.nx * W;
        const by = pose.ny * H;
        drawSingleSponsorDecal(
          scene,
          lbl,
          idx + styleOffset,
          bx,
          by,
          boxW,
          boxH,
          pose.rotDeg,
          p.primaryColor || '#ec4899',
          p.secondaryColor || '#14b8a6',
          p.accentColor || '#facc15',
          p.inkColor || '#18181b',
          p.plateBgColor || '#ffffff',
          Boolean(p.dieCutBorder)
        );

        if (p.showHandles !== false) {
          const isDraggingThis =
            typeof state.dragTarget === 'object' && state.dragTarget?.badgeIdx === idx;
          scene.circle(bx, by, 6.5, {
            fill: isDraggingThis ? '#38bdf8' : '#09090b',
            fillOpacity: 0.8,
            stroke: '#38bdf8',
            strokeWidth: 2,
            guideOnly: true,
          });
        }
      });
    } else if (p.plateMode === 'sponsorHoriz') {
      const totalAvailW = W * 0.9 * scale;
      const boxW = Math.min(280 * scale, (totalAvailW - gap * (items.length - 1)) / items.length);
      const boxH = clamp(boxW * 0.34, 44 * scale, 86 * scale);
      const rowW = items.length * boxW + (items.length - 1) * gap;
      const startX = cx - rowW * 0.5 + boxW * 0.5;

      items.forEach((lbl, idx) => {
        drawSingleSponsorDecal(
          scene,
          lbl,
          idx + styleOffset,
          startX + idx * (boxW + gap),
          cy,
          boxW,
          boxH,
          0,
          p.primaryColor || '#ec4899',
          p.secondaryColor || '#14b8a6',
          p.accentColor || '#facc15',
          p.inkColor || '#18181b',
          p.plateBgColor || '#ffffff',
          Boolean(p.dieCutBorder)
        );
      });
    } else {
      const totalAvailH = H * 0.84 * scale;
      const boxH = Math.min(92 * scale, (totalAvailH - gap * (items.length - 1)) / items.length);
      const boxW = clamp(boxH * 3.1, 180 * scale, 340 * scale);
      const colH = items.length * boxH + (items.length - 1) * gap;
      const startY = cy - colH * 0.5 + boxH * 0.5;

      items.forEach((lbl, idx) => {
        drawSingleSponsorDecal(
          scene,
          lbl,
          idx + styleOffset,
          cx,
          startY + idx * (boxH + gap),
          boxW,
          boxH,
          0,
          p.primaryColor || '#ea580c',
          p.secondaryColor || '#facc15',
          p.accentColor || '#38bdf8',
          p.inkColor || '#09090b',
          p.plateBgColor || '#ffffff',
          Boolean(p.dieCutBorder)
        );
      });
    }

    return scene;
  },
};
