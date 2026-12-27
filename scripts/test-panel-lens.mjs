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
assert.match(html, /#content \{display:block/);
const controls = {};
function mount(markup) {
  for (const [, tag, id] of markup.matchAll(/<([^>]*?id="([^"]+)"[^>]*)>/g)) {
    controls[id] = {
      id,
      style: {},
      textContent: '',
      value: tag.match(/value="([^"]+)"/)?.[1],
      disabled: false,
      src: '',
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
controls.content.clientWidth = 316;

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
let layer, written, commits = 0, cancelled = false;
const layerStack = [];
function imageData(width, height, components, bytes) {
  return { width, height, components, bytes, dispose() {} };
}
function createLayer({ name }) {
  layer = {
    name,
    id: 42,
    visible: true,
    bounds: { left: 0, top: 0, right: 1, bottom: 1 },
    move: async () => {},
  };
  return layer;
}
const doc = {
  id: 7,
  width: W,
  height: H,
  mode: 1,
  bitsPerChannel: 8,
  layers: [{ id: 2, name: '背景', visible: true }],
  activeLayers: [{ id: 2 }],
  createLayer,
  selection: null,
};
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
        hostControl: { suspendHistory: async () => 1, resumeHistory: async () => commits++ },
      }),
  },
  imaging: {
    getPixels: async ({ sourceBounds: b, targetSize }) => {
      const bw = b.right - b.left,
        bh = b.bottom - b.top;
      const tw = Math.max(1, Math.round(targetSize?.width ?? bw)),
        th = Math.max(1, Math.round(targetSize?.height ?? bh));
      const data = new Uint8Array(tw * th * 4);
      for (let y = 0; y < th; y++)
        for (let x = 0; x < tw; x++) {
          const dx = b.left + ((x + 0.5) * bw) / tw,
            dy = b.top + ((y + 0.5) * bh) / th;
          const i = 4 * (y * tw + x);
          data[i] = Math.round((dx * 255) / W);
          data[i + 1] = Math.round((dy * 255) / H);
          data[i + 2] = 140;
          data[i + 3] = 255;
        }
      return {
        sourceBounds: { left: b.left, top: b.top, right: b.right, bottom: b.bottom },
        level: 0,
        imageData: { width: tw, height: th, components: 4, getData: async () => data, dispose() {} },
      };
    },
    getSelection: () => {
      throw Error('no selection in this test');
    },
    createImageDataFromBuffer: (bytes, o) => imageData(o.width, o.height, o.components, bytes),
    encodeImageData: async ({ imageData }) => {
      assert.ok(imageData.bytes.some(Boolean));
      return 'bW9jaw==';
    },
    putPixels: async ({ layerID, targetBounds, imageData }) => {
      written = { layerID, ...targetBounds, width: imageData.width, height: imageData.height, bytes: imageData.bytes };
      layer.bounds = {
        left: targetBounds.left,
        top: targetBounds.top,
        right: targetBounds.left + imageData.width,
        bottom: targetBounds.top + imageData.height,
      };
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
    assert.equal(id, 'photoshop');
    return ps;
  },
  document: documentMock,
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function settle(ms = 500) {
  await wait(ms);
  return controls.previewImage?.src || '';
}
const rect = () => {
  const img = controls.previewImage;
  img.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: parseFloat(img.style.width),
    height: parseFloat(img.style.height),
  });
};
const key = (type, values) =>
  docEvents[type]({ target: { tagName: 'BODY' }, preventDefault() {}, ...values });

assert.equal(typeof controls.tablens.click, 'function');
controls.tablens.click();
await settle(700);
assert.match(await settle(60), /^data:image/, controls.previewStatus.textContent);
assert.equal(controls.lensWidth.value, '54');
assert.equal(controls.lensHeight.value, '20');
assert.match(controls.previewStatus.textContent, /196 × 116/);
rect();
assert.equal(controls.zoomValue.textContent, '149%');
assert.equal(controls.lensv_focus.style.backgroundColor, '#c0afff');

// Shape chips rebuild the editor: rounded rectangle adds the radius input.
controls.lensshape1.click();
await settle(600);
assert.ok(controls.lensCorner, 'rounded rectangle radius field');
rect();
controls.lensWidth.input({ target: { value: '80' } });
await settle(250);
controls.lensWidth.blur();
assert.equal(controls.lensWidth.value, '80');
controls.lensX.input({ target: { value: '20' } });
await settle(250);
controls.lensX.blur();
assert.equal(controls.lensX.value, '20');

// Wheel zoom, Ctrl+1 to 100%, Ctrl+0 back to the padded overview.
const before = controls.zoomValue.textContent;
controls.imageFrame.wheel({ deltaY: -100, clientX: 100, clientY: 80, preventDefault() {} });
await settle(500);
assert.notEqual(controls.zoomValue.textContent, before);
key('keydown', { key: '1', code: 'Digit1', ctrlKey: true });
await settle(500);
assert.equal(controls.zoomValue.textContent, '100%');
key('keydown', { key: '0', code: 'Digit0', ctrlKey: true });
await settle(500);
rect();
assert.equal(controls.zoomValue.textContent, '149%');
assert.equal(controls.lensv_full.style.backgroundColor, '#c0afff');

// Drag inside the glass moves it.
rect();
controls.previewImage.pointerdown({ clientX: 101, clientY: 86, preventDefault() {} });
controls.content.pointermove({ clientX: 109, clientY: 86 });
controls.content.pointerup({});
await settle(500);
controls.lensX.blur();
const movedX = Number(controls.lensX.value);
assert.notEqual(movedX, 20, 'dragging the preview moves the glass');
// Zoom in two notches, then Space + drag pans the view without moving the glass.
for (let i = 0; i < 2; i++) {
  controls.imageFrame.wheel({ deltaY: -100, clientX: 146, clientY: 87, preventDefault() {} });
  await settle(450);
}
key('keydown', { key: ' ', code: 'Space' });
controls.previewImage.pointerdown({ clientX: 150, clientY: 90, button: 0 });
controls.content.pointermove({ clientX: 170, clientY: 105 });
key('keyup', { type: 'keyup', key: ' ', code: 'Space' });
controls.content.pointerup({});
await settle(500);
controls.lensX.blur();
assert.equal(Number(controls.lensX.value), movedX, 'panning does not move the glass');

// Apply writes a named glass layer and the preview resets for the next one.
await controls.apply.click();
assert.ok(written, 'pixels written');
assert.ok(written.bytes.some((v, i) => i % 4 === 3 && v));
assert.equal(written.layerID, 42);
assert.match(layer.name, /^VecForge · 液态玻璃 80 × \d+ \[VF1:/);
assert.match(controls.status.textContent, /已生成/);
await settle(500);
assert.equal(controls.lensWidth.value, '54', 'preview resets to the default glass after generating');
console.log('Panel lens passed: live preview, shape chips, geometry inputs, wheel/keyboard zoom, drag, Space pan, apply');
