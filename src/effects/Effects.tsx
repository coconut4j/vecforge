import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Upload } from 'lucide-react';
import { downloadBlobFile } from '../core/exporter';
import { blob, prepare } from '../burst/svg';
import { initial, styles, finishes, deform, chrome, type Params } from './kernel';
import { title, letters, metal, displacement, sheet, outline, W, H } from './vector';
import { behind, defaults, portrait } from './behind';
const racer = new URL('./racer.webp', import.meta.url).href;
import '../glass/glass.css';

export const names = { warp: '图像置换', metal: '液态金属', type: '动态文字' };
export type Mode = keyof typeof names;
const settings = (mode: Mode) => ({
  ...initial,
  angle: mode === 'type' ? 16 : 90,
  amount: mode === 'type' ? 64 : mode === 'warp' ? 31 : 42,
});
async function load(file: File, cover: boolean) {
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const c = sheet(),
      k = Math.min(1150 / img.width, 500 / img.height);
    if (cover) c.drawImage(img, 0, 0, W, H);
    else c.drawImage(img, (W - k * img.width) / 2, (H - k * img.height) / 2, k * img.width, k * img.height);
    return c.getImageData(0, 0, W, H).data;
  } finally {
    URL.revokeObjectURL(url);
  }
}
export function Effects({
  mode,
  change,
  onBack,
}: {
  mode: Mode;
  change: (m: Mode) => void;
  onBack: () => void;
}) {
  const [bank, update] = useState(() => ({
    type: settings('type'),
    metal: settings('metal'),
    warp: settings('warp'),
  }));
  const p = bank[mode];
  const set = (value: Params) => update((old) => ({ ...old, [mode]: value }));
  const [word, write] = useState('VECTOR'),
    [font, face] = useState('Arial Black, Arial, sans-serif');
  const [tracking, space] = useState(8),
    [echo, copies] = useState(4),
    [ink, color] = useState('#dbff51'),
    [accent, second] = useState('#8583ff');
  const [raw, vector] = useState(''),
    [photo, image] = useState<Uint8ClampedArray>(),
    [map, drive] = useState<Uint8ClampedArray>();
  const [mesh, grid] = useState(true),
    [count, density] = useState(48),
    [logo, shape] = useState(''),
    [pixel, shade] = useState(false);
  const [error, warn] = useState(''),
    [bg, tone] = useState('#10121c'),
    [custom, customFont] = useState('');
  const [flow, setFlow] = useState(true);
  const [opts, configure] = useState(defaults);
  const [demo, setDemo] = useState<Awaited<ReturnType<typeof portrait>>>();
  const [own, setOwn] = useState<typeof demo>();
  const [visible, reveal] = useState(true);
  const active = mode === 'warp' && flow;
  const subject = own ?? demo;
  useEffect(() => {
    if (active && !subject) {
      let live = true;
      portrait(racer)
        .then((value) => {
          if (live) setDemo(value);
        })
        .catch(() => {
          if (live) warn('示例加载失败，请上传透明立绘。');
        });
      return () => {
        live = false;
      };
    }
  }, [active, subject]);
  const control = (key: keyof typeof defaults, label: string, min: number, max: number) => (
    <label className="range">
      {label}
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        value={opts[key]}
        onChange={(e) => configure({ ...opts, [key]: +e.target.value })}
      />
      <output>{opts[key]}</output>
    </label>
  );
  const patch = (values: Partial<Params>) => set({ ...p, ...values });
  const upload = (label: string, accept: string, fn: (file: File) => Promise<void>) => (
    <label className="upload">
      <Upload size={14} />
      {label}
      <input
        type="file"
        className="sr-only"
        accept={accept}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          warn('');
          try {
            await fn(f);
          } catch {
            warn('无法读取文件，请检查格式或转为标准路径后重试。');
          }
        }}
      />
    </label>
  );
  const slider = (key: keyof Params, label: string, min: number, max: number) => (
    <label className="range">
      {label}
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={p[key]}
        onChange={(e) => patch({ [key]: +e.target.value })}
      />
      <output>{p[key]}</output>
    </label>
  );
  const d = useMemo(
    () => (mode === 'warp' ? '' : mode === 'metal' && logo ? logo : outline(letters(word, font, tracking))),
    [mode, word, font, tracking, logo],
  );
  const output = useMemo(() => {
    try {
      if (active) return subject ? { svg: behind(subject, opts, ink) } : { message: '' };
      if (mode === 'type') return { svg: title(d, p, ink, accent, echo) };
      if (mode === 'metal' && !pixel) return { svg: metal(d, p) };
      if (mode === 'warp' && !photo) return { svg: displacement(p, map, raw, ink, count, mesh) };
      const c = sheet();
      if (mode === 'metal') {
        c.fill(new Path2D(d), 'evenodd');
        const rgba = c.getImageData(0, 0, W, H).data;
        const mask = new Uint8Array(W * H);
        for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3];
        c.putImageData(new ImageData(chrome(mask, W, H, p), W, H), 0, 0);
      } else c.putImageData(new ImageData(deform(photo!, W, H, p, false, map), W, H), 0, 0);
      return { canvas: c.canvas };
    } catch (e) {
      return { message: (e as Error).message };
    }
  }, [active, subject, opts, mode, d, echo, p, pixel, photo, map, ink, accent, count, mesh, raw]);
  const [preview, show] = useState('');
  useEffect(() => {
    let live = true,
      url = '';
    const update = (data: Blob | null) => {
      if (live && data) {
        url = URL.createObjectURL(data);
        show(url);
      }
    };
    if (output.svg) update(blob(output.svg));
    else if (output.canvas) output.canvas.toBlob(update);
    else show('');
    return () => {
      live = false;
      URL.revokeObjectURL(url);
    };
  }, [output]);
  async function png() {
    const url = output.svg ? URL.createObjectURL(blob(output.svg)) : '';
    try {
      let canvas = output.canvas;
      if (url) {
        const img = new Image();
        img.src = url;
        await img.decode();
        const c = sheet(W * 2, H * 2);
        c.drawImage(img, 0, 0, W * 2, H * 2);
        if (active && visible && subject) {
          const { img, w, h } = subject;
          c.drawImage(img, W - w + 2 * opts.offset, 2 * (H - h), 2 * w, 2 * h);
        }
        canvas = c.canvas;
      }
      canvas?.toBlob((b) => (b ? downloadBlobFile(b, mode + '.png') : warn('导出失败')));
    } catch {
      warn('导出失败，请检查输入图片。');
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return (
    <div className="glass-lab">
      <header>
        <button onClick={onBack}>
          <ArrowLeft size={14} />
          总览
        </button>
        <h1>变形与材质工坊</h1>
        <button
          className="ml-auto"
          onClick={() => {
            set(settings(mode));
            warn('');
            configure(defaults);
            reveal(true);
            density(48);
            space(8);
            copies(4);
            color('#dbff51');
            second('#8583ff');
            grid(true);
            shade(false);
          }}
        >
          重置参数
        </button>
      </header>
      <main>
        <section>
          <div className="tools">
            {(Object.keys(names) as Mode[]).map((k) => (
              <button
                key={k}
                aria-pressed={mode === k}
                onClick={() => {
                  if (mode !== k) {
                    change(k);
                    warn('');
                  }
                }}
              >
                {names[k]}
              </button>
            ))}
          </div>
          <div className="stage">
            {preview && !output.message ? (
              <div
                style={{
                  position: 'relative',
                  width: 'min(100cqw,184.21cqh)',
                  overflow: 'hidden',
                  borderRadius: 12,
                }}
              >
                <img
                  alt={names[mode] + '预览'}
                  src={preview}
                  style={{ width: '100%', display: 'block', background: bg, borderRadius: 12 }}
                />
                {active && visible && subject && (
                  <img
                    alt="前景立绘"
                    src={subject.preview}
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      left: (opts.offset * 100) / W + '%',
                      width: '100%',
                    }}
                  />
                )}
              </div>
            ) : (
              <p role="alert">{output.message || '处理中…'}</p>
            )}
          </div>
          <div className="tools">
            <input type="color" aria-label="预览底色" value={bg} onChange={(e) => tone(e.target.value)} />
            <p>底色仅供预览 · {output.svg ? '矢量路径' : '像素渲染'}</p>
          </div>
        </section>
        <aside>
          {mode === 'warp' ? (
            <>
              <div className="tools">
                <button
                  aria-pressed={flow}
                  onClick={() => {
                    setFlow(true);
                    warn('');
                  }}
                >
                  立绘穿线
                </button>
                <button
                  aria-pressed={!flow}
                  onClick={() => {
                    setFlow(false);
                    warn('');
                  }}
                >
                  亮度置换
                </button>
              </div>
              {flow ? (
                <>
                  <h2>前景立绘</h2>
                  <div className="tools">
                    {upload('上传立绘', 'image/png,image/webp', async (file) => {
                      const url = URL.createObjectURL(file);
                      try {
                        setOwn(await portrait(url));
                        reveal(true);
                      } catch (e) {
                        warn((e as Error).message);
                      } finally {
                        URL.revokeObjectURL(url);
                      }
                    })}
                    <button
                      onClick={() => {
                        setOwn(undefined);
                        reveal(true);
                        warn('');
                      }}
                    >
                      示例
                    </button>
                  </div>
                  <p>使用透明 PNG / WebP，线条会沿人物轮廓弯曲。</p>
                  {control('offset', '左右位置', -250, 250)}
                  <h2>背景线条</h2>
                  {control('bend', '弯曲量', -100, 120)}
                  {control('reach', '影响范围', 100, 340)}
                  {control('lines', '线条数量', 3, 64)}
                  {control('width', '线宽', 1, 16)}
                  <div className="tools">
                    <input
                      aria-label="线色"
                      type="color"
                      value={ink}
                      onChange={(e) => color(e.target.value)}
                    />
                    <label>
                      <input type="checkbox" checked={visible} onChange={(e) => reveal(e.target.checked)} />{' '}
                      显示立绘
                    </label>
                  </div>
                  <p>SVG 只含背景线。PNG 按当前显示导出，底色透明。</p>
                </>
              ) : (
                <>
                  <h2>原图 A</h2>
                  <div className="tools">
                    <button
                      aria-pressed={!raw && !photo}
                      onClick={() => {
                        vector('');
                        image(undefined);
                      }}
                    >
                      线网
                    </button>
                    {upload('SVG 路径', '.svg', async (f) => {
                      vector(await f.text());
                      image(undefined);
                    })}
                    {upload('位图', 'image/*', async (f) => {
                      image(await load(f, false));
                      vector('');
                    })}
                  </div>
                  {!raw && !photo && (
                    <>
                      <label className="range">
                        密度
                        <input
                          type="range"
                          min={12}
                          max={110}
                          value={count}
                          onChange={(e) => density(+e.target.value)}
                        />
                        <output>{count}</output>
                      </label>
                      <div className="tools">
                        <input
                          type="color"
                          aria-label="线色"
                          value={ink}
                          onChange={(e) => color(e.target.value)}
                        />
                        <label>
                          <input type="checkbox" checked={mesh} onChange={(e) => grid(e.target.checked)} />{' '}
                          交叉网格
                        </label>
                      </div>
                    </>
                  )}
                  <h2>置换图 B</h2>
                  <div className="tools">
                    <button aria-pressed={!map} onClick={() => drive(undefined)}>
                      水波
                    </button>
                    {upload(map ? '更换置换图' : '上传置换图', 'image/*', async (f) =>
                      drive(await load(f, true)),
                    )}
                  </div>
                  <p>{map ? '按亮度偏移，灰色中性，置换图铺满画布' : '水波中心在画布中央'}</p>
                  {slider('amount', '置换量', -90, 90)}
                  {slider('angle', '方向 °', -180, 180)}
                  {!map && (
                    <>
                      {slider('cycles', '圈数', 1, 12)}
                      {slider('phase', '相位 °', 0, 360)}
                    </>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              <h2>素材</h2>
              {mode === 'metal' && (
                <div className="tools">
                  <button aria-pressed={!logo} onClick={() => shape('')}>
                    文字
                  </button>
                  {upload('导入轮廓', '.svg,.png', async (f) => {
                    const art = await prepare(f);
                    const c = sheet();
                    const data = c.createImageData(1400, 900);
                    data.data.set(art.rgba);
                    const temp = sheet(1400, 900);
                    temp.putImageData(data, 0, 0);
                    c.drawImage(temp.canvas, 0, -70);
                    shape(outline(c));
                  })}
                </div>
              )}
              {(mode === 'type' || !logo) && (
                <>
                  <input
                    aria-label="文字内容"
                    type="text"
                    maxLength={40}
                    value={word}
                    onChange={(e) => write(e.target.value)}
                  />
                  <div className="tools">
                    <select aria-label="字体" value={font} onChange={(e) => face(e.target.value)}>
                      <option value="Arial Black, Arial, sans-serif">粗黑体</option>
                      <option value="serif">衬线</option>
                      <option value="monospace">等宽</option>
                      {custom && <option value={custom}>本地字体</option>}
                    </select>
                    {upload('本地字体', '.ttf,.otf,.woff,.woff2', async (f) => {
                      const family = 'Custom' + Date.now();
                      const ff = await new FontFace(family, await f.arrayBuffer(), {
                        weight: '900',
                      }).load();
                      document.fonts.add(ff);
                      customFont(family);
                      face(family);
                    })}
                  </div>
                  <label className="range">
                    字距
                    <input
                      type="range"
                      min="-20"
                      max="120"
                      value={tracking}
                      onChange={(e) => space(+e.target.value)}
                    />
                    <output>{tracking}</output>
                  </label>
                </>
              )}
              {mode === 'metal' ? (
                <>
                  <h2>金属表面</h2>
                  <div className="tools">
                    <button aria-pressed={!pixel} onClick={() => shade(false)}>
                      矢量电镀
                    </button>
                    <button aria-pressed={pixel} onClick={() => shade(true)}>
                      液态反光
                    </button>
                  </div>
                  <div className="choices mt-3">
                    {finishes.map((name, i) => (
                      <button key={i} aria-pressed={i === p.finish} onClick={() => patch({ finish: i })}>
                        {name}
                      </button>
                    ))}
                  </div>
                  {slider('amount', '流动', 0, 100)}
                  {slider('angle', '光向 °', -180, 180)}
                  {slider('bevel', '倒角', 1, 25)}
                  {slider('phase', '相位 °', 0, 360)}
                  {pixel && slider('contrast', '对比度', 50, 180)}
                </>
              ) : (
                <>
                  <h2>字形变换</h2>
                  <div className="tools">
                    {styles.map((name, i) => (
                      <button key={i} aria-pressed={p.style === i} onClick={() => patch({ style: i })}>
                        {name}
                      </button>
                    ))}
                  </div>
                  {slider('amount', '变形', -95, 95)}
                  {slider('angle', '倾斜 %', -50, 50)}
                  {[0, 2].includes(p.style) && (
                    <>
                      {slider('cycles', '周期', 1, 6)}
                      {slider('phase', '相位 °', 0, 360)}
                    </>
                  )}
                  <label className="range">
                    残影
                    <input
                      type="range"
                      min={0}
                      max={10}
                      value={echo}
                      onChange={(e) => copies(+e.target.value)}
                    />
                    <output>{echo}</output>
                  </label>
                  <div className="tools">
                    字色
                    <input type="color" value={ink} onChange={(e) => color(e.target.value)} />
                    残影
                    <input type="color" value={accent} onChange={(e) => second(e.target.value)} />
                  </div>
                </>
              )}
            </>
          )}
          <footer>
            {error && <p role="alert">{error}</p>}
            {output.svg ? (
              <button className="save" onClick={() => downloadBlobFile(blob(output.svg!), mode + '.svg')}>
                {active ? '导出背景线 SVG' : '导出 SVG'}
              </button>
            ) : (
              <p>像素模式仅导出 PNG</p>
            )}
            <button className="w-full mt-2" disabled={!output.canvas && !output.svg} onClick={png}>
              导出 PNG · {output.svg ? '2800 × 1520' : '1400 × 760'}
            </button>
          </footer>
        </aside>
      </main>
    </div>
  );
}
