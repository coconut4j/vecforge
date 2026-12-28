import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import { defaultGlass, glassRegion, pixelLimit } from '../photoshop/glass-size.js';

// Huge canvases (the user's 29528 × 14806 banner is 437 MP) must not produce a
// default glass that exceeds the 24 MP padded render budget.
assert.deepEqual(defaultGlass(1200, 800), { width: 360, height: 160, scaled: false });
for (const [w, h] of [
  [29528, 14806],
  [100000, 100000],
  [30000, 30000],
]) {
  const g = defaultGlass(w, h);
  assert.ok(g.scaled, w + ' × ' + h);
  assert.ok(glassRegion(g.width, g.height).pixels <= pixelLimit);
}

const html = await readFile('photoshop/dist/index.html', 'utf8');
const code = await readFile('photoshop/dist/main.js', 'utf8');
assert.match(html, /header,footer \{display:flex;flex-direction:column/);
assert.match(html, /#scroll \{display:flex;flex-direction:column;overflow:auto/);
assert.match(html, /id="scroll"/);
assert.match(html, /html,body .*height:100%/);
assert.match(code, /fitPanelHeight/);

const controls = {};
function mount(markup) {
  for (const [, tag, id] of markup.matchAll(/<([^>]*?id="([^"]+)"[^>]*)>/g)) {
    controls[id] = {
      id,
      style: {},
      textContent: '',
      value: tag.match(/value="([^"]+)"/)?.[1],
      disabled: false,
      scrollTop: 0,
      set innerHTML(markup) {
        mount(markup);
      },
      addEventListener(type, fn) {
        this[type] = fn;
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, width: 0, height: 0 };
      },
    };
  }
}
mount(html);

const docEvents = {};
const documentMock = {
  getElementById: (id) => controls[id],
  querySelectorAll: () => [],
  addEventListener(type, fn) {
    docEvents[type] = fn;
  },
  removeEventListener(type) {
    delete docEvents[type];
  },
};

const W = 180,
  H = 100;
const writes = [];
const sampled = [];
let nextLayerId = 42;
let historyOps = 0,
  reads = 0;
