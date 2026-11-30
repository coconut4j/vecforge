import { clamp, createRng, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

function buildBaseShapePath(shape: string, cx: number, cy: number, size: number): {
  d: string;
  rule?: 'nonzero' | 'evenodd';
} {
  const r = size / 2;

  if (shape === 'circle') {
    return {
      d: [
        `M ${fmt(cx - r)} ${fmt(cy)}`,
        `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}`,
        `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}`,
        'Z',
      ].join(' '),
    };
  }

  if (shape === 'ring') {
    const rIn = r * 0.54;
    return {
      d: [
        `M ${fmt(cx - r)} ${fmt(cy)}`,
        `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}`,
        `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)} Z`,
        `M ${fmt(cx - rIn)} ${fmt(cy)}`,
        `A ${fmt(rIn)} ${fmt(rIn)} 0 1 0 ${fmt(cx + rIn)} ${fmt(cy)}`,
        `A ${fmt(rIn)} ${fmt(rIn)} 0 1 0 ${fmt(cx - rIn)} ${fmt(cy)} Z`,
      ].join(' '),
      rule: 'evenodd',
    };
  }

  if (shape === 'arch') {
    const hw = r * 0.78;
    const hh = r;
    const x0 = cx - hw;
    const x1 = cx + hw;
    const y0 = cy - hh;
    const y1 = cy + hh;
    const archCy = y0 + hw;
    return {
      d: [
        `M ${fmt(x0)} ${fmt(archCy)}`,
        `A ${fmt(hw)} ${fmt(hw)} 0 0 1 ${fmt(x1)} ${fmt(archCy)}`,
        `V ${fmt(y1 - 18)}`,
        `A 18 18 0 0 1 ${fmt(x1 - 18)} ${fmt(y1)}`,
        `H ${fmt(x0 + 18)}`,
        `A 18 18 0 0 1 ${fmt(x0)} ${fmt(y1 - 18)}`,
        'Z',
      ].join(' '),
    };
  }

  if (shape === 'triangle') {
    const pts: [number, number][] = [];
    for (let i = 0; i < 3; i++) {
      const a = (-90 + i * 120) * DEG2RAD;
      pts.push([cx + r * 1.08 * Math.cos(a), cy + r * 0.14 + r * 1.08 * Math.sin(a)]);
    }
    return {
      d: pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z',
    };
  }

  if (shape === 'star4') {
    const pts: [number, number][] = [];
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? r * 1.06 : r * 0.3;
      const a = (-90 + i * 45) * DEG2RAD;
      pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
    }
    return {
      d: pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z',
    };
  }

  if (shape === 'heart') {
    const s = r * 0.96;
    return {
      d: [
        `M ${fmt(cx)} ${fmt(cy + s * 0.86)}`,
        `C ${fmt(cx - s * 0.2)} ${fmt(cy + s * 0.65)}, ${fmt(cx - s * 1.05)} ${fmt(cy + s * 0.12)}, ${fmt(cx - s * 1.05)} ${fmt(cy - s * 0.32)}`,
        `C ${fmt(cx - s * 1.05)} ${fmt(cy - s * 0.82)}, ${fmt(cx - s * 0.44)} ${fmt(cy - s * 0.98)}, ${fmt(cx)} ${fmt(cy - s * 0.44)}`,
        `C ${fmt(cx + s * 0.44)} ${fmt(cy - s * 0.98)}, ${fmt(cx + s * 1.05)} ${fmt(cy - s * 0.82)}, ${fmt(cx + s * 1.05)} ${fmt(cy - s * 0.32)}`,
        `C ${fmt(cx + s * 1.05)} ${fmt(cy + s * 0.12)}, ${fmt(cx + s * 0.2)} ${fmt(cy + s * 0.65)}, ${fmt(cx)} ${fmt(cy + s * 0.86)}`,
        'Z',
      ].join(' '),
    };
  }

  // Default: 5-point star ★
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r * 1.05 : r * 0.42;
    const a = (-90 + i * 36) * DEG2RAD;
    pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  return {
    d: pts.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${fmt(pt[0])} ${fmt(pt[1])}`).join(' ') + ' Z',
  };
}

function buildRotatedStripPolygon(
  cx: number,
  cy: number,
  vStart: number,
  vEnd: number,
  angleDeg: number
): string {
  // Strip perpendicular to normal vector n = (-sin a, cos a), along tangent u = (cos a, sin a)
  const rad = angleDeg * DEG2RAD;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);
  const halfLen = 1200;

  const p1: [number, number] = [cx - ux * halfLen + nx * vStart, cy - uy * halfLen + ny * vStart];
  const p2: [number, number] = [cx + ux * halfLen + nx * vStart, cy + uy * halfLen + ny * vStart];
  const p3: [number, number] = [cx + ux * halfLen + nx * vEnd, cy + uy * halfLen + ny * vEnd];
  const p4: [number, number] = [cx - ux * halfLen + nx * vEnd, cy - uy * halfLen + ny * vEnd];

  return `M ${fmt(p1[0])} ${fmt(p1[1])} L ${fmt(p2[0])} ${fmt(p2[1])} L ${fmt(p3[0])} ${fmt(p3[1])} L ${fmt(p4[0])} ${fmt(p4[1])} Z`;
}

export const slicedShapeGenerator: GeneratorDefinition = {
  id: 'slicedShape',
  name: '条纹切片',
  enName: 'slicedShape',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description: '将五角星、圆环、拱门等几何图形切分为 IBM 渐进百叶窗条纹或赛博错位故障切片，导出纯净可编辑矢量',
  interactionHint: '在画布左右按住拖动鼠标可实时推拉错位幅度，上下拖动可调节波浪相位',
  onCanvasInteract(ev, _p, state) {
    if (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging)) {
      return {
        ...state,
        dragShiftScale: clamp((ev.x - 500) / 220, -2, 2),
        dragPhase: ((ev.y - 500) / 500) * Math.PI * 2,
      };
    }
    return null;
  },
  customActions: [{ id: 'resetDrag', label: '复位鼠标推拉' }],
  onAction(actionId) {
    if (actionId === 'resetDrag') {
      return { interactiveState: {} };
    }
    return {};
  },
  onRandomize() {
    return { interactiveState: {} };
  },
  params: [
    {
      key: 'shape',
      label: '主体几何图形',
      type: 'segmented',
      options: [
        { label: '五角星', value: 'star5' },
        { label: '正圆', value: 'circle' },
        { label: '圆环', value: 'ring' },
        { label: '圆拱门', value: 'arch' },
        { label: '四芒星', value: 'star4' },
        { label: '三角', value: 'triangle' },
        { label: '爱心', value: 'heart' },
      ],
    },
    { key: 'shapeSize', label: '图形主体尺寸', type: 'slider', min: 300, max: 820, step: 10 },
    { key: 'sliceCount', label: '切割刀数 / 条纹数', type: 'slider', min: 4, max: 36, step: 1 },
    { key: 'sliceAngle', label: '切割刀口角度', type: 'slider', min: -90, max: 90, step: 5, unit: '°' },
    {
      key: 'thicknessMode',
      label: '条纹占空比规律',
      type: 'segmented',
      options: [
        { label: '上厚下薄(落日)', value: 'fadeBottom' },
        { label: '均匀百叶窗', value: 'uniform' },
        { label: '上薄下厚', value: 'fadeTop' },
        { label: '中心最厚', value: 'centerPeak' },
      ],
    },
    { key: 'fillDuty', label: '基准条纹饱满度', type: 'slider', min: 0.2, max: 0.96, step: 0.02 },

    // Displacement / Glitch
    {
      key: 'offsetMode',
      label: '切片错位滑移模式',
      type: 'segmented',
      options: [
        { label: '对齐不移位', value: 'none' },
        { label: '赛博故障', value: 'glitch' },
        { label: '奇偶交错', value: 'alternate' },
        { label: '波浪扭动', value: 'wave' },
        { label: '斜向阶梯', value: 'staircase' },
      ],
    },
    {
      key: 'offsetAmount',
      label: '错位滑移幅度',
      type: 'slider',
      min: 0,
      max: 180,
      step: 2,
      visibleWhen: (p) => p.offsetMode !== 'none',
    },
    {
      key: 'seed',
      label: '故障随机种子',
      type: 'seed',
      visibleWhen: (p) => p.offsetMode === 'glitch',
    },
    { key: 'rgbGhost', label: '故障双色散重影', type: 'boolean' },

    // Colors
    {
      key: 'colorMode',
      label: '色彩模式',
      type: 'segmented',
      options: [
        { label: '上下双色渐变', value: 'gradient' },
        { label: '单色极简', value: 'solid' },
        { label: '奇偶撞色', value: 'duotone' },
      ],
    },
    { key: 'color1', label: '主色 / 顶部色', type: 'color' },
    {
      key: 'color2',
      label: '副色 / 底部色',
      type: 'color',
      visibleWhen: (p) => p.colorMode !== 'solid',
    },
  ],
  defaultParams: {
    shape: 'circle',
    shapeSize: 660,
    sliceCount: 13,
    sliceAngle: 0,
    thicknessMode: 'fadeBottom',
    fillDuty: 0.78,
    offsetMode: 'none',
    offsetAmount: 48,
    seed: 1024,
    rgbGhost: false,
    colorMode: 'gradient',
    color1: '#facc15',
    color2: '#f43f5e',
  },
  presets: [
    {
      name: '80s 落日渐隐条纹圆',
      params: {
        shape: 'circle',
        shapeSize: 660,
        sliceCount: 13,
        sliceAngle: 0,
        thicknessMode: 'fadeBottom',
        fillDuty: 0.82,
        offsetMode: 'none',
        rgbGhost: false,
        colorMode: 'gradient',
        color1: '#facc15',
        color2: '#f43f5e',
      },
    },
    {
      name: '赛博错位切割五角星',
      params: {
        shape: 'star5',
        shapeSize: 680,
        sliceCount: 16,
        sliceAngle: -15,
        thicknessMode: 'uniform',
        fillDuty: 0.78,
        offsetMode: 'glitch',
        offsetAmount: 68,
        seed: 2077,
        rgbGhost: true,
        colorMode: 'gradient',
        color1: '#38bdf8',
        color2: '#6366f1',
      },
    },
    {
      name: 'IBM 风百叶窗拱门',
      params: {
        shape: 'arch',
        shapeSize: 660,
        sliceCount: 10,
        sliceAngle: 0,
        thicknessMode: 'uniform',
        fillDuty: 0.64,
        offsetMode: 'none',
        rgbGhost: false,
        colorMode: 'solid',
        color1: '#38bdf8',
      },
    },
    {
      name: '欧普波浪扭曲圆环',
      params: {
        shape: 'ring',
        shapeSize: 650,
        sliceCount: 22,
        sliceAngle: 0,
        thicknessMode: 'centerPeak',
        fillDuty: 0.76,
        offsetMode: 'wave',
        offsetAmount: 54,
        rgbGhost: false,
        colorMode: 'duotone',
        color1: '#f4f4f5',
        color2: '#a855f7',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;
    const base = buildBaseShapePath(p.shape, cx, cy, p.shapeSize);

    const n = Math.max(2, Math.round(p.sliceCount));
    const span = p.shapeSize * 1.12;
    const bandPitch = span / n;
    const rng = createRng(p.seed ?? 1024);

    const dragScale =
      ctx.interactiveState?.dragShiftScale !== undefined
        ? ctx.interactiveState.dragShiftScale
        : 1;
    const dragPhase = ctx.interactiveState?.dragPhase ?? 0;

    const rad = (p.sliceAngle ?? 0) * DEG2RAD;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);

    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0.5 : i / (n - 1); // 0 (top) -> 1 (bottom)
      let duty = p.fillDuty;
      if (p.thicknessMode === 'fadeBottom') {
        duty = clamp(p.fillDuty * (1.18 - t * 0.92), 0.08, 0.98);
      } else if (p.thicknessMode === 'fadeTop') {
        duty = clamp(p.fillDuty * (0.26 + t * 0.92), 0.08, 0.98);
      } else if (p.thicknessMode === 'centerPeak') {
        const centerFactor = 1 - Math.abs(t - 0.5) * 1.5;
        duty = clamp(p.fillDuty * (0.3 + centerFactor * 0.85), 0.08, 0.98);
      }

      const bandCenter = -span / 2 + (i + 0.5) * bandPitch;
      const halfThick = (bandPitch * duty) / 2;
      const stripD = buildRotatedStripPolygon(
        cx,
        cy,
        bandCenter - halfThick,
        bandCenter + halfThick,
        p.sliceAngle ?? 0
      );
      const clipId = scene.addClipPath(`slice-band-${i}`, stripD);

      // Compute slice displacement along slice tangent u = (ux, uy)
      let shift = 0;
      const amp = (p.offsetAmount ?? 0) * dragScale;
      if (p.offsetMode === 'alternate') {
        shift = (i % 2 === 0 ? 1 : -1) * amp * 0.65;
      } else if (p.offsetMode === 'wave') {
        shift = Math.sin(t * Math.PI * 2.5 + dragPhase) * amp;
      } else if (p.offsetMode === 'staircase') {
        shift = (t - 0.5) * amp * 2.2;
      } else if (p.offsetMode === 'glitch') {
        const rVal = rng();
        const rDir = rng() > 0.5 ? 1 : -1;
        // Sparse dramatic kicks + subtle micro-jitter
        shift = rVal > 0.58 ? rDir * amp * (0.45 + rng() * 0.95) : rDir * amp * 0.12 * rng();
      }

      const dx = ux * shift;
      const dy = uy * shift;

      let fillColor = p.color1;
      if (p.colorMode === 'gradient') {
        fillColor = lerpColor(p.color1, p.color2, t);
      } else if (p.colorMode === 'duotone') {
        fillColor = i % 2 === 0 ? p.color1 : p.color2;
      }

      // Optional chromatic aberration RGB ghost behind displaced slices
      if (p.rgbGhost && (Math.abs(shift) > 4 || p.offsetMode === 'none')) {
        const ghostShift = p.offsetMode === 'none' ? 10 : shift * 0.28 + 8;
        scene.path(base.d, {
          fill: '#f43f5e',
          fillOpacity: 0.48,
          fillRule: base.rule,
          clipId,
          transform: {
            translateX: dx - ux * ghostShift,
            translateY: dy - uy * ghostShift,
          },
        });
        scene.path(base.d, {
          fill: '#38bdf8',
          fillOpacity: 0.48,
          fillRule: base.rule,
          clipId,
          transform: {
            translateX: dx + ux * ghostShift,
            translateY: dy + uy * ghostShift,
          },
        });
      }

      scene.path(base.d, {
        fill: fillColor,
        fillRule: base.rule,
        clipId,
        transform:
          Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05
            ? { translateX: dx, translateY: dy }
            : undefined,
      });
    }

    return scene;
  },
};
