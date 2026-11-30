import {
  buildBauhausGlyphPieces,
  buildTransformedGlyph,
  getVectorGlyph,
  polyToPathD,
  Pt,
} from '../core/glyphs';
import { clamp, createRng, DEG2RAD, fmt, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

interface ThemePalette {
  bg: string;
  ink: string;
  sticker: string;
  accents: string[];
  stripeLight: string;
}

const TYPE_PALETTES: Record<string, ThemePalette> = {
  candyPop: {
    bg: '#18181b',
    ink: '#2e1065',
    sticker: '#ffffff',
    accents: ['#ff4d79', '#38bdf8', '#facc15', '#c084fc', '#34d399'],
    stripeLight: '#fff1f5',
  },
  strawberry: {
    bg: '#fff1f2',
    ink: '#881337',
    sticker: '#ffffff',
    accents: ['#f43f5e', '#fb7185', '#fda4af', '#f97316'],
    stripeLight: '#ffffff',
  },
  disco70s: {
    bg: '#1c1917',
    ink: '#1c1917',
    sticker: '#fef3c7',
    accents: ['#f97316', '#facc15', '#ec4899', '#38bdf8', '#fef08a'],
    stripeLight: '#fef3c7',
  },
  bauhaus: {
    bg: '#f4efe6',
    ink: '#141416',
    sticker: '#ffffff',
    accents: ['#e63946', '#1d3557', '#ffb703', '#2a9d8f'],
    stripeLight: '#f4efe6',
  },
  cyberAcid: {
    bg: '#09090b',
    ink: '#09090b',
    sticker: '#f4f4f5',
    accents: ['#38bdf8', '#a855f7', '#f43f5e', '#a3e635'],
    stripeLight: '#e0f2fe',
  },
};

function makeSparklePath(cx: number, cy: number, r: number): string {
  const ir = r * 0.24;
  const pts: Pt[] = [];
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : ir;
    const a = (-90 + i * 45) * DEG2RAD;
    pts.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a)]);
  }
  return polyToPathD(pts, true);
}

function makeRansomCardPath(
  kind: number,
  cx: number,
  cy: number,
  w: number,
  h: number
): string {
  const hw = w / 2;
  const hh = h / 2;
  const x0 = cx - hw;
  const x1 = cx + hw;
  const y0 = cy - hh;
  const y1 = cy + hh;

  switch (kind % 6) {
    case 0: {
      // Rounded arch card
      const rTop = Math.min(hw, hh * 0.85);
      const springY = y0 + rTop;
      return [
        `M ${fmt(x0)} ${fmt(springY)}`,
        `A ${fmt(rTop)} ${fmt(rTop)} 0 0 1 ${fmt(x1)} ${fmt(springY)}`,
        `V ${fmt(y1 - 12)}`,
        `A 12 12 0 0 1 ${fmt(x1 - 12)} ${fmt(y1)}`,
        `H ${fmt(x0 + 12)}`,
        `A 12 12 0 0 1 ${fmt(x0)} ${fmt(y1 - 12)}`,
        'Z',
      ].join(' ');
    }
    case 1: {
      // Postage stamp scalloped card
      const nx = 4;
      const ny = 5;
      const dx = w / nx;
      const dy = h / ny;
      const pr = Math.min(dx, dy) * 0.24;
      const cmds: string[] = [`M ${fmt(x0)} ${fmt(y0)}`];
      for (let i = 0; i < nx; i++) {
        const mx = x0 + (i + 0.5) * dx;
        cmds.push(`H ${fmt(mx - pr)} A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(mx + pr)} ${fmt(y0)}`);
      }
      cmds.push(`H ${fmt(x1)}`);
      for (let i = 0; i < ny; i++) {
        const my = y0 + (i + 0.5) * dy;
        cmds.push(`V ${fmt(my - pr)} A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(x1)} ${fmt(my + pr)}`);
      }
      cmds.push(`V ${fmt(y1)}`);
      for (let i = 0; i < nx; i++) {
        const mx = x1 - (i + 0.5) * dx;
        cmds.push(`H ${fmt(mx + pr)} A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(mx - pr)} ${fmt(y1)}`);
      }
      cmds.push(`H ${fmt(x0)}`);
      for (let i = 0; i < ny; i++) {
        const my = y1 - (i + 0.5) * dy;
        cmds.push(`V ${fmt(my + pr)} A ${fmt(pr)} ${fmt(pr)} 0 0 0 ${fmt(x0)} ${fmt(my - pr)}`);
      }
      cmds.push('Z');
      return cmds.join(' ');
    }
    case 2: {
      // Cinema ticket notched corners
      const rn = Math.min(hw, hh) * 0.26;
      return [
        `M ${fmt(x0 + rn)} ${fmt(y0)} H ${fmt(x1 - rn)}`,
        `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x1)} ${fmt(y0 + rn)}`,
        `V ${fmt(y1 - rn)}`,
        `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x1 - rn)} ${fmt(y1)}`,
        `H ${fmt(x0 + rn)}`,
        `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x0)} ${fmt(y1 - rn)}`,
        `V ${fmt(y0 + rn)}`,
        `A ${fmt(rn)} ${fmt(rn)} 0 0 0 ${fmt(x0 + rn)} ${fmt(y0)} Z`,
      ].join(' ');
    }
    case 3: {
      // Zine sheared trapezoid clipping
      return polyToPathD(
        [
          [x0 + w * 0.06, y0],
          [x1, y0 + h * 0.05],
          [x1 - w * 0.05, y1],
          [x0, y1 - h * 0.04],
        ],
        true
      );
    }
    case 4: {
      // Rounded capsule / pill
      const r = Math.min(hw * 0.65, hh * 0.65);
      return [
        `M ${fmt(x0 + r)} ${fmt(y0)} H ${fmt(x1 - r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x1)} ${fmt(y0 + r)}`,
        `V ${fmt(y1 - r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x1 - r)} ${fmt(y1)}`,
        `H ${fmt(x0 + r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x0)} ${fmt(y1 - r)}`,
        `V ${fmt(y0 + r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x0 + r)} ${fmt(y0)} Z`,
      ].join(' ');
    }
    default: {
      // 12-point burst sticker badge
      const spikes = 12;
      const pts: Pt[] = [];
      const rx = hw * 1.12;
      const ry = hh * 1.08;
      for (let i = 0; i < spikes * 2; i++) {
        const k = i % 2 === 0 ? 1.0 : 0.84;
        const a = ((180 / spikes) * i - 90) * DEG2RAD;
        pts.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]);
      }
      return polyToPathD(pts, true);
    }
  }
}

