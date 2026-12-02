/**
 * Debounced autosave controller, free of React so it can be unit tested.
 *
 * States: idle -> dirty -> saving -> saved | error.
 * Changes made while a save is in flight are saved right after it finishes,
 * so the last edit always reaches the server. flush() saves now and resolves
 * once nothing is pending, which lets callers save before leaving the page.
 */
export const SAVE_STATES = ['idle', 'dirty', 'saving', 'saved', 'error'];

export function createAutosave({
  save,
  delay = 1200,
  onChange = () => {},
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  if (typeof save !== 'function') throw new Error('createAutosave needs a save function');

  let state = 'idle';
  let error = null;
  let pending;
  let hasPending = false;
  let timer = null;
  let inflight = null;
  let disposed = false;

  const emit = (next, err = null) => {
    state = next;
    error = err;
    if (!disposed) onChange({ state, error });
  };

  const cancelTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  async function run() {
    cancelTimer();
    if (inflight) return inflight;
    if (!hasPending) return undefined;

    const value = pending;
    hasPending = false;
    emit('saving');
    inflight = (async () => {
      try {
        await save(value);
        inflight = null;
        if (hasPending) return run();
        emit('saved');
        return true;
      } catch (err) {
        inflight = null;
        // Keep the unsaved value so retry() can send it again.
        if (!hasPending) {
          pending = value;
          hasPending = true;
        }
        emit('error', err);
        return false;
      }
    })();
    return inflight;
  }

  return {
    /** Records a new value and saves it after `delay` ms of quiet. */
    schedule(value) {
      if (disposed) return;
      pending = value;
      hasPending = true;
      if (!inflight) emit('dirty');
      cancelTimer();
      timer = setTimer(() => {
        timer = null;
        run();
      }, delay);
    },
    /** Saves any pending value now. Resolves true when everything is saved. */
    async flush() {
      if (inflight) {
        await inflight;
      }
      if (hasPending) return run();
      return state !== 'error';
    },
    retry() {
      return run();
    },
    get state() {
      return state;
    },
    get error() {
      return error;
    },
    get hasUnsaved() {
      return hasPending || Boolean(inflight);
    },
    dispose() {
      disposed = true;
      cancelTimer();
    },
  };
}

export function saveStatusLabel(state) {
  switch (state) {
    case 'dirty':
      return 'Unsaved changes';
    case 'saving':
      return 'Saving';
    case 'saved':
      return 'Saved';
    case 'error':
      return 'Could not save';
    default:
      return '';
  }
}
