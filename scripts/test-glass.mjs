import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const load = (name) => readFile('photoshop/dist/' + name, 'utf8');
const html = await load(JSON.parse(await load('manifest.json')).main);
const controls = {};
for (const [, tag, id] of html.matchAll(/<([^>]*?id="([^"]+)"[^>]*)>/g)) {
  controls[id] = {
    value: tag.match(/value="([^"]+)"/)?.[1],
    addEventListener(type, fn) {
      this[type] = fn;
    },
  };
}
const w = 180,
  h = 100;
let shape = 'pill',
  pixels,
  failed = false,
  commits = [],
  released = 0;
function image(width, height, components, bytes, left = 0, top = 0) {
  return {
    sourceBounds: { left, top },
    imageData: {
      width,
      height,
      components,
      getData: () => bytes,
      dispose() {
        released++;
      },
    },
  };
}
const src = Uint8Array.from({ length: w * h * 3 }, (_, i) => i % 255);
const ps = {
  app: {
    documents: [{}],
    activeDocument: {
      width: w,
      height: h,
      mode: 'RGB',
      bitsPerChannel: 8,
      id: 1,
      createLayer: () => ({ id: 42 }),
    },
  },
  constants: { DocumentMode: { RGB: 'RGB' }, BitsPerChannelType: { EIGHT: 8 } },
  core: {
    executeAsModal: (fn) =>
      fn({
        hostControl: { suspendHistory: () => 7, resumeHistory: (id, success) => commits.push(success) },
      }),
  },
  imaging: {
    getPixels: () => image(w, h, 3, src),
    getSelection: () => image(30, 40, 1, new Uint8Array(1200).fill(255), 12, 15),
    createImageDataFromBuffer: (buf, o) => image(o.width, o.height, o.components, buf).imageData,
    putPixels: ({ layerID, imageData }) => {
      assert.equal(layerID, 42);
      if (failed) throw Error('test rollback');
      pixels = imageData.getData();
    },
  },
};
vm.runInNewContext(await load('main.js'), {
  require: (id) => {
    assert.equal(id, 'photoshop');
    return ps;
  },
  document: {
    getElementById: (id) => controls[id],
    querySelectorAll: () => [{ checked: true, getAttribute: () => shape }],
  },
});
await controls.layer.click();
assert.equal(pixels.length, w * h * 4);
assert.equal(pixels[3], 0);
assert.equal(pixels[(50 * w + 90) * 4 + 3], 255);
assert.notEqual(pixels[(29 * w + 90) * 4], src[(29 * w + 90) * 3]);
shape = 'selection';
await controls.rim.click();
assert.equal(pixels[(50 * w + 90) * 4 + 3], 0);
assert.ok(pixels[(32 * w + 25) * 4 + 3] > 0);
failed = true;
await controls.layer.click();
assert.match(controls.status.textContent, /test rollback/);
assert.deepEqual(commits, [true, true, false]);
assert.equal(released, 7);
console.log('UXP mock passed: pixel layer, offset selection, rollback and disposal');
