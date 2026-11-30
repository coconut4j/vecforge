import { createRng, DEG2RAD, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface CellOverride {
  motifDelta?: number;
  rotDelta?: number;
}

interface BauhausInteractiveState {
  overrides: Record<string, CellOverride>;
}

const PALETTES: Record<string, { bg: string; colors: string[] }> = {
  bauhaus: {
    bg: '#f4efe6',
    colors: ['#e63946', '#1d3557', '#ffb703', '#141416', '#f4efe6'],
  },
  y2k: {
    bg: '#09090b',
    colors: ['#f43f5e', '#38bdf8', '#a855f7', '#facc15', '#f4f4f5'],
  },
  swiss: {
    bg: '#f8fafc',
    colors: ['#ef4444', '#09090b', '#94a3b8', '#f8fafc'],
  },
  terracotta: {
    bg: '#faf3e0',
    colors: ['#e07a5f', '#3d405b', '#81b29a', '#f2cc8f'],
  },
};

function starPath(cx: number, cy: number, r: number, ir: number, n: number, rotDeg = -90): string {
  const cmds: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 === 0 ? r : ir;
    const a = (rotDeg + (180 / n) * i) * DEG2RAD;
    cmds.push(`${i === 0 ? 'M' : 'L'} ${fmt(cx + rad * Math.cos(a))} ${fmt(cy + rad * Math.sin(a))}`);
  }
  cmds.push('Z');
  return cmds.join(' ');
}

