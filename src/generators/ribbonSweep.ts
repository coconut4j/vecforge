import { buildArcLengthSampler, Pt } from '../core/curve';
import { clamp, createRng, DEG2RAD, fmt, lerp, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface RibbonInteractiveState {
  /** Normalized [0..1, 0..1] control points so they adapt cleanly to 1:1, 2:1, or 3:1 artboards! */
  anchors: Pt[];
  draggingIdx: number | null;
}

function getPresetAnchors(preset: string): Pt[] {
  switch (preset) {
    case 'archBridge':
      return [
        [0.1, 0.64],
        [0.36, 0.36],
        [0.64, 0.36],
        [0.9, 0.64],
      ];
    case 'zFold':
      return [
        [0.14, 0.28],
        [0.78, 0.36],
        [0.22, 0.64],
        [0.86, 0.72],
      ];
    case 'itashaClimb':
      return [
        [0.06, 0.76],
        [0.36, 0.62],
        [0.66, 0.36],
        [0.94, 0.2],
      ];
    case 'sWave':
    default:
      return [
        [0.08, 0.64],
        [0.36, 0.28],
        [0.64, 0.72],
        [0.92, 0.34],
      ];
  }
}

function defaultRibbonState(): RibbonInteractiveState {
  return {
    anchors: getPresetAnchors('itashaClimb'),
    draggingIdx: null,
  };
}

/**
 * Evaluates smooth Catmull-Rom spline through anchor points in pixel coordinates
 */
function sampleCatmullSpline(pts: Pt[], segSamples = 36): Pt[] {
  if (pts.length < 2) return pts;
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const steps = i === pts.length - 2 ? segSamples : segSamples - 1;
    for (let s = 0; s <= steps; s++) {
      const t = (i === pts.length - 2 ? s / segSamples : s / segSamples);
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  return out;
}

function buildOffsetStripPath(
  sampler: ReturnType<typeof buildArcLengthSampler>,
  u0: number,
  u1: number,
  vMinFn: (u: number) => number,
  vMaxFn: (u: number) => number,
  endCapLeft: string,
  endCapRight: string,
  steps = 72
): string {
  const totalLen = Math.max(20, sampler.totalLength);
  const topPts: Pt[] = [];
  const botPts: Pt[] = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const u = lerp(u0, u1, t);
    const s = sampler.sampleAt(u * totalLen);
    const rad = s.deg * DEG2RAD;
    const tx = Math.cos(rad);
    const ty = Math.sin(rad);
    const nx = -ty;
    const ny = tx;

    const v0 = vMinFn(u);
    const v1 = vMaxFn(u);
    const halfSpan = (v1 - v0) * 0.5;

    let slantTop = 0;
    let slantBot = 0;
    if (i === 0 && endCapLeft === 'slant') {
      slantTop = halfSpan * 0.65;
      slantBot = -halfSpan * 0.65;
    } else if (i === steps && endCapRight === 'slant') {
      slantTop = halfSpan * 0.65;
      slantBot = -halfSpan * 0.65;
    }

    topPts.push([s.x + nx * v0 + tx * slantTop, s.y + ny * v0 + ty * slantTop]);
    botPts.push([s.x + nx * v1 + tx * slantBot, s.y + ny * v1 + ty * slantBot]);
  }

  // Optional swallowtail notch at start or end
  const dParts: string[] = [];
  dParts.push(`M ${fmt(topPts[0][0])} ${fmt(topPts[0][1])}`);
  for (let i = 1; i < topPts.length; i++) {
    dParts.push(`L ${fmt(topPts[i][0])} ${fmt(topPts[i][1])}`);
  }

  if (endCapRight === 'swallowtail') {
    const sEnd = sampler.sampleAt(u1 * totalLen);
    const rad = sEnd.deg * DEG2RAD;
    const vMid = (vMinFn(u1) + vMaxFn(u1)) * 0.5;
    const depth = Math.abs(vMaxFn(u1) - vMinFn(u1)) * 0.58;
    const notchX = sEnd.x - Math.sin(rad) * vMid - Math.cos(rad) * depth;
    const notchY = sEnd.y + Math.cos(rad) * vMid - Math.sin(rad) * depth;
    dParts.push(`L ${fmt(notchX)} ${fmt(notchY)}`);
  }

  for (let i = botPts.length - 1; i >= 0; i--) {
    dParts.push(`L ${fmt(botPts[i][0])} ${fmt(botPts[i][1])}`);
  }

  if (endCapLeft === 'swallowtail') {
    const sStart = sampler.sampleAt(u0 * totalLen);
    const rad = sStart.deg * DEG2RAD;
    const vMid = (vMinFn(u0) + vMaxFn(u0)) * 0.5;
    const depth = Math.abs(vMaxFn(u0) - vMinFn(u0)) * 0.58;
    const notchX = sStart.x - Math.sin(rad) * vMid + Math.cos(rad) * depth;
    const notchY = sStart.y + Math.cos(rad) * vMid + Math.sin(rad) * depth;
    dParts.push(`L ${fmt(notchX)} ${fmt(notchY)}`);
  }

  dParts.push('Z');
  return dParts.join(' ');
}

export const ribbonSweepGenerator: GeneratorDefinition = {
  id: 'ribbonSweep',
  name: '翻折丝带流线',
  enName: 'ribbonSweep',
  category: 'tech',
  categoryLabel: '机能与科技',
  description:
    '沿任意交互贝塞尔控制点生成 3D 立体翻折丝带、多轨痛车竞速流线、随曲率弯曲的赛车方格旗渐隐尾翼与燕尾剪口',
  interactionHint: '直接拖拽画布上的蓝色圆环控制点，实时扭转丝带与竞速拉花轨迹（导出自动隐藏控制点）',
  customActions: [
    { id: 'presetClimb', label: '痛车上扬腰线', variant: 'primary' },
    { id: 'presetSWave', label: 'S 型流线' },
    { id: 'presetZFold', label: 'Z 字立体翻折' },
    { id: 'presetArch', label: '拱形徽章飘带' },
  ],
  createInitialInteractiveState: () => defaultRibbonState(),
  onAction(actionId) {
    if (actionId === 'presetClimb') {
      return { interactiveState: { anchors: getPresetAnchors('itashaClimb'), draggingIdx: null } };
    }
    if (actionId === 'presetSWave') {
      return { interactiveState: { anchors: getPresetAnchors('sWave'), draggingIdx: null } };
    }
    if (actionId === 'presetZFold') {
      return { interactiveState: { anchors: getPresetAnchors('zFold'), draggingIdx: null } };
    }
    if (actionId === 'presetArch') {
      return { interactiveState: { anchors: getPresetAnchors('archBridge'), draggingIdx: null } };
    }
    return {};
  },
  onRandomize(nextParams, _rawState, rng) {
    const shapes = ['itashaClimb', 'sWave', 'zFold', 'archBridge'];
    const picked = shapes[Math.floor(rng() * shapes.length)];
    const base = getPresetAnchors(picked).map(
      ([nx, ny]) =>
        [
          clamp(nx + (rng() - 0.5) * 0.08, 0.06, 0.94),
          clamp(ny + (rng() - 0.5) * 0.12, 0.14, 0.86),
        ] as Pt
    );
    if (picked === 'zFold') {
      nextParams.ribbonMode = 'fold3d';
    }
    return {
      params: nextParams,
      interactiveState: { anchors: base, draggingIdx: null },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultRibbonState()) as RibbonInteractiveState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const nx = clamp(ev.x / W, 0.03, 0.97);
    const ny = clamp(ev.y / H, 0.04, 0.96);

    if (ev.type === 'pointerdown') {
      let bestIdx = -1;
      let bestDist = 48;
      state.anchors.forEach(([ax, ay], idx) => {
        const d = Math.hypot(ax * W - ev.x, ay * H - ev.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0) {
        const nextAnchors = [...state.anchors];
        nextAnchors[bestIdx] = [nx, ny];
        return { anchors: nextAnchors, draggingIdx: bestIdx };
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.draggingIdx !== null) {
      const nextAnchors = [...state.anchors];
      nextAnchors[state.draggingIdx] = [nx, ny];
      return { ...state, anchors: nextAnchors };
    }

    if (ev.type === 'pointerup') {
      return { ...state, draggingIdx: null };
    }
    return null;
  },
  params: [
    {
      key: 'ribbonMode',
      label: '高阶流线结构模式',
      type: 'segmented',
      options: [
        { label: '多轨竞速拉花', value: 'racingLivery' },
        { label: '3D 立体翻折带', value: 'fold3d' },
        { label: '机能变宽光刃', value: 'cyberBlade' },
      ],
    },
    { key: 'ribbonWidth', label: '主丝带宽度', type: 'slider', min: 28, max: 240, step: 4 },
    { key: 'taperStart', label: '首端收尖比例', type: 'slider', min: 0, max: 95, step: 5, unit: '%' },
    { key: 'taperEnd', label: '尾端收尖比例', type: 'slider', min: 0, max: 95, step: 5, unit: '%' },
    {
      key: 'endCapStyle',
      label: '首尾剪口造型',
      type: 'segmented',
      options: [
        { label: '竞速斜切', value: 'slant' },
        { label: '燕尾剪口', value: 'swallowtail' },
        { label: '利落平切', value: 'flat' },
      ],
    },
    {
      key: 'parallelTracks',
      label: '伴随平行副轨数',
      type: 'slider',
      min: 0,
      max: 4,
      step: 1,
      visibleWhen: (p) => p.ribbonMode !== 'fold3d',
    },
    {
      key: 'trackGap',
      label: '副轨间距',
      type: 'slider',
      min: 6,
      max: 36,
      step: 2,
      visibleWhen: (p) => p.ribbonMode !== 'fold3d' && p.parallelTracks > 0,
    },
    {
      key: 'checkerTail',
      label: '尾部曲面赛车方格消散',
      type: 'boolean',
      randomTrueProb: 0.72,
      visibleWhen: (p) => p.ribbonMode !== 'fold3d',
    },
    {
      key: 'checkerCols',
      label: '方格旗网格密度',
      type: 'slider',
      min: 6,
      max: 24,
      step: 2,
      visibleWhen: (p) => p.ribbonMode !== 'fold3d' && p.checkerTail,
    },
    {
      key: 'foldCount',
      label: '3D 立体翻折段数',
      type: 'slider',
      min: 2,
      max: 5,
      step: 1,
      visibleWhen: (p) => p.ribbonMode === 'fold3d',
    },
    {
      key: 'foldLift',
      label: '翻折落差厚度',
      type: 'slider',
      min: 18,
      max: 96,
      step: 2,
      visibleWhen: (p) => p.ribbonMode === 'fold3d',
    },
    {
      key: 'bannerText',
      label: '流线贴合铭文 (留空无字)',
      type: 'text',
      placeholder: '留空则输出纯图形流线',
      quickValues: [
        { label: '无字纯流线', value: '' },
        { label: 'RACING // 007', value: 'RACING // 007' },
        { label: 'HYPER OVERDRIVE', value: 'HYPER OVERDRIVE' },
        { label: 'LATERANO', value: 'LATERANO' },
      ],
    },
    { key: 'showHandles', label: '显示画布交互控制点', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '主丝带色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '翻折暗面 / 渐变副色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '伴随高光副轨色', type: 'color', colorRole: 'accent' },
    { key: 'inkColor', label: '描边 / 铭文墨色', type: 'color', colorRole: 'ink' },
    { key: 'seed', label: '细节随机种子', type: 'seed' },
  ],
  defaultParams: {
    ribbonMode: 'racingLivery',
    ribbonWidth: 112,
    taperStart: 25,
    taperEnd: 55,
    endCapStyle: 'slant',
    parallelTracks: 2,
    trackGap: 14,
    checkerTail: true,
    checkerCols: 14,
    foldCount: 3,
    foldLift: 48,
    bannerText: '',
    showHandles: true,
    primaryColor: '#ea580c',
    secondaryColor: '#facc15',
    accentColor: '#38bdf8',
    inkColor: '#18181b',
    seed: 508,
  },
  presets: [
    {
      name: '痛车车侧竞速流线 + 方格旗碎裂尾',
      params: {
        ribbonMode: 'racingLivery',
        ribbonWidth: 116,
        taperStart: 20,
        taperEnd: 60,
        endCapStyle: 'slant',
        parallelTracks: 2,
        trackGap: 14,
        checkerTail: true,
        checkerCols: 14,
        bannerText: '',
        primaryColor: '#ea580c',
        secondaryColor: '#facc15',
        accentColor: '#18181b',
        inkColor: '#ffffff',
      },
      interactiveState: { anchors: getPresetAnchors('itashaClimb'), draggingIdx: null },
    },
    {
      name: '3D 立体三折燕尾庆典飘带',
      params: {
        ribbonMode: 'fold3d',
        ribbonWidth: 108,
        taperStart: 0,
        taperEnd: 0,
        endCapStyle: 'swallowtail',
        foldCount: 3,
        foldLift: 54,
        bannerText: 'LATERANO // 007',
        primaryColor: '#f43f5e',
        secondaryColor: '#881337',
        accentColor: '#fde047',
        inkColor: '#ffffff',
      },
      interactiveState: { anchors: getPresetAnchors('archBridge'), draggingIdx: null },
    },
    {
      name: '赛博双色变宽破风光刃',
      params: {
        ribbonMode: 'cyberBlade',
        ribbonWidth: 132,
        taperStart: 85,
        taperEnd: 90,
        endCapStyle: 'slant',
        parallelTracks: 3,
        trackGap: 12,
        checkerTail: false,
        bannerText: '',
        primaryColor: '#06b6d4',
        secondaryColor: '#6366f1',
        accentColor: '#f43f5e',
        inkColor: '#0f172a',
      },
      interactiveState: { anchors: getPresetAnchors('sWave'), draggingIdx: null },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultRibbonState()) as RibbonInteractiveState;
    const anchorsPx: Pt[] = (state.anchors || getPresetAnchors('itashaClimb')).map(([nx, ny]) => [
      nx * W,
      ny * H,
    ]);

    const halfW = (p.ribbonWidth ?? 112) * 0.5;
    const taperS = clamp((p.taperStart ?? 25) / 100, 0, 0.96);
    const taperE = clamp((p.taperEnd ?? 55) / 100, 0, 0.96);
    const rng = createRng(p.seed ?? 508);

    if (p.ribbonMode === 'fold3d') {
      // True 3D Multi-Tier Folding Ribbon!
      const tiers = clamp(Math.round(p.foldCount ?? 3), 2, 5);
      const lift = p.foldLift ?? 48;
      const basePts = sampleCatmullSpline(anchorsPx, 28);
      const sampler = buildArcLengthSampler(basePts, false);
      const totalLen = Math.max(40, sampler.totalLength);

      const segSpan = 1 / tiers;
      const overlap = 0.09;

      // Pass 1: Back-fold dark connecting flaps (drawn behind front ribbons!)
      const darkBackColor = lerpColor(p.secondaryColor || '#881337', '#09090b', 0.38);
      for (let k = 0; k < tiers - 1; k++) {
        const uTurn = (k + 1) * segSpan;
        const uA = clamp(uTurn - overlap, 0, 1);
        const uB = clamp(uTurn + overlap, 0, 1);
        const sA = sampler.sampleAt(uB * totalLen);
        const sB = sampler.sampleAt(uA * totalLen);
        const offA = (k % 2 === 0 ? -1 : 1) * lift * 0.5;
        const offB = ((k + 1) % 2 === 0 ? -1 : 1) * lift * 0.5;

        const rA = (sA.deg + 90) * DEG2RAD;
        const rB = (sB.deg + 90) * DEG2RAD;

        const pA1: Pt = [sA.x + Math.cos(rA) * (offA - halfW * 0.92), sA.y + Math.sin(rA) * (offA - halfW * 0.92)];
        const pA2: Pt = [sA.x + Math.cos(rA) * (offA + halfW * 0.92), sA.y + Math.sin(rA) * (offA + halfW * 0.92)];
        const pB2: Pt = [sB.x + Math.cos(rB) * (offB + halfW * 0.92), sB.y + Math.sin(rB) * (offB + halfW * 0.92)];
        const pB1: Pt = [sB.x + Math.cos(rB) * (offB - halfW * 0.92), sB.y + Math.sin(rB) * (offB - halfW * 0.92)];

        scene.polyline([pA1, pA2, pB2, pB1], true, {
          fill: darkBackColor,
          stroke: p.inkColor || '#18181b',
          strokeWidth: 2,
          lineJoin: 'round',
        });
      }

      // Pass 2: Front Ribbon Faces with specular fold sheen!
      for (let k = 0; k < tiers; k++) {
        const u0 = k === 0 ? 0 : k * segSpan - overlap;
        const u1 = k === tiers - 1 ? 1 : (k + 1) * segSpan + overlap;
        const latShift = (k % 2 === 0 ? -1 : 1) * lift * 0.5;

        const sStart = sampler.sampleAt(u0 * totalLen);
        const sEnd = sampler.sampleAt(u1 * totalLen);
        const gradId = `fold-front-grad-${k}`;
        const fillPaint = scene.addLinearGradient(gradId, sStart.x, sStart.y, sEnd.x, sEnd.y, [
          { offset: 0, color: lerpColor(p.primaryColor, '#000000', 0.16) },
          { offset: 0.48, color: lerpColor(p.primaryColor, '#ffffff', 0.14) },
          { offset: 1, color: lerpColor(p.primaryColor, p.secondaryColor || '#881337', 0.28) },
        ]);

        const capL = k === 0 ? p.endCapStyle : 'slant';
        const capR = k === tiers - 1 ? p.endCapStyle : 'slant';

        const stripD = buildOffsetStripPath(
          sampler,
          u0,
          u1,
          () => latShift - halfW,
          () => latShift + halfW,
          capL,
          capR,
          44
        );
        scene.path(stripD, {
          fill: fillPaint,
          stroke: p.inkColor || '#18181b',
          strokeWidth: 2.2,
          lineJoin: 'round',
        });

        // Inner stitched accent border lines
        const innerMargin = halfW * 0.76;
        const topLine: Pt[] = [];
        const botLine: Pt[] = [];
        for (let s = 2; s <= 34; s++) {
          const u = lerp(u0, u1, s / 36);
          const pt = sampler.sampleAt(u * totalLen);
          const nr = (pt.deg + 90) * DEG2RAD;
          topLine.push([
            pt.x + Math.cos(nr) * (latShift - innerMargin),
            pt.y + Math.sin(nr) * (latShift - innerMargin),
          ]);
          botLine.push([
            pt.x + Math.cos(nr) * (latShift + innerMargin),
            pt.y + Math.sin(nr) * (latShift + innerMargin),
          ]);
        }
        scene.polyline(topLine, false, {
          stroke: p.accentColor || '#fde047',
          strokeWidth: 2,
          strokeOpacity: 0.85,
          dashArray: [8, 5],
        });
        scene.polyline(botLine, false, {
          stroke: p.accentColor || '#fde047',
          strokeWidth: 2,
          strokeOpacity: 0.85,
          dashArray: [8, 5],
        });
      }
    } else {
      // Racing Livery Sweep & Cyber Blade Modes!
      const splinePts = sampleCatmullSpline(anchorsPx, 42);
      const sampler = buildArcLengthSampler(splinePts, false);
      const totalLen = Math.max(40, sampler.totalLength);

      const widthFn = (u: number) => {
        let env = 1;
        if (p.ribbonMode === 'cyberBlade') {
          env = Math.pow(Math.sin(clamp(u, 0.01, 0.99) * Math.PI), 0.62);
        }
        const sScale = u < 0.35 ? lerp(1 - taperS, 1, u / 0.35) : 1;
        const eScale = u > 0.65 ? lerp(1, 1 - taperE, (u - 0.65) / 0.35) : 1;
        return Math.max(2, halfW * env * sScale * eScale);
      };

      const s0 = sampler.sampleAt(0);
      const s1 = sampler.sampleAt(totalLen);
      const mainGrad = scene.addLinearGradient('ribbon-sweep-grad', s0.x, s0.y, s1.x, s1.y, [
        { offset: 0, color: p.primaryColor },
        { offset: 0.68, color: lerpColor(p.primaryColor, p.secondaryColor || '#facc15', 0.45) },
        { offset: 1, color: p.secondaryColor || '#facc15' },
      ]);

      // Cut main solid body earlier if checkerTail is enabled so it transitions seamlessly into curved checker tiles!
      const mainEndU = p.checkerTail ? 0.74 : 1.0;

      const mainBodyD = buildOffsetStripPath(
        sampler,
        0,
        mainEndU,
        (u) => -widthFn(u),
        (u) => widthFn(u),
        p.endCapStyle,
        p.checkerTail ? 'slant' : p.endCapStyle,
        84
      );
      scene.path(mainBodyD, { fill: mainGrad });

      // Cyber Blade interior speed cutouts & tech ticks
      if (p.ribbonMode === 'cyberBlade') {
        const slotD = buildOffsetStripPath(
          sampler,
          0.26,
          0.66,
          (u) => -widthFn(u) * 0.22,
          (u) => widthFn(u) * 0.14,
          'slant',
          'slant',
          36
        );
        scene.path(slotD, {
          fill: p.inkColor || '#0f172a',
          fillOpacity: 0.85,
        });
      }

      // Curved Orthogonal Checkered-Flag Tail Dissolve!
      if (p.checkerTail) {
        const cols = clamp(Math.round(p.checkerCols ?? 14), 6, 28);
        const rows = 4;
        const uStart = 0.66;
        const uSpan = 1.0 - uStart;
        const checkerPrimaryD: string[] = [];
        const checkerAccentD: string[] = [];

        for (let c = 0; c < cols; c++) {
          const cu0 = uStart + (c / cols) * uSpan;
          const cu1 = uStart + ((c + 0.94) / cols) * uSpan;
          const progress = c / cols;
          for (let r = 0; r < rows; r++) {
            if ((c + r) % 2 !== 0) continue;
            // Progressive stochastic dissolve near the very end!
            if (progress > 0.55 && rng() < (progress - 0.5) * 1.15) continue;

            const vFrac0 = -1 + (r / rows) * 2;
            const vFrac1 = -1 + ((r + 1) / rows) * 2;
            const shrink = progress > 0.4 ? 1 - (progress - 0.4) * 0.45 : 1;
            const vMid = (vFrac0 + vFrac1) * 0.5;
            const vf0 = lerp(vMid, vFrac0, shrink);
            const vf1 = lerp(vMid, vFrac1, shrink);

            const p00 = sampler.sampleAt(cu0 * totalLen);
            const p10 = sampler.sampleAt(cu1 * totalLen);
            const n0 = (p00.deg + 90) * DEG2RAD;
            const n1 = (p10.deg + 90) * DEG2RAD;
            const w0 = widthFn(cu0);
            const w1 = widthFn(cu1);

            const q0: Pt = [p00.x + Math.cos(n0) * w0 * vf0, p00.y + Math.sin(n0) * w0 * vf0];
            const q1: Pt = [p10.x + Math.cos(n1) * w1 * vf0, p10.y + Math.sin(n1) * w1 * vf0];
            const q2: Pt = [p10.x + Math.cos(n1) * w1 * vf1, p10.y + Math.sin(n1) * w1 * vf1];
            const q3: Pt = [p00.x + Math.cos(n0) * w0 * vf1, p00.y + Math.sin(n0) * w0 * vf1];

            const tileD = `M ${fmt(q0[0])} ${fmt(q0[1])} L ${fmt(q1[0])} ${fmt(q1[1])} L ${fmt(q2[0])} ${fmt(q2[1])} L ${fmt(q3[0])} ${fmt(q3[1])} Z`;
            if (c % 3 === 2) checkerAccentD.push(tileD);
            else checkerPrimaryD.push(tileD);
          }
        }
        if (checkerPrimaryD.length > 0) {
          scene.path(checkerPrimaryD.join(' '), {
            fill: p.secondaryColor || '#facc15',
          });
        }
        if (checkerAccentD.length > 0) {
          scene.path(checkerAccentD.join(' '), {
            fill: p.accentColor || '#18181b',
          });
        }
      }

      // Parallel Accompanying Speed Tracks (with dynamic dash breaks!)
      const tracks = clamp(Math.round(p.parallelTracks ?? 2), 0, 4);
      const gap = p.trackGap ?? 14;
      for (let t = 1; t <= tracks; t++) {
        const side = t % 2 === 1 ? 1 : -1;
        const tierIdx = Math.ceil(t / 2);
        const trackThick = Math.max(4, halfW * (0.16 / tierIdx));
        const offsetDist = gap * tierIdx + trackThick * (tierIdx - 0.5);

        const uTrackStart = clamp(0.04 * tierIdx, 0, 0.4);
        const uTrackEnd = clamp(1 - 0.05 * (t - 1), 0.6, 1);

        const trackD = buildOffsetStripPath(
          sampler,
          uTrackStart,
          uTrackEnd,
          (u) => side * (widthFn(u) + offsetDist),
          (u) => side * (widthFn(u) + offsetDist + trackThick),
          'slant',
          'slant',
          68
        );
        scene.path(trackD, {
          fill: t === 1 ? p.accentColor || '#38bdf8' : p.secondaryColor || '#facc15',
          fillOpacity: 0.92,
        });
      }
    }

    // Optional Tangent-Aligned Slogan Text at Ribbon Midpoint
    const textStr = String(p.bannerText || '').trim();
    if (textStr) {
      const splinePts = sampleCatmullSpline(anchorsPx, 28);
      const sampler = buildArcLengthSampler(splinePts, false);
      const mid = sampler.sampleAt(sampler.totalLength * 0.5);
      let angle = mid.deg;
      if (angle > 90) angle -= 180;
      if (angle < -90) angle += 180;

      const fSize = clamp(Math.round((p.ribbonWidth ?? 112) * 0.48), 18, 96);
      scene.text(
        {
          content: textStr,
          x: mid.x,
          y: mid.y,
          fontSize: fSize,
          fontWeight: 900,
          italic: true,
          letterSpacing: 4,
          anchor: 'middle',
        },
        {
          fill: p.inkColor || '#ffffff',
          transform: { rotateDeg: angle, rotateCx: mid.x, rotateCy: mid.y },
        }
      );
    }

    // Guide-only Interactive Control Anchors (never exported to SVG/PNG!)
    if (p.showHandles !== false) {
      const c0 = anchorsPx[0];
      const c1 = anchorsPx[1] || c0;
      const c2 = anchorsPx[2] || anchorsPx[anchorsPx.length - 1];
      const c3 = anchorsPx[anchorsPx.length - 1];
      const guideLineD = `M ${fmt(c0[0])} ${fmt(c0[1])} L ${fmt(c1[0])} ${fmt(c1[1])} L ${fmt(c2[0])} ${fmt(c2[1])} L ${fmt(c3[0])} ${fmt(c3[1])}`;
      scene.path(guideLineD, {
        stroke: '#38bdf8',
        strokeWidth: 1.5,
        strokeOpacity: 0.45,
        dashArray: [5, 5],
        guideOnly: true,
      });
      anchorsPx.forEach(([ax, ay], idx) => {
        scene.circle(ax, ay, 9, {
          fill: state.draggingIdx === idx ? '#38bdf8' : '#09090b',
          fillOpacity: 0.85,
          stroke: '#38bdf8',
          strokeWidth: 2.5,
          guideOnly: true,
        });
      });
    }

    return scene;
  },
};
