// Background readiness only. A stalled download or decode cannot hold the home.
export async function preloadFanHomeImages(urls, {
  signal, ImageClass = globalThis.Image, timeout = 6000, concurrency = 3, priority = 'low', yieldBatch,
} = {}) {
  if (!ImageClass || signal?.aborted) return;
  const queue = [...new Set(urls.filter(Boolean))];
  if (!queue.length) return;
  const deadline = new AbortController();
  const stop = () => deadline.abort();
  const timer = setTimeout(stop, timeout);
  signal?.addEventListener('abort', stop, { once: true });
  const worker = async () => {
    while (queue.length && !deadline.signal.aborted) {
      const url = queue.shift();
      await new Promise(resolve => {
        const image = new ImageClass();
        const finish = () => {
          image.onload = null;
          image.onerror = null;
          deadline.signal.removeEventListener('abort', finish);
          resolve();
        };
        image.onload = async () => {
          try { await image.decode?.(); } catch { /* use the existing fallback */ }
          finish();
        };
        image.onerror = finish;
        deadline.signal.addEventListener('abort', finish, { once: true });
        image.decoding = 'async';
        image.fetchPriority = priority;
        image.src = url;
      });
      // Give input and the sheet entrance a chance to paint between decodes.
      if (yieldBatch && queue.length && !deadline.signal.aborted) await yieldBatch(deadline.signal);
    }
  };
  try {
    await Promise.allSettled(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}
