import { clamp, createRng, DEG2RAD, describeArc, fmt } from '../core/math';
import { SceneBuilder } from '../core/scene';
import { GeneratorDefinition } from '../core/types';

function drawTurbineWatermark(
  scene: SceneBuilder,
  cx: number,
  cy: number,
  radius: number,
  color: string,
  opacity: number
) {
  // Concentric technical halo rings + 3-blade rotor (replicates the subtle dark spoiler crests in reference!)
  scene.circle(cx, cy, radius, {
    stroke: color,
    strokeWidth: 3,
    strokeOpacity: opacity,
  });
  scene.circle(cx, cy, radius * 0.76, {
    stroke: color,
    strokeWidth: 1.8,
    dashArray: [14, 8],
    strokeOpacity: opacity * 0.85,
  });
  scene.circle(cx, cy, radius * 0.24, {
    stroke: color,
    strokeWidth: 4,
    strokeOpacity: opacity,
  });

  // 3 symmetrical rotor blades
  for (let b = 0; b < 3; b++) {
    const baseDeg = -90 + b * 120;
    const dSector = [
      describeArc(cx, cy, radius * 0.7, baseDeg - 18, baseDeg + 18),
      `L ${fmt(cx + Math.cos((baseDeg + 14) * DEG2RAD) * radius * 0.3)} ${fmt(cy + Math.sin((baseDeg + 14) * DEG2RAD) * radius * 0.3)}`,
      `L ${fmt(cx + Math.cos((baseDeg - 14) * DEG2RAD) * radius * 0.3)} ${fmt(cy + Math.sin((baseDeg - 14) * DEG2RAD) * radius * 0.3)}`,
      'Z',
    ].join(' ');
    scene.path(dSector, {
      fill: color,
      fillOpacity: opacity * 0.55,
    });
  }
}

