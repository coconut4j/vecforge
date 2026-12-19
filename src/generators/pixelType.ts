import { clamp, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';
import { setParamGroups } from './designControls';

/**
 * Hand-drawn 5x7 pixel font. Keeping the glyphs as data means every exported
 * letter is made from real vector rectangles and never depends on installed
 * fonts or SVG <text> rendering.
 */
export const GLYPHS_5X7: Record<string, string> = {
  A: '01110/10001/10001/11111/10001/10001/10001',
  B: '11110/10001/10001/11110/10001/10001/11110',
  C: '01110/10001/10000/10000/10000/10001/01110',
  D: '11110/10001/10001/10001/10001/10001/11110',
  E: '11111/10000/10000/11110/10000/10000/11111',
  F: '11111/10000/10000/11110/10000/10000/10000',
  G: '01110/10001/10000/10111/10001/10001/01111',
  H: '10001/10001/10001/11111/10001/10001/10001',
  I: '11111/00100/00100/00100/00100/00100/11111',
  J: '00111/00010/00010/00010/10010/10010/01100',
  K: '10001/10010/10100/11000/10100/10010/10001',
  L: '10000/10000/10000/10000/10000/10000/11111',
  M: '10001/11011/10101/10101/10001/10001/10001',
  N: '10001/11001/10101/10011/10001/10001/10001',
  O: '01110/10001/10001/10001/10001/10001/01110',
  P: '11110/10001/10001/11110/10000/10000/10000',
  Q: '01110/10001/10001/10001/10101/10010/01101',
  R: '11110/10001/10001/11110/10100/10010/10001',
  S: '01111/10000/10000/01110/00001/00001/11110',
  T: '11111/00100/00100/00100/00100/00100/00100',
  U: '10001/10001/10001/10001/10001/10001/01110',
  V: '10001/10001/10001/10001/10001/01010/00100',
  W: '10001/10001/10001/10101/10101/10101/01010',
  X: '10001/10001/01010/00100/01010/10001/10001',
  Y: '10001/10001/01010/00100/00100/00100/00100',
  Z: '11111/00001/00010/00100/01000/10000/11111',
  '0': '01110/10001/10011/10101/11001/10001/01110',
  '1': '00100/01100/00100/00100/00100/00100/01110',
  '2': '01110/10001/00001/00010/00100/01000/11111',
  '3': '11110/00001/00001/01110/00001/00001/11110',
  '4': '00010/00110/01010/10010/11111/00010/00010',
  '5': '11111/10000/11110/00001/00001/10001/01110',
  '6': '00110/01000/10000/11110/10001/10001/01110',
  '7': '11111/00001/00010/00100/01000/01000/01000',
  '8': '01110/10001/10001/01110/10001/10001/01110',
  '9': '01110/10001/10001/01111/00001/00010/01100',
  '!': '00100/00100/00100/00100/00100/00000/00100',
  '?': '01110/10001/00001/00010/00100/00000/00100',
  '.': '00000/00000/00000/00000/00000/00110/00110',
  ',': '00000/00000/00000/00000/00110/00110/01100',
  '-': '00000/00000/00000/11111/00000/00000/00000',
  '_': '00000/00000/00000/00000/00000/00000/11111',
  '+': '00000/00100/00100/11111/00100/00100/00000',
  '*': '00000/10101/01110/11111/01110/10101/00000',
  '/': '00001/00001/00010/00100/01000/10000/10000',
  ':': '00000/00110/00110/00000/00110/00110/00000',
  "'": '00100/00100/00000/00000/00000/00000/00000',
  '&': '01100/10010/10100/01000/10101/10010/01101',
  '<': '00010/00100/01000/10000/01000/00100/00010',
  '>': '01000/00100/00010/00001/00010/00100/01000',
};

function glyphFor(ch: string): string[] {
  const key = ch.toUpperCase();
  const raw = GLYPHS_5X7[key] ?? GLYPHS_5X7['?'];
  return raw.split('/');
}

function clampInt(v: any, min: number, max: number, fallback: number): number {
  const n = Number(v);
  return clamp(Number.isFinite(n) ? Math.round(n) : fallback, min, max);
}

function dilate(mask: Uint8Array, W: number, H: number, radius: number): Uint8Array {
  const out = new Uint8Array(W * H);
  if (radius <= 0) return mask.slice();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= H) continue;
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          if (nx >= 0 && nx < W) out[ny * W + nx] = 1;
        }
      }
    }
  }
  return out;
}

function erode(mask: Uint8Array, W: number, H: number, radius: number): Uint8Array {
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let solid = 1;
      for (let dy = -radius; dy <= radius && solid; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || !mask[ny * W + nx]) {
            solid = 0;
            break;
          }
        }
      }
      out[y * W + x] = solid;
    }
  }
  return out;
}