function renderBauhausTile(
  scene: SceneBuilder,
  tileId: string,
  x: number,
  y: number,
  s: number,
  motif: number,
  rotSteps: number,
  tileBg: string | null,
  fg1: string,
  fg2: string,
  cornerR: number,
  strokeColor: string,
  strokeWidth: number
) {
  const cx = x + s / 2;
  const cy = y + s / 2;
  const rotDeg = ((rotSteps % 4) + 4) % 4 * 90;

  // Clip path for tile rounded corners & clean interior shapes
  const r = Math.min(cornerR, s / 2);
  const clipD =
    r <= 0.5
      ? `M ${fmt(x)} ${fmt(y)} H ${fmt(x + s)} V ${fmt(y + s)} H ${fmt(x)} Z`
      : [
          `M ${fmt(x + r)} ${fmt(y)}`,
          `H ${fmt(x + s - r)}`,
          `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + s)} ${fmt(y + r)}`,
          `V ${fmt(y + s - r)}`,
          `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + s - r)} ${fmt(y + s)}`,
          `H ${fmt(x + r)}`,
          `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x)} ${fmt(y + s - r)}`,
          `V ${fmt(y + r)}`,
          `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)}`,
          'Z',
        ].join(' ');

  const clipId = scene.addClipPath(tileId, clipD);

  if (tileBg) {
    scene.path(clipD, { fill: tileBg });
  }

  const tf = rotDeg !== 0 ? { rotateDeg: rotDeg, rotateCx: cx, rotateCy: cy } : undefined;
  // Wait: if we rotate around (cx, cy) AND use clipId, remember SceneBuilder applies transform OUTSIDE clipId!
  // Since clipD is a square centered at (cx, cy) with equal corner radius r, rotating a square by 90/180/270 deg around (cx, cy) maps clipD onto itself!
  // That means transform + clipId is 100% invariant for 90-degree multiples on square tiles!

  switch (motif) {
    case 0: {
      // Quarter circle anchored at top-left corner (x, y) with radius s
      const d = `M ${fmt(x)} ${fmt(y)} H ${fmt(x + s)} A ${fmt(s)} ${fmt(s)} 0 0 1 ${fmt(x)} ${fmt(y + s)} Z`;
      scene.path(d, { fill: fg1, clipId, transform: tf });
      break;
    }
    case 1: {
      // Opposite dual quarter circles (leaf / lens combo)
      const d1 = `M ${fmt(x)} ${fmt(y)} H ${fmt(x + s * 0.72)} A ${fmt(s * 0.72)} ${fmt(s * 0.72)} 0 0 1 ${fmt(x)} ${fmt(y + s * 0.72)} Z`;
      const d2 = `M ${fmt(x + s)} ${fmt(y + s)} H ${fmt(x + s * 0.28)} A ${fmt(s * 0.72)} ${fmt(s * 0.72)} 0 0 1 ${fmt(x + s)} ${fmt(y + s * 0.28)} Z`;
      scene.path(d1, { fill: fg1, clipId, transform: tf });
      scene.path(d2, { fill: fg2, clipId, transform: tf });
      break;
    }
    case 2: {
      // Bauhaus Arch (semicircle top + full bottom) + small contrast dot
      const hw = s * 0.38;
      const archTopY = y + s * 0.14;
      const springY = archTopY + hw;
      const dArch = [
        `M ${fmt(cx - hw)} ${fmt(y + s)}`,
        `V ${fmt(springY)}`,
        `A ${fmt(hw)} ${fmt(hw)} 0 0 1 ${fmt(cx + hw)} ${fmt(springY)}`,
        `V ${fmt(y + s)}`,
        'Z',
      ].join(' ');
      scene.path(dArch, { fill: fg1, clipId, transform: tf });
      scene.circle(cx, springY + s * 0.12, s * 0.12, { fill: fg2, clipId, transform: tf });
      break;
    }
    case 3: {
      // Y2K 4-point sparkle star ✦
      const d = starPath(cx, cy, s * 0.44, s * 0.13, 4, -90);
      scene.path(d, { fill: fg1, clipId, transform: tf });
      break;
    }
    case 4: {
      // Bold 5-point star ★ inside contrast circle or clean
      scene.circle(cx, cy, s * 0.42, { fill: fg2, clipId });
      const d = starPath(cx, cy, s * 0.34, s * 0.14, 5, -90);
      scene.path(d, { fill: fg1, clipId, transform: tf });
      break;
    }
    case 5: {
      // Concentric bullseye target
      scene.circle(cx, cy, s * 0.42, { fill: fg1, clipId });
      scene.circle(cx, cy, s * 0.22, { fill: fg2, clipId });
      break;
    }
    case 6: {
      // Diagonal split triangle + corner circle
      const dTri = `M ${fmt(x)} ${fmt(y)} L ${fmt(x + s)} ${fmt(y)} L ${fmt(x)} ${fmt(y + s)} Z`;
      scene.path(dTri, { fill: fg1, clipId, transform: tf });
      scene.circle(x + s * 0.7, y + s * 0.7, s * 0.16, { fill: fg2, clipId, transform: tf });
      break;
    }
    case 7: {
      // Swiss parallel bars / stripes
      const bars = 4;
      const bw = s / (bars * 2 - 1);
      for (let b = 0; b < bars; b++) {
        const bx = x + b * bw * 2;
        const dBar = `M ${fmt(bx)} ${fmt(y)} H ${fmt(bx + bw)} V ${fmt(y + s)} H ${fmt(bx)} Z`;
        scene.path(dBar, { fill: fg1, clipId, transform: tf });
      }
      break;
    }
    default: {
      // Dual capsules / pills
      const pw = s * 0.76;
      const ph = s * 0.34;
      const pr = ph / 2;
      const drawPill = (py: number, col: string) => {
        const px = cx - pw / 2;
        const d = [
          `M ${fmt(px + pr)} ${fmt(py)}`,
          `H ${fmt(px + pw - pr)}`,
          `A ${fmt(pr)} ${fmt(pr)} 0 0 1 ${fmt(px + pw - pr)} ${fmt(py + ph)}`,
          `H ${fmt(px + pr)}`,
          `A ${fmt(pr)} ${fmt(pr)} 0 0 1 ${fmt(px + pr)} ${fmt(py)}`,
          'Z',
        ].join(' ');
        scene.path(d, { fill: col, clipId, transform: tf });
      };
      drawPill(y + s * 0.12, fg1);
      drawPill(y + s * 0.54, fg2);
      break;
    }
  }

  if (strokeWidth > 0) {
    scene.path(clipD, {
      fill: 'none',
      stroke: strokeColor,
      strokeWidth,
    });
  }
}

