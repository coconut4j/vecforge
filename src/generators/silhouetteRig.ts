import { chaikinSmooth, pointsToSmoothPath, Pt } from '../core/curve';
import { sampleImageAt } from '../core/exporter';
import { clamp, DEG2RAD, fourPointStarPath, lerp } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition, SampledImageData } from '../core/types';

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function stitchIsoContours(segments: Seg[]): Pt[][] {
  const keyOf = (x: number, y: number) => `${Math.round(x * 5)},${Math.round(y * 5)}`;
  const adj = new Map<string, { idx: number; end: 0 | 1 }[]>();
  segments.forEach((s, idx) => {
    const k1 = keyOf(s.x1, s.y1);
    const k2 = keyOf(s.x2, s.y2);
    if (!adj.has(k1)) adj.set(k1, []);
    if (!adj.has(k2)) adj.set(k2, []);
    adj.get(k1)!.push({ idx, end: 0 });
    adj.get(k2)!.push({ idx, end: 1 });
  });

  const used = new Uint8Array(segments.length);
  const loops: Pt[][] = [];

  for (let i = 0; i < segments.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const pts: Pt[] = [
      [segments[i].x1, segments[i].y1],
      [segments[i].x2, segments[i].y2],
    ];
    let growing = true;
    while (growing) {
      growing = false;
      const tail = pts[pts.length - 1];
      for (const c of adj.get(keyOf(tail[0], tail[1])) || []) {
        if (used[c.idx]) continue;
        used[c.idx] = 1;
        const sg = segments[c.idx];
        pts.push(c.end === 0 ? [sg.x2, sg.y2] : [sg.x1, sg.y1]);
        growing = true;
        break;
      }
    }
    if (pts.length >= 6) {
      const dClose = Math.hypot(
        pts[0][0] - pts[pts.length - 1][0],
        pts[0][1] - pts[pts.length - 1][1]
      );
      if (dClose < 18) pts.pop();
      loops.push(pts);
    }
  }
  return loops;
}

/**
 * Procedural Sticker Base & Mascot Silhouette Field!
 * Breaks out of fixed 2-preset lock-in with continuous parametric cloud/cat-ear/burst/ribbon silhouettes.
 */
function sampleProceduralMask(
  nx: number,
  ny: number,
  mode: string,
  p: Record<string, any>
): number {
  const x = (nx - 0.5) * 2; // -1..1
  const y = (ny - 0.5) * 2;
  const ax = Math.abs(x);

  if (mode === 'parametric') {
    const kind = p.baseKind || 'cloudPuff';
    const lobes = Math.max(4, Math.round(p.lobeCount ?? 7));
    const puff = clamp(p.puffDepth ?? 0.24, 0.06, 0.48);

    if (kind === 'cloudPuff') {
      // Fluffy scalloped cloud / cotton-candy sticker pillow
      const ex = x * 0.92;
      const ey = y * 1.15;
      const ang = Math.atan2(ey, ex);
      const r = Math.hypot(ex, ey);
      const maxR = 0.52 + Math.abs(Math.cos((ang * lobes) / 2)) * puff * 0.55;
      return r <= maxR ? 1 : 0;
    }

    if (kind === 'catRibbon') {
      // Cute cat/bunny ear round badge + bottom ribbon tails!
      const head = Math.hypot(x * 1.05, (y - 0.04) * 1.08) < 0.46;
      const earSpread = 0.24 + puff * 0.35;
      const earH = 0.22 + puff * 0.28;
      const ear = Math.hypot((ax - earSpread) * 1.65, (y + 0.38) / earH * 0.28) < 0.24;
      const cheekBow = Math.hypot((ax - 0.44) * 1.4, (y - 0.16) * 1.8) < 0.15;
      const tail = ax > 0.06 && ax < 0.36 && y > 0.34 && y < 0.64 && Math.abs(x * 1.1) - (y - 0.3) * 0.65 < 0.16;
      return head || ear || cheekBow || tail ? 1 : 0;
    }

    if (kind === 'burstSeal') {
      // Explosive manga / Y2K spiky burst badge
      const ang = Math.atan2(y, x);
      const r = Math.hypot(x, y);
      const wave = ((Math.cos(ang * lobes) + 1) * 0.5);
      const maxR = 0.38 + Math.pow(wave, 0.75) * (0.16 + puff * 0.62);
      return r <= maxR ? 1 : 0;
    }

    // wingedHeart: Plump heart core + swept angel/devil wings!
    const hx = x * 1.85;
    const hy = -(y - 0.06) * 1.85 + 0.15;
    const inHeart = Math.pow(hx * hx + hy * hy - 0.55, 3) - hx * hx * Math.pow(hy, 3) * 1.6 <= 0;
    const wingY = y + 0.05 + (ax - 0.28) * (0.45 - puff * 0.7);
    const inWing = ax > 0.22 && ax < 0.74 && Math.abs(wingY) < 0.17 * (1.12 - ax);
    return inHeart || inWing ? 1 : 0;
  }

  if (mode === 'mechaCrest') {
    const inCore = Math.hypot(x * 1.2, (y - 0.05) * 0.95) < 0.34;
    const wingY = y + ax * 0.52 - 0.08;
    const inWing = ax > 0.16 && ax < 0.72 && Math.abs(wingY) < 0.16 * (1.15 - ax);
    const inHorn = ax > 0.06 && ax < 0.56 && Math.abs(y + ax * 0.85 + 0.18) < 0.075;
    return inCore || inWing || inHorn ? 1 : 0;
  }

  // Twin-tail chibi mascot bust
  const head = Math.hypot(x * 0.95, (y + 0.08) * 1.02) < 0.34;
  const shoulders =
    ax < 0.36 && y > 0.18 && y < 0.58 && Math.hypot(x * 0.88, (y - 0.42) * 1.2) < 0.36;
  const tailCx = 0.48;
  const tailCy = 0.06;
  const dx = ax - tailCx;
  const dy = y - tailCy - dx * 0.55;
  const twinTail = Math.hypot(dx * 0.95, dy * 0.68) < 0.23;
  const bow = Math.hypot((ax - 0.32) * 1.2, (y + 0.36) * 1.35) < 0.14;
  const crown = Math.hypot(x * 1.6, (y + 0.48) * 1.3) < 0.13;
  return head || shoulders || twinTail || bow || crown ? 1 : 0;
}