function rectPath(x: number, y: number, w: number, h: number): string {
  return `M ${fmt(x)} ${fmt(y)} H ${fmt(x + w)} V ${fmt(y + h)} H ${fmt(x)} Z`;
}

const EXTRUDE_DIRS: Record<string, [number, number]> = {
  br: [1, 1],
  bl: [-1, 1],
  right: [1, 0],
  left: [-1, 0],
};

export const pixelTypeGenerator: GeneratorDefinition = {
  id: 'pixelType',
  name: '像素立体字',
  enName: 'Pixel extruded type',
  category: 'tech',
  categoryLabel: '像素文字',
  description:
    '街机/痛车风像素字牌：内置 5×7 点阵字库，可输入英文、数字和常用符号，支持纯色/双色渐变/镂空字面、像素高光行、阶梯挤出投影、墨线描边与白边模切。全部由矢量方块构成，不依赖字体。',
  params: [
    {
      key: 'text',
      label: '像素文案（用 / 或换行分成多行）',
      type: 'text',
      quickValues: [
        { label: 'SPARK', value: 'SPARK' },
        { label: 'SPARKLE', value: 'SPARKLE' },
        { label: 'SUBARU / STI', value: 'SUBARU / STI' },
        { label: 'RISING / STAR', value: 'RISING / STAR' },
        { label: 'POP! / 2026', value: 'POP! / 2026' },
      ],
      description: '内置英文 A–Z、数字 0–9 和常用符号点阵字库；小写会自动转大写，中文会显示为问号方块。',
    },
    {
      key: 'faceStyle',
      label: '字面风格',
      type: 'segmented',
      options: [
        { label: '纯色', value: 'solid' },
        { label: '双色渐变行', value: 'duotone' },
        { label: '镂空描边', value: 'hollow' },
      ],
    },
    { key: 'pixelSize', label: '像素颗粒大小 (px)', type: 'slider', min: 6, max: 28, step: 1 },
    { key: 'letterSpacing', label: '字间距（格）', type: 'slider', min: 1, max: 4, step: 1 },
    { key: 'lineSpacing', label: '行间距（格）', type: 'slider', min: 1, max: 6, step: 1 },
    {
      key: 'highlightRows',
      label: '顶部高光行数（每字 7 行）',
      type: 'slider',
      min: 0,
      max: 3,
      step: 1,
      visibleWhen: (p) => p.faceStyle === 'duotone',
    },
    {
      key: 'shadeRows',
      label: '底部暗部行数（每字 7 行）',
      type: 'slider',
      min: 0,
      max: 3,
      step: 1,
      visibleWhen: (p) => p.faceStyle === 'duotone',
    },
    { key: 'extrudeDepth', label: '像素挤出投影层数（格）', type: 'slider', min: 0, max: 6, step: 1 },
    {
      key: 'extrudeDir',
      label: '挤出投影方向',
      type: 'segmented',
      options: [
        { label: '↘ 右下', value: 'br' },
        { label: '↙ 左下', value: 'bl' },
        { label: '→ 右', value: 'right' },
        { label: '← 左', value: 'left' },
      ],
      visibleWhen: (p) => (p.extrudeDepth ?? 1) > 0,
    },
    { key: 'outlineWidth', label: '深色墨线描边（格）', type: 'slider', min: 0, max: 2, step: 1 },
    { key: 'stickerBorder', label: '外圈白色贴纸边', type: 'boolean' },
    { key: 'tiltDeg', label: '整体旋转倾角', type: 'slider', min: -20, max: 20, step: 1, unit: '°' },
    { key: 'primaryColor', label: '字面主色', type: 'color', colorRole: 'primary' },
    {
      key: 'highlightColor',
      label: '顶部高光色',
      type: 'color',
      colorRole: 'highlight',
      visibleWhen: (p) => p.faceStyle === 'duotone',
    },
    {
      key: 'shadeColor',
      label: '底部暗部色',
      type: 'color',
      colorRole: 'secondary',
      visibleWhen: (p) => p.faceStyle === 'duotone',
    },
    {
      key: 'extrudeColor',
      label: '阶梯挤出投影色',
      type: 'color',
      colorRole: 'shadow',
      visibleWhen: (p) => (p.extrudeDepth ?? 1) > 0,
    },
    {
      key: 'outlineColor',
      label: '深色墨线描边色',
      type: 'color',
      colorRole: 'ink',
      visibleWhen: (p) => (p.outlineWidth ?? 1) > 0,
    },
    {
      key: 'borderColor',
      label: '外圈白边色',
      type: 'color',
      colorRole: 'sticker',
      visibleWhen: (p) => Boolean(p.stickerBorder),
    },
  ],
  defaultParams: {
    text: 'SPARK',
    faceStyle: 'duotone',
    pixelSize: 24,
    letterSpacing: 2,
    lineSpacing: 3,
    highlightRows: 1,
    shadeRows: 1,
    extrudeDepth: 1,
    extrudeDir: 'br',
    outlineWidth: 1,
    stickerBorder: true,
    tiltDeg: -5,
    primaryColor: '#e0f2fe',
    highlightColor: '#ffffff',
    shadeColor: '#7dd3fc',
    extrudeColor: '#2563eb',
    outlineColor: '#0b1230',
    borderColor: '#ffffff',
  },
  presets: [
    {
      name: '电光冰蓝 · 像素街机字',
      params: {},
    },
    {
      name: '粉黛霓虹 · 像素立体字牌',
      params: {
        text: 'POP!',
        pixelSize: 26,
        extrudeDepth: 1,
        extrudeDir: 'br',
        highlightRows: 1,
        shadeRows: 1,
        primaryColor: '#ffd1e8',
        highlightColor: '#ffffff',
        shadeColor: '#ff5fa2',
        extrudeColor: '#7c3aed',
        outlineColor: '#2e1065',
        borderColor: '#fff5fb',
        tiltDeg: -6,
      },
    },
    {
      name: '荧光酸橙 · 镂空像素字',
      params: {
        text: 'RISING / STAR',
        faceStyle: 'hollow',
        pixelSize: 17,
        extrudeDepth: 0,
        outlineWidth: 1,
        primaryColor: '#a3e635',
        outlineColor: '#052e16',
        borderColor: '#ffffff',
        tiltDeg: 0,
      },
    },
    {
      name: '红白机 · 霓虹编号 01',
      params: {
        text: '01',
        faceStyle: 'solid',
        pixelSize: 30,
        extrudeDepth: 1,
        extrudeDir: 'bl',
        primaryColor: '#f8fafc',
        extrudeColor: '#ef4444',
        outlineColor: '#450a0a',
        borderColor: '#ffffff',
        tiltDeg: 0,
      },
    },
    {
      name: '薄荷气泡 · 双行像素标语',
      params: {
        text: 'LEVEL / UP',
        faceStyle: 'duotone',
        pixelSize: 22,
        extrudeDepth: 1,
        extrudeDir: 'br',
        primaryColor: '#99f6e4',
        highlightColor: '#ffffff',
        shadeColor: '#2dd4bf',
        extrudeColor: '#0e7490',
        outlineColor: '#083344',
        borderColor: '#ecfeff',
        tiltDeg: -4,
      },
    },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const raw = String(p.text ?? 'SPARK').replace(/\r/g, '');
    const lines = raw
      .split(/[\/\n]/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) return scene;

    const gap = clampInt(p.letterSpacing, 1, 4, 2);
    const lineGap = clampInt(p.lineSpacing, 1, 6, 3);
    const faceStyle = p.faceStyle ?? 'duotone';
    const highlightRows = clampInt(p.highlightRows, 0, 3, 2);
    const shadeRows = clampInt(p.shadeRows, 0, 3, 2);
    const depth = clampInt(p.extrudeDepth, 0, 6, 1);
    const outlineWidth = clampInt(p.outlineWidth, 0, 2, 1);
    const borderOn = Boolean(p.stickerBorder);
    const [dirX, dirY] = EXTRUDE_DIRS[p.extrudeDir] ?? EXTRUDE_DIRS.br;
    const extX = dirX * depth;
    const extY = dirY * depth;
    const margin = outlineWidth + (borderOn ? 1 : 0) + 1;

    const parsedLines = lines.map((line) => {
      const chars = Array.from(line).map((ch) => ({ ch, rows: glyphFor(ch), space: ch === ' ' }));
      const width = chars.reduce((sum, item) => sum + (item.space ? 3 : 5), 0) + gap * Math.max(0, chars.length - 1);
      return { chars, width };
    });
    const maxCols = Math.max(...parsedLines.map((line) => line.width));
    const totalRows = lines.length * 7 + (lines.length - 1) * lineGap;
    const padLeft = Math.max(0, -extX) + margin;
    const padRight = Math.max(0, extX) + margin;
    const padTop = Math.max(0, -extY) + margin;
    const padBottom = Math.max(0, extY) + margin;
    const W = maxCols + padLeft + padRight;
    const H = totalRows + padTop + padBottom;

    const faceMask = new Uint8Array(W * H);
    const faceColors = new Uint8Array(W * H);
    let rowStart = padTop;
    for (const line of parsedLines) {
      let colStart = padLeft + Math.floor((maxCols - line.width) / 2);
      for (const item of line.chars) {
        if (item.space) {
          colStart += 3 + gap;
          continue;
        }
        for (let ry = 0; ry < 7; ry++) {
          const row = item.rows[ry] || '';
          for (let rx = 0; rx < 5; rx++) {
            if (row[rx] !== '1') continue;
            const x = colStart + rx;
            const y = rowStart + ry;
            faceMask[y * W + x] = 1;
            // 4 = primary, 5 = highlight, 6 = shade
            let code = 4;
            if (faceStyle === 'duotone') {
              if (ry < highlightRows) code = 5;
              else if (ry >= 7 - shadeRows) code = 6;
            }
            faceColors[y * W + x] = code;
          }
        }
        colStart += 5 + gap;
      }
      rowStart += 7 + lineGap;
    }

    let drawMask = faceMask;
    if (faceStyle === 'hollow') {
      const inner = erode(faceMask, W, H, 1);
      drawMask = new Uint8Array(W * H);
      for (let i = 0; i < W * H; i++) drawMask[i] = faceMask[i] && !inner[i] ? 1 : 0;
    }

    const extrude = new Uint8Array(W * H);
    for (let k = 1; k <= depth; k++) {
      const dx = dirX * k;
      const dy = dirY * k;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (!faceMask[y * W + x]) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < W && ny >= 0 && ny < H) extrude[ny * W + nx] = 1;
        }
      }
    }
    const silhouette = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) silhouette[i] = faceMask[i] || extrude[i] ? 1 : 0;

    // 1 = outer border, 2 = ink outline, 3 = extrusion, 4/5/6 = face colours.
    const codes = new Uint8Array(W * H);
    if (borderOn) {
      const border = dilate(silhouette, W, H, outlineWidth + 1);
      for (let i = 0; i < W * H; i++) if (border[i]) codes[i] = 1;
    }
    if (outlineWidth > 0) {
      // Outline the letter faces themselves so the extrusion stays outside the
      // ink line and adjacent glyphs never fuse into one dark blob.
      const ink = dilate(faceMask, W, H, outlineWidth);
      for (let i = 0; i < W * H; i++) if (ink[i]) codes[i] = 2;
    }
    for (let i = 0; i < W * H; i++) if (extrude[i]) codes[i] = 3;
    for (let i = 0; i < W * H; i++) if (drawMask[i]) codes[i] = faceColors[i] || 4;

    // Fit large/multi-line lettering into the 1000x1000 artboard.
    const cell = Math.max(3, Math.min(clampInt(p.pixelSize, 6, 28, 18), Math.floor(940 / Math.max(W, H))));
    const spanW = W * cell;
    const spanH = H * cell;
    const ox = (1000 - spanW) / 2;
    const oy = (1000 - spanH) / 2;
    const tilt = Number(p.tiltDeg ?? -5);
    const transform = tilt ? { rotateDeg: tilt, rotateCx: 500, rotateCy: 500 } : undefined;
    const palette: Record<number, string | undefined> = {
      1: p.borderColor || '#ffffff',
      2: p.outlineColor || '#1e3a8a',
      3: p.extrudeColor || '#8fa3c8',
      4: p.primaryColor || '#ffe9a8',
      5: p.highlightColor || '#fffbe6',
      6: p.shadeColor || '#e9b45b',
    };

    for (const code of [1, 2, 3, 4, 5, 6]) {
      const color = palette[code];
      if (!color) continue;
      let d = '';
      for (let y = 0; y < H; y++) {
        let x = 0;
        while (x < W) {
          if (codes[y * W + x] !== code) {
            x++;
            continue;
          }
          const start = x;
          while (x < W && codes[y * W + x] === code) x++;
          d += `${rectPath(ox + start * cell, oy + y * cell, (x - start) * cell, cell)} `;
        }
      }
      if (d.trim()) scene.path(d, { fill: color, transform });
    }
    return scene;
  },
};

setParamGroups(pixelTypeGenerator, {
  text: '文案排版',
  pixelSize: '文案排版',
  letterSpacing: '文案排版',
  lineSpacing: '文案排版',
  tiltDeg: '文案排版',
  faceStyle: '字面风格',
  highlightRows: '字面风格',
  shadeRows: '字面风格',
  extrudeDepth: '立体描边',
  extrudeDir: '立体描边',
  outlineWidth: '立体描边',
  stickerBorder: '立体描边',
  primaryColor: '配色',
  highlightColor: '配色',
  shadeColor: '配色',
  extrudeColor: '配色',
  outlineColor: '配色',
  borderColor: '配色',
});
