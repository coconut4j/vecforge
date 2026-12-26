import { Effects, type Mode } from './effects/Effects';
import { BurstView } from './burst/BurstView';
import { GlassView } from './glass/GlassView';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Layers } from 'lucide-react';
import { displayCategory, GENERATORS, GENERATOR_MAP } from './generators';
import { OutlineView } from './components/OutlineView';
import { CATEGORIES, GalleryView } from './components/GalleryView';
import { CanvasTheme, ParamSidebar } from './components/ParamSidebar';
import { InteractiveCanvas } from './components/InteractiveCanvas';
import { ExportToolbar } from './components/ExportToolbar';
import { GlobalPaletteDock } from './components/GlobalPaletteDock';
import {
  ARTBOARD_PRESETS,
  ArtboardPreset,
  ComposerLayer,
  ComposerView,
  createStarterTemplate,
  makeLayerId,
} from './components/ComposerView';
import {
  GeneratorInteractiveEvent,
  PresetItem,
  SampledImageData,
} from './core/types';
import { applyPaletteToGeneratorParams, randomizeGeneratorState } from './core/aesthetics';
import {
  createGlobalPalette,
  GlobalPaletteState,
  loadPaletteState,
  savePaletteState,
} from './core/palette';

const CUSTOM_PRESETS_KEY = 'rahoo-custom-presets-v1';

interface GeneratorSnapshot {
  params: Record<string, any>;
  interactiveState: Record<string, any>;
}

interface HistoryStack {
  past: GeneratorSnapshot[];
  future: GeneratorSnapshot[];
}

function cloneSnapshot(snap: GeneratorSnapshot): GeneratorSnapshot {
  try {
    return JSON.parse(JSON.stringify(snap));
  } catch {
    return {
      params: { ...snap.params },
      interactiveState: { ...snap.interactiveState },
    };
  }
}

function loadSavedCustomPresets(): Record<string, PresetItem[]> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCustomPresetsToStorage(data: Record<string, PresetItem[]>) {
  try {
    window.localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or strict file:// privacy errors
  }
}

function applyPaletteToComposerLayers(layers: ComposerLayer[], colors: string[]): ComposerLayer[] {
  return layers.map((layer) => {
    if (layer.kind !== 'generator' || !layer.generatorId) return layer;
    const gen = GENERATOR_MAP.get(layer.generatorId);
    if (!gen) return layer;
    return {
      ...layer,
      params: applyPaletteToGeneratorParams(
        gen,
        { ...gen.defaultParams, ...(layer.params || {}) },
        colors
      ),
    };
  });
}

function readInitialRouteFromHash(): { mode: Mode | 'burst' | 'glass' | 'outline' | 'gallery' | 'composer' | 'generator'; genId: string | null } {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash === 'warp'||hash==='metal'||hash==='type') return {mode:hash,genId:null};
  if (hash === 'burst') return { mode: 'burst', genId: null };
  if (hash === 'glass') return { mode: 'glass', genId: null };
  if (hash === 'outline') return { mode: 'outline', genId: null };
  if (!hash) return { mode: 'gallery', genId: null };
  if (hash === 'composer' || hash === 'mode=composer') {
    return { mode: 'composer', genId: null };
  }
  const params = new URLSearchParams(hash);
  const tab = params.get('tab');
  if (tab && GENERATOR_MAP.has(tab)) return { mode: 'generator', genId: tab };
  if (GENERATOR_MAP.has(hash)) return { mode: 'generator', genId: hash };
  return { mode: 'gallery', genId: null };
}

