import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';

const script = await readFile('photoshop/dist/VecForge-Studio.psjs', 'utf8');
const bounds = { left: 0, top: 0, right: 240, bottom: 180 };
const layers = ['立绘', '<标题>', '背景'].map((name, i) => ({
  name,
  visible: true,
  id: i + 1,
  bounds: i === 1 ? { ...bounds, top: 70, bottom: 104 } : bounds,
}));
layers.push(
  ...Array.from({ length: 210 }, (_, i) => ({ name: '图层' + i, id: 100 + i, visible: true, bounds })),
);
let crop, offsetOutput, glass, refreshed;
const commits = [];
const updating = () => scenario === 'refresh' || scenario === 'cancel';
const writes = [],
  errors = [];
const doc = {
  width: 240,
  height: 180,
  id: 22,
  mode: 1,
  bitsPerChannel: 8,
  layers,
  createLayer: ({ name }) =>
    (glass = {
      name,
      bounds: { ...bounds },
      visible: true,
      id: 4,
      move: (target, placement) => writes.push([name, target.id, placement]),
    }),
};
const ps = {
  app: { documents: [doc], activeDocument: doc, showAlert: (s) => errors.push(s) },
  constants: {
    LayerKind: { GROUP: 'group' },
    DocumentMode: { RGB: 1 },
    BitsPerChannelType: { EIGHT: 8 },
    ElementPlacement: { PLACEBEFORE: 'above', PLACEAFTER: 'below' },
  },
  core: {
    executeAsModal: (fn) =>
      fn({
        hostControl: {
          suspendHistory() {
            return glass?.visible;
          },
          resumeHistory(before, commit) {
            if (updating()) {
              commits.push(commit);
              if (!commit) glass.visible = before;
            }
          },
        },
      }),
  },
  imaging: {
    getPixels({ layerID, sourceBounds: b }) {
      if (layerID == null) crop = b;
      if (updating() && layerID == null) assert.equal(glass.visible, false);
      if (scenario === 'offset' && layerID === 3) {
        assert.ok(b.right - b.left < 500 && b.bottom - b.top < 500);
      }
      const width = b.right - b.left,
        height = b.bottom - b.top;
      const data = new Uint8Array(width * height * 4);
      for (let y = b.top; y < b.bottom; y++)
        for (let x = b.left; x < b.right; x++) {
          if (layerID === 1 && (x < 90 || x > 150)) continue;
          if (layerID === 2 && (y < 70 || y >= 104)) continue;
          if (scenario === 'offset' && layerID === 3) {
            if (x < 760 || x >= 960 || y < 5600 || y >= 5700 || (x >= 877 && x < 895)) continue;
          }
          data.set([x, y, 140, 255], 4 * ((y - b.top) * width + x - b.left));
        }
      return {
        sourceBounds: b,
        imageData: { width, height, components: 4, getData: () => data, dispose() {} },
      };
    },
    createImageDataFromBuffer: (data, o) => ({ ...o, data, dispose() {} }),
    encodeImageData: ({ imageData }) => {
      assert.ok(imageData.data.some(Boolean));
      return 'mock';
    },
    putPixels: ({ imageData, targetBounds, layerID, replace }) => {
      if (updating()) {
        assert.equal(layerID, glass.id);
        assert.equal(replace, true);
        refreshed = { ...targetBounds };
      }
      if (scenario === 'visible' || updating()) Object.assign(glass.bounds, targetBounds);
      if (scenario === 'offset') offsetOutput = { ...targetBounds, ...imageData };
      assert.ok(imageData.data.some((v, i) => i % 4 === 3 && v));
    },
  },
};
let elements, scenario, failure;
const documentEvents = {};
const click = (id) => {
  assert.ok(elements[id]?.click, id);
  elements[id].click();
};
async function preview() {
  for (let i = 0; i < 60 && !elements.previewImage?.src; i++) await new Promise((r) => setTimeout(r, 10));
  assert.match(elements.previewImage?.src || '', /^data:image/, elements.previewStatus?.textContent);
}
const body = {
  appendChild(d) {
    d.parentNode = this;
  },
  removeChild(d) {
    d.parentNode = null;
  },
};
const documentMock = {
  body,
  createElement,
  getElementById: (id) => elements?.[id],
  addEventListener(type, fn) {
    documentEvents[type] = fn;
  },
  removeEventListener(type) {
    delete documentEvents[type];
  },
};
function createElement() {
  let closed = false;
  return {
    style: {},
    addEventListener(key, fn) {
      this[key] = fn;
    },
    close() {
      closed = true;
    },
    set innerHTML(markup) {
      elements = {};
      for (const [, id] of markup.matchAll(/ id="([^"]+)"/g)) {
        assert.ok(!elements[id], id);
        elements[id] = {
          style: {},
          addEventListener(type, fn) {
            assert.equal(typeof fn, 'function', id);
            this[type] = fn;
          },
        };
      }
    },
    async showModal() {
      try {
        if (elements.visible) {
          if (scenario === 'visible') await preview();
          if (updating()) {
            click('refresh');
            return;
          }
          if (scenario === 'offset') {
            click('current');
            return;
          }
          if (scenario === 'interact') {
            click('visible');
            return;
          }
          if (scenario === 'visible' || scenario === 'current') {
            click(scenario);
            return;
          }
          if (scenario === 'custom') {
            click('preset3');
            click('choose1');
            click('choose2');
            await preview();
            click('continue');
            click('apply');
            return;
          }
          click('tab' + scenario);
          assert.ok(!elements.apply);
          if (scenario === 4) {
            elements.search.input({ target: { value: '#309' } });
            assert.equal(elements.choose212.style.display, 'flex');
            assert.equal(elements.choose0.style.display, 'none');
            elements.search.input({ target: { value: '' } });
          }
          if (scenario === 6) {
            click('usePair');
            assert.ok(closed);
            return;
          }
          click('current');
          if ([1, 4, 6].includes(scenario)) {
            assert.ok(!closed);
            click('choose0');
            assert.ok(!closed);
            click(scenario === 4 ? 'choose1' : 'choose2');
          }
          assert.ok(closed);
          return;
        }
        await preview();
        if (updating()) {
          assert.ok(elements.cornerPx, 'saved rounded rectangle');
          elements.cornerPx.blur();
          assert.equal(elements.cornerPx.value, '13');
          if (scenario === 'cancel') {
            click('close');
            return;
          }
          click('plusshine');
          click('apply');
          return;
        }
        if (scenario === 'offset') {
          assert.match(elements.previewStatus.textContent, /216 × 116/);
          click('zoom');
          await preview();
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 122, height: 64 });
          elements.previewImage.pointerdown({ clientX: 61, clientY: 32 });
          documentEvents.pointermove({ clientX: 71, clientY: 32 });
          documentEvents.pointerup({ clientX: 71, clientY: 32 });
        } else if (scenario === 'visible') {
          click('preset1');
          await preview();
          elements.pxWidth.blur();
          assert.equal(elements.pxWidth.value, '72', 'smaller default glass');
          assert.equal(elements.pxHeight.value, '36', 'smaller default glass');
          elements.pxWidth.input({ target: { value: '80' } });
          elements.pxHeight.input({ target: { value: '40' } });
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 268, height: 208 });
          click('hideHandles');
          assert.ok(!elements.gripnw);
          click('hideHandles');
          await preview();
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 268, height: 208 });
          const geometry = () =>
            ['posX', 'posY', 'pxWidth', 'pxHeight'].map((k) => Number(elements[k].value));
          const drag = (id, dx, dy, shiftKey = false) => {
            elements[id].pointerdown({ clientX: 100, clientY: 90 });
            documentEvents.pointermove({ clientX: 100 + dx, clientY: 90 + dy, shiftKey });
            documentEvents.pointerup({ clientX: 100 + dx, clientY: 90 + dy, shiftKey });
          };
          for (const [id, dx, dy, expected] of [
            ['gripnw', -10, -5, [70, 65, 90, 45]],
            ['gripne', 10, -5, [80, 65, 90, 45]],
            ['gripse', 10, 5, [80, 70, 90, 45]],
            ['gripsw', -10, 5, [70, 70, 90, 45]],
            ['edgew', -10, 3, [70, 70, 90, 40]],
            ['gripn', 10, -5, [80, 65, 80, 45]],
            ['grips', 10, 5, [80, 70, 80, 45]],
            ['edgee', 10, 3, [80, 70, 90, 40]],
          ]) {
            drag(id, dx, dy);
            assert.deepEqual(geometry(), expected, id);
            drag(id, -dx, -dy);
            assert.deepEqual(geometry(), [80, 70, 80, 40]);
          }
          drag('gripse', 25, 0, true);
          assert.deepEqual(geometry(), [80, 70, 100, 50]);
          drag('gripse', -20, -10);
          drag('gripradius', 20, 0);
          assert.equal(elements.cornerPx.value, '20');
          elements.cornerPx.input({ target: { value: '13' } });
          elements.posX.input({ target: { value: '20' } });
          elements.posY.input({ target: { value: '30' } });
          elements.posY.blur();
          assert.deepEqual(geometry(), [20, 30, 80, 40]);
          elements.imageFrame.wheel({ clientX: 60, clientY: 50, deltaY: -100 });
          elements.previewImage.pointerdown({ clientX: 60, clientY: 50 });
          documentEvents.pointermove({ clientX: 72, clientY: 50 });
          documentEvents.pointerup({ clientX: 72, clientY: 50 });
          assert.deepEqual(geometry(), [30, 30, 80, 40]);
          elements.previewImage.pointerdown({ clientX: 72, clientY: 50 });
          documentEvents.pointermove({ clientX: 60, clientY: 50 });
          documentEvents.pointerup({ clientX: 60, clientY: 50 });
          assert.deepEqual(geometry(), [20, 30, 80, 40]);
          click('zoom');
          await preview();
        } else if (scenario === 'current') {
          click('preset1');
          await preview();
          click('preset2');
          await preview();
        } else if (scenario === 'interact') {
          const settle = (ms = 520) => new Promise((r) => setTimeout(r, ms));
          const key = (type, values) =>
            documentEvents[type]({
              target: { tagName: 'BODY' },
              preventDefault() {},
              ...values,
            });
          const rect = () => {
            const img = elements.previewImage;
            img.getBoundingClientRect = () => ({
              left: 0,
              top: 0,
              width: parseFloat(img.style.width),
              height: parseFloat(img.style.height),
            });
          };
          const wheel = async (deltaY, init = {}) => {
            const r = elements.previewImage.getBoundingClientRect();
            elements.imageFrame.wheel({
              clientX: r.left + r.width / 2,
              clientY: r.top + r.height / 2,
              deltaY,
              ...init,
            });
            await settle();
          };
          rect();
          assert.match(elements.previewStatus.textContent, /268 × 208/, 'overview has a gutter');
          assert.equal(elements.zoomValue.textContent, '148%');
          assert.equal(elements.focus.style.backgroundColor, '#c0afff');
          elements.pxWidth.blur();
          assert.equal(elements.pxWidth.value, '72');
          assert.equal(elements.pxHeight.value, '36');
          assert.equal(elements.posX.value, '84');
          assert.equal(elements.posY.value, '72');
          // Plain wheel, Alt+wheel and Ctrl+wheel all zoom around the pointer.
          await wheel(100);
          assert.equal(elements.zoomValue.textContent, '123%');
          assert.equal(elements.focus.style.backgroundColor, '#2b2a36');
          await wheel(-100, { altKey: true });
          assert.equal(elements.zoomValue.textContent, '148%');
          await wheel(-100, { ctrlKey: true });
          assert.equal(elements.zoomValue.textContent, '178%');
          // Zooming out is not stopped at "fit": the document may shrink to 25%.
          for (let i = 0; i < 9; i++) await wheel(100);
          assert.equal(elements.zoomValue.textContent, '43%');
          assert.deepEqual({ ...crop }, { left: 0, top: 0, right: 240, bottom: 180 });
          // Ctrl+0 returns to the overview, Ctrl+1 shows actual pixels.
          key('keydown', { key: '0', code: 'Digit0', ctrlKey: true });
          await preview();
          await settle();
          rect();
          assert.match(elements.previewStatus.textContent, /268 × 208/);
          assert.equal(elements.zoomValue.textContent, '148%');
          assert.equal(elements.full.style.backgroundColor, '#c0afff');
          key('keydown', { key: '1', code: 'Digit1', ctrlKey: true });
          await settle();
          assert.equal(elements.zoomValue.textContent, '100%');
          assert.match(elements.previewStatus.textContent, /397 × 308/);
          // Zoom in four notches, then pan with Space held; the glass must not move.
          for (let i = 0; i < 4; i++) await wheel(-100);
          assert.equal(elements.zoomValue.textContent, '208%');
          assert.match(elements.previewStatus.textContent, /192 × 148/);
          key('keydown', { key: ' ', code: 'Space' });
          assert.equal(elements.previewImage.style.cursor, 'grab');
          elements.previewImage.pointerdown({ clientX: 200, clientY: 154 });
          assert.equal(elements.previewImage.style.cursor, 'grabbing');
          documentEvents.pointermove({ clientX: 230, clientY: 174 });
          documentEvents.pointerup({ clientX: 230, clientY: 174 });
          key('keyup', { type: 'keyup', key: ' ', code: 'Space' });
          await settle();
          assert.equal(elements.zoomValue.textContent, '208%');
          assert.match(elements.previewStatus.textContent, /192 × 148/);
          assert.deepEqual({ ...crop }, { left: 10, top: 6, right: 202, bottom: 154 });
          elements.posX.blur();
          assert.deepEqual(
            ['posX', 'posY', 'pxWidth', 'pxHeight'].map((k) => Number(elements[k].value)),
            [84, 72, 72, 36],
            'panning does not move the glass',
          );
          // Without Space the same drag still moves the glass inside the panned view.
          elements.previewImage.pointerdown({ clientX: 200, clientY: 154 });
          documentEvents.pointermove({ clientX: 209, clientY: 154 });
          documentEvents.pointerup({ clientX: 209, clientY: 154 });
          await settle();
          elements.posX.blur();
          assert.equal(elements.posX.value, '88');
        } else {
          assert.ok(!elements.tab7);
          if ([1, 4, 6].includes(scenario)) {
            click('swap');
            click('swap');
            await preview();
          }
          if (scenario === 4) {
            click('quick0');
            click('pluslift');
            assert.equal(elements.numlift.textContent, '25');
            elements.previewImage.pointerdown({ clientX: 100, clientY: 100 });
            documentEvents.pointermove({ clientX: 100, clientY: 75 });
            documentEvents.pointerup({ clientX: 100, clientY: 75 });
            assert.equal(elements.numlift.textContent, '50');
            click('compare');
            await preview();
            click('compare');
            click('picksource');
            click('choose1');
            await preview();
          }
          if (scenario === 8) {
            for (let i = 1; i < 5; i++) {
              click('type' + i);
              await preview();
            }
            click('type0');
          }
        }
        click('apply');
        assert.ok(closed);
      } catch (e) {
        failure = e;
        throw e;
      }
    },
  };
}
const run = () =>
  vm.runInNewContext('(async()=>{' + script + '\n})()', {
    require: (id) => {
      assert.equal(id, 'photoshop');
      return ps;
    },
    setTimeout,
    clearTimeout,
    document: documentMock,
  });