const proofs = [];
function createLayer({ name }) {
  const layer = {
    name,
    id: nextLayerId++,
    kind: 'pixel',
    visible: true,
    bounds: { left: 0, top: 0, right: 1, bottom: 1 },
    move: async () => {},
  };
  doc.layers.unshift(layer);
  return layer;
}
const doc = {
  id: 7,
  width: W,
  height: H,
  mode: 1,
  bitsPerChannel: 8,
  layers: [{ id: 2, name: '背景', visible: true, bounds: { left: 0, top: 0, right: W, bottom: H } }],
  activeLayers: [{ id: 2 }],
  createLayer,
  selection: null,
};
function findLayer(layers, id) {
  for (const layer of layers) if (layer.id === id) return layer;
  return null;
}
function imageData(width, height, components, bytes) {
  return { width, height, components, data: bytes, dispose() {} };
}
const ps = {
  app: {
    documents: [doc],
    activeDocument: doc,
    showAlert: async (s) => {
      throw Error('unexpected alert: ' + s);
    },
  },
  constants: {
    DocumentMode: { RGB: 1 },
    BitsPerChannelType: { EIGHT: 8 },
    LayerKind: { GROUP: 'group' },
    ElementPlacement: { PLACEBEFORE: 'above', PLACEAFTER: 'below' },
  },
  core: {
    executeAsModal: (fn) =>
      fn({
        isCancelled: false,
        hostControl: {
          suspendHistory: async () => ++historyOps,
          resumeHistory: async () => ++historyOps,
        },
      }),
  },
  imaging: {
    getPixels: async ({ layerID, sourceBounds: b, targetSize }) => {
      reads++;
      if (layerID == null) sampled.push(doc.layers[0]?.visible);
      const bw = b.right - b.left,
        bh = b.bottom - b.top;
      const tw = Math.max(1, Math.round(targetSize?.width ?? bw)),
        th = Math.max(1, Math.round(targetSize?.height ?? bh));
      const data = new Uint8Array(tw * th * 4);
      for (let y = 0; y < th; y++)
        for (let x = 0; x < tw; x++) {
          const i = 4 * (y * tw + x);
          data[i] = (b.left + Math.round((x * bw) / tw)) % 256;
          data[i + 1] = (b.top + Math.round((y * bh) / th)) % 256;
          data[i + 2] = 140;
          data[i + 3] = 255;
        }
      return {
        sourceBounds: { left: b.left, top: b.top, right: b.right, bottom: b.bottom },
        level: 0,
        imageData: { width: tw, height: th, components: 4, getData: async () => data, dispose() {} },
      };
    },
    getSelection: async ({ sourceBounds: b, targetSize }) => {
      const bw = b.right - b.left,
        bh = b.bottom - b.top;
      const tw = Math.max(1, Math.round(targetSize?.width ?? bw)),
        th = Math.max(1, Math.round(targetSize?.height ?? bh));
      const data = new Uint8Array(tw * th);
      const bounds = doc.selection?.bounds;
      if (bounds)
        for (let y = 0; y < th; y++)
          for (let x = 0; x < tw; x++) {
            const px = b.left + ((x + 0.5) * bw) / tw,
              py = b.top + ((y + 0.5) * bh) / th;
            const inside = doc.selection.inside
              ? doc.selection.inside(px, py)
              : px >= bounds.left && px < bounds.right && py >= bounds.top && py < bounds.bottom;
            data[y * tw + x] = inside ? 255 : 0;
          }
      return {
        sourceBounds: { left: b.left, top: b.top, right: b.right, bottom: b.bottom },
        level: 0,
        imageData: { width: tw, height: th, components: 1, getData: async () => data, dispose() {} },
      };
    },
    encodeImageData: ({ imageData }) => {
      proofs.push(imageData.data);
      return 'frame' + proofs.length;
    },
    createImageDataFromBuffer: (bytes, o) => imageData(o.width, o.height, o.components, bytes),
    putPixels: async ({ layerID, targetBounds, imageData, replace }) => {
      const layer = findLayer(doc.layers, layerID);
      assert.ok(layer, 'putPixels layer ' + layerID);
      layer.bounds = {
        left: targetBounds.left,
        top: targetBounds.top,
        right: targetBounds.left + imageData.width,
        bottom: targetBounds.top + imageData.height,
      };
      writes.push({
        layerID,
        replace,
        left: targetBounds.left,
        top: targetBounds.top,
        width: imageData.width,
        height: imageData.height,
        bytes: imageData.data,
      });
    },
  },
};

