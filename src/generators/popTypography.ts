import { Pt } from '../core/curve';
import { clamp, createRng, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface DecorStickerPt {
  nx: number;
  ny: number;
  kind: 'cross' | 'plus' | 'star' | 'spark';
  sizeScale: number;
  rotDeg: number;
  colorSlot: number;
}

interface PopTypoInteractiveState {
  /** Normalized 3D extrusion / echo offset relative to fontSize, or pixel offset in 1000-space */
  extDx: number;
  extDy: number;
  /** Normalized slash cut endpoints in [0..1] canvas coordinates */
  slashA: Pt;
  slashB: Pt;
  /** Individual draggable pop icons around the wordmark */
  decorItems: DecorStickerPt[];
  dragTarget: null | 'extrude' | 'slashA' | 'slashB' | { decorIdx: number };
}

function buildDecorItemsFromSeed(seed: number): DecorStickerPt[] {
  const rng = createRng(seed);
  const kinds: Array<'cross' | 'plus' | 'star' | 'spark'> = [
    'cross',
    'plus',
    'star',
    'spark',
    'cross',
    'star',
    'plus',
    'spark',
  ];
  const out: DecorStickerPt[] = [];
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    const rx = 0.31 + rng() * 0.1;
    const ry = 0.16 + rng() * 0.08;
    out.push({
      nx: clamp(0.5 + Math.cos(ang) * rx, 0.08, 0.92),
      ny: clamp(0.5 + Math.sin(ang) * ry, 0.12, 0.88),
      kind: kinds[i % kinds.length],
      sizeScale: 0.85 + rng() * 0.75,
      rotDeg: (rng() - 0.5) * 55,
      colorSlot: i % 4,
    });
  }
  return out;
}

function defaultPopTypoState(seed = 3939): PopTypoInteractiveState {
  return {
    extDx: 18,
    extDy: 24,
    slashA: [0.12, 0.56],
    slashB: [0.88, 0.42],
    decorItems: buildDecorItemsFromSeed(seed),
    dragTarget: null,
  };
}

function drawPopIcon(
  scene: SceneBuilder,
  kind: 'cross' | 'plus' | 'star' | 'spark',
  cx: number,
  cy: number,
  size: number,
  rotDeg: number,
  fill: string,
  ink: string
) {
  const tf = { rotateDeg: rotDeg, rotateCx: cx, rotateCy: cy };
  if (kind === 'cross' || kind === 'plus') {
    const arm = size;
    const th = size * 0.44;
    const d = [
      `M ${fmt(cx - th)} ${fmt(cy - arm)}`,
      `H ${fmt(cx + th)} V ${fmt(cy - th)}`,
      `H ${fmt(cx + arm)} V ${fmt(cy + th)}`,
      `H ${fmt(cx + th)} V ${fmt(cy + arm)}`,
      `H ${fmt(cx - th)} V ${fmt(cy + th)}`,
      `H ${fmt(cx - arm)} V ${fmt(cy - th)}`,
      `H ${fmt(cx - th)} Z`,
    ].join(' ');
    const effRot = kind === 'cross' ? rotDeg + 45 : rotDeg;
    scene.path(d, {
      fill,
      stroke: ink,
      strokeWidth: Math.max(3, size * 0.22),
      lineJoin: 'round',
      transform: { rotateDeg: effRot, rotateCx: cx, rotateCy: cy },
    });
  } else if (kind === 'star') {
    const pts: string[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? size * 1.15 : size * 0.5;
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      pts.push(
        `${i === 0 ? 'M' : 'L'} ${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`
      );
    }
    pts.push('Z');
    scene.path(pts.join(' '), {
      fill,
      stroke: ink,
      strokeWidth: Math.max(3, size * 0.2),
      lineJoin: 'round',
      transform: tf,
    });
  } else {
    const rOut = size * 1.25;
    const rIn = size * 0.28;
    const pts: string[] = [];
    for (let i = 0; i < 8; i++) {
      const r = i % 2 === 0 ? rOut : rIn;
      const a = (i * Math.PI) / 4;
      pts.push(
        `${i === 0 ? 'M' : 'L'} ${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`
      );
    }
    pts.push('Z');
    scene.path(pts.join(' '), {
      fill,
      stroke: ink,
      strokeWidth: Math.max(2.5, size * 0.16),
      lineJoin: 'round',
      transform: tf,
    });
  }
}

