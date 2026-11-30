import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Search, MousePointerClick, Layers } from 'lucide-react';
import { GeneratorDefinition } from '../core/types';

interface GalleryViewProps {
  generators: GeneratorDefinition[];
  composerCount: number;
  onSelect: (id: string) => void;
  onOpenComposer: () => void;
}

const CATEGORIES = [
  { id: 'all', label: '全部素材' },
  { id: 'geometric', label: '几何与曲线' },
  { id: 'tech', label: '机能与 Y2K' },
  { id: 'interactive', label: '采样与交互' },
  { id: 'organic', label: '有机噪声' },
];

const GeneratorThumb: React.FC<{ generator: GeneratorDefinition }> = React.memo(({ generator }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 136;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const initInteractive = generator.createInitialInteractiveState
      ? generator.createInitialInteractiveState()
      : {};
    const scene = generator.buildScene(generator.defaultParams, {
      images: {},
      interactiveState: initInteractive,
    });

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    const scale = (size * dpr) / Math.max(scene.width, scene.height);
    const ox = (size * dpr - scene.width * scale) / 2;
    const oy = (size * dpr - scene.height * scale) / 2;
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    scene.renderToCanvas(ctx);
    ctx.restore();
  }, [generator]);

  return (
    <canvas
      ref={canvasRef}
      className="w-[116px] h-[116px] sm:w-[128px] sm:h-[128px] rounded-xl bg-zinc-950/90 border border-zinc-800/80 shrink-0 transition-transform duration-300 group-hover:scale-105"
    />
  );
});

export const GalleryView: React.FC<GalleryViewProps> = ({
  generators,
  composerCount,
  onSelect,
  onOpenComposer,
}) => {
  const [category, setCategory] = useState<string>('all');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    return generators.filter((g) => {
      if (category !== 'all' && g.category !== category) return false;
      if (!query.trim()) return true;
      const q = query.trim().toLowerCase();
      return (
        g.name.toLowerCase().includes(q) ||
        g.enName.toLowerCase().includes(q) ||
        g.description.toLowerCase().includes(q)
      );
    });
  }, [generators, category, query]);

  return (
    <div className="h-screen w-screen overflow-y-auto bg-zinc-950 text-zinc-100">
      {/* Top Header */}
      <header className="sticky top-0 z-20 backdrop-blur-xl bg-zinc-950/80 border-b border-zinc-800/80">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-400 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Layers className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-white">素材生成工作台</h1>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-medium">
                  纯前端矢量引擎
                </span>
              </div>
              <p className="text-xs text-zinc-400 hidden sm:block">
                实时参数化几何生成 · 原生导出纯净 SVG（可直接粘贴 Figma）与高清透明 PNG
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onOpenComposer}
              className="h-9 px-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 text-xs font-semibold text-white flex items-center gap-1.5 shadow-lg shadow-indigo-500/20 cursor-pointer shrink-0 transition-all"
            >
              <Layers className="w-4 h-4" />
              <span>多层拼装叠放台 ({composerCount})</span>
            </button>

            <div className="relative w-48 sm:w-60">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`搜索 ${generators.length} 款素材 / ID...`}
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500 transition-colors"
              />
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Category Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-7">
          <div className="flex flex-wrap items-center gap-2">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              const count =
                cat.id === 'all'
                  ? generators.length
                  : generators.filter((g) => g.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                      : 'bg-zinc-900/90 text-zinc-400 border border-zinc-800/90 hover:text-zinc-200 hover:border-zinc-700'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className={`text-[11px] ${active ? 'text-zinc-600' : 'text-zinc-500'}`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="text-xs text-zinc-500 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>点击任意卡片进入实时参数工作台</span>
          </div>
        </div>

        {/* Cards Grid (rahoo.online dt-cards-grid style upgraded) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((gen) => (
            <button
              key={gen.id}
              onClick={() => onSelect(gen.id)}
              className="group text-left p-4 rounded-2xl bg-zinc-900/70 hover:bg-zinc-900 border border-zinc-800/80 hover:border-indigo-500/50 transition-all duration-200 flex items-center justify-between gap-3.5 cursor-pointer shadow-sm hover:shadow-xl hover:shadow-indigo-950/20"
            >
              <div className="min-w-0 flex-1 flex flex-col justify-between h-full py-0.5">
                <div>
                  <div className="flex items-center gap-1.5 mb-1">
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 font-medium">
                      {gen.categoryLabel}
                    </span>
                    {gen.onCanvasInteract && (
                      <span
                        title="支持画布点选/涂抹交互"
                        className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/25 flex items-center gap-0.5"
                      >
                        <MousePointerClick className="w-2.5 h-2.5" />
                        交互
                      </span>
                    )}
                  </div>
                  <div className="text-base font-semibold text-zinc-100 group-hover:text-white transition-colors truncate">
                    {gen.name}
                  </div>
                  <div className="text-xs font-mono text-zinc-500 truncate mb-2">{gen.enName}</div>
                </div>
                <p className="text-[11px] leading-relaxed text-zinc-400 line-clamp-2">
                  {gen.description}
                </p>
              </div>

              <GeneratorThumb generator={gen} />
            </button>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="py-20 text-center text-zinc-500 text-sm">
            没有找到匹配的素材生成器，试试其他关键词吧
          </div>
        )}
      </main>
    </div>
  );
};
