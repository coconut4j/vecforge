import { buildArcLengthSampler, chaikinSmooth, Pt } from '../core/curve';
import { clamp, createNoise2D, createRng, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type CapStyle = 'bristle' | 'flatCut' | 'round' | 'taper';

interface SprayInteractiveState {
  /** Multiple user-brushed strokes when in 'multiPaint' mode! */
  strokes: Pt[][];
  activeStroke: Pt[] | null;
  textOffset: Pt;
  textDragStart?: { mouse: Pt; baseOffset: Pt } | null;
}

function defaultSprayState(): SprayInteractiveState {
  return {
    strokes: [],
    activeStroke: null,
    textOffset: [0, 0],
  };
}

/**
 * Estimates visual pixel width of a line of mixed CJK + Latin text
 * (CJK ~ 1.02em, Latin/Digits ~ 0.62em + letterSpacing)
 */
function estimateTextLineWidth(line: string, fontSize: number, letterSpacing: number): number {
  let w = 0;
  const chars = Array.from(line);
  for (const ch of chars) {
    const code = ch.charCodeAt(0);
    if (ch === ' ') w += fontSize * 0.34;
    else if (code > 0x2e80) w += fontSize * 1.02;
    else w += fontSize * 0.64;
  }
  return w + Math.max(0, chars.length - 1) * letterSpacing;
}

function buildParametricSpine(
  cx: number,
  cy: number,
  spanW: number,
  tiltDeg: number,
  curveArc: number,
  offsetX = 0,
  offsetY = 0
): { sampler: ReturnType<typeof buildArcLengthSampler>; midAngleDeg: number; centerPt: Pt } {
  const tilt = tiltDeg * DEG2RAD;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  const nx = -sin;
  const ny = cos;

  const pts: Pt[] = [];
  const STEPS = 28;
  for (let i = 0; i <= STEPS; i++) {
    const u = i / STEPS - 0.5;
    const along = u * spanW;
    const arch = (0.25 - u * u) * 4 * curveArc * 0.55;
    pts.push([
      cx + offsetX + cos * along + nx * arch,
      cy + offsetY + sin * along + ny * arch,
    ]);
  }
  const sampler = buildArcLengthSampler(pts, false);
  const mid = sampler.sampleAt(sampler.totalLength * 0.5);
  return {
    sampler,
    midAngleDeg: tiltDeg,
    centerPt: [mid.x, mid.y],
  };
}

function evalEndCapEnvelope(uFromEnd: number, cap: CapStyle, bristle01: number): number {
  // uFromEnd: 0 right at the tip, growing toward 0.5 at center
  if (cap === 'flatCut') {
    // Crisp straight/angled splice edge for seamless PS stitching!
    return 1;
  }
  if (cap === 'round') {
    if (uFromEnd >= 0.1) return 1;
    const t = uFromEnd / 0.1;
    return Math.sqrt(Math.max(0.02, 2 * t - t * t));
  }
  if (cap === 'taper') {
    if (uFromEnd >= 0.32) return 1;
    return Math.pow(uFromEnd / 0.32, 0.72);
  }
  // 'bristle'
  if (uFromEnd >= 0.22) return 1;
  return Math.pow(uFromEnd / 0.22, 0.35 + bristle01 * 0.45);
}

function buildSmearBodyPath(
  sampler: ReturnType<typeof buildArcLengthSampler>,
  halfThick: number,
  roughness01: number,
  bristleTail01: number,
  brushStyle: string,
  leftCap: CapStyle,
  rightCap: CapStyle,
  seed: number
): string {
  const { fbm } = createNoise2D(seed);
  const totalLen = Math.max(20, sampler.totalLength);
  const SAMPLES = 88;
  const topPts: Pt[] = [];
  const botPts: Pt[] = [];

  for (let i = 0; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    const s = sampler.sampleAt(u * totalLen);
    const rad = s.deg * DEG2RAD;
    const nx = -Math.sin(rad);
    const ny = Math.cos(rad);

    let env = 1;
    if (brushStyle === 'splatterBurst') {
      const lobe = 0.74 + 0.42 * Math.sin(u * Math.PI) + fbm(u * 6.5, 1.3, 4) * 0.62;
      const lCap = evalEndCapEnvelope(u, leftCap, bristleTail01);
      const rCap = evalEndCapEnvelope(1 - u, rightCap, bristleTail01);
      env = Math.max(0.08, lobe * Math.min(lCap, rCap));
    } else {
      const lCap = evalEndCapEnvelope(u, leftCap, bristleTail01 * 0.6);
      const rCap = evalEndCapEnvelope(1 - u, rightCap, bristleTail01);
      env = Math.min(lCap, rCap) * (0.95 + 0.08 * Math.sin(u * Math.PI));
    }

    // Dampen edge noise right at 'flatCut' ends so PS seam edges stay clean when needed
    const flatDampL = leftCap === 'flatCut' && u < 0.03 ? u / 0.03 : 1;
    const flatDampR = rightCap === 'flatCut' && u > 0.97 ? (1 - u) / 0.03 : 1;
    const effRough = roughness01 * Math.min(flatDampL, flatDampR);

    const nTop =
      fbm(u * 9.5, 2.7, 4, 0.58) * effRough * 0.62 +
      fbm(u * 28.0, 7.1, 3, 0.55) * effRough * 0.28;
    const nBot =
      fbm(u * 9.5, 15.4, 4, 0.58) * effRough * 0.62 +
      fbm(u * 28.0, 21.9, 3, 0.55) * effRough * 0.28;

    const wTop = Math.max(1.5, halfThick * env * (1 + nTop));
    const wBot = Math.max(1.5, halfThick * env * (1 + nBot));

    topPts.push([s.x + nx * wTop, s.y + ny * wTop]);
    botPts.push([s.x - nx * wBot, s.y - ny * wBot]);
  }

  const ring = [...topPts, ...botPts.reverse()];
  return ring.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z';
}

function buildBristleStreaks(
  sampler: ReturnType<typeof buildArcLengthSampler>,
  halfThick: number,
  bristleTail01: number,
  leftCap: CapStyle,
  rightCap: CapStyle,
  seed: number
): string[] {
  if (bristleTail01 <= 0.04) return [];
  const rng = createRng(seed + 303);
  const totalLen = Math.max(20, sampler.totalLength);
  const paths: string[] = [];

  // Right / Tail bristles (only if rightCap === 'bristle' or 'taper')
  if (rightCap === 'bristle' || rightCap === 'taper') {
    const bristleCount = Math.round(6 + bristleTail01 * 15);
    const endSample = sampler.sampleAt(totalLen);
    const radEnd = endSample.deg * DEG2RAD;
    const tx = Math.cos(radEnd);
    const ty = Math.sin(radEnd);
    const nx = -ty;
    const ny = tx;

    for (let b = 0; b < bristleCount; b++) {
      const vNorm = -0.92 + (b / Math.max(1, bristleCount - 1)) * 1.84 + (rng() - 0.5) * 0.14;
      const startU = 0.64 + rng() * 0.22;
      const reachPx = (24 + rng() * 125) * bristleTail01 * (1.15 - Math.abs(vNorm) * 0.45);
      const thick = (2.2 + rng() * 6.5) * (0.65 + bristleTail01 * 0.5);

      const startSample = sampler.sampleAt(startU * totalLen);
      const midSample = sampler.sampleAt(((startU + 1) * 0.5) * totalLen);
      const lat = vNorm * halfThick * 0.88;

      const pStart: Pt = [
        startSample.x - Math.sin(startSample.deg * DEG2RAD) * lat,
        startSample.y + Math.cos(startSample.deg * DEG2RAD) * lat,
      ];
      const pMid: Pt = [
        midSample.x - Math.sin(midSample.deg * DEG2RAD) * lat,
        midSample.y + Math.cos(midSample.deg * DEG2RAD) * lat,
      ];
      const pTip: Pt = [
        endSample.x + tx * reachPx + nx * (lat + (rng() - 0.5) * 14),
        endSample.y + ty * reachPx + ny * (lat + (rng() - 0.5) * 14),
      ];

      paths.push(
        [
          `M ${fmt(pStart[0] + nx * thick)} ${fmt(pStart[1] + ny * thick)}`,
          `Q ${fmt(pMid[0] + nx * thick * 0.6)} ${fmt(pMid[1] + ny * thick * 0.6)} ${fmt(pTip[0])} ${fmt(pTip[1])}`,
          `Q ${fmt(pMid[0] - nx * thick * 0.6)} ${fmt(pMid[1] - ny * thick * 0.6)} ${fmt(pStart[0] - nx * thick)} ${fmt(pStart[1] - ny * thick)}`,
          'Z',
        ].join(' ')
      );
    }
  }

  // Left / Head bristles (only if leftCap === 'bristle')
  if (leftCap === 'bristle') {
    const headCount = Math.round(4 + bristleTail01 * 9);
    const s0 = sampler.sampleAt(0);
    const sHeadIn = sampler.sampleAt(totalLen * 0.18);
    const rad0 = s0.deg * DEG2RAD;
    const htx = -Math.cos(rad0);
    const hty = -Math.sin(rad0);
    const hnx = -Math.sin(rad0);
    const hny = Math.cos(rad0);

    for (let h = 0; h < headCount; h++) {
      const lat = (-0.88 + (h / Math.max(1, headCount - 1)) * 1.76) * halfThick * 0.84;
      const reach = (18 + rng() * 72) * bristleTail01;
      const th = 2 + rng() * 5.2;
      const ax = sHeadIn.x + hnx * lat;
      const ay = sHeadIn.y + hny * lat;
      const tx = s0.x + htx * reach + hnx * lat;
      const ty = s0.y + hty * reach + hny * lat;
      paths.push(
        `M ${fmt(ax + hnx * th)} ${fmt(ay + hny * th)} L ${fmt(tx)} ${fmt(ty)} L ${fmt(ax - hnx * th)} ${fmt(ay - hny * th)} Z`
      );
    }
  }

  return paths;
}

function emitAerosolAndSplatter(
  scene: SceneBuilder,
  sampler: ReturnType<typeof buildArcLengthSampler>,
  halfThick: number,
  sprayMist01: number,
  spreadPx: number,
  primaryPaint: string,
  secondaryPaint: string,
  accentColor: string,
  strokeFade: string,
  fadeStrength01: number,
  leftCap: CapStyle,
  rightCap: CapStyle,
  seed: number
) {
  if (sprayMist01 <= 0.02) return;
  const rng = createRng(seed + 909);
  const totalLen = Math.max(20, sampler.totalLength);

  const mistBuckets: [string[], string[], string[]] = [[], [], []];
  const accentMist: string[] = [];

  const mistCount = Math.round(45 + sprayMist01 * 220);
  for (let i = 0; i < mistCount; i++) {
    const uMin = leftCap === 'flatCut' ? 0.02 : -0.08;
    const uMax = rightCap === 'flatCut' ? 0.98 : 1.08;
    const uRaw = uMin + rng() * (uMax - uMin);
    const u = clamp(uRaw, 0, 1);
    const s = sampler.sampleAt(u * totalLen);
    const rad = s.deg * DEG2RAD;
    const tx = Math.cos(rad);
    const ty = Math.sin(rad);
    const nx = -ty;
    const ny = tx;

    const side = rng() < 0.5 ? -1 : 1;
    const outDist = halfThick * (0.55 + rng() * 0.45) + Math.pow(rng(), 1.55) * spreadPx;
    const alongJitter =
      (uRaw < 0 ? -1 : uRaw > 1 ? 1 : 0) * Math.pow(rng(), 1.4) * spreadPx * 0.85;

    const px = s.x + nx * side * outDist + tx * alongJitter;
    const py = s.y + ny * side * outDist + ty * alongJitter;

    let fadeKeep = 1;
    if (strokeFade === 'tailFade') fadeKeep = 1 - u * fadeStrength01 * 0.85;
    else if (strokeFade === 'endsFade') fadeKeep = 1 - Math.abs(u - 0.5) * 1.85 * fadeStrength01;
    if (rng() > fadeKeep + 0.15) continue;

    const r = 1.4 + Math.pow(rng(), 2.55) * (7.5 + sprayMist01 * 4.8);
    const dCircle = `M ${fmt(px - r)} ${fmt(py)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(px + r)} ${fmt(py)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(px - r)} ${fmt(py)} Z`;

    if (rng() < 0.16) {
      accentMist.push(dCircle);
    } else {
      const distNorm = clamp((outDist - halfThick * 0.55) / Math.max(20, spreadPx), 0, 1);
      const tier = distNorm < 0.35 ? 0 : distNorm < 0.7 ? 1 : 2;
      mistBuckets[tier].push(dCircle);
    }
  }

  const tierOpacities = [0.92, 0.62, 0.34];
  for (let t = 0; t < 3; t++) {
    if (mistBuckets[t].length > 0) {
      scene.path(mistBuckets[t].join(' '), {
        fill: t === 1 ? secondaryPaint : primaryPaint,
        fillOpacity: tierOpacities[t],
      });
    }
  }
  if (accentMist.length > 0) {
    scene.path(accentMist.join(' '), {
      fill: accentColor,
      fillOpacity: 0.86,
    });
  }

  const streakDropsCount = Math.round(4 + sprayMist01 * 18);
  const streakD: string[] = [];
  for (let k = 0; k < streakDropsCount; k++) {
    const u = rng();
    const s = sampler.sampleAt(u * totalLen);
    const side = rng() < 0.5 ? -1 : 1;
    const shootAng = (s.deg + side * (22 + rng() * 48)) * DEG2RAD;
    const ux = Math.cos(shootAng);
    const uy = Math.sin(shootAng);
    const pnx = -uy;
    const pny = ux;

    const baseDist = halfThick * 0.72 + rng() * spreadPx * 0.65;
    const bx = s.x - Math.sin(s.deg * DEG2RAD) * side * baseDist;
    const by = s.y + Math.cos(s.deg * DEG2RAD) * side * baseDist;
    const dropLen = 12 + rng() * (18 + spreadPx * 0.24);
    const headR = 2.4 + rng() * 4.2;

    const hx = bx + ux * dropLen;
    const hy = by + uy * dropLen;
    streakD.push(
      [
        `M ${fmt(bx)} ${fmt(by)}`,
        `L ${fmt(hx + pnx * headR)} ${fmt(hy + pny * headR)}`,
        `A ${fmt(headR)} ${fmt(headR)} 0 1 1 ${fmt(hx - pnx * headR)} ${fmt(hy - pny * headR)}`,
        'Z',
      ].join(' ')
    );
  }
  if (streakD.length > 0) {
    scene.path(streakD.join(' '), {
      fill: primaryPaint,
      fillOpacity: 0.88,
    });
  }
}

export const sprayBrushGenerator: GeneratorDefinition = {
  id: 'sprayBrush',
  name: '喷涂涂抹工作台',
  enName: 'sprayBrush',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '支持无字纯底材去 PS 自由拼贴、仅导飞溅层/仅导干刷块、左右齐切无缝拼接、画布多笔连续叠刷，以及自适应防溢出的多行压字/真镂空',
  interactionHint:
    '切换「多笔自由叠刷」可在画布连续刷出多道交叉喷涂块！切换「拖拽文字」可自由移动破框文字位置',
  customActions: [
    { id: 'resatter', label: '换一批喷溅肌理', variant: 'primary' },
    { id: 'undoStroke', label: '撤销上一笔手绘' },
    { id: 'clearStrokes', label: '清空手绘恢复参数条', variant: 'danger' },
  ],
  createInitialInteractiveState: () => defaultSprayState(),
  onAction(actionId, p, rawState) {
    const state = (rawState || defaultSprayState()) as SprayInteractiveState;
    if (actionId === 'clearStrokes') {
      return { interactiveState: defaultSprayState() };
    }
    if (actionId === 'undoStroke') {
      return {
        interactiveState: {
          ...state,
          strokes: (state.strokes || []).slice(0, -1),
          activeStroke: null,
        },
      };
    }
    if (actionId === 'resatter') {
      return {
        params: {
          ...p,
          seed: Math.floor(Math.random() * 99999) + 1,
        },
      };
    }
    return {};
  },
  onRandomize(nextParams, rawState, rng) {
    const state = (rawState || defaultSprayState()) as SprayInteractiveState;
    nextParams.bannerWidth = Math.max(460, Math.min(1200, nextParams.bannerWidth || 740));
    nextParams.bannerHeight = clamp(nextParams.bannerHeight || 190, 90, 360);
    nextParams.tiltAngle = Math.round(((rng() - 0.5) * 30) / 2) * 2;
    // During randomize, keep full or baseNoText so user always sees the rich brush + splatter!
    if (nextParams.partOutput === 'splatterOnly') {
      nextParams.partOutput = 'full';
    }
    if (state.strokes && state.strokes.length > 0) {
      return { params: nextParams, interactiveState: state };
    }
    return {
      params: nextParams,
      interactiveState: defaultSprayState(),
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultSprayState()) as SprayInteractiveState;

    if (p.interactMode === 'multiPaint') {
      if (ev.type === 'pointerdown') {
        return {
          ...state,
          activeStroke: [[ev.x, ev.y]],
        };
      }
      if (ev.type === 'pointermove' && ev.isDragging && state.activeStroke) {
        const prev = state.activeStroke[state.activeStroke.length - 1];
        if (prev && Math.hypot(ev.x - prev[0], ev.y - prev[1]) < 12) return null;
        return {
          ...state,
          activeStroke: [...state.activeStroke, [ev.x, ev.y]],
        };
      }
      if (ev.type === 'pointerup' && state.activeStroke) {
        if (state.activeStroke.length >= 2) {
          return {
            ...state,
            strokes: [...(state.strokes || []), state.activeStroke],
            activeStroke: null,
          };
        }
        return { ...state, activeStroke: null };
      }
      return null;
    }

    // Smooth relative drag for text anywhere on any artboard aspect ratio!
    if (ev.type === 'pointerdown') {
      return {
        ...state,
        textDragStart: {
          mouse: [ev.x, ev.y],
          baseOffset: [...(state.textOffset || [0, 0])] as Pt,
        },
      };
    }
    if (ev.type === 'pointermove' && ev.isDragging && state.textDragStart) {
      return {
        ...state,
        textOffset: [
          state.textDragStart.baseOffset[0] + (ev.x - state.textDragStart.mouse[0]),
          state.textDragStart.baseOffset[1] + (ev.y - state.textDragStart.mouse[1]),
        ],
      };
    }
    if (ev.type === 'pointerup') {
      return {
        ...state,
        textDragStart: null,
      };
    }
    return null;
  },
  params: [
    {
      key: 'partOutput',
      label: '输出拆件模式 (专为 PS / 叠层自由拼接设计)',
      type: 'select',
      skipRandomize: true,
      options: [
        { label: '完整喷涂 + 文字合成', value: 'full' },
        { label: '纯喷涂底材 (无文字 · 导去 PS 自由拼)', value: 'baseNoText' },
        { label: '仅导干刷主色块 (PS 剪贴蒙版底块)', value: 'coreOnly' },
        { label: '仅导边缘喷雾甩墨层 (PS 叠纹理)', value: 'splatterOnly' },
      ],
    },
    {
      key: 'interactMode',
      label: '画布鼠标操作模式',
      type: 'segmented',
      skipRandomize: true,
      options: [
        { label: '多笔自由叠刷', value: 'multiPaint' },
        { label: '拖拽文字位置', value: 'moveText' },
      ],
    },
    {
      key: 'brushStyle',
      label: '涂抹与喷漆形态',
      type: 'segmented',
      options: [
        { label: '干刷飞白', value: 'dryBristle' },
        { label: '重彩滚涂', value: 'heavyRoller' },
        { label: '爆裂喷团', value: 'splatterBurst' },
        { label: '双道交错', value: 'dualCross' },
      ],
    },

    // --- Super Wide Dimensions & End-Cap Stitching ---
    { key: 'bannerWidth', label: '喷涂长度 (支持超长横条)', type: 'slider', min: 140, max: 1900, step: 10 },
    { key: 'bannerHeight', label: '喷涂厚度 (细划线~涂墙)', type: 'slider', min: 28, max: 680, step: 4 },
    { key: 'tiltAngle', label: '整体倾斜角', type: 'slider', min: -90, max: 90, step: 1, unit: '°' },
    { key: 'curveArc', label: '笔势弯曲弧度', type: 'slider', min: -220, max: 220, step: 4 },
    {
      key: 'leftCap',
      label: '左端头收口 (齐切可在 PS 无缝拼接)',
      type: 'segmented',
      options: [
        { label: '飞白', value: 'bristle' },
        { label: '齐切直边', value: 'flatCut' },
        { label: '圆头', value: 'round' },
        { label: '尖锋', value: 'taper' },
      ],
    },
    {
      key: 'rightCap',
      label: '右端头收口',
      type: 'segmented',
      options: [
        { label: '飞白', value: 'bristle' },
        { label: '齐切直边', value: 'flatCut' },
        { label: '圆头', value: 'round' },
        { label: '尖锋', value: 'taper' },
      ],
    },

    // --- Edge Spray, Bristle & Scratch Physics ---
    { key: 'edgeRoughness', label: '边缘涂抹撕裂感', type: 'slider', min: 0, max: 100, step: 5, unit: '%' },
    { key: 'bristleTail', label: '刷尾飞白分叉度', type: 'slider', min: 0, max: 100, step: 5, unit: '%' },
    {
      key: 'sprayMist',
      label: '边缘气溶胶喷涂雾感',
      type: 'slider',
      min: 0,
      max: 100,
      step: 5,
      unit: '%',
      visibleWhen: (p) => p.partOutput !== 'coreOnly',
    },
    {
      key: 'splatterSpread',
      label: '甩墨水滴飞溅扩散范围',
      type: 'slider',
      min: 12,
      max: 220,
      step: 4,
      visibleWhen: (p) => p.sprayMist > 0 && p.partOutput !== 'coreOnly',
    },
    { key: 'dryScratch', label: '内部干刷刮擦留白纹', type: 'boolean', randomTrueProb: 0.6 },

    // --- Built-in Stroke Fade & Multi-Tone Layering ---
    {
      key: 'strokeFade',
      label: '笔触内置渐隐过渡',
      type: 'select',
      options: [
        { label: '实色饱满 (无内置渐隐)', value: 'none' },
        { label: '刷尾顺势渐隐消散', value: 'tailFade' },
        { label: '首尾两端雾化渐隐', value: 'endsFade' },
        { label: '主副双色平滑渐变', value: 'colorBlend' },
        { label: '下沿柔和羽化消散', value: 'bottomFade' },
      ],
    },
    {
      key: 'fadeStrength',
      label: '笔触渐隐深度',
      type: 'slider',
      min: 20,
      max: 100,
      step: 5,
      unit: '%',
      visibleWhen: (p) => p.strokeFade !== 'none',
    },
    { key: 'secondaryLayer', label: '叠加错位底喷副色层', type: 'boolean', randomTrueProb: 0.78 },
    {
      key: 'layerOffset',
      label: '底喷错位张力',
      type: 'slider',
      min: 6,
      max: 68,
      step: 2,
      visibleWhen: (p) => p.secondaryLayer,
    },

    // --- Flexible Typography (Multi-line + Auto-Fit / Auto-Expand!) ---
    {
      key: 'mainText',
      label: '涂装文字 (用 / 可自由多行，仅完整模式显示)',
      type: 'text',
      placeholder: '输入单行或用 / 分多行，如 EXUSIAI / 007',
      quickValues: [
        { label: 'EXUSIAI', value: 'EXUSIAI' },
        { label: '双行: 能天使/007', value: '能天使 / UNIT 007' },
        { label: 'HEAVENLY ME', value: 'HEAVENLY ME' },
        { label: '东风奕派 007', value: '东风奕派 007' },
        { label: 'LATERANO // 01', value: 'LATERANO // 01' },
        { label: '破界 OVERRIDE', value: '破界 / OVERRIDE' },
      ],
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'subText',
      label: '机能副标题角标 (可留空)',
      type: 'text',
      skipRandomize: true,
      placeholder: '留空则不显示副标',
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'textFitMode',
      label: '长文字防溢出适配策略',
      type: 'segmented',
      skipRandomize: true,
      options: [
        { label: '底板自动加长', value: 'expandBanner' },
        { label: '字号自动缩小', value: 'shrinkText' },
        { label: '自由破框', value: 'free' },
      ],
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'textStyle',
      label: '文字融合工艺',
      type: 'segmented',
      options: [
        { label: '描边硬压字', value: 'contrastOutline' },
        { label: '喷漆真镂空', value: 'stencilKnockout' },
        { label: '极简胶印字', value: 'cleanStamp' },
      ],
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'fontSize',
      label: '基准字号',
      type: 'slider',
      min: 28,
      max: 190,
      step: 2,
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'letterSpacing',
      label: '字间距',
      type: 'slider',
      min: -4,
      max: 32,
      step: 1,
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'textRotateDelta',
      label: '文字独立旋转微调',
      type: 'slider',
      min: -45,
      max: 45,
      step: 1,
      unit: '°',
      skipRandomize: true,
      visibleWhen: (p) => p.partOutput === 'full',
    },
    {
      key: 'italicText',
      label: '斜切竞速斜体',
      type: 'boolean',
      randomTrueProb: 0.72,
      visibleWhen: (p) => p.partOutput === 'full',
    },

    // --- Semantic Color Palette ---
    { key: 'primaryColor', label: '主喷涂漆色', type: 'color', colorRole: 'primary' },
    {
      key: 'secondaryColor',
      label: '错位底喷 / 渐变副色',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.secondaryLayer || p.strokeFade === 'colorBlend',
    },
    { key: 'accentColor', label: '飞溅高光星点色', type: 'color', colorRole: 'accent' },
    {
      key: 'textColor',
      label: '文字填充色',
      type: 'color',
      colorRole: 'sticker',
      visibleWhen: (p) => p.partOutput === 'full' && p.textStyle !== 'stencilKnockout',
    },
    {
      key: 'textOutlineColor',
      label: '文字描边 / 投影深墨色',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => p.partOutput === 'full' && p.textStyle === 'contrastOutline',
    },
    { key: 'seed', label: '笔触飞溅随机种子', type: 'seed' },
  ],
  defaultParams: {
    partOutput: 'full',
    interactMode: 'multiPaint',
    brushStyle: 'dryBristle',
    bannerWidth: 740,
    bannerHeight: 196,
    tiltAngle: -7,
    curveArc: 16,
    leftCap: 'bristle',
    rightCap: 'bristle',
    edgeRoughness: 55,
    bristleTail: 65,
    sprayMist: 70,
    splatterSpread: 78,
    dryScratch: true,
    strokeFade: 'tailFade',
    fadeStrength: 75,
    secondaryLayer: true,
    layerOffset: 24,
    mainText: 'EXUSIAI',
    subText: '// LATERANO TACTICAL · 007',
    textFitMode: 'expandBanner',
    textStyle: 'contrastOutline',
    fontSize: 92,
    letterSpacing: 6,
    textRotateDelta: 0,
    italicText: true,
    primaryColor: '#ea580c',
    secondaryColor: '#facc15',
    accentColor: '#fef08a',
    textColor: '#ffffff',
    textOutlineColor: '#18181b',
    seed: 2077,
  },
  presets: [
    {
      name: '纯喷涂无字底材 (导去 PS 自由拼贴/排字)',
      params: {
        partOutput: 'baseNoText',
        brushStyle: 'dryBristle',
        bannerWidth: 820,
        bannerHeight: 210,
        tiltAngle: -6,
        curveArc: 12,
        leftCap: 'bristle',
        rightCap: 'bristle',
        edgeRoughness: 60,
        bristleTail: 75,
        sprayMist: 80,
        splatterSpread: 92,
        dryScratch: true,
        strokeFade: 'tailFade',
        fadeStrength: 70,
        secondaryLayer: true,
        layerOffset: 26,
        primaryColor: '#ea580c',
        secondaryColor: '#facc15',
        accentColor: '#fef08a',
      },
    },
    {
      name: '左端齐切无缝拼接车侧拉花条 (PS贴边专用)',
      params: {
        partOutput: 'baseNoText',
        brushStyle: 'heavyRoller',
        bannerWidth: 900,
        bannerHeight: 180,
        tiltAngle: 0,
        curveArc: 0,
        leftCap: 'flatCut',
        rightCap: 'bristle',
        edgeRoughness: 45,
        bristleTail: 85,
        sprayMist: 75,
        splatterSpread: 84,
        dryScratch: true,
        strokeFade: 'tailFade',
        fadeStrength: 80,
        secondaryLayer: true,
        layerOffset: 20,
        primaryColor: '#dc2626',
        secondaryColor: '#18181b',
        accentColor: '#fb923c',
      },
    },
    {
      name: '拉特兰炽橙叠喷 + 自适应压字',
      params: {
        partOutput: 'full',
        brushStyle: 'dryBristle',
        bannerWidth: 740,
        bannerHeight: 196,
        tiltAngle: -7,
        curveArc: 16,
        leftCap: 'bristle',
        rightCap: 'bristle',
        edgeRoughness: 55,
        bristleTail: 65,
        sprayMist: 70,
        splatterSpread: 78,
        dryScratch: true,
        strokeFade: 'tailFade',
        fadeStrength: 75,
        secondaryLayer: true,
        layerOffset: 24,
        mainText: 'EXUSIAI',
        subText: '// LATERANO TACTICAL · 007',
        textFitMode: 'expandBanner',
        textStyle: 'contrastOutline',
        fontSize: 92,
        letterSpacing: 6,
        italicText: true,
        primaryColor: '#ea580c',
        secondaryColor: '#facc15',
        accentColor: '#fef08a',
        textColor: '#ffffff',
        textOutlineColor: '#18181b',
      },
    },
    {
      name: '街头喷漆钢印真镂空 (穿透透明底)',
      params: {
        partOutput: 'full',
        brushStyle: 'heavyRoller',
        bannerWidth: 780,
        bannerHeight: 230,
        tiltAngle: -4,
        curveArc: 0,
        leftCap: 'round',
        rightCap: 'bristle',
        edgeRoughness: 48,
        bristleTail: 55,
        sprayMist: 80,
        splatterSpread: 88,
        dryScratch: true,
        strokeFade: 'endsFade',
        fadeStrength: 55,
        secondaryLayer: true,
        layerOffset: 18,
        mainText: '东风奕派 007',
        subText: 'TACTICAL WRAP // SPEC-01',
        textFitMode: 'expandBanner',
        textStyle: 'stencilKnockout',
        fontSize: 88,
        letterSpacing: 4,
        italicText: true,
        primaryColor: '#dc2626',
        secondaryColor: '#18181b',
        accentColor: '#f97316',
      },
    },
    {
      name: '后备箱爆裂彩墨团 (可去PS垫角色立绘下)',
      params: {
        partOutput: 'baseNoText',
        brushStyle: 'splatterBurst',
        bannerWidth: 660,
        bannerHeight: 360,
        tiltAngle: -8,
        curveArc: 24,
        leftCap: 'bristle',
        rightCap: 'bristle',
        edgeRoughness: 88,
        bristleTail: 72,
        sprayMist: 95,
        splatterSpread: 140,
        dryScratch: false,
        strokeFade: 'colorBlend',
        fadeStrength: 80,
        secondaryLayer: true,
        layerOffset: 36,
        primaryColor: '#ef4444',
        secondaryColor: '#facc15',
        accentColor: '#38bdf8',
      },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    const cx0 = W / 2;
    const cy0 = H / 2;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultSprayState()) as SprayInteractiveState;
    const seed = p.seed ?? 2077;
    const rough01 = clamp((p.edgeRoughness ?? 55) / 100, 0, 1);
    const bristle01 = clamp((p.bristleTail ?? 65) / 100, 0, 1);
    const spray01 = clamp((p.sprayMist ?? 70) / 100, 0, 1);
    const fade01 = clamp((p.fadeStrength ?? 75) / 100, 0, 1);
    const leftCap = (p.leftCap || 'bristle') as CapStyle;
    const rightCap = (p.rightCap || 'bristle') as CapStyle;
    const partOut = p.partOutput || 'full';

    // Parse multi-line text first so `expandBanner` or `shrinkText` can adapt cleanly!
    const showTypography = partOut === 'full';
    const rawLines = showTypography
      ? String(p.mainText || '')
          .split(/\s*\/\s*|\n+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const subStr = showTypography ? String(p.subText || '').trim() : '';

    let effFontSize = p.fontSize ?? 92;
    let effBannerWidth = clamp(p.bannerWidth ?? 740, 100, W * 1.15);
    let effBannerHeight = clamp(p.bannerHeight ?? 196, 20, H * 0.92);

    if (rawLines.length > 0) {
      const maxLinePx = Math.max(
        ...rawLines.map((ln) => estimateTextLineWidth(ln, effFontSize, p.letterSpacing ?? 6))
      );
      const totalTextH =
        rawLines.length * effFontSize * 1.12 + (subStr ? effFontSize * 0.42 : 0);

      if (p.textFitMode === 'expandBanner') {
        effBannerWidth = Math.min(W * 0.94, Math.max(effBannerWidth, maxLinePx + 130));
        effBannerHeight = Math.min(H * 0.88, Math.max(effBannerHeight, totalTextH + 54));
      } else if (p.textFitMode === 'shrinkText') {
        const maxAllowW = Math.max(100, effBannerWidth * 0.84);
        if (maxLinePx > maxAllowW) {
          effFontSize = Math.max(20, Math.floor((effFontSize * maxAllowW) / maxLinePx));
        }
      }
    }

    const halfThick = Math.max(12, effBannerHeight * 0.5);

    // Collect all strokes to render: either user's multi-paint strokes (mapped from 1000-space or scene-space) OR parametric spine!
    const customList: Pt[][] = [
      ...(state.strokes || []),
      ...(state.activeStroke && state.activeStroke.length >= 2 ? [state.activeStroke] : []),
    ];

    const spineList =
      customList.length > 0
        ? customList.map((pts) => {
            const smooth = chaikinSmooth(pts, 3, false);
            const sampler = buildArcLengthSampler(smooth, false);
            const mid = sampler.sampleAt(sampler.totalLength * 0.5);
            return { sampler, midAngleDeg: mid.deg, centerPt: [mid.x, mid.y] as Pt };
          })
        : [buildParametricSpine(cx0, cy0, effBannerWidth, p.tiltAngle ?? -7, p.curveArc ?? 16)];

    spineList.forEach((spItem, sIdx) => {
      const { sampler, midAngleDeg, centerPt } = spItem;
      const totalLen = Math.max(20, sampler.totalLength);
      const pStart = sampler.sampleAt(0);
      const pEnd = sampler.sampleAt(totalLen);
      const strokeSeed = seed + sIdx * 409;

      let mainFill = p.primaryColor || '#ea580c';
      const gradId = `spray-main-grad-${sIdx}`;
      if (p.strokeFade === 'tailFade') {
        mainFill = scene.addLinearGradient(gradId, pStart.x, pStart.y, pEnd.x, pEnd.y, [
          { offset: 0, color: p.primaryColor, opacity: 1 },
          { offset: Math.max(0.15, 1 - fade01 * 0.82), color: p.primaryColor, opacity: 0.96 },
          { offset: 1, color: p.primaryColor, opacity: Math.max(0, 1 - fade01) },
        ]);
      } else if (p.strokeFade === 'endsFade') {
        mainFill = scene.addLinearGradient(gradId, pStart.x, pStart.y, pEnd.x, pEnd.y, [
          { offset: 0, color: p.primaryColor, opacity: Math.max(0, 1 - fade01) },
          { offset: 0.28, color: p.primaryColor, opacity: 1 },
          { offset: 0.72, color: p.primaryColor, opacity: 1 },
          { offset: 1, color: p.primaryColor, opacity: Math.max(0, 1 - fade01) },
        ]);
      } else if (p.strokeFade === 'colorBlend') {
        mainFill = scene.addLinearGradient(gradId, pStart.x, pStart.y, pEnd.x, pEnd.y, [
          { offset: 0, color: p.primaryColor, opacity: 1 },
          {
            offset: 0.65,
            color: lerpColor(p.primaryColor, p.secondaryColor || '#facc15', 0.55),
            opacity: 1,
          },
          {
            offset: 1,
            color: p.secondaryColor || '#facc15',
            opacity: Math.max(0.25, 1 - fade01 * 0.45),
          },
        ]);
      } else if (p.strokeFade === 'bottomFade') {
        const nRad = (midAngleDeg + 90) * DEG2RAD;
        mainFill = scene.addLinearGradient(
          gradId,
          centerPt[0] - Math.cos(nRad) * halfThick,
          centerPt[1] - Math.sin(nRad) * halfThick,
          centerPt[0] + Math.cos(nRad) * halfThick * 1.15,
          centerPt[1] + Math.sin(nRad) * halfThick * 1.15,
          [
            { offset: 0, color: p.primaryColor, opacity: 1 },
            { offset: 0.45, color: p.primaryColor, opacity: 0.92 },
            { offset: 1, color: p.primaryColor, opacity: Math.max(0, 1 - fade01) },
          ]
        );
      }

      if (partOut !== 'splatterOnly') {
        // 1. Secondary Offset Under-Smear Layer
        if (p.secondaryLayer || p.brushStyle === 'dualCross') {
          const off = p.layerOffset ?? 24;
          const crossTilt = p.brushStyle === 'dualCross' ? 18 : -3;
          const secSpine =
            customList.length > 0
              ? (() => {
                  const shifted: Pt[] = customList[sIdx].map(([x, y]) => [
                    x + off * 0.65,
                    y + off * 0.85,
                  ]);
                  const sm = buildArcLengthSampler(chaikinSmooth(shifted, 3, false), false);
                  return { sampler: sm };
                })()
              : buildParametricSpine(
                  cx0,
                  cy0,
                  effBannerWidth * (p.brushStyle === 'dualCross' ? 0.94 : 0.98),
                  (p.tiltAngle ?? -7) + crossTilt,
                  p.curveArc ?? 16,
                  off * 0.65,
                  off * 0.85
                );

          const secBody = buildSmearBodyPath(
            secSpine.sampler,
            halfThick * (p.brushStyle === 'dualCross' ? 0.78 : 0.9),
            rough01 * 1.08,
            bristle01,
            p.brushStyle,
            leftCap,
            rightCap,
            strokeSeed + 77
          );
          scene.path(secBody, {
            fill: p.secondaryColor || '#facc15',
            fillOpacity: 0.92,
          });

          const secBristles = buildBristleStreaks(
            secSpine.sampler,
            halfThick * 0.82,
            bristle01 * 0.85,
            leftCap,
            rightCap,
            strokeSeed + 177
          );
          if (secBristles.length > 0) {
            scene.path(secBristles.join(' '), {
              fill: p.secondaryColor || '#facc15',
              fillOpacity: 0.86,
            });
          }
        }

        // 2. Primary Smear Body + Bristle Tails
        const mainBodyD = buildSmearBodyPath(
          sampler,
          halfThick,
          rough01,
          bristle01,
          p.brushStyle,
          leftCap,
          rightCap,
          strokeSeed
        );
        scene.path(mainBodyD, { fill: mainFill });

        const mainBristles = buildBristleStreaks(
          sampler,
          halfThick,
          bristle01,
          leftCap,
          rightCap,
          strokeSeed
        );
        if (mainBristles.length > 0) {
          scene.path(mainBristles.join(' '), { fill: mainFill });
        }

        // 3. Interior Dry-Scrape Gaps
        if (p.dryScratch) {
          const rngScrape = createRng(strokeSeed + 515);
          const scrapeClip = scene.addClipPath(`spray-body-clip-${sIdx}`, mainBodyD);
          const scrapeCount = 4 + Math.round(rough01 * 5);
          for (let sc = 0; sc < scrapeCount; sc++) {
            const latRatio =
              -0.72 + (sc / Math.max(1, scrapeCount - 1)) * 1.44 + (rngScrape() - 0.5) * 0.12;
            const u0 = 0.28 + rngScrape() * 0.35;
            const u1 = clamp(u0 + 0.25 + rngScrape() * 0.42, 0, 1);
            const pts: Pt[] = [];
            for (let k = 0; k <= 8; k++) {
              const u = u0 + ((u1 - u0) * k) / 8;
              const sp = sampler.sampleAt(u * totalLen);
              const nRad = (sp.deg + 90) * DEG2RAD;
              pts.push([
                sp.x + Math.cos(nRad) * halfThick * latRatio,
                sp.y + Math.sin(nRad) * halfThick * latRatio,
              ]);
            }
            scene.polyline(pts, false, {
              stroke: p.secondaryLayer ? p.secondaryColor : '#ffffff',
              strokeWidth: 1.6 + rngScrape() * 3.2,
              strokeOpacity: p.secondaryLayer ? 0.52 : 0.22,
              lineCap: 'round',
              clipId: scrapeClip,
            });
          }
        }
      }

      // 4. Aerosol Overspray Mist & Tear-Drop Splashes
      if (partOut !== 'coreOnly') {
        emitAerosolAndSplatter(
          scene,
          sampler,
          halfThick,
          spray01,
          p.splatterSpread ?? 78,
          p.primaryColor || '#ea580c',
          p.secondaryColor || '#facc15',
          p.accentColor || '#fef08a',
          p.strokeFade,
          fade01,
          leftCap,
          rightCap,
          strokeSeed
        );
      }
    });

    // 5. Flexible Multi-Line Typography & True Stencil Knockout Overlay!
    if (showTypography && rawLines.length > 0) {
      const primaryCenter = spineList[0].centerPt;
      const tx = primaryCenter[0] + (state.textOffset?.[0] ?? 0);
      const ty = primaryCenter[1] + (state.textOffset?.[1] ?? 0);
      const rotDeg = spineList[0].midAngleDeg + (p.textRotateDelta ?? 0);
      const textTf =
        Math.abs(rotDeg) > 0.1
          ? { rotateDeg: rotDeg, rotateCx: tx, rotateCy: ty }
          : undefined;

      const lineStep = effFontSize * 1.1;
      const blockH = (rawLines.length - 1) * lineStep;
      const startY = (subStr ? ty - effFontSize * 0.18 : ty) - blockH / 2;

      rawLines.forEach((lineStr, lIdx) => {
        const ly = startY + lIdx * lineStep;
        if (p.textStyle === 'stencilKnockout') {
          scene.addStencilKnockoutText({
            content: lineStr,
            x: tx,
            y: ly,
            fontSize: effFontSize,
            fontWeight: 900,
            italic: Boolean(p.italicText),
            letterSpacing: p.letterSpacing ?? 4,
            anchor: 'middle',
            transform: textTf,
            extraStrokeWidth: 2,
          });
        } else if (p.textStyle === 'contrastOutline') {
          const outlineW = Math.max(6, effFontSize * 0.15);
          const shadowOff = Math.max(5, effFontSize * 0.085);
          scene.text(
            {
              content: lineStr,
              x: tx + shadowOff,
              y: ly + shadowOff,
              fontSize: effFontSize,
              fontWeight: 900,
              italic: Boolean(p.italicText),
              letterSpacing: p.letterSpacing ?? 6,
              anchor: 'middle',
            },
            {
              fill: p.textOutlineColor || '#18181b',
              stroke: p.textOutlineColor || '#18181b',
              strokeWidth: outlineW,
              lineJoin: 'round',
              opacity: 0.88,
              transform: textTf,
            }
          );
          scene.text(
            {
              content: lineStr,
              x: tx,
              y: ly,
              fontSize: effFontSize,
              fontWeight: 900,
              italic: Boolean(p.italicText),
              letterSpacing: p.letterSpacing ?? 6,
              anchor: 'middle',
            },
            {
              fill: p.textColor || '#ffffff',
              stroke: p.textOutlineColor || '#18181b',
              strokeWidth: outlineW,
              lineJoin: 'round',
              transform: textTf,
            }
          );
        } else {
          scene.text(
            {
              content: lineStr,
              x: tx,
              y: ly,
              fontSize: effFontSize,
              fontWeight: 900,
              italic: Boolean(p.italicText),
              letterSpacing: p.letterSpacing ?? 6,
              anchor: 'middle',
            },
            {
              fill: p.textColor || '#ffffff',
              transform: textTf,
            }
          );
        }
      });

      if (subStr) {
        const subY = startY + blockH + effFontSize * 0.68;
        const subSize = Math.max(15, Math.round(effFontSize * 0.23));
        if (p.textStyle === 'stencilKnockout') {
          scene.addStencilKnockoutText({
            content: subStr,
            x: tx,
            y: subY,
            fontSize: subSize,
            fontWeight: 800,
            italic: Boolean(p.italicText),
            letterSpacing: 3,
            anchor: 'middle',
            transform: textTf,
          });
        } else if (p.textStyle === 'contrastOutline') {
          const approxTagW = Math.min(W * 0.86, estimateTextLineWidth(subStr, subSize, 3) + 36);
          scene.rect(tx - approxTagW / 2, subY - subSize * 0.72, approxTagW, subSize * 1.44, 4, {
            fill: p.textOutlineColor || '#18181b',
            fillOpacity: 0.9,
            transform: textTf,
          });
          scene.text(
            {
              content: subStr,
              x: tx,
              y: subY,
              fontSize: subSize,
              fontWeight: 700,
              italic: Boolean(p.italicText),
              letterSpacing: 3,
              anchor: 'middle',
            },
            {
              fill: p.accentColor || '#fef08a',
              transform: textTf,
            }
          );
        } else {
          scene.text(
            {
              content: subStr,
              x: tx,
              y: subY,
              fontSize: subSize,
              fontWeight: 700,
              letterSpacing: 3.5,
              anchor: 'middle',
            },
            {
              fill: p.textColor || '#ffffff',
              fillOpacity: 0.9,
              transform: textTf,
            }
          );
        }
      }
    }

    return scene;
  },
};
