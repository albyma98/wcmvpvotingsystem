import { onScopeDispose, ref } from 'vue';

// Each owner has at most one effect per element. A newer snapshot supersedes
// the previous effect without waiting for it or changing application data.
export function useFanMotion() {
  const running = new Map();
  let query;
  const allowed = () => {
    query ??= globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    return !query?.matches && !globalThis.document?.hidden;
  };
  function release() {
    query?.removeEventListener('change', cancel);
    globalThis.document?.removeEventListener('visibilitychange', cancel);
  }
  function cancel() {
    for (const effect of running.values()) effect.cancel();
    running.clear();
    release();
  }
  function play(el, frames, duration, easing = 'var(--fan-out)') {
    if (!el?.animate || !el.isConnected || !allowed()) return;
    if (easing.startsWith('var(')) {
      easing = getComputedStyle(el).getPropertyValue(easing.slice(4, -1)).trim() || 'ease-out';
    }
    const effect = el.animate(frames, { duration, easing });
    running.get(el)?.cancel();
    if (!running.size) {
      query?.addEventListener('change', cancel);
      globalThis.document?.addEventListener('visibilitychange', cancel);
    }
    running.set(el, effect);
    const finish = () => {
      if (running.get(el) !== effect) return;
      running.delete(el);
      if (!running.size) release();
    };
    effect.finished.then(finish, finish);
  }
  function shake(el) {
    play(el, [0, -4, 3, -2, 0].map(x => ({ transform: `translateX(${x}px)` })), 210, 'ease-in-out');
  }
  function swap(el) {
    play(el, [
      { opacity: .35, transform: 'scale(.9) rotate(-4deg)' },
      { opacity: 1, transform: 'none' },
    ], 180);
  }
  onScopeDispose(cancel);
  return { allowed, play, shake, swap, cancel };
}

// Single contextual slot. Actionable errors also stay beside their control.
const priorities = { info: 0, success: 1, warning: 2, error: 3 };
export function useFanNotice() {
  const feedback = ref(null);
  let timer;
  function dismiss() {
    clearTimeout(timer);
    feedback.value = null;
  }
  function notify(message, type = 'info') {
    const current = feedback.value;
    if (!message || globalThis.document?.hidden || (current &&
      (priorities[current.type] > priorities[type] || (current.type === type && current.message === message)))) return;
    clearTimeout(timer);
    feedback.value = { type, message };
    if (type !== 'error') timer = setTimeout(dismiss, 3600);
  }
  onScopeDispose(dismiss);
  return { feedback, notify, dismiss };
}