interface PlacedCharInstance {
  id: string;
  ch: string;
  cx: number;
  cy: number;
  scale: number;
  rotDeg: number;
  colorIdx: number;
  cardKind: number;
}

function renderSingleChar(
  scene: SceneBuilder,
  inst: PlacedCharInstance,
  p: Record<string, any>,
  pal: ThemePalette
) {
  const { id, ch, cx, cy, scale, rotDeg, colorIdx, cardKind } = inst;
  if (ch === ' ') return;

  const style = p.fontStyle;
  const rad = rotDeg * DEG2RAD;
  const cosR = Math.cos(rad);
  const sinR = Math.sin(rad);

  const gDef = style === 'bauhaus' ? null : getVectorGlyph(ch);
  const emW = gDef ? gDef.width : 72;
  const emH = 100;

  const toWorld = (gx: number, gy: number): Pt => {
    const lx = (gx - emW / 2) * scale;
    const ly = (gy - emH / 2) * scale;
    return [cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR];
  };

  const primaryCol = pal.accents[colorIdx % pal.accents.length];
  const secondaryCol = pal.accents[(colorIdx + 1) % pal.accents.length];
  const tertiaryCol = pal.accents[(colorIdx + 2) % pal.accents.length];

  // =========================================================================
  // STYLE 1: CANDY BUBBLE & PEPPERMINT CANE TYPE
  // =========================================================================
  if (style === 'candy') {
    const plumpR = (p.weight ?? 14.5) * scale;
    const shellW = Math.max(2, plumpR * 0.34);
    const stickerW = p.stickerBorder ? (p.stickerWidth ?? 12) * scale * 0.85 : 0;

    const tg = buildTransformedGlyph(ch, plumpR, toWorld);
    if (!tg.spineD) return;

    // 1. Soft pop drop shadow
    if (p.dropShadow) {
      const off = (p.shadowOffset ?? 10) * Math.max(0.65, scale * 0.7);
      scene.path(tg.spineD, {
        stroke: pal.ink,
        strokeWidth: plumpR * 2 + shellW * 2 + stickerW * 2,
        strokeOpacity: 0.35,
        lineCap: 'round',
        lineJoin: 'round',
        transform: { translateX: off, translateY: off },
      });
    }

    // 2. Outer die-cut white sticker border
    if (stickerW > 0.5) {
      scene.path(tg.spineD, {
        stroke: pal.sticker,
        strokeWidth: plumpR * 2 + shellW * 2 + stickerW * 2,
        lineCap: 'round',
        lineJoin: 'round',
      });
    }

    // 3. Dark chocolate / berry candy outline shell
    scene.path(tg.spineD, {
      stroke: pal.ink,
      strokeWidth: plumpR * 2 + shellW * 2,
      lineCap: 'round',
      lineJoin: 'round',
    });

    // 4. Plump base candy fill
    scene.path(tg.spineD, {
      stroke: primaryCol,
      strokeWidth: plumpR * 2,
      lineCap: 'round',
      lineJoin: 'round',
    });

    // 5. Clipped interior candy cane stripes / polka sprinkles / jelly syrup!
    if (p.candyPattern !== 'solid' && tg.silhouetteD) {
      const clipId = scene.addClipPath(`candy-clip-${id}`, tg.silhouetteD, 'nonzero');
      const boxR = Math.max(emW, emH) * scale * 0.95 + plumpR * 1.5;

      if (p.candyPattern === 'stripes') {
        const stripePitch = Math.max(12, 26 * scale);
        const stripeThick = stripePitch * 0.44;
        const sa = (-38 + rotDeg) * DEG2RAD;
        const ux = Math.cos(sa);
        const uy = Math.sin(sa);
        const nx = -sin_sa(sa);
        const ny = Math.cos(sa);
        const stripeParts: string[] = [];
        for (let d = -boxR * 1.4; d <= boxR * 1.4; d += stripePitch) {
          const sx1 = cx + nx * d - ux * boxR * 1.5;
          const sy1 = cy + ny * d - uy * boxR * 1.5;
          const sx2 = cx + nx * d + ux * boxR * 1.5;
          const sy2 = cy + ny * d + uy * boxR * 1.5;
          stripeParts.push(`M ${fmt(sx1)} ${fmt(sy1)} L ${fmt(sx2)} ${fmt(sy2)}`);
        }
        scene.path(stripeParts.join(' '), {
          stroke: pal.stripeLight,
          strokeWidth: stripeThick,
          strokeOpacity: 0.78,
          clipId,
        });
      } else if (p.candyPattern === 'dots') {
        const step = Math.max(14, 26 * scale);
        const dotR = step * 0.22;
        let rowIdx = 0;
        for (let dy = -boxR; dy <= boxR; dy += step * 0.86) {
          const xOff = rowIdx % 2 === 0 ? 0 : step * 0.5;
          for (let dx = -boxR; dx <= boxR; dx += step) {
            scene.circle(cx + dx + xOff, cy + dy, dotR, {
              fill: (rowIdx + Math.round(dx / step)) % 2 === 0 ? pal.stripeLight : secondaryCol,
              fillOpacity: 0.88,
              clipId,
            });
          }
          rowIdx++;
        }
      } else if (p.candyPattern === 'jelly') {
        // Two-tone gummy gradient: darker rich syrup pool in bottom half + bright rim
        const gradId = `jelly-grad-${id}`;
        const gradPaint = scene.addLinearGradient(
          gradId,
          cx,
          cy - boxR * 0.7,
          cx,
          cy + boxR * 0.7,
          [
            { offset: 0, color: pal.stripeLight, opacity: 0.55 },
            { offset: 0.45, color: primaryCol, opacity: 0.1 },
            { offset: 1, color: secondaryCol, opacity: 0.85 },
          ]
        );
        scene.rect(cx - boxR, cy - boxR, boxR * 2, boxR * 2, 0, {
          fill: gradPaint,
          clipId,
        });
      }
    }

    // 6. Juicy 3D jelly specular highlight & sugar sparkles!
    if (p.candyGloss && tg.glossD) {
      scene.path(tg.glossD, {
        stroke: '#ffffff',
        strokeWidth: Math.max(2.2, plumpR * 0.34),
        strokeOpacity: 0.88,
        lineCap: 'round',
        lineJoin: 'round',
      });
      // Frosting 4-point sparkle on top-right shoulder of letter
      const [spx, spy] = toWorld(emW * 0.82, 8);
      scene.path(makeSparklePath(spx, spy, Math.max(6, 13 * scale)), {
        fill: '#ffffff',
        stroke: pal.ink,
        strokeWidth: Math.max(1, 1.8 * scale),
        lineJoin: 'round',
      });
    }
    return;
  }

  // =========================================================================
  // STYLE 2: RANSOM NOTE / ZINE CUTOUT COLLAGE
  // =========================================================================
  if (style === 'ransom') {
    const padX = 26 * scale;
    const padY = 24 * scale;
    const cardW = emW * scale + padX * 2;
    const cardH = emH * scale + padY * 2;

    // Build unrotated card around (cx, cy), then rotate via transform so arcs stay crisp
    const cardD = makeRansomCardPath(cardKind, cx, cy, cardW, cardH);
    const cardTf = Math.abs(rotDeg) > 0.1 ? { rotateDeg: rotDeg, rotateCx: cx, rotateCy: cy } : undefined;

    if (p.dropShadow) {
      const off = (p.shadowOffset ?? 10) * Math.max(0.65, scale * 0.75);
      scene.path(cardD, {
        fill: pal.ink,
        transform: {
          translateX: off,
          translateY: off,
          rotateDeg: rotDeg,
          rotateCx: cx,
          rotateCy: cy,
        },
      });
    }

    // Alternate dark-on-bright and bright-on-dark cutout cards!
    const invertCard = colorIdx % 3 === 1;
    const cardBg = invertCard ? pal.ink : primaryCol;
    const letterCol = invertCard ? primaryCol : colorIdx % 2 === 0 ? pal.sticker : pal.ink;

    scene.path(cardD, {
      fill: cardBg,
      stroke: p.stickerBorder ? pal.sticker : pal.ink,
      strokeWidth: Math.max(2.5, 4.5 * scale),
      lineJoin: 'round',
      transform: cardTf,
    });

    const strokeR = (p.weight ?? 12.5) * scale * 0.88;
    const tg = buildTransformedGlyph(ch, strokeR, toWorld);
    if (tg.spineD) {
      // Crisp contrast outline behind letter inside card
      scene.path(tg.spineD, {
        stroke: invertCard ? pal.sticker : pal.ink,
        strokeWidth: strokeR * 2 + Math.max(3, 5 * scale),
        lineCap: 'round',
        lineJoin: 'round',
      });
      scene.path(tg.spineD, {
        stroke: letterCol,
        strokeWidth: strokeR * 2,
        lineCap: 'round',
        lineJoin: 'round',
      });
    }
    return;
  }

  // =========================================================================
  // STYLE 3: 70s RETRO INLINE / RAINBOW DISCO TUBE
  // =========================================================================
  if (style === 'inline70s') {
    const outerR = (p.weight ?? 16) * scale * 1.15;
    const tg = buildTransformedGlyph(ch, outerR, toWorld);
    if (!tg.spineD) return;

    const rings = clamp(Math.round(p.inlineRings ?? 4), 2, 5);
    if (p.dropShadow) {
      const off = (p.shadowOffset ?? 10) * Math.max(0.65, scale * 0.75);
      scene.path(tg.spineD, {
        stroke: pal.ink,
        strokeWidth: outerR * 2 + 4,
        lineCap: 'round',
        lineJoin: 'round',
        transform: { translateX: off, translateY: off },
      });
    }

    for (let rIdx = 0; rIdx < rings; rIdx++) {
      const frac = 1 - rIdx / rings;
      const w = outerR * 2 * frac;
      const ringCol = pal.accents[(colorIdx + rIdx) % pal.accents.length];
      // Outer dark separator rim per track
      scene.path(tg.spineD, {
        stroke: pal.ink,
        strokeWidth: w + Math.max(2.5, 4 * scale),
        lineCap: 'round',
        lineJoin: 'round',
      });
      scene.path(tg.spineD, {
        stroke: ringCol,
        strokeWidth: w,
        lineCap: 'round',
        lineJoin: 'round',
      });
    }
    return;
  }

  // =========================================================================
  // STYLE 4: BAUHAUS GEOMETRIC STENCIL BLOCKS
  // =========================================================================
  if (style === 'bauhaus') {
    const bh = buildBauhausGlyphPieces(ch, (gx, gy) => {
      const lx = (gx - 36) * scale;
      const ly = (gy - 50) * scale;
      return [cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR];
    });

    if (p.stickerBorder) {
      // Subtle architectural tile frame behind glyph
      const tileW = (bh.width + 18) * scale;
      const tileH = 118 * scale;
      const c1 = toWorld(36 - tileW / (2 * scale), 50 - tileH / (2 * scale));
      const c2 = toWorld(36 + tileW / (2 * scale), 50 - tileH / (2 * scale));
      const c3 = toWorld(36 + tileW / (2 * scale), 50 + tileH / (2 * scale));
      const c4 = toWorld(36 - tileW / (2 * scale), 50 + tileH / (2 * scale));
      scene.path(polyToPathD([c1, c2, c3, c4], true), {
        fill: pal.sticker,
        fillOpacity: 0.12,
        stroke: pal.ink,
        strokeWidth: Math.max(1.5, 2.5 * scale),
        strokeOpacity: 0.3,
      });
    }

    const slotCols = [primaryCol, secondaryCol, tertiaryCol];
    if (p.dropShadow) {
      const off = (p.shadowOffset ?? 8) * Math.max(0.6, scale * 0.65);
      for (const pc of bh.pieces) {
        scene.path(pc.d, {
          fill: pal.ink,
          fillOpacity: 0.28,
          transform: { translateX: off, translateY: off },
        });
      }
    }

    for (const pc of bh.pieces) {
      scene.path(pc.d, {
        fill: slotCols[pc.colorSlot % slotCols.length],
        stroke: pal.ink,
        strokeWidth: p.stickerBorder ? Math.max(1.5, 2.5 * scale) : 0,
        lineJoin: 'round',
      });
    }
    return;
  }

  // =========================================================================
  // STYLE 5: 2.5D POP EXTRUDED ARCADE TYPE
  // =========================================================================
  const plumpR = (p.weight ?? 13) * scale * 0.92;
  const tg = buildTransformedGlyph(ch, plumpR, toWorld);
  if (tg.silhouettePolygons.length === 0) return;

  const extAng = (p.extrudeAngle ?? 45) * DEG2RAD;
  const extDepth = (p.extrudeDepth ?? 28) * Math.max(0.55, scale * 0.85);
  const vx = Math.cos(extAng) * extDepth;
  const vy = Math.sin(extAng) * extDepth;
  const vLen = Math.max(0.001, Math.hypot(vx, vy));
  const ux = vx / vLen;
  const uy = vy / vLen;

  // Optional outer white sticker halo along extrusion
  if (p.stickerBorder) {
    const sw = (p.stickerWidth ?? 12) * scale * 0.85;
    const steps = Math.max(3, Math.ceil(vLen / 8));
    for (let s = steps; s >= 0; s--) {
      const frac = s / steps;
      scene.path(tg.spineD, {
        stroke: pal.sticker,
        strokeWidth: plumpR * 2 + sw * 2 + 4 * scale,
        lineCap: 'round',
        lineJoin: 'round',
        transform: s > 0 ? { translateX: vx * frac, translateY: vy * frac } : undefined,
      });
    }
  }

  // Back silhouette cap
  scene.path(tg.spineD, {
    stroke: pal.ink,
    strokeWidth: plumpR * 2 + 5 * scale,
    lineCap: 'round',
    lineJoin: 'round',
    transform: { translateX: vx, translateY: vy },
  });

  // Painter's algorithm side quads across all silhouette contours of this glyph
  interface Quad {
    d: string;
    depthKey: number;
    shade: number;
  }
  const quads: Quad[] = [];
  for (const poly of tg.silhouettePolygons) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const ex = p2[0] - p1[0];
      const ey = p2[1] - p1[1];
      const el = Math.hypot(ex, ey);
      if (el < 0.05) continue;
      const nx = ey / el;
      const ny = -ex / el;
      if (nx * ux + ny * uy <= -0.08) continue;
      const mx = (p1[0] + p2[0]) / 2;
      const my = (p1[1] + p2[1]) / 2;
      const light = clamp((nx * -0.65 + ny * -0.76 + 1) * 0.5, 0, 1);
      quads.push({
        d: polyToPathD([p1, p2, [p2[0] + vx, p2[1] + vy], [p1[0] + vx, p1[1] + vy]], true),
        depthKey: mx * ux + my * uy,
        shade: light,
      });
    }
  }

  quads.sort((a, b) => a.depthKey - b.depthKey);
  const darkSide = lerpColor(secondaryCol, pal.ink, 0.45);
  for (const q of quads) {
    const col = lerpColor(darkSide, secondaryCol, q.shade);
    scene.path(q.d, {
      fill: col,
      stroke: col,
      strokeWidth: 1,
      lineJoin: 'round',
    });
  }

  // Front face outline + fill
  scene.path(tg.spineD, {
    stroke: pal.ink,
    strokeWidth: plumpR * 2 + Math.max(3, 4.5 * scale),
    lineCap: 'round',
    lineJoin: 'round',
  });
  scene.path(tg.spineD, {
    stroke: primaryCol,
    strokeWidth: plumpR * 2,
    lineCap: 'round',
    lineJoin: 'round',
  });
}

