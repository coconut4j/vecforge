import { FadeStyleControl } from './FadeStyleControl';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Copy,
  Trash2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Plus,
  Upload,
  Palette,
  Shuffle,
  Download,
  Code2,
  Image as ImageIcon,
  ChevronDown,
  FlipHorizontal2,
  Crosshair,
  ExternalLink,
  Layers,
  Sparkles,
  Check,
} from 'lucide-react';
import { GENERATORS, GENERATOR_MAP } from '../generators';
import { GeneratorDefinition, ParamDef, SampledImageData } from '../core/types';
import { SceneBuilder, SceneFadeMode } from '../core/scene';
import {
  applyPaletteToGeneratorParams,
  randomizeGeneratorState,
  synthesizeAestheticScheme,
} from '../core/aesthetics';
import { copyTextToClipboard, downloadSvgFile, loadAndSampleImage } from '../core/exporter';
import { clamp, DEG2RAD, fmt } from '../core/math';
import { CanvasTheme } from './ParamSidebar';

export type ComposerBlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay';

export interface ComposerLayer {
  id: string;
  name: string;
  kind: 'generator' | 'image';
  visible: boolean;
  locked: boolean;
  /** Center position on the artboard in pixels */
  x: number;
  y: number;
  scale: number;
  rotateDeg: number;
  flipX: boolean;
  opacity: number;
  blendMode: ComposerBlendMode;
  // Generator Layer Payload
  generatorId?: string;
  params?: Record<string, any>;
  interactiveState?: Record<string, any>;
  images?: Record<string, SampledImageData | undefined>;
  // Uploaded Image / Character Standee Payload
  imageDataUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
}

export interface ArtboardPreset {
  id: string;
  label: string;
  width: number;
  height: number;
}

export const ARTBOARD_PRESETS: ArtboardPreset[] = [
  { id: '1:1', label: '1:1 方画幅 (1000×1000)', width: 1000, height: 1000 },
  { id: '2:1', label: '2:1 宽幅横版 (1800×900)', width: 1800, height: 900 },
  { id: '3:1', label: '3:1 超宽横条 (2100×700)', width: 2100, height: 700 },
  { id: '16:9', label: '16:9 横屏海报 (1600×900)', width: 1600, height: 900 },
  { id: '3:4', label: '3:4 竖版背卡 (900×1200)', width: 900, height: 1200 },
];

let layerUidCounter = 1;
export function makeLayerId(): string {
  return `layer-${Date.now().toString(36)}-${layerUidCounter++}`;
}

export function createGeneratorLayer(
  genId: string,
  artW: number,
  artH: number,
  overrides?: Partial<ComposerLayer>
): ComposerLayer {
  const gen = GENERATOR_MAP.get(genId) || GENERATOR_MAP.get('seamlessTile')!;
  const initInteractive = gen.createInitialInteractiveState
    ? gen.createInitialInteractiveState()
    : {};
  return {
    id: makeLayerId(),
    name: gen.name,
    kind: 'generator',
    visible: true,
    locked: false,
    x: artW / 2,
    y: artH / 2,
    scale: 1,
    rotateDeg: 0,
    flipX: false,
    opacity: 100,
    blendMode: 'source-over',
    generatorId: gen.id,
    params: JSON.parse(JSON.stringify(gen.defaultParams)),
    interactiveState: JSON.parse(JSON.stringify(initInteractive)),
    images: {},
    ...overrides,
  };
}

export type StarterTemplateId =
  | 'techBanner'
  | 'popCollage'
  | 'ornateCard'
  | 'y2kStandee'
  | 'empty';

export function createStarterTemplate(templateId: StarterTemplateId): {
  artboard: ArtboardPreset;
  layers: ComposerLayer[];
} {
  if (templateId === 'empty') {
    const ab = ARTBOARD_PRESETS[0];
    return { artboard: ab, layers: [] };
  }

  if (templateId === 'popCollage') {
    const ab = ARTBOARD_PRESETS[1]; // 1800 x 900
    return {
      artboard: ab,
      layers: [
        createGeneratorLayer('popTypography', ab.width, ab.height, {
          name: '背景 · 空心错位叠影字',
          x: 900,
          y: 450,
          scale: 1.25,
          opacity: 55,
          params: {
            ...GENERATOR_MAP.get('popTypography')!.defaultParams,
            typoMode: 'hollowEcho',
            mainText: 'POP // STUDIO',
            kanaSub: '',
            primaryColor: '#2dd4bf',
            secondaryColor: '#fb7185',
            accentColor: '#fde047',
          },
        }),
        createGeneratorLayer('popStarCluster', ab.width, ab.height, {
          name: '中景 · 多描边波普贴纸簇',
          x: 900,
          y: 430,
          scale: 0.96,
          params: {
            ...GENERATOR_MAP.get('popStarCluster')!.defaultParams,
            primaryColor: '#fb7185',
            secondaryColor: '#2dd4bf',
            accentColor: '#fde047',
          },
        }),
        createGeneratorLayer('popTypography', ab.width, ab.height, {
          name: '主标题 · 充气泡泡立体字',
          x: 900,
          y: 465,
          scale: 0.92,
          params: {
            ...GENERATOR_MAP.get('popTypography')!.defaultParams,
            typoMode: 'bubbleGraffiti',
            mainText: 'SPARK!',
            kanaSub: 'VECTOR GRAPHIC // VOL.01',
            fontSize: 188,
            letterSpacing: -6,
            italicText: false,
            primaryColor: '#fb7185',
            secondaryColor: '#2dd4bf',
            accentColor: '#fef08a',
          },
        }),
        createGeneratorLayer('racingPlate', ab.width, ab.height, {
          name: '页脚 · 多版式胶囊标签条',
          x: 900,
          y: 770,
          scale: 0.82,
          params: {
            ...GENERATOR_MAP.get('racingPlate')!.defaultParams,
            plateMode: 'sponsorHoriz',
            sponsorList: 'VECTOR, GRAPHIC, STUDIO, TYPE, LAB',
            primaryColor: '#fb7185',
            secondaryColor: '#14b8a6',
          },
        }),
      ],
    };
  }

  if (templateId === 'ornateCard') {
    const ab = ARTBOARD_PRESETS[4]; // 900 x 1200
    return {
      artboard: ab,
      layers: [
        createGeneratorLayer('opMoire', ab.width, ab.height, {
          name: '暗纹 · 双极莫尔光环',
          x: 450,
          y: 600,
          scale: 0.96,
          opacity: 42,
          params: {
            ...GENERATOR_MAP.get('opMoire')!.defaultParams,
            primaryColor: '#9333ea',
            secondaryColor: '#eab308',
            accentColor: '#fde047',
          },
        }),
        createGeneratorLayer('comicFrame', ab.width, ab.height, {
          name: '主框 · 古典角花双金边画框',
          x: 450,
          y: 560,
          scale: 0.95,
          params: {
            ...GENERATOR_MAP.get('comicFrame')!.defaultParams,
            frameStyle: 'gothicTarot',
            interiorMode: 'speedLines',
            tiltAngle: 0,
          },
        }),
        createGeneratorLayer('popTypography', ab.width, ab.height, {
          name: '标题 · 鎏金模切立体字',
          x: 450,
          y: 1020,
          scale: 0.72,
          params: {
            ...GENERATOR_MAP.get('popTypography')!.defaultParams,
            typoMode: 'stickerExtrude',
            mainText: 'ARCANA',
            kanaSub: 'ORNATE EDITION // NO.08',
            primaryColor: '#fef08a',
            secondaryColor: '#9333ea',
            accentColor: '#eab308',
            inkColor: '#09090b',
            stickerColor: '#eab308',
          },
        }),
      ],
    };
  }

  if (templateId === 'y2kStandee') {
    const ab = ARTBOARD_PRESETS[4]; // 900 x 1200
    return {
      artboard: ab,
      layers: [
        createGeneratorLayer('opMoire', ab.width, ab.height, {
          name: '底层 · 欧普莫尔光环',
          x: 450,
          y: 540,
          scale: 1.02,
          opacity: 55,
          params: {
            ...GENERATOR_MAP.get('opMoire')!.defaultParams,
            primaryColor: '#ec4899',
            secondaryColor: '#6366f1',
            accentColor: '#67e8f9',
          },
        }),
        createGeneratorLayer('metaballFluid', ab.width, ab.height, {
          name: '主视觉 · Y2K 酸性水银融液',
          x: 450,
          y: 540,
          scale: 0.98,
        }),
        createGeneratorLayer('shootingStar', ab.width, ab.height, {
          name: '装饰 · 十字星芒闪耀',
          x: 450,
          y: 440,
          scale: 0.88,
        }),
        createGeneratorLayer('sprayBrush', ab.width, ab.height, {
          name: '顶栏 · 喷涂主标题',
          x: 450,
          y: 175,
          scale: 0.82,
          params: {
            ...GENERATOR_MAP.get('sprayBrush')!.defaultParams,
            mainText: 'ACID DREAM',
            subText: '// MILLENNIUM EDITION · 2026',
            primaryColor: '#18181b',
            secondaryColor: '#ec4899',
            accentColor: '#67e8f9',
            textColor: '#ffffff',
          },
        }),
        createGeneratorLayer('tacticalLabel', ab.width, ab.height, {
          name: '底角 · 复合机能铭牌',
          x: 450,
          y: 1035,
          scale: 0.72,
          params: {
            ...GENERATOR_MAP.get('tacticalLabel')!.defaultParams,
            indexCode: 'Y2K',
            headline: 'CHROME // LIQUID ARCHIVE',
            primaryColor: '#ec4899',
            accentColor: '#67e8f9',
          },
        }),
      ],
    };
  }

  // Default: 'techBanner' (1800 x 900 Graphic Composition!)
  const ab = ARTBOARD_PRESETS[1]; // 1800 x 900
  return {
    artboard: ab,
    layers: [
      createGeneratorLayer('warpedChecker', ab.width, ab.height, {
        name: '底纹 · 空间曲面方格纹理',
        x: 520,
        y: 520,
        scale: 0.92,
        opacity: 82,
        params: {
          ...GENERATOR_MAP.get('warpedChecker')!.defaultParams,
          warpMode: 'racingFlag',
          fillEvenCells: false,
          primaryColor: '#27272a',
          accentColor: '#ea580c',
        },
      }),
      createGeneratorLayer('ribbonSweep', ab.width, ab.height, {
        name: '流线 · 多轨折带与方格渐隐尾',
        x: 920,
        y: 470,
        scale: 1.35,
        params: {
          ...GENERATOR_MAP.get('ribbonSweep')!.defaultParams,
          ribbonMode: 'racingLivery',
          ribbonWidth: 112,
          checkerTail: true,
          primaryColor: '#ea580c',
          secondaryColor: '#facc15',
          accentColor: '#18181b',
        },
      }),
      createGeneratorLayer('liveryRibbon', ab.width, ab.height, {
        name: '中景 · 几何刀锋切块',
        x: 1160,
        y: 420,
        scale: 0.95,
      }),
      createGeneratorLayer('sprayBrush', ab.width, ab.height, {
        name: '主视觉 · 喷涂涂抹横幅',
        x: 680,
        y: 430,
        scale: 0.96,
      }),
      createGeneratorLayer('hudPlayer', ab.width, ab.height, {
        name: '顶栏 · 音频频谱进度条',
        x: 1320,
        y: 155,
        scale: 0.68,
        params: {
          ...GENERATOR_MAP.get('hudPlayer')!.defaultParams,
          hudStyle: 'musicBar',
        },
      }),
      createGeneratorLayer('tacticalLabel', ab.width, ab.height, {
        name: '角标 · 瑞士网格机能铭牌',
        x: 340,
        y: 735,
        scale: 0.56,
      }),
    ],
  };
}

