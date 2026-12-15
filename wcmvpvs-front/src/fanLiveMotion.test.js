import test from 'node:test';
import assert from 'node:assert/strict';
import { effectScope, nextTick, ref, shallowRef } from 'vue';
import { useFanNotice, useFanMotion } from './fanLiveMotion.js';
import { rankingKeys, useFanRanking } from './fanRanking.js';

test('notices are deduplicated and prioritised, actionable errors never expire', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const scope = effectScope();
  const { feedback, notify, dismiss } = scope.run(useFanNotice);
  notify('Salvato', 'success');
  const current = feedback.value;
  t.mock.timers.tick(2500);
  notify('Salvato', 'success');
  notify('Info');
  assert.equal(current, feedback.value);
  t.mock.timers.tick(1100);
  assert.equal(feedback.value, null);
  notify('Riprova', 'warning');
  notify('Errore', 'error');
  notify('Info');
  t.mock.timers.tick(8000);
  assert.equal(feedback.value.type, 'error');
  dismiss();
  assert.equal(feedback.value, null);
  notify('Test');
  scope.stop();
  assert.equal(feedback.value, null);
});

test('motion interrupts stale effects, releases listeners and never queues a reduced-motion replay', async t => {
  const previous = globalThis.matchMedia;
  const query = Object.assign(new EventTarget(), { matches: false });
  globalThis.matchMedia = () => query;
  t.after(() => { if (previous) globalThis.matchMedia = previous; else delete globalThis.matchMedia; });
  const scope = effectScope();
  const motion = scope.run(useFanMotion);
  let starts = 0, cancels = 0;
  const node = { isConnected: true, animate(frames, opts) {
    starts++;
    assert.equal(opts.duration, 210);
    const { promise, reject } = Promise.withResolvers();
    return { finished: promise, cancel() { cancels++; reject(new Error()); } };
  } };
  motion.shake(node);
  motion.shake(node);
  await nextTick();
  assert.equal(cancels, 1);
  query.matches = true;
  query.dispatchEvent(new Event('change'));
  motion.shake(node);
  query.matches = false;
  query.dispatchEvent(new Event('change'));
  assert.deepEqual([starts, cancels], [2, 2]);
  motion.shake(node);
  scope.stop();
  assert.deepEqual([starts, cancels], [3, 3]);
});

test('ranking continuity rejects ambiguous names and never assigns personal history to another fan', () => {
  const rows = ['Leo', 'Tifoso', 'Ari', 'Leo', 'Me'].map((name, i) => ({ name, rank: i + 1, is_me: i === 4 }));
  assert.deepEqual(rankingKeys(rows), ['slot:1', 'slot:2', 'name:Ari', 'slot:4', 'self']);
  assert.deepEqual(rankingKeys([{ ...rows[4], name: 'Updated', rank: 1 }, { ...rows[2], rank: 2 }]), ['self', 'name:Ari']);
});

test('ranking only moves changed visible rows, skips ties, stale periods and mass effects', async t => {
  const css = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => 'ease-out' });
  t.after(() => { if (css) globalThis.getComputedStyle = css; else delete globalThis.getComputedStyle; });
  const scope = effectScope();
  t.after(() => scope.stop());
  const rows = shallowRef([]);
  const period = ref('event');
  const ranking = scope.run(() => useFanRanking(rows, period));
  const plays = [], nodes = new Map();
  const container = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 230 }) };
  const make = name => ({
    isConnected: true, querySelector: selector => make(name + selector),
    getBoundingClientRect() { return { top: this.i * 60, bottom: (this.i + 1) * 60 }; },
    animate(_, { duration }) {
      plays.push([name, duration]);
      return { finished: Promise.resolve(), cancel() {} };
    },
  });
  const list = { parentElement: container, isConnected: true, children: [] };
  ranking.list.value = list;
  const render = async data => {
    plays.length = 0;
    rows.value = data.map(([name, points], i) => ({ name, points, rank: i + 1, is_me: name === 'Me' }));
    await nextTick();
    list.children = data.map(([name], i) => {
      if (!nodes.has(name)) nodes.set(name, make(name));
      return Object.assign(nodes.get(name), { i });
    });
    await nextTick();
  };
  const initial = [['Leo', 11], ['Me', 10], ['Ari', 10]];
  await render(initial);
  assert.equal(plays.length, 0);
  await render([['Me', 13], ['Leo', 11], ['Ari', 10]]);
  assert.deepEqual(plays.filter(([, d]) => d === 320), [['Me', 320], ['Leo', 320]]);
  assert.deepEqual(plays.filter(([, d]) => d === 200), [['Me.row-pts', 200]]);
  await render([['Me', 13], ['Leo', 11], ['Ari', 10]]);
  assert.equal(plays.length, 0);
  period.value = 'general';
  await render(initial);
  assert.equal(plays.length, 0);
  await render([['Me', 100], ...Array.from({ length: 200 }, (_, i) => ['Fan' + i, 50])]);
  assert.ok(plays.every(([name, duration]) => name.startsWith('Me.') && duration !== 320));
  assert.equal(container.scrollTop, 0);
});