export const hudPlayerGenerator: GeneratorDefinition = {
  id: 'hudPlayer',
  name: '印象曲遥测牌',
  enName: 'hudPlayer',
  category: 'tech',
  categoryLabel: '机能与 Y2K',
  description:
    '痛车尾翼 / 后挡风玻璃 / 海报页脚超人气「角色印象曲播放器 HUD 灯牌」：自定义曲名、可拖拽进度条、音频频谱波与暗纹涡轮光环',
  interactionHint: '在画布左右按住拖动鼠标，可直接拨动歌曲播放进度滑块与音频高亮进度！',
  onCanvasInteract(ev, p, state) {
    if (ev.type === 'pointerdown' || (ev.type === 'pointermove' && ev.isDragging)) {
      const halfW = (p.barWidth ?? 720) / 2;
      const pct = clamp(Math.round(((ev.x - (500 - halfW)) / (halfW * 2)) * 100), 0, 100);
      return { ...state, customProgress: pct };
    }
    return null;
  },
  customActions: [{ id: 'resetProg', label: '复位鼠标拨动进度' }],
  onAction(actionId) {
    if (actionId === 'resetProg') return { interactiveState: {} };
    return {};
  },
  onRandomize() {
    return { interactiveState: {} };
  },
  params: [
    {
      key: 'trackTitle',
      label: '印象曲名 / 战术呼号 (支持中英文)',
      type: 'text',
      placeholder: '例如: HEAVENLY ME',
      quickValues: [
        { label: 'HEAVENLY ME (参考图)', value: 'HEAVENLY ME' },
        { label: 'RADIANT // 007', value: 'RADIANT // 007' },
        { label: 'SPEED OF LIGHT', value: 'SPEED OF LIGHT' },
        { label: 'LATERANO FM', value: 'LATERANO FM' },
        { label: '春弦 · HARUHIKAGE', value: 'HARUHIKAGE' },
        { label: 'OVERRIDE 99%', value: 'OVERRIDE 99%' },
      ],
    },
    {
      key: 'timeCode',
      label: '时间码 / 坐标副标',
      type: 'text',
      skipRandomize: true,
      placeholder: '01:27 / 03:48',
    },
    {
      key: 'hudStyle',
      label: '电台面板版式',
      type: 'segmented',
      options: [
        { label: '尾翼经典条', value: 'spoilerClassic' },
        { label: '声波频谱舱', value: 'waveformPod' },
        { label: '机能胶囊框', value: 'cyberPill' },
      ],
    },
    { key: 'barWidth', label: '灯牌总长度 (宽)', type: 'slider', min: 420, max: 900, step: 10 },
    { key: 'barScale', label: '整体高度比例', type: 'slider', min: 0.7, max: 1.5, step: 0.05 },
    { key: 'progress', label: '播放进度位置', type: 'slider', min: 5, max: 95, step: 1, unit: '%' },
    { key: 'eqBars', label: '两侧声波频谱柱数', type: 'slider', min: 4, max: 18, step: 1 },
    { key: 'turbineBg', label: '衬底双涡轮暗纹光环 (尾翼同款)', type: 'boolean', randomTrueProb: 0.72 },
    { key: 'primaryColor', label: '主视觉亮色', type: 'color', colorRole: 'sticker' },
    { key: 'accentColor', label: '播放高亮 / 进度点缀色', type: 'color', colorRole: 'accent' },
    {
      key: 'watermarkColor',
      label: '涡轮暗纹颜色',
      type: 'color',
      colorRole: 'grid',
      visibleWhen: (p) => p.turbineBg,
    },
    { key: 'seed', label: '音频跳动波形种子', type: 'seed' },
  ],
  defaultParams: {
    trackTitle: 'HEAVENLY ME',
    timeCode: '01:28 // 03:52',
    hudStyle: 'spoilerClassic',
    barWidth: 720,
    barScale: 1.05,
    progress: 38,
    eqBars: 9,
    turbineBg: true,
    primaryColor: '#ffffff',
    accentColor: '#fb923c',
    watermarkColor: '#52525b',
    seed: 808,
  },
  presets: [
    {
      name: '尾翼 HEAVENLY ME 经典播放器 (参考图同款)',
      params: {
        trackTitle: 'HEAVENLY ME',
        timeCode: '01:28 // 03:52',
        hudStyle: 'spoilerClassic',
        barWidth: 720,
        barScale: 1.05,
        progress: 38,
        eqBars: 9,
        turbineBg: true,
        primaryColor: '#ffffff',
        accentColor: '#ffffff',
        watermarkColor: '#52525b',
      },
    },
    {
      name: '拉特兰炽橙声波频谱遥测舱',
      params: {
        trackTitle: 'EXUSIAI // 007',
        timeCode: 'BPM 174 · STEREO',
        hudStyle: 'waveformPod',
        barWidth: 760,
        barScale: 1.1,
        progress: 62,
        eqBars: 14,
        turbineBg: true,
        primaryColor: '#f4f4f5',
        accentColor: '#f97316',
        watermarkColor: '#3f3f46',
      },
    },
    {
      name: '甜酷痛车后挡贴胶囊歌单条',
      params: {
        trackTitle: 'KIRAKIRA ★ STAGE',
        timeCode: '02:14 / 04:05',
        hudStyle: 'cyberPill',
        barWidth: 680,
        barScale: 1.05,
        progress: 54,
        eqBars: 8,
        turbineBg: false,
        primaryColor: '#ffffff',
        accentColor: '#fb7185',
      },
    },
  ],
  buildScene(p, ctx) {
    const scene = new SceneBuilder(1000, 1000);
    const rng = createRng(p.seed ?? 808);
    const W = clamp(p.barWidth ?? 720, 360, 920);
    const S = p.barScale ?? 1;
    const prog01 = clamp(
      (ctx.interactiveState?.customProgress ?? p.progress ?? 38) / 100,
      0.02,
      0.98
    );

    const xLeft = 500 - W / 2;
    const xRight = 500 + W / 2;
    const cy = 500;
    const fg = p.primaryColor || '#ffffff';
    const ac = p.accentColor || '#fb923c';

    // 1. Dual Background Turbine / Halo Watermarks (exact Spoiler Top panel detail!)
    if (p.turbineBg) {
      const tR = 135 * S;
      drawTurbineWatermark(scene, 500 - W * 0.31, cy - 8 * S, tR, p.watermarkColor || '#52525b', 0.34);
      drawTurbineWatermark(scene, 500 + W * 0.31, cy - 8 * S, tR, p.watermarkColor || '#52525b', 0.34);
    }

    // Optional outer pill frame for cyberPill style
    if (p.hudStyle === 'cyberPill') {
      const boxH = 148 * S;
      scene.rect(xLeft - 28, cy - boxH / 2, W + 56, boxH, boxH / 2, {
        stroke: fg,
        strokeWidth: 3,
        strokeOpacity: 0.85,
      });
      scene.rect(xLeft - 20, cy - boxH / 2 + 8, W + 40, boxH - 16, (boxH - 16) / 2, {
        stroke: ac,
        strokeWidth: 1.5,
        dashArray: [10, 6],
        strokeOpacity: 0.55,
      });
    }

    // 2. Top Progress Timeline Slider (`[ ───────●──────────── ]`)
    const lineY = cy - 36 * S;
    const trackX0 = xLeft + 24;
    const trackX1 = xRight - 24;
    const knobX = trackX0 + (trackX1 - trackX0) * prog01;

    // Left & right micro end-brackets `[` `]`
    const brkH = 8 * S;
    scene.polyline(
      [
        [trackX0 + 6, lineY - brkH],
        [trackX0, lineY - brkH],
        [trackX0, lineY + brkH],
        [trackX0 + 6, lineY + brkH],
      ],
      false,
      { stroke: fg, strokeWidth: 2.2, strokeOpacity: 0.8 }
    );
    scene.polyline(
      [
        [trackX1 - 6, lineY - brkH],
        [trackX1, lineY - brkH],
        [trackX1, lineY + brkH],
        [trackX1 - 6, lineY + brkH],
      ],
      false,
      { stroke: fg, strokeWidth: 2.2, strokeOpacity: 0.8 }
    );

    // Unplayed background track
    scene.line(trackX0 + 12, lineY, trackX1 - 12, lineY, {
      stroke: fg,
      strokeWidth: 3 * S,
      strokeOpacity: 0.32,
      lineCap: 'round',
    });
    // Played active track
    scene.line(trackX0 + 12, lineY, knobX, lineY, {
      stroke: ac,
      strokeWidth: 4.5 * S,
      lineCap: 'round',
    });
    // Pill scrub handle
    scene.rect(knobX - 11 * S, lineY - 5.5 * S, 22 * S, 11 * S, 5.5 * S, {
      fill: fg,
      stroke: ac,
      strokeWidth: 2,
    });

    // Optional timecode above right end of timeline
    const timeStr = String(p.timeCode || '').trim();
    if (timeStr) {
      scene.text(
        {
          content: timeStr,
          x: trackX1 - 4,
          y: lineY - 18 * S,
          fontSize: Math.round(14 * S),
          fontWeight: 700,
          letterSpacing: 2,
          anchor: 'end',
        },
        { fill: fg, fillOpacity: 0.72 }
      );
    }

    // 3. Center Row: `[Icon Circle] ==||||== ( TRACK TITLE ) ==||||== [Play Circle]`
    const mainY = cy + 20 * S;
    const iconR = 25 * S;
    const leftIconCx = trackX0 + iconR + 12;
    const rightIconCx = trackX1 - iconR - 12;

    // Left circular control badge (skip/wing emblem)
    scene.circle(leftIconCx, mainY, iconR, {
      stroke: fg,
      strokeWidth: 3 * S,
    });
    // Crisp double-chevron / pause-play glyph inside left circle
    const triS = 7.5 * S;
    scene.polyline(
      [
        [leftIconCx + triS * 0.3, mainY - triS],
        [leftIconCx - triS * 0.8, mainY],
        [leftIconCx + triS * 0.3, mainY + triS],
      ],
      false,
      { stroke: fg, strokeWidth: 2.8 * S, lineCap: 'round', lineJoin: 'round' }
    );
    scene.line(leftIconCx - triS * 1.05, mainY - triS * 0.85, leftIconCx - triS * 1.05, mainY + triS * 0.85, {
      stroke: ac,
      strokeWidth: 2.8 * S,
      lineCap: 'round',
    });

    // Right circular control badge (play triangle + outer arc)
    scene.circle(rightIconCx, mainY, iconR, {
      stroke: fg,
      strokeWidth: 3 * S,
    });
    scene.path(describeArc(rightIconCx, mainY, iconR + 6 * S, -45, 75), {
      stroke: ac,
      strokeWidth: 2.2 * S,
      lineCap: 'round',
    });
    const pTri = 8.5 * S;
    scene.polyline(
      [
        [rightIconCx - pTri * 0.45, mainY - pTri * 0.85],
        [rightIconCx + pTri * 0.85, mainY],
        [rightIconCx - pTri * 0.45, mainY + pTri * 0.85],
      ],
      true,
      { fill: ac }
    );

    // Center Track Title Pill / Parentheses Frame `( HEAVENLY ME )`
    const titleStr = String(p.trackTitle || 'HEAVENLY ME').trim() || 'HEAVENLY ME';
    const fontSize = Math.round(clamp(30 * S, 18, 48));
    const pillW = clamp(titleStr.length * fontSize * 0.68 + 56 * S, 180 * S, W * 0.54);
    const pillH = 44 * S;

    if (p.hudStyle === 'spoilerClassic') {
      // Iconic curved parentheses / stadium brackets `( TITLE )` from spoiler reference!
      scene.path(describeArc(500 - pillW / 2 + pillH * 0.4, mainY, pillH * 0.52, 125, 235), {
        stroke: fg,
        strokeWidth: 3.5 * S,
        lineCap: 'round',
      });
      scene.path(describeArc(500 + pillW / 2 - pillH * 0.4, mainY, pillH * 0.52, -55, 55), {
        stroke: fg,
        strokeWidth: 3.5 * S,
        lineCap: 'round',
      });
    } else {
      scene.rect(500 - pillW / 2, mainY - pillH / 2, pillW, pillH, pillH / 2, {
        stroke: fg,
        strokeWidth: 2.5 * S,
        fill: fg,
        fillOpacity: 0.08,
      });
    }

    scene.text(
      {
        content: titleStr,
        x: 500,
        y: mainY,
        fontSize,
        fontWeight: 900,
        letterSpacing: 3,
        anchor: 'middle',
      },
      { fill: fg }
    );

    // Symmetrical Equalizer / Waveform Bars flanking the title pill!
    const barsPerSide = Math.max(3, Math.round(p.eqBars ?? 9));
    const leftZoneStart = leftIconCx + iconR + 18 * S;
    const leftZoneEnd = 500 - pillW / 2 - 14 * S;
    const rightZoneStart = 500 + pillW / 2 + 14 * S;
    const rightZoneEnd = rightIconCx - iconR - 18 * S;

    if (leftZoneEnd - leftZoneStart > 28) {
      const spanSide = leftZoneEnd - leftZoneStart;
      const stepB = spanSide / Math.max(1, barsPerSide - 1);
      for (let i = 0; i < barsPerSide; i++) {
        const amp =
          p.hudStyle === 'waveformPod'
            ? (0.25 + rng() * 0.75) * 24 * S
            : (i % 3 === 0 ? 14 : i % 2 === 0 ? 8 : 4.5) * S;

        const lx = leftZoneStart + i * stepB;
        const rx = rightZoneEnd - i * stepB;
        const isLitLeft = lx <= knobX;
        const isLitRight = rx <= knobX;

        scene.line(lx, mainY - amp, lx, mainY + amp, {
          stroke: isLitLeft ? ac : fg,
          strokeWidth: Math.max(2.5, 3.6 * S),
          lineCap: 'round',
          strokeOpacity: isLitLeft ? 0.95 : 0.52,
        });
        scene.line(rx, mainY - amp, rx, mainY + amp, {
          stroke: isLitRight ? ac : fg,
          strokeWidth: Math.max(2.5, 3.6 * S),
          lineCap: 'round',
          strokeOpacity: isLitRight ? 0.95 : 0.52,
        });
      }
    }

    return scene;
  },
};
