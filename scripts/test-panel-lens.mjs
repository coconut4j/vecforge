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
assert.match(html, /html \{height:100vh\}/);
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
let historyOps = 0;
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
    assert.equal(id, 'photoshop');
    return ps;
  },
  document: documentMock,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Open the persistent glass tab. It is a settings panel now; placement happens
// on the Photoshop canvas rather than inside the panel.
assert.equal(typeof controls.tablens.click, 'function');
controls.tablens.click();
assert.equal(controls.apply.textContent, '创建外观图层');
assert.equal(controls.apply.disabled, false);
assert.ok(controls.lensshape0 && controls.lensshape1 && controls.lensshape2);
assert.ok(controls.plusbend && controls.minusbend && controls.trackbend);
assert.ok(!controls.previewImage, 'no cramped in-panel preview');
assert.equal(doc.layers.length, 1);

// Step 1: create the frosted appearance layer (no refraction / no background reads).
await controls.apply.click();
assert.equal(writes.length, 1);
assert.equal(doc.layers.length, 2);
const layer = doc.layers[0];
assert.equal(layer.id, 42);
assert.equal(layer.name, 'VecForge · 玻璃外观');
assert.deepEqual({ ...layer.bounds }, { left: 63, top: 40, right: 117, bottom: 60 });
assert.equal(writes[0].width, 54);
assert.equal(writes[0].height, 20);
const first = writes[0].bytes;
assert.ok(first[4 * (10 * 54 + 27) + 3] > 0, 'glassy centre has alpha');
assert.equal(first[3], 0, 'corners stay transparent');
assert.ok(first[4 * (10 * 54 + 27)] > 0, 'has a frosted tint');
assert.equal(sampled.length, 0, 'appearance does not sample the background');
assert.equal(controls.apply.textContent, '生成折射效果');
assert.match(controls.lensSize.textContent, /54 × 20/);
assert.equal(controls.lensWidth.value, '54');
assert.equal(controls.lensHeight.value, '20');

// Step 2: user moves / resizes the layer with Photoshop tools.
layer.bounds = { left: 30, top: 20, right: 110, bottom: 70 };
assert.equal(sampled.length, 0);

// Panel parameters re-render the same appearance layer at its new canvas bounds.
controls.plusbend.click();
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
assert.equal(controls.lensCorner.value, '7');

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
assert.ok(sampled.length > 0 && sampled.every((visible) => visible === false), 'composite sampled without the appearance');
assert.match(controls.status.textContent, /已把外观层烘焙/);
assert.equal(controls.apply.textContent, '创建外观图层');
assert.equal(controls.lensSize.textContent, '');
assert.ok(historyOps > 0);
console.log(
  'Panel lens passed: frosted appearance layer, canvas move/scale reread, live radius, refraction baked into the same layer',
);
