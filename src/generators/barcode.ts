import { createRng, lerpColor } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const barcodeGenerator: GeneratorDefinition = {
  id: 'barcode',
  name: '条形码',
  enName: 'barcode',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: '集成标准条形码、上下对称/LED点阵音频频谱线与精密三级尺规刻度',
  params: [
    {
      key: 'mode',
      label: '生成器子模式',
      type: 'segmented',
      options: [
        { label: '条形码', value: 'barcode' },
        { label: '频谱线', value: 'spectrum' },
        { label: '尺规刻度', value: 'ruler' },
      ],
    },
    // Barcode params
    {
      key: 'content',
      label: '条形码内容',
      type: 'text',
      placeholder: '输入英文字符或数字',
      visibleWhen: (p) => p.mode === 'barcode',
    },
    {
      key: 'barcodeHeight',
      label: '条形码高度',
      type: 'slider',
      min: 60,
      max: 520,
      step: 4,
      visibleWhen: (p) => p.mode === 'barcode',
    },
    {
      key: 'barcodeWidth',
      label: '条形码总宽',
      type: 'slider',
      min: 240,
      max: 880,
      step: 10,
      visibleWhen: (p) => p.mode === 'barcode',
    },
    {
      key: 'guardBars',
      label: '延长首尾护栏线',
      type: 'boolean',
      visibleWhen: (p) => p.mode === 'barcode',
    },

    // Spectrum params
    {
      key: 'alignMode',
      label: '排列模式',
      type: 'segmented',
      options: [
        { label: '上下对称', value: 'center' },
        { label: '底部向上', value: 'bottom' },
      ],
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'lineCount',
      label: '线数量',
      type: 'slider',
      min: 12,
      max: 96,
      step: 1,
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'barWidth',
      label: '条宽',
      type: 'slider',
      min: 2,
      max: 24,
      step: 1,
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'barGap',
      label: '间距',
      type: 'slider',
      min: 2,
      max: 24,
      step: 1,
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'minHeight',
      label: '最低高度',
      type: 'slider',
      min: 10,
      max: 200,
      step: 2,
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'maxHeight',
      label: '最高高度',
      type: 'slider',
      min: 80,
      max: 560,
      step: 4,
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'dotMatrix',
      label: 'LED 点阵化分割',
      type: 'boolean',
      visibleWhen: (p) => p.mode === 'spectrum',
    },
    {
      key: 'dotHeight',
      label: '点阵块高度',
      type: 'slider',
      min: 3,
      max: 24,
      step: 1,
      visibleWhen: (p) => p.mode === 'spectrum' && p.dotMatrix,
    },
    {
      key: 'dotGap',
      label: '点阵垂直间距',
      type: 'slider',
      min: 2,
      max: 16,
      step: 1,
      visibleWhen: (p) => p.mode === 'spectrum' && p.dotMatrix,
    },
    {
      key: 'seed',
      label: '频谱随机种子',
      type: 'seed',
      visibleWhen: (p) => p.mode === 'spectrum',
    },

    // Ruler params
    {
      key: 'rulerLen',
      label: '尺长',
      type: 'slider',
      min: 240,
      max: 880,
      step: 10,
      visibleWhen: (p) => p.mode === 'ruler',
    },
    {
      key: 'tickSpacing',
      label: '刻度间距',
      type: 'slider',
      min: 5,
      max: 30,
      step: 1,
      visibleWhen: (p) => p.mode === 'ruler',
    },
    {
      key: 'shortH',
      label: '短刻度高度',
      type: 'slider',
      min: 8,
      max: 80,
      step: 1,
      visibleWhen: (p) => p.mode === 'ruler',
    },
    {
      key: 'midH',
      label: '中刻度高度',
      type: 'slider',
      min: 16,
      max: 140,
      step: 1,
      visibleWhen: (p) => p.mode === 'ruler',
    },
    {
      key: 'longH',
      label: '长刻度高度',
      type: 'slider',
      min: 30,
      max: 220,
      step: 2,
      visibleWhen: (p) => p.mode === 'ruler',
    },
    {
      key: 'tickWidth',
      label: '刻度线宽',
      type: 'slider',
      min: 1,
      max: 8,
      step: 0.5,
      visibleWhen: (p) => p.mode === 'ruler',
    },

    // Shared colors
    {
      key: 'colorMode',
      label: '颜色模式',
      type: 'segmented',
      options: [
        { label: '单色', value: 'solid' },
        { label: '水平渐变', value: 'hGrad' },
        { label: '垂直渐变', value: 'vGrad' },
      ],
    },
    { key: 'color', label: '主颜色', type: 'color' },
    {
      key: 'colorEnd',
      label: '渐变结束色',
      type: 'color',
      visibleWhen: (p) => p.colorMode !== 'solid',
    },
  ],
  defaultParams: {
    mode: 'barcode',
    content: 'RAHOO-STUDIO-2026',
    barcodeHeight: 240,
    barcodeWidth: 740,
    guardBars: true,
    alignMode: 'center',
    lineCount: 44,
    barWidth: 9,
    barGap: 6,
    minHeight: 36,
    maxHeight: 380,
    dotMatrix: false,
    dotHeight: 8,
    dotGap: 4,
    seed: 808,
    rulerLen: 800,
    tickSpacing: 12,
    shortH: 24,
    midH: 48,
    longH: 82,
    tickWidth: 2,
    colorMode: 'solid',
    color: '#f4f4f5',
    colorEnd: '#38bdf8',
  },
  presets: [
    { name: '机能商品条形码', params: { mode: 'barcode', content: 'ARK-RHODES-0912', barcodeHeight: 240, barcodeWidth: 740, guardBars: true } },
    { name: '对称音频频谱柱', params: { mode: 'spectrum', alignMode: 'center', lineCount: 48, barWidth: 8, barGap: 6, maxHeight: 380, dotMatrix: false, colorMode: 'hGrad', color: '#38bdf8', colorEnd: '#a855f7' } },
    { name: 'LED 点阵电平表', params: { mode: 'spectrum', alignMode: 'bottom', lineCount: 36, barWidth: 14, barGap: 6, maxHeight: 420, dotMatrix: true, dotHeight: 10, dotGap: 5, colorMode: 'vGrad', color: '#f43f5e', colorEnd: '#10b981' } },
    { name: '精密工程卡尺', params: { mode: 'ruler', rulerLen: 820, tickSpacing: 10, shortH: 22, midH: 44, longH: 76, tickWidth: 2 } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cx = 500;
    const cy = 500;

    let fillPaint = p.color;
    if (p.colorMode === 'hGrad') {
      fillPaint = scene.addLinearGradient('bc-grad', 100, cy, 900, cy, [
        { offset: 0, color: p.color },
        { offset: 1, color: p.colorEnd },
      ]);
    } else if (p.colorMode === 'vGrad') {
      fillPaint = scene.addLinearGradient('bc-grad', cx, 220, cx, 780, [
        { offset: 0, color: p.color },
        { offset: 1, color: p.colorEnd },
      ]);
    }

    if (p.mode === 'barcode') {
      const str = (p.content || 'RAHOO-2026').trim() || '0101';
      // Deterministic Code-128 style bar modules [bar, space, bar, space, bar, space]
      const modules: { isBar: boolean; units: number; isGuard?: boolean }[] = [
        { isBar: true, units: 2, isGuard: true },
        { isBar: false, units: 1 },
        { isBar: true, units: 1, isGuard: true },
        { isBar: false, units: 2 },
      ];

      for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i) * 131 + i * 17;
        const b1 = (code % 3) + 1;
        const s1 = ((code >> 2) % 3) + 1;
        const b2 = ((code >> 4) % 3) + 1;
        const s2 = ((code >> 6) % 2) + 1;
        const b3 = ((code >> 7) % 2) + 1;
        const s3 = 11 - (b1 + s1 + b2 + s2 + b3);
        modules.push(
          { isBar: true, units: b1 },
          { isBar: false, units: s1 },
          { isBar: true, units: b2 },
          { isBar: false, units: s2 },
          { isBar: true, units: b3 },
          { isBar: false, units: Math.max(1, s3) }
        );
      }
      // Mid & end guards
      const midIdx = Math.floor(modules.length / 2);
      if (modules[midIdx]) modules[midIdx].isGuard = true;
      modules.push(
        { isBar: true, units: 2, isGuard: true },
        { isBar: false, units: 1 },
        { isBar: true, units: 2, isGuard: true }
      );

      const totalUnits = modules.reduce((acc, m) => acc + m.units, 0);
      const unitW = p.barcodeWidth / totalUnits;
      let curX = cx - p.barcodeWidth / 2;
      const topY = cy - p.barcodeHeight / 2;

      for (const m of modules) {
        const w = m.units * unitW;
        if (m.isBar) {
          const extra = p.guardBars && m.isGuard ? p.barcodeHeight * 0.14 : 0;
          scene.rect(curX, topY, Math.max(1, w), p.barcodeHeight + extra, 0, {
            fill: fillPaint,
          });
        }
        curX += w;
      }
    } else if (p.mode === 'spectrum') {
      const count = Math.max(4, Math.round(p.lineCount));
      const bw = p.barWidth;
      const gap = p.barGap;
      const totalW = count * bw + (count - 1) * gap;
      const startX = cx - totalW / 2;
      const rng = createRng(p.seed || 808);

      for (let i = 0; i < count; i++) {
        const u = i / Math.max(1, count - 1);
        const envelope = Math.sin(u * Math.PI) * 0.65 + 0.35;
        const raw = (0.25 + rng() * 0.75) * envelope;
        const h = p.minHeight + raw * (p.maxHeight - p.minHeight);
        const x = startX + i * (bw + gap);
        const barColor =
          p.colorMode === 'hGrad' ? lerpColor(p.color, p.colorEnd, u) : fillPaint;

        if (!p.dotMatrix) {
          const y = p.alignMode === 'center' ? cy - h / 2 : cy + p.maxHeight / 2 - h;
          scene.rect(x, y, bw, h, bw * 0.35, { fill: barColor });
        } else {
          const step = p.dotHeight + p.dotGap;
          const dots = Math.max(1, Math.floor(h / step));
          if (p.alignMode === 'bottom') {
            const baseBottom = cy + p.maxHeight / 2;
            for (let d = 0; d < dots; d++) {
              const dy = baseBottom - (d + 1) * p.dotHeight - d * p.dotGap;
              scene.rect(x, dy, bw, p.dotHeight, 1.5, { fill: barColor });
            }
          } else {
            const halfDots = Math.max(1, Math.floor(dots / 2));
            for (let d = 0; d < halfDots; d++) {
              const offset = d * step + p.dotGap / 2;
              scene.rect(x, cy - offset - p.dotHeight, bw, p.dotHeight, 1.5, { fill: barColor });
              scene.rect(x, cy + offset, bw, p.dotHeight, 1.5, { fill: barColor });
            }
          }
        }
      }
    } else {
      // Ruler mode
      const startX = cx - p.rulerLen / 2;
      const count = Math.floor(p.rulerLen / Math.max(3, p.tickSpacing));
      const baseY = cy - p.longH / 2;

      // Baseline
      scene.line(startX, baseY, startX + count * p.tickSpacing, baseY, {
        stroke: fillPaint,
        strokeWidth: p.tickWidth,
      });

      for (let i = 0; i <= count; i++) {
        const x = startX + i * p.tickSpacing;
        let h = p.shortH;
        let sw = p.tickWidth;
        if (i % 10 === 0) {
          h = p.longH;
          sw = p.tickWidth * 1.4;
        } else if (i % 5 === 0) {
          h = p.midH;
          sw = p.tickWidth * 1.15;
        }
        scene.line(x, baseY, x, baseY + h, {
          stroke: fillPaint,
          strokeWidth: sw,
        });
      }
    }

    return scene;
  },
};