for (scenario of ['visible', 0, 1, 2, 3, 4, 5, 6, 8, 'custom', 'current']) {
  doc.activeLayers =
    scenario === 6 ? [layers[2], layers[0]] : [scenario === 'current' ? layers[2] : layers[0]];
  layers[0].visible = true;
  await run();
  if (failure) throw failure;
  if (scenario === 'visible') {
    assert.deepEqual({ ...crop }, { left: 6, top: 16, right: 114, bottom: 84 });
    const previousName = glass.name;
    assert.match(previousName, /VF1:/);
    glass.bounds.left += 25;
    glass.bounds.top += 10;
    doc.activeLayers = [glass];
    scenario = 'cancel';
    await run();
    if (failure) throw failure;
    assert.equal(glass.visible, true);
    assert.equal(refreshed, undefined);
    scenario = 'refresh';
    await run();
    if (failure) throw failure;
    assert.deepEqual(refreshed, { left: 31, top: 26 });
    assert.deepEqual(commits, [false, true]);
    assert.equal(glass.visible, true);
    assert.notEqual(glass.name, previousName);
  }
}
scenario = 'offset';
doc.width = 24000;
doc.height = 9600;
layers[2].bounds = { left: 760, top: 5600, right: 960, bottom: 5700 };
await run();
if (failure) throw failure;
assert.deepEqual(errors, []);
assert.equal(offsetOutput.left, 828);
assert.equal(offsetOutput.top, 5631);
const alpha =
  offsetOutput.data[4 * ((5650 - offsetOutput.top) * offsetOutput.width + 885 - offsetOutput.left) + 3];
