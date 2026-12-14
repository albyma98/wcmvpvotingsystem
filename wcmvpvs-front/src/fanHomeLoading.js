// Some existing read helpers do not accept an AbortSignal. Stop waiting without
// treating a late result as a new response. Never use this for writes.
export function fanRead(request, { signal, timeout = 9000 } = {}) {
  return new Promise((resolve, reject) => {
    const finish = (callback, value) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      callback(value);
    };
    const abort = () => finish(reject, new DOMException('Home replaced', 'AbortError'));
    const timer = setTimeout(() => finish(reject, new Error('Home read timed out')), timeout);
    request.then(value => finish(resolve, value), error => finish(reject, error));
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

// Inserting Shop halves the width of Gioca. Touch browsers can hit-test the
// synthesized click again at release. Defer just that insertion, never input.
export function createFanRevealGuard(win = globalThis.window) {
  let pending, resolve, timer;
  let settled = false;
  function finish() {
    if (!pending) return;
    clearTimeout(timer);
    win.removeEventListener('pointerup', released, true);
    win.removeEventListener('pointercancel', finish, true);
    win.removeEventListener('click', finish, true);
    win.removeEventListener('blur', finish);
    resolve();
    pending = resolve = undefined;
  }
  function released() {
    // A scroll or a long press can finish without a click.
    clearTimeout(timer);
    timer = setTimeout(finish, 350);
  }
  function press(event) {
    if (settled || !win || !event.isPrimary || event.pointerType === 'mouse') return;
    finish();
    pending = new Promise(done => { resolve = done; });
    win.addEventListener('pointerup', released, true);
    win.addEventListener('pointercancel', finish, true);
    win.addEventListener('click', finish, true);
    win.addEventListener('blur', finish);
  }
  return {
    press,
    wait() { settled = true; return pending; },
    reset() { finish(); settled = false; },
  };
}

// Give the first interactive frame priority over background decodes.
export function afterHomePaint(signal) {
  if (typeof window === 'undefined' || signal.aborted) return Promise.resolve();
  return new Promise(resolve => {
    let frame, idle;
    function finish() {
      signal.removeEventListener('abort', finish);
      window.cancelAnimationFrame(frame);
      if (idle !== undefined) window.cancelIdleCallback?.(idle);
      clearTimeout(limit);
      resolve();
    }
    const limit = setTimeout(finish, 450);
    signal.addEventListener('abort', finish, { once: true });
    frame = window.requestAnimationFrame(() => {
      if (window.requestIdleCallback) idle = window.requestIdleCallback(finish);
      else frame = window.requestAnimationFrame(finish);
    });
  });
}