/**
 * Extracts <defs> and inner body from a SceneBuilder SVG string,
 * rewriting all local IDs with `prefix` so unlimited layers can merge into one pure vector SVG!
 */
function extractPrefixedSvgFragment(
  svgStr: string,
  prefix: string
): { defsXml: string; bodyXml: string } {
  const rewritten = svgStr
    .replace(/\bid="([^"]+)"/g, `id="${prefix}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`);

  const inner = rewritten
    .replace(/^[\s\S]*?<svg[^>]*>\s*/i, '')
    .replace(/\s*<\/svg>\s*$/i, '');

  let defsXml = '';
  const bodyXml = inner.replace(/<defs>([\s\S]*?)<\/defs>\s*/i, (_m, dContent) => {
    defsXml = dContent.trim();
    return '';
  });

  return { defsXml, bodyXml: bodyXml.trim() };
}

interface ComposerViewProps {
  layers: ComposerLayer[];
  artboard: ArtboardPreset;
  canvasTheme: CanvasTheme;
  onChangeLayers: React.Dispatch<React.SetStateAction<ComposerLayer[]>>;
  onChangeArtboard: (ab: ArtboardPreset) => void;
  onChangeCanvasTheme: (theme: CanvasTheme) => void;
  onBackToGallery: () => void;
  onOpenGeneratorStudio: (genId: string, layer?: ComposerLayer) => void;
  onToast: (msg: string) => void;
  /** Set only while the global palette is locked; every colour is then mapped to these 5 swatches. */
  lockedPaletteColors?: string[] | null;
}

export const ComposerView: React.FC<ComposerViewProps> = ({
  layers,
  artboard,
  canvasTheme,
  onChangeLayers,
  onChangeArtboard,
  onChangeCanvasTheme,
  onBackToGallery,
  onOpenGeneratorStudio,
  onToast,
  lockedPaletteColors,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    layers.length > 0 ? layers[layers.length - 1].id : null
  );
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addFilter, setAddFilter] = useState('');
  const [pngMenuOpen, setPngMenuOpen] = useState(false);
  const [svgModalOpen, setSvgModalOpen] = useState(false);
  const [copiedSvg, setCopiedSvg] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const [imageTick, setImageTick] = useState(0);

  const dragRef = useRef<{
    mode: 'none' | 'pan' | 'moveLayer' | 'scaleRotate';
    layerId?: string;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    startLayerX: number;
    startLayerY: number;
    startScale: number;
    startRotate: number;
    startAngleRad: number;
    startDist: number;
  }>({
    mode: 'none',
    startClientX: 0,
    startClientY: 0,
    startPanX: 0,
    startPanY: 0,
    startLayerX: 0,
    startLayerY: 0,
    startScale: 1,
    startRotate: 0,
    startAngleRad: 0,
    startDist: 100,
  });

  // Ensure selectedId stays valid when layers change
  useEffect(() => {
    if (selectedId && layers.some((l) => l.id === selectedId)) return;
    setSelectedId(layers.length > 0 ? layers[layers.length - 1].id : null);
  }, [layers, selectedId]);

  // Preload HTMLImageElement for uploaded standee layers
  useEffect(() => {
    for (const l of layers) {
      if (l.kind === 'image' && l.imageDataUrl && !imageCacheRef.current.has(l.imageDataUrl)) {
        const img = new Image();
        img.onload = () => {
          imageCacheRef.current.set(l.imageDataUrl!, img);
          setImageTick((t) => t + 1);
        };
        img.src = l.imageDataUrl;
      }
    }
  }, [layers]);

  // Build SceneBuilder instances for each visible generator layer
  const builtScenesMap = useMemo(() => {
    const map = new Map<string, SceneBuilder>();
    for (const layer of layers) {
      if (layer.kind !== 'generator' || !layer.generatorId) continue;
      const gen = GENERATOR_MAP.get(layer.generatorId);
      if (!gen) continue;
      const mergedParams = { ...gen.defaultParams, ...(layer.params || {}) };
      // Each layer builds in a clean 1000x1000 local coordinate frame (or wide if bannerWidth > 950)
      const localW =
        layer.generatorId === 'sprayBrush' && (mergedParams.bannerWidth ?? 740) > 860
          ? 1600
          : 1000;
      const localH = 1000;
      const sc = gen.buildScene(mergedParams, {
        images: layer.images || {},
        interactiveState:
          layer.interactiveState ||
          (gen.createInitialInteractiveState ? gen.createInitialInteractiveState() : {}),
        canvasWidth: localW,
        canvasHeight: localH,
      });
      sc.applyFadeParams(mergedParams);
      map.set(layer.id, sc);
    }
    return map;
  }, [layers]);

  const getLayerLocalSize = useCallback(
    (layer: ComposerLayer): [number, number] => {
      if (layer.kind === 'image') {
        return [layer.imageWidth || 600, layer.imageHeight || 800];
      }
      const sc = builtScenesMap.get(layer.id);
      return sc ? [sc.width, sc.height] : [1000, 1000];
    },
    [builtScenesMap]
  );

  const getTransformMetrics = useCallback(() => {
    const el = containerRef.current;
    if (!el) return { fitScale: 0.5, cx: 400, cy: 400 };
    const rect = el.getBoundingClientRect();
    const fit = Math.min((rect.width - 88) / artboard.width, (rect.height - 88) / artboard.height);
    const fitScale = Math.max(0.15, Math.min(1.15, fit));
    return { fitScale, cx: rect.width / 2, cy: rect.height / 2 };
  }, [artboard.width, artboard.height]);

  const screenToArtboard = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const el = containerRef.current;
      if (!el) return [artboard.width / 2, artboard.height / 2];
      const rect = el.getBoundingClientRect();
      const { fitScale, cx, cy } = getTransformMetrics();
      const effScale = fitScale * zoom;
      const originX = cx + pan.x - (artboard.width * effScale) / 2;
      const originY = cy + pan.y - (artboard.height * effScale) / 2;
      return [(clientX - rect.left - originX) / effScale, (clientY - rect.top - originY) / effScale];
    },
    [artboard.width, artboard.height, getTransformMetrics, zoom, pan]
  );

  // Render all layers onto a target 2D context
  const renderCompositionToContext = useCallback(
    (ctx: CanvasRenderingContext2D, includeSolidBg?: string) => {
      if (includeSolidBg) {
        ctx.fillStyle = includeSolidBg;
        ctx.fillRect(0, 0, artboard.width, artboard.height);
      }

      for (const layer of layers) {
        if (!layer.visible) continue;
        const [lw, lh] = getLayerLocalSize(layer);

        ctx.save();
        ctx.globalAlpha = clamp((layer.opacity ?? 100) / 100, 0, 1);
        ctx.globalCompositeOperation = layer.blendMode || 'source-over';
        ctx.translate(layer.x, layer.y);
        if (layer.rotateDeg) {
          ctx.rotate(layer.rotateDeg * DEG2RAD);
        }
        ctx.scale(layer.flipX ? -layer.scale : layer.scale, layer.scale);
        ctx.translate(-lw / 2, -lh / 2);

        if (layer.kind === 'image' && layer.imageDataUrl) {
          const img = imageCacheRef.current.get(layer.imageDataUrl);
          if (img) {
            ctx.drawImage(img, 0, 0, lw, lh);
          }
        } else if (layer.kind === 'generator') {
          const sc = builtScenesMap.get(layer.id);
          if (sc) {
            sc.renderToCanvas(ctx, undefined, { hideGuides: true });
          }
        }
        ctx.restore();
      }
    },
    [
      artboard.width,
      artboard.height,
      builtScenesMap,
      getLayerLocalSize,
      imageTick,
      layers,
    ]
  );

  // Live Interactive Viewport Render
  const drawViewport = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    if (
      canvas.width !== Math.round(rect.width * dpr) ||
      canvas.height !== Math.round(rect.height * dpr)
    ) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const { fitScale, cx, cy } = getTransformMetrics();
    const effScale = fitScale * zoom;
    const originX = cx + pan.x - (artboard.width * effScale) / 2;
    const originY = cy + pan.y - (artboard.height * effScale) / 2;

    ctx.translate(originX, originY);
    ctx.scale(effScale, effScale);

    // Clip to Artboard Bounds for clean WYSIWYG framing
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, artboard.width, artboard.height);
    ctx.clip();

    const previewBg =
      canvasTheme === 'solid-dark'
        ? '#09090b'
        : canvasTheme === 'solid-light'
          ? '#ffffff'
          : undefined;

    renderCompositionToContext(ctx, previewBg);
    ctx.restore();

    // Artboard Frame Outline
    ctx.strokeStyle =
      canvasTheme === 'checker-light' || canvasTheme === 'solid-light'
        ? 'rgba(24, 24, 27, 0.25)'
        : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1.5 / effScale;
    ctx.setLineDash([8 / effScale, 6 / effScale]);
    ctx.strokeRect(0, 0, artboard.width, artboard.height);
    ctx.setLineDash([]);

    // Active Layer Transform Gizmo Box + Corner Scale/Rotate Handle!
    const sel = layers.find((l) => l.id === selectedId);
    if (sel && sel.visible) {
      const [lw, lh] = getLayerLocalSize(sel);
      const boxW = lw * sel.scale * 0.78;
      const boxH = lh * sel.scale * 0.78;

      ctx.save();
      ctx.translate(sel.x, sel.y);
      ctx.rotate((sel.rotateDeg || 0) * DEG2RAD);

      ctx.strokeStyle = sel.locked ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.8 / effScale;
      ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);

      if (!sel.locked) {
        const hR = 7 / effScale;
        const corners: Array<[number, number]> = [
          [-boxW / 2, -boxH / 2],
          [boxW / 2, -boxH / 2],
          [boxW / 2, boxH / 2],
          [-boxW / 2, boxH / 2],
        ];
        for (const [hx, hy] of corners) {
          ctx.fillStyle = '#09090b';
          ctx.beginPath();
          ctx.arc(hx, hy, hR, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.restore();
  }, [
    artboard.width,
    artboard.height,
    canvasTheme,
    getLayerLocalSize,
    getTransformMetrics,
    layers,
    pan,
    renderCompositionToContext,
    selectedId,
    zoom,
  ]);

  useEffect(() => {
    drawViewport();
  }, [drawViewport]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => drawViewport());
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawViewport]);

  // Spacebar Pan + Arrow Key Pixel Nudging + Cmd/Ctrl+D Duplicate + Delete Layer!
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (!selectedId) return;
      const step = e.shiftKey ? 20 : 2;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onChangeLayers((prev) =>
          prev.map((l) => (l.id === selectedId && !l.locked ? { ...l, x: l.x - step } : l))
        );
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onChangeLayers((prev) =>
          prev.map((l) => (l.id === selectedId && !l.locked ? { ...l, x: l.x + step } : l))
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        onChangeLayers((prev) =>
          prev.map((l) => (l.id === selectedId && !l.locked ? { ...l, y: l.y - step } : l))
        );
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        onChangeLayers((prev) =>
          prev.map((l) => (l.id === selectedId && !l.locked ? { ...l, y: l.y + step } : l))
        );
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        onChangeLayers((prev) => prev.filter((l) => !(l.id === selectedId && !l.locked)));
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        onChangeLayers((prev) => {
          const cur = prev.find((l) => l.id === selectedId);
          if (!cur) return prev;
          const dup: ComposerLayer = {
            ...JSON.parse(JSON.stringify(cur)),
            id: makeLayerId(),
            name: `${cur.name} 副本`,
            x: cur.x + 32,
            y: cur.y + 32,
          };
          setSelectedId(dup.id);
          return [...prev, dup];
        });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        setIsPanning(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onChangeLayers, selectedId]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2;
      const my = e.clientY - rect.top - rect.height / 2;
      const factor = Math.exp(-e.deltaY * 0.0015);
      const nextZ = clamp(zoom * factor, 0.15, 6);
      if (nextZ === zoom) return;
      const ratio = nextZ / zoom;
      setZoom(nextZ);
      setPan({ x: mx - (mx - pan.x) * ratio, y: my - (my - pan.y) * ratio });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, pan]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (spacePressed || e.button === 1) {
      e.preventDefault();
      setIsPanning(true);
      dragRef.current = {
        ...dragRef.current,
        mode: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
      return;
    }

    if (e.button !== 0) return;
    const [ax, ay] = screenToArtboard(e.clientX, e.clientY);
    const { fitScale } = getTransformMetrics();
    const effScale = fitScale * zoom;

    // 1. Check if clicking a corner gizmo handle of the currently selected unlocked layer!
    const curSel = layers.find((l) => l.id === selectedId);
    if (curSel && curSel.visible && !curSel.locked) {
      const [lw, lh] = getLayerLocalSize(curSel);
      const boxW = lw * curSel.scale * 0.78;
      const boxH = lh * curSel.scale * 0.78;
      const rad = -(curSel.rotateDeg || 0) * DEG2RAD;
      const dx = ax - curSel.x;
      const dy = ay - curSel.y;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);

      const corners: Array<[number, number]> = [
        [-boxW / 2, -boxH / 2],
        [boxW / 2, -boxH / 2],
        [boxW / 2, boxH / 2],
        [-boxW / 2, boxH / 2],
      ];
      const hitThreshold = 18 / effScale;
      const hitCorner = corners.some(([cx, cy]) => Math.hypot(lx - cx, ly - cy) <= hitThreshold);

      if (hitCorner || e.altKey) {
        dragRef.current = {
          ...dragRef.current,
          mode: 'scaleRotate',
          layerId: curSel.id,
          startClientX: ax,
          startClientY: ay,
          startLayerX: curSel.x,
          startLayerY: curSel.y,
          startScale: curSel.scale,
          startRotate: curSel.rotateDeg,
          startAngleRad: Math.atan2(ay - curSel.y, ax - curSel.x),
          startDist: Math.max(20, Math.hypot(ax - curSel.x, ay - curSel.y)),
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        return;
      }
    }

    // 2. Hit-test visible unlocked layers from top-most to bottom-most
    let picked: ComposerLayer | null = null;
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      if (!l.visible) continue;
      const [lw, lh] = getLayerLocalSize(l);
      const halfW = lw * l.scale * 0.42;
      const halfH = lh * l.scale * 0.42;
      const rad = -(l.rotateDeg || 0) * DEG2RAD;
      const dx = ax - l.x;
      const dy = ay - l.y;
      const lx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ly = dx * Math.sin(rad) + dy * Math.cos(rad);
      if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfH) {
        picked = l;
        break;
      }
    }

    if (picked) {
      setSelectedId(picked.id);
      if (!picked.locked) {
        dragRef.current = {
          ...dragRef.current,
          mode: 'moveLayer',
          layerId: picked.id,
          startClientX: ax,
          startClientY: ay,
          startLayerX: picked.x,
          startLayerY: picked.y,
        };
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
      }
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const st = dragRef.current;
    if (st.mode === 'none') return;

    if (st.mode === 'pan') {
      setPan({
        x: st.startPanX + (e.clientX - st.startClientX),
        y: st.startPanY + (e.clientY - st.startClientY),
      });
      return;
    }

    const [ax, ay] = screenToArtboard(e.clientX, e.clientY);
    if (st.mode === 'moveLayer' && st.layerId) {
      const nx = Math.round(st.startLayerX + (ax - st.startClientX));
      const ny = Math.round(st.startLayerY + (ay - st.startClientY));
      onChangeLayers((prev) =>
        prev.map((l) => (l.id === st.layerId ? { ...l, x: nx, y: ny } : l))
      );
    } else if (st.mode === 'scaleRotate' && st.layerId) {
      const dist = Math.max(15, Math.hypot(ax - st.startLayerX, ay - st.startLayerY));
      const nextScale = Number(clamp(st.startScale * (dist / st.startDist), 0.12, 4).toFixed(2));
      const curAng = Math.atan2(ay - st.startLayerY, ax - st.startLayerX);
      let deltaDeg = ((curAng - st.startAngleRad) * 180) / Math.PI;
      if (deltaDeg > 180) deltaDeg -= 360;
      if (deltaDeg < -180) deltaDeg += 360;
      const nextRot = e.shiftKey
        ? Math.round((st.startRotate + deltaDeg) / 15) * 15
        : Math.round(st.startRotate + deltaDeg);

      onChangeLayers((prev) =>
        prev.map((l) =>
          l.id === st.layerId ? { ...l, scale: nextScale, rotateDeg: nextRot } : l
        )
      );
    }
  };

  const handleCanvasPointerUp = () => {
    dragRef.current.mode = 'none';
    setIsPanning(false);
  };

  // Layer Operations
  const selectedLayer = layers.find((l) => l.id === selectedId) || null;
  const selectedGen: GeneratorDefinition | null =
    selectedLayer?.kind === 'generator' && selectedLayer.generatorId
      ? GENERATOR_MAP.get(selectedLayer.generatorId) || null
      : null;

  const updateLayer = (id: string, patch: Partial<ComposerLayer>) => {
    onChangeLayers((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleMoveLayerOrder = (id: string, dir: 'up' | 'down') => {
    onChangeLayers((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx < 0) return prev;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleDuplicateLayer = (layer: ComposerLayer) => {
    const cloned: ComposerLayer = {
      ...JSON.parse(JSON.stringify(layer)),
      id: makeLayerId(),
      name: `${layer.name} 副本`,
      x: layer.x + 36,
      y: layer.y + 36,
    };
    onChangeLayers((prev) => [...prev, cloned]);
    setSelectedId(cloned.id);
    onToast(`已复制图层：${layer.name}`);
  };

  const handleDeleteLayer = (id: string) => {
    onChangeLayers((prev) => prev.filter((l) => l.id !== id));
    onToast('已删除图层');
  };

  const handleAddGeneratorLayer = (genId: string) => {
    const newL = createGeneratorLayer(genId, artboard.width, artboard.height);
    const gen = GENERATOR_MAP.get(genId);
    if (gen && lockedPaletteColors) {
      newL.params = applyPaletteToGeneratorParams(gen, newL.params || {}, lockedPaletteColors);
    }
    onChangeLayers((prev) => [...prev, newL]);
    setSelectedId(newL.id);
    setAddMenuOpen(false);
    onToast(`已添加矢量图层：${newL.name}`);
  };

  const handleUploadStandeeFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        imageCacheRef.current.set(dataUrl, img);
        const fitRatio = Math.min(
          (artboard.width * 0.72) / Math.max(1, img.width),
          (artboard.height * 0.82) / Math.max(1, img.height),
          1.2
        );
        const newLayer: ComposerLayer = {
          id: makeLayerId(),
          name: `立绘/参考图 · ${file.name.replace(/\.[^.]+$/, '')}`,
          kind: 'image',
          visible: true,
          locked: false,
          x: artboard.width / 2,
          y: artboard.height / 2,
          scale: Number(fitRatio.toFixed(2)),
          rotateDeg: 0,
          flipX: false,
          opacity: 100,
          blendMode: 'source-over',
          imageDataUrl: dataUrl,
          imageWidth: img.width,
          imageHeight: img.height,
        };
        onChangeLayers((prev) => [...prev, newLayer]);
        setSelectedId(newLayer.id);
        onToast(`已导入图片图层：${file.name}`);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Studio Magic: One-Click Global Palette Harmonizer across ALL unlocked vector layers!
  const handleUnifyAllLayerColors = () => {
    if (lockedPaletteColors) {
      onChangeLayers((prev) =>
        prev.map((layer) => {
          if (layer.locked || layer.kind !== 'generator' || !layer.generatorId) return layer;
          const gen = GENERATOR_MAP.get(layer.generatorId);
          if (!gen) return layer;
          return {
            ...layer,
            params: applyPaletteToGeneratorParams(
              gen,
              { ...gen.defaultParams, ...(layer.params || {}) },
              lockedPaletteColors
            ),
          };
        })
      );
      onToast('全画板已统一为全局锁定配色');
      return;
    }
    const scheme = synthesizeAestheticScheme(() => Math.random());
    onChangeLayers((prev) =>
      prev.map((layer, idx) => {
        if (layer.locked || layer.kind !== 'generator' || !layer.generatorId) return layer;
        const gen = GENERATOR_MAP.get(layer.generatorId);
        if (!gen) return layer;
        const nextParams = { ...gen.defaultParams, ...(layer.params || {}) };
        let colorIdx = 0;
        for (const def of gen.params) {
          if (def.type !== 'color') continue;
          const role = def.colorRole;
          if (role === 'ink') nextParams[def.key] = scheme.ink;
          else if (role === 'sticker') nextParams[def.key] = scheme.sticker;
          else if (role === 'bg') nextParams[def.key] = scheme.bg;
          else if (role === 'accent') nextParams[def.key] = scheme.accent;
          else if (role === 'secondary') nextParams[def.key] = scheme.secondary;
          else if (role === 'primary') {
            // Alternate primary / secondary gently across layers so stacked elements separate cleanly!
            nextParams[def.key] = idx % 3 === 1 ? scheme.secondary : scheme.primary;
          } else {
            nextParams[def.key] = scheme.colors[(idx + colorIdx++) % scheme.colors.length];
          }
        }
        return { ...layer, params: nextParams };
      })
    );
    onToast(`全画板已统一为美学配色 · ${scheme.name}`);
  };

  const handleRandomizeSingleLayer = (layer: ComposerLayer) => {
    if (layer.kind !== 'generator' || !layer.generatorId) return;
    const gen = GENERATOR_MAP.get(layer.generatorId);
    if (!gen) return;
    const res = randomizeGeneratorState(
      gen,
      { ...gen.defaultParams, ...(layer.params || {}) },
      layer.interactiveState || {},
      false,
      lockedPaletteColors ? { palette: lockedPaletteColors } : undefined
    );
    updateLayer(layer.id, {
      params: res.params,
      interactiveState: res.interactiveState,
    });
    onToast(`已随机图层「${layer.name}」`);
  };

  // Build Collision-Free Multi-Layer Grouped SVG!
  const buildCompositeLayeredSvg = useCallback((): string => {
    const allDefs: string[] = [];
    const groupBlocks: string[] = [];

    const solidBg =
      canvasTheme === 'solid-dark'
        ? '#09090b'
        : canvasTheme === 'solid-light'
          ? '#ffffff'
          : undefined;

    layers.forEach((layer, idx) => {
      if (!layer.visible) return;
      const [lw, lh] = getLayerLocalSize(layer);
      const sx = layer.flipX ? -layer.scale : layer.scale;
      const sy = layer.scale;
      const safeName = layer.name.replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]+/g, '_');
      const groupId = `Layer_${idx + 1}_${safeName}`;
      const tf = `translate(${fmt(layer.x)} ${fmt(layer.y)}) rotate(${fmt(layer.rotateDeg)}) scale(${fmt(sx)} ${fmt(sy)}) translate(${fmt(-lw / 2)} ${fmt(-lh / 2)})`;
      const alphaAttr =
        (layer.opacity ?? 100) < 100
          ? ` opacity="${fmt(clamp((layer.opacity ?? 100) / 100, 0, 1))}"`
          : '';
      const blendStyle =
        layer.blendMode && layer.blendMode !== 'source-over'
          ? ` style="mix-blend-mode:${layer.blendMode}"`
          : '';

      if (layer.kind === 'image' && layer.imageDataUrl) {
        groupBlocks.push(
          `  <g id="${groupId}" transform="${tf}"${alphaAttr}${blendStyle}>\n    <image href="${layer.imageDataUrl}" width="${lw}" height="${lh}" />\n  </g>`
        );
      } else if (layer.kind === 'generator') {
        const sc = builtScenesMap.get(layer.id);
        if (!sc) return;
        const rawSvg = sc.toSvgString();
        const { defsXml, bodyXml } = extractPrefixedSvgFragment(rawSvg, `L${idx + 1}`);
        if (defsXml) allDefs.push(defsXml);
        groupBlocks.push(
          `  <g id="${groupId}" transform="${tf}"${alphaAttr}${blendStyle}>\n    ${bodyXml}\n  </g>`
        );
      }
    });

    const out: string[] = [];
    out.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${artboard.width} ${artboard.height}" width="${artboard.width}" height="${artboard.height}">`
    );
    if (allDefs.length > 0) {
      out.push('  <defs>');
      out.push('    ' + allDefs.join('\n    '));
      out.push('  </defs>');
    }
    if (solidBg) {
      out.push(`  <rect width="${artboard.width}" height="${artboard.height}" fill="${solidBg}" />`);
    }
    out.push(...groupBlocks);
    out.push('</svg>');
    return out.join('\n');
  }, [artboard.width, artboard.height, builtScenesMap, canvasTheme, getLayerLocalSize, layers]);

  const handleExportCompositePng = async (scale: number, toClipboard = false) => {
    const off = document.createElement('canvas');
    off.width = Math.round(artboard.width * scale);
    off.height = Math.round(artboard.height * scale);
    const ctx = off.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);

    const solidBg =
      canvasTheme === 'solid-dark'
        ? '#09090b'
        : canvasTheme === 'solid-light'
          ? '#ffffff'
          : undefined;
    renderCompositionToContext(ctx, solidBg);

    const blob: Blob | null = await new Promise((res) => off.toBlob(res, 'image/png'));
    if (!blob) {
      onToast('图片生成失败');
      return;
    }

    if (toClipboard) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        onToast('已复制合成 2x 透明 PNG 到剪贴板（可直接 Ctrl+V 粘贴进 PS）');
      } catch {
        onToast('当前浏览器限制剪贴板图片写入，请点击保存 PNG');
      }
      setPngMenuOpen(false);
      return;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vecforge-composition-${artboard.width}x${artboard.height}@${scale}x.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 3000);
    onToast(`已导出 ${scale}x 透明合成 PNG (${off.width}×${off.height})`);
    setPngMenuOpen(false);
  };

  const renderInlineParam = (layer: ComposerLayer, gen: GeneratorDefinition, def: ParamDef) => {
    const curParams = { ...gen.defaultParams, ...(layer.params || {}) };
    const val = curParams[def.key];
    const setParam = (k: string, v: any) => {
      updateLayer(layer.id, {
        params: { ...curParams, [k]: v },
      });
    };

    switch (def.type) {
      case 'slider':
        return (
          <div key={def.key} className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300">{def.label}</span>
              <span className="font-mono text-zinc-400">
                {val}
                {def.unit || ''}
              </span>
            </div>
            <input
              type="range"
              min={def.min}
              max={def.max}
              step={def.step}
              value={val}
              onChange={(e) => setParam(def.key, Number(e.target.value))}
              className="w-full block"
            />
          </div>
        );
      case 'segmented':
        {
          const hasPreviews = def.options.some((opt) => Boolean(opt.previewPath));
          return (
            <div key={def.key} className="space-y-1">
              <div className="text-[11px] text-zinc-300">{def.label}</div>
              <div
                className="grid gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(4, def.options.length)}, minmax(0, 1fr))`,
                }}
              >
                {def.options.map((opt) => (
                  <button
                    key={String(opt.value)}
                    type="button"
                    title={opt.label}
                    onClick={() => setParam(def.key, opt.value)}
                    className={`${
                      hasPreviews
                        ? 'py-1.5 px-1 flex flex-col items-center justify-center gap-0.5'
                        : 'py-1 px-1.5'
                    } rounded text-[10px] font-medium truncate cursor-pointer min-w-0 ${
                      val === opt.value
                        ? 'bg-indigo-500 text-white'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {hasPreviews && opt.previewPath && (
                      <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                        <path d={opt.previewPath} fill="currentColor" />
                      </svg>
                    )}
                    <span className="block truncate max-w-full leading-none">{opt.label}</span>
                  </button>
                ))}
              </div>
              {def.description && (
                <p className="text-[10px] leading-relaxed text-zinc-500">{def.description}</p>
              )}
            </div>
          );
        }
      case 'select':
        return (
          <div key={def.key} className="space-y-1">
            <div className="text-[11px] text-zinc-300">{def.label}</div>
            <select
              value={val}
              onChange={(e) => setParam(def.key, e.target.value)}
              className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-100"
            >
              {def.options.map((opt) => (
                <option key={String(opt.value)} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {def.description && (
              <p className="text-[10px] leading-relaxed text-zinc-500">{def.description}</p>
            )}
          </div>
        );
      case 'boolean':
        return (
          <div key={def.key} className="flex items-center justify-between py-0.5">
            <span className="text-[11px] text-zinc-300">{def.label}</span>
            <button
              type="button"
              onClick={() => setParam(def.key, !val)}
              className={`w-8 h-4.5 rounded-full relative transition-colors cursor-pointer ${
                val ? 'bg-indigo-500' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-3.5 h-3.5 rounded-full bg-white transition-transform ${
                  val ? 'translate-x-3.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        );
      case 'color':
        return (
          <div key={def.key} className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-300">{def.label}</span>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={val}
                onChange={(e) => setParam(def.key, e.target.value)}
                className="w-5 h-5 rounded cursor-pointer border border-zinc-700 bg-transparent p-0"
              />
              <input
                type="text"
                value={val}
                onChange={(e) => setParam(def.key, e.target.value)}
                className="w-18 px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[10px] font-mono text-zinc-200 uppercase"
              />
            </div>
          </div>
        );
      case 'text':
        return (
          <div key={def.key} className="space-y-1">
            <div className="text-[11px] text-zinc-300">{def.label}</div>
            <input
              type="text"
              value={val}
              placeholder={def.placeholder}
              onChange={(e) => setParam(def.key, e.target.value)}
              className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-[11px] font-mono text-zinc-100"
            />
          </div>
        );
      case 'seed':
        return (
          <div key={def.key} className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-300">{def.label}</span>
            <button
              type="button"
              onClick={() => setParam(def.key, Math.floor(Math.random() * 99999) + 1)}
              className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
            >
              #{val} · 换种子
            </button>
          </div>
        );
      case 'image': {
        const imgData = layer.images?.[def.key];
        const setImage = (next: SampledImageData | undefined) => {
          updateLayer(layer.id, {
            images: { ...(layer.images || {}), [def.key]: next },
          });
        };
        return (
          <div
            key={def.key}
            className="space-y-1.5 p-2 rounded-lg bg-zinc-950/70 border border-zinc-800"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-300">{def.label}</span>
              {imgData && (
                <button
                  type="button"
                  onClick={() => setImage(undefined)}
                  className="text-[10px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  移除
                </button>
              )}
            </div>
            {imgData ? (
              <div className="flex items-center gap-2">
                <img
                  src={imgData.url}
                  alt={imgData.name}
                  className="w-10 h-10 rounded-md object-cover border border-zinc-700 bg-zinc-900"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-zinc-200 truncate">{imgData.name}</div>
                  <div className="text-[10px] text-zinc-500">已载入，可重新选择</div>
                </div>
                <label className="text-[10px] text-indigo-300 hover:text-indigo-200 cursor-pointer shrink-0">
                  更换
                  <input
                    type="file"
                    accept={def.accept || 'image/*'}
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      try {
                        const sampled = await loadAndSampleImage(file, def.sampleResolution ?? 192);
                        setImage(sampled);
                        onToast(`已加载图片：${file.name}`);
                      } catch {
                        onToast('无法读取该图片，请重试');
                      }
                    }}
                  />
                </label>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-1.5 py-2 px-2 rounded-md border border-dashed border-zinc-700 hover:border-indigo-500 text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>点击上传本地图片</span>
                <input
                  type="file"
                  accept={def.accept || 'image/*'}
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const sampled = await loadAndSampleImage(file, def.sampleResolution ?? 192);
                      setImage(sampled);
                      onToast(`已加载图片：${file.name}`);
                    } catch {
                      onToast('无法读取该图片，请重试');
                    }
                  }}
                />
              </label>
            )}
            {def.description && (
              <p className="text-[10px] leading-relaxed text-zinc-500">{def.description}</p>
            )}
          </div>
        );
      }
      default:
        return null;
    }
  };

  const bgClass =
    canvasTheme === 'checker-light' || canvasTheme === 'solid-light'
      ? 'checkerboard-light'
      : 'checkerboard-dark';

  const filteredAddGenerators = GENERATORS.filter((g) => {
    if (!addFilter.trim()) return true;
    const q = addFilter.trim().toLowerCase();
    return g.name.toLowerCase().includes(q) || g.enName.toLowerCase().includes(q);
  });

  const layeredSvgPreview = svgModalOpen ? buildCompositeLayeredSvg() : '';

  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden select-none">
      {/* Top Studio Composer Bar */}
      <header className="h-13 shrink-0 bg-zinc-950 border-b border-zinc-800/90 flex items-center justify-between px-3.5 gap-3 z-30">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToGallery}
            className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>素材总览</span>
          </button>

          <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-indigo-500/12 border border-indigo-500/30">
            <Layers className="w-3.5 h-3.5 text-indigo-400" />
            <span className="text-xs font-semibold text-indigo-200">多层自由拼装叠放台</span>
          </div>

          {/* Artboard Aspect Ratio Switcher */}
          <select
            value={artboard.id}
            onChange={(e) => {
              const nextAb =
                ARTBOARD_PRESETS.find((a) => a.id === e.target.value) || ARTBOARD_PRESETS[1];
              const rx = nextAb.width / artboard.width;
              const ry = nextAb.height / artboard.height;
              onChangeArtboard(nextAb);
              onChangeLayers((prev) =>
                prev.map((l) => ({
                  ...l,
                  x: Math.round(l.x * rx),
                  y: Math.round(l.y * ry),
                }))
              );
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="h-8 px-2 rounded-lg bg-zinc-900 border border-zinc-700/80 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            {ARTBOARD_PRESETS.map((ab) => (
              <option key={ab.id} value={ab.id}>
                画幅 · {ab.label}
              </option>
            ))}
          </select>
        </div>

        {/* Right Global Actions & Export */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleUnifyAllLayerColors}
            className="h-8 px-3 rounded-lg bg-gradient-to-r from-indigo-600/90 to-fuchsia-600/90 hover:from-indigo-500 hover:to-fuchsia-500 text-xs font-medium text-white flex items-center gap-1.5 shadow-md cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5" />
            <span>全画板统一美学配色</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono text-zinc-300 cursor-pointer"
          >
            {zoom.toFixed(1)}×
          </button>

          <button
            type="button"
            onClick={() => setSvgModalOpen((v) => !v)}
            className="h-8 px-3 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Code2 className="w-3.5 h-3.5 text-sky-400" />
            <span>导出分层 SVG</span>
          </button>

          <div className="relative flex items-center">
            <button
              type="button"
              onClick={() => handleExportCompositePng(2, false)}
              className="h-8 pl-3 pr-2.5 rounded-l-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>导出合成 PNG</span>
            </button>
            <button
              type="button"
              onClick={() => setPngMenuOpen((v) => !v)}
              className="h-8 px-1.5 rounded-r-lg bg-indigo-600 hover:bg-indigo-500 border-l border-indigo-400/30 text-white flex items-center cursor-pointer"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {pngMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 rounded-xl bg-zinc-900 border border-zinc-700 shadow-2xl p-1.5 z-50 space-y-0.5">
                {[1, 2, 4].map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => handleExportCompositePng(sc, false)}
                    className="w-full px-2.5 py-2 rounded-lg hover:bg-zinc-800 text-left flex items-center justify-between text-xs text-zinc-200 cursor-pointer"
                  >
                    <span>导出 {sc}x 透明合成 PNG</span>
                    <span className="text-[10px] font-mono text-zinc-500">
                      {artboard.width * sc}×{artboard.height * sc}
                    </span>
                  </button>
                ))}
                <div className="border-t border-zinc-800 my-1" />
                <button
                  type="button"
                  onClick={() => handleExportCompositePng(2, true)}
                  className="w-full px-2.5 py-2 rounded-lg hover:bg-zinc-800 text-left flex items-center gap-2 text-xs text-sky-300 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>复制 2x PNG 到剪贴板</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main 3-Column Composer Workspace */}
      <div className="flex-1 min-h-0 flex relative">
        {/* LEFT SIDEBAR: Starter Templates + Add Layer + Photoshop-style Layer Stack */}
        <aside className="w-[290px] shrink-0 h-full bg-zinc-900/95 border-r border-zinc-800/90 flex flex-col z-20">
          {/* Starter Multi-Layer Combos */}
          <div className="p-3 border-b border-zinc-800/80 space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
              <span>组合试验构图示例</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'popCollage', label: '波普贴纸横幅' },
                  { id: 'techBanner', label: '机能流线横幅' },
                  { id: 'ornateCard', label: '古典画框背卡' },
                  { id: 'y2kStandee', label: 'Y2K 竖版海报' },
                  { id: 'empty', label: '清空新建画板' },
                ] as const
              ).map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    const built = createStarterTemplate(tpl.id);
                    onChangeArtboard(built.artboard);
                    onChangeLayers(built.layers);
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    onToast(`已载入示例构图：${tpl.label}`);
                  }}
                  className="py-1.5 px-2 rounded-lg bg-zinc-800/90 hover:bg-indigo-500/20 border border-zinc-700/70 hover:border-indigo-500/40 text-[11px] text-zinc-200 transition-colors cursor-pointer truncate"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          </div>

          {/* Add Vector Layer + Upload Standee Image */}
          <div className="p-3 border-b border-zinc-800/80 flex items-center gap-2 relative">
            <button
              type="button"
              onClick={() => setAddMenuOpen((v) => !v)}
              className="flex-1 py-2 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center justify-center gap-1.5 shadow cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>添加矢量素材层</span>
            </button>

            <label className="py-2 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-200 flex items-center gap-1 cursor-pointer">
              <Upload className="w-3.5 h-3.5 text-sky-400" />
              <span>垫立绘</span>
              <input
                type="file"
                accept="image/*"
                onChange={handleUploadStandeeFile}
                className="hidden"
              />
            </label>

            {addMenuOpen && (
              <div className="absolute left-3 right-3 top-full mt-1 max-h-80 rounded-xl bg-zinc-950 border border-zinc-700 shadow-2xl flex flex-col z-40 overflow-hidden">
                <div className="p-2 border-b border-zinc-800">
                  <input
                    type="text"
                    autoFocus
                    value={addFilter}
                    onChange={(e) => setAddFilter(e.target.value)}
                    placeholder={`搜索 ${GENERATORS.length} 种矢量生成器...`}
                    className="w-full px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="overflow-y-auto p-1.5 space-y-0.5">
                  {filteredAddGenerators.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => handleAddGeneratorLayer(g.id)}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-indigo-500/20 text-left flex items-center justify-between text-xs text-zinc-200 cursor-pointer"
                    >
                      <span className="truncate font-medium">{g.name}</span>
                      <span className="text-[10px] font-mono text-zinc-500">{g.enName}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Layer List (Top of stack shown first, matching PS/Figma!) */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            <div className="flex items-center justify-between px-1 pb-1 text-[11px] text-zinc-500">
              <span>图层叠放栈（上层遮挡下层）</span>
              <span>{layers.length} 层</span>
            </div>

            {layers.length === 0 && (
              <div className="py-12 text-center text-xs text-zinc-500 px-4 leading-relaxed">
                画板暂无图层，点击上方「添加矢量素材层」或导入角色透明立绘开始叠放创作吧
              </div>
            )}

            {[...layers].reverse().map((layer) => {
              const active = layer.id === selectedId;
              return (
                <div
                  key={layer.id}
                  onClick={() => setSelectedId(layer.id)}
                  className={`p-2 rounded-xl border transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-500/15 border-indigo-500/60 shadow-sm'
                      : 'bg-zinc-950/60 border-zinc-800/80 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-zinc-100 truncate">{layer.name}</div>
                      <div className="text-[10px] font-mono text-zinc-500 truncate">
                        {layer.kind === 'image' ? '本地立绘 / 贴图' : layer.generatorId} ·{' '}
                        {Math.round(layer.scale * 100)}%
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        title="上移一层"
                        onClick={() => handleMoveLayerOrder(layer.id, 'up')}
                        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="下移一层"
                        onClick={() => handleMoveLayerOrder(layer.id, 'down')}
                        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title={layer.visible ? '隐藏图层' : '显示图层'}
                        onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
                      >
                        {layer.visible ? (
                          <Eye className="w-3 h-3" />
                        ) : (
                          <EyeOff className="w-3 h-3 text-zinc-600" />
                        )}
                      </button>
                      <button
                        type="button"
                        title={layer.locked ? '解锁图层' : '锁定位置防误触'}
                        onClick={() => updateLayer(layer.id, { locked: !layer.locked })}
                        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-amber-300 cursor-pointer"
                      >
                        {layer.locked ? (
                          <Lock className="w-3 h-3 text-amber-400" />
                        ) : (
                          <Unlock className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        title="复制该图层"
                        onClick={() => handleDuplicateLayer(layer)}
                        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-sky-300 cursor-pointer"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="删除图层"
                        onClick={() => handleDeleteLayer(layer.id)}
                        className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Preview Canvas Theme */}
          <div className="p-3 border-t border-zinc-800/80 grid grid-cols-4 gap-1">
            {(
              [
                { id: 'checker-dark', label: '深透明' },
                { id: 'checker-light', label: '浅透明' },
                { id: 'solid-dark', label: '纯黑底' },
                { id: 'solid-light', label: '纯白底' },
              ] as const
            ).map((th) => (
              <button
                key={th.id}
                type="button"
                onClick={() => onChangeCanvasTheme(th.id)}
                className={`py-1 rounded text-[10px] border cursor-pointer ${
                  canvasTheme === th.id
                    ? 'bg-zinc-800 border-indigo-500 text-white'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-400'
                }`}
              >
                {th.label}
              </button>
            ))}
          </div>
        </aside>

        {/* CENTER: Interactive Multi-Layer Artboard */}
        <div ref={containerRef} className={`relative flex-1 h-full overflow-hidden ${bgClass}`}>
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerUp}
            onPointerCancel={handleCanvasPointerUp}
            className={`w-full h-full block touch-none ${
              isPanning
                ? 'cursor-grabbing'
                : spacePressed
                  ? 'cursor-grab'
                  : 'cursor-move'
            }`}
          />

          <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 px-3.5 py-1.5 rounded-full bg-zinc-900/85 backdrop-blur-md border border-zinc-800 text-[11px] text-zinc-300 pointer-events-none shadow-lg whitespace-nowrap">
            点选画布图层直接拖拽移动 · 拖蓝框四角圆点可自由缩放旋转 (按住 Shift 15° 吸附) · Space 平移 ·{' '}
            {artboard.width}×{artboard.height}
          </div>
        </div>

        {/* RIGHT SIDEBAR: Selected Layer Transform + Live Generator Parameter Inspector */}
        <aside className="w-[310px] shrink-0 h-full bg-zinc-900/95 border-l border-zinc-800/90 flex flex-col z-20">
          {!selectedLayer ? (
            <div className="p-6 text-xs text-zinc-500 text-center my-auto">
              在左侧图层栈或画布中选中任意图层，即可在此实时调节位置、旋转缩放与内部矢量参数
            </div>
          ) : (
            <>
              <div className="px-4 py-3 border-b border-zinc-800/80 space-y-2">
                <input
                  type="text"
                  value={selectedLayer.name}
                  onChange={(e) => updateLayer(selectedLayer.id, { name: e.target.value })}
                  className="w-full px-2 py-1 rounded bg-zinc-950 border border-zinc-800 text-xs font-semibold text-white focus:outline-none focus:border-indigo-500"
                />

                {selectedGen && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRandomizeSingleLayer(selectedLayer)}
                      className="flex-1 py-1.5 px-2 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-500/40 text-[11px] font-medium text-indigo-200 flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Shuffle className="w-3 h-3" />
                      <span>单层随机灵感</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenGeneratorStudio(selectedGen.id, selectedLayer)}
                      title="打开单品工作台使用画布多笔手绘或控制点交互"
                      className="py-1.5 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>单品台精修</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-4">
                {/* Layer Transform Box */}
                <div className="p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/90 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-300">图层变换与叠放混合</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        title="水平翻转镜像"
                        onClick={() =>
                          updateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX })
                        }
                        className={`p-1 rounded border text-[10px] cursor-pointer ${
                          selectedLayer.flipX
                            ? 'bg-indigo-500/25 border-indigo-500 text-indigo-200'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                        }`}
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="画板居中复位"
                        onClick={() =>
                          updateLayer(selectedLayer.id, {
                            x: artboard.width / 2,
                            y: artboard.height / 2,
                            rotateDeg: 0,
                          })
                        }
                        className="p-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 cursor-pointer"
                      >
                        <Crosshair className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <label className="flex items-center justify-between bg-zinc-900 px-2 py-1 rounded border border-zinc-800">
                      <span className="text-zinc-500">X</span>
                      <input
                        type="number"
                        value={Math.round(selectedLayer.x)}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { x: Number(e.target.value) || 0 })
                        }
                        className="w-16 text-right bg-transparent font-mono text-zinc-100 focus:outline-none"
                      />
                    </label>
                    <label className="flex items-center justify-between bg-zinc-900 px-2 py-1 rounded border border-zinc-800">
                      <span className="text-zinc-500">Y</span>
                      <input
                        type="number"
                        value={Math.round(selectedLayer.y)}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { y: Number(e.target.value) || 0 })
                        }
                        className="w-16 text-right bg-transparent font-mono text-zinc-100 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">缩放比例</span>
                      <span className="font-mono text-zinc-300">
                        {Math.round(selectedLayer.scale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={280}
                      step={2}
                      value={Math.round(selectedLayer.scale * 100)}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { scale: Number(e.target.value) / 100 })
                      }
                      className="w-full block"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-zinc-400">旋转角度</span>
                      <span className="font-mono text-zinc-300">{selectedLayer.rotateDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={-180}
                      max={180}
                      step={1}
                      value={selectedLayer.rotateDeg}
                      onChange={(e) =>
                        updateLayer(selectedLayer.id, { rotateDeg: Number(e.target.value) })
                      }
                      className="w-full block"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 items-center pt-0.5">
                    <div className="space-y-1">
                      <div className="text-[10px] text-zinc-400">
                        不透明度 {selectedLayer.opacity}%
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={100}
                        step={5}
                        value={selectedLayer.opacity}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, { opacity: Number(e.target.value) })
                        }
                        className="w-full block"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="text-[10px] text-zinc-400">图层混合模式</div>
                      <select
                        value={selectedLayer.blendMode || 'source-over'}
                        onChange={(e) =>
                          updateLayer(selectedLayer.id, {
                            blendMode: e.target.value as ComposerBlendMode,
                          })
                        }
                        className="w-full px-1.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200"
                      >
                        <option value="source-over">正常叠放</option>
                        <option value="multiply">正片叠底</option>
                        <option value="screen">滤色提亮</option>
                        <option value="overlay">叠加对比</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Inline Generator Presets + Fade + Params! */}
                {selectedGen && (
                  <div className="space-y-3.5">
                    {selectedGen.presets && selectedGen.presets.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] font-medium text-zinc-400">该层快速预设</div>
                        <div className="flex flex-wrap gap-1">
                          {selectedGen.presets.map((pr) => (
                            <button
                              key={pr.name}
                              type="button"
                              onClick={() =>
                                updateLayer(selectedLayer.id, {
                                  params: (() => {
                                    const merged = {
                                      ...selectedGen.defaultParams,
                                      ...pr.params,
                                    };
                                    return lockedPaletteColors
                                      ? applyPaletteToGeneratorParams(
                                          selectedGen,
                                          merged,
                                          lockedPaletteColors
                                        )
                                      : merged;
                                  })(),
                                  ...(pr.interactiveState
                                    ? {
                                        interactiveState: JSON.parse(
                                          JSON.stringify(pr.interactiveState)
                                        ),
                                      }
                                    : {}),
                                })
                              }
                              className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-indigo-500/20 border border-zinc-700 text-[10px] text-zinc-200 cursor-pointer"
                            >
                              {pr.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Quick Per-Layer Fade Switch */}
                    <div className="space-y-1">
                      <div className="text-[11px] text-zinc-400">单层边缘消散渐隐</div>
                      <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800">
                        {(
                          [
                            { id: 'none', label: '无' },
                            { id: 'linear', label: '单向' },
                            { id: 'bilateral', label: '两端' },
                            { id: 'radial', label: '四周' },
                            { id: 'radialHollow', label: '镂空' },
                          ] as const
                        ).map((fm) => {
                          const curFade = (selectedLayer.params?._fadeMode ||
                            'none') as SceneFadeMode;
                          return (
                            <button
                              key={fm.id}
                              type="button"
                              onClick={() =>
                                updateLayer(selectedLayer.id, {
                                  params: {
                                    ...selectedGen.defaultParams,
                                    ...(selectedLayer.params || {}),
                                    _fadeMode: fm.id,
                                  },
                                })
                              }
                              className={`py-1 rounded text-[10px] cursor-pointer ${
                                curFade === fm.id
                                  ? 'bg-indigo-500 text-white'
                                  : 'text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {fm.label}
                            </button>
                          );
                        })}
                      </div>
                      {selectedLayer.params?._fadeMode && selectedLayer.params._fadeMode !== 'none' && (
                        <>
                          <FadeStyleControl params={selectedLayer.params}
                            onChange={(key, value) => updateLayer(selectedLayer.id, {
                              params: { ...selectedLayer.params, [key]: value },
                            })} />
                          {selectedLayer.params._fadeRender === 'itemGradient' &&
                            selectedLayer.params._fadeItemDirection === 'angle' &&
                            ['linear', 'bilateral'].includes(selectedLayer.params._fadeMode) && (
                              <input type="range" aria-label="图元渐变角度" min={-180} max={180} step={5}
                                className="w-full" value={selectedLayer.params._fadeAngle ?? 90}
                                onChange={e => updateLayer(selectedLayer.id, {
                                  params: { ...selectedLayer.params, _fadeAngle: Number(e.target.value) },
                                })} />
                            )}
                        </>
                      )}
                    </div>

                    <div className="border-t border-zinc-800/80 pt-3 space-y-3">
                      <div className="text-[11px] font-semibold text-zinc-300">
                        内部矢量参数 ({selectedGen.name})
                      </div>
                      {selectedGen.params
                        .filter((def) =>
                          def.visibleWhen
                            ? def.visibleWhen({
                                ...selectedGen.defaultParams,
                                ...(selectedLayer.params || {}),
                              })
                            : true
                        )
                        .map((def) => renderInlineParam(selectedLayer, selectedGen, def))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {/* Layered SVG Code & Download Modal */}
      {svgModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-zinc-900 border border-zinc-700 p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  导出多层独立编组 SVG（Illustrator / Figma / PS 矢量直读）
                </h3>
                <p className="text-[11px] text-zinc-400">
                  每个图层已自动打包为独立 &lt;g id=&quot;Layer_...&quot;&gt; 编组并隔离渐变/蒙版 ID 零冲突
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSvgModalOpen(false)}
                className="px-2 py-1 rounded bg-zinc-800 text-xs text-zinc-300 hover:text-white cursor-pointer"
              >
                关闭
              </button>
            </div>

            <div className="max-h-64 overflow-auto rounded-xl bg-zinc-950 border border-zinc-800 p-3">
              <pre className="text-[11px] font-mono text-zinc-300 whitespace-pre-wrap break-all select-all">
                {layeredSvgPreview}
              </pre>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(layeredSvgPreview);
                  if (ok) {
                    setCopiedSvg(true);
                    setTimeout(() => setCopiedSvg(false), 1800);
                    onToast('已复制分层 SVG 到剪贴板（可直接粘贴进 Figma 解组编辑！）');
                  }
                }}
                className="flex-1 h-9 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedSvg ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedSvg ? '已复制' : '复制分层 SVG 粘贴至 Figma'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  downloadSvgFile(
                    layeredSvgPreview,
                    `layered-composition-${artboard.width}x${artboard.height}.svg`
                  );
                  onToast('已下载多层编组 SVG 文件');
                  setSvgModalOpen(false);
                }}
                className="flex-1 h-9 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>下载分层 .svg 文件</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