export const bauhausGridGenerator: GeneratorDefinition = {
  id: 'bauhausGrid',
  name: '几何拼贴',
  enName: 'bauhausGrid',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description: '模块化包豪斯 / 瑞士国际主义几何网格构成，融合 1/4 圆弧、拱门、五角星、四芒星与跨格大模块',
  interactionHint: '点击任意格子可单独切换该格几何图形；按住 Shift 点击可将该格旋转 90°',
  createInitialInteractiveState: (): BauhausInteractiveState => ({
    overrides: {},
  }),
  customActions: [{ id: 'resetCells', label: '清空单格手动微调' }],
  onAction(actionId) {
    if (actionId === 'resetCells') {
      return { interactiveState: { overrides: {} } };
    }
    return {};
  },
  onRandomize() {
    return { interactiveState: { overrides: {} } };
  },
  onCanvasInteract(ev, p, rawState) {
    if (ev.type !== 'pointerdown') return null;
    const state = (rawState || { overrides: {} }) as BauhausInteractiveState;
    const n = Math.max(2, Math.round(p.gridSize));
    const margin = p.margin;
    const gap = p.gap;
    const totalInner = 1000 - margin * 2;
    const cellS = (totalInner - gap * (n - 1)) / n;

    const col = Math.floor((ev.x - margin) / (cellS + gap));
    const row = Math.floor((ev.y - margin) / (cellS + gap));
    if (col < 0 || col >= n || row < 0 || row >= n) return null;

    const key = `${row},${col}`;
    const prev = state.overrides?.[key] || {};
    const nextOverride: CellOverride = ev.shiftKey
      ? { ...prev, rotDelta: ((prev.rotDelta ?? 0) + 1) % 4 }
      : { ...prev, motifDelta: ((prev.motifDelta ?? 0) + 1) % 9 };

    return {
      overrides: {
        ...(state.overrides || {}),
        [key]: nextOverride,
      },
    };
  },
  params: [
    {
      key: 'palette',
      label: '大师配色方案',
      type: 'segmented',
      options: [
        { label: '包豪斯原色', value: 'bauhaus' },
        { label: '酸性 Y2K', value: 'y2k' },
        { label: '瑞士红黑', value: 'swiss' },
        { label: '复古陶土', value: 'terracotta' },
        { label: '自定义色', value: 'custom' },
      ],
    },
    { key: 'gridSize', label: '网格阶数 (N×N)', type: 'slider', min: 2, max: 6, step: 1 },
    {
      key: 'motifStyle',
      label: '图形构成偏好',
      type: 'segmented',
      options: [
        { label: '综合构成', value: 'all' },
        { label: '圆弧流线', value: 'arcs' },
        { label: '星芒徽章', value: 'stars' },
      ],
    },
    { key: 'heroBlock', label: '允许 2×2 跨格视觉焦点块', type: 'boolean' },
    {
      key: 'emptyRatio',
      label: '留白呼吸格占比 (60-30-10 节奏)',
      type: 'slider',
      min: 0,
      max: 45,
      step: 5,
      unit: '%',
    },
    { key: 'fillCanvasBg', label: '包含底板背景色', type: 'boolean' },
    { key: 'margin', label: '海报外留白边距', type: 'slider', min: 0, max: 140, step: 10 },
    { key: 'gap', label: '模块间距 (0=无缝拼接)', type: 'slider', min: 0, max: 28, step: 2 },
    { key: 'cornerRadius', label: '单元格圆角', type: 'slider', min: 0, max: 60, step: 2 },
    { key: 'gridStroke', label: '网格分割线粗细', type: 'slider', min: 0, max: 8, step: 0.5 },
    { key: 'seed', label: '构成随机种子', type: 'seed' },

    // Custom colors when palette === 'custom'
    {
      key: 'customBg',
      label: '自定义背景色',
      type: 'color',
      colorRole: 'bg',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC1',
      label: '主色 1 (60%)',
      type: 'color',
      colorRole: 'primary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC2',
      label: '辅色 2 (30%)',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC3',
      label: '跳色 3 (10%)',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) => p.palette === 'custom',
    },
  ],
  defaultParams: {
    palette: 'bauhaus',
    gridSize: 4,
    motifStyle: 'all',
    heroBlock: true,
    emptyRatio: 15,
    fillCanvasBg: true,
    margin: 60,
    gap: 0,
    cornerRadius: 0,
    gridStroke: 0,
    seed: 1919,
    customBg: '#09090b',
    customC1: '#6366f1',
    customC2: '#f43f5e',
    customC3: '#facc15',
  },
  presets: [
    {
      name: '1919 魏玛包豪斯构成海报',
      params: {
        palette: 'bauhaus',
        gridSize: 4,
        motifStyle: 'all',
        heroBlock: true,
        fillCanvasBg: true,
        margin: 60,
        gap: 0,
        cornerRadius: 0,
        gridStroke: 0,
        seed: 1919,
      },
    },
    {
      name: 'Y2K 酸性星芒 Bento 便当格',
      params: {
        palette: 'y2k',
        gridSize: 3,
        motifStyle: 'stars',
        heroBlock: false,
        fillCanvasBg: true,
        margin: 50,
        gap: 16,
        cornerRadius: 28,
        gridStroke: 2.5,
        seed: 2026,
      },
    },
    {
      name: '无缝流动 1/4 圆弧迷宫',
      params: {
        palette: 'terracotta',
        gridSize: 5,
        motifStyle: 'arcs',
        heroBlock: false,
        fillCanvasBg: true,
        margin: 50,
        gap: 0,
        cornerRadius: 0,
        gridStroke: 0,
        seed: 808,
      },
    },
    {
      name: '瑞士极简红黑网格',
      params: {
        palette: 'swiss',
        gridSize: 4,
        motifStyle: 'all',
        heroBlock: true,
        fillCanvasBg: true,
        margin: 60,
        gap: 10,
        cornerRadius: 8,
        gridStroke: 2,
        seed: 404,
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const pal =
      p.palette === 'custom'
        ? {
            bg: p.customBg,
            colors: [p.customC1, p.customC2, p.customC3, '#f4f4f5'],
          }
        : PALETTES[p.palette] || PALETTES.bauhaus;

    if (p.fillCanvasBg) {
      scene.backgroundColor = pal.bg;
    }

    const n = Math.max(2, Math.round(p.gridSize));
    const margin = p.margin;
    const gap = p.gap;
    const totalInner = 1000 - margin * 2;
    const cellS = (totalInner - gap * (n - 1)) / n;

    const rng = createRng(p.seed ?? 1919);
    const occupied: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));

    // Optional 2x2 hero tile placement when n >= 3
    let heroPos: [number, number] | null = null;
    if (p.heroBlock && n >= 3) {
      const hr = Math.floor(rng() * (n - 1));
      const hc = Math.floor(rng() * (n - 1));
      heroPos = [hr, hc];
      occupied[hr][hc] = true;
      occupied[hr + 1][hc] = true;
      occupied[hr][hc + 1] = true;
      occupied[hr + 1][hc + 1] = true;
    }

    const motifPool =
      p.motifStyle === 'arcs'
        ? [0, 0, 0, 1, 2, 5]
        : p.motifStyle === 'stars'
          ? [2, 3, 3, 4, 4, 5, 8]
          : [0, 0, 1, 2, 3, 4, 5, 6, 7, 8];

    const state = (ctx.interactiveState || { overrides: {} }) as BauhausInteractiveState;
    const overrides = state.overrides || {};
    const strokeCol = p.palette === 'y2k' ? '#27272a' : '#18181b';

    const pickColors = (): [string | null, string, string] => {
      const cols = pal.colors;
      const c1 = cols[Math.floor(rng() * cols.length)];
      let c2 = cols[Math.floor(rng() * cols.length)];
      if (c2 === c1) c2 = cols[(cols.indexOf(c1) + 1) % cols.length];
      const useBgTile = rng() > 0.35;
      let tBg: string | null = useBgTile ? cols[Math.floor(rng() * cols.length)] : null;
      if (tBg === c1) tBg = pal.bg;
      return [tBg, c1, c2];
    };

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const isHeroAnchor = heroPos && heroPos[0] === r && heroPos[1] === c;
        if (occupied[r][c] && !isHeroAnchor) continue;

        const span = isHeroAnchor ? 2 : 1;
        const x = margin + c * (cellS + gap);
        const y = margin + r * (cellS + gap);
        const size = span * cellS + (span - 1) * gap;

        const baseMotif = motifPool[Math.floor(rng() * motifPool.length)];
        const baseRot = Math.floor(rng() * 4);
        const [tileBg, fg1, fg2] = pickColors();

        const ov = overrides[`${r},${c}`];
        const isBreathingEmpty =
          !isHeroAnchor && !ov && rng() * 100 < (p.emptyRatio ?? 15);
        if (isBreathingEmpty) {
          // Architectural negative space tile: calm solid breathing block or subtle frame
          if (p.gridStroke > 0 || tileBg) {
            const cr = Math.min(p.cornerRadius, size / 2);
            scene.rect(x, y, size, size, cr, {
              fill: tileBg && rng() < 0.4 ? tileBg : 'none',
              fillOpacity: 0.45,
              stroke: p.gridStroke > 0 ? strokeCol : 'none',
              strokeWidth: p.gridStroke,
            });
          }
          continue;
        }

        const finalMotif = ov?.motifDelta !== undefined ? (baseMotif + ov.motifDelta) % 9 : baseMotif;
        const finalRot = (baseRot + (ov?.rotDelta ?? 0)) % 4;

        renderBauhausTile(
          scene,
          `tile-${r}-${c}`,
          x,
          y,
          size,
          finalMotif,
          finalRot,
          tileBg,
          fg1,
          fg2,
          p.cornerRadius,
          strokeCol,
          p.gridStroke
        );
      }
    }

    return scene;
  },
};
