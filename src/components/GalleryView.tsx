import { Waves, Gem, Type } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Zap, Droplets, ScanLine, Search, Layers, ArrowUpRight, X, Sparkles } from 'lucide-react';
import { GeneratorDefinition } from '../core/types';

import { displayCategory } from '../generators';

interface GalleryViewProps {
  generators: GeneratorDefinition[];
  composerCount: number;
  onSelect: (id: string) => void;
  onOpenComposer: () => void;
  onEffects:(mode:'warp'|'metal'|'type')=>void;
  onOpenBurst: () => void;
  onOpenGlass: () => void;
  onOpenOutline: () => void;
}

export const CATEGORIES = [
  { id: 'all', label: '全部素材' },
  { id: 'frequent', label: '常用' },
  { id: 'geometric', label: '几何与曲线' },
  { id: 'tech', label: '机能与 Y2K' },
  { id: 'interactive', label: '采样与交互' },
  { id: 'organic', label: '有机噪声' },
];

const PIXEL_WORKSHOP_IDS = ['pixelSticker', 'pixelType', 'pixelIcon'];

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
      className="w-20 h-20 rounded-xl bg-zinc-950/90 border border-zinc-800/80 shrink-0 transition-transform duration-300 group-hover:scale-105"
    />
  );
});

export const GalleryView: React.FC<GalleryViewProps> = ({
  generators,
  composerCount,
  onSelect,
  onOpenComposer,
  onEffects,
  onOpenBurst,
  onOpenGlass,
  onOpenOutline,
}) => {
  const [category, setCategory] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [workshopOpen, setWorkshopOpen] = useState(false);

  useEffect(() => {
    if (!workshopOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setWorkshopOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workshopOpen]);

  const workshopGenerators = PIXEL_WORKSHOP_IDS.map((id) =>
    generators.find((gen) => gen.id === id)
  ).filter((gen): gen is GeneratorDefinition => Boolean(gen));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (g: GeneratorDefinition) =>
      g.id.toLowerCase().includes(q) ||
      g.name.toLowerCase().includes(q) ||
      g.enName.toLowerCase().includes(q) ||
      g.description.toLowerCase().includes(q) ||
      Boolean(g.presets?.some((preset) => preset.name.toLowerCase().includes(q)));
    return generators.filter((g) => {
      if (category === 'frequent' && displayCategory(g) !== 'frequent') return false;
      if (category !== 'all' && category !== 'frequent' && g.category !== category) return false;
      if (!q) return true;
      // A search hit on either secondary tool keeps the whole "像素工坊" group visible.
      if (PIXEL_WORKSHOP_IDS.includes(g.id)) {
        return PIXEL_WORKSHOP_IDS.some((id) => {
          const sibling = generators.find((item) => item.id === id);
          return sibling ? matches(sibling) : false;
        });
      }
      return matches(g);
    });
  }, [generators, category, query]);

  const renderCard = (gen: GeneratorDefinition) => (
    <button
      key={gen.id}
      onClick={() => onSelect(gen.id)}
      className="group flex items-center gap-4 p-3 rounded-xl text-left bg-zinc-900 border border-zinc-800 hover:border-indigo-400/60"
    >
      <GeneratorThumb generator={gen} />
      <div className="min-w-0">
        <div className="font-semibold text-sm">{gen.name}</div>
        <p className="text-xs leading-5 text-zinc-400 mt-1 line-clamp-2">{gen.description}</p>
      </div>
    </button>
  );

  return (
    <div className="h-screen w-screen overflow-y-auto bg-zinc-950 text-zinc-100">
      <main className="max-w-7xl mx-auto px-4 sm:px-8 py-8">
        <h1 className="text-2xl font-semibold tracking-tight mb-5">素材生成工作台</h1>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-9">
          {[{label:'图像置换',detail:'用亮度图扭曲线网、路径或图片',icon:Waves,open:()=>onEffects('warp')},
          {label:'液态金属',detail:'矢量电镀与曲面反光',icon:Gem,open:()=>onEffects('metal')},
          {label:'动态文字',detail:'波浪、旗帜、透视与残影',icon:Type,open:()=>onEffects('type')},
          { label: '轮廓与破碎工坊', detail: '定向破碎、取色拖尾与轮廓扩散', icon: Zap, open: onOpenBurst },
            { label: '液态玻璃工坊', detail: '背景折射、玻璃文字与分层导出', icon: Droplets, open: onOpenGlass },
            { label: '图片外轮廓', detail: '从图片提取外边缘，导出 SVG', icon: ScanLine, open: onOpenOutline },
            { label: '多层拼装台', detail: `组合素材与图层 · 当前 ${composerCount} 层`, icon: Layers, open: onOpenComposer }
          ].map(({label, detail, icon: Icon, open}) => <button key={label} onClick={open}
            className="group flex items-center gap-4 p-5 text-left rounded-xl border border-indigo-400/25 bg-indigo-950/40 hover:bg-indigo-950">
            <Icon className="text-indigo-300" size={25}/>
            <div className="flex-1"><div className="font-semibold">{label}</div><div className="text-xs mt-1 text-zinc-400">{detail}</div></div>
            <ArrowUpRight size={18} className="text-zinc-500 group-hover:text-white"/>
          </button>)}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800 pt-6">
          <h2 className="text-xl font-semibold">素材库 <span className="text-sm font-normal text-zinc-500">{generators.length} 款</span></h2>
          <label className="flex items-center gap-2 bg-zinc-900 px-3 py-2 border border-zinc-800 rounded-lg">
            <Search size={16} className="text-zinc-400"/>
            <input aria-label="搜索素材" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索素材名称、描述或 ID" className="bg-transparent text-sm w-48"/>
          </label>
        </div>
        <nav aria-label="素材分类" className="flex flex-wrap gap-2 my-4">
          {CATEGORIES.map(cat => <button key={cat.id} onClick={() => setCategory(cat.id)} aria-pressed={category === cat.id}
            className={`text-xs px-3 py-2 rounded-lg ${category === cat.id ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-900 text-zinc-400 hover:text-white'}`}>{cat.label}</button>)}
        </nav>
        {CATEGORIES.slice(1).map(cat => {
          const items = category === 'all'
            ? filtered.filter(g => displayCategory(g) === cat.id)
            : category === cat.id ? filtered : [];
          if (!items.length) return null;
          return <section key={cat.id} className="mt-7">
            <h3 className="font-semibold mb-3">{cat.label} <span className="text-xs font-normal text-zinc-500">{items.length}</span></h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {items.map((gen) => {
                if (gen.id !== 'pixelSticker' && PIXEL_WORKSHOP_IDS.includes(gen.id)) return null;
                if (gen.id === 'pixelSticker') {
                  const workshopItems = items.filter((item) => PIXEL_WORKSHOP_IDS.includes(item.id));
                  return (
                    <div
                      key="pixel-workshop-group"
                      className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-indigo-400/25 bg-indigo-950/20 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => setWorkshopOpen(true)}
                        className="w-full flex flex-wrap items-center gap-2 mb-2 px-1 py-0.5 text-left group cursor-pointer"
                        title="点击打开像素工坊浮窗"
                      >
                        <span className="text-xs font-semibold text-indigo-200">像素工坊</span>
                        <span className="text-[11px] text-zinc-500">
                          3 个二级工具 · 对话框 / 像素字 / 像素工作台 · 点击打开浮窗
                        </span>
                        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-indigo-300 group-hover:text-indigo-100">
                          <Sparkles className="w-3 h-3" />
                          打开浮窗
                        </span>
                      </button>
                      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        {workshopItems.map((item) => renderCard(item))}
                      </div>
                    </div>
                  );
                }
                return renderCard(gen);
              })}
            </div>
          </section>;
        })}
        {filtered.length === 0 && <p className="py-12 text-center text-sm text-zinc-400">没有匹配的素材，试试其他关键词或分类。</p>}
      </main>

      {workshopOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setWorkshopOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="像素工坊"
            className="w-full max-w-4xl max-h-[86vh] overflow-y-auto rounded-2xl bg-zinc-900 border border-indigo-400/30 shadow-2xl p-5 space-y-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-indigo-300" />
                  像素工坊 · 浮窗工具菜单
                </h3>
                <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
                  三个像素工具已经合并到同一个入口。点下面的工具直接进入；进入后仍可在页面顶部 Tab 随时切换。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkshopOpen(false)}
                aria-label="关闭像素工坊浮窗"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              {workshopGenerators.map((gen) => (
                <button
                  key={gen.id}
                  type="button"
                  onClick={() => {
                    setWorkshopOpen(false);
                    onSelect(gen.id);
                  }}
                  className="group flex flex-col gap-3 p-4 rounded-xl text-left bg-zinc-950/70 border border-zinc-800 hover:border-indigo-400/70 hover:bg-indigo-950/20 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <GeneratorThumb generator={gen} />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-zinc-100">{gen.name}</div>
                      <div className="text-[11px] text-indigo-300/80 mt-0.5">
                        {gen.categoryLabel}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs leading-5 text-zinc-400 line-clamp-3">{gen.description}</p>
                  <span className="text-[11px] text-indigo-300 group-hover:text-indigo-200 mt-auto">
                    进入工具 →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
