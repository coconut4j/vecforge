import { createRng, DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type Pt = [number, number];

interface ArmorCell {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SeamState {
  extraSplits: Record<string, boolean>;
  styleBumps: Record<string, number>;
}

function chamferBoxPath(x: number, y: number, w: number, h: number, bevel: number): string {
  const b = Math.min(bevel, w * 0.28, h * 0.28);
  if (b <= 1) {
    return `M ${fmt(x)} ${fmt(y)} H ${fmt(x + w)} V ${fmt(y + h)} H ${fmt(x)} Z`;
  }
  return [
    `M ${fmt(x + b)} ${fmt(y)}`,
    `H ${fmt(x + w - b * 0.4)}`,
    `L ${fmt(x + w)} ${fmt(y + b * 0.4)}`,
    `V ${fmt(y + h - b)}`,
    `L ${fmt(x + w - b)} ${fmt(y + h)}`,
    `H ${fmt(x + b * 0.4)}`,
    `L ${fmt(x)} ${fmt(y + h - b * 0.4)}`,
    `V ${fmt(y + b)}`,
    'Z',
  ].join(' ');
}

function subdivideCells(
  box: ArmorCell,
  depth: number,
  maxDepth: number,
  rng: () => number,
  extraSplits: Record<string, boolean>,
  keyPrefix = '0'
): { key: string; cell: ArmorCell }[] {
  const forced = extraSplits[keyPrefix];
  const minSide = 88;
  const canSplitW = box.w > minSide * 1.55;
  const canSplitH = box.h > minSide * 1.55;

  if ((!canSplitW && !canSplitH) || (depth >= maxDepth && !forced)) {
    return [{ key: keyPrefix, cell: box }];
  }
  if (depth >= 2 && !forced && rng() < 0.16) {
    return [{ key: keyPrefix, cell: box }];
  }

  const splitHoriz =
    canSplitW && canSplitH ? (box.w > box.h * 1.15 ? false : box.h > box.w * 1.15 ? true : rng() > 0.5) : canSplitH;

  const ratio = 0.34 + rng() * 0.32;
  if (splitHoriz) {
    const h1 = box.h * ratio;
    return [
      ...subdivideCells({ x: box.x, y: box.y, w: box.w, h: h1 }, depth + 1, maxDepth, rng, extraSplits, `${keyPrefix}a`),
      ...subdivideCells(
        { x: box.x, y: box.y + h1, w: box.w, h: box.h - h1 },
        depth + 1,
        maxDepth,
        rng,
        extraSplits,
        `${keyPrefix}b`
      ),
    ];
  } else {
    const w1 = box.w * ratio;
    return [
      ...subdivideCells({ x: box.x, y: box.y, w: w1, h: box.h }, depth + 1, maxDepth, rng, extraSplits, `${keyPrefix}a`),
      ...subdivideCells(
        { x: box.x + w1, y: box.y, w: box.w - w1, h: box.h },
        depth + 1,
        maxDepth,
        rng,
        extraSplits,
        `${keyPrefix}b`
      ),
    ];
  }
}

export const panelSeamGenerator: GeneratorDefinition = {
  id: 'panelSeam',
  name: '机甲分件刻线',
  enName: 'panelSeam',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description:
    '高达 / 机甲痛车底板生成器：递归不等距折角分件缝，自动长出点阵散热网、警戒斜纹舱、跨缝搭扣与铆钉；每次种子都是全新拓扑',
  interactionHint: '单击任意装甲板切换「素板 / 点阵散热孔 / 高亮块 / 斜纹舱」；按住 Shift 单击可将该板继续一分为二',
  customActions: [{ id: 'resetInteractive', label: '清空手动点击微调' }],
  createInitialInteractiveState: (): SeamState => ({
    extraSplits: {},
    styleBumps: {},
  }),
  onAction(actionId) {
    if (actionId === 'resetInteractive') {
      return { interactiveState: { extraSplits: {}, styleBumps: {} } };
    }
    return {};
  },
  onRandomize() {
    return { interactiveState: { extraSplits: {}, styleBumps: {} } };
  },
  onCanvasInteract(ev, p, rawState) {
    if (ev.type !== 'pointerdown') return null;
    const state = (rawState || { extraSplits: {}, styleBumps: {} }) as SeamState;
    const rng = createRng(p.seed || 1);
    const pad = 70;
    const leaves = subdivideCells(
      { x: pad, y: pad, w: 1000 - pad * 2, h: 1000 - pad * 2 },
      0,
      Math.round(p.depth),
      rng,
      state.extraSplits || {}
    );

    const hit = leaves.find(
      ({ cell }) =>
        ev.x >= cell.x && ev.x <= cell.x + cell.w && ev.y >= cell.y && ev.y <= cell.y + cell.h
    );
    if (!hit) return null;

    if (ev.shiftKey) {
      return {
        ...state,
        extraSplits: { ...(state.extraSplits || {}), [hit.key]: true },
      };
    } else {
      const nextBumps = { ...(state.styleBumps || {}) };
      nextBumps[hit.key] = (nextBumps[hit.key] ?? 0) + 1;
      return { ...state, styleBumps: nextBumps };
    }
  },
  params: [
    { key: 'depth', label: '分件递归层级', type: 'slider', min: 2, max: 5, step: 1 },
    { key: 'seamGap', label: '刻线缝隙宽度', type: 'slider', min: 6, max: 28, step: 1 },
    { key: 'bevel', label: '装甲折角斜切', type: 'slider', min: 0, max: 42, step: 2 },
    { key: 'strokeWidth', label: '刻线粗细', type: 'slider', min: 1, max: 5, step: 0.5 },
    { key: 'ventRatio', label: '点阵散热网占比', type: 'slider', min: 0, max: 60, step: 5, unit: '%' },
    { key: 'accentRatio', label: '高亮色块占比', type: 'slider', min: 0, max: 45, step: 5, unit: '%' },
    { key: 'rivets', label: '四角铆钉与跨缝卡扣', type: 'boolean' },
    { key: 'seed', label: '装甲拓扑种子', type: 'seed' },
    { key: 'lineColor', label: '刻线主色', type: 'color', colorRole: 'primary' },
    { key: 'accentColor', label: '装甲强调色', type: 'color', colorRole: 'accent' },
    { key: 'plateFill', label: '底板微填充', type: 'boolean' },
    {
      key: 'plateColor',
      label: '底板填充色',
      type: 'color',
      colorRole: 'bg',
      visibleWhen: (p) => p.plateFill,
    },
  ],
  defaultParams: {
    depth: 4,
    seamGap: 14,
    bevel: 20,
    strokeWidth: 2,
    ventRatio: 35,
    accentRatio: 25,
    rivets: true,
    seed: 2026,
    lineColor: '#e4e4e7',
    accentColor: '#38bdf8',
    plateFill: false,
    plateColor: '#27272a',
  },
  presets: [
    {
      name: '高达 RG 分件刻线板',
      params: {
        depth: 3,
        seamGap: 14,
        bevel: 22,
        strokeWidth: 2,
        ventRatio: 30,
        accentRatio: 20,
        rivets: true,
        lineColor: '#e4e4e7',
        accentColor: '#38bdf8',
      },
    },
    {
      name: '明日方舟红黑重装舱门',
      params: {
        depth: 4,
        seamGap: 12,
        bevel: 18,
        strokeWidth: 2,
        ventRatio: 35,
        accentRatio: 25,
        rivets: true,
        plateFill: true,
        plateColor: '#18181b',
        lineColor: '#a1a1aa',
        accentColor: '#f43f5e',
      },
    },
    {
      name: '甜酷粉白机能拼板',
      params: {
        depth: 3,
        seamGap: 18,
        bevel: 28,
        strokeWidth: 2.5,
        ventRatio: 35,
        accentRatio: 30,
        rivets: true,
        lineColor: '#f472b6',
        accentColor: '#60a5fa',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const state = (ctx.interactiveState || {}) as SeamState;
    const rng = createRng(p.seed || 1);
    const pad = 70;
    const leaves = subdivideCells(
      { x: pad, y: pad, w: 1000 - pad * 2, h: 1000 - pad * 2 },
      0,
      Math.round(p.depth),
      rng,
      state.extraSplits || {}
    );

    const halfGap = p.seamGap / 2;
    const fg = p.lineColor;
    const ac = p.accentColor;

    leaves.forEach(({ key, cell }, idx) => {
      const ix = cell.x + halfGap;
      const iy = cell.y + halfGap;
      const iw = cell.w - p.seamGap;
      const ih = cell.h - p.seamGap;
      if (iw <= 16 || ih <= 16) return;

      const d = chamferBoxPath(ix, iy, iw, ih, p.bevel);

      // Determine module type: 0 = plain armor, 1 = dot vent matrix, 2 = solid accent panel, 3 = diagonal hazard hatch
      const roll = rng() * 100;
      let kind = 0;
      if (roll < p.accentRatio) kind = 2;
      else if (roll < p.accentRatio + p.ventRatio) kind = idx % 3 === 0 ? 3 : 1;

      const bump = state.styleBumps?.[key] || 0;
      if (bump > 0) kind = (kind + bump) % 4;

      if (kind === 2) {
        scene.path(d, {
          fill: ac,
          fillOpacity: 0.88,
          stroke: ac,
          strokeWidth: p.strokeWidth,
        });
        // Inner white/light cutout notch
        scene.line(ix + 14, iy + 14, ix + Math.min(iw - 14, 58), iy + 14, {
          stroke: '#ffffff',
          strokeWidth: 3,
          strokeOpacity: 0.85,
        });
      } else {
        scene.path(d, {
          fill: p.plateFill ? p.plateColor : 'none',
          fillOpacity: p.plateFill ? 0.65 : 0,
          stroke: fg,
          strokeWidth: p.strokeWidth,
          strokeOpacity: 0.88,
        });
      }

      if (kind === 1) {
        // Tactical dot-matrix cooling vent inside clipped chamfer plate!
        const clipId = scene.addClipPath(`seam-vent-${idx}`, d);
        const sp = 18;
        const margin = 18;
        for (let vy = iy + margin; vy <= iy + ih - margin; vy += sp) {
          for (let vx = ix + margin; vx <= ix + iw - margin; vx += sp) {
            scene.circle(vx, vy, 2.8, {
              fill: fg,
              fillOpacity: 0.72,
              clipId,
            });
          }
        }
      } else if (kind === 3) {
        // Diagonal recessed louver stripes
        const clipId = scene.addClipPath(`seam-hatch-${idx}`, d);
        const ang = -42 * DEG2RAD;
        const cos = Math.cos(ang);
        const sin = Math.sin(ang);
        const midX = ix + iw / 2;
        const midY = iy + ih / 2;
        const diag = Math.hypot(iw, ih);
        const pitch = 18;
        const n = Math.ceil(diag / pitch);
        for (let k = -n; k <= n; k++) {
          const ox = midX - sin * k * pitch;
          const oy = midY + cos * k * pitch;
          scene.line(ox - cos * diag, oy - sin * diag, ox + cos * diag, oy + sin * diag, {
            stroke: ac,
            strokeWidth: 2.2,
            strokeOpacity: 0.65,
            clipId,
          });
        }
      }

      // Corner rivets & stepped panel notch details
      if (p.rivets && kind !== 2 && iw > 70 && ih > 70) {
        const ro = Math.max(10, p.bevel * 0.55 + 6);
        const pts: Pt[] = [
          [ix + ro, iy + 10],
          [ix + iw - 10, iy + 10],
          [ix + iw - ro, iy + ih - 10],
          [ix + 10, iy + ih - 10],
        ];
        for (const [rx, ry] of pts) {
          scene.circle(rx, ry, 2.2, { fill: fg, fillOpacity: 0.65 });
        }

        // Occasional cross-seam latch tab bridging to neighbor!
        if (rng() > 0.62 && ix > pad + 20) {
          const ly = iy + ih * 0.5;
          scene.rect(ix - halfGap - 6, ly - 9, p.seamGap + 12, 18, 2, {
            fill: ac,
          });
        }
      }
    });

    return scene;
  },
};
