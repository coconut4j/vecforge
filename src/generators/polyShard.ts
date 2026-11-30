import { Pt } from '../core/curve';
import { clamp, createRng, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface KnifeCut {
  a: Pt;
  b: Pt;
}

interface PolyShardState {
  /** Outer polygon vertices in normalized [0..1] artboard coords */
  verts: Pt[];
  /** Up to 3 interactive knife lines [a, b] in normalized [0..1] coords */
  knives: KnifeCut[];
  dragTarget:
    | null
    | { kind: 'vert'; idx: number }
    | { kind: 'knifeA'; idx: number }
    | { kind: 'knifeB'; idx: number };
}

function getShapePresetVerts(shape: string): Pt[] {
  switch (shape) {
    case 'diamond':
      return [
        [0.5, 0.14],
        [0.86, 0.5],
        [0.5, 0.86],
        [0.14, 0.5],
      ];
    case 'hexCrystal':
      return [
        [0.32, 0.16],
        [0.72, 0.18],
        [0.88, 0.5],
        [0.68, 0.84],
        [0.28, 0.82],
        [0.12, 0.48],
      ];
    case 'speedWedge':
      return [
        [0.14, 0.3],
        [0.88, 0.18],
        [0.76, 0.78],
        [0.18, 0.84],
      ];
    case 'chamferSlab':
    default:
      return [
        [0.22, 0.22],
        [0.8, 0.22],
        [0.84, 0.32],
        [0.78, 0.78],
        [0.2, 0.78],
        [0.16, 0.68],
      ];
  }
}

function defaultPolyShardState(): PolyShardState {
  return {
    verts: getShapePresetVerts('speedWedge'),
    knives: [
      { a: [0.36, 0.12], b: [0.58, 0.9] },
      { a: [0.1, 0.58], b: [0.9, 0.42] },
      { a: [0.66, 0.12], b: [0.32, 0.88] },
    ],
    dragTarget: null,
  };
}

/**
 * Sutherland-Hodgman polygon clip against half-plane:
 * keeps points where ((bx - ax)*(py - ay) - (by - ay)*(px - ax)) * sign >= 0
 */
function clipPolygonHalfPlane(poly: Pt[], a: Pt, b: Pt, sign: 1 | -1): Pt[] {
  if (poly.length < 3) return [];
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const evalSide = (pt: Pt) => (vx * (pt[1] - a[1]) - vy * (pt[0] - a[0])) * sign;

  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const dCur = evalSide(cur);
    const dPrev = evalSide(prev);
    const curIn = dCur >= -1e-6;
    const prevIn = dPrev >= -1e-6;

    if (curIn !== prevIn) {
      const denom = dPrev - dCur;
      const t = Math.abs(denom) > 1e-9 ? dPrev / denom : 0.5;
      out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
    }
    if (curIn) {
      out.push(cur);
    }
  }
  return out.length >= 3 ? out : [];
}

function polygonAreaAndCentroid(poly: Pt[]): { area: number; cx: number; cy: number } {
  let area2 = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    const cross = x0 * y1 - x1 * y0;
    area2 += cross;
    sx += (x0 + x1) * cross;
    sy += (y0 + y1) * cross;
  }
  if (Math.abs(area2) < 1e-3) {
    const mx = poly.reduce((s, p) => s + p[0], 0) / Math.max(1, poly.length);
    const my = poly.reduce((s, p) => s + p[1], 0) / Math.max(1, poly.length);
    return { area: 0, cx: mx, cy: my };
  }
  return {
    area: Math.abs(area2) * 0.5,
    cx: sx / (3 * area2),
    cy: sy / (3 * area2),
  };
}

