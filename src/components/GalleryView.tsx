import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScanLine, Search, Layers, ArrowUpRight } from 'lucide-react';
import { GeneratorDefinition } from '../core/types';

import { displayCategory } from '../generators';

interface GalleryViewProps {
  generators: GeneratorDefinition[];
  composerCount: number;
  onSelect: (id: string) => void;
  onOpenComposer: () => void;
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

const PIXEL_WORKSHOP_IDS = ['pixelSticker', 'pixelType'];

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
  onOpenOutline,
}) => {
  const [category, setCategory] = useState<string>('all');
  const [query, setQuery] = useState('');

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
        <div className="grid sm:grid-cols-2 gap-3 mb-9">
          {[{ label: '图片外轮廓', detail: '从图片提取外边缘，导出 SVG', icon: ScanLine, open: onOpenOutline },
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
                if (gen.id === 'pixelType') return null;
                if (gen.id === 'pixelSticker') {
                  const workshopItems = items.filter((item) => PIXEL_WORKSHOP_IDS.includes(item.id));
                  return (
                    <div
                      key="pixel-workshop-group"
                      className="sm:col-span-2 lg:col-span-3 rounded-2xl border border-indigo-400/25 bg-indigo-950/20 p-3"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-2 px-1">
                        <span className="text-xs font-semibold text-indigo-200">像素工坊</span>
                        <span className="text-[11px] text-zinc-500">
                          二级工具 · 打开后在页面顶部切换「像素对话框 / 像素字」
                        </span>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-3">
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
    </div>
  );
};
