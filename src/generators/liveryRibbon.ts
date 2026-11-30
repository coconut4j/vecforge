import { clamp, createRng, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

type Pt = [number, number];

function buildZigzagUnit(
  scene: SceneBuilder,
  cx: number,
  cy: number,
  spanW: number,
  bandH: number,
  waves: number,
  thickness: number,
  primaryColor: string,
  secondaryColor: string,
  diamondChips: boolean,
  regDots: boolean,
  flipX = false
) {
  const n = Math.max(2, Math.round(waves));
  const segCount = n * 2;
  const dx = spanW / segCount;
  const halfH = bandH / 2;
  const dir = flipX ? -1 : 1;
  const startX = cx - (spanW / 2) * dir;

  // Draw each diagonal ribbon leg as a crisp sheared parallelogram with progressive color/opacity taper!
  for (let i = 0; i < segCount; i++) {
    const t = segCount > 1 ? i / (segCount - 1) : 0;
    const x0 = startX + i * dx * dir;
    const x1 = startX + (i + 1) * dx * dir;
    const goingDown = i % 2 === 0;
    const y0 = goingDown ? cy - halfH : cy + halfH;
    const y1 = goingDown ? cy + halfH : cy - halfH;

    const col = lerpColor(primaryColor, secondaryColor, Math.pow(t, 0.85));
    const opacity = clamp(1 - t * 0.58, 0.28, 1);
    const hw = (thickness * (1 - t * 0.22)) / 2;

    const d = [
      `M ${fmt(x0 - hw * dir)} ${fmt(y0)}`,
      `L ${fmt(x0 + hw * dir)} ${fmt(y0)}`,
      `L ${fmt(x1 + hw * dir)} ${fmt(y1)}`,
      `L ${fmt(x1 - hw * dir)} ${fmt(y1)}`,
      'Z',
    ].join(' ');

    scene.path(d, { fill: col, fillOpacity: opacity });

    // Nested floating diamond chip in alternating V-valleys (exact front-bumper detail!)
    if (diamondChips && i % 2 === 0) {
      const mx = (x0 + x1) * 0.5 + dx * 0.5 * dir;
      const my = cy + (i % 4 === 0 ? -halfH * 0.18 : halfH * 0.18);
      const r = thickness * 0.48 * (1 - t * 0.25);
      const dChip = `M ${fmt(mx)} ${fmt(my - r)} L ${fmt(mx + r)} ${fmt(my)} L ${fmt(mx)} ${fmt(my + r)} L ${fmt(mx - r)} ${fmt(my)} Z`;
      scene.path(dChip, {
        fill: i === 0 ? primaryColor : secondaryColor,
        fillOpacity: clamp(0.95 - t * 0.45, 0.35, 1),
      });
    }
  }

  // Micro tactical registration 2×2 dot clusters `: :` underneath (front bumper detail!)
  if (regDots) {
    const dotY = cy + halfH + 34;
    for (const uOff of [-0.26, 0.22]) {
      const bx = cx + uOff * spanW * dir;
      for (const ox of [-5, 5]) {
        for (const oy of [-5, 5]) {
          scene.rect(bx + ox - 2, dotY + oy - 2, 4, 4, 0.5, {
            fill: primaryColor,
            fillOpacity: 0.65,
          });
        }
      }
    }
  }
}

function buildSlashCluster(
  scene: SceneBuilder,
  anchorX: number,
  anchorY: number,
  slashCount: number,
  slashLen: number,
  slashAngleDeg: number,
  thickness: number,
  primaryColor: string,
  secondaryColor: string,
  accentColor: string,
  flipX: boolean,
  flipY: boolean
) {
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;
  const rad = slashAngleDeg * DEG2RAD;
  const dx = Math.cos(rad) * slashLen * sx;
  const dy = Math.sin(rad) * slashLen * sy;
  const pitch = thickness * 2.55;

  for (let i = 0; i < slashCount; i++) {
    const ox = anchorX + i * pitch * sx;
    const oy = anchorY;
    const lenScale = 1 - i * 0.12;
    const x2 = ox + dx * lenScale;
    const y2 = oy + dy * lenScale;
    const col = i === 0 ? primaryColor : lerpColor(primaryColor, secondaryColor, i / Math.max(1, slashCount - 1));

    scene.line(ox, oy, x2, y2, {
      stroke: col,
      strokeWidth: thickness * (1 - i * 0.1),
      lineCap: 'square',
      strokeOpacity: 1 - i * 0.14,
    });

    // Terminal square reticle node `[▪]` at end of primary & last slash (exact Trunk corner detail!)
    if (i === 0 || i === slashCount - 1) {
      const boxS = Math.max(16, thickness * 2.6);
      const nx = x2 + 12 * sx;
      const ny = y2 + 10 * sy;
      scene.rect(nx - boxS / 2, ny - boxS / 2, boxS, boxS, 1.5, {
        fill: i === 0 ? accentColor : 'none',
        stroke: i === 0 ? accentColor : col,
        strokeWidth: 2.5,
      });
      // Inner crosshair dot / tiny X
      const rIn = boxS * 0.2;
      scene.line(nx - rIn, ny - rIn, nx + rIn, ny + rIn, {
        stroke: i === 0 ? '#18181b' : accentColor,
        strokeWidth: 2,
      });
      scene.line(nx + rIn, ny - rIn, nx - rIn, ny + rIn, {
        stroke: i === 0 ? '#18181b' : accentColor,
        strokeWidth: 2,
      });
      // Thin horizontal tactical leader line
      scene.line(nx + (boxS * 0.65) * sx, ny, nx + (boxS * 0.65 + 56) * sx, ny, {
        stroke: col,
        strokeWidth: 2,
        strokeOpacity: 0.72,
      });
    }
  }
}

export const liveryRibbonGenerator: GeneratorDefinition = {
  id: 'liveryRibbon',
  name: '机能折线拉花',
  enName: 'liveryRibbon',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description:
    '痛车车身/前保/尾箱核心几何拉花：涵盖前保险杠阶梯折线回纹带、后备箱平行斜切瞄准节点框、车侧数码崩裂刀锋腰线',
  params: [
    {
      key: 'liveryMode',
      label: '痛车部位拉花母体',
      type: 'segmented',
      options: [
        { label: '前保折线回纹', value: 'bumperZigzag' },
        { label: '斜杠瞄准节点', value: 'slashNodes' },
        { label: '车侧破片刀锋', value: 'shatterWedge' },
      ],
    },
    {
      key: 'symmetryLayout',
      label: '对称与阵列布局',
      type: 'segmented',
      options: [
        { label: '单组大主体', value: 'single' },
        { label: '左右镜像双联', value: 'mirrorX' },
        { label: '四角战术围框', value: 'fourCorners' },
      ],
    },
    { key: 'spanWidth', label: '拉花横向总跨度', type: 'slider', min: 220, max: 880, step: 10 },
    { key: 'bandHeight', label: '拉花纵向高度 / 斜杠长', type: 'slider', min: 50, max: 360, step: 6 },
    { key: 'repeatCount', label: '折线波数 / 斜杠道数', type: 'slider', min: 2, max: 8, step: 1 },
    { key: 'strokeThick', label: '条带粗细厚度', type: 'slider', min: 6, max: 42, step: 1 },
    {
      key: 'slashAngle',
      label: '斜切速度倾角',
      type: 'slider',
      min: 25,
      max: 75,
      step: 1,
      unit: '°',
      visibleWhen: (p) => p.liveryMode !== 'bumperZigzag',
    },
    {
      key: 'chipScatter',
      label: '数码悬浮碎钻 / 破片密度',
      type: 'slider',
      min: 0,
      max: 60,
      step: 2,
    },
    { key: 'tacticalMarks', label: '附带定位点 (: :) 与星级标', type: 'boolean', randomTrueProb: 0.78 },
    { key: 'primaryColor', label: '拉花主色 (高饱和焦点)', type: 'color', colorRole: 'primary' },
    { key: 'secondaryColor', label: '递变过渡副色', type: 'color', colorRole: 'secondary' },
    { key: 'accentColor', label: '瞄准框 / 勋章点缀色', type: 'color', colorRole: 'accent' },
    { key: 'seed', label: '破片散落随机种子', type: 'seed' },
  ],
  defaultParams: {
    liveryMode: 'bumperZigzag',
    symmetryLayout: 'mirrorX',
    spanWidth: 340,
    bandHeight: 88,
    repeatCount: 4,
    strokeThick: 22,
    slashAngle: 58,
    chipScatter: 24,
    tacticalMarks: true,
    primaryColor: '#dc2626',
    secondaryColor: '#fdba74',
    accentColor: '#fef08a',
    seed: 707,
  },
  presets: [
    {
      name: '前保险杠对称折线回纹 (参考图前保同款)',
      params: {
        liveryMode: 'bumperZigzag',
        symmetryLayout: 'mirrorX',
        spanWidth: 330,
        bandHeight: 84,
        repeatCount: 4,
        strokeThick: 22,
        chipScatter: 18,
        tacticalMarks: true,
        primaryColor: '#dc2626',
        secondaryColor: '#fdba74',
        accentColor: '#f97316',
      },
    },
    {
      name: '后备箱四角三道斜杠瞄准框 (参考图尾箱同款)',
      params: {
        liveryMode: 'slashNodes',
        symmetryLayout: 'mirrorX',
        spanWidth: 740,
        bandHeight: 220,
        repeatCount: 3,
        strokeThick: 10,
        slashAngle: 62,
        chipScatter: 16,
        tacticalMarks: true,
        primaryColor: '#ea580c',
        secondaryColor: '#facc15',
        accentColor: '#ffffff',
      },
    },
    {
      name: '车门腰线数码崩裂竞速刀锋 (参考图车侧同款)',
      params: {
        liveryMode: 'shatterWedge',
        symmetryLayout: 'single',
        spanWidth: 820,
        bandHeight: 210,
        repeatCount: 5,
        strokeThick: 26,
        slashAngle: 42,
        chipScatter: 42,
        tacticalMarks: true,
        primaryColor: '#dc2626',
        secondaryColor: '#f97316',
        accentColor: '#fef08a',
      },
    },
    {
      name: '赛博冰蓝四角机能取景斜杠',
      params: {
        liveryMode: 'slashNodes',
        symmetryLayout: 'fourCorners',
        spanWidth: 760,
        bandHeight: 170,
        repeatCount: 4,
        strokeThick: 8,
        slashAngle: 55,
        chipScatter: 20,
        tacticalMarks: true,
        primaryColor: '#38bdf8',
        secondaryColor: '#818cf8',
        accentColor: '#f43f5e',
      },
    },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const rng = createRng(p.seed ?? 707);

    // =====================================================================
    // MODE 1: FRONT BUMPER STEPPED ZIGZAG RIBBON (`前保折线回纹`)
    // =====================================================================
    if (p.liveryMode === 'bumperZigzag') {
      if (p.symmetryLayout === 'mirrorX') {
        const eachW = clamp(p.spanWidth, 160, 410);
        const gapHalf = 58;
        buildZigzagUnit(
          scene,
          500 - gapHalf - eachW / 2,
          500,
          eachW,
          p.bandHeight,
          p.repeatCount,
          p.strokeThick,
          p.primaryColor,
          p.secondaryColor,
          p.chipScatter > 0,
          Boolean(p.tacticalMarks),
          true
        );
        buildZigzagUnit(
          scene,
          500 + gapHalf + eachW / 2,
          500,
          eachW,
          p.bandHeight,
          p.repeatCount,
          p.strokeThick,
          p.primaryColor,
          p.secondaryColor,
          p.chipScatter > 0,
          Boolean(p.tacticalMarks),
          false
        );
      } else if (p.symmetryLayout === 'fourCorners') {
        const eachW = clamp(p.spanWidth * 0.55, 160, 360);
        for (const [cx, cy, fx] of [
          [270, 280, true],
          [730, 280, false],
          [270, 720, true],
          [730, 720, false],
        ] as [number, number, boolean][]) {
          buildZigzagUnit(
            scene,
            cx,
            cy,
            eachW,
            p.bandHeight * 0.85,
            p.repeatCount,
            p.strokeThick * 0.85,
            p.primaryColor,
            p.secondaryColor,
            p.chipScatter > 0,
            false,
            fx
          );
        }
      } else {
        buildZigzagUnit(
          scene,
          500,
          500,
          clamp(p.spanWidth, 240, 860),
          p.bandHeight,
          p.repeatCount,
          p.strokeThick,
          p.primaryColor,
          p.secondaryColor,
          p.chipScatter > 0,
          Boolean(p.tacticalMarks),
          false
        );
      }
      return scene;
    }

    // =====================================================================
    // MODE 2: TRUNK PARALLEL SLASHES & TACTICAL NODE BOXES (`斜杠瞄准节点`)
    // =====================================================================
    if (p.liveryMode === 'slashNodes') {
      const halfSpan = clamp(p.spanWidth / 2, 160, 430);
      if (p.symmetryLayout === 'single') {
        buildSlashCluster(
          scene,
          500 - p.bandHeight * 0.45,
          500 - p.bandHeight * 0.45,
          p.repeatCount,
          p.bandHeight * 1.25,
          p.slashAngle ?? 60,
          p.strokeThick,
          p.primaryColor,
          p.secondaryColor,
          p.accentColor,
          false,
          false
        );
      } else if (p.symmetryLayout === 'mirrorX') {
        buildSlashCluster(
          scene,
          500 - halfSpan,
          500 - p.bandHeight * 0.48,
          p.repeatCount,
          p.bandHeight * 1.15,
          p.slashAngle ?? 62,
          p.strokeThick,
          p.primaryColor,
          p.secondaryColor,
          p.accentColor,
          false,
          false
        );
        buildSlashCluster(
          scene,
          500 + halfSpan,
          500 - p.bandHeight * 0.48,
          p.repeatCount,
          p.bandHeight * 1.15,
          p.slashAngle ?? 62,
          p.strokeThick,
          p.primaryColor,
          p.secondaryColor,
          p.accentColor,
          true,
          false
        );
      } else {
        // fourCorners frame
        const yOff = 330;
        for (const [ax, ay, fx, fy] of [
          [500 - halfSpan, 500 - yOff, false, false],
          [500 + halfSpan, 500 - yOff, true, false],
          [500 - halfSpan, 500 + yOff, false, true],
          [500 + halfSpan, 500 + yOff, true, true],
        ] as [number, number, boolean, boolean][]) {
          buildSlashCluster(
            scene,
            ax,
            ay,
            p.repeatCount,
            p.bandHeight * 0.92,
            p.slashAngle ?? 58,
            p.strokeThick,
            p.primaryColor,
            p.secondaryColor,
            p.accentColor,
            fx,
            fy
          );
        }
      }

      // Scatter crisp floating square/diamond HUD chips
      const chips = Math.round(p.chipScatter * 0.55);
      for (let c = 0; c < chips; c++) {
        const cx = 140 + rng() * 720;
        const cy = 260 + rng() * 480;
        const sz = 5 + rng() * 11;
        scene.rect(cx - sz / 2, cy - sz / 2, sz, sz, 0, {
          fill: c % 3 === 0 ? p.accentColor : p.secondaryColor,
          fillOpacity: 0.35 + rng() * 0.5,
          transform: c % 2 === 0 ? { rotateDeg: 45, rotateCx: cx, rotateCy: cy } : undefined,
        });
      }
      return scene;
    }

    // =====================================================================
    // MODE 3: CAR SIDE SHATTER WEDGE LIVERY (`车侧数码破片刀锋腰线`)
    // =====================================================================
    const W = clamp(p.spanWidth, 340, 880);
    const H = clamp(p.bandHeight, 80, 360);
    const shear = Math.cos((p.slashAngle ?? 42) * DEG2RAD) * H * 0.95;

    const drawSideWedge = (cy: number, flipDir: boolean) => {
      const dir = flipDir ? -1 : 1;
      const xL = 500 - (W * 0.5) * dir;
      const xR = 500 + (W * 0.42) * dir;

      // Secondary offset accent blade underneath
      const secPoly: Pt[] = [
        [xL + 28 * dir, cy + H * 0.32],
        [xR + (shear + 36) * dir, cy - H * 0.52],
        [xR + (shear + 76) * dir, cy - H * 0.24],
        [xL + 54 * dir, cy + H * 0.5],
      ];
      scene.polyline(secPoly, true, {
        fill: p.secondaryColor,
        fillOpacity: 0.92,
      });

      // Primary bold swept blade
      const mainGrad = scene.addLinearGradient(
        `livery-blade-${cy}-${flipDir ? 1 : 0}`,
        xL,
        cy,
        xR + shear * dir,
        cy,
        [
          { offset: 0, color: p.primaryColor, opacity: 1 },
          { offset: 0.72, color: lerpColor(p.primaryColor, p.secondaryColor, 0.45), opacity: 1 },
          { offset: 1, color: p.secondaryColor, opacity: 0.95 },
        ]
      );
      const mainPoly: Pt[] = [
        [xL, cy + H * 0.18],
        [xR + shear * dir, cy - H * 0.48],
        [xR + (shear * 0.38) * dir, cy + H * 0.16],
        [xL - 22 * dir, cy + H * 0.42],
      ];
      scene.polyline(mainPoly, true, { fill: mainGrad });

      // Crisp speed chevron row `>>>` along lower sill (door bottom reference detail!)
      const chevCount = Math.max(3, Math.round(p.repeatCount));
      const chevPitch = 28;
      for (let k = 0; k < chevCount; k++) {
        const cx = xL + (40 + k * chevPitch) * dir;
        const cyChev = cy + H * 0.34;
        const cw = 11 * dir;
        const ch = 12;
        const dChev = [
          `M ${fmt(cx - cw)} ${fmt(cyChev - ch)}`,
          `L ${fmt(cx)} ${fmt(cyChev - ch)}`,
          `L ${fmt(cx + cw)} ${fmt(cyChev)}`,
          `L ${fmt(cx)} ${fmt(cyChev + ch)}`,
          `L ${fmt(cx - cw)} ${fmt(cyChev + ch)}`,
          `L ${fmt(cx)} ${fmt(cyChev)}`,
          'Z',
        ].join(' ');
        scene.path(dChev, {
          fill: p.accentColor,
          fillOpacity: clamp(1 - k * 0.14, 0.25, 1),
        });
      }

      // Disintegrating digital square/diamond scatter chips off the trailing edge!
      const chipTotal = Math.round(p.chipScatter);
      for (let c = 0; c < chipTotal; c++) {
        const u = Math.pow(rng(), 0.75);
        const bx = xR + (shear * (0.2 + rng() * 0.95) + u * 155) * dir;
        const by = cy - H * 0.52 + rng() * H * 0.95 - u * 35;
        const sz = (4 + (1 - u) * 16) * (0.6 + rng() * 0.7);
        const col =
          c % 5 === 0
            ? p.accentColor
            : c % 2 === 0
              ? p.primaryColor
              : p.secondaryColor;
        scene.rect(bx - sz / 2, by - sz / 2, sz, sz, 1, {
          fill: col,
          fillOpacity: clamp(0.95 - u * 0.75, 0.18, 0.95),
          transform: c % 3 !== 0 ? { rotateDeg: 45, rotateCx: bx, rotateCy: by } : undefined,
        });
      }

      // Optional 5-star tactical rating row `★ ★ ★ ★ ★` along upper edge (Hood / C-pillar detail!)
      if (p.tacticalMarks) {
        scene.text(
          {
            content: '★ ★ ★ ★ ★',
            x: 500 - 40 * dir,
            y: cy - H * 0.42,
            fontSize: 22,
            fontWeight: 900,
            letterSpacing: 4,
            anchor: 'middle',
          },
          {
            fill: p.accentColor,
            transform: { rotateDeg: -8 * dir, rotateCx: 500 - 40 * dir, rotateCy: cy - H * 0.42 },
          }
        );
      }
    };

    if (p.symmetryLayout === 'mirrorX' || p.symmetryLayout === 'fourCorners') {
      drawSideWedge(340, false);
      drawSideWedge(660, true);
    } else {
      drawSideWedge(500, false);
    }

    return scene;
  },
};