let tick;
vm.runInNewContext(code, {
  setTimeout,
  clearTimeout,
  setInterval(fn) {
    tick = fn;
  },
  require: (id) => {
    if (id === 'uxp') return uxp;
    assert.equal(id, 'photoshop');
    return ps;
  },
  document: documentMock,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Glass opens first. Presets keep the current dimensions and need no document writes.
assert.equal(controls.tabmore, undefined);
controls.look1.click();
assert.equal(controls.numfrost.value, '28');
controls.look2.click();
assert.equal(controls.numdispersion.value, '18');
controls.look0.click();
assert.equal(controls.numfrost.value, '0');
doc.activeLayers = [doc.layers[0]];
controls.tab8.click();
assert.match(controls.valuesource.textContent, /#2/);
await wait(90);
assert.equal(controls.proof.src, 'data:image/jpeg;base64,frame1');
assert.equal(reads, 1);
controls.compare.click();
await wait(90);
assert.equal(controls.quality.textContent, '原图');
assert.notDeepEqual(proofs[0], proofs[1]);
controls.stage.click();
await wait(90);
assert.deepEqual(proofs[0], proofs[2]);
assert.equal(reads, 1, 'original and effect use cached pixels');
controls.stage.pointerdown({ clientX: 50, clientY: 50 });
docEvents.pointermove({ clientX: 50, clientY: 100, pointerId: 1 });
docEvents.pointerup({ clientX: 50, clientY: 100, pointerId: 1 });
controls.stage.click();
assert.equal(controls.numangle.value, '90');
controls.trackcount.getBoundingClientRect = () => ({ left: 0, width: 100 });
controls.trackcount.pointerdown({ clientX: 1 });
for (let i = 2; i <= 80; i++) docEvents.pointermove({ clientX: i });
await wait(65);
assert.equal(controls.quality.textContent, '快速预览');
docEvents.pointerup({ clientX: 110 });
await wait(80);
assert.equal(controls.numcount.value, '480');
assert.equal(proofs.length, 5, 'coalesces rapid slider movement');
controls.burst.click();
assert.equal(controls.numlength.value, '52');
controls.crystal.click();
controls.advanced.click();
assert.equal(controls.numglint.value, '95');
await wait(70);
const glass = proofs.at(-1);
controls.numglint.change({ target: { value: '0' } });
await wait(70);
assert.notDeepEqual(proofs.at(-1), glass, 'cut edges affect preview');
controls.collapse.click();
const paused = proofs.length;
controls.plusangle.click();
await wait(65);
assert.equal(proofs.length, paused);
controls.collapse.click();
controls.reset.click();
assert.equal(controls.apply.disabled, false, 'reset keeps layer');
assert.equal(writes.length, 0);
assert.equal(historyOps, 0);
assert.equal(doc.layers[0].visible, true);
for (let i = 0; i < 5; i++) {
  controls['type' + i].click();
  await wait(80);
  assert.equal(controls.proof.style.display, 'block', controls.quality.textContent);
}
controls.type0.click();
const beforeSwitch = proofs.length;
// Selection-first glass: Photoshop's own marquee/lasso mask is the geometry.
// No frosted appearance layer is created, moved or resized first.
doc.selection = null;
controls.tablens.click();
assert.equal(controls.apply.textContent, '生成选区玻璃');
assert.equal(controls.apply.disabled, true);
assert.match(controls.lensSelection.textContent, /没有选区/);
assert.equal(controls.monitor.style.display, 'none');
assert.equal(doc.layers.length, 1);
assert.ok(controls.plusbend && controls.minusbend && controls.trackbend);
await wait(90);

doc.selection = { bounds: { left: 55, top: 15, right: 110, bottom: 85 } };
tick();
await wait(100);
assert.equal(controls.apply.disabled, false);
assert.equal(controls.apply.textContent, '生成选区玻璃');
assert.match(controls.lensSelection.textContent, /55 × 70/);
assert.equal(controls.monitor.style.display, 'flex');
assert.equal(writes.length, 0, 'selection preview must not write Photoshop layers');

await controls.apply.click();
assert.equal(writes.length, 1);
assert.equal(doc.layers.length, 2);
const resultLayer = doc.layers[0];
assert.equal(resultLayer.id, 42);
assert.match(resultLayer.name, /液态玻璃/);
assert.doesNotMatch(resultLayer.name, /外观/);
const glassWrite = writes[0];
assert.ok(
  glassWrite.left <= 55 &&
    glassWrite.top <= 15 &&
    glassWrite.left + glassWrite.width >= 110 &&
    glassWrite.top + glassWrite.height >= 85,
  'result covers the marquee and its refraction margin',
);
assert.equal(resultLayer.visible, true);
assert.equal(controls.apply.textContent, '更新当前玻璃');
assert.match(controls.status.textContent, /已生成/);
assert.equal(sampled.at(-1), true, 'first pass samples the visible composition');

const readsAfterFirst = reads;
await wait(100);
assert.equal(reads, readsAfterFirst, 'repeat preview reuses the cached backdrop instead of sampling its own glass');

controls.plusbend.click();
await wait(110);
assert.equal(writes.length, 1, 'live parameter preview stays out of Photoshop');
assert.ok(proofs.length > beforeSwitch + 1, 'live preview refreshed');
await controls.apply.click();
assert.equal(writes.length, 2);
assert.equal(doc.layers.length, 2, 'same selection updates the existing result layer');
assert.equal(writes.at(-1).layerID, resultLayer.id);
assert.equal(resultLayer.visible, true);
assert.equal(sampled.at(-1), false, 'existing glass is hidden while sampling the backdrop');

controls.reset.click();
await wait(80);
assert.equal(controls.apply.textContent, '更新当前玻璃');
assert.equal(controls.apply.disabled, false);
assert.equal(doc.layers.length, 2);

// A lasso-style custom mask can have any shape; only its current selection
// mask is used. A changed selection starts a separate result layer.
doc.selection = {
  bounds: { left: 25, top: 15, right: 70, bottom: 50 },
  inside: (x, y) => (x >= 25 && x <= 65 && y >= 15 && y <= 45) || (x >= 45 && x <= 70 && y >= 25 && y <= 50),
};
tick();
await wait(110);
assert.match(controls.lensSelection.textContent, /45 × 35/);
assert.equal(controls.apply.textContent, '生成选区玻璃');
await controls.apply.click();
assert.equal(doc.layers.length, 3);
const secondResult = doc.layers[0];
assert.notEqual(secondResult.id, resultLayer.id);
assert.equal(writes.at(-1).layerID, secondResult.id);
assert.match(secondResult.name, /液态玻璃/);
assert.equal(controls.apply.textContent, '更新当前玻璃');
doc.selection = null;
console.log(
  'Panel shatter: five previews, compare, drag, edge lighting, pause, reset, document switch and size guard passed',
);
console.log(
  'Panel lens passed: arbitrary PS selection masks generate directly, repeated tuning updates the cached-backdrop result layer without any appearance proxy',
);

// Simulate Photoshop history rollback, including layer visibility and order.
doc.width = W;
doc.height = H;
doc.id++;
const original = doc.layers.at(-1);
doc.layers = [original];
doc.activeLayers = [original];
const commits = [];
let currentDialog;
documentMock.body = {
  appendChild(dialog) {
    currentDialog = dialog;
    dialog.parentNode = this;
  },
  removeChild() {
    currentDialog = null;
  },
};
documentMock.createElement = () => ({
  set innerHTML(markup) {
    mount(markup);
  },
  showModal() {
    return new Promise((resolve) => {
      this.close = resolve;
    });
  },
});
ps.core.executeAsModal = async (fn, options) => {
  const layers = doc.layers.slice(),
    visible = layers.map((l) => l.visible);
  return fn({
    isCancelled: false,
    hostControl: {
      suspendHistory: async () => 7,
      resumeHistory: async (_, commit) => {
        commits.push(commit);
        if (options.interactive) assert.equal(commit, false);
        if (!commit) {
          doc.layers = layers;
          layers.forEach((l, i) => (l.visible = visible[i]));
        }
      },
    },
  });
};
controls.tab8.click();
controls.bindsource.click();
const startCount = writes.length;
const cancel = controls.live.click();
await wait(100);
assert.equal(doc.layers.length, 2, controls.status.textContent);
assert.equal(original.visible, false);
assert.equal(writes.length, startCount + 1);
const firstProof = writes.at(-1).bytes;
const map = controls['live-map'];
map.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100 });
map.pointerdown({ clientX: 60, clientY: 45 });
docEvents.pointermove({ clientX: 120, clientY: 45, pointerId: 1 });
docEvents.pointerup({ clientX: 120, clientY: 45, pointerId: 1 });
assert.equal(controls['live-length'].value, 30);
assert.equal(controls['live-angle'].value, 0);
assert.equal(controls['live-marker'].style.left, '25%');
await wait(60);
const afterMap = writes.length;
const angle = controls['live-angle'];
angle.value = 95;
for (let i = 0; i < 20; i++) angle.input();
await wait(100);
assert.equal(writes.length, afterMap, 'no Photoshop write while a slider is still moving');
await wait(110);
assert.equal(writes.length, afterMap + 1, 'one deferred Photoshop write after input rests');
assert.notDeepEqual(writes.at(-1).bytes, firstProof);
assert.equal(doc.layers.length, 2);
controls['live-enabled'].checked = false;
controls['live-enabled'].change();
await wait(50);
assert.equal(original.visible, true);
assert.equal(doc.layers[0].visible, false);
controls['live-cancel'].click();
await cancel;
assert.deepEqual(doc.layers, [original]);
assert.equal(controls.numangle.value, '-12');
assert.deepEqual(commits, [false]);
ps.constants.PathKind = { WORKPATH: 'work' };
doc.pathItems = [
  { kind: 'work', subPathItems: [{ pathPoints: [{ anchor: [45, 50], rightDirection: [45, 5] }] }] },
];
controls.pathFocus.click();
assert.equal(controls.numangle.value, '-90');
assert.equal(controls.numlength.value, '25');

const confirm = controls.live.click();
await wait(100);
assert.equal(controls['live-marker'].style.left, '25%');
assert.equal(controls['live-marker'].style.top, '50%');
controls['live-angle'].value = 60;
controls['live-angle'].change();
controls['live-ok'].click();
await confirm;
assert.deepEqual(commits, [false, false, true]);
assert.equal(controls.numangle.value, '60');
assert.equal(doc.layers.length, 2);
assert.equal(original.visible, false);
assert.match(doc.layers[0].name, /定向破碎/);
doc.layers = [original];
original.visible = true;
controls.tab8.click();
controls.bindsource.click();
const dismiss = controls.live.click();
await wait(90);
assert.equal(doc.layers.length, 2);
currentDialog.close();
await dismiss;
assert.deepEqual(doc.layers, [original]);
const put = ps.imaging.putPixels;
ps.imaging.putPixels = async () => {
  throw Error('write failed');
};
await controls.live.click();
assert.match(controls.status.textContent, /write failed/);
assert.deepEqual(doc.layers, [original]);
ps.imaging.putPixels = put;
assert.equal(currentDialog, null);
console.log(
  'Canvas preview: live pixels, coalescing, original, rollback, confirmation, dismissal and write failure passed',
);
doc.width = 1600;
doc.height = 900;
original.bounds = { left: 0, top: 0, right: 1600, bottom: 900 };
controls.tab8.click();
const large = controls.live.click();
await wait(250);
assert.equal(writes.at(-1).width, 1600);
assert.equal(writes.at(-1).height, 900);
controls['live-cancel'].click();
await large;
assert.deepEqual(doc.layers, [original]);
console.log('Canvas preview: scaled large document rollback passed');

doc.id++;
doc.width = W;
doc.height = H;
original.bounds = { left: 0, top: 0, right: W, bottom: H };
const foreground = {
  id: 8,
  name: '轮廓',
  visible: true,
  bounds: { left: 55, top: 15, right: 110, bottom: 85 },
};
doc.layers = [foreground, original];
{
  controls.tablens.click();
  controls.tab7.click();
  doc.activeLayers = [foreground];
  controls.bindsilhouette.click();
  doc.activeLayers = [original];
  controls.bindsource.click();
  const live = controls.live.click();
  await wait(120);
  assert.equal(doc.layers.length, 3, controls.status.textContent);
  assert.equal(foreground.visible, false);
  controls['live-cancel'].click();
  await live;
  assert.deepEqual(doc.layers, [foreground, original]);
  assert.ok(original.visible && foreground.visible);
}
console.log('Custom glass previewed and rolled back');
let finishWrite, reportStart;
const started = new Promise((resolve) => {
  reportStart = resolve;
});
ps.imaging.putPixels = async () => {
  reportStart();
  await new Promise((resolve) => {
    finishWrite = resolve;
  });
};
const inFlight = controls.live.click();
await started;
const beforeCancel = commits.length;
controls['live-cancel'].click();
await wait(10);
assert.equal(commits.length, beforeCancel, 'must drain pending writes before rollback');
finishWrite();
await inFlight;
assert.equal(commits.at(-1), false);
assert.deepEqual(doc.layers, [foreground, original]);
console.log('Cancellation while writing waits for rollback');

let embedded,
  deleted = 0;
const file = {
  write: async (text) => {
    embedded = text;
  },
  delete: async () => {
    deleted++;
  },
};
const uxp = {
  storage: {
    formats: { utf8: 'utf8' },
    localFileSystem: {
      getTemporaryFolder: async () => ({
        createFile: async (name) => {
          assert.match(name, /\.svg$/);
          return file;
        },
      }),
      createSessionToken: (entry) => {
        assert.equal(entry, file);
        return 'temp-token';
      },
    },
  },
};
ps.constants.LayerKind.SMARTOBJECT = 'smart';
ps.action = {
  batchPlay: async ([event]) => {
    assert.equal(event._obj, 'placeEvent');
    assert.equal(event.null._path, 'temp-token');
    assert.equal(event.linked, false);
    const smart = { id: 77, kind: 'smart', visible: true };
    doc.layers.unshift(smart);
    doc.activeLayers = [smart];
    return [{}];
  },
};
const vector = controls.vectors.click();
const svg = () => decodeURIComponent(controls['svg-image'].src.split(',')[1]);
for (let i = 0; i < 8; i++) {
  controls['svg-kind' + i].click();
  const first = svg();
  assert.match(first, /^<svg /);
  assert.match(first, /<path /);
  assert.doesNotMatch(first, /NaN|undefined|<image/);
  controls['svg-next'].click();
  assert.notEqual(svg(), first, 'seed variation ' + i);
}
const select = key => controls['svg-' + key].click();
select('kind0');
select('reset');
select('gradType-3');
const unsampled = svg();
await select('maskImage-layer');
assert.notEqual(svg(), unsampled);
select('maskImage-clear');
assert.equal(svg(), unsampled);
let closedSample = 0;
ps.app.documents = [doc];
uxp.storage.localFileSystem.getFileForOpening = async () => ({ name: 'sample.png' });
ps.app.open = async () => {
  ps.app.activeDocument = { id: 931, name: 'sample.png', width: 80, height: 60,
    closeWithoutSaving() { closedSample++; } };
  return ps.app.activeDocument;
};
await select('maskImage-file');
assert.equal(closedSample, 1);
assert.equal(ps.app.activeDocument, doc);
assert.notEqual(svg(), unsampled);
ps.app.open = async () => doc;
await select('maskImage-file');
assert.equal(closedSample, 1, 'never close an already open document');
select('kind2');
select('reset');
select('action-clearAll');
const emptyMatrix = svg();
const matrixImage = controls['svg-image'];
matrixImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1000, height: 1000 });
const tap = (x, y) => {
  matrixImage.pointerdown({ clientX: x, clientY: y });
  docEvents.pointerup({ clientX: x, clientY: y });
};
tap(500, 500);
tap(608, 500);
assert.notEqual(svg(), emptyMatrix);
const connected = svg();
select('drawMode-3');
tap(500, 500);
assert.notEqual(svg(), connected);
select('undo');
assert.equal(svg(), connected);
select('redo');
assert.notEqual(svg(), connected);
select('action-clearAll');
assert.equal(svg(), emptyMatrix);
select('kind1');
select('reset');
select('carrier-1');
matrixImage.pointerdown({ clientX: 10, clientY: 80 });
const beforeMoves = svg();
for (let x = 20; x < 800; x += 5)
  docEvents.pointermove({ clientX: x, clientY: 100 + 50 * Math.sin(x / 100) });
