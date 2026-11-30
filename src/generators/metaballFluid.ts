import { chaikinSmooth, Pt } from '../core/curve';
import { clamp, createRng, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface MetaballBlob {
  nx: number;
  ny: number;
  r: number;
  kind: 'orb' | 'star';
}

interface MetaballState {
  blobs: MetaballBlob[];
  draggingIdx: number | null;
}

function defaultMetaballState(): MetaballState {
  return {
    blobs: [
      { nx: 0.34, ny: 0.48, r: 108, kind: 'star' },
      { nx: 0.53, ny: 0.44, r: 92, kind: 'orb' },
      { nx: 0.68, ny: 0.55, r: 104, kind: 'star' },
      { nx: 0.44, ny: 0.63, r: 74, kind: 'orb' },
      { nx: 0.6, ny: 0.33, r: 62, kind: 'orb' },
    ],
    draggingIdx: null,
  };
}

/**
 * Evaluates scalar metaball field at pixel coordinate (px, py)
 */
function evalMetaballField(
  px: number,
  py: number,
  blobsPx: Array<{ x: number; y: number; r: number; kind: 'orb' | 'star' }>,
  fieldMode: string,
  gooeyPower: number
): number {
  let sum = 0;
  for (let i = 0; i < blobsPx.length; i++) {
    const b = blobsPx[i];
    const dx = px - b.x;
    const dy = py - b.y;
    const distSq = dx * dx + dy * dy + 16;
    const dist = Math.sqrt(distSq);

    let effR = b.r;
    if (fieldMode === 'acidStar' || (fieldMode === 'hybridY2k' && b.kind === 'star')) {
      const ang = Math.atan2(dy, dx);
      // 4-pointed Y2K chrome star modulation!
      effR = b.r * (0.76 + 0.38 * Math.pow(Math.abs(Math.cos(2 * ang)), 1.35));
    } else if (fieldMode === 'dripLava') {
      // Vertical tear-drop elongation
      const vertStretch = dy > 0 ? 1.28 : 0.88;
      effR = b.r * (1 + 0.16 * (dy / Math.max(30, dist))) * vertStretch;
    }

    sum += Math.pow(effR / dist, gooeyPower);
  }
  return sum;
}

/**
 * Extracts closed, linearly-interpolated Marching Squares iso-contour loops
 * and smooths them with closed Chaikin corner cutting into silky vector paths.
 */
function extractIsoContourPath(
  grid: Float32Array,
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
  threshold: number,
  smoothPasses = 3
): string {
  interface Seg {
    aKey: number;
    bKey: number;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    used: boolean;
  }

  // Unique integer key for every grid edge so adjacent Marching Squares cells stitch in O(1)!
  // Horizontal edges: row * (cols + 1) + col
  // Vertical edges: offset + row * (cols + 1) + col
  const hOffset = 0;
  const vOffset = (rows + 2) * (cols + 2);

  const segments: Seg[] = [];
  const adj = new Map<number, number[]>();

  const addAdj = (k: number, segIdx: number) => {
    let arr = adj.get(k);
    if (!arr) {
      arr = [];
      adj.set(k, arr);
    }
    arr.push(segIdx);
  };

  const interp = (v1: number, v2: number) => {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-6) return 0.5;
    return clamp((threshold - v1) / denom, 0.01, 0.99);
  };

  for (let r = 0; r < rows; r++) {
    const y0 = r * cellH;
    const y1 = (r + 1) * cellH;
    for (let c = 0; c < cols; c++) {
      const x0 = c * cellW;
      const x1 = (c + 1) * cellW;

      const vTL = grid[r * (cols + 1) + c];
      const vTR = grid[r * (cols + 1) + (c + 1)];
      const vBR = grid[(r + 1) * (cols + 1) + (c + 1)];
      const vBL = grid[(r + 1) * (cols + 1) + c];

      let mask = 0;
      if (vTL >= threshold) mask |= 8;
      if (vTR >= threshold) mask |= 4;
      if (vBR >= threshold) mask |= 2;
      if (vBL >= threshold) mask |= 1;

      if (mask === 0 || mask === 15) continue;

      // Edge 0: Top (TL -> TR)
      const eTopKey = hOffset + r * (cols + 1) + c;
      const eTopX = x0 + interp(vTL, vTR) * cellW;
      const eTopY = y0;

      // Edge 1: Right (TR -> BR)
      const eRightKey = vOffset + r * (cols + 1) + (c + 1);
      const eRightX = x1;
      const eRightY = y0 + interp(vTR, vBR) * cellH;

      // Edge 2: Bottom (BL -> BR)
      const eBotKey = hOffset + (r + 1) * (cols + 1) + c;
      const eBotX = x0 + interp(vBL, vBR) * cellW;
      const eBotY = y1;

      // Edge 3: Left (TL -> BL)
      const eLeftKey = vOffset + r * (cols + 1) + c;
      const eLeftX = x0;
      const eLeftY = y0 + interp(vTL, vBL) * cellH;

      const pushSeg = (
        kA: number,
        ax: number,
        ay: number,
        kB: number,
        bx: number,
        by: number
      ) => {
        const idx = segments.length;
        segments.push({ aKey: kA, bKey: kB, ax, ay, bx, by, used: false });
        addAdj(kA, idx);
        addAdj(kB, idx);
      };

      const centerAvg = (vTL + vTR + vBR + vBL) * 0.25;

      switch (mask) {
        case 1:
        case 14:
          pushSeg(eLeftKey, eLeftX, eLeftY, eBotKey, eBotX, eBotY);
          break;
        case 2:
        case 13:
          pushSeg(eBotKey, eBotX, eBotY, eRightKey, eRightX, eRightY);
          break;
        case 3:
        case 12:
          pushSeg(eLeftKey, eLeftX, eLeftY, eRightKey, eRightX, eRightY);
          break;
        case 4:
        case 11:
          pushSeg(eTopKey, eTopX, eTopY, eRightKey, eRightX, eRightY);
          break;
        case 5:
          // Saddle cell disambiguation using asymptotic decider / center average
          if (centerAvg >= threshold) {
            pushSeg(eLeftKey, eLeftX, eLeftY, eTopKey, eTopX, eTopY);
            pushSeg(eBotKey, eBotX, eBotY, eRightKey, eRightX, eRightY);
          } else {
            pushSeg(eLeftKey, eLeftX, eLeftY, eBotKey, eBotX, eBotY);
            pushSeg(eTopKey, eTopX, eTopY, eRightKey, eRightX, eRightY);
          }
          break;
        case 6:
        case 9:
          pushSeg(eTopKey, eTopX, eTopY, eBotKey, eBotX, eBotY);
          break;
        case 7:
        case 8:
          pushSeg(eLeftKey, eLeftX, eLeftY, eTopKey, eTopX, eTopY);
          break;
        case 10:
          if (centerAvg >= threshold) {
            pushSeg(eLeftKey, eLeftX, eLeftY, eBotKey, eBotX, eBotY);
            pushSeg(eTopKey, eTopX, eTopY, eRightKey, eRightX, eRightY);
          } else {
            pushSeg(eLeftKey, eLeftX, eLeftY, eTopKey, eTopX, eTopY);
            pushSeg(eBotKey, eBotX, eBotY, eRightKey, eRightX, eRightY);
          }
          break;
      }
    }
  }

  // Stitch connected segments into closed / boundary polylines
  const subpaths: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const startSeg = segments[i];
    if (startSeg.used) continue;
    startSeg.used = true;

    const pts: Pt[] = [
      [startSeg.ax, startSeg.ay],
      [startSeg.bx, startSeg.by],
    ];

    let curKey = startSeg.bKey;
    const headKey = startSeg.aKey;
    let closed = false;

    while (true) {
      if (curKey === headKey) {
        closed = true;
        break;
      }
      const candidates = adj.get(curKey);
      if (!candidates) break;
      let nextIdx = -1;
      for (const cIdx of candidates) {
        if (!segments[cIdx].used) {
          nextIdx = cIdx;
          break;
        }
      }
      if (nextIdx < 0) break;
      const seg = segments[nextIdx];
      seg.used = true;
      if (seg.aKey === curKey) {
        pts.push([seg.bx, seg.by]);
        curKey = seg.bKey;
      } else {
        pts.push([seg.ax, seg.ay]);
        curKey = seg.aKey;
      }
    }

    if (pts.length < 4) continue;
    if (closed) pts.pop(); // Remove duplicate closing vertex before closed Chaikin

    const smoothed = smoothPasses > 0 ? chaikinSmooth(pts, smoothPasses, true) : pts;
    const d =
      smoothed.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') +
      ' Z';
    subpaths.push(d);
  }

  return subpaths.join(' ');
}

