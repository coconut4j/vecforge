import { clamp, createRng, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

function chamferRectPath(
  x: number,
  y: number,
  w: number,
  h: number,
  cutTL: number,
  cutTR: number,
  cutBR: number,
  cutBL: number
): string {
  return [
    `M ${fmt(x + cutTL)} ${fmt(y)}`,
    `L ${fmt(x + w - cutTR)} ${fmt(y)}`,
    cutTR > 0 ? `L ${fmt(x + w)} ${fmt(y + cutTR)}` : '',
    `L ${fmt(x + w)} ${fmt(y + h - cutBR)}`,
    cutBR > 0 ? `L ${fmt(x + w - cutBR)} ${fmt(y + h)}` : '',
    `L ${fmt(x + cutBL)} ${fmt(y + h)}`,
    cutBL > 0 ? `L ${fmt(x)} ${fmt(y + h - cutBL)}` : '',
    `L ${fmt(x)} ${fmt(y + cutTL)}`,
    'Z',
  ]
    .filter(Boolean)
    .join(' ');
}

function drawProceduralBarcode(
  scene: SceneBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  seed: number,
  vertical = false
) {
  const rng = createRng(seed + 404);
  const dParts: string[] = [];
  if (!vertical) {
    let cur = x;
    const end = x + w;
    // Guard bars at start & end
    while (cur < end - 3) {
      const barW = [1.8, 3.2, 5.2, 7.2][Math.floor(rng() * 4)];
      const gapW = [2.0, 3.4, 5.0][Math.floor(rng() * 3)];
      if (cur + barW > end) break;
      dParts.push(
        `M ${fmt(cur)} ${fmt(y)} H ${fmt(cur + barW)} V ${fmt(y + h)} H ${fmt(cur)} Z`
      );
      cur += barW + gapW;
    }
  } else {
    let cur = y;
    const end = y + h;
    while (cur < end - 3) {
      const barH = [1.8, 3.2, 5.2, 7.0][Math.floor(rng() * 4)];
      const gapH = [2.0, 3.4, 4.8][Math.floor(rng() * 3)];
      if (cur + barH > end) break;
      dParts.push(
        `M ${fmt(x)} ${fmt(cur)} H ${fmt(x + w)} V ${fmt(cur + barH)} H ${fmt(x)} Z`
      );
      cur += barH + gapH;
    }
  }
  if (dParts.length > 0) {
    scene.path(dParts.join(' '), { fill: color });
  }
}

function drawHazardZone(
  scene: SceneBuilder,
  clipId: string,
  x: number,
  y: number,
  w: number,
  h: number,
  bgColor: string,
  stripeColor: string,
  pitch = 22
) {
  const zoneD = `M ${fmt(x)} ${fmt(y)} H ${fmt(x + w)} V ${fmt(y + h)} H ${fmt(x)} Z`;
  scene.addClipPath(clipId, zoneD);
  scene.path(zoneD, { fill: bgColor });

  const stripes: string[] = [];
  const barW = pitch * 0.48;
  for (let sx = x - h - pitch; sx < x + w + h + pitch; sx += pitch) {
    stripes.push(
      `M ${fmt(sx)} ${fmt(y + h)} L ${fmt(sx + h)} ${fmt(y)} L ${fmt(sx + h + barW)} ${fmt(y)} L ${fmt(sx + barW)} ${fmt(y + h)} Z`
    );
  }
  if (stripes.length > 0) {
    scene.path(stripes.join(' '), {
      fill: stripeColor,
      clipId,
    });
  }
}

function drawCrosshairReticle(
  scene: SceneBuilder,
  cx: number,
  cy: number,
  r: number,
  color: string
) {
  scene.circle(cx, cy, r, {
    stroke: color,
    strokeWidth: 2,
  });
  scene.circle(cx, cy, r * 0.35, {
    fill: color,
  });
  const ext = r * 1.42;
  const gap = r * 0.58;
  scene.path(
    [
      `M ${fmt(cx - ext)} ${fmt(cy)} H ${fmt(cx - gap)}`,
      `M ${fmt(cx + gap)} ${fmt(cy)} H ${fmt(cx + ext)}`,
      `M ${fmt(cx)} ${fmt(cy - ext)} V ${fmt(cy - gap)}`,
      `M ${fmt(cx)} ${fmt(cy + gap)} V ${fmt(cy + ext)}`,
    ].join(' '),
    {
      stroke: color,
      strokeWidth: 2,
      lineCap: 'round',
    }
  );
}

export const tacticalLabelGenerator: GeneratorDefinition = {
  id: 'tacticalLabel',
  name: '复合机能铭牌',
  enName: 'tacticalLabel',
  category: 'tech',
  categoryLabel: '机能与科技',
  description:
    '瑞士网格参数化多分区自动排版——一键组合巨型编号、矢量条形码、斜向警戒条、准星靶标与微缩规格表，直出痛车角标与谷子背卡贴纸',
  params: [
    {
      key: 'layoutMode',
      label: '铭牌瑞士网格版式',
      type: 'segmented',
      options: [
        { label: '横版装甲铭牌', value: 'horizSpec' },
        { label: '竖版机能票根', value: 'vertTicket' },
        { label: '切角战术封条', value: 'chamferSeal' },
      ],
    },
    {
      key: 'indexCode',
      label: '主视觉编号',
      type: 'text',
      quickValues: [
        { label: '007', value: '007' },
        { label: '01', value: '01' },
        { label: 'S+', value: 'S+' },
        { label: 'EX', value: 'EX' },
        { label: '99', value: '99' },
      ],
    },
    {
      key: 'headline',
      label: '主代号标题',
      type: 'text',
      quickValues: [
        { label: 'LATERANO // EXUSIAI', value: 'LATERANO // EXUSIAI' },
        { label: 'PENGUIN LOGISTICS', value: 'PENGUIN LOGISTICS' },
        { label: 'TACTICAL OVERDRIVE', value: 'TACTICAL OVERDRIVE' },
        { label: '东风奕派 // SPEC-R', value: '东风奕派 // SPEC-R' },
      ],
    },
    {
      key: 'specLine1',
      label: '规格栏字段 A',
      type: 'text',
      skipRandomize: true,
    },
    {
      key: 'specLine2',
      label: '规格栏字段 B',
      type: 'text',
      skipRandomize: true,
    },
    { key: 'cardScale', label: '铭牌整体尺寸', type: 'slider', min: 60, max: 125, step: 5, unit: '%' },
    { key: 'chamferSize', label: '装甲切角幅度', type: 'slider', min: 0, max: 48, step: 4 },
    { key: 'rotateDeg', label: '贴纸微倾角', type: 'slider', min: -30, max: 30, step: 1, unit: '°' },
    { key: 'showHazard', label: '嵌入斜向警戒条分区', type: 'boolean', randomTrueProb: 0.85 },
    { key: 'showBarcode', label: '嵌入矢量条码分区', type: 'boolean', randomTrueProb: 0.9 },
    { key: 'dieCutBacking', label: '外围白边模切贴纸底', type: 'boolean', randomTrueProb: 0.72 },
    { key: 'punchHole', label: '吊牌穿绳铆钉孔', type: 'boolean', randomTrueProb: 0.55 },
    { key: 'primaryColor', label: '主强调色 (编号区/警示)', type: 'color', colorRole: 'primary' },
    { key: 'cardBgColor', label: '铭牌底板色', type: 'color', colorRole: 'bg' },
    { key: 'inkColor', label: '网格框线与文字墨色', type: 'color', colorRole: 'ink' },
    { key: 'accentColor', label: '准星与高光点缀色', type: 'color', colorRole: 'accent' },
    { key: 'stickerColor', label: '外围模切贴纸边色', type: 'color', colorRole: 'sticker' },
    { key: 'seed', label: '条码序列随机种子', type: 'seed' },
  ],
  defaultParams: {
    layoutMode: 'horizSpec',
    indexCode: '007',
    headline: 'LATERANO // EXUSIAI',
    specLine1: 'CLASS: ANGELIC VANGUARD',
    specLine2: 'SERIAL: PL-2026-HEAVENLY',
    cardScale: 95,
    chamferSize: 24,
    rotateDeg: 0,
    showHazard: true,
    showBarcode: true,
    dieCutBacking: true,
    punchHole: false,
    primaryColor: '#ea580c',
    cardBgColor: '#18181b',
    inkColor: '#fafafa',
    accentColor: '#facc15',
    stickerColor: '#ffffff',
    seed: 707,
  },
  presets: [
    {
      name: '拉特兰黑橙战术装甲角标 (007)',
      params: {
        layoutMode: 'horizSpec',
        indexCode: '007',
        headline: 'LATERANO // EXUSIAI',
        specLine1: 'CLASS: ANGELIC VANGUARD',
        specLine2: 'SERIAL: PL-2026-HEAVENLY',
        cardScale: 95,
        chamferSize: 24,
        rotateDeg: 0,
        showHazard: true,
        showBarcode: true,
        dieCutBacking: true,
        punchHole: false,
        primaryColor: '#ea580c',
        cardBgColor: '#18181b',
        inkColor: '#fafafa',
        accentColor: '#facc15',
        stickerColor: '#ffffff',
      },
    },
    {
      name: '竖版白底谷子机能吊牌票根',
      params: {
        layoutMode: 'vertTicket',
        indexCode: '01',
        headline: 'PENGUIN LOGISTICS',
        specLine1: 'SECTOR // EMPEROR VIP',
        specLine2: 'AUTH // VERIFIED PASS',
        cardScale: 95,
        chamferSize: 20,
        rotateDeg: -4,
        showHazard: true,
        showBarcode: true,
        dieCutBacking: true,
        punchHole: true,
        primaryColor: '#2563eb',
        cardBgColor: '#f8fafc',
        inkColor: '#0f172a',
        accentColor: '#f43f5e',
        stickerColor: '#0f172a',
      },
    },
    {
      name: '高危黄黑切角引擎舱封条',
      params: {
        layoutMode: 'chamferSeal',
        indexCode: 'EX',
        headline: 'CAUTION // OVERDRIVE',
        specLine1: 'TEMP: MAX 980K · NITRO',
        specLine2: 'DO NOT REMOVE SEAL',
        cardScale: 100,
        chamferSize: 32,
        rotateDeg: 0,
        showHazard: true,
        showBarcode: true,
        dieCutBacking: false,
        punchHole: false,
        primaryColor: '#facc15',
        cardBgColor: '#09090b',
        inkColor: '#facc15',
        accentColor: '#ef4444',
        stickerColor: '#ffffff',
      },
    },
  ],
  onRandomize(nextParams, _rawState, rng) {
    const codes = ['01', '02', '07', '007', '99', 'EX', 'S+'];
    nextParams.indexCode = codes[Math.floor(rng() * codes.length)];
    nextParams.rotateDeg = rng() < 0.55 ? 0 : Math.round((rng() - 0.5) * 14);
    // Guarantee readable high contrast between cardBgColor & inkColor!
    if (nextParams.cardBgColor === nextParams.inkColor) {
      nextParams.inkColor = '#ffffff';
    }
    return { params: nextParams };
  },
  buildScene(p, ctx) {
    const W = ctx.canvasWidth ?? 1000;
    const H = ctx.canvasHeight ?? 1000;
    const cx = W / 2;
    const cy = H / 2;

    // Build in centered 1000x1000 local coordinate space, then group-transform via reframe + rotation
    const scene = new SceneBuilder(W, H);
    const scale = (p.cardScale ?? 95) / 100;
    const cut = p.chamferSize ?? 24;
    const ink = p.inkColor || '#fafafa';
    const pri = p.primaryColor || '#ea580c';
    const acc = p.accentColor || '#facc15';
    const bg = p.cardBgColor || '#18181b';
    const seed = p.seed ?? 707;

    const isVert = p.layoutMode === 'vertTicket';
    const isSeal = p.layoutMode === 'chamferSeal';

    const cardW = (isVert ? 430 : isSeal ? 780 : 720) * scale;
    const cardH = (isVert ? 690 : isSeal ? 250 : 340) * scale;
    const x0 = cx - cardW / 2;
    const y0 = cy - cardH / 2;

    // Note: for crisp axis-aligned clipping + rotation, we build inside unrotated coords if rotateDeg===0
    // or apply clean scene-level framing
    const pad = 16 * scale;

    // 1. Optional Outer Die-Cut Sticker Backing
    if (p.dieCutBacking) {
      const outPad = 14 * scale;
      const outerD = chamferRectPath(
        x0 - outPad,
        y0 - outPad,
        cardW + outPad * 2,
        cardH + outPad * 2,
        cut + 6,
        8,
        cut + 6,
        8
      );
      scene.path(outerD, {
        fill: p.stickerColor || '#ffffff',
        stroke: ink,
        strokeWidth: 2.5,
      });
    }

    // 2. Main Card Chassis
    const mainD = chamferRectPath(x0, y0, cardW, cardH, cut, 4, cut, 4);
    scene.path(mainD, {
      fill: bg,
      stroke: ink,
      strokeWidth: 3.2,
    });

    if (!isVert) {
      // Horizontal Swiss-Grid Spec Card / Chamfer Seal!
      const leftBoxW = cardW * 0.28;
      const innerX = x0 + pad;
      const innerY = y0 + pad;
      const innerW = cardW - pad * 2;
      const innerH = cardH - pad * 2;

      // Zone A: Left Primary Index Block
      const idxBlockD = chamferRectPath(
        innerX,
        innerY,
        leftBoxW,
        innerH,
        Math.max(0, cut - 8),
        0,
        0,
        0
      );
      scene.path(idxBlockD, { fill: pri });

      const codeStr = String(p.indexCode || '007').slice(0, 4);
      const codeFontSize = Math.round(
        Math.min(innerH * 0.52, (leftBoxW * 1.32) / Math.max(1.6, codeStr.length))
      );
      scene.text(
        {
          content: codeStr,
          x: innerX + leftBoxW * 0.5,
          y: innerY + innerH * 0.44,
          fontSize: codeFontSize,
          fontWeight: 900,
          italic: true,
          letterSpacing: -1,
          anchor: 'middle',
        },
        { fill: bg }
      );

      // Reticle + tiny UNIT tag at bottom of left block
      drawCrosshairReticle(
        scene,
        innerX + leftBoxW * 0.24,
        innerY + innerH * 0.82,
        11 * scale,
        bg
      );
      scene.text(
        {
          content: `UNIT // ${seed % 99}`,
          x: innerX + leftBoxW * 0.42,
          y: innerY + innerH * 0.83,
          fontSize: Math.max(11, Math.round(13 * scale)),
          fontWeight: 800,
          anchor: 'start',
        },
        { fill: bg }
      );

      // Right Column Partitioning
      const rightX = innerX + leftBoxW + pad;
      const rightW = innerW - leftBoxW - pad;

      // Top Hazard Bar (if enabled)
      let curY = innerY;
      if (p.showHazard) {
        const hazH = Math.round(24 * scale);
        drawHazardZone(scene, 'tac-haz-horiz', rightX, curY, rightW, hazH, bg, acc, 22 * scale);
        scene.rect(rightX, curY, rightW, hazH, 0, {
          stroke: ink,
          strokeWidth: 2,
        });
        curY += hazH + 12 * scale;
      }

      // Headline Zone
      const headFontSize = Math.max(16, Math.round((isSeal ? 28 : 32) * scale));
      const maxHeadChars = Math.max(8, Math.floor(rightW / (headFontSize * 0.62)));
      const headText = String(p.headline || 'LATERANO // EXUSIAI').slice(0, maxHeadChars);
      scene.text(
        {
          content: headText,
          x: rightX + 4,
          y: curY + headFontSize * 0.58,
          fontSize: headFontSize,
          fontWeight: 900,
          italic: true,
          letterSpacing: 1.5,
          anchor: 'start',
        },
        { fill: ink }
      );
      curY += headFontSize * 1.25 + 6 * scale;

      // Divider rule
      scene.line(rightX, curY, rightX + rightW, curY, {
        stroke: ink,
        strokeWidth: 2,
        strokeOpacity: 0.75,
      });
      curY += 10 * scale;

      // Micro-Spec Table Rows (only when tall enough in horizSpec or single row in chamferSeal)
      const specFontSize = Math.max(11, Math.round(14 * scale));
      if (!isSeal) {
        scene.text(
          {
            content: String(p.specLine1 || 'CLASS: VANGUARD').slice(0, 34),
            x: rightX + 4,
            y: curY + specFontSize * 0.55,
            fontSize: specFontSize,
            fontWeight: 700,
            letterSpacing: 1.2,
            anchor: 'start',
          },
          { fill: acc }
        );
        curY += specFontSize * 1.55;

        scene.text(
          {
            content: String(p.specLine2 || 'SERIAL: 2026-007').slice(0, 34),
            x: rightX + 4,
            y: curY + specFontSize * 0.55,
            fontSize: specFontSize,
            fontWeight: 700,
            letterSpacing: 1.2,
            anchor: 'start',
          },
          { fill: ink, fillOpacity: 0.85 }
        );
        curY += specFontSize * 1.65;
      } else {
        scene.text(
          {
            content: String(p.specLine1 || 'CAUTION // HIGH OUTPUT').slice(0, 36),
            x: rightX + 4,
            y: curY + specFontSize * 0.55,
            fontSize: specFontSize,
            fontWeight: 800,
            letterSpacing: 1.5,
            anchor: 'start',
          },
          { fill: acc }
        );
        curY += specFontSize * 1.55;
      }

      // Bottom Barcode Strip + Corner Registration Marks
      const remainH = innerY + innerH - curY;
      if (p.showBarcode && remainH >= 18) {
        const barH = Math.min(remainH - 4, 44 * scale);
        drawProceduralBarcode(
          scene,
          rightX,
          innerY + innerH - barH,
          rightW * 0.74,
          barH,
          ink,
          seed,
          false
        );
        // Right-bottom boxed badge
        const stampW = rightW * 0.22;
        scene.rect(rightX + rightW - stampW, innerY + innerH - barH, stampW, barH, 3, {
          fill: acc,
        });
        scene.text(
          {
            content: 'PASS',
            x: rightX + rightW - stampW * 0.5,
            y: innerY + innerH - barH * 0.5,
            fontSize: Math.max(11, Math.round(15 * scale)),
            fontWeight: 900,
            anchor: 'middle',
          },
          { fill: '#09090b' }
        );
      }
    } else {
      // Vertical Ticket / Lanyard Pass Layout (`vertTicket`)!
      const innerX = x0 + pad;
      const innerY = y0 + pad;
      const innerW = cardW - pad * 2;
      const innerH = cardH - pad * 2;
      let curY = innerY;

      // Optional Punch Hole at top center
      if (p.punchHole) {
        scene.circle(cx, curY + 14 * scale, 11 * scale, {
          fill: p.stickerColor || '#09090b',
          stroke: ink,
          strokeWidth: 3,
        });
        curY += 36 * scale;
      }

      // Header Primary Banner
      const headBoxH = 150 * scale;
      scene.rect(innerX, curY, innerW, headBoxH, 6, {
        fill: pri,
        stroke: ink,
        strokeWidth: 2.2,
      });

      const codeStr = String(p.indexCode || '01').slice(0, 4);
      scene.text(
        {
          content: codeStr,
          x: innerX + 22 * scale,
          y: curY + headBoxH * 0.52,
          fontSize: Math.round(86 * scale),
          fontWeight: 900,
          italic: true,
          anchor: 'start',
        },
        { fill: bg }
      );
      drawCrosshairReticle(
        scene,
        innerX + innerW - 44 * scale,
        curY + headBoxH * 0.5,
        22 * scale,
        bg
      );
      curY += headBoxH + 14 * scale;

      // Hazard Stripe Band
      if (p.showHazard) {
        const hazH = 26 * scale;
        drawHazardZone(scene, 'tac-haz-vert', innerX, curY, innerW, hazH, bg, acc, 20 * scale);
        scene.rect(innerX, curY, innerW, hazH, 0, { stroke: ink, strokeWidth: 2 });
        curY += hazH + 16 * scale;
      }

      // Headline & Spec Grid
      const headSize = Math.round(28 * scale);
      scene.text(
        {
          content: String(p.headline || 'PENGUIN LOGISTICS').slice(0, 22),
          x: innerX + 4,
          y: curY + headSize * 0.5,
          fontSize: headSize,
          fontWeight: 900,
          letterSpacing: 1,
          anchor: 'start',
        },
        { fill: ink }
      );
      curY += headSize + 14 * scale;

      // Ticket Perforation Notch Line!
      scene.line(x0, curY, x0 + cardW, curY, {
        stroke: ink,
        strokeWidth: 2,
        dashArray: [8, 6],
      });
      curY += 18 * scale;

      // Two structured spec boxes
      const cellH = 44 * scale;
      [p.specLine1 || 'SECTOR // VIP', p.specLine2 || 'AUTH // VERIFIED'].forEach(
        (txt, rIdx) => {
          scene.rect(innerX, curY, innerW, cellH, 4, {
            stroke: ink,
            strokeWidth: 1.8,
          });
          scene.text(
            {
              content: String(txt).slice(0, 28),
              x: innerX + 12 * scale,
              y: curY + cellH * 0.52,
              fontSize: Math.round(14 * scale),
              fontWeight: 800,
              letterSpacing: 1.2,
              anchor: 'start',
            },
            { fill: rIdx === 0 ? pri : ink }
          );
          curY += cellH + 10 * scale;
        }
      );

      // Bottom Tall Barcode
      const remH = innerY + innerH - curY;
      if (p.showBarcode && remH >= 32) {
        const barH = Math.min(remH - 22 * scale, 92 * scale);
        drawProceduralBarcode(scene, innerX, curY + 4, innerW, barH, ink, seed, false);
        scene.text(
          {
            content: `* ${seed}-RAHOO-SPEC-${codeStr} *`,
            x: cx,
            y: innerY + innerH - 6 * scale,
            fontSize: Math.max(10, Math.round(12 * scale)),
            fontWeight: 700,
            letterSpacing: 3,
            anchor: 'middle',
          },
          { fill: ink, fillOpacity: 0.75 }
        );
      }
    }

    return scene;
  },
};
