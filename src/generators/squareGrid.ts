import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

export const squareGridGenerator: GeneratorDefinition = {
  id: 'squareGrid',
  name: '方形网格',
  enName: 'squareGrid',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description: '战术科技方形坐标网格，支持对角线中心截断、交叉点十字准星、四角角标与微点阵',
  params: [
    { key: 'cols', label: '列数', type: 'slider', min: 1, max: 10, step: 1 },
    { key: 'rows', label: '行数', type: 'slider', min: 1, max: 10, step: 1 },
    { key: 'cellSize', label: '单格边长', type: 'slider', min: 50, max: 320, step: 4 },
    { key: 'borderWidth', label: '边框线宽', type: 'slider', min: 0.5, max: 8, step: 0.5 },
    {
      key: 'borderStyle',
      label: '边框样式',
      type: 'segmented',
      options: [
        { label: '实线', value: 'solid' },
        { label: '虚线', value: 'dashed' },
      ],
    },
    {
      key: 'dashLen',
      label: '虚线段长',
      type: 'slider',
      min: 3,
      max: 30,
      step: 1,
      visibleWhen: (p) => p.borderStyle === 'dashed',
    },
    {
      key: 'diagMode',
      label: '对角线样式',
      type: 'segmented',
      options: [
        { label: '无', value: 'none' },
        { label: '单斜线', value: 'single' },
        { label: '交叉 X', value: 'cross' },
        { label: '棋盘交替', value: 'checker' },
      ],
    },
    {
      key: 'diagTruncate',
      label: '对角线中心留白',
      type: 'slider',
      min: 0,
      max: 42,
      step: 1,
      unit: '%',
      visibleWhen: (p) => p.diagMode !== 'none',
    },
    {
      key: 'nodeDecor',
      label: '衔接点装饰',
      type: 'segmented',
      options: [
        { label: '十字准星', value: 'cross' },
        { label: '实心方点', value: 'square' },
        { label: '实心圆点', value: 'dot' },
        { label: '无', value: 'none' },
      ],
    },
    {
      key: 'decorSize',
      label: '衔接点装饰长度',
      type: 'slider',
      min: 4,
      max: 36,
      step: 1,
      visibleWhen: (p) => p.nodeDecor !== 'none',
    },
    {
      key: 'decorGap',
      label: '十字中心截断',
      type: 'slider',
      min: 0,
      max: 14,
      step: 1,
      visibleWhen: (p) => p.nodeDecor === 'cross',
    },
    { key: 'cornerBrackets', label: '外围四角角标', type: 'boolean' },
    {
      key: 'cornerSize',
      label: '四角角标大小',
      type: 'slider',
      min: 12,
      max: 64,
      step: 2,
      visibleWhen: (p) => p.cornerBrackets,
    },
    { key: 'innerDots', label: '格内辅助点阵', type: 'boolean' },
    { key: 'gridColor', label: '网格主色', type: 'color' },
    { key: 'decorColor', label: '装饰强调色', type: 'color' },
  ],
  defaultParams: {
    cols: 4,
    rows: 4,
    cellSize: 165,
    borderWidth: 1.5,
    borderStyle: 'solid',
    dashLen: 8,
    diagMode: 'checker',
    diagTruncate: 18,
    nodeDecor: 'cross',
    decorSize: 14,
    decorGap: 3,
    cornerBrackets: true,
    cornerSize: 28,
    innerDots: true,
    gridColor: '#a1a1aa',
    decorColor: '#ffffff',
  },
  presets: [
    { name: '明日方舟战术网格', params: { cols: 4, rows: 4, cellSize: 165, diagMode: 'checker', diagTruncate: 18, nodeDecor: 'cross', cornerBrackets: true, innerDots: true } },
    { name: '极简十字蓝图', params: { cols: 5, rows: 5, cellSize: 140, borderStyle: 'dashed', dashLen: 6, diagMode: 'none', nodeDecor: 'cross', decorSize: 16, decorGap: 4, cornerBrackets: true, innerDots: false } },
    { name: '全交叉结构矩阵', params: { cols: 3, rows: 3, cellSize: 220, borderStyle: 'solid', diagMode: 'cross', diagTruncate: 24, nodeDecor: 'square', decorSize: 8, cornerBrackets: true, innerDots: true } },
  ],
  buildScene(p) {
    const scene = new SceneBuilder(1000, 1000);
    const cols = Math.max(1, Math.round(p.cols));
    const rows = Math.max(1, Math.round(p.rows));
    const cs = p.cellSize;
    const totalW = cols * cs;
    const totalH = rows * cs;
    const ox = 500 - totalW / 2;
    const oy = 500 - totalH / 2;

    const dash = p.borderStyle === 'dashed' ? [p.dashLen, p.dashLen * 0.75] : undefined;

    // Grid lines
    for (let c = 0; c <= cols; c++) {
      const x = ox + c * cs;
      scene.line(x, oy, x, oy + totalH, {
        stroke: p.gridColor,
        strokeWidth: p.borderWidth,
        strokeOpacity: 0.65,
        dashArray: dash,
      });
    }
    for (let r = 0; r <= rows; r++) {
      const y = oy + r * cs;
      scene.line(ox, y, ox + totalW, y, {
        stroke: p.gridColor,
        strokeWidth: p.borderWidth,
        strokeOpacity: 0.65,
        dashArray: dash,
      });
    }

    // Diagonals & inner dots
    const drawTruncDiag = (x1: number, y1: number, x2: number, y2: number) => {
      const gapRatio = p.diagTruncate / 100;
      if (gapRatio <= 0.01) {
        scene.line(x1, y1, x2, y2, {
          stroke: p.gridColor,
          strokeWidth: p.borderWidth * 0.85,
          strokeOpacity: 0.45,
        });
      } else {
        const t1 = 0.5 - gapRatio / 2;
        const t2 = 0.5 + gapRatio / 2;
        scene.line(x1, y1, x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1, {
          stroke: p.gridColor,
          strokeWidth: p.borderWidth * 0.85,
          strokeOpacity: 0.45,
        });
        scene.line(x1 + (x2 - x1) * t2, y1 + (y2 - y1) * t2, x2, y2, {
          stroke: p.gridColor,
          strokeWidth: p.borderWidth * 0.85,
          strokeOpacity: 0.45,
        });
      }
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = ox + c * cs;
        const y = oy + r * cs;
        if (p.diagMode === 'single') {
          drawTruncDiag(x, y, x + cs, y + cs);
        } else if (p.diagMode === 'cross') {
          drawTruncDiag(x, y, x + cs, y + cs);
          drawTruncDiag(x + cs, y, x, y + cs);
        } else if (p.diagMode === 'checker' && (r + c) % 2 === 0) {
          drawTruncDiag(x, y, x + cs, y + cs);
          drawTruncDiag(x + cs, y, x, y + cs);
        }

        if (p.innerDots) {
          for (const u of [0.25, 0.5, 0.75]) {
            for (const v of [0.25, 0.5, 0.75]) {
              scene.circle(x + cs * u, y + cs * v, Math.max(1.2, p.borderWidth * 0.8), {
                fill: p.gridColor,
                fillOpacity: 0.35,
              });
            }
          }
        }
      }
    }

    // Node intersections
    if (p.nodeDecor !== 'none') {
      const arm = p.decorSize;
      const gap = p.decorGap;
      for (let r = 0; r <= rows; r++) {
        for (let c = 0; c <= cols; c++) {
          const nx = ox + c * cs;
          const ny = oy + r * cs;
          if (p.nodeDecor === 'cross') {
            if (gap <= 0.5) {
              scene.line(nx - arm, ny, nx + arm, ny, { stroke: p.decorColor, strokeWidth: p.borderWidth * 1.4 });
              scene.line(nx, ny - arm, nx, ny + arm, { stroke: p.decorColor, strokeWidth: p.borderWidth * 1.4 });
            } else {
              scene.line(nx - arm, ny, nx - gap, ny, { stroke: p.decorColor, strokeWidth: p.borderWidth * 1.4 });
              scene.line(nx + gap, ny, nx + arm, ny, { stroke: p.decorColor, strokeWidth: p.borderWidth * 1.4 });
              scene.line(nx, ny - arm, nx, ny - gap, { stroke: p.decorColor, strokeWidth: p.borderWidth * 1.4 });
              scene.line(nx, ny + gap, nx, ny + arm, { stroke: p.decorColor, strokeWidth: p.borderWidth * 1.4 });
            }
          } else if (p.nodeDecor === 'square') {
            scene.rect(nx - arm * 0.5, ny - arm * 0.5, arm, arm, 0, { fill: p.decorColor });
          } else if (p.nodeDecor === 'dot') {
            scene.circle(nx, ny, arm * 0.45, { fill: p.decorColor });
          }
        }
      }
    }

    // Outer corner brackets
    if (p.cornerBrackets) {
      const pad = 18;
      const csSize = p.cornerSize;
      const corners: [number, number, number, number][] = [
        [ox - pad, oy - pad, 1, 1],
        [ox + totalW + pad, oy - pad, -1, 1],
        [ox + totalW + pad, oy + totalH + pad, -1, -1],
        [ox - pad, oy + totalH + pad, 1, -1],
      ];
      for (const [bx, by, sx, sy] of corners) {
        scene.polyline(
          [
            [bx, by + sy * csSize],
            [bx, by],
            [bx + sx * csSize, by],
          ],
          false,
          { stroke: p.decorColor, strokeWidth: p.borderWidth * 2 }
        );
      }
    }

    return scene;
  },
};
