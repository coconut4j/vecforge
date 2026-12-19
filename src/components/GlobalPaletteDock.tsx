import React, { useEffect, useMemo, useState } from 'react';
import { Lock, Palette, Plus, Shuffle, Trash2, Unlock, X } from 'lucide-react';
import {
  derivePalette,
  GlobalPalette,
  GlobalPaletteState,
  randomSeedHex,
} from '../core/palette';

interface GlobalPaletteDockProps {
  paletteState: GlobalPaletteState;
  activePalette: GlobalPalette | null;
  onSavePalette: (name: string, seeds: string[], lockAfter: boolean) => void;
  onApplyPalette: (id: string) => void;
  onDeletePalette: (id: string) => void;
  onToggleGlobalLock: () => void;
}

/**
 * Persistent, global colour hub. The dock is visible on every screen and the
 * modal is the single place to compose (seed → 5 colours), save, recall and
 * delete palettes. Locking is intentionally global and separate from saving.
 */
export const GlobalPaletteDock: React.FC<GlobalPaletteDockProps> = ({
  paletteState,
  activePalette,
  onSavePalette,
  onApplyPalette,
  onDeletePalette,
  onToggleGlobalLock,
}) => {
  const [open, setOpen] = useState(false);
  const [seeds, setSeeds] = useState<string[]>(['#ff6b35']);
  const [name, setName] = useState('');
  const locked = paletteState.locked && Boolean(activePalette);
  const previewColors = useMemo(() => derivePalette(seeds), [seeds]);

  const openModal = () => {
    const startSeeds = activePalette?.seedColors?.length
      ? activePalette.seedColors.slice(0, 5)
      : ['#ff6b35'];
    setSeeds(startSeeds);
    setName('');
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const updateSeed = (idx: number, value: string) => {
    setSeeds((prev) => prev.map((c, i) => (i === idx ? value : c)));
  };
  const addSeed = () => {
    if (seeds.length >= 5) return;
    const fresh = randomSeedHex();
    setSeeds((prev) => [...prev, fresh]);
  };
  const removeSeed = (idx: number) => {
    if (seeds.length <= 1) return;
    setSeeds((prev) => prev.filter((_, i) => i !== idx));
  };
  const randomizeSeeds = () => {
    const count = Math.random() < 0.55 ? 1 : 2;
    setSeeds(Array.from({ length: count }, () => randomSeedHex()));
  };
  const save = (lockAfter: boolean) => {
    onSavePalette(name, seeds, lockAfter);
    setOpen(false);
  };

  const activeLabel = activePalette
    ? locked
      ? '已全局锁定'
      : '未锁定'
    : '未设置';

  return (
    <>
      <div className="fixed right-4 bottom-4 z-40 flex items-center gap-1.5 select-none">
        <button
          type="button"
          onClick={openModal}
          title="全局配色：输入种子色生成并保存 5 色方案"
          className={`h-10 pl-2.5 pr-3 rounded-xl border backdrop-blur-md shadow-xl flex items-center gap-2 text-xs font-medium transition-colors cursor-pointer ${
            activePalette
              ? locked
                ? 'bg-zinc-900/95 border-amber-400/60 text-zinc-100'
                : 'bg-zinc-900/95 border-zinc-700 text-zinc-200 hover:border-indigo-400/60'
              : 'bg-zinc-900/95 border-zinc-700 text-zinc-300 hover:border-indigo-400/60'
          }`}
        >
          <Palette className="w-4 h-4 text-fuchsia-400 shrink-0" />
          {activePalette ? (
            <span className="flex items-center -space-x-1">
              {activePalette.colors.map((c, i) => (
                <span
                  key={`${c}-${i}`}
                  className="w-4 h-4 rounded-full border border-zinc-950 shadow-sm"
                  style={{ backgroundColor: c }}
                />
              ))}
            </span>
          ) : (
            <span className="text-[11px]">全局配色</span>
          )}
          <span className="text-[11px] whitespace-nowrap">
            {activePalette ? `${activePalette.name} · ${activeLabel}` : activeLabel}
          </span>
        </button>
        {activePalette && (
          <button
            type="button"
            onClick={onToggleGlobalLock}
            aria-pressed={locked}
            title={
              locked
                ? '全局配色已锁定：随机、预设、统一配色都只使用这 5 色。点击解除锁定（配色方案仍会保存）'
                : '当前未锁定：随机灵感仍可自由换色。点击全局锁定这 5 色'
            }
            className={`h-10 w-10 rounded-xl border backdrop-blur-md shadow-xl flex items-center justify-center transition-colors cursor-pointer ${
              locked
                ? 'bg-amber-500/25 border-amber-400/70 text-amber-200 hover:bg-amber-500/35'
                : 'bg-zinc-900/95 border-zinc-700 text-zinc-300 hover:text-white hover:border-indigo-400/60'
            }`}
          >
            {locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
          </button>
        )}
      </div>

      {open && (
        <div
          className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="全局配色"
            className="w-full max-w-[680px] max-h-[88vh] overflow-y-auto rounded-2xl bg-zinc-900 border border-zinc-700 shadow-2xl p-5 space-y-4"
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Palette className="w-4 h-4 text-fuchsia-400" />
                  全局配色 · 5 色方案
                </h3>
                <p className="text-xs leading-relaxed text-zinc-400 mt-1">
                  输入 1–5 个种子色，自动补齐成 5 色。锁定后，随机灵感、预设、统一画板配色都只从这 5 色里取色；不锁定时配色仍会保存，但随机仍可自由生成新颜色。
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="关闭全局配色"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-zinc-950/70 border border-zinc-800 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-medium text-zinc-200">
                  种子色 <span className="text-zinc-500 font-normal">· {seeds.length} 个</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={randomizeSeeds}
                    className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Shuffle className="w-3 h-3 text-fuchsia-300" />
                    随机一套
                  </button>
                  <button
                    type="button"
                    onClick={addSeed}
                    disabled={seeds.length >= 5}
                    className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-[11px] text-zinc-200 flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3 text-indigo-300" />
                    加种子色
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                {seeds.map((color, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800"
                  >
                    <input
                      type="color"
                      aria-label={`种子色 ${idx + 1}`}
                      value={color}
                      onChange={(e) => updateSeed(idx, e.target.value)}
                      className="w-7 h-7 rounded cursor-pointer border border-zinc-700 bg-transparent p-0"
                    />
                    <span className="text-[11px] font-mono text-zinc-300">{color.toUpperCase()}</span>
                    {seeds.length > 1 && (
                      <button
                        type="button"
                        aria-label={`移除种子色 ${idx + 1}`}
                        onClick={() => removeSeed(idx)}
                        className="p-0.5 text-zinc-500 hover:text-rose-300 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] text-zinc-400 flex items-center justify-between">
                  <span>自动补全的 5 色预览</span>
                  <span className="text-zinc-500">
                    {seeds.length === 1
                      ? '1 个种子 + 2 个相近色 + 2 个对比色'
                      : seeds.length === 2
                        ? '保留双种子 · 按两色远近自动补齐'
                        : seeds.length >= 5
                          ? '直接使用 5 个种子色'
                          : '保留全部种子色 · 自动补齐剩余角色'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {previewColors.map((c, idx) => (
                    <div key={`${c}-${idx}`} className="space-y-1.5">
                      <div
                        className="h-16 rounded-xl border border-white/10 shadow-inner"
                        style={{ backgroundColor: c }}
                        title={c}
                      />
                      <div className="text-center text-[10px] font-mono text-zinc-400 uppercase">
                        {c}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 sm:items-center">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={30}
                  placeholder="给这套配色起个名字（可选）"
                  className="flex-1 min-w-0 px-2.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
                />
                <div className="flex gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => save(false)}
                    className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
                  >
                    保存配色
                  </button>
                  <button
                    type="button"
                    onClick={() => save(true)}
                    className="px-3 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-fuchsia-600 hover:from-indigo-500 hover:to-fuchsia-500 text-xs font-medium text-white flex items-center gap-1.5 shadow transition-colors cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    保存并全局锁定
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="text-xs font-medium text-zinc-200">
                  已保存的配色方案
                  <span className="text-zinc-500 font-normal"> · {paletteState.palettes.length}</span>
                </div>
                <div className="text-[10px] text-zinc-500 flex items-center gap-1">
                  {locked ? (
                    <>
                      <Lock className="w-3 h-3 text-amber-300" /> 全局锁定中
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3 h-3" /> 未锁定 · 随机仍可自由换色
                    </>
                  )}
                </div>
              </div>
              {paletteState.palettes.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 px-4 py-5 text-center text-xs text-zinc-500">
                  还没有保存的配色方案。选好种子色后点「保存配色」即可存进浏览器本地。
                </div>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                  {paletteState.palettes.map((palette) => {
                    const isActive = palette.id === paletteState.activeId;
                    return (
                      <div
                        key={palette.id}
                        className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
                          isActive
                            ? 'bg-indigo-950/35 border-indigo-500/50'
                            : 'bg-zinc-950/50 border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center -space-x-1 shrink-0">
                          {palette.colors.map((c, i) => (
                            <span
                              key={`${c}-${i}`}
                              className="w-5 h-5 rounded-full border border-zinc-950"
                              style={{ backgroundColor: c }}
                            />
                          ))}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs text-zinc-200 truncate">{palette.name}</div>
                          <div className="text-[10px] font-mono text-zinc-500 truncate">
                            {palette.colors.map((c) => c.toUpperCase()).join(' · ')}
                          </div>
                        </div>
                        {isActive && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/25 text-indigo-200 shrink-0">
                            当前
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => onApplyPalette(palette.id)}
                          className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-indigo-500/30 border border-zinc-700 hover:border-indigo-500/50 text-[11px] text-zinc-200 hover:text-indigo-100 transition-colors cursor-pointer shrink-0"
                        >
                          应用
                        </button>
                        <button
                          type="button"
                          aria-label={`删除配色 ${palette.name}`}
                          onClick={() => onDeletePalette(palette.id)}
                          className="p-1.5 rounded-md text-zinc-500 hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <p className="text-[10px] leading-relaxed text-zinc-500">
                配色方案保存在本机浏览器 localStorage 中；点右上角小锁可随时解除全局锁定。锁定只约束配色，结构和随机造型不受影响。
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
