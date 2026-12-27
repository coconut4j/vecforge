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
          assert.match(elements.previewStatus.textContent, /224 × 124/);
          click('zoom');
          await preview();
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 122, height: 64 });
          elements.previewImage.pointerdown({ clientX: 61, clientY: 32 });
          this.pointermove({ clientX: 71, clientY: 32 });
          this.pointerup();
        } else if (scenario === 'visible') {
          click('preset1');
          await preview();
          elements.pxWidth.input({ target: { value: '80' } });
          elements.pxHeight.input({ target: { value: '40' } });
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 180 });
          click('hideHandles');
          assert.ok(!elements.gripnw);
          click('hideHandles');
          await preview();
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 180 });
          const geometry = () =>
            ['posX', 'posY', 'pxWidth', 'pxHeight'].map((k) => Number(elements[k].value));
          const drag = (id, dx, dy, shiftKey = false) => {
            elements[id].pointerdown({ clientX: 100, clientY: 90 });
            this.pointermove({ clientX: 100 + dx, clientY: 90 + dy, shiftKey });
            this.pointerup();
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
          this.pointermove({ clientX: 72, clientY: 50 });
          this.pointerup();
          assert.deepEqual(geometry(), [30, 30, 80, 40]);
          elements.previewImage.pointerdown({ clientX: 72, clientY: 50 });
          this.pointermove({ clientX: 60, clientY: 50 });
          this.pointerup();
          assert.deepEqual(geometry(), [20, 30, 80, 40]);
          click('zoom');
          await preview();
        } else if (scenario === 'current') {
          click('preset1');
          await preview();
          click('preset2');
          await preview();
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
            this.pointermove({ clientX: 100, clientY: 75 });
            this.pointerup();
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
    document: { body, createElement, getElementById: (id) => elements?.[id] },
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
assert.equal(offsetOutput.left, 813);
assert.equal(offsetOutput.top, 5622);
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
  ['VecForge · 液态玻璃 108 × 58', 3, 'above'],
  ['VecForge · 液态玻璃 90 × 32', 3, 'above'],
]);
console.log(
  'Offline Studio: resize, Shift, radius, wheel zoom, 24k offset layer, alpha, zoomed drag, 213 layers, current layer, role swap, drag, independent previews and save placement for all nine effects passed',
);
