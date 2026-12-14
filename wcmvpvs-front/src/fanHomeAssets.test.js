import test from 'node:test';
import assert from 'node:assert/strict';
import { preloadFanHomeImages } from './fanHomeAssets.js';

test('preloading deduplicates images and waits for decoding as well as download', async () => {
  const images = [];
  let finishDecode;
  class FakeImage {
    constructor() { images.push(this); }
    decode() { return new Promise((resolve) => { finishDecode = resolve; }); }
  }
  let ready = false;
  const loading = preloadFanHomeImages(['/player.png', '/player.png', '', '/sponsor.png'], { ImageClass: FakeImage }).then(() => { ready = true; });
  assert.equal(images.length, 2);
  const loaded = images[0].onload();
  images[1].onerror();
  await new Promise(setImmediate);
  assert.equal(ready, false);
  finishDecode();
  await loaded;
  await loading;
  assert.equal(ready, true);
});

test('broken images and rejected decoding allow the splash to finish', async () => {
  const images = [];
  class FakeImage {
    constructor() { images.push(this); }
    decode() { return Promise.reject(new Error('Invalid image')); }
  }
  const loading = preloadFanHomeImages(['/broken.png', '/invalid.png'], { ImageClass: FakeImage });
  images[0].onerror();
  await images[1].onload();
  await loading;
  assert.ok(images.every((image) => image.onload === null && image.onerror === null));
});

test('aborting a replaced home releases pending image listeners', async () => {
  const images = [];
  class FakeImage { constructor() { images.push(this); } }
  const controller = new AbortController();
  const loading = preloadFanHomeImages(['/slow.png'], { ImageClass: FakeImage, signal: controller.signal });
  controller.abort();
  await loading;
  assert.equal(images[0].onload, null);
  assert.equal(images[0].onerror, null);
});

test('background images respect concurrency and release stalled handlers on timeout', async () => {
  const images = [];
  class Image {
    constructor() { images.push(this); }
  }
  const done = preloadFanHomeImages(['a', 'b', 'c', 'd'], { ImageClass: Image, concurrency: 2, timeout: 40 });
  assert.equal(images.length, 2);
  images[0].onerror();
  await Promise.resolve();
  assert.equal(images.length, 3);
  await done;
  assert.equal(images.length, 3);
  assert.ok(images.every(image => image.onload === null && image.onerror === null));
});

test('cancelling a queued decode while yielding prevents subsequent downloads', async () => {
  const images = [];
  class Image {
    constructor() { images.push(this); }
  }
  const controller = new AbortController();
  let idleSignal;
  const done = preloadFanHomeImages(['a', 'b'], {
    ImageClass: Image, signal: controller.signal, concurrency: 1,
    yieldBatch(signal) {
      idleSignal = signal;
      return new Promise(resolve => signal.addEventListener('abort', resolve, { once: true }));
    },
  });
  await images[0].onload();
  await new Promise(setImmediate);
  assert.equal(images.length, 1);
  assert.equal(idleSignal.aborted, false);
  controller.abort();
  await done;
  assert.equal(idleSignal.aborted, true);
  assert.equal(images.length, 1);
});