assert.equal(svg(), beforeMoves, 'rapid events must not synchronously rebuild the image');
docEvents.pointerup({ clientX: 800, clientY: 110 });
assert.notEqual(svg(), beforeMoves);
select('page2');
select('preset0');
select('page1');
assert.equal(svg().match(/<linearGradient /g)?.length, 2);
assert.match(svg(), /stop-color="#fff520"/);
assert.match(svg(), /stop-color="#ff1769"/);
const opacity = controls['svg-track-_fadeMinOpacity'];
for (let i = 0; i <= 7; i++) { opacity.value = i; opacity.input(); }
opacity.change();
assert.match(svg(), /stop-opacity="0.35"/);
select('_fadeRender-0');
assert.match(svg(), /scene-fade-mask/);
select('_fadeRender-1');
assert.doesNotMatch(svg(), /scene-fade-mask/);
const chosen = svg();
controls['svg-place'].click();
await vector;
assert.equal(embedded, chosen);
assert.equal(deleted, 1);
assert.match(doc.layers[0].name, /虚点线/);
assert.equal(commits.at(-1), true);
ps.action.batchPlay = async () => [{ _obj: 'error', message: 'place failed' }];
const failedPlace = controls.vectors.click();
controls['svg-place'].click();
await failedPlace;
assert.equal(deleted, 2);
assert.equal(commits.at(-1), false);
assert.match(controls.status.textContent, /place failed/);
console.log(
  'SVG: eight random generators, embedded smart object, history rollback and temporary cleanup passed',
);

await import('./test-vector.mjs');
