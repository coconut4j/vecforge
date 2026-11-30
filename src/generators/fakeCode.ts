import { createRng } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const fakeCodeGenerator: GeneratorDefinition = {
  id: 'fakeCode',
  name: '模拟编码',
  enName: 'fakeCode',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: '海报背景与机能 UI 常用的抽象伪代码色块排版，支持缩进层级、多档透明度与高亮语法色',
  params: [
    { key: 'lines', label: '行数', type: 'slider', min: 4, max: 42, step: 1 },
    { key: 'blockHeight', label: '像素高度', type: 'slider', min: 4, max: 32, step: 1 },
    { key: 'lineGap', label: '行间距', type: 'slider', min: 3, max: 32, step: 1 },
    { key: 'wordGap', label: '分词间隔', type: 'slider', min: 4, max: 36, step: 1 },
    { key: 'maxWidth', label: '最大行宽', type: 'slider', min: 220, max: 860, step: 10 },
    { key: 'cornerRadius', label: '色块圆角', type: 'slider', min: 0, max: 16, step: 1 },
    {
      key: 'align',
      label: '行对齐',
      type: 'segmented',
      options: [
        { label: '左对齐', value: 'left' },
        { label: '居中', value: 'center' },
        { label: '右对齐', value: 'right' },
      ],
    },
    { key: 'indentEnable', label: '代码结构缩进感', type: 'boolean' },
    { key: 'minOpacity', label: '透明度下限', type: 'slider', min: 0.1, max: 1, step: 0.05 },
    { key: 'maxOpacity', label: '透明度上限', type: 'slider', min: 0.2, max: 1, step: 0.05 },
    { key: 'accentRatio', label: '语法高亮占比', type: 'slider', min: 0, max: 45, step: 1, unit: '%' },
    { key: 'seed', label: '随机重排种子', type: 'seed' },
    { key: 'color', label: '基础颜色', type: 'color' },
    {
      key: 'accentColor',
      label: '高亮强调色',
      type: 'color',
      visibleWhen: (p) => p.accentRatio > 0,
    },
  ],
  defaultParams: {
    lines: 20,
    blockHeight: 14,
    lineGap: 14,
    wordGap: 12,
    maxWidth: 680,
    cornerRadius: 4,
    align: 'left',
    indentEnable: true,
    minOpacity: 0.25,
    maxOpacity: 0.95,
    accentRatio: 18,
    seed: 2049,
    color: '#e4e4e7',
    accentColor: '#38bdf8',
  },
  presets: [
    { name: '极客源码骨架', params: { lines: 20, blockHeight: 14, lineGap: 14, wordGap: 12, align: 'left', indentEnable: true, accentRatio: 18 } },
    { name: '像素硬朗终端', params: { lines: 26, blockHeight: 10, lineGap: 10, wordGap: 10, cornerRadius: 0, align: 'left', indentEnable: true, accentRatio: 25, accentColor: '#10b981' } },
    { name: '居中对称字幕流', params: { lines: 16, blockHeight: 16, lineGap: 18, wordGap: 14, cornerRadius: 8, align: 'center', indentEnable: false, accentRatio: 12 } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const rng = createRng(p.seed || 2049);
    const lines = Math.max(1, Math.round(p.lines));
    const bh = p.blockHeight;
    const totalH = lines * bh + (lines - 1) * p.lineGap;
    const startY = 500 - totalH / 2;

    let indentLevel = 0;
    const minOp = Math.min(p.minOpacity, p.maxOpacity);
    const maxOp = Math.max(p.minOpacity, p.maxOpacity);

    for (let row = 0; row < lines; row++) {
      // Blank separator line occasionally
      if (row > 0 && row < lines - 1 && rng() < 0.08) {
        indentLevel = Math.max(0, indentLevel - 1);
        continue;
      }

      if (p.indentEnable && p.align === 'left') {
        const delta = rng();
        if (delta > 0.72) indentLevel = Math.min(4, indentLevel + 1);
        else if (delta < 0.28) indentLevel = Math.max(0, indentLevel - 1);
      } else {
        indentLevel = 0;
      }

      const indentPx = indentLevel * (bh * 2.4);
      const availW = Math.max(80, p.maxWidth - indentPx);
      const targetLineW = availW * (0.28 + rng() * 0.72);

      const tokens: { w: number; op: number; isAccent: boolean }[] = [];
      let sumW = 0;
      while (sumW < targetLineW) {
        const tw = Math.round(bh * (1.2 + rng() * 6.5));
        if (sumW + tw > availW && tokens.length > 0) break;
        const tier = Math.floor(rng() * 4) / 3;
        const op = minOp + tier * (maxOp - minOp);
        const isAccent = rng() * 100 < p.accentRatio;
        tokens.push({ w: tw, op, isAccent });
        sumW += tw + p.wordGap;
      }
      if (tokens.length > 0) sumW -= p.wordGap;

      let curX = 500 - p.maxWidth / 2 + indentPx;
      if (p.align === 'center') {
        curX = 500 - sumW / 2;
      } else if (p.align === 'right') {
        curX = 500 + p.maxWidth / 2 - sumW;
      }

      const y = startY + row * (bh + p.lineGap);
      for (const tk of tokens) {
        scene.rect(curX, y, tk.w, bh, p.cornerRadius, {
          fill: tk.isAccent ? p.accentColor : p.color,
          fillOpacity: tk.isAccent ? Math.min(1, tk.op + 0.15) : tk.op,
        });
        curX += tk.w + p.wordGap;
      }
    }

    return scene;
  },
};
