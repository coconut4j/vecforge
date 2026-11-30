import { clamp, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type Pt = [number, number];

interface PolyShape {
  pts: Pt[];
  /** Indices of vertices that are sharp creases (draw longitudinal extrusion edge line) */
  sharpIndices: Set<number>;
}

function ensureClockwise(pts: Pt[]): Pt[] {
  let area2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area2 += x1 * y2 - x2 * y1;
  }
  return area2 >= 0 ? pts : [...pts].reverse();
}

function build3dShapePolygon(shape: string, cx: number, cy: number, size: number): PolyShape {
  const r = size / 2;

  if (shape === 'star5' || shape === 'star4' || shape === 'star6') {
    const n = shape === 'star4' ? 4 : shape === 'star6' ? 6 : 5;
    const ir = shape === 'star4' ? r * 0.34 : r * 0.44;
    const pts: Pt[] = [];
    const sharp = new Set<number>();
    for (let i = 0; i < n * 2; i++) {
      const rad = i % 2 === 0 ? r : ir;
      const a = (-90 + (180 / n) * i) * DEG2RAD;
      pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
      sharp.add(i);
    }
    return { pts: ensureClockwise(pts), sharpIndices: sharp };
  }

  if (shape === 'arch') {
    const hw = r * 0.76;
    const hh = r * 0.96;
    const yTop = cy - hh;
    const yBot = cy + hh;
    const archCy = yTop + hw;
    const pts: Pt[] = [];
    const sharp = new Set<number>();

    // Semicircular top arch from 180 deg to 0 deg (left to right over top)
    const arcSteps = 40;
    for (let i = 0; i <= arcSteps; i++) {
      const a = Math.PI + (Math.PI * i) / arcSteps;
      pts.push([cx + hw * Math.cos(a), archCy + hw * Math.sin(a)]);
    }
    // Bottom-right & bottom-left sharp corners
    const brIdx = pts.length;
    pts.push([cx + hw, yBot]);
    const blIdx = pts.length;
    pts.push([cx - hw, yBot]);
    sharp.add(brIdx);
    sharp.add(blIdx);
    return { pts, sharpIndices: sharp };
  }

  if (shape === 'lightning') {
    // Classic crisp pop-art lightning bolt
    const raw: Pt[] = [
      [0.12, -0.98],
      [-0.56, 0.08],
      [-0.04, 0.08],
      [-0.24, 0.98],
      [0.58, -0.14],
      [0.04, -0.14],
    ];
    const pts = ensureClockwise(raw.map(([nx, ny]) => [cx + nx * r, cy + ny * r]));
    const sharp = new Set<number>(pts.map((_, idx) => idx));
    return { pts, sharpIndices: sharp };
  }

  if (shape === 'cross') {
    const t = r * 0.36;
    const L = r * 0.94;
    const raw: Pt[] = [
      [-t, -L],
      [t, -L],
      [t, -t],
      [L, -t],
      [L, t],
      [t, t],
      [t, L],
      [-t, L],
      [-t, t],
      [-L, t],
      [-L, -t],
      [-t, -t],
    ];
    const pts = ensureClockwise(raw.map(([nx, ny]) => [cx + nx, cy + ny]));
    return { pts, sharpIndices: new Set(pts.map((_, i) => i)) };
  }

  if (shape === 'heart') {
    const pts: Pt[] = [];
    const steps = 64;
    const s = r / 17;
    for (let i = 0; i < steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(t), 3);
      const hy = -(
        13 * Math.cos(t) -
        5 * Math.cos(2 * t) -
        2 * Math.cos(3 * t) -
        Math.cos(4 * t)
      );
      pts.push([cx + hx * s, cy + hy * s]);
    }
    const cw = ensureClockwise(pts);
    // Find bottom tip & top cleft as sharp creases
    const sharp = new Set<number>();
    for (let i = 0; i < cw.length; i++) {
      const prev = cw[(i - 1 + cw.length) % cw.length];
      const curr = cw[i];
      const next = cw[(i + 1) % cw.length];
      const a1 = Math.atan2(curr[1] - prev[1], curr[0] - prev[0]);
      const a2 = Math.atan2(next[1] - curr[1], next[0] - curr[0]);
      let diff = Math.abs(a2 - a1);
      if (diff > Math.PI) diff = Math.PI * 2 - diff;
      if (diff > 0.48) sharp.add(i);
    }
    return { pts: cw, sharpIndices: sharp };
  }

  // Hexagon
  const pts: Pt[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (-90 + i * 60) * DEG2RAD;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return { pts, sharpIndices: new Set([0, 1, 2, 3, 4, 5]) };
}