export const metaballFluidGenerator: GeneratorDefinition = {
  id: 'metaballFluid',
  name: '液态融球粘连',
  enName: 'metaballFluid',
  category: 'organic',
  categoryLabel: '有机与流体',
  description:
    '基于标量势场与 Marching Squares 等值线实时提取纯矢量液态水银、Y2K 酸性星芒粘连流体、等势涟漪环与包胶贴纸底托',
  interactionHint: '直接拖拽任意液滴核心感受水银拉丝粘连！按住 Shift 点击画布空白处可直接滴入新液核',
  customActions: [
    { id: 'addOrb', label: '+ 滴入液核', variant: 'primary' },
    { id: 'addStar', label: '+ 滴入酸性星核', variant: 'primary' },
    { id: 'scatterCluster', label: '随机重排聚落' },
    { id: 'resetCluster', label: '恢复默认五核', variant: 'danger' },
  ],
  createInitialInteractiveState: () => defaultMetaballState(),
  onAction(actionId, p, rawState) {
    const state = (rawState || defaultMetaballState()) as MetaballState;
    const rng = createRng((p.seed ?? 1024) + Date.now() % 10000);
    if (actionId === 'resetCluster') {
      return { interactiveState: defaultMetaballState() };
    }
    if (actionId === 'addOrb' || actionId === 'addStar') {
      const nextBlobs: MetaballBlob[] = [
        ...state.blobs.slice(-11),
        {
          nx: 0.25 + rng() * 0.5,
          ny: 0.25 + rng() * 0.5,
          r: 68 + Math.round(rng() * 52),
          kind: actionId === 'addStar' ? 'star' : 'orb',
        },
      ];
      return { interactiveState: { blobs: nextBlobs, draggingIdx: null } };
    }
    if (actionId === 'scatterCluster') {
      const count = 4 + Math.floor(rng() * 4);
      const blobs: MetaballBlob[] = [];
      for (let i = 0; i < count; i++) {
        blobs.push({
          nx: 0.26 + rng() * 0.48,
          ny: 0.28 + rng() * 0.44,
          r: 64 + Math.round(rng() * 58),
          kind: rng() < 0.45 ? 'star' : 'orb',
        });
      }
      return { interactiveState: { blobs, draggingIdx: null } };
    }
    return {};
  },
  onRandomize(nextParams, _rawState, rng) {
    const count = 4 + Math.floor(rng() * 4);
    const blobs: MetaballBlob[] = [];
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + rng() * 0.8;
      const dist = 0.08 + rng() * 0.19;
      blobs.push({
        nx: clamp(0.5 + Math.cos(ang) * dist * 1.15, 0.22, 0.78),
        ny: clamp(0.5 + Math.sin(ang) * dist, 0.24, 0.76),
        r: 68 + Math.round(rng() * 54),
        kind: rng() < 0.5 ? 'star' : 'orb',
      });
    }
    nextParams.gooeyViscosity = 45 + Math.round(rng() * 40);
    return {
      params: nextParams,
      interactiveState: { blobs, draggingIdx: null },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultMetaballState()) as MetaballState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const nx = clamp(ev.x / W, 0.08, 0.92);
    const ny = clamp(ev.y / H, 0.08, 0.92);

    if (ev.type === 'pointerdown') {
      let bestIdx = -1;
      let bestDist = 85;
      state.blobs.forEach((b, idx) => {
        const d = Math.hypot(b.nx * W - ev.x, b.ny * H - ev.y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });

      if (ev.shiftKey && bestIdx < 0) {
        const nextBlobs: MetaballBlob[] = [
          ...state.blobs.slice(-11),
          { nx, ny, r: 84, kind: p.fieldMode === 'acidStar' ? 'star' : 'orb' },
        ];
        return { blobs: nextBlobs, draggingIdx: nextBlobs.length - 1 };
      }

      if (bestIdx >= 0) {
        const nextBlobs = [...state.blobs];
        nextBlobs[bestIdx] = { ...nextBlobs[bestIdx], nx, ny };
        return { blobs: nextBlobs, draggingIdx: bestIdx };
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.draggingIdx !== null) {
      const nextBlobs = [...state.blobs];
      if (nextBlobs[state.draggingIdx]) {
        nextBlobs[state.draggingIdx] = { ...nextBlobs[state.draggingIdx], nx, ny };
      }
      return { ...state, blobs: nextBlobs };
    }

    if (ev.type === 'pointerup') {
      return { ...state, draggingIdx: null };
    }
    return null;
  },
  params: [
    {
      key: 'fieldMode',
      label: '流体势场核形态',
      type: 'segmented',
      options: [
        { label: 'Y2K 星球混融', value: 'hybridY2k' },
        { label: '水银圆球', value: 'mercury' },
        { label: '酸性十字星', value: 'acidStar' },
        { label: '熔岩垂滴', value: 'dripLava' },
      ],
    },
    { key: 'blobScale', label: '液团整体体量', type: 'slider', min: 55, max: 165, step: 5, unit: '%' },
    { key: 'gooeyViscosity', label: '拉丝粘连张力', type: 'slider', min: 20, max: 95, step: 5, unit: '%' },
    {
      key: 'renderLook',
      label: '表面渲染质感',
      type: 'segmented',
      options: [
        { label: '液态包浆高光', value: 'chromeJelly' },
        { label: '等势涟漪线框', value: 'isoTopo' },
        { label: '贴纸硬边撞色', value: 'popSticker' },
      ],
    },
    { key: 'stickerBorder', label: '外围模切贴纸底托', type: 'boolean', randomTrueProb: 0.65 },
    { key: 'innerIsoRings', label: '内部嵌套等势环数', type: 'slider', min: 0, max: 5, step: 1 },
    { key: 'showHandles', label: '显示液核锚点 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '液态主色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '流体融合副色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '包浆高光 / 等势线色', type: 'color', colorRole: 'accent' },
    { key: 'stickerColor', label: '模切外底托色', type: 'color', colorRole: 'sticker' },
    { key: 'inkColor', label: '轮廓描边墨色', type: 'color', colorRole: 'ink' },
    { key: 'seed', label: '星核微扰种子', type: 'seed' },
  ],
  defaultParams: {
    fieldMode: 'hybridY2k',
    blobScale: 105,
    gooeyViscosity: 65,
    renderLook: 'chromeJelly',
    stickerBorder: true,
    innerIsoRings: 2,
    showHandles: true,
    primaryColor: '#ec4899',
    secondaryColor: '#6366f1',
    accentColor: '#67e8f9',
    stickerColor: '#ffffff',
    inkColor: '#18181b',
    seed: 1024,
  },
  presets: [
    {
      name: 'Y2K 千禧酸性星芒水银融液',
      params: {
        fieldMode: 'hybridY2k',
        blobScale: 105,
        gooeyViscosity: 65,
        renderLook: 'chromeJelly',
        stickerBorder: true,
        innerIsoRings: 2,
        primaryColor: '#ec4899',
        secondaryColor: '#6366f1',
        accentColor: '#67e8f9',
        stickerColor: '#ffffff',
        inkColor: '#18181b',
      },
    },
    {
      name: '街头波普荧光绿史莱姆贴纸底托',
      params: {
        fieldMode: 'dripLava',
        blobScale: 115,
        gooeyViscosity: 75,
        renderLook: 'popSticker',
        stickerBorder: true,
        innerIsoRings: 1,
        primaryColor: '#84cc16',
        secondaryColor: '#facc15',
        accentColor: '#ffffff',
        stickerColor: '#18181b',
        inkColor: '#18181b',
      },
    },
    {
      name: '赛博磁场等势拓扑流体线框',
      params: {
        fieldMode: 'mercury',
        blobScale: 110,
        gooeyViscosity: 60,
        renderLook: 'isoTopo',
        stickerBorder: false,
        innerIsoRings: 5,
        primaryColor: '#38bdf8',
        secondaryColor: '#818cf8',
        accentColor: '#f472b6',
        stickerColor: '#09090b',
        inkColor: '#e0f2fe',
      },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultMetaballState()) as MetaballState;
    const scaleMul = (p.blobScale ?? 105) / 100;
    const visc01 = clamp((p.gooeyViscosity ?? 65) / 100, 0.1, 0.98);
    // Lower power = longer sticky liquid bridges; higher power = snappier droplets
    const gooeyPower = 2.65 - visc01 * 1.15;

    const blobsPx = (state.blobs || defaultMetaballState().blobs).map((b) => ({
      x: b.nx * W,
      y: b.ny * H,
      r: b.r * scaleMul,
      kind: b.kind,
    }));

    // Adaptive Marching Squares grid (~12px cells -> crisp smooth curves in ~2ms!)
    const cols = Math.round(clamp(W / 12, 64, 130));
    const rows = Math.round(clamp(H / 12, 54, 120));
    const cellW = W / cols;
    const cellH = H / rows;

    const grid = new Float32Array((cols + 1) * (rows + 1));
    for (let r = 0; r <= rows; r++) {
      const py = r * cellH;
      const rowOff = r * (cols + 1);
      for (let c = 0; c <= cols; c++) {
        grid[rowOff + c] = evalMetaballField(c * cellW, py, blobsPx, p.fieldMode, gooeyPower);
      }
    }

    const baseThreshold = 1.0;

    // 1. Die-Cut Outer Sticker Iso-Contour (`threshold = 0.72` naturally inflates around the whole merged silhouette!)
    if (p.stickerBorder) {
      const outerD = extractIsoContourPath(grid, cols, rows, cellW, cellH, 0.72, 3);
      if (outerD) {
        scene.path(outerD, {
          fill: p.stickerColor || '#ffffff',
          fillRule: 'evenodd',
          stroke: p.inkColor || '#18181b',
          strokeWidth: 4.5,
          lineJoin: 'round',
        });
      }
    }

    // 2. Main Merged Liquid Body
    const mainD = extractIsoContourPath(grid, cols, rows, cellW, cellH, baseThreshold, 3);
    if (mainD) {
      const gradFill = scene.addLinearGradient('metaball-liquid-grad', W * 0.18, H * 0.18, W * 0.82, H * 0.82, [
        { offset: 0, color: p.primaryColor || '#ec4899' },
        { offset: 0.55, color: p.secondaryColor || '#6366f1' },
        { offset: 1, color: lerpColor(p.secondaryColor || '#6366f1', p.accentColor || '#67e8f9', 0.55) },
      ]);

      if (p.renderLook === 'isoTopo') {
        scene.path(mainD, {
          fill: p.primaryColor || '#38bdf8',
          fillOpacity: 0.14,
          fillRule: 'evenodd',
          stroke: p.primaryColor || '#38bdf8',
          strokeWidth: 3.2,
          lineJoin: 'round',
        });
      } else {
        scene.path(mainD, {
          fill: p.renderLook === 'popSticker' ? p.primaryColor : gradFill,
          fillRule: 'evenodd',
          stroke: p.inkColor || '#18181b',
          strokeWidth: p.renderLook === 'popSticker' ? 5 : 2.8,
          lineJoin: 'round',
        });
      }

      // 3. Concentric Inner Iso-Potential Rings
      const ringCount = clamp(Math.round(p.innerIsoRings ?? 2), 0, 6);
      for (let k = 1; k <= ringCount; k++) {
        const isoT = baseThreshold + k * (p.renderLook === 'isoTopo' ? 0.36 : 0.48);
        const ringD = extractIsoContourPath(grid, cols, rows, cellW, cellH, isoT, 3);
        if (!ringD) continue;
        if (p.renderLook === 'popSticker' && k === 1) {
          scene.path(ringD, {
            fill: p.secondaryColor || '#facc15',
            fillOpacity: 0.65,
            fillRule: 'evenodd',
          });
        } else {
          scene.path(ringD, {
            fill: 'none',
            stroke: k % 2 === 1 ? p.accentColor || '#67e8f9' : '#ffffff',
            strokeWidth: p.renderLook === 'isoTopo' ? 2.2 : 1.8,
            strokeOpacity: p.renderLook === 'isoTopo' ? 0.85 : 0.52,
            dashArray: p.renderLook === 'isoTopo' && k % 2 === 0 ? [8, 5] : undefined,
          });
        }
      }

      // 4. Chrome / Jelly Specular Highlight Lobe (high iso-contour shifted toward light source & clipped to body!)
      if (p.renderLook === 'chromeJelly') {
        const bodyClip = scene.addClipPath('metaball-body-clip', mainD);
        const specD = extractIsoContourPath(grid, cols, rows, cellW, cellH, 1.52, 3);
        if (specD) {
          scene.path(specD, {
            fill: '#ffffff',
            fillOpacity: 0.34,
            fillRule: 'evenodd',
            clipId: bodyClip,
            transform: { translateX: -10, translateY: -12 },
          });
        }
        const coreSpecD = extractIsoContourPath(grid, cols, rows, cellW, cellH, 2.25, 3);
        if (coreSpecD) {
          scene.path(coreSpecD, {
            fill: p.accentColor || '#67e8f9',
            fillOpacity: 0.55,
            fillRule: 'evenodd',
            clipId: bodyClip,
            transform: { translateX: -14, translateY: -16 },
          });
        }
      }
    }

    // Guide-only Interactive Droplet Handles
    if (p.showHandles !== false) {
      blobsPx.forEach((b, idx) => {
        scene.circle(b.x, b.y, 8, {
          fill: state.draggingIdx === idx ? '#38bdf8' : '#09090b',
          fillOpacity: 0.78,
          stroke: b.kind === 'star' ? '#facc15' : '#38bdf8',
          strokeWidth: 2.2,
          guideOnly: true,
        });
      });
    }

    return scene;
  },
};