function sin_sa(a: number): number {
  return Math.sin(a);
}

export const artTypeGenerator: GeneratorDefinition = {
  id: 'artType',
  name: '艺术花字',
  enName: 'artType',
  category: 'geometric',
  categoryLabel: '几何与阵列',
  description: '零外部字体依赖！纯前端实时合成 1-10 与 A-Z 糖果泡泡字、剪报拼贴字、70s 彩虹灯管字、包豪斯积木字与 2.5D 立体花字',
  interactionHint: '自由拼词模式下：上下拖动鼠标实时拉弯拱桥弧度，左右拖动实时调节字母咬合紧密度',
  customActions: [{ id: 'resetCurve', label: '复位鼠标弯字与间距' }],
  onAction(actionId) {
    if (actionId === 'resetCurve') {
      return { interactiveState: {} };
    }
    return {};
  },
  onRandomize(nextParams, _prev, rng) {
    // Favor expressive single/two-line titles 80% of the time during Randomize
    if (rng() < 0.8) {
      nextParams.mode = 'word';
    }
    return {
      params: nextParams,
      interactiveState: {},
    };
  },
  onCanvasInteract(ev, p, state) {
    if (p.mode !== 'word') return null;
    if (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging)) {
      return {
        ...state,
        dragBend: clamp((500 - ev.y) / 3.2, -120, 120),
        dragTrackDelta: clamp((ev.x - 500) / 1200, -0.25, 0.35),
      };
    }
    return null;
  },
  params: [
    {
      key: 'mode',
      label: '输出与图鉴模式',
      type: 'segmented',
      options: [
        { label: '自由拼词排版', value: 'word' },
        { label: '1-10 全套数字', value: 'digits10' },
        { label: 'A-Z 26字母表', value: 'azSheet' },
      ],
    },
    {
      key: 'text',
      label: '输入英文 / 数字 (空格或 / 可换行)',
      type: 'text',
      placeholder: '例如: CANDY 10 或 GOOD/LUCK',
      quickValues: [
        { label: 'CANDY 10', value: 'CANDY/10' },
        { label: 'KIRA ★', value: 'KIRA ★' },
        { label: 'RACING 01', value: 'RACING/01' },
        { label: 'SWEET', value: 'SWEET' },
        { label: 'LUCKY 7', value: 'LUCKY 7' },
        { label: 'HYPER', value: 'HYPER' },
        { label: 'TURBO 99', value: 'TURBO/99' },
        { label: 'ANGEL ♥', value: 'ANGEL ♥' },
        { label: 'Y2K ★', value: 'Y2K ★' },
      ],
      visibleWhen: (p) => p.mode === 'word',
    },
    {
      key: 'zeroPad',
      label: '序号补零 (01 ~ 10)',
      type: 'boolean',
      visibleWhen: (p) => p.mode === 'digits10',
    },
    {
      key: 'fontStyle',
      label: '字体审美风格',
      type: 'segmented',
      options: [
        { label: '糖果泡泡', value: 'candy' },
        { label: '剪报拼贴', value: 'ransom' },
        { label: '70s套管', value: 'inline70s' },
        { label: '包豪斯', value: 'bauhaus' },
        { label: '2.5D立体', value: 'pop3d' },
      ],
    },
    {
      key: 'spliceLayout',
      label: '拼接与弯曲轨迹',
      type: 'segmented',
      options: [
        { label: '咬合弹跳', value: 'overlap' },
        { label: '拱桥弯字', value: 'arch' },
        { label: '波浪起伏', value: 'wave' },
        { label: '斜向阶梯', value: 'stair' },
        { label: '端正对齐', value: 'straight' },
      ],
      visibleWhen: (p) => p.mode === 'word',
    },

    // Style-specific fine controls
    {
      key: 'candyPattern',
      label: '糖果内部花纹',
      type: 'segmented',
      options: [
        { label: '拐杖糖斜纹', value: 'stripes' },
        { label: '果冻双色浆', value: 'jelly' },
        { label: '缤纷糖豆点', value: 'dots' },
        { label: '纯色奶油', value: 'solid' },
      ],
      visibleWhen: (p) => p.fontStyle === 'candy',
    },
    {
      key: 'candyGloss',
      label: '果冻高光条与糖霜闪星',
      type: 'boolean',
      visibleWhen: (p) => p.fontStyle === 'candy',
    },
    {
      key: 'inlineRings',
      label: '彩虹套管层数',
      type: 'slider',
      min: 2,
      max: 5,
      step: 1,
      visibleWhen: (p) => p.fontStyle === 'inline70s',
    },
    {
      key: 'extrudeDepth',
      label: '立体挤压厚度',
      type: 'slider',
      min: 10,
      max: 64,
      step: 2,
      visibleWhen: (p) => p.fontStyle === 'pop3d',
    },
    {
      key: 'extrudeAngle',
      label: '立体挤压角度',
      type: 'slider',
      min: -180,
      max: 180,
      step: 5,
      unit: '°',
      visibleWhen: (p) => p.fontStyle === 'pop3d',
    },

    // Geometry & Splicing Sliders
    {
      key: 'weight',
      label: '笔画胖瘦饱满度',
      type: 'slider',
      min: 8,
      max: 18,
      step: 0.5,
      visibleWhen: (p) => p.fontStyle !== 'bauhaus',
    },
    { key: 'fontScale', label: '整体字号缩放', type: 'slider', min: 0.55, max: 1.55, step: 0.05 },
    {
      key: 'tracking',
      label: '字间距 / 咬合度 (负值互相叠压)',
      type: 'slider',
      min: -0.28,
      max: 0.45,
      step: 0.02,
      visibleWhen: (p) => p.mode === 'word',
    },
    {
      key: 'bendAmount',
      label: '弯曲弧度 / 弹跳幅度',
      type: 'slider',
      min: -100,
      max: 100,
      step: 4,
      visibleWhen: (p) => p.mode === 'word' && p.spliceLayout !== 'straight',
    },
    { key: 'tiltJitter', label: '字母俏皮歪斜度', type: 'slider', min: 0, max: 18, step: 1, unit: '°' },

    // Palette & Sticker Finishing
    {
      key: 'palette',
      label: '主题糖果 / 海报色盘',
      type: 'select',
      options: [
        { label: '缤纷软糖', value: 'candyPop' },
        { label: '草莓奶霜', value: 'strawberry' },
        { label: '70s迪斯科', value: 'disco70s' },
        { label: '包豪斯原色', value: 'bauhaus' },
        { label: '赛博霓虹', value: 'cyberAcid' },
        { label: '自定义角色应援色', value: 'custom' },
      ],
    },
    {
      key: 'customC1',
      label: '自定义主色 1',
      type: 'color',
      colorRole: 'primary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC2',
      label: '自定义辅色 2',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customC3',
      label: '自定义跳色 3',
      type: 'color',
      colorRole: 'accent',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customInk',
      label: '自定义深色勾边 / 阴影',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => p.palette === 'custom',
    },
    {
      key: 'customBg',
      label: '自定义底板色',
      type: 'color',
      colorRole: 'bg',
      visibleWhen: (p) => p.palette === 'custom' && p.showBg,
    },
    { key: 'stickerBorder', label: '外圈贴纸模切白边', type: 'boolean', randomTrueProb: 0.72 },
    {
      key: 'stickerWidth',
      label: '贴纸白边厚度',
      type: 'slider',
      min: 4,
      max: 24,
      step: 1,
      visibleWhen: (p) => p.stickerBorder && p.fontStyle !== 'bauhaus',
    },
    { key: 'dropShadow', label: '波普立体硬阴影', type: 'boolean' },
    { key: 'showBg', label: '包含主题背景底板', type: 'boolean', randomTrueProb: 0.25 },
    { key: 'seed', label: '配色与歪斜随机种子', type: 'seed' },
  ],
  defaultParams: {
    mode: 'word',
    text: 'CANDY/10',
    zeroPad: false,
    fontStyle: 'candy',
    spliceLayout: 'overlap',
    candyPattern: 'stripes',
    candyGloss: true,
    inlineRings: 4,
    extrudeDepth: 32,
    extrudeAngle: 45,
    weight: 15,
    fontScale: 1.05,
    tracking: -0.08,
    bendAmount: 36,
    tiltJitter: 7,
    palette: 'candyPop',
    customC1: '#ff4d79',
    customC2: '#38bdf8',
    customC3: '#facc15',
    customInk: '#2e1065',
    customBg: '#18181b',
    stickerBorder: true,
    stickerWidth: 12,
    dropShadow: true,
    showBg: false,
    seed: 777,
  },
  presets: [
    {
      name: '拐杖糖果泡泡字 CANDY 10',
      params: {
        mode: 'word',
        text: 'CANDY/10',
        fontStyle: 'candy',
        spliceLayout: 'overlap',
        candyPattern: 'stripes',
        candyGloss: true,
        weight: 15,
        fontScale: 1.08,
        tracking: -0.08,
        bendAmount: 36,
        tiltJitter: 7,
        palette: 'candyPop',
        stickerBorder: true,
        stickerWidth: 12,
        dropShadow: true,
        showBg: false,
        seed: 777,
      },
    },
    {
      name: '1-10 全套糖果数字贴纸包',
      params: {
        mode: 'digits10',
        zeroPad: false,
        fontStyle: 'candy',
        candyPattern: 'jelly',
        candyGloss: true,
        weight: 15.5,
        fontScale: 1.0,
        tiltJitter: 6,
        palette: 'candyPop',
        stickerBorder: true,
        stickerWidth: 11,
        dropShadow: true,
        showBg: false,
        seed: 1010,
      },
    },
    {
      name: '杂志剪报拼贴字 LUCKY 7',
      params: {
        mode: 'word',
        text: 'LUCKY/7 ★',
        fontStyle: 'ransom',
        spliceLayout: 'arch',
        weight: 13,
        fontScale: 0.95,
        tracking: 0.16,
        bendAmount: 44,
        tiltJitter: 10,
        palette: 'candyPop',
        stickerBorder: true,
        dropShadow: true,
        showBg: false,
        seed: 2026,
      },
    },
    {
      name: '70s 迪斯科彩虹套管拱桥字',
      params: {
        mode: 'word',
        text: 'SWEET',
        fontStyle: 'inline70s',
        spliceLayout: 'arch',
        inlineRings: 4,
        weight: 16,
        fontScale: 1.25,
        tracking: 0.08,
        bendAmount: 64,
        tiltJitter: 0,
        palette: 'disco70s',
        stickerBorder: false,
        dropShadow: true,
        showBg: false,
        seed: 1977,
      },
    },
    {
      name: 'A-Z 26字母包豪斯积木全表',
      params: {
        mode: 'azSheet',
        fontStyle: 'bauhaus',
        fontScale: 0.95,
        tiltJitter: 0,
        palette: 'bauhaus',
        stickerBorder: false,
        dropShadow: false,
        showBg: true,
        seed: 1919,
      },
    },
    {
      name: '2.5D 街机立体挤压数字 01-10',
      params: {
        mode: 'digits10',
        zeroPad: true,
        fontStyle: 'pop3d',
        extrudeDepth: 28,
        extrudeAngle: 45,
        weight: 13.5,
        fontScale: 0.92,
        tiltJitter: 4,
        palette: 'cyberAcid',
        stickerBorder: true,
        stickerWidth: 10,
        dropShadow: false,
        showBg: false,
        seed: 4096,
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const pal: ThemePalette =
      p.palette === 'custom'
        ? {
            bg: p.customBg || '#18181b',
            ink: p.customInk || '#2e1065',
            sticker: '#ffffff',
            accents: [
              p.customC1 || '#ff4d79',
              p.customC2 || '#38bdf8',
              p.customC3 || '#facc15',
              lerpColor(p.customC1 || '#ff4d79', p.customC2 || '#38bdf8', 0.5),
            ],
            stripeLight: '#ffffff',
          }
        : TYPE_PALETTES[p.palette] || TYPE_PALETTES.candyPop;
    if (p.showBg) {
      scene.backgroundColor = pal.bg;
    }

    const rng = createRng(p.seed ?? 777);
    const instances: PlacedCharInstance[] = [];

    // =========================================================================
    // MODE A: FREE WORD / MULTI-LINE TITLE COMPOSER
    // =========================================================================
    if (p.mode === 'word') {
      const rawText = String(p.text || 'CANDY').trim() || 'CANDY';
      const lines = rawText
        .split(/\s*\/\s*|\n+/)
        .map((l) => l.trim())
        .filter(Boolean);

      const effBend =
        ctx.interactiveState?.dragBend !== undefined
          ? ctx.interactiveState.dragBend
          : (p.bendAmount ?? 36);
      const effTracking =
        (p.tracking ?? 0) + (ctx.interactiveState?.dragTrackDelta ?? 0);

      const lineCount = Math.max(1, lines.length);
      const maxCharsInLine = Math.max(...lines.map((l) => l.length), 1);

      // Auto-fit base scale so long words never clip outside the 1000x1000 canvas!
      const autoScale = Math.min(
        2.2,
        780 / (maxCharsInLine * 82 * Math.max(0.72, 1 + effTracking)),
        680 / (lineCount * 165)
      );
      const scale = autoScale * (p.fontScale ?? 1);
      const lineSpacing = 158 * scale;
      const startY = 500 - ((lineCount - 1) * lineSpacing) / 2;

      let globalIdx = 0;
      lines.forEach((lineStr, lineIdx) => {
        const chars = Array.from(lineStr);
        const charWidths = chars.map((ch) => {
          if (p.fontStyle === 'bauhaus') {
            return ch === ' ' ? 36 : ch === 'M' || ch === 'W' ? 84 : ch === 'I' ? 60 : 72;
          }
          return getVectorGlyph(ch).width;
        });

        const padStep =
          p.fontStyle === 'ransom' ? 48 : p.fontStyle === 'candy' ? 28 : 22;
        const advances = charWidths.map((w) => (w + padStep) * scale * (1 + effTracking));
        const totalW =
          advances.reduce((acc, a) => acc + a, 0) -
          (advances.length > 0 ? advances[advances.length - 1] - charWidths[charWidths.length - 1] * scale : 0);

        let cursorX = 500 - totalW / 2;
        const baseLineY = startY + lineIdx * lineSpacing;

        chars.forEach((ch, cIdx) => {
          const charW = charWidths[cIdx] * scale;
          const baseCx = cursorX + charW / 2;
          cursorX += advances[cIdx];

          if (ch === ' ') return;

          const normT = chars.length <= 1 ? 0 : (cIdx / (chars.length - 1)) * 2 - 1; // -1 .. +1
          let dy = 0;
          let pathRot = 0;

          if (p.spliceLayout === 'arch') {
            // Parabolic arch: center rises by effBend, edges droop, tangent rotates smoothly!
            dy = (normT * normT - 0.45) * effBend * 1.4;
            pathRot = normT * effBend * 0.36;
          } else if (p.spliceLayout === 'wave') {
            dy = Math.sin(normT * Math.PI * 1.15) * effBend * 0.9;
            pathRot = Math.cos(normT * Math.PI * 1.15) * effBend * 0.25;
          } else if (p.spliceLayout === 'stair') {
            dy = normT * effBend * 0.95;
          } else if (p.spliceLayout === 'overlap') {
            // Bouncy alternating candy rhythm
            dy = (cIdx % 2 === 0 ? -1 : 1) * Math.abs(effBend) * 0.32;
            pathRot = (cIdx % 2 === 0 ? -1 : 1) * 4.5;
          }

          const jitterRot = ((rng() - 0.5) * 2) * (p.tiltJitter ?? 0);
          instances.push({
            id: `w-${lineIdx}-${cIdx}`,
            ch,
            cx: baseCx,
            cy: baseLineY + dy,
            scale,
            rotDeg: pathRot + jitterRot,
            colorIdx: globalIdx,
            cardKind: Math.floor(rng() * 6) + globalIdx,
          });
          globalIdx++;
        });
      });
    }

    // =========================================================================
    // MODE B: 1 - 10 FULL NUMBER STICKER / BADGE SHEET (5 cols x 2 rows)
    // =========================================================================
    else if (p.mode === 'digits10') {
      const cols = 5;
      const rows = 2;
      const marginX = 95;
      const marginY = 235;
      const cellW = (1000 - marginX * 2) / cols;
      const cellH = (1000 - marginY * 2) / (rows - 1 || 1);
      const baseScale = 1.05 * (p.fontScale ?? 1);

      for (let num = 1; num <= 10; num++) {
        const idx = num - 1;
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cellCx = marginX + (col + 0.5) * cellW;
        const cellCy = marginY + row * cellH;

        const label = p.zeroPad && num < 10 ? `0${num}` : String(num);
        const chars = Array.from(label);
        const jitter = ((rng() - 0.5) * 2) * (p.tiltJitter ?? 0);

        if (chars.length === 1) {
          instances.push({
            id: `d-${num}`,
            ch: chars[0],
            cx: cellCx,
            cy: cellCy,
            scale: baseScale,
            rotDeg: jitter,
            colorIdx: idx,
            cardKind: idx,
          });
        } else {
          // Two-digit spliced ligature pair (e.g. "10" or "01".."09")!
          const pairScale = baseScale * 0.78;
          const spread = p.fontStyle === 'ransom' ? 36 * pairScale : 31 * pairScale;
          instances.push({
            id: `d-${num}-a`,
            ch: chars[0],
            cx: cellCx - spread,
            cy: cellCy - 3 * pairScale,
            scale: pairScale,
            rotDeg: jitter - 4,
            colorIdx: idx,
            cardKind: idx,
          });
          instances.push({
            id: `d-${num}-b`,
            ch: chars[1],
            cx: cellCx + spread,
            cy: cellCy + 3 * pairScale,
            scale: pairScale,
            rotDeg: jitter + 4,
            colorIdx: idx + 1,
            cardKind: idx + 2,
          });
        }
      }
    }

    // =========================================================================
    // MODE C: A - Z 26 ALPHABET FULL SPECIMEN SHEET (6 cols x 5 rows)
    // =========================================================================
    else {
      const cols = 6;
      const rows = 5;
      const padX = 95;
      const padY = 115;
      const stepX = (1000 - padX * 2) / (cols - 1);
      const stepY = (1000 - padY * 2) / (rows - 1);
      const baseScale = 0.78 * (p.fontScale ?? 1);

      for (let i = 0; i < 26; i++) {
        const ch = String.fromCharCode(65 + i);
        const row = Math.floor(i / cols);
        const colInRow = i % cols;
        // Center the final row (Y, Z -> 2 letters) harmoniously!
        const itemsInThisRow = row === 4 ? 2 : cols;
        const rowStartX = 500 - ((itemsInThisRow - 1) * stepX) / 2;

        const cx = rowStartX + colInRow * stepX;
        const cy = padY + row * stepY;
        const jitter = ((rng() - 0.5) * 2) * (p.tiltJitter ?? 0);

        instances.push({
          id: `az-${ch}`,
          ch,
          cx,
          cy,
          scale: baseScale,
          rotDeg: jitter,
          colorIdx: i,
          cardKind: i,
        });
      }
    }

    for (const inst of instances) {
      renderSingleChar(scene, inst, p, pal);
    }

    return scene;
  },
};