function ptsToPath(pts: Pt[]): string {
  return pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z';
}

export const extruded3dGenerator: GeneratorDefinition = {
  id: 'extruded3d',
  name: '立体挤压',
  enName: 'extruded3d',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description: '为五角星、圆拱门、闪电、爱心生成 100% 纯矢量的 2.5D 等轴测立体挤压侧面、明暗分面与波普彩虹叠影',
  interactionHint: '在画布上按住拖动鼠标可直接 360° 牵引立体挤压的角度与厚度',
  customActions: [{ id: 'resetExtrude', label: '复位鼠标牵引' }],
  onAction(actionId) {
    if (actionId === 'resetExtrude') {
      return { interactiveState: {} };
    }
    return {};
  },
  onRandomize() {
    return { interactiveState: {} };
  },
  onCanvasInteract(ev, _p, state) {
    if (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging)) {
      const dx = ev.x - 470;
      const dy = ev.y - 470;
      const dist = clamp(Math.hypot(dx, dy), 8, 220);
      const deg = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
      return {
        ...state,
        customVx: Math.cos(deg * DEG2RAD) * dist,
        customVy: Math.sin(deg * DEG2RAD) * dist,
      };
    }
    return null;
  },
  params: [
    {
      key: 'shape',
      label: '主体图形',
      type: 'segmented',
      options: [
        { label: '五角星 ★', value: 'star5' },
        { label: '四芒星 ✦', value: 'star4' },
        { label: '圆拱门', value: 'arch' },
        { label: '闪电 ⚡', value: 'lightning' },
        { label: '爱心 ♥', value: 'heart' },
        { label: '粗十字 ✚', value: 'cross' },
        { label: '六边形', value: 'hexagon' },
      ],
    },
    { key: 'shapeSize', label: '主体尺寸', type: 'slider', min: 260, max: 700, step: 10 },
    { key: 'shapeRotate', label: '主体自转角度', type: 'slider', min: -180, max: 180, step: 5, unit: '°' },
    {
      key: 'extrudeStyle',
      label: '立体挤压风格',
      type: 'segmented',
      options: [
        { label: '法线明暗分面', value: 'shaded' },
        { label: '波普多层叠影', value: 'popStack' },
        { label: '复古实色长影', value: 'solid' },
      ],
    },
    { key: 'depth', label: '立体挤压厚度', type: 'slider', min: 12, max: 220, step: 2 },
    { key: 'extrudeAngle', label: '立体挤压方向角', type: 'slider', min: -180, max: 180, step: 5, unit: '°' },
    {
      key: 'stackLayers',
      label: '波普叠影层数',
      type: 'slider',
      min: 3,
      max: 12,
      step: 1,
      visibleWhen: (p) => p.extrudeStyle === 'popStack',
    },

    // Colors & Sticker Border
    { key: 'frontColor', label: '正面主色', type: 'color', colorRole: 'primary' },
    { key: 'sideLightColor', label: '立体亮侧面 / 叠影首色', type: 'color', colorRole: 'secondary' },
    {
      key: 'sideDarkColor',
      label: '立体暗侧面 / 叠影尾色',
      type: 'color',
      colorRole: 'shadow',
      visibleWhen: (p) => p.extrudeStyle !== 'solid',
    },
    { key: 'strokeWidth', label: '漫画勾线粗细', type: 'slider', min: 0, max: 12, step: 0.5 },
    { key: 'strokeColor', label: '勾线颜色', type: 'color', colorRole: 'ink' },
    { key: 'stickerBorder', label: '外圈整体贴纸白边', type: 'boolean', randomTrueProb: 0.72 },
    {
      key: 'stickerWidth',
      label: '贴纸白边厚度',
      type: 'slider',
      min: 8,
      max: 44,
      step: 2,
      visibleWhen: (p) => p.stickerBorder,
    },
    {
      key: 'stickerColor',
      label: '贴纸白边颜色',
      type: 'color',
      colorRole: 'sticker',
      visibleWhen: (p) => p.stickerBorder,
    },
  ],
  defaultParams: {
    shape: 'star5',
    shapeSize: 540,
    shapeRotate: -8,
    extrudeStyle: 'shaded',
    depth: 92,
    extrudeAngle: 45,
    stackLayers: 5,
    frontColor: '#facc15',
    sideLightColor: '#fb923c',
    sideDarkColor: '#be123c',
    strokeWidth: 5,
    strokeColor: '#18181b',
    stickerBorder: true,
    stickerWidth: 22,
    stickerColor: '#ffffff',
  },
  presets: [
    {
      name: '波普立体五角星贴纸',
      params: {
        shape: 'star5',
        shapeSize: 540,
        shapeRotate: -8,
        extrudeStyle: 'shaded',
        depth: 92,
        extrudeAngle: 45,
        frontColor: '#facc15',
        sideLightColor: '#fb923c',
        sideDarkColor: '#be123c',
        strokeWidth: 5,
        strokeColor: '#18181b',
        stickerBorder: true,
        stickerWidth: 22,
        stickerColor: '#ffffff',
      },
    },
    {
      name: '复古立体纪念碑圆拱门',
      params: {
        shape: 'arch',
        shapeSize: 540,
        shapeRotate: 0,
        extrudeStyle: 'shaded',
        depth: 105,
        extrudeAngle: 35,
        frontColor: '#38bdf8',
        sideLightColor: '#6366f1',
        sideDarkColor: '#1e1b4b',
        strokeWidth: 4.5,
        strokeColor: '#09090b',
        stickerBorder: false,
      },
    },
    {
      name: '酸性多层彩虹闪电',
      params: {
        shape: 'lightning',
        shapeSize: 560,
        shapeRotate: 8,
        extrudeStyle: 'popStack',
        depth: 130,
        extrudeAngle: 40,
        stackLayers: 6,
        frontColor: '#f4f4f5',
        sideLightColor: '#f43f5e',
        sideDarkColor: '#38bdf8',
        strokeWidth: 5,
        strokeColor: '#09090b',
        stickerBorder: true,
        stickerWidth: 18,
        stickerColor: '#facc15',
      },
    },
    {
      name: 'Y2K 甜酷立体爱心',
      params: {
        shape: 'heart',
        shapeSize: 520,
        shapeRotate: -6,
        extrudeStyle: 'shaded',
        depth: 84,
        extrudeAngle: 50,
        frontColor: '#f43f5e',
        sideLightColor: '#fb7185',
        sideDarkColor: '#881337',
        strokeWidth: 5,
        strokeColor: '#18181b',
        stickerBorder: true,
        stickerWidth: 24,
        stickerColor: '#fff1f2',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);

    const vx =
      ctx.interactiveState?.customVx !== undefined
        ? ctx.interactiveState.customVx
        : Math.cos(p.extrudeAngle * DEG2RAD) * p.depth;
    const vy =
      ctx.interactiveState?.customVy !== undefined
        ? ctx.interactiveState.customVy
        : Math.sin(p.extrudeAngle * DEG2RAD) * p.depth;

    // Offset center slightly opposite to extrusion so the combined 3D object stays visually centered!
    const cx = 500 - vx * 0.42;
    const cy = 500 - vy * 0.42;

    const poly = build3dShapePolygon(p.shape, cx, cy, p.shapeSize);
    const rotRad = (p.shapeRotate ?? 0) * DEG2RAD;
    const pts: Pt[] =
      Math.abs(p.shapeRotate ?? 0) > 0.01
        ? poly.pts.map(([x, y]) => {
            const dx = x - cx;
            const dy = y - cy;
            return [
              cx + dx * Math.cos(rotRad) - dy * Math.sin(rotRad),
              cy + dx * Math.sin(rotRad) + dy * Math.cos(rotRad),
            ];
          })
        : poly.pts;

    const frontD = ptsToPath(pts);
    const vLen = Math.max(0.001, Math.hypot(vx, vy));
    const ux = vx / vLen;
    const uy = vy / vLen;

    // 1. Optional unified die-cut sticker white border behind the entire 3D extrusion!
    if (p.stickerBorder && p.stickerWidth > 0) {
      const totalStroke = p.stickerWidth * 2 + (p.strokeWidth ?? 0);
      const steps = Math.max(4, Math.ceil(vLen / 12));
      for (let s = steps; s >= 0; s--) {
        const frac = s / steps;
        scene.path(frontD, {
          fill: p.stickerColor,
          stroke: p.stickerColor,
          strokeWidth: totalStroke,
          lineJoin: 'round',
          lineCap: 'round',
          transform:
            s > 0 ? { translateX: vx * frac, translateY: vy * frac } : undefined,
        });
      }
    }

    // 2. Render 3D Extrusion Body
    if (p.extrudeStyle === 'popStack') {
      const layers = Math.max(2, Math.round(p.stackLayers ?? 5));
      for (let k = layers; k >= 1; k--) {
        const frac = k / layers;
        const tColor = layers === 1 ? 0 : (k - 1) / (layers - 1);
        const layerFill = lerpColor(p.sideLightColor, p.sideDarkColor, tColor);
        scene.path(frontD, {
          fill: layerFill,
          stroke: p.strokeWidth > 0 ? p.strokeColor : 'none',
          strokeWidth: p.strokeWidth,
          lineJoin: 'round',
          transform: { translateX: vx * frac, translateY: vy * frac },
        });
      }
    } else {
      // Exact 3D side quads sorted back-to-front by dot(midpoint, u)!
      interface SideQuad {
        idx: number;
        p1: Pt;
        p2: Pt;
        q2: Pt;
        q1: Pt;
        depthKey: number;
        shadeFactor: number;
        facingDot: number;
      }

      const quads: SideQuad[] = [];
      // Light coming from top-left (-0.65, -0.76)
      const lx = -0.65;
      const ly = -0.76;

      for (let i = 0; i < pts.length; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        const ex = p2[0] - p1[0];
        const ey = p2[1] - p1[1];
        const eLen = Math.hypot(ex, ey);
        if (eLen < 0.01) continue;

        // Clockwise polygon in y-down space -> outward normal is (ey, -ex) / eLen
        const nx = ey / eLen;
        const ny = -ex / eLen;
        const facingDot = nx * ux + ny * uy;

        // Only side faces whose outward normal points at least slightly toward extrusion (or include slight tolerance to prevent hairline gaps)
        if (facingDot <= -0.05) continue;

        const mx = (p1[0] + p2[0]) / 2;
        const my = (p1[1] + p2[1]) / 2;
        const depthKey = mx * ux + my * uy;

        // Diffuse lighting: 0 = dark shadow side, 1 = bright lit side
        const lightDot = clamp((nx * lx + ny * ly + 1) * 0.5, 0, 1);

        quads.push({
          idx: i,
          p1,
          p2,
          q2: [p2[0] + vx, p2[1] + vy],
          q1: [p1[0] + vx, p1[1] + vy],
          depthKey,
          shadeFactor: lightDot,
          facingDot,
        });
      }

      // Back face silhouette stroke first so outer back boundary has clean comic outline
      if (p.strokeWidth > 0) {
        scene.path(frontD, {
          fill: p.extrudeStyle === 'solid' ? p.sideLightColor : p.sideDarkColor,
          stroke: p.strokeColor,
          strokeWidth: p.strokeWidth,
          lineJoin: 'round',
          transform: { translateX: vx, translateY: vy },
        });
      }

      // Painter's algorithm: smaller dot(mid, u) is deeper in Z -> draw first!
      quads.sort((a, b) => a.depthKey - b.depthKey);

      for (const q of quads) {
        const faceColor =
          p.extrudeStyle === 'solid'
            ? p.sideLightColor
            : lerpColor(p.sideDarkColor, p.sideLightColor, q.shadeFactor);

        const qD = ptsToPath([q.p1, q.p2, q.q2, q.q1]);
        // Slight same-color anti-aliasing seam stroke (1px) so curved facets never show hairline cracks!
        scene.path(qD, {
          fill: faceColor,
          stroke: faceColor,
          strokeWidth: 1.2,
          lineJoin: 'round',
        });

        // Draw crisp longitudinal crease lines ONLY at sharp corners!
        if (p.strokeWidth > 0) {
          const nextIdx = (q.idx + 1) % pts.length;
          if (poly.sharpIndices.has(q.idx)) {
            scene.line(q.p1[0], q.p1[1], q.q1[0], q.q1[1], {
              stroke: p.strokeColor,
              strokeWidth: p.strokeWidth * 0.85,
              lineCap: 'round',
            });
          }
          if (poly.sharpIndices.has(nextIdx)) {
            scene.line(q.p2[0], q.p2[1], q.q2[0], q.q2[1], {
              stroke: p.strokeColor,
              strokeWidth: p.strokeWidth * 0.85,
              lineCap: 'round',
            });
          }
          // Back edge stroke for sharp faces
          if (poly.sharpIndices.has(q.idx) && poly.sharpIndices.has(nextIdx)) {
            scene.line(q.q1[0], q.q1[1], q.q2[0], q.q2[1], {
              stroke: p.strokeColor,
              strokeWidth: p.strokeWidth,
              lineCap: 'round',
            });
          }
        }
      }
    }

    // 3. Crisp Front Face on Top!
    scene.path(frontD, {
      fill: p.frontColor,
      stroke: p.strokeWidth > 0 ? p.strokeColor : 'none',
      strokeWidth: p.strokeWidth,
      lineJoin: 'round',
    });

    return scene;
  },
};
