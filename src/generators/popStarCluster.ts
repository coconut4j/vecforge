import { buildArcLengthSampler, chaikinSmooth, Pt } from '../core/curve';
import { clamp, createRng, DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface StarBeltState {
  /** Free N-node spline control points in normalized [0..1] artboard coords */
  nodes: Pt[];
  draggingIdx: number | null;
}

function getPathPresetNodes(preset: string): Pt[] {
  switch (preset) {
    case 'archCurve':
      return [
        [0.14, 0.76],
        [0.5, 0.24],
        [0.86, 0.76],
      ];
    case 'diagSweep':
      return [
        [0.12, 0.82],
        [0.48, 0.54],
        [0.88, 0.18],
      ];
    case 'sWave':
      return [
        [0.1, 0.68],
        [0.36, 0.28],
        [0.64, 0.72],
        [0.9, 0.32],
      ];
    case 'ringLoop':
      return [
        [0.5, 0.2],
        [0.78, 0.5],
        [0.5, 0.8],
        [0.22, 0.5],
        [0.46, 0.22],
      ];
    case 'clusterBurst':
    default:
      return [
        [0.3, 0.54],
        [0.5, 0.44],
        [0.7, 0.54],
      ];
  }
}

function defaultStarBeltState(): StarBeltState {
  return {
    nodes: getPathPresetNodes('sWave'),
    draggingIdx: null,
  };
}

function buildStarPolygonPath(
  cx: number,
  cy: number,
  rOut: number,
  rIn: number,
  points: number,
  rotDeg: number,
  punkJitter = 0,
  rng?: () => number
): string {
  const verts = points * 2;
  const parts: string[] = [];
  for (let i = 0; i < verts; i++) {
    const isTip = i % 2 === 0;
    const jit = isTip && punkJitter > 0 && rng ? 1 + (rng() - 0.5) * punkJitter : 1;
    const r = (isTip ? rOut : rIn) * jit;
    const a = (i * Math.PI) / points - Math.PI / 2 + rotDeg * DEG2RAD;
    parts.push(`${i === 0 ? 'M' : 'L'} ${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
  }
  parts.push('Z');
  return parts.join(' ');
}

function buildLightningPath(cx: number, cy: number, size: number, rotDeg: number): string {
  const raw: Pt[] = [
    [0.15, -1.05],
    [-0.55, 0.08],
    [-0.04, 0.08],
    [-0.28, 1.05],
    [0.58, -0.14],
    [0.06, -0.14],
  ];
  const rad = rotDeg * DEG2RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return (
    raw
      .map(([lx, ly], idx) => {
        const px = cx + (lx * c - ly * s) * size;
        const py = cy + (lx * s + ly * c) * size;
        return `${idx === 0 ? 'M' : 'L'} ${fmt(px)} ${fmt(py)}`;
      })
      .join(' ') + ' Z'
  );
}

function buildHeartPath(cx: number, cy: number, size: number, rotDeg: number): string {
  const pts: string[] = [];
  const rad = rotDeg * DEG2RAD;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const steps = 28;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const lx = (16 * Math.pow(Math.sin(t), 3)) / 17;
    const ly =
      -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17;
    const px = cx + (lx * c - ly * s) * size;
    const py = cy + (lx * s + ly * c) * size;
    pts.push(`${i === 0 ? 'M' : 'L'} ${fmt(px)} ${fmt(py)}`);
  }
  pts.push('Z');
  return pts.join(' ');
}

export const popStarClusterGenerator: GeneratorDefinition = {
  id: 'popStarCluster',
  name: '自由路径贴纸簇',
  enName: 'popStarCluster',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '沿任意自由贝塞尔样条生成多层彩色同心外描边 + 漫画硬投影 + 波普网点内芯的图形簇（五角星/四芒星/闪电/甜心），支持画布增删拖拽节点',
  interactionHint:
    '拖拽蓝色锚点任意弯曲路径 · 点击空白处新增锚点（最多 10 点）· 按住 Alt 点击锚点可删除',
  customActions: [
    { id: 'sWave', label: 'S 形流线', variant: 'primary' },
    { id: 'archCurve', label: '拱形弧带' },
    { id: 'diagSweep', label: '对角斜扫' },
    { id: 'ringLoop', label: '环绕花环' },
  ],
  createInitialInteractiveState: () => defaultStarBeltState(),
  onAction(actionId) {
    if (['sWave', 'archCurve', 'diagSweep', 'ringLoop'].includes(actionId)) {
      return { interactiveState: { nodes: getPathPresetNodes(actionId), draggingIdx: null } };
    }
    return {};
  },
  onRandomize(nextParams, _rawState, rng, options) {
    if (options?.lockStructure) {
      return { params: nextParams };
    }
    const modes = ['sWave', 'archCurve', 'diagSweep', 'ringLoop', 'clusterBurst'];
    const picked = modes[Math.floor(rng() * modes.length)];
    return {
      params: nextParams,
      interactiveState: { nodes: getPathPresetNodes(picked), draggingIdx: null },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultStarBeltState()) as StarBeltState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const nx = clamp(ev.x / W, 0.05, 0.95);
    const ny = clamp(ev.y / H, 0.05, 0.95);

    if (ev.type === 'pointerdown') {
      let best = -1;
      let bestD = 38;
      state.nodes.forEach(([px, py], i) => {
        const d = Math.hypot(px * W - ev.x, py * H - ev.y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });

      // Alt + click deletes an existing node (keep at least 2 nodes)
      if (best >= 0 && ev.altKey && state.nodes.length > 2) {
        const nextNodes = state.nodes.filter((_, idx) => idx !== best);
        return { nodes: nextNodes, draggingIdx: null };
      }

      // Grab existing node
      if (best >= 0) {
        const nextNodes = [...state.nodes];
        nextNodes[best] = [nx, ny];
        return { nodes: nextNodes, draggingIdx: best };
      }

      // Click empty space -> insert new node at nearest segment or append (up to 10 nodes)
      if (state.nodes.length < 10) {
        let insertAt = state.nodes.length;
        let minSegDist = Infinity;
        for (let i = 0; i < state.nodes.length - 1; i++) {
          const ax = state.nodes[i][0] * W;
          const ay = state.nodes[i][1] * H;
          const bx = state.nodes[i + 1][0] * W;
          const by = state.nodes[i + 1][1] * H;
          const mx = (ax + bx) * 0.5;
          const my = (ay + by) * 0.5;
          const d = Math.hypot(ev.x - mx, ev.y - my);
          if (d < minSegDist) {
            minSegDist = d;
            insertAt = d < 180 ? i + 1 : state.nodes.length;
          }
        }
        const nextNodes = [...state.nodes];
        nextNodes.splice(insertAt, 0, [nx, ny]);
        return { nodes: nextNodes, draggingIdx: insertAt };
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.draggingIdx !== null) {
      const nextNodes = [...state.nodes];
      if (state.draggingIdx >= 0 && state.draggingIdx < nextNodes.length) {
        nextNodes[state.draggingIdx] = [nx, ny];
      }
      return { ...state, nodes: nextNodes };
    }

    if (ev.type === 'pointerup') {
      return { ...state, draggingIdx: null };
    }
    return null;
  },
  params: [
    {
      key: 'popStyle',
      label: '贴纸图形母体',
      type: 'segmented',
      options: [
        { label: '波普五角星', value: 'popFive' },
        { label: '摇滚爆炸星', value: 'punkBurst' },
        { label: '星+闪电', value: 'starLightning' },
        { label: '星+甜心混排', value: 'sweetMix' },
      ],
    },
    { key: 'starCount', label: '图形排列数量', type: 'slider', min: 5, max: 30, step: 1 },
    { key: 'starSize', label: '主图形尺寸', type: 'slider', min: 40, max: 168, step: 4 },
    { key: 'beltSpread', label: '沿线散落带宽', type: 'slider', min: 0, max: 180, step: 5 },
    { key: 'taperEnds', label: '首尾自然收小', type: 'boolean', randomTrueProb: 0.78 },
    { key: 'outlineRings', label: '彩色同心外扩描边层数', type: 'slider', min: 1, max: 4, step: 1 },
    { key: 'shadowOffset', label: '漫画硬投影偏移', type: 'slider', min: 0, max: 22, step: 2 },
    { key: 'halftoneCore', label: '图形内芯半调网点', type: 'boolean', randomTrueProb: 0.7 },
    { key: 'showHandles', label: '显示路径控制锚点 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '主色 A', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '副色 B', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '点缀色 C', type: 'color', colorRole: 'accent' },
    { key: 'stickerColor', label: '模切贴纸白边色', type: 'color', colorRole: 'sticker' },
    { key: 'inkColor', label: '内框与硬投影墨色', type: 'color', colorRole: 'ink' },
    { key: 'seed', label: '大小与旋转种子', type: 'seed' },
  ],
  defaultParams: {
    popStyle: 'starLightning',
    starCount: 15,
    starSize: 94,
    beltSpread: 55,
    taperEnds: true,
    outlineRings: 3,
    shadowOffset: 10,
    halftoneCore: true,
    showHandles: true,
    primaryColor: '#ec4899',
    secondaryColor: '#06b6d4',
    accentColor: '#facc15',
    stickerColor: '#ffffff',
    inkColor: '#09090b',
    seed: 2026,
  },
  presets: [
    {
      name: '霓虹粉青黄 · S 形三描边星星闪电带',
      params: {
        popStyle: 'starLightning',
        starCount: 15,
        starSize: 94,
        beltSpread: 55,
        taperEnds: true,
        outlineRings: 3,
        shadowOffset: 10,
        halftoneCore: true,
        primaryColor: '#f43f5e',
        secondaryColor: '#06b6d4',
        accentColor: '#fde047',
        stickerColor: '#ffffff',
        inkColor: '#18181b',
      },
      interactiveState: { nodes: getPathPresetNodes('sWave'), draggingIdx: null },
    },
    {
      name: '美漫朋克 · 四描边不对称爆炸星斜扫簇',
      params: {
        popStyle: 'punkBurst',
        starCount: 18,
        starSize: 106,
        beltSpread: 88,
        taperEnds: true,
        outlineRings: 4,
        shadowOffset: 12,
        halftoneCore: true,
        primaryColor: '#f97316',
        secondaryColor: '#ec4899',
        accentColor: '#22d3ee',
        stickerColor: '#fef08a',
        inkColor: '#09090b',
      },
      interactiveState: { nodes: getPathPresetNodes('diagSweep'), draggingIdx: null },
    },
    {
      name: '甜酷多巴胺 · 桃心与四芒闪星拱形花环',
      params: {
        popStyle: 'sweetMix',
        starCount: 16,
        starSize: 88,
        beltSpread: 45,
        taperEnds: false,
        outlineRings: 3,
        shadowOffset: 8,
        halftoneCore: false,
        primaryColor: '#fb7185',
        secondaryColor: '#2dd4bf',
        accentColor: '#c084fc',
        stickerColor: '#ffffff',
        inkColor: '#18181b',
      },
      interactiveState: { nodes: getPathPresetNodes('ringLoop'), draggingIdx: null },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultStarBeltState()) as StarBeltState;
    const rawNodes =
      state.nodes && state.nodes.length >= 2 ? state.nodes : getPathPresetNodes('sWave');
    const worldNodes: Pt[] = rawNodes.map(([nx, ny]) => [nx * W, ny * H]);

    const curvePts =
      worldNodes.length === 2
        ? [worldNodes[0], worldNodes[1]]
        : chaikinSmooth(worldNodes, 3, false);

    const sampler = buildArcLengthSampler(curvePts, false);
    const totalLen = Math.max(20, sampler.totalLength);

    const rng = createRng(p.seed ?? 2026);
    const count = clamp(Math.round(p.starCount ?? 15), 3, 34);
    const baseSize = p.starSize ?? 94;
    const spread = p.beltSpread ?? 55;
    const rings = clamp(Math.round(p.outlineRings ?? 3), 1, 4);
    const shOff = p.shadowOffset ?? 10;
    const palette = [
      p.primaryColor || '#ec4899',
      p.secondaryColor || '#06b6d4',
      p.accentColor || '#facc15',
    ];

    interface ClusterItem {
      x: number;
      y: number;
      r: number;
      colorIdx: number;
      allowHalftone: boolean;
      d: string;
    }

    const items: ClusterItem[] = [];
    for (let i = 0; i < count; i++) {
      const u = count === 1 ? 0.5 : i / (count - 1);
      const s = sampler.sampleAt(u * totalLen);
      const nRad = (s.deg + 90) * DEG2RAD;
      const lat = (rng() - 0.5) * 2 * spread;
      const x = s.x + Math.cos(nRad) * lat;
      const y = s.y + Math.sin(nRad) * lat;

      const bell = p.taperEnds !== false ? 0.58 + 0.56 * Math.sin(u * Math.PI) : 1;
      const r = baseSize * bell * (0.74 + rng() * 0.5);
      const rot = (rng() - 0.5) * 85;

      let d: string;
      let allowHalftone = true;

      if (p.popStyle === 'starLightning' && i % 4 === 2) {
        d = buildLightningPath(x, y, r * 0.92, rot);
        allowHalftone = false;
      } else if (p.popStyle === 'sweetMix') {
        if (i % 3 === 1) {
          d = buildHeartPath(x, y, r * 0.95, rot * 0.45);
        } else if (i % 3 === 2) {
          d = buildStarPolygonPath(x, y, r * 0.95, r * 0.26, 4, rot, 0.08, rng);
        } else {
          d = buildStarPolygonPath(x, y, r, r * 0.48, 5, rot, 0.1, rng);
        }
      } else if (p.popStyle === 'punkBurst') {
        const ptsCount = rng() < 0.4 ? 6 : 5;
        d = buildStarPolygonPath(x, y, r, r * 0.42, ptsCount, rot, 0.48, rng);
      } else {
        d = buildStarPolygonPath(x, y, r, r * 0.46, 5, rot, 0.14, rng);
      }

      items.push({
        x,
        y,
        r,
        colorIdx: i % palette.length,
        allowHalftone,
        d,
      });
    }

    items.sort((a, b) => a.r - b.r);

    items.forEach((it, idx) => {
      const coreFill = palette[it.colorIdx];
      const ring2Color = palette[(it.colorIdx + 1) % palette.length];
      const ring3Color = palette[(it.colorIdx + 2) % palette.length];

      if (shOff > 0) {
        scene.path(it.d, {
          fill: p.inkColor || '#09090b',
          stroke: p.inkColor || '#09090b',
          strokeWidth: rings * 11 + 8,
          lineJoin: 'round',
          transform: { translateX: shOff * 0.85, translateY: shOff },
        });
      }

      if (rings >= 4) {
        scene.path(it.d, {
          fill: ring3Color,
          stroke: ring3Color,
          strokeWidth: 42,
          lineJoin: 'round',
        });
      }
      if (rings >= 3) {
        scene.path(it.d, {
          fill: p.stickerColor || '#ffffff',
          stroke: p.stickerColor || '#ffffff',
          strokeWidth: 30,
          lineJoin: 'round',
        });
      }
      if (rings >= 2) {
        scene.path(it.d, {
          fill: ring2Color,
          stroke: ring2Color,
          strokeWidth: 19,
          lineJoin: 'round',
        });
      }

      scene.path(it.d, {
        fill: coreFill,
        stroke: p.inkColor || '#09090b',
        strokeWidth: 9,
        lineJoin: 'round',
      });

      if (p.halftoneCore && it.allowHalftone && it.r > 46) {
        const clip = scene.addClipPath(`pop-star-ht-${idx}`, it.d);
        const dotD: string[] = [];
        const step = Math.max(12, it.r * 0.22);
        for (let dy = -it.r; dy <= it.r; dy += step) {
          for (let dx = -it.r; dx <= it.r; dx += step) {
            const dr = step * 0.26;
            const px = it.x + dx;
            const py = it.y + dy;
            dotD.push(
              `M ${fmt(px - dr)} ${fmt(py)} A ${fmt(dr)} ${fmt(dr)} 0 1 0 ${fmt(px + dr)} ${fmt(py)} A ${fmt(dr)} ${fmt(dr)} 0 1 0 ${fmt(px - dr)} ${fmt(py)} Z`
            );
          }
        }
        if (dotD.length > 0) {
          scene.path(dotD.join(' '), {
            fill: p.stickerColor || '#ffffff',
            fillOpacity: 0.45,
            clipId: clip,
          });
        }
      }
    });

    if (p.showHandles !== false) {
      scene.polyline(curvePts, false, {
        stroke: '#38bdf8',
        strokeWidth: 1.5,
        strokeOpacity: 0.5,
        dashArray: [6, 6],
        guideOnly: true,
      });
      worldNodes.forEach(([hx, hy], idx) => {
        scene.circle(hx, hy, 8.5, {
          fill: state.draggingIdx === idx ? '#38bdf8' : '#09090b',
          fillOpacity: 0.9,
          stroke: '#38bdf8',
          strokeWidth: 2.5,
          guideOnly: true,
        });
      });
    }

    return scene;
  },
};