export const App: React.FC = () => {
  const initRoute = readInitialRouteFromHash();
  const [effect,setEffect]=useState<Mode|null>(['warp','metal','type'].includes(initRoute.mode)?initRoute.mode as Mode:null);
  const [burstOpen, setBurstOpen] = useState(initRoute.mode === 'burst');
  const [glassOpen, setGlassOpen] = useState(initRoute.mode === 'glass');
  const [outlineOpen, setOutlineOpen] = useState(initRoute.mode === 'outline');
  const [composerOpen, setComposerOpen] = useState<boolean>(initRoute.mode === 'composer');
  const [activeId, setActiveId] = useState<string | null>(initRoute.genId);
  const [editingComposerLayerId, setEditingComposerLayerId] = useState<string | null>(null);

  const [singleArtboard, setSingleArtboard] = useState<ArtboardPreset>(ARTBOARD_PRESETS[0]);
  const [paletteState, setPaletteState] = useState<GlobalPaletteState>(() => loadPaletteState());
  const activeGlobalPalette = useMemo(
    () => paletteState.palettes.find((p) => p.id === paletteState.activeId) ?? null,
    [paletteState]
  );
  const lockedPaletteColors =
    paletteState.locked && activeGlobalPalette ? activeGlobalPalette.colors : null;

  // Multi-Layer Composer State
  const initialComposer = useMemo(() => createStarterTemplate('techBanner'), []);
  const [composerArtboard, setComposerArtboard] = useState<ArtboardPreset>(
    initialComposer.artboard
  );
  const [composerLayers, setComposerLayers] = useState<ComposerLayer[]>(() => {
    const starter = createStarterTemplate('techBanner');
    const initialActive = paletteState.palettes.find((p) => p.id === paletteState.activeId);
    return paletteState.locked && initialActive
      ? applyPaletteToComposerLayers(starter.layers, initialActive.colors)
      : starter.layers;
  });

  const [paramsByGen, setParamsByGen] = useState<Record<string, Record<string, any>>>(() => {
    const initialActive = paletteState.palettes.find((p) => p.id === paletteState.activeId);
    if (!paletteState.locked || !initialActive) return {};
    const mapped: Record<string, Record<string, any>> = {};
    for (const gen of GENERATORS) {
      mapped[gen.id] = applyPaletteToGeneratorParams(gen, { ...gen.defaultParams }, initialActive.colors);
    }
    return mapped;
  });
  const [interactiveByGen, setInteractiveByGen] = useState<Record<string, Record<string, any>>>({});
  const [imagesByGen, setImagesByGen] = useState<
    Record<string, Record<string, SampledImageData | undefined>>
  >({});
  const [historyByGen, setHistoryByGen] = useState<Record<string, HistoryStack>>({});
  const [customPresetsByGen, setCustomPresetsByGen] = useState<Record<string, PresetItem[]>>(() =>
    loadSavedCustomPresets()
  );

  const [lockColors, setLockColors] = useState(false);
  const [lockStructure, setLockStructure] = useState(false);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [canvasTheme, setCanvasTheme] = useState<CanvasTheme>('checker-dark');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [toast, setToast] = useState<string | null>(null);

  const lastParamPushTimeRef = useRef<number>(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    savePaletteState(paletteState);
  }, [paletteState]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    try {
      if(effect)window.history.replaceState(null,'','#'+effect);
      else if (burstOpen) {
        window.history.replaceState(null, '', '#burst');
      } else if (glassOpen) {
        window.history.replaceState(null, '', '#glass');
      } else if (outlineOpen) {
        window.history.replaceState(null, '', '#outline');
      } else if (composerOpen) {
        window.history.replaceState(null, '', '#composer');
      } else if (activeId) {
        window.history.replaceState(null, '', `#tab=${activeId}`);
      } else if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch {
      // Ignore SecurityError in strict file:// environments
    }
  }, [activeId, composerOpen, outlineOpen, glassOpen, burstOpen,effect]);

  useEffect(() => {
    const onHashChange = () => {
      const r = readInitialRouteFromHash();
      setEffect(['warp','metal','type'].includes(r.mode)?r.mode as Mode:null);
      setBurstOpen(r.mode === 'burst');
      setGlassOpen(r.mode === 'glass');
      setOutlineOpen(r.mode === 'outline');
      setComposerOpen(r.mode === 'composer');
      setActiveId(r.genId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const activeGenerator = activeId ? GENERATOR_MAP.get(activeId) ?? null : null;

  const currentParams = useMemo(() => {
    if (!activeGenerator) return {};
    return {
      ...activeGenerator.defaultParams,
      ...(paramsByGen[activeGenerator.id] || {}),
    };
  }, [activeGenerator, paramsByGen]);

  const currentInteractiveState = useMemo(() => {
    if (!activeGenerator) return {};
    if (interactiveByGen[activeGenerator.id]) {
      return interactiveByGen[activeGenerator.id];
    }
    return activeGenerator.createInitialInteractiveState
      ? activeGenerator.createInitialInteractiveState()
      : {};
  }, [activeGenerator, interactiveByGen]);

  const currentImages = useMemo(() => {
    if (!activeGenerator) return {};
    return imagesByGen[activeGenerator.id] || {};
  }, [activeGenerator, imagesByGen]);

  const currentScene = useMemo(() => {
    if (!activeGenerator) return null;
    const scene = activeGenerator.buildScene(currentParams, {
      images: currentImages,
      interactiveState: currentInteractiveState,
      canvasWidth: singleArtboard.width,
      canvasHeight: singleArtboard.height,
    });
    // Center legacy 1000x1000 scenes cleanly when the user selects 2:1 / 3:1 / 16:9 / 3:4 artboards!
    scene.reframe(singleArtboard.width, singleArtboard.height);

    scene.applyFadeParams(currentParams);
    return scene;
  }, [
    activeGenerator,
    currentParams,
    currentImages,
    currentInteractiveState,
    singleArtboard.width,
    singleArtboard.height,
  ]);

  const applyPaletteEverywhere = useCallback(
    (colors: string[]) => {
      setParamsByGen((prev) => {
        const next: Record<string, Record<string, any>> = { ...prev };
        for (const gen of GENERATORS) {
          const existing =
            prev[gen.id] ?? (activeGenerator?.id === gen.id ? currentParams : gen.defaultParams);
          next[gen.id] = applyPaletteToGeneratorParams(
            gen,
            { ...gen.defaultParams, ...existing },
            colors
          );
        }
        return next;
      });
      setComposerLayers((prev) => applyPaletteToComposerLayers(prev, colors));
    },
    [activeGenerator, currentParams]
  );

  const handleSaveGlobalPalette = useCallback(
    (name: string, seeds: string[], lockAfter: boolean) => {
      const palette = createGlobalPalette(name, seeds);
      setPaletteState((prev) => ({
        ...prev,
        palettes: [palette, ...prev.palettes],
        activeId: palette.id,
        locked: lockAfter ? true : prev.locked,
      }));
      applyPaletteEverywhere(palette.colors);
      showToast(
        lockAfter
          ? `已保存并全局锁定配色 · ${palette.name}`
          : `已保存并应用配色 · ${palette.name}（未锁定，随机仍可换色）`
      );
    },
    [applyPaletteEverywhere, showToast]
  );

  const handleApplyGlobalPalette = useCallback(
    (id: string) => {
      const palette = paletteState.palettes.find((p) => p.id === id);
      if (!palette) return;
      setPaletteState((prev) => ({ ...prev, activeId: palette.id }));
      applyPaletteEverywhere(palette.colors);
      showToast(
        paletteState.locked
          ? `已应用全局锁定配色 · ${palette.name}`
          : `已应用配色 · ${palette.name}（未锁定，可继续随机换色）`
      );
    },
    [paletteState.palettes, paletteState.locked, applyPaletteEverywhere, showToast]
  );

  const handleDeleteGlobalPalette = useCallback(
    (id: string) => {
      const target = paletteState.palettes.find((p) => p.id === id);
      const wasActive = paletteState.activeId === id;
      setPaletteState((prev) => ({
        ...prev,
        palettes: prev.palettes.filter((p) => p.id !== id),
        activeId: prev.activeId === id ? null : prev.activeId,
        locked: prev.activeId === id ? false : prev.locked,
      }));
      showToast(
        wasActive
          ? `已删除当前配色方案${target ? ` · ${target.name}` : ''}（已解除全局锁定）`
          : '已删除配色方案'
      );
    },
    [paletteState.palettes, paletteState.activeId, showToast]
  );

  const handleToggleGlobalLock = useCallback(() => {
    if (!activeGlobalPalette) return;
    const nextLocked = !paletteState.locked;
    setPaletteState((prev) => ({ ...prev, locked: nextLocked }));
    if (nextLocked) {
      applyPaletteEverywhere(activeGlobalPalette.colors);
      showToast(`已全局锁定配色 · ${activeGlobalPalette.name}`);
    } else {
      showToast('已解除全局锁定 · 配色仍已保存，随机灵感可自由换色');
    }
  }, [activeGlobalPalette, paletteState.locked, applyPaletteEverywhere, showToast]);

  const pushHistoryCheckpoint = useCallback(
    (genId: string, paramsSnap: Record<string, any>, interactiveSnap: Record<string, any>) => {
      const snap = cloneSnapshot({ params: paramsSnap, interactiveState: interactiveSnap });
      setHistoryByGen((prev) => {
        const cur = prev[genId] || { past: [], future: [] };
        return {
          ...prev,
          [genId]: {
            past: [...cur.past.slice(-34), snap],
            future: [],
          },
        };
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    if (!activeGenerator || composerOpen) return;
    const genId = activeGenerator.id;
    const stack = historyByGen[genId];
    if (!stack || stack.past.length === 0) return;

    const previous = stack.past[stack.past.length - 1];
    const currentSnap = cloneSnapshot({
      params: currentParams,
      interactiveState: currentInteractiveState,
    });

    setParamsByGen((p) => ({ ...p, [genId]: previous.params }));
    setInteractiveByGen((i) => ({ ...i, [genId]: previous.interactiveState }));
    setHistoryByGen((h) => ({
      ...h,
      [genId]: {
        past: stack.past.slice(0, -1),
        future: [currentSnap, ...stack.future.slice(0, 34)],
      },
    }));
    showToast('已撤回至上一步状态');
  }, [activeGenerator, composerOpen, historyByGen, currentParams, currentInteractiveState, showToast]);

  const handleRedo = useCallback(() => {
    if (!activeGenerator || composerOpen) return;
    const genId = activeGenerator.id;
    const stack = historyByGen[genId];
    if (!stack || stack.future.length === 0) return;

    const nextSnap = stack.future[0];
    const currentSnap = cloneSnapshot({
      params: currentParams,
      interactiveState: currentInteractiveState,
    });

    setParamsByGen((p) => ({ ...p, [genId]: nextSnap.params }));
    setInteractiveByGen((i) => ({ ...i, [genId]: nextSnap.interactiveState }));
    setHistoryByGen((h) => ({
      ...h,
      [genId]: {
        past: [...stack.past.slice(-34), currentSnap],
        future: stack.future.slice(1),
      },
    }));
    showToast('已重做下一步状态');
  }, [activeGenerator, composerOpen, historyByGen, currentParams, currentInteractiveState, showToast]);

  const handleRandomize = useCallback(() => {
    if (!activeGenerator || composerOpen) return;
    pushHistoryCheckpoint(activeGenerator.id, currentParams, currentInteractiveState);

    const hasUploadedImage = Object.values(currentImages).some(Boolean);
    const result = randomizeGeneratorState(
      activeGenerator,
      currentParams,
      currentInteractiveState,
      hasUploadedImage,
      { lockColors, lockStructure, palette: lockedPaletteColors }
    );

    setParamsByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: result.params,
    }));
    setInteractiveByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: result.interactiveState,
    }));

    if (lockColors) {
      showToast('已随机变换构图（已锁定当前配色）');
    } else if (lockStructure) {
      showToast(`已切换美学配色 · ${result.schemeName}`);
    } else {
      showToast(`随机灵感 · ${result.schemeName}`);
    }
  }, [
    activeGenerator,
    composerOpen,
    currentParams,
    currentInteractiveState,
    currentImages,
    lockColors,
    lockStructure,
    lockedPaletteColors,
    pushHistoryCheckpoint,
    showToast,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (composerOpen || outlineOpen) return;
      if (e.key === 'Escape' && sidebarCollapsed) {
        setSidebarCollapsed(false);
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !isTyping) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y' && !isTyping) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (
        !isTyping &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'r' &&
        activeGenerator
      ) {
        e.preventDefault();
        handleRandomize();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [composerOpen, outlineOpen, sidebarCollapsed, activeGenerator, handleUndo, handleRedo, handleRandomize]);

  const handleSelectGenerator = (id: string) => {
    setComposerOpen(false);
    setEditingComposerLayerId(null);
    setActiveId(id);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Send or Sync current single-generator artwork directly into Multi-Layer Composer!
  const handleSendToComposer = () => {
    if (!activeGenerator) return;
    const snapParams = JSON.parse(JSON.stringify(currentParams));
    const snapInteractive = JSON.parse(JSON.stringify(currentInteractiveState));

    if (editingComposerLayerId && composerLayers.some((l) => l.id === editingComposerLayerId)) {
      setComposerLayers((prev) =>
        prev.map((l) =>
          l.id === editingComposerLayerId
            ? {
                ...l,
                params: snapParams,
                interactiveState: snapInteractive,
                images: { ...currentImages },
              }
            : l
        )
      );
      setEditingComposerLayerId(null);
      setComposerOpen(true);
      showToast(`已将精修结果同步回拼装台图层「${activeGenerator.name}」`);
      return;
    }

    const newLayer: ComposerLayer = {
      id: makeLayerId(),
      name: activeGenerator.name,
      kind: 'generator',
      visible: true,
      locked: false,
      x: composerArtboard.width / 2,
      y: composerArtboard.height / 2,
      scale: 1,
      rotateDeg: 0,
      flipX: false,
      opacity: 100,
      blendMode: 'source-over',
      generatorId: activeGenerator.id,
      params: snapParams,
      interactiveState: snapInteractive,
      images: { ...currentImages },
    };

    setComposerLayers((prev) => [...prev, newLayer]);
    setComposerOpen(true);
    showToast(`已将「${activeGenerator.name}」送入多层拼装叠放台！`);
  };

  // Open a Composer layer inside Single Studio for deep freehand brushing / control-point editing
  const handleEditComposerLayerInStudio = (genId: string, layer?: ComposerLayer) => {
    if (layer) {
      setParamsByGen((prev) => ({
        ...prev,
        [genId]: JSON.parse(JSON.stringify(layer.params || {})),
      }));
      if (layer.interactiveState) {
        setInteractiveByGen((prev) => ({
          ...prev,
          [genId]: JSON.parse(JSON.stringify(layer.interactiveState)),
        }));
      }
      if (layer.images) {
        setImagesByGen((prev) => ({ ...prev, [genId]: { ...layer.images } }));
      }
      setEditingComposerLayerId(layer.id);
    } else {
      setEditingComposerLayerId(null);
    }
    setComposerOpen(false);
    setActiveId(genId);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    showToast('已进入单品精修模式，完成后点击右上角「✓ 同步回拼装台」即可');
  };

  const handleParamChange = (key: string, value: any) => {
    if (!activeGenerator) return;
    const now = Date.now();
    if (now - lastParamPushTimeRef.current > 900) {
      pushHistoryCheckpoint(activeGenerator.id, currentParams, currentInteractiveState);
    }
    lastParamPushTimeRef.current = now;

    setParamsByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: {
        ...activeGenerator.defaultParams,
        ...(prev[activeGenerator.id] || {}),
        [key]: value,
      },
    }));
  };

  const handleApplyPreset = (preset: PresetItem) => {
    if (!activeGenerator) return;
    pushHistoryCheckpoint(activeGenerator.id, currentParams, currentInteractiveState);
    const merged = {
      ...activeGenerator.defaultParams,
      _fadeMode: 'none',
      ...preset.params,
    };
    setParamsByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: lockedPaletteColors
        ? applyPaletteToGeneratorParams(activeGenerator, merged, lockedPaletteColors)
        : merged,
    }));
    if (preset.interactiveState !== undefined) {
      setInteractiveByGen((prev) => ({
        ...prev,
        [activeGenerator.id]: JSON.parse(JSON.stringify(preset.interactiveState)),
      }));
    }
    showToast(
      lockedPaletteColors
        ? `已应用预设 · ${preset.name}（配色跟随全局锁定）`
        : `已应用预设 · ${preset.name}`
    );
  };

  const handleSaveCustomPreset = (name: string) => {
    if (!activeGenerator) return;
    const newPreset: PresetItem = {
      name,
      params: JSON.parse(JSON.stringify(currentParams)),
      interactiveState: JSON.parse(JSON.stringify(currentInteractiveState)),
    };
    setCustomPresetsByGen((prev) => {
      const next = {
        ...prev,
        [activeGenerator.id]: [newPreset, ...(prev[activeGenerator.id] || [])],
      };
      saveCustomPresetsToStorage(next);
      return next;
    });
    showToast(`已收藏至本地预设：${name}`);
  };

  const handleDeleteCustomPreset = (index: number) => {
    if (!activeGenerator) return;
    setCustomPresetsByGen((prev) => {
      const list = [...(prev[activeGenerator.id] || [])];
      list.splice(index, 1);
      const next = { ...prev, [activeGenerator.id]: list };
      saveCustomPresetsToStorage(next);
      return next;
    });
    showToast('已移除收藏预设');
  };

  const handleReset = () => {
    if (!activeGenerator) return;
    pushHistoryCheckpoint(activeGenerator.id, currentParams, currentInteractiveState);
    const resetParams = lockedPaletteColors
      ? applyPaletteToGeneratorParams(
          activeGenerator,
          { ...activeGenerator.defaultParams },
          lockedPaletteColors
        )
      : { ...activeGenerator.defaultParams };
    setParamsByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: resetParams,
    }));
    setInteractiveByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: activeGenerator.createInitialInteractiveState
        ? activeGenerator.createInitialInteractiveState()
        : {},
    }));
    setZoom(1);
    setPan({ x: 0, y: 0 });
    showToast(lockedPaletteColors ? '已重置为默认结构（配色保持全局锁定）' : '已重置为默认参数');
  };

  const handleUploadImage = (key: string, data: SampledImageData | undefined) => {
    if (!activeGenerator) return;
    setImagesByGen((prev) => ({
      ...prev,
      [activeGenerator.id]: {
        ...(prev[activeGenerator.id] || {}),
        [key]: data,
      },
    }));
  };

  const handleTriggerAction = (actionId: string) => {
    if (!activeGenerator?.onAction) return;
    pushHistoryCheckpoint(activeGenerator.id, currentParams, currentInteractiveState);
    const res = activeGenerator.onAction(actionId, currentParams, currentInteractiveState);
    if (res.params) {
      const nextParams = lockedPaletteColors
        ? applyPaletteToGeneratorParams(activeGenerator, res.params, lockedPaletteColors)
        : res.params;
      setParamsByGen((prev) => ({
        ...prev,
        [activeGenerator.id]: nextParams,
      }));
    }
    if (res.interactiveState) {
      setInteractiveByGen((prev) => ({
        ...prev,
        [activeGenerator.id]: res.interactiveState!,
      }));
    }
  };

  const handleCanvasInteract = useCallback(
    (ev: GeneratorInteractiveEvent) => {
      if (!activeGenerator?.onCanvasInteract || !currentScene) return;
      const gen = activeGenerator;
      const [offX, offY] = currentScene.getContentOffset();
      const localEv: GeneratorInteractiveEvent = {
        ...ev,
        canvasWidth: currentScene.width,
        canvasHeight: currentScene.height,
        x: ev.x - offX,
        y: ev.y - offY,
      };
      if (localEv.type === 'pointerdown') {
        pushHistoryCheckpoint(gen.id, currentParams, currentInteractiveState);
      }
      setInteractiveByGen((prev) => {
        const latestState =
          prev[gen.id] ??
          (gen.createInitialInteractiveState ? gen.createInitialInteractiveState() : {});
        const nextState = gen.onCanvasInteract!(localEv, currentParams, latestState);
        if (!nextState) return prev;
        return {
          ...prev,
          [gen.id]: nextState,
        };
      });
    },
    [activeGenerator, currentScene, currentParams, currentInteractiveState, pushHistoryCheckpoint]
  );

  const paletteDock = (
    <GlobalPaletteDock
      paletteState={paletteState}
      activePalette={activeGlobalPalette}
      onSavePalette={handleSaveGlobalPalette}
      onApplyPalette={handleApplyGlobalPalette}
      onDeletePalette={handleDeleteGlobalPalette}
      onToggleGlobalLock={handleToggleGlobalLock}
    />
  );

  if(effect)return <Effects mode={effect} change={setEffect} onBack={()=>setEffect(null)}/>;
  if (burstOpen) return <BurstView source={currentScene?.toSvgString()} onBack={() => setBurstOpen(false)} />;
  if (glassOpen) return <GlassView onBack={() => setGlassOpen(false)} />;
  if (outlineOpen) return (
    <>
      <OutlineView onBack={() => setOutlineOpen(false)} onDecorate={(outline,w,h) => {
        const id = 'pathOrnaments';
        const scale = 0.88 * Math.min(singleArtboard.width / w, singleArtboard.height / h);
        const points = outline.map(([x,y]) => [
          0.5 + (x-w/2)*scale/singleArtboard.width,
          0.5 + (y-h/2)*scale/singleArtboard.height,
        ]);
        setInteractiveByGen(prev => ({...prev,[id]:{points}}));
        setParamsByGen(prev => ({...prev,[id]:{...prev[id],trajectory:'draw',closed:true}}));
        setOutlineOpen(false);
        handleSelectGenerator(id);
      }} />
      {paletteDock}
    </>
  );

  // Mode 1: Multi-Layer Studio Composer!
  if (composerOpen) {
    return (
      <>
        <ComposerView
          layers={composerLayers}
          artboard={composerArtboard}
          canvasTheme={canvasTheme}
          onChangeLayers={setComposerLayers}
          onChangeArtboard={setComposerArtboard}
          onChangeCanvasTheme={setCanvasTheme}
          lockedPaletteColors={lockedPaletteColors}
          onBackToGallery={() => {
            setComposerOpen(false);
            setActiveId(null);
          }}
          onOpenGeneratorStudio={handleEditComposerLayerInStudio}
          onToast={showToast}
        />
        {paletteDock}
        {toast && (
          <div className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-zinc-900/95 border border-indigo-500/40 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur-md animate-fade-in">
            {toast}
          </div>
        )}
      </>
    );
  }

  // Mode 2: Asset Gallery Overview
  if (!activeGenerator || !currentScene) {
    return (
      <>
        <GalleryView
          generators={GENERATORS}
          composerCount={composerLayers.length}
          onSelect={handleSelectGenerator}
          onEffects={setEffect}
          onOpenBurst={() => setBurstOpen(true)}
          onOpenGlass={() => setGlassOpen(true)}
          onOpenOutline={() => setOutlineOpen(true)}
          onOpenComposer={() => setComposerOpen(true)}
        />
        {paletteDock}
        {toast && (
          <div className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-zinc-900/95 border border-indigo-500/40 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur-md animate-fade-in">
            {toast}
          </div>
        )}
      </>
    );
  }

  const exportSolidBg =
    canvasTheme === 'solid-dark'
      ? '#09090b'
      : canvasTheme === 'solid-light'
        ? '#ffffff'
        : undefined;

  const activeHistory = historyByGen[activeGenerator.id];
  const canUndo = Boolean(activeHistory && activeHistory.past.length > 0);
  const canRedo = Boolean(activeHistory && activeHistory.future.length > 0);

  // Mode 3: Single Generator Deep Parametric & Interactive Studio
  return (
    <div className="h-screen w-screen flex flex-col bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* Top Studio Tab Switcher Bar with Quick Category Filter & Composer Entry */}
      <header className="h-12 shrink-0 bg-zinc-950 border-b border-zinc-800/90 flex items-center px-3 gap-2 z-20">
        <button
          type="button"
          onClick={() => {
            setEditingComposerLayerId(null);
            setActiveId(null);
          }}
          className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>总览</span>
        </button>

        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="h-8 px-2.5 rounded-lg bg-gradient-to-r from-indigo-600/90 to-fuchsia-600/90 hover:from-indigo-500 hover:to-fuchsia-500 text-xs font-medium text-white flex items-center gap-1.5 shrink-0 shadow cursor-pointer"
        >
          <Layers className="w-3.5 h-3.5" />
          <span>多层拼装台 ({composerLayers.length})</span>
        </button>

        <button className="shrink-0 text-xs bg-cyan-950 text-cyan-200 px-2 h-8 rounded-lg cursor-pointer" onClick={() => setBurstOpen(true)}>破碎与扩散</button>
        <select aria-label="切换素材" value={['pixelSticker', 'pixelType', 'pixelIcon'].includes(activeGenerator.id) ? 'pixelSticker' : activeGenerator.id} onChange={e => handleSelectGenerator(e.target.value)}
          className="min-w-0 max-w-xs h-8 rounded-lg bg-zinc-900 border border-zinc-800 px-2 text-xs">
          {CATEGORIES.slice(1).map(cat => <optgroup key={cat.id} label={cat.label}>
            {GENERATORS.filter(g => displayCategory(g) === cat.id && g.id !== 'pixelType' && g.id !== 'pixelIcon').map(g => <option key={g.id} value={g.id}>{g.id === 'pixelSticker' ? '像素工坊（对话框 / 像素字 / 像素工作台）' : g.name}</option>)}
          </optgroup>)}
        </select>

        {['pixelSticker', 'pixelType', 'pixelIcon'].includes(activeGenerator.id) && (
          <div className="ml-1 flex items-center rounded-lg bg-zinc-900 border border-zinc-800 p-0.5 shrink-0" role="tablist" aria-label="像素工坊二级工具">
            {[
              { id: 'pixelSticker', label: '像素对话框' },
              { id: 'pixelType', label: '像素字' },
              { id: 'pixelIcon', label: '像素工作台' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeGenerator.id === tab.id}
                onClick={() => handleSelectGenerator(tab.id)}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  activeGenerator.id === tab.id
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Studio Workspace */}
      <div className="flex-1 min-h-0 flex relative">
        <ParamSidebar
          generator={activeGenerator}
          params={currentParams}
          images={currentImages}
          customPresets={customPresetsByGen[activeGenerator.id] || []}
          collapsed={sidebarCollapsed}
          canvasTheme={canvasTheme}
          artboard={singleArtboard}
          onChangeArtboard={(ab) => {
            setSingleArtboard(ab);
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          onChangeParam={handleParamChange}
          onApplyPreset={handleApplyPreset}
          onSaveCustomPreset={handleSaveCustomPreset}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onUploadImage={handleUploadImage}
          onTriggerAction={handleTriggerAction}
          onChangeCanvasTheme={setCanvasTheme}
          onToast={showToast}
        />

        <div className="flex-1 min-w-0 relative flex">
          <ExportToolbar
            generatorId={activeGenerator.id}
            scene={currentScene}
            generator={activeGenerator}
            params={currentParams}
            images={currentImages}
            interactiveState={currentInteractiveState}
            zoom={zoom}
            sidebarCollapsed={sidebarCollapsed}
            exportSolidBg={exportSolidBg}
            lockColors={lockColors}
            lockStructure={lockStructure}
            canUndo={canUndo}
            canRedo={canRedo}
            onToggleLockColors={() => {
              setLockColors((prev) => {
                const next = !prev;
                if (next) setLockStructure(false);
                return next;
              });
            }}
            onToggleLockStructure={() => {
              setLockStructure((prev) => {
                const next = !prev;
                if (next) setLockColors(false);
                return next;
              });
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
            onRandomize={handleRandomize}
            onReset={handleReset}
            onResetZoom={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            composerCount={composerLayers.length}
            isEditingComposerLayer={Boolean(editingComposerLayerId)}
            onSendToComposer={handleSendToComposer}
            onToast={showToast}
          />

          {activeGenerator.id === 'seamlessTile' && (
            <figure className="absolute bottom-8 right-3 z-10 pointer-events-none bg-zinc-950 border border-zinc-700 rounded-lg p-2">
              <div aria-label="纹样实时拼接预览" className="w-28" style={{
                aspectRatio: currentScene.width / currentScene.height,
                backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(currentScene.toSvgString())}")`,
                backgroundSize: '33.333333% 33.333333%',
              }} />
              <figcaption className="text-center text-xs text-zinc-300">3×3 拼接预览</figcaption>
            </figure>
          )}
          <InteractiveCanvas
            scene={currentScene}
            canvasTheme={canvasTheme}
            sidebarCollapsed={sidebarCollapsed}
            zoom={zoom}
            pan={pan}
            interactionHint={activeGenerator.interactionHint}
            hasInteractiveHandler={Boolean(activeGenerator.onCanvasInteract)}
            onChangeZoomPan={(z, p) => {
              setZoom(z);
              setPan(p);
            }}
            onExpandSidebar={() => setSidebarCollapsed(false)}
            onCanvasInteract={handleCanvasInteract}
          />
        </div>
      </div>

      {paletteDock}

      {/* Floating Toast Notification */}
      {toast && (
        <div className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-zinc-900/95 border border-indigo-500/40 text-xs font-medium text-zinc-100 shadow-2xl backdrop-blur-md animate-fade-in">
          {toast}
        </div>
      )}
    </div>
  );
};