function buildSilhouetteDistanceField(
  img: SampledImageData | undefined,
  sourceMode: string,
  p: Record<string, any>,
  threshold: number
) {
  const N = 88;
  const inside = new Uint8Array(N * N);

  for (let gy = 0; gy < N; gy++) {
    const ny = gy / (N - 1);
    for (let gx = 0; gx < N; gx++) {
      const nx = gx / (N - 1);
      const mappedX = (nx - 0.5) * 1.48 + 0.5;
      const mappedY = (ny - 0.5) * 1.48 + 0.5;
      let val = 0;
      if (mappedX >= 0 && mappedX <= 1 && mappedY >= 0 && mappedY <= 1) {
        if (sourceMode === 'upload' && img) {
          const s = sampleImageAt(img, mappedX, mappedY);
          val = p.useLuminance ? (1 - s.lum) * s.alpha : s.alpha;
        } else {
          val = sampleProceduralMask(mappedX, mappedY, sourceMode, p);
        }
      }
      inside[gy * N + gx] = val >= threshold ? 1 : 0;
    }
  }

  const INF = 1e9;
  const f = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    f[i] = inside[i] ? 0 : INF;
  }

  const g = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    const row = y * N;
    let d = INF;
    for (let x = 0; x < N; x++) {
      d = f[row + x] === 0 ? 0 : d + 1;
      g[row + x] = d * d;
    }
    d = INF;
    for (let x = N - 1; x >= 0; x--) {
      d = f[row + x] === 0 ? 0 : d + 1;
      if (d * d < g[row + x]) g[row + x] = d * d;
    }
  }

  const distPx = new Float32Array(N * N);
  const cellPx = 880 / (N - 1);
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < N; y++) {
      let best = INF;
      for (let ky = 0; ky < N; ky++) {
        const dy = y - ky;
        const cand = g[ky * N + x] + dy * dy;
        if (cand < best) best = cand;
      }
      distPx[y * N + x] = Math.sqrt(best) * cellPx;
    }
  }

  return { N, distPx, cellPx, origin: 60 };
}

