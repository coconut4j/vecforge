import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronRight, Hand, MousePointerClick } from 'lucide-react';
import { SceneBuilder } from '../core/scene';
import { GeneratorInteractiveEvent } from '../core/types';
import { CanvasTheme } from './ParamSidebar';

interface InteractiveCanvasProps {
  scene: SceneBuilder;
  canvasTheme: CanvasTheme;
  sidebarCollapsed: boolean;
  zoom: number;
  pan: { x: number; y: number };
  interactionHint?: string;
  hasInteractiveHandler: boolean;
  onChangeZoomPan: (zoom: number, pan: { x: number; y: number }) => void;
  onExpandSidebar: () => void;
  onCanvasInteract?: (ev: GeneratorInteractiveEvent) => void;
}

const MIN_ZOOM = 0.15;
const MAX_ZOOM = 8;

export const InteractiveCanvas: React.FC<InteractiveCanvasProps> = ({
  scene,
  canvasTheme,
  sidebarCollapsed,
  zoom,
  pan,
  interactionHint,
  hasInteractiveHandler,
  onChangeZoomPan,
  onExpandSidebar,
  onCanvasInteract,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const isPanningRef = useRef(false);
  const isDrawingRef = useRef(false);
  const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // Compute base fit scale & center offset
  const getTransformMetrics = useCallback(() => {
    const el = containerRef.current;
    if (!el) return { fitScale: 0.7, cx: 400, cy: 400 };
    const rect = el.getBoundingClientRect();
    const fit = Math.min((rect.width - 96) / scene.width, (rect.height - 96) / scene.height);
    const fitScale = Math.max(0.2, Math.min(1.2, fit));
    return {
      fitScale,
      cx: rect.width / 2,
      cy: rect.height / 2,
    };
  }, [scene.width, scene.height]);

  const screenToScene = useCallback(
    (clientX: number, clientY: number): [number, number] => {
      const el = containerRef.current;
      if (!el) return [500, 500];
      const rect = el.getBoundingClientRect();
      const { fitScale, cx, cy } = getTransformMetrics();
      const effScale = fitScale * zoom;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const originX = cx + pan.x - (scene.width * effScale) / 2;
      const originY = cy + pan.y - (scene.height * effScale) / 2;
      return [(sx - originX) / effScale, (sy - originY) / effScale];
    },
    [getTransformMetrics, zoom, pan, scene.width, scene.height]
  );

  // Render scene onto canvas whenever scene, zoom, pan, theme, or container size changes
  const draw = useCallback(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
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
    const originX = cx + pan.x - (scene.width * effScale) / 2;
    const originY = cy + pan.y - (scene.height * effScale) / 2;

    ctx.translate(originX, originY);
    ctx.scale(effScale, effScale);

    if (canvasTheme === 'solid-dark') {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, scene.width, scene.height);
    } else if (canvasTheme === 'solid-light') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, scene.width, scene.height);
    }

    scene.renderToCanvas(ctx);

    // Subtle artboard border guide (not exported in SVG/PNG)
    ctx.strokeStyle =
      canvasTheme === 'checker-light' || canvasTheme === 'solid-light'
        ? 'rgba(24, 24, 27, 0.16)'
        : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1 / effScale;
    ctx.setLineDash([6 / effScale, 6 / effScale]);
    ctx.strokeRect(0, 0, scene.width, scene.height);

    ctx.restore();
  }, [scene, zoom, pan, canvasTheme, getTransformMetrics]);

  useEffect(() => {
    draw();
  }, [draw, sidebarCollapsed]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(el);
    return () => ro.disconnect();
  }, [draw]);

  // Keyboard shortcuts: Space for pan, Ctrl/Cmd+1 for reset zoom
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isInput) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.code === 'Digit1' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onChangeZoomPan(1, { x: 0, y: 0 });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
        isPanningRef.current = false;
        setIsPanning(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [onChangeZoomPan]);

  // Wheel zoom anchored at mouse position
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2;
      const my = e.clientY - rect.top - rect.height / 2;
      const factor = Math.exp(-e.deltaY * 0.0015);
      const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor));
      if (nextZoom === zoom) return;
      const ratio = nextZoom / zoom;
      onChangeZoomPan(nextZoom, {
        x: mx - (mx - pan.x) * ratio,
        y: my - (my - pan.y) * ratio,
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, pan, onChangeZoomPan]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (spacePressed || e.button === 1) {
      e.preventDefault();
      isPanningRef.current = true;
      setIsPanning(true);
      panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events may not have active hardware capture
      }
      return;
    }

    if (e.button === 0 && hasInteractiveHandler && onCanvasInteract) {
      const [wx, wy] = screenToScene(e.clientX, e.clientY);
      isDrawingRef.current = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic pointer events may not have active hardware capture
      }
      onCanvasInteract({
        type: 'pointerdown',
        x: wx,
        y: wy,
        isDragging: true,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanningRef.current) {
      onChangeZoomPan(zoom, {
        x: e.clientX - panStartRef.current.x,
        y: e.clientY - panStartRef.current.y,
      });
      return;
    }

    if (isDrawingRef.current && hasInteractiveHandler && onCanvasInteract) {
      const [wx, wy] = screenToScene(e.clientX, e.clientY);
      onCanvasInteract({
        type: 'pointermove',
        x: wx,
        y: wy,
        isDragging: true,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanningRef.current) {
      isPanningRef.current = false;
      setIsPanning(false);
      return;
    }
    if (isDrawingRef.current) {
      isDrawingRef.current = false;
      if (hasInteractiveHandler && onCanvasInteract) {
        const [wx, wy] = screenToScene(e.clientX, e.clientY);
        onCanvasInteract({
          type: 'pointerup',
          x: wx,
          y: wy,
          isDragging: false,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
        });
      }
    }
  };

  const bgClass =
    canvasTheme === 'checker-light' || canvasTheme === 'solid-light'
      ? 'checkerboard-light'
      : 'checkerboard-dark';

  const cursorClass = isPanning
    ? 'cursor-grabbing'
    : spacePressed
      ? 'cursor-grab'
      : hasInteractiveHandler
        ? 'cursor-crosshair'
        : 'cursor-default';

  return (
    <div ref={containerRef} className={`relative flex-1 h-full overflow-hidden ${bgClass}`}>
      {/* Expand Sidebar Tab when collapsed (rahoo.online SidebarExpandTab equivalent) */}
      {sidebarCollapsed && (
        <button
          type="button"
          onClick={onExpandSidebar}
          title="展开参数面板"
          className="absolute left-0 top-1/2 -translate-y-1/2 z-20 w-6 h-16 rounded-r-xl bg-zinc-900/95 hover:bg-indigo-600 border border-l-0 border-zinc-700 text-zinc-300 hover:text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      )}

      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`w-full h-full block touch-none select-none ${cursorClass}`}
      />

      {/* Bottom Hint Bar */}
      <div className="absolute bottom-3.5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-zinc-900/85 backdrop-blur-md border border-zinc-800/90 text-[11px] text-zinc-400 pointer-events-none shadow-lg whitespace-nowrap">
        {interactionHint && (
          <>
            <span className="flex items-center gap-1 text-sky-300 font-medium">
              <MousePointerClick className="w-3.5 h-3.5" />
              {interactionHint}
            </span>
            <span className="text-zinc-700">|</span>
          </>
        )}
        <span className="flex items-center gap-1">
          <Hand className="w-3 h-3 text-zinc-500" />
          滚轮缩放 · 按住 Space 拖拽平移 · 画布尺寸 {scene.width}×{scene.height}
        </span>
      </div>
    </div>
  );
};