function polyToPath(pts: Pt[]): string {
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${fmt(x)} ${fmt(y)}`).join(' ') + ' Z';
}

export const polyShardGenerator: GeneratorDefinition = {
  id: 'polyShard',
  name: '自由折面色块切割',
  enName: 'polyShard',
  category: 'interactive',
  categoryLabel: '采样与交互',
  description:
    '纯粹底层的几何色块捏形与一刀多切碎片母体：在画布直接拖拽多边形折角、点击边线中点增删顶点，并拖动刀线把色块切成带斜纹/网点纹理的爆炸几何面',
  interactionHint:
    '拖蓝色顶点自由捏外形 · 点边线中点小圆新增折角（Alt+点击顶点删除）· 拖琥珀色刀线端点实时切分色块',
  customActions: [
    { id: 'speedWedge', label: '斜切楔形块', variant: 'primary' },
    { id: 'hexCrystal', label: '六边晶体块' },
    { id: 'diamond', label: '菱形标牌块' },
    { id: 'chamferSlab', label: '切角装甲板' },
  ],
  createInitialInteractiveState: () => defaultPolyShardState(),
  onAction(actionId, _p, rawState) {
    const st = (rawState || defaultPolyShardState()) as PolyShardState;
    if (['speedWedge', 'hexCrystal', 'diamond', 'chamferSlab'].includes(actionId)) {
      return {
        interactiveState: {
          ...st,
          verts: getShapePresetVerts(actionId),
          dragTarget: null,
        },
      };
    }
    return {};
  },
  onRandomize(nextParams, _rawState, rng, options) {
    if (options?.lockStructure) {
      return { params: nextParams };
    }
    const shapes = ['speedWedge', 'hexCrystal', 'diamond', 'chamferSlab'];
    const base = getShapePresetVerts(shapes[Math.floor(rng() * shapes.length)]).map(
      ([x, y]) =>
        [
          clamp(x + (rng() - 0.5) * 0.1, 0.08, 0.92),
          clamp(y + (rng() - 0.5) * 0.1, 0.08, 0.92),
        ] as Pt
    );
    const knives: KnifeCut[] = [
      {
        a: [0.15 + rng() * 0.7, 0.08],
        b: [0.15 + rng() * 0.7, 0.92],
      },
      {
        a: [0.08, 0.2 + rng() * 0.6],
        b: [0.92, 0.2 + rng() * 0.6],
      },
      {
        a: [0.12, 0.12 + rng() * 0.3],
        b: [0.88, 0.58 + rng() * 0.3],
      },
    ];
    return {
      params: nextParams,
      interactiveState: { verts: base, knives, dragTarget: null },
    };
  },
  onCanvasInteract(ev, p, rawState) {
    const state = (rawState || defaultPolyShardState()) as PolyShardState;
    const W = p._viewW || 1000;
    const H = p._viewH || 1000;
    const nx = clamp(ev.x / W, 0.04, 0.96);
    const ny = clamp(ev.y / H, 0.04, 0.96);
    const activeKnives = clamp(Math.round(p.knifeCount ?? 2), 0, 3);

    if (ev.type === 'pointerdown') {
      // 1. Check active knife endpoints first
      for (let k = 0; k < activeKnives; k++) {
        const kn = state.knives[k];
        if (!kn) continue;
        if (Math.hypot(ev.x - kn.a[0] * W, ev.y - kn.a[1] * H) < 34) {
          return { ...state, dragTarget: { kind: 'knifeA', idx: k } };
        }
        if (Math.hypot(ev.x - kn.b[0] * W, ev.y - kn.b[1] * H) < 34) {
          return { ...state, dragTarget: { kind: 'knifeB', idx: k } };
        }
      }

      // 2. Check polygon vertices
      for (let i = 0; i < state.verts.length; i++) {
        const [vx, vy] = state.verts[i];
        if (Math.hypot(ev.x - vx * W, ev.y - vy * H) < 36) {
          if (ev.altKey && state.verts.length > 3) {
            return {
              ...state,
              verts: state.verts.filter((_, idx) => idx !== i),
              dragTarget: null,
            };
          }
          return { ...state, dragTarget: { kind: 'vert', idx: i } };
        }
      }

      // 3. Check polygon edge midpoints to insert a new vertex (up to 10 vertices)
      if (state.verts.length < 10) {
        for (let i = 0; i < state.verts.length; i++) {
          const a = state.verts[i];
          const b = state.verts[(i + 1) % state.verts.length];
          const mx = (a[0] + b[0]) * 0.5 * W;
          const my = (a[1] + b[1]) * 0.5 * H;
          if (Math.hypot(ev.x - mx, ev.y - my) < 34) {
            const nextVerts = [...state.verts];
            nextVerts.splice(i + 1, 0, [nx, ny]);
            return { ...state, verts: nextVerts, dragTarget: { kind: 'vert', idx: i + 1 } };
          }
        }
      }
      return null;
    }

    if (ev.type === 'pointermove' && ev.isDragging && state.dragTarget) {
      const t = state.dragTarget;
      if (t.kind === 'vert') {
        const nextVerts = [...state.verts];
        if (t.idx >= 0 && t.idx < nextVerts.length) {
          nextVerts[t.idx] = [nx, ny];
        }
        return { ...state, verts: nextVerts };
      }
      if (t.kind === 'knifeA' || t.kind === 'knifeB') {
        const nextKnives = state.knives.map((k, idx) =>
          idx === t.idx
            ? t.kind === 'knifeA'
              ? { ...k, a: [nx, ny] as Pt }
              : { ...k, b: [nx, ny] as Pt }
            : k
        );
        return { ...state, knives: nextKnives };
      }
    }

    if (ev.type === 'pointerup') {
      return { ...state, dragTarget: null };
    }
    return null;
  },
  params: [
    {
      key: 'knifeCount',
      label: '贯穿切刀数量 (0=整块多边形)',
      type: 'segmented',
      options: [
        { label: '0 刀整块', value: 0 },
        { label: '1 刀对切', value: 1 },
        { label: '2 刀交错', value: 2 },
        { label: '3 刀碎裂', value: 3 },
      ],
    },
    {
      key: 'textureStyle',
      label: '切片子面纹理混搭',
      type: 'segmented',
      options: [
        { label: '纯色撞色', value: 'solid' },
        { label: '斜纹警戒面', value: 'stripes' },
        { label: '半调网点面', value: 'halftone' },
        { label: '斜纹+网点混搭', value: 'mixed' },
      ],
    },
    { key: 'explodeGap', label: '切缝炸裂间距', type: 'slider', min: 0, max: 68, step: 2 },
    { key: 'strokeWidth', label: '折面描边粗细', type: 'slider', min: 0, max: 18, step: 1 },
    { key: 'shadowOffset', label: '硬朗色块投影偏移', type: 'slider', min: 0, max: 36, step: 2 },
    { key: 'hollowShards', label: '部分子面转为线框镂空', type: 'boolean', randomTrueProb: 0.35 },
    { key: 'showHandles', label: '显示顶点与刀线手柄 (导出隐藏)', type: 'boolean', skipRandomize: true },
    { key: 'primaryColor', label: '主块面色', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '副切片色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '高光切片 / 纹理色', type: 'color', colorRole: 'accent' },
    { key: 'inkColor', label: '边框与硬投影色', type: 'color', colorRole: 'ink' },
    { key: 'stickerColor', label: '纹理高光白', type: 'color', colorRole: 'sticker' },
    { key: 'seed', label: '子面配色分配种子', type: 'seed' },
  ],
  defaultParams: {
    knifeCount: 2,
    textureStyle: 'mixed',
    explodeGap: 18,
    strokeWidth: 7,
    shadowOffset: 14,
    hollowShards: false,
    showHandles: true,
    primaryColor: '#f43f5e',
    secondaryColor: '#38bdf8',
    accentColor: '#facc15',
    inkColor: '#09090b',
    stickerColor: '#ffffff',
    seed: 6180,
  },
  presets: [
    {
      name: '波普撞色 · 双刀交错爆炸斜纹网点块',
      params: {
        knifeCount: 2,
        textureStyle: 'mixed',
        explodeGap: 18,
        strokeWidth: 7,
        shadowOffset: 14,
        hollowShards: false,
        primaryColor: '#f43f5e',
        secondaryColor: '#38bdf8',
        accentColor: '#facc15',
        inkColor: '#09090b',
        stickerColor: '#ffffff',
      },
      interactiveState: defaultPolyShardState(),
    },
    {
      name: '机能斜板 · 单刀错位黑橙警戒底块',
      params: {
        knifeCount: 1,
        textureStyle: 'stripes',
        explodeGap: 24,
        strokeWidth: 6,
        shadowOffset: 16,
        hollowShards: false,
        primaryColor: '#ea580c',
        secondaryColor: '#27272a',
        accentColor: '#facc15',
        inkColor: '#09090b',
        stickerColor: '#fafafa',
      },
      interactiveState: {
        ...defaultPolyShardState(),
        verts: getShapePresetVerts('chamferSlab'),
      },
    },
    {
      name: '冰晶碎裂 · 三刀六边几何虚实折面',
      params: {
        knifeCount: 3,
        textureStyle: 'halftone',
        explodeGap: 22,
        strokeWidth: 5,
        shadowOffset: 10,
        hollowShards: true,
        primaryColor: '#6366f1',
        secondaryColor: '#22d3ee',
        accentColor: '#e879f9',
        inkColor: '#0f172a',
        stickerColor: '#ffffff',
      },
      interactiveState: {
        ...defaultPolyShardState(),
        verts: getShapePresetVerts('hexCrystal'),
      },
    },
  ],
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    p._viewW = W;
    p._viewH = H;

    const scene = new SceneBuilder(W, H);
    const state = (ctx.interactiveState || defaultPolyShardState()) as PolyShardState;
    const rawVerts =
      state.verts && state.verts.length >= 3 ? state.verts : getShapePresetVerts('speedWedge');
    const worldPoly: Pt[] = rawVerts.map(([nx, ny]) => [nx * W, ny * H]);
    const wholeInfo = polygonAreaAndCentroid(worldPoly);

    const activeKnives = clamp(Math.round(p.knifeCount ?? 2), 0, 3);
    let shards: Pt[][] = [worldPoly];

    for (let k = 0; k < activeKnives; k++) {
      const kn = state.knives?.[k];
      if (!kn) continue;
      const ka: Pt = [kn.a[0] * W, kn.a[1] * H];
      const kb: Pt = [kn.b[0] * W, kn.b[1] * H];
      if (Math.hypot(kb[0] - ka[0], kb[1] - ka[1]) < 8) continue;

      const nextShards: Pt[][] = [];
      for (const poly of shards) {
        const left = clipPolygonHalfPlane(poly, ka, kb, 1);
        const right = clipPolygonHalfPlane(poly, ka, kb, -1);
        if (left.length >= 3) nextShards.push(left);
        if (right.length >= 3) nextShards.push(right);
      }
      if (nextShards.length > 0) {
        shards = nextShards;
      }
    }

    const rng = createRng(p.seed ?? 6180);
    const explode = p.explodeGap ?? 18;
    const sw = p.strokeWidth ?? 7;
    const shOff = p.shadowOffset ?? 14;
    const palette = [
      p.primaryColor || '#f43f5e',
      p.secondaryColor || '#38bdf8',
      p.accentColor || '#facc15',
    ];

    shards.forEach((poly, idx) => {
      const info = polygonAreaAndCentroid(poly);
      if (info.area < 45) return;

      // Push each shard outward from overall polygon centroid for crisp exploded gap!
      let ox = 0;
      let oy = 0;
      if (shards.length > 1 && explode > 0) {
        const vx = info.cx - wholeInfo.cx;
        const vy = info.cy - wholeInfo.cy;
        const dist = Math.max(1, Math.hypot(vx, vy));
        ox = (vx / dist) * explode;
        oy = (vy / dist) * explode;
      }

      const shifted: Pt[] = poly.map(([x, y]) => [x + ox, y + oy]);
      const d = polyToPath(shifted);
      const fillCol = palette[Math.floor(rng() * palette.length + idx) % palette.length];
      const isHollow = Boolean(p.hollowShards) && idx % 3 === 1;

      if (shOff > 0 && !isHollow) {
        scene.path(d, {
          fill: p.inkColor || '#09090b',
          transform: { translateX: shOff * 0.85, translateY: shOff },
        });
      }

      scene.path(d, {
        fill: isHollow ? 'none' : fillCol,
        stroke: sw > 0 ? p.inkColor || '#09090b' : undefined,
        strokeWidth: sw > 0 ? sw : undefined,
        lineJoin: 'round',
      });

      // Optional graphic texture inside selected shards
      const texMode = p.textureStyle || 'mixed';
      if (!isHollow && texMode !== 'solid') {
        const useStripe =
          texMode === 'stripes' || (texMode === 'mixed' && idx % 2 === 1);
        const useDots =
          texMode === 'halftone' || (texMode === 'mixed' && idx % 2 === 0 && idx > 0);

        if (useStripe || useDots) {
          const clip = scene.addClipPath(`shard-tex-${idx}`, d);
          let minX = Infinity;
          let maxX = -Infinity;
          let minY = Infinity;
          let maxY = -Infinity;
          for (const [px, py] of shifted) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }

          if (useStripe) {
            const stripeD: string[] = [];
            const step = 24;
            const hSpan = maxY - minY + 80;
            for (let x = minX - hSpan; x <= maxX + 40; x += step) {
              stripeD.push(
                `M ${fmt(x)} ${fmt(maxY + 20)} L ${fmt(x + hSpan)} ${fmt(minY - 60)} L ${fmt(x + hSpan + 9)} ${fmt(minY - 60)} L ${fmt(x + 9)} ${fmt(maxY + 20)} Z`
              );
            }
            scene.path(stripeD.join(' '), {
              fill: p.inkColor || '#09090b',
              fillOpacity: 0.28,
              clipId: clip,
            });
          } else if (useDots) {
            const dotD: string[] = [];
            const step = 20;
            const dr = 4.6;
            for (let y = minY; y <= maxY; y += step) {
              for (let x = minX; x <= maxX; x += step) {
                dotD.push(
                  `M ${fmt(x - dr)} ${fmt(y)} A ${fmt(dr)} ${fmt(dr)} 0 1 0 ${fmt(x + dr)} ${fmt(y)} A ${fmt(dr)} ${fmt(dr)} 0 1 0 ${fmt(x - dr)} ${fmt(y)} Z`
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
        }
      }
    });

    // Guide-only Interactive Polygon Vertices, Edge Midpoint Adders & Knife Handles!
    if (p.showHandles !== false) {
      scene.polyline([...worldPoly, worldPoly[0]], false, {
        stroke: '#38bdf8',
        strokeWidth: 1.4,
        strokeOpacity: 0.42,
        dashArray: [5, 5],
        guideOnly: true,
      });

      // Subtle edge-midpoint '+' handles for adding vertices
      if (worldPoly.length < 10) {
        for (let i = 0; i < worldPoly.length; i++) {
          const a = worldPoly[i];
          const b = worldPoly[(i + 1) % worldPoly.length];
          const mx = (a[0] + b[0]) * 0.5;
          const my = (a[1] + b[1]) * 0.5;
          scene.circle(mx, my, 4.5, {
            fill: '#09090b',
            fillOpacity: 0.85,
            stroke: '#38bdf8',
            strokeOpacity: 0.65,
            strokeWidth: 1.6,
            guideOnly: true,
          });
        }
      }

      // Main polygon vertex handles
      worldPoly.forEach(([vx, vy], idx) => {
        const active = state.dragTarget?.kind === 'vert' && state.dragTarget.idx === idx;
        scene.circle(vx, vy, 8.5, {
          fill: active ? '#38bdf8' : '#09090b',
          fillOpacity: 0.9,
          stroke: '#38bdf8',
          strokeWidth: 2.5,
          guideOnly: true,
        });
      });

      // Knife handles
      for (let k = 0; k < activeKnives; k++) {
        const kn = state.knives?.[k];
        if (!kn) continue;
        const ax = kn.a[0] * W;
        const ay = kn.a[1] * H;
        const bx = kn.b[0] * W;
        const by = kn.b[1] * H;
        scene.line(ax, ay, bx, by, {
          stroke: '#f59e0b',
          strokeWidth: 1.6,
          strokeOpacity: 0.72,
          dashArray: [6, 4],
          guideOnly: true,
        });
        scene.circle(ax, ay, 8, {
          fill:
            state.dragTarget?.kind === 'knifeA' && state.dragTarget.idx === k
              ? '#f59e0b'
              : '#09090b',
          fillOpacity: 0.9,
          stroke: '#f59e0b',
          strokeWidth: 2.4,
          guideOnly: true,
        });
        scene.circle(bx, by, 8, {
          fill:
            state.dragTarget?.kind === 'knifeB' && state.dragTarget.idx === k
              ? '#f59e0b'
              : '#09090b',
          fillOpacity: 0.9,
          stroke: '#f59e0b',
          strokeWidth: 2.4,
          guideOnly: true,
        });
      }
    }

    return scene;
  },
};