export const popTypographyGenerator: GeneratorDefinition = {
  id: 'popTypography',
  name: '多层模切花字',
  enName: 'popTypography',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '支持画布直接拉拽立体投影厚度与斜切刀线的通用花字组件：涵盖模切长投影字、充气泡泡字、空心残影叠字与斜切断口字，支持分件导出',
  interactionHint:
    '直接拖拽蓝色圆柄自由拉出 3D 挤压投影方向与厚度 · 断口模式下拖琥珀色端点自由划线切字 · 小贴纸也可单独拖动',
  customActions: [
    { id: 'resetExtrude', label: '复位投影角度', variant: 'primary' },
    { id: 'rescatterDecor', label: '重排环绕小符号' },
  ],
  createInitialInteractiveState: () => defaultPopTypoState(3939),
  onAction(actionId, p, rawState) {
    const st = (rawState || defaultPopTypoState(p.seed ?? 3939)) as PopTypoInteractiveState;
    if (actionId === 'resetExtrude') {
      return {
        interactiveState: {
          ...st,
          extDx: 18,
          extDy: 24,
          slashA: [0.12, 0.56],
          slashB: [0.88, 0.42],
          dragTarget: null,
        },
      };
    }
    if (actionId === 'rescatterDecor') {
      const nextSeed = Math.floor(Math.random() * 99999) + 1;
      return {
        params: { ...p, seed: nextSeed },
        interactiveState: {
          ...st,
          decorItems: buildDecorItemsFromSeed(nextSeed),
          dragTarget: null,
        },
      };
    }
    return {};
  },
  onRandomize(nextParams, rawState, rng, options) {
    const prev = (rawState || defaultPopTypoState()) as PopTypoInteractiveState;
    nextParams.tiltDeg = Math.round((rng() - 0.55) * 18);
    if (nextParams.typoMode === 'bubbleGraffiti') {
      nextParams.letterSpacing = Math.round(-10 + rng() * 6);
      nextParams.italicText = false;
    }
    if (options?.lockStructure) {
      return { params: nextParams, interactiveState: prev };
    }
    const ang = (25 + rng() * 125) * (Math.PI / 180);
    const len = 18 + rng() * 34;
    return {
      params: nextParams,
      interactiveState: {
        extDx: Math.cos(ang) * len,
        extDy: Math.sin(ang) * len,
        slashA: [0.1, clamp(0.45 + (rng() - 0.5) * 0.24, 0.25, 0.75)],
        slashB: [0.9, clamp(0.45 + (rng() - 0.5) * 0.24, 0.25, 0.75)],
        decorItems: buildDecorItemsFromSeed(nextParams.seed ?? Math.floor(rng() * 9999)),
        dragTarget: null,
      },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultPopTypoState(p.seed ?? 3939)) as PopTypoInteractiveState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const cx = W * 0.5;
    const cy = H * 0.5;

    // Extrusion handle sits at center + ext vector * 2.2 so it's easy to grab outside glyph strokes
    const handleScale = 2.2;
    const extHx = cx + state.extDx * handleScale;
    const extHy = cy + state.extDy * handleScale;

    if (ev.type === 'pointerdown') {
      if (p.typoMode === 'splitSlash') {
        const sAx = state.slashA[0] * W;
        const sAy = state.slashA[1] * H;
        const sBx = state.slashB[0] * W;
        const sBy = state.slashB[1] * H;
        if (Math.hypot(ev.x - sAx, ev.y - sAy) < 38) {
          return { ...state, dragTarget: 'slashA' };
        }
        if (Math.hypot(ev.x - sBx, ev.y - sBy) < 38) {
          return { ...state, dragTarget: 'slashB' };
        }
      }

      if (Math.hypot(ev.x - extHx, ev.y - extHy) < 42) {
        return { ...state, dragTarget: 'extrude' };
      }

      if (p.popDecor && state.decorItems) {
        for (let i = state.decorItems.length - 1; i >= 0; i--) {
          const it = state.decorItems[i];
          if (Math.hypot(ev.x - it.nx * W, ev.y - it.ny * H) < 36) {
            return { ...state, dragTarget: { decorIdx: i } };
          }
        }
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.dragTarget) {
      if (state.dragTarget === 'extrude') {
        const rawDx = (ev.x - cx) / handleScale;
        const rawDy = (ev.y - cy) / handleScale;
        return {
          ...state,
          extDx: clamp(rawDx, -85, 85),
          extDy: clamp(rawDy, -85, 85),
        };
      }
      if (state.dragTarget === 'slashA') {
        return {
          ...state,
          slashA: [clamp(ev.x / W, 0.04, 0.96), clamp(ev.y / H, 0.08, 0.92)],
        };
      }
      if (state.dragTarget === 'slashB') {
        return {
          ...state,
          slashB: [clamp(ev.x / W, 0.04, 0.96), clamp(ev.y / H, 0.08, 0.92)],
        };
      }
      if (typeof state.dragTarget === 'object' && 'decorIdx' in state.dragTarget) {
        const idx = state.dragTarget.decorIdx;
        const nextDecor = state.decorItems.map((d, i) =>
          i === idx
            ? {
                ...d,
                nx: clamp(ev.x / W, 0.04, 0.96),
                ny: clamp(ev.y / H, 0.06, 0.94),
                rotDeg: ev.shiftKey ? d.rotDeg + 6 : d.rotDeg,
              }
            : d
        );
        return { ...state, decorItems: nextDecor };
      }
    }

    if (ev.type === 'pointerup') {
      return { ...state, dragTarget: null };
    }
    return null;
  },
  params: [
    {
      key: 'typoMode',
      label: '花字构成模式',
      type: 'segmented',
      options: [
        { label: '模切长投影', value: 'stickerExtrude' },
        { label: '充气泡泡字', value: 'bubbleGraffiti' },
        { label: '空心叠影字', value: 'hollowEcho' },
        { label: '斜切断口字', value: 'splitSlash' },
      ],
    },
    {
      key: 'partFilter',
      label: 'PS 分件导出过滤',
      type: 'segmented',
      skipRandomize: true,
      options: [
        { label: '完整字牌', value: 'all' },
        { label: '仅主字面', value: 'faceOnly' },
        { label: '仅底衬投影', value: 'baseOnly' },
        { label: '仅小装饰', value: 'decorOnly' },
      ],
    },
    {
      key: 'mainText',
      label: '主文案 (用 / 分隔可多行)',
      type: 'text',
      quickValues: [
        { label: 'SPARK!', value: 'SPARK!' },
        { label: 'VECTOR', value: 'VECTOR' },
        { label: 'HYPER / POP', value: 'HYPER / POP' },
        { label: 'CHROME', value: 'CHROME' },
        { label: 'STUDIO 01', value: 'STUDIO 01' },
      ],
    },
    {
      key: 'kanaSub',
      label: '底部胶囊副标 (留空隐藏)',
      type: 'text',
      skipRandomize: true,
      quickValues: [
        { label: 'GRAPHIC // ARCHIVE', value: 'GRAPHIC // ARCHIVE' },
        { label: 'EDITION · 2026', value: 'EDITION · 2026' },
        { label: '无副标', value: '' },
      ],
    },
    { key: 'fontSize', label: '主字号', type: 'slider', min: 72, max: 280, step: 4 },
    { key: 'letterSpacing', label: '字距松紧', type: 'slider', min: -16, max: 36, step: 1 },
    { key: 'tiltDeg', label: '整体旋转倾角', type: 'slider', min: -28, max: 28, step: 1, unit: '°' },
    { key: 'stickerBorder', label: '最外圈模切厚边', type: 'slider', min: 0, max: 42, step: 2 },
    { key: 'italicText', label: '斜体字型', type: 'boolean', randomTrueProb: 0.72 },
    {
      key: 'popDecor',
      label: '环绕波普贴纸符号 (可单独拖拽)',
      type: 'boolean',
      randomTrueProb: 0.7,
    },
    { key: 'showHandles', label: '显示画布交互手柄 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '字面主色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '渐变 / 挤压层色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '高光 / 副标色', type: 'color', colorRole: 'accent' },
    { key: 'inkColor', label: '内描边墨色', type: 'color', colorRole: 'ink' },
    { key: 'stickerColor', label: '外圈模切底边色', type: 'color', colorRole: 'sticker' },
    { key: 'seed', label: '符号散落种子', type: 'seed' },
  ],
  defaultParams: {
    typoMode: 'stickerExtrude',
    partFilter: 'all',
    mainText: 'SPARK!',
    kanaSub: 'VECTOR GRAPHIC // VOL.01',
    fontSize: 164,
    letterSpacing: 2,
    tiltDeg: -6,
    stickerBorder: 22,
    italicText: true,
    popDecor: true,
    showHandles: true,
    primaryColor: '#38bdf8',
    secondaryColor: '#ec4899',
    accentColor: '#fde047',
    inkColor: '#18181b',
    stickerColor: '#ffffff',
    seed: 3939,
  },
  presets: [
    {
      name: '电光青粉 · 多层模切斜投影字',
      params: {
        typoMode: 'stickerExtrude',
        partFilter: 'all',
        mainText: 'SPARK!',
        kanaSub: 'VECTOR GRAPHIC // VOL.01',
        fontSize: 164,
        letterSpacing: 2,
        tiltDeg: -6,
        stickerBorder: 22,
        italicText: true,
        popDecor: true,
        primaryColor: '#67e8f9',
        secondaryColor: '#d946ef',
        accentColor: '#fde047',
        inkColor: '#1e1b4b',
        stickerColor: '#ffffff',
      },
      interactiveState: defaultPopTypoState(3939),
    },
    {
      name: '糖果波普 · 充气泡泡果冻字',
      params: {
        typoMode: 'bubbleGraffiti',
        partFilter: 'all',
        mainText: 'POP!',
        kanaSub: 'SWEET GRAFFITI // 01',
        fontSize: 196,
        letterSpacing: -8,
        tiltDeg: -5,
        stickerBorder: 26,
        italicText: false,
        popDecor: true,
        primaryColor: '#fb7185',
        secondaryColor: '#2dd4bf',
        accentColor: '#fef08a',
        inkColor: '#09090b',
        stickerColor: '#ffffff',
      },
      interactiveState: {
        ...defaultPopTypoState(2026),
        extDx: 10,
        extDy: 24,
      },
    },
    {
      name: '赛博网格 · 错位空心残影背景字',
      params: {
        typoMode: 'hollowEcho',
        partFilter: 'all',
        mainText: 'HYPER / TYPE',
        kanaSub: '',
        fontSize: 152,
        letterSpacing: 4,
        tiltDeg: -4,
        stickerBorder: 0,
        italicText: true,
        popDecor: false,
        primaryColor: '#38bdf8',
        secondaryColor: '#f43f5e',
        accentColor: '#facc15',
        inkColor: '#0f172a',
        stickerColor: '#ffffff',
      },
      interactiveState: {
        ...defaultPopTypoState(5150),
        extDx: 0,
        extDy: 34,
      },
    },
    {
      name: '一刀两断 · 自由斜切错位断口字',
      params: {
        typoMode: 'splitSlash',
        partFilter: 'all',
        mainText: 'IMPACT',
        kanaSub: 'SLASH CUT // EDITION',
        fontSize: 168,
        letterSpacing: 2,
        tiltDeg: -6,
        stickerBorder: 18,
        italicText: true,
        popDecor: true,
        primaryColor: '#ffffff',
        secondaryColor: '#f97316',
        accentColor: '#22d3ee',
        inkColor: '#09090b',
        stickerColor: '#facc15',
      },
      interactiveState: {
        ...defaultPopTypoState(7788),
        extDx: 22,
        extDy: 18,
        slashA: [0.12, 0.58],
        slashB: [0.88, 0.41],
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

    const state = (ctx.interactiveState || defaultPopTypoState(p.seed ?? 3939)) as PopTypoInteractiveState;
    const extDx = state.extDx ?? 18;
    const extDy = state.extDy ?? 24;
    const depth = Math.hypot(extDx, extDy);
    const slashA: Pt = state.slashA || [0.12, 0.56];
    const slashB: Pt = state.slashB || [0.88, 0.42];
    const decorItems =
      state.decorItems && state.decorItems.length > 0
        ? state.decorItems
        : buildDecorItemsFromSeed(p.seed ?? 3939);

    const part = p.partFilter || 'all';
    const drawBase = part === 'all' || part === 'baseOnly';
    const drawFace = part === 'all' || part === 'faceOnly';
    const drawDecor = part === 'all' || part === 'decorOnly';

    const scene = new SceneBuilder(W, H);
    const lines = String(p.mainText || 'SPARK!')
      .split(/\s*\/\s*|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) lines.push('SPARK!');

    const fontSize = p.fontSize ?? 164;
    const letterSpacing = p.letterSpacing ?? 2;
    const tiltDeg = p.tiltDeg ?? -6;
    const stickerW = p.stickerBorder ?? 22;
    const isBubble = p.typoMode === 'bubbleGraffiti';
    const fontFamily = isBubble
      ? "'Arial Rounded MT Bold', 'Hiragino Maru Gothic ProN', 'PingFang SC', system-ui, sans-serif"
      : "'Impact', 'Arial Black', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif";

    const rotTf = Math.abs(tiltDeg) > 0.1 ? { rotateDeg: tiltDeg, rotateCx: cx, rotateCy: cy } : undefined;
    const lineStep = fontSize * 1.06;
    const blockH = (lines.length - 1) * lineStep;
    const startY = cy - blockH * 0.5 - (p.kanaSub ? fontSize * 0.08 : 0);

    const faceGrad = scene.addLinearGradient(
      'pop-typo-face-grad',
      cx - W * 0.25,
      cy - fontSize * 0.7,
      cx + W * 0.25,
      cy + fontSize * 0.7,
      [
        { offset: 0, color: p.primaryColor || '#38bdf8' },
        {
          offset: 0.55,
          color: lerpColor(p.primaryColor || '#38bdf8', p.secondaryColor || '#ec4899', 0.48),
        },
        { offset: 1, color: p.secondaryColor || '#ec4899' },
      ]
    );

    if (p.typoMode === 'hollowEcho') {
      const echoCopies = 4;
      for (let e = echoCopies; e >= 0; e--) {
        const isFront = e === 0;
        if (isFront && !drawFace) continue;
        if (!isFront && !drawBase) continue;

        const ox = (e - echoCopies * 0.5) * extDx * 0.55;
        const oy = (e - echoCopies * 0.5) * extDy * 0.55;
        const strokeCol =
          e === 0 ? p.primaryColor : e % 2 === 1 ? p.secondaryColor : p.accentColor;

        lines.forEach((ln, idx) => {
          const ly = startY + idx * lineStep + oy;
          scene.text(
            {
              content: ln,
              x: cx + ox,
              y: ly,
              fontSize,
              fontWeight: 900,
              italic: Boolean(p.italicText),
              letterSpacing,
              anchor: 'middle',
              fontFamily,
            },
            {
              fill: isFront ? p.primaryColor : 'none',
              fillOpacity: isFront ? 0.16 : 0,
              stroke: strokeCol,
              strokeWidth: isFront ? 5.5 : 3.2,
              strokeOpacity: 1 - e * 0.16,
              lineJoin: 'round',
              transform: rotTf,
            }
          );
        });
      }
    } else if (p.typoMode === 'splitSlash') {
      // Extend interactive line (slashA -> slashB) across full artboard bounds to form clean upper/lower half-planes!
      const ax = slashA[0] * W;
      const ay = slashA[1] * H;
      const bx = slashB[0] * W;
      const by = slashB[1] * H;
      const vx = bx - ax || 1;
      const vy = by - ay;
      const yAtLeft = ay + ((0 - 300 - ax) / vx) * vy;
      const yAtRight = ay + ((W + 300 - ax) / vx) * vy;

      const topClipD = `M -300 -300 H ${W + 300} V ${fmt(yAtRight)} L -300 ${fmt(yAtLeft)} Z`;
      const botClipD = `M -300 ${fmt(yAtLeft)} L ${W + 300} ${fmt(yAtRight)} V ${H + 300} H -300 Z`;
      const topClip = scene.addClipPath('slash-top-clip', topClipD);
      const botClip = scene.addClipPath('slash-bot-clip', botClipD);

      const inkW = Math.max(10, fontSize * 0.13);
      const len = Math.max(1, Math.hypot(vx, vy));
      const ux = vx / len;
      const uy = vy / len;
      const shiftMag = Math.max(10, depth * 0.65);

      if (drawBase && stickerW > 0) {
        lines.forEach((ln, idx) => {
          scene.text(
            {
              content: ln,
              x: cx + extDx * 0.55,
              y: startY + idx * lineStep + extDy * 0.55,
              fontSize,
              fontWeight: 900,
              italic: Boolean(p.italicText),
              letterSpacing,
              anchor: 'middle',
              fontFamily,
            },
            {
              fill: p.stickerColor || '#facc15',
              stroke: p.stickerColor || '#facc15',
              strokeWidth: inkW + stickerW * 1.4,
              lineJoin: 'round',
              transform: rotTf,
            }
          );
        });
      }

      if (drawFace) {
        [
          { clip: topClip, sx: ux * shiftMag * 0.55, sy: uy * shiftMag * 0.55 - 2, fill: faceGrad },
          {
            clip: botClip,
            sx: -ux * shiftMag * 0.55,
            sy: -uy * shiftMag * 0.55 + 3,
            fill: p.primaryColor || '#ffffff',
          },
        ].forEach((half) => {
          lines.forEach((ln, idx) => {
            scene.text(
              {
                content: ln,
                x: cx + half.sx,
                y: startY + idx * lineStep + half.sy,
                fontSize,
                fontWeight: 900,
                italic: Boolean(p.italicText),
                letterSpacing,
                anchor: 'middle',
                fontFamily,
              },
              {
                fill: half.fill,
                stroke: p.inkColor || '#09090b',
                strokeWidth: inkW,
                lineJoin: 'round',
                clipId: half.clip,
                transform: rotTf,
              }
            );
          });
        });

        scene.line(ax, ay, bx, by, {
          stroke: p.accentColor || '#22d3ee',
          strokeWidth: 5,
          lineCap: 'round',
        });
      }
    } else {
      const inkW = Math.max(10, fontSize * (isBubble ? 0.18 : 0.13));
      const steps = clamp(Math.round(depth / 3.2), 2, 18);

      if (drawBase && stickerW > 0) {
        for (let s = steps; s >= 0; s -= Math.max(1, Math.floor(steps / 3))) {
          const ox = (s / steps) * extDx;
          const oy = (s / steps) * extDy;
          lines.forEach((ln, idx) => {
            scene.text(
              {
                content: ln,
                x: cx + ox,
                y: startY + idx * lineStep + oy,
                fontSize,
                fontWeight: 900,
                italic: Boolean(p.italicText),
                letterSpacing,
                anchor: 'middle',
                fontFamily,
              },
              {
                fill: p.stickerColor || '#ffffff',
                stroke: p.stickerColor || '#ffffff',
                strokeWidth: inkW + stickerW * 1.6,
                lineJoin: 'round',
                lineCap: 'round',
                transform: rotTf,
              }
            );
          });
        }
      }

      if (drawBase && depth > 1) {
        for (let s = steps; s >= 1; s--) {
          const t = s / steps;
          const ox = t * extDx;
          const oy = t * extDy;
          const extColor = t > 0.55 ? p.inkColor || '#18181b' : p.secondaryColor || '#ec4899';

          lines.forEach((ln, idx) => {
            scene.text(
              {
                content: ln,
                x: cx + ox,
                y: startY + idx * lineStep + oy,
                fontSize,
                fontWeight: 900,
                italic: Boolean(p.italicText),
                letterSpacing,
                anchor: 'middle',
                fontFamily,
              },
              {
                fill: extColor,
                stroke: p.inkColor || '#18181b',
                strokeWidth: inkW,
                lineJoin: 'round',
                lineCap: 'round',
                transform: rotTf,
              }
            );
          });
        }
      }

      if (drawFace) {
        lines.forEach((ln, idx) => {
          const ly = startY + idx * lineStep;
          scene.text(
            {
              content: ln,
              x: cx,
              y: ly,
              fontSize,
              fontWeight: 900,
              italic: Boolean(p.italicText),
              letterSpacing,
              anchor: 'middle',
              fontFamily,
            },
            {
              fill: isBubble ? p.primaryColor : faceGrad,
              stroke: p.inkColor || '#09090b',
              strokeWidth: inkW,
              lineJoin: 'round',
              lineCap: 'round',
              transform: rotTf,
            }
          );

          if (isBubble) {
            scene.text(
              {
                content: ln,
                x: cx - fontSize * 0.035,
                y: ly - fontSize * 0.055,
                fontSize: fontSize * 0.94,
                fontWeight: 900,
                italic: Boolean(p.italicText),
                letterSpacing: letterSpacing + fontSize * 0.03,
                anchor: 'middle',
                fontFamily,
              },
              {
                fill: 'none',
                stroke: '#ffffff',
                strokeWidth: Math.max(3, fontSize * 0.038),
                strokeOpacity: 0.72,
                dashArray: [fontSize * 0.18, fontSize * 0.36],
                lineCap: 'round',
                transform: rotTf,
              }
            );
          }
        });
      }
    }

    const subStr = String(p.kanaSub || '').trim();
    if (subStr && drawDecor) {
      const subSize = clamp(Math.round(fontSize * 0.21), 16, 44);
      const subY = startY + blockH + fontSize * 0.64 + Math.max(0, extDy) * 0.4;
      const pillW = Math.min(W * 0.84, subStr.length * subSize * 0.78 + 48);
      const pillH = subSize * 1.68;

      scene.rect(cx - pillW * 0.5, subY - pillH * 0.5, pillW, pillH, pillH * 0.45, {
        fill: p.inkColor || '#18181b',
        stroke: p.stickerColor || '#ffffff',
        strokeWidth: 4,
        transform: rotTf,
      });
      scene.text(
        {
          content: subStr,
          x: cx,
          y: subY,
          fontSize: subSize,
          fontWeight: 800,
          italic: Boolean(p.italicText),
          letterSpacing: 3,
          anchor: 'middle',
        },
        {
          fill: p.accentColor || '#fde047',
          transform: rotTf,
        }
      );
    }

    if (p.popDecor && drawDecor) {
      const palette = [
        p.accentColor || '#fde047',
        p.secondaryColor || '#2dd4bf',
        p.primaryColor || '#fb7185',
        p.stickerColor || '#ffffff',
      ];
      decorItems.forEach((it) => {
        const px = it.nx * W;
        const py = it.ny * H;
        const sz = 18 * it.sizeScale * (fontSize / 150);
        drawPopIcon(
          scene,
          it.kind,
          px,
          py,
          sz,
          it.rotDeg,
          palette[it.colorSlot % palette.length],
          p.inkColor || '#09090b'
        );
      });
    }

    // Guide-only Interactive Sculpting Handles (automatically stripped on SVG/PNG export!)
    if (p.showHandles !== false) {
      const handleScale = 2.2;
      const hx = cx + extDx * handleScale;
      const hy = cy + extDy * handleScale;
      scene.line(cx, cy, hx, hy, {
        stroke: '#38bdf8',
        strokeWidth: 1.5,
        strokeOpacity: 0.55,
        dashArray: [5, 5],
        guideOnly: true,
      });
      scene.circle(hx, hy, 9, {
        fill: state.dragTarget === 'extrude' ? '#38bdf8' : '#09090b',
        fillOpacity: 0.9,
        stroke: '#38bdf8',
        strokeWidth: 2.5,
        guideOnly: true,
      });

      if (p.typoMode === 'splitSlash') {
        const ax = slashA[0] * W;
        const ay = slashA[1] * H;
        const bx = slashB[0] * W;
        const by = slashB[1] * H;
        scene.line(ax, ay, bx, by, {
          stroke: '#f59e0b',
          strokeWidth: 1.5,
          strokeOpacity: 0.65,
          dashArray: [6, 4],
          guideOnly: true,
        });
        [
          { pt: [ax, ay], active: state.dragTarget === 'slashA' },
          { pt: [bx, by], active: state.dragTarget === 'slashB' },
        ].forEach(({ pt, active }) => {
          scene.circle(pt[0], pt[1], 8.5, {
            fill: active ? '#f59e0b' : '#09090b',
            fillOpacity: 0.9,
            stroke: '#f59e0b',
            strokeWidth: 2.5,
            guideOnly: true,
          });
        });
      }
    }

    return scene;
  },
};
