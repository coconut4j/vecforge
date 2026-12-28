import assert from 'node:assert/strict';
import { createDragTracker } from '../photoshop/drag.js';

const listeners = new Map();
const target = {
  addEventListener(type, fn) {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  },
  removeEventListener(type, fn) {
    listeners.delete(fn);
    listeners.get(type)?.delete(fn);
  },
  dispatch(type, event) {
    for (const fn of Array.from(listeners.get(type) || [])) fn(event);
  },
};
globalThis.document = target;
globalThis.window = target;

let moves = 0,
  ended = 0,
  cancelled = false;
const tracker = createDragTracker({
  onMove: (e) => {
    moves++;
    return e;
  },
  onEnd: (e, wasCancelled) => {
    ended++;
    cancelled = wasCancelled;
  },
});

let released = 0;
function surface(dropCapture = false) {
  return {
    setPointerCapture() {
      if (dropCapture) throw Error('unsupported');
    },
    hasPointerCapture: () => false,
    releasePointerCapture() {
      released++;
    },
  };
}

// Capture throwing is normal on some UXP controls; document drag still works.
tracker.start({ pointerId: 7, currentTarget: surface(true) }, { surface: surface(true) });
assert.equal(tracker.pointerId, 7);
target.dispatch('pointermove', { pointerId: 8, clientX: 99 });
assert.equal(moves, 0, 'a different pointer is ignored');
target.dispatch('pointermove', { pointerId: 7, clientX: 20, clientY: 10 });
assert.equal(moves, 1, 'document-level fallback receives moves outside the target');
target.dispatch('pointerup', { pointerId: 7, clientX: 30, clientY: 40 });
assert.equal(moves, 2, 'pointerup contributes its final coordinates');
assert.equal(ended, 1);
assert.equal(cancelled, false);
assert.equal(tracker.active, null, 'listeners are removed after release');
target.dispatch('pointermove', { pointerId: 7, clientX: 80 });
assert.equal(moves, 2);

// A host may drop capture on first motion. Releasing capture must never finish
// the gesture; only a real release / cancel / blur can do that.
let dropped = false;
const flaky = {
  setPointerCapture() {
    dropped = true;
  },
  hasPointerCapture: () => dropped,
  releasePointerCapture() {
    released++;
  },
};
tracker.start({ pointerId: 3, clientX: 1, clientY: 2 }, { surface: flaky });
target.dispatch('lostpointercapture', { pointerId: 3 });
target.dispatch('pointermove', { pointerId: 3, clientX: 40, clientY: 50 });
assert.equal(moves, 3, 'move continues after capture loss');
assert.equal(tracker.active !== null, true);
target.dispatch('pointercancel', { pointerId: 3 });
assert.equal(ended, 2);
assert.equal(cancelled, true);
assert.equal(released, 1, 'capture released when the surface still owns it');

// Blur cancels too, and a new start cleans up a stale gesture.
tracker.start({ pointerId: 4, clientX: 1, clientY: 2 }, { surface: surface(true) });
target.dispatch('blur', {});
assert.equal(ended, 3);
assert.equal(cancelled, true);
assert.equal(tracker.active, null);
tracker.start({ pointerId: 5, currentTarget: surface(true) }, { surface: surface(true) });
tracker.start({ pointerId: 6, currentTarget: surface(true) }, { surface: surface(true) });
assert.equal(ended, 4, 'starting another gesture cancels the stale one');
assert.equal(tracker.pointerId, 6);
tracker.cancel();
assert.equal(tracker.active, null);

console.log('Drag tracker: capture failure, capture loss, outside release, blur and pointer-id isolation passed');
