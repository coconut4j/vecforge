// Pointer handling that survives UXP hosts which expose setPointerCapture but
// drop it on the first move. The document remains the source of truth until a
// real pointerup, pointercancel or window blur, never pointerleave/capture loss.
export function createDragTracker({ onMove, onEnd } = {}) {
  let active = null;
  const matches = (e) =>
    !!active && (active.id == null || e?.pointerId == null || e.pointerId === active.id);

  function move(e) {
    if (matches(e)) onMove?.(e, active);
  }

  function finish(e, cancelled = false) {
    const state = active;
    if (!state) return;
    if (e && state.id != null && e.pointerId != null && e.pointerId !== state.id) return;
    active = null;
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', cancel);
    if (typeof window !== 'undefined' && window.removeEventListener)
      window.removeEventListener('blur', blur);
    try {
      if (state.id != null && state.surface?.hasPointerCapture?.(state.id))
        state.surface.releasePointerCapture(state.id);
    } catch {
      // Capture is an optimisation. Document listeners already kept the gesture alive.
    }
    onEnd?.(e, cancelled, state);
  }

  function up(e) {
    if (!matches(e)) return;
    try {
      onMove?.(e, active);
    } finally {
      finish(e, false);
    }
  }

  function cancel(e) {
    finish(e, true);
  }

  function blur() {
    finish(undefined, true);
  }

  function start(e, options = {}) {
    if (active) finish(undefined, true);
    const id = e.pointerId ?? null;
    const surface = options.surface ?? e.currentTarget ?? e.target;
    active = { id, surface, data: options.data };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    if (typeof window !== 'undefined' && window.addEventListener)
      window.addEventListener('blur', blur);
    if (id != null && surface?.setPointerCapture) {
      try {
        surface.setPointerCapture(id);
        active.captured = true;
      } catch {
        // Some UXP hosts expose capture only for native inputs. Document fallback runs anyway.
      }
    }
    return active;
  }

  return {
    start,
    cancel: () => finish(undefined, true),
    move,
    up,
    get active() {
      return active;
    },
    get pointerId() {
      return active?.id ?? null;
    },
  };
}