function extractIsoContourPaths(
  field: { N: number; distPx: Float32Array; cellPx: number; origin: number },
  targetDist: number
): string {
  const { N, distPx, cellPx, origin } = field;
  const iso = Math.max(2, targetDist);
  const segs: Seg[] = [];

  const interp = (v1: number, v2: number) => {
    const dv = v2 - v1;
    if (Math.abs(dv) < 1e-5) return 0.5;
    return clamp((iso - v1) / dv, 0, 1);
  };

  for (let y = 0; y < N - 1; y++) {
    for (let x = 0; x < N - 1; x++) {
      const vTL = distPx[y * N + x];
      const vTR = distPx[y * N + x + 1];
      const vBR = distPx[(y + 1) * N + x + 1];
      const vBL = distPx[(y + 1) * N + x];

      const idx =
        (vTL <= iso ? 8 : 0) |
        (vTR <= iso ? 4 : 0) |
        (vBR <= iso ? 2 : 0) |
        (vBL <= iso ? 1 : 0);
      if (idx === 0 || idx === 15) continue;

      const x0 = origin + x * cellPx;
      const y0 = origin + y * cellPx;
      const top: Pt = [x0 + interp(vTL, vTR) * cellPx, y0];
      const right: Pt = [x0 + cellPx, y0 + interp(vTR, vBR) * cellPx];
      const bot: Pt = [x0 + interp(vBL, vBR) * cellPx, y0 + cellPx];
      const left: Pt = [x0, y0 + interp(vTL, vBL) * cellPx];

      const add = (a: Pt, b: Pt) => segs.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1] });
      switch (idx) {
        case 1:
        case 14:
          add(left, bot);
          break;
        case 2:
        case 13:
          add(bot, right);
          break;
        case 3:
        case 12:
          add(left, right);
          break;
        case 4:
        case 11:
          add(top, right);
          break;
        case 5:
          add(left, top);
          add(bot, right);
          break;
        case 6:
        case 9:
          add(top, bot);
          break;
        case 7:
        case 8:
          add(left, top);
          break;
        case 10:
          add(top, right);
          add(left, bot);
          break;
      }
    }
  }

  const loops = stitchIsoContours(segs);
  return loops
    .map((lp) => {
      const smoothed = chaikinSmooth(lp, 2, true);
      return pointsToSmoothPath(smoothed, true, true);
    })
    .join(' ');
}