assert.ok(alpha > 0 && alpha < 100, 'transparent gap must retain translucent glass');
assert.deepEqual(writes, [
  ['VecForge · 液态玻璃 80 × 40', 1, 'above'],
  ...[
    '水波置换',
    'MAP 图层置换',
    '液态金属',
    '动态文字',
    '立绘绕字',
    '线描与网点',
    '人物与背景 · 综合',
    '定向破碎 · 合成',
  ].map((title, i) => ['VecForge · ' + title, 1, i === 4 ? 'below' : 'above']),
  ['VecForge · 液态玻璃', 2, 'above'],
  ['VecForge · 液态玻璃 72 × 36', 3, 'above'],
  ['VecForge · 液态玻璃 60 × 20', 3, 'above'],
]);
doc.width = 240;
doc.height = 180;
layers[2].bounds = { ...bounds };
doc.activeLayers = [layers[0]];
scenario = 'interact';
await run();
if (failure) throw failure;
console.log(
  'Offline Studio: smaller default glass, padded overview, wheel / Alt+wheel / Ctrl+wheel zoom, zoom out past fit, Ctrl+0 / Ctrl+1, Space pan, resize, Shift, radius, 24k offset layer, alpha, zoomed drag, 213 layers, current layer, role swap, independent previews and save placement for all nine effects passed',
);
