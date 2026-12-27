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
let crop;
const writes = [],
  errors = [];
const doc = {
  width: 240,
  height: 180,
  id: 22,
  mode: 1,
  bitsPerChannel: 8,
  layers,
  createLayer: ({ name }) => ({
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
  core: { executeAsModal: (fn) => fn({ hostControl: { suspendHistory() {}, resumeHistory() {} } }) },
  imaging: {
    getPixels({ layerID, sourceBounds: b }) {
      if (layerID == null) crop = b;
      const width = b.right - b.left,
        height = b.bottom - b.top;
      const data = new Uint8Array(width * height * 4);
      for (let y = b.top; y < b.bottom; y++)
        for (let x = b.left; x < b.right; x++) {
          if (layerID === 1 && (x < 90 || x > 150)) continue;
          if (layerID === 2 && (y < 70 || y >= 104)) continue;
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
    putPixels: ({ imageData }) => assert.ok(imageData.data.some((v, i) => i % 4 === 3 && v)),
  },
};
let elements,
  round = 0,
  failure;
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
    addEventListener() {},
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
        if (round === 0 && elements.visible) {
          click('visible');
          return;
        }
        if (round === 4 && elements.current) {
          click('current');
          return;
        }
        round++;
        if (round === 1) {
          await preview();
          assert.ok(!elements.choose0);
          elements.pxWidth.input({ target: { value: '80' } });
          elements.pxHeight.input({ target: { value: '40' } });
          elements.previewImage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 240, height: 180 });
          elements.previewImage.pointerdown({ clientX: 60, clientY: 50 });
          click('zoom');
          await preview();
        } else if (round === 2) {
          assert.deepEqual({ ...crop }, { left: 6, top: 16, right: 114, bottom: 84 });
          click('tab4');
          elements.search.input({ target: { value: '#309' } });
          assert.equal(elements.choose212.style.display, 'flex');
          assert.equal(elements.choose0.style.display, 'none');
          click('apply');
          assert.ok(!closed);
          for (const i of [0, 1, 2, 3, 5, 6]) {
            click('tab' + i);
            click('choose0');
            if (i === 1 || i === 6) click('choose2');
            await preview();
          }
          click('tab4');
          click('choose0');
          click('choose0');
          assert.ok(!elements.previewImage);
          click('choose1');
          await preview();
          click('quick0');
          click('pluslift');
          assert.equal(elements.numlift.textContent, '25');
          click('compare');
          await preview();
          click('compare');
          click('picksource');
          click('choose1');
          await preview();
        } else if (round === 3) {
          click('tab7');
          click('preset3');
          click('choose1');
          click('choose2');
          await preview();
        } else if (round === 4) {
          click('tab8');
          click('choose0');
          await preview();
          for (let i = 1; i < 5; i++) {
            click('type' + i);
            await preview();
          }
          click('type0');
          click('continue');
        } else if (round === 5) {
          click('preset1');
          await preview();
          click('preset2');
          await preview();
        } else throw Error('unexpected reopen');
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
await run();
if (failure) throw failure;
await run();
if (failure) throw failure;
doc.activeLayers = [layers[2]];
await run();
if (failure) throw failure;
assert.deepEqual(errors, []);
assert.deepEqual(writes, [
  ['VecForge · 液态玻璃 80 × 40', 1, 'above'],
  ['VecForge · 立绘绕字', 1, 'below'],
  ['VecForge · 液态玻璃', 2, 'above'],
  ['VecForge · 定向破碎 · 合成', 1, 'above'],
  ['VecForge · 液态玻璃 108 × 58', 3, 'above'],
]);
console.log(
  'Offline Studio passed: role selection, presets, comparison, wrap, glass, five burst previews and repeat generation',
);
