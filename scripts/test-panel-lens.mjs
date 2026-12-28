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
let historyOps = 0,
  reads = 0;
const proofs = [];
function createLayer({ name }) {
  const layer = {
    name,
    id: 42,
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
      if (layerID == null) sampled.push(findLayer(doc.layers, 42)?.visible);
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

vm.runInNewContext(code, {
  setTimeout,
  clearTimeout,
  setInterval() {},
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
controls.stage.pointermove({ clientX: 50, clientY: 100 });
controls.stage.pointerup({ clientX: 50, clientY: 100 });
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
// Open the persistent glass tab. It is a settings panel now; placement happens
// on the Photoshop canvas rather than inside the panel.
assert.equal(typeof controls.tablens.click, 'function');
controls.tablens.click();
assert.equal(controls.apply.textContent, '创建外观图层');
assert.equal(controls.apply.disabled, false);
assert.ok(controls.lensshape0 && controls.lensshape1 && controls.lensshape2);
assert.ok(controls.plusbend && controls.minusbend && controls.trackbend);
await wait(70);
assert.equal(proofs.length, beforeSwitch, 'switching modes cancels pending render');
assert.equal(controls.monitor.style.display, 'none');
assert.equal(doc.layers.length, 1);

// Step 1: create the frosted appearance layer (no refraction / no background reads).
await controls.apply.click();
assert.equal(writes.length, 1);
assert.equal(doc.layers.length, 2);
const layer = doc.layers[0];
assert.equal(layer.id, 42);
assert.equal(layer.name, 'VecForge · 玻璃外观');
assert.deepEqual({ ...layer.bounds }, { left: 74, top: 44, right: 106, bottom: 56 });
assert.equal(writes[0].width, 32);
assert.equal(writes[0].height, 12);
const first = writes[0].bytes;
assert.ok(first[4 * (6 * 32 + 16) + 3] > 0, 'glassy centre has alpha');
assert.equal(first[3], 0, 'corners stay transparent');
assert.ok(first[4 * (6 * 32 + 16)] > 0, 'has a frosted tint');
assert.equal(sampled.length, 0, 'appearance does not sample the background');
assert.equal(controls.apply.textContent, '生成折射效果');
assert.match(controls.lensSize.textContent, /32 × 12/);
assert.equal(controls.lensWidth.value, '32');
assert.equal(controls.lensHeight.value, '12');

// Step 2: user moves / resizes the layer with Photoshop tools.
layer.bounds = { left: 30, top: 20, right: 110, bottom: 70 };
assert.equal(sampled.length, 0);

// Panel parameters re-render the same appearance layer at its new canvas bounds.
controls.plusbend.click();
await wait(170);
assert.equal(writes.length, 1, 'refraction-only changes skip coating');
controls.trackshine.getBoundingClientRect = () => ({ left: 10, width: 100 });
controls.trackshine.pointerdown({ clientX: 15 });
docEvents.pointermove({ clientX: 80 });
assert.equal(controls.numshine.value, '140');
docEvents.pointerup({ clientX: 100 });
assert.equal(controls.numshine.value, '180');
docEvents.pointermove({ clientX: 25 });
assert.equal(controls.numshine.value, '180');
await wait(650);
assert.equal(writes.length, 2);
assert.equal(writes[1].layerID, 42);
assert.deepEqual(
  { left: writes[1].left, top: writes[1].top, width: writes[1].width, height: writes[1].height },
  { left: 30, top: 20, width: 80, height: 50 },
);
assert.match(controls.lensSize.textContent, /80 × 50/);
assert.equal(controls.lensWidth.value, '80');
assert.equal(controls.lensHeight.value, '50');
assert.equal(sampled.length, 0, 'refreshing the appearance still skips refraction');

// Rounded rectangle: radius field appears and is editable live.
controls.lensshape1.click();
await wait(650);
assert.ok(controls.lensCorner, 'rounded rectangle radius input');
assert.equal(controls.lensCorner.value, '11');

// Width / height fields and the "make it a circle" shortcut resize the layer
// in canvas pixels (so an elongated default ellipse can be made round).
controls.lensCircle.click();
await wait(650);
assert.equal(writes.length, 4);
assert.deepEqual(
  { left: writes[3].left, top: writes[3].top, width: writes[3].width, height: writes[3].height },
  { left: 45, top: 20, width: 50, height: 50 },
);
assert.equal(controls.lensWidth.value, '50');
assert.equal(controls.lensHeight.value, '50');
assert.equal(controls.numroundness.value, '0');
controls.lensshape1.click();

controls.lensCorner.input({ target: { value: '20' } });
await wait(650);
assert.equal(controls.lensCorner.value, '20');
assert.equal(writes.length, 5);
assert.equal(writes[4].layerID, 42);

// Step 3: bake real refraction into that same layer.
await controls.apply.click();
assert.equal(writes.length, 6);
const finalWrite = writes[5];
assert.equal(finalWrite.layerID, 42, 'refraction is written into the appearance layer');
assert.deepEqual(
  { left: finalWrite.left, top: finalWrite.top, width: finalWrite.width, height: finalWrite.height },
  { left: 28, top: 3, width: 84, height: 84 },
);
assert.match(layer.name, /^VecForge · 液态玻璃 50 × 50 \[VF1:/);
assert.equal(layer.visible, true);
assert.ok(
  sampled.length > 0 && sampled.every((visible) => visible === false),
  'composite sampled without the appearance',
);
assert.match(controls.status.textContent, /折射已生成/);
assert.equal(controls.apply.textContent, '创建外观图层');
assert.equal(controls.lensSize.textContent, '');
assert.ok(historyOps > 0);
doc.id++;
doc.width = 29528;
doc.height = 14806;
controls.tablens.click();
assert.equal(Number(controls.lensWidth.value), 640);
assert.ok(Number(controls.lensHeight.value) < 640);
controls.lensWidth.input({ target: { value: '29528' } });
controls.lensHeight.input({ target: { value: '14806' } });
await controls.apply.click();
assert.match(controls.status.textContent, /2400/);
assert.equal(writes.length, 6);
console.log(
  'Panel shatter: five previews, compare, drag, edge lighting, pause, reset, document switch and size guard passed',
);
console.log(
  'Panel lens passed: frosted appearance layer, canvas move/scale reread, live radius, refraction baked into the same layer',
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
map.pointermove({ clientX: 120, clientY: 45 });
map.pointerup({ clientX: 120, clientY: 45 });
assert.equal(controls['live-length'].value, 30);
assert.equal(controls['live-angle'].value, 0);
assert.equal(controls['live-marker'].style.left, '25%');
const angle = controls['live-angle'];
angle.value = 95;
for (let i = 0; i < 20; i++) angle.input();
await wait(100);
assert.equal(writes.length, startCount + 2);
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
controls.tablens.click();
await controls.apply.click();
const coating = doc.layers[0];
doc.createLayer = (args) => {
  const result = createLayer(args);
  result.id = 43;
  return result;
};
const refraction = controls.live.click();
await wait(140);
assert.equal(coating.visible, false, controls.status.textContent);
assert.equal(doc.layers.length, 3);
assert.equal(writes.at(-1).layerID, 43);
controls['live-cancel'].click();
await refraction;
assert.deepEqual(doc.layers, [coating, original]);
assert.equal(coating.visible, true);
assert.equal(controls.apply.textContent, '生成折射效果');
console.log('Canvas preview: scaled large document and refraction rollback passed');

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
  matrixImage.pointerup({ clientX: x, clientY: y });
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
  matrixImage.pointermove({ clientX: x, clientY: 100 + 50 * Math.sin(x / 100) });
assert.equal(svg(), beforeMoves, 'rapid events must not synchronously rebuild the image');
matrixImage.pointerup({ clientX: 800, clientY: 110 });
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
