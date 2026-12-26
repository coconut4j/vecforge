import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Droplets, Download, RotateCcw, Upload } from 'lucide-react';
import { defaults, render, type Optics, type Shape, type Pass } from './optics';
import { prepare, type Art } from './art';
import { downloadBlobFile } from '../core/exporter';
import { createZipBlob, type ZipEntry } from '../core/zip';
import './glass.css';

const shapes: [Shape, string][] = [
  ['liquid', '融合水滴'],
  ['pill', '胶囊'],
  ['drop', '圆透镜'],
  ['tile', '圆角方块'],
  ['dots', '玻璃点阵'],
  ['star', '星形'],
  ['text', '文字'],
];
const materials: [string, Partial<Optics>][] = [
  ['清透原色', {}],
  ['柔雾', { frost: 0.016, bend: 0.05, density: 0.18, shine: 0.62 }],
  ['虹彩', { dispersion: 0.23, bend: 0.18, depth: 0.15, tint: '#e9ccff' }],
  ['冰晶', { depth: 0.16, bend: 0.22, density: 0.26, shine: 1.4, tint: '#7dfbff' }],
  ['琥珀', { tint: '#ff9100', density: 0.48, shine: 1.35, depth: 0.15 }],
  ['莓果冻', { tint: '#ff3383', density: 0.44, bend: 0.08, shine: 1.6, frost: 0.004 }],
  ['黑曜石', { tint: '#100e23', density: 0.76, shine: 1.3, light: 310 }],
  ['薄膜', { tint: '#bcffac', depth: 0.04, dispersion: 0.16, shadow: 0.1, bend: 0.06 }],
];
const initial: Art = { shape: 'liquid', background: 'aurora', text: 'GLASS', lettering: true };
const outputs = [
  ['composite', '合成 PNG'],
  ['rim', '透明质感 PNG'],
  ['layer', '折射图层 PNG'],
  ['zip', '分层 ZIP'],
];
function paint(
  canvas: HTMLCanvasElement,
  data: ReturnType<typeof prepare>,
  p: Optics,
  pass: Pass | 'original',
) {
  const { src, w, h, f } = data;
  canvas.width = w;
  canvas.height = h;
  canvas.style.width = `min(100cqw, ${(w / h) * 100}cqh)`;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(w, h);
  image.data.set(pass === 'original' ? src : render(src, w, h, f, p, pass));
  c.putImageData(image, 0, 0);
}
export function GlassView({ onBack }: { onBack: () => void }) {
  const [art, setArt] = useState(initial),
    [p, set] = useState(defaults);
  const [edge, setEdge] = useState(2048),
    [output, setOutput] = useState('composite');
  const [view, show] = useState<'original' | 'composite' | 'rim'>('composite');
  const [busy, working] = useState(false),
    [error, warn] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      try {
        paint(canvas.current!, prepare(drag ? 640 : 1152, art, p), p, view);
      } catch {
        warn('无法读取图像，请改用本地 PNG 或 JPG。');
      }
    });
    return () => cancelAnimationFrame(id);
  }, [art, p, view, drag]);
  function upload(key: 'custom' | 'photo') {
    return (
      <label className="upload">
        <Upload size={14} />
        {key === 'photo' ? '上传背景' : '导入轮廓 · SVG / 透明 PNG'}
        <input
          type="file"
          className="sr-only"
          accept={key === 'photo' ? 'image/jpeg,image/png,image/webp' : 'image/png,image/svg+xml'}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            e.target.value = '';
            const url = URL.createObjectURL(file);
            try {
              const img = new Image();
              img.src = url;
              await img.decode();
              if (!img.naturalWidth) throw Error();
              setArt((old) => ({
                ...old,
                [key]: img,
                ...(key === 'photo' ? { background: 'photo' as const } : { shape: 'custom' as const }),
              }));
              warn('');
              show('composite');
            } catch {
              warn('读取失败，请选择有效的本地图片。');
            } finally {
              URL.revokeObjectURL(url);
            }
          }}
        />
      </label>
    );
  }
  async function save() {
    working(true);
    warn('');
    try {
      await new Promise((resolve) => setTimeout(resolve, 40));
      const data = prepare(edge, art, p),
        target = document.createElement('canvas');
      const files: ZipEntry[] = [];
      const passes: Pass[] =
        output === 'zip' ? ['composite', 'layer', 'rim', 'shadow', 'map', 'mask'] : [output as Pass];
      for (const pass of passes) {
        paint(target, data, p, pass);
        const blob = await new Promise<Blob>((resolve, reject) =>
          target.toBlob((b) => (b ? resolve(b) : reject())),
        );
        if (output !== 'zip') downloadBlobFile(blob, 'glass-' + pass + '.png');
        else files.push({ name: pass + '.png', data: new Uint8Array(await blob.arrayBuffer()) });
      }
      if (output === 'zip') {
        files.push({
          name: 'README.txt',
          data: [
            'composite 为最终合成。layer 已包含当前背景的折射与阴影，请原位叠加。',
            'rim 为不含背景的着色和高光，shadow 为独立阴影，mask 为灰度轮廓。',
            'map 为 RG 位移图，128 为中性，红、绿分别表示横向和纵向采样偏移，最大偏移为短边的 25%。',
            '透明图层不会重新折射其他背景。',
            JSON.stringify({ shape: art.shape, ...p }, null, 2),
          ].join('\n'),
        });
        downloadBlobFile(createZipBlob(files), 'glass-layers.zip');
      }
    } catch {
      warn('导出失败，请降低尺寸或更换图片。');
    } finally {
      working(false);
    }
  }
  function slider(
    key: Exclude<keyof Optics, 'tint'>,
    label: string,
    min: number,
    max: number,
    unit = '%',
    factor = 100,
  ) {
    return (
      <label className="range">
        <span>{label}</span>
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          aria-label={label}
          value={Math.round(p[key] * factor)}
          onChange={(e) => set({ ...p, [key]: +e.target.value / factor })}
        />
        <output>
          {Math.round(p[key] * factor)}
          {unit}
        </output>
      </label>
    );
  }
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const limit = (n: number) => Math.min(1, Math.max(n, 0));
    set((old) => ({
      ...old,
      x: limit((e.clientX - r.left) / r.width),
      y: limit((e.clientY - r.top) / r.height),
    }));
  };
  return (
    <div className="glass-lab">
      <header>
        <button onClick={onBack}>
          <ArrowLeft size={15} />
          总览
        </button>
        <Droplets color="#a3cfff" />
        <h1>液态玻璃工坊</h1>
        <button
          className="ml-auto"
          onClick={() => {
            set(defaults);
            setArt(initial);
            show('composite');
            warn('');
          }}
        >
          <RotateCcw size={14} />
          重置
        </button>
      </header>
      <main>
        <section>
          <div className="tools">
            {(
              [
                ['aurora', '极光'],
                ['sunset', '日落'],
                ['grid', '暗网格'],
                ...(art.photo ? [['photo', '我的图片']] : []),
              ] as [Art['background'], string][]
            ).map(([id, name]) => (
              <button
                key={id}
                aria-pressed={art.background === id}
                onClick={() => {
                  setArt({ ...art, background: id });
                  show('composite');
                }}
              >
                {name}
              </button>
            ))}
            {upload('photo')}
            {art.background !== 'photo' && art.shape !== 'text' && (
              <label className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={art.lettering}
                  onChange={(e) => setArt({ ...art, lettering: e.target.checked })}
                />
                示例文字
              </label>
            )}
          </div>
          <div className="stage">
            <canvas
              ref={canvas}
              className="checkerboard-dark"
              aria-label="玻璃效果预览"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag(true);
                pos(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) pos(e);
              }}
              onLostPointerCapture={() => setDrag(false)}
            />
          </div>
          <div className="tools">
            {(
              [
                ['original', '原图'],
                ['composite', '折射合成'],
                ['rim', '透明质感'],
              ] as const
            ).map(([id, name]) => (
              <button key={id} aria-pressed={view === id} onClick={() => show(id)}>
                {name}
              </button>
            ))}
          </div>
          <p>
            {view === 'rim'
              ? '透明质感仅保留高光和着色，不含背景折射。'
              : view === 'original'
                ? '原始背景 · 切回折射合成查看效果'
                : art.shape === 'liquid'
                  ? '拖动玻璃靠近右上方水滴，观察融合效果'
                  : '拖动玻璃调整位置'}
          </p>
        </section>
        <aside>
          <h2>玻璃形状</h2>
          <div className="choices">
            {[...shapes, ...(art.custom ? [['custom', '我的轮廓'] as [Shape, string]] : [])].map(
              ([id, name]) => (
                <button
                  key={id}
                  aria-pressed={art.shape === id}
                  onClick={() => {
                    setArt({ ...art, shape: id });
                    show('composite');
                  }}
                >
                  {name}
                </button>
              ),
            )}
          </div>
          {art.shape === 'text' && (
            <input
              aria-label="玻璃文字"
              type="text"
              value={art.text}
              maxLength={24}
              onChange={(e) => setArt({ ...art, text: e.target.value })}
            />
          )}
          {upload('custom')}
          {slider('size', '大小', 20, 160)}
          {['liquid', 'pill', 'tile'].includes(art.shape) && slider('radius', '圆角', 0, 24)}
          {art.shape === 'liquid' && slider('fusion', '融合范围', 0, 40)}
          <h2>材质预设</h2>
          <div className="choices">
            {materials.map(([name, props]) => (
              <button
                key={name}
                onClick={() => {
                  set({
                    ...defaults,
                    ...props,
                    x: p.x,
                    y: p.y,
                    size: p.size,
                    fusion: p.fusion,
                    radius: p.radius,
                  });
                  show('composite');
                }}
              >
                {name}
              </button>
            ))}
          </div>
          {slider('bend', '折射', -25, 25)}
          {slider('depth', '边缘厚度', 1, 28)}
          {slider('frost', '磨砂', 0, 40, '‰', 1000)}
          {slider('dispersion', '色散', 0, 35)}
          {slider('light', '光向', 0, 360, '°', 1)}
          {slider('shine', '高光', 0, 200)}
          {slider('shadow', '投影', 0, 90)}
          <label className="flex items-center gap-3">
            染色
            <input type="color" value={p.tint} onChange={(e) => set({ ...p, tint: e.target.value })} />
            {p.tint}
          </label>
          {slider('density', '浓度', 0, 95)}
          <footer>
            <div className="tools">
              <select aria-label="导出内容" value={output} onChange={(e) => setOutput(e.target.value)}>
                {outputs.map(([id, name]) => (
                  <option value={id} key={id}>
                    {name}
                  </option>
                ))}
              </select>
              <select aria-label="导出长边" value={edge} onChange={(e) => setEdge(+e.target.value)}>
                {[1024, 2048, 3072].map((n) => (
                  <option key={n} value={n}>
                    {n} px
                  </option>
                ))}
              </select>
            </div>
            <p>
              {output === 'zip'
                ? '合成、折射层、质感、投影、位移图和蒙版'
                : output === 'layer'
                  ? '含当前背景折射，适合原位叠加'
                  : output === 'rim'
                    ? '仅保留透明高光与着色'
                    : '包含背景，按原始宽高比输出'}
            </p>
            <button className="save" disabled={busy} onClick={save}>
              <Download size={15} />
              {busy ? '正在渲染…' : '导出 ' + outputs.find((o) => o[0] === output)?.[1]}
            </button>
            {error && <div role="alert">{error}</div>}
          </footer>
        </aside>
      </main>
    </div>
  );
}