export const silhouetteRigGenerator: GeneratorDefinition = {
  id: 'silhouetteRig',
  name: '剪影外扩光环',
  enName: 'silhouetteRig',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '痛车立绘与贴纸背板神器！既可上传角色透明 PNG，也可直接用参数化云朵泡芙、猫耳丝带、飞翼甜心生成多层模切白边与偏心波点背板',
  onRandomize(nextParams, _prev, rng) {
    if (nextParams.sourceMode !== 'upload') {
      nextParams.sourceMode = rng() < 0.65 ? 'parametric' : rng() < 0.5 ? 'chibi' : 'mechaCrest';
    }
    return { params: nextParams };
  },
  params: [
    {
      key: 'sourceMode',
      label: '轮廓输入源',
      type: 'segmented',
      options: [
        { label: '参数化底板', value: 'parametric' },
        { label: '上传立绘PNG', value: 'upload' },
        { label: 'Q版偶像', value: 'chibi' },
        { label: '机甲翼章', value: 'mechaCrest' },
      ],
    },
    {
      key: 'baseKind',
      label: '参数化贴纸底板造型',
      type: 'select',
      options: [
        { label: '棉花糖云朵泡芙底', value: 'cloudPuff' },
        { label: '猫耳蝴蝶结丝带章', value: 'catRibbon' },
        { label: '天使飞翼甜心徽章', value: 'wingedHeart' },
        { label: '漫画爆炸芒星底板', value: 'burstSeal' },
      ],
      visibleWhen: (p) => p.sourceMode === 'parametric',
    },
    {
      key: 'lobeCount',
      label: '云朵瓣数 / 芒星角数',
      type: 'slider',
      min: 5,
      max: 14,
      step: 1,
      visibleWhen: (p) =>
        p.sourceMode === 'parametric' && (p.baseKind === 'cloudPuff' || p.baseKind === 'burstSeal'),
    },
    {
      key: 'puffDepth',
      label: '造型蓬松 / 飞翼张力',
      type: 'slider',
      min: 0.08,
      max: 0.45,
      step: 0.02,
      visibleWhen: (p) => p.sourceMode === 'parametric',
    },
    {
      key: 'charImage',
      label: '上传透明角色 PNG / 黑白剪影',
      type: 'image',
      visibleWhen: (p) => p.sourceMode === 'upload',
    },
    {
      key: 'useLuminance',
      label: '按深色抠图 (白底图开启)',
      type: 'boolean',
      visibleWhen: (p) => p.sourceMode === 'upload',
    },
    { key: 'whiteExpand', label: '第1层：模切白边外扩', type: 'slider', min: 10, max: 65, step: 1 },
    { key: 'colorExpand', label: '第2层：彩色轮廓外扩', type: 'slider', min: 22, max: 110, step: 2 },
    { key: 'popOffset', label: '偏心波点阴影偏移', type: 'slider', min: 0, max: 52, step: 2 },
    {
      key: 'shadowPattern',
      label: '偏心层填充花纹',
      type: 'segmented',
      options: [
        { label: '波点半调', value: 'dots' },
        { label: '斜条纹', value: 'stripes' },
        { label: '纯色果冻', value: 'solid' },
      ],
    },
    { key: 'cutOrbit', label: '第3层：外圈切割虚线轨', type: 'boolean' },
    {
      key: 'orbitDist',
      label: '切割虚线外扩距离',
      type: 'slider',
      min: 45,
      max: 155,
      step: 2,
      visibleWhen: (p) => p.cutOrbit,
    },
    { key: 'showCore', label: '显示中心主体剪影占位', type: 'boolean' },
    { key: 'sparkleRing', label: '环绕闪星贴纸点缀', type: 'boolean' },
    { key: 'primaryColor', label: '外扩主色', type: 'color', colorRole: 'primary' },
    { key: 'shadowColor', label: '偏心花纹底色', type: 'color', colorRole: 'secondary' },
    {
      key: 'coreColor',
      label: '中心剪影色',
      type: 'color',
      colorRole: 'tertiary',
      visibleWhen: (p) => p.showCore,
    },
  ],
  defaultParams: {
    sourceMode: 'chibi',
    baseKind: 'catRibbon',
    lobeCount: 8,
    puffDepth: 0.24,
    useLuminance: false,
    whiteExpand: 26,
    colorExpand: 44,
    popOffset: 26,
    shadowPattern: 'dots',
    cutOrbit: true,
    orbitDist: 78,
    showCore: true,
    sparkleRing: true,
    primaryColor: '#fb7185',
    shadowColor: '#60a5fa',
    coreColor: '#f9a8d4',
  },
  presets: [
    {
      name: 'Q版偶像贴纸多层套边 (参考图同款)',
      params: {
        sourceMode: 'chibi',
        whiteExpand: 26,
        colorExpand: 44,
        popOffset: 26,
        shadowPattern: 'dots',
        cutOrbit: true,
        orbitDist: 78,
        showCore: true,
        sparkleRing: true,
        primaryColor: '#fb7185',
        shadowColor: '#60a5fa',
        coreColor: '#f9a8d4',
      },
    },
    {
      name: '参数化猫耳丝带甜心底板',
      params: {
        sourceMode: 'parametric',
        baseKind: 'catRibbon',
        puffDepth: 0.26,
        whiteExpand: 24,
        colorExpand: 42,
        popOffset: 24,
        shadowPattern: 'dots',
        cutOrbit: true,
        orbitDist: 76,
        showCore: true,
        sparkleRing: true,
        primaryColor: '#ec4899',
        shadowColor: '#38bdf8',
        coreColor: '#fbcfe8',
      },
    },
    {
      name: '棉花糖云朵泡芙贴纸背板 (可垫文字/Logo下)',
      params: {
        sourceMode: 'parametric',
        baseKind: 'cloudPuff',
        lobeCount: 7,
        puffDepth: 0.28,
        whiteExpand: 28,
        colorExpand: 48,
        popOffset: 30,
        shadowPattern: 'stripes',
        cutOrbit: true,
        orbitDist: 86,
        showCore: false,
        sparkleRing: true,
        primaryColor: '#38bdf8',
        shadowColor: '#fde047',
      },
    },
    {
      name: '机甲徽章战术切割护环',
      params: {
        sourceMode: 'mechaCrest',
        whiteExpand: 18,
        colorExpand: 34,
        popOffset: 18,
        shadowPattern: 'stripes',
        cutOrbit: true,
        orbitDist: 68,
        showCore: true,
        sparkleRing: false,
        primaryColor: '#f43f5e',
        shadowColor: '#18181b',
        coreColor: '#e4e4e7',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const img = ctx.images?.charImage;
    const effectiveMode = p.sourceMode === 'upload' && !img ? 'chibi' : p.sourceMode;

    const field = buildSilhouetteDistanceField(img, effectiveMode, p, 0.25);

    const coreD = extractIsoContourPaths(field, 4);
    const whiteD = extractIsoContourPaths(field, p.whiteExpand);
    const colorD = extractIsoContourPaths(field, Math.max(p.whiteExpand + 6, p.colorExpand));

    if (p.popOffset > 0 && colorD) {
      const offX = p.popOffset * 0.85;
      const offY = p.popOffset;
      const shiftedClipId = scene.addClipPath('sil-pop-clip', colorD);
      scene.path(colorD, {
        fill: p.shadowColor,
        transform: { translateX: offX, translateY: offY },
      });

      if (p.shadowPattern === 'dots') {
        for (let y = 100; y <= 900; y += 22) {
          const shift = ((y / 22) | 0) % 2 === 0 ? 0 : 11;
          for (let x = 100; x <= 900; x += 22) {
            scene.circle(x + shift, y, 5.2, {
              fill: '#ffffff',
              fillOpacity: 0.55,
              clipId: shiftedClipId,
              transform: { translateX: offX, translateY: offY },
            });
          }
        }
      } else if (p.shadowPattern === 'stripes') {
        const ang = -38 * DEG2RAD;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        for (let k = -30; k <= 30; k++) {
          const ox = 500 - sin * k * 20;
          const oy = 500 + cos * k * 20;
          scene.line(ox - cos * 700, oy - sin * 700, ox + cos * 700, oy + sin * 700, {
            stroke: '#ffffff',
            strokeWidth: 7,
            strokeOpacity: 0.45,
            clipId: shiftedClipId,
            transform: { translateX: offX, translateY: offY },
          });
        }
      }
    }

    if (colorD) {
      scene.path(colorD, { fill: p.primaryColor });
    }

    if (whiteD) {
      scene.path(whiteD, { fill: '#ffffff' });
    }

    if (p.showCore && coreD) {
      scene.path(coreD, {
        fill: p.coreColor,
        stroke: p.primaryColor,
        strokeWidth: 3,
      });
    }

    if (p.cutOrbit) {
      const orbitD = extractIsoContourPaths(
        field,
        Math.max(p.colorExpand + 18, p.orbitDist)
      );
      if (orbitD) {
        scene.path(orbitD, {
          stroke: p.primaryColor,
          strokeWidth: 3.5,
          dashArray: [16, 10, 4, 10],
          lineCap: 'round',
          fill: 'none',
        });
      }
    }

    if (p.sparkleRing) {
      const angles = [-135, -42, 28, 148, -88];
      const targetR = Math.max(p.colorExpand + 10, p.orbitDist * 0.92);
      angles.forEach((deg, idx) => {
        const rad = deg * DEG2RAD;
        let hitR = 260;
        for (let r = 40; r <= 430; r += 8) {
          const wx = 500 + Math.cos(rad) * r;
          const wy = 500 + Math.sin(rad) * r;
          const gx = clamp(Math.round((wx - field.origin) / field.cellPx), 0, field.N - 1);
          const gy = clamp(Math.round((wy - field.origin) / field.cellPx), 0, field.N - 1);
          if (field.distPx[gy * field.N + gx] >= targetR) {
            hitR = r;
            break;
          }
        }
        const sx = lerp(500, 500 + Math.cos(rad) * hitR, 1);
        const sy = lerp(500, 500 + Math.sin(rad) * hitR, 1);
        const sz = idx % 2 === 0 ? 28 : 20;
        const sd = fourPointStarPath(sx, sy, sz * 0.85, sz * 1.15, 0.22);
        scene.path(sd, {
          fill: '#ffffff',
          stroke: '#ffffff',
          strokeWidth: 10,
          lineJoin: 'round',
        });
        scene.path(sd, {
          fill: idx % 2 === 0 ? p.primaryColor : p.shadowColor,
        });
      });
    }

    return scene;
  },
};
