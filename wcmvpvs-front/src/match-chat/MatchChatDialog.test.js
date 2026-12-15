import test from 'node:test';
import assert from 'node:assert/strict';
import { setupSfc, testVue } from '../../test/sfcSetup.js';
import * as motion from '../fanLiveMotion.js';

const emoji = '❤️';
const message = id => ({ id, nickname: 'Fan', text: 'Forza!', reactions: [{ emoji, count: 2, mine: false }] });
const snapshot = () => ({ messages: [message(1)], can_write: true, next_before: 0 });
const update = count => ({ type: 'reaction', message_id: 1, reaction: { emoji, count } });
const flush = async () => { await Promise.resolve(); await testVue.nextTick(); };

function fixture(t, request = async () => snapshot(), entry = false) {
  const streams = [], calls = [];
  let dispose;
  const setup = setupSfc(new URL(entry ? './MatchChatEntry.vue' : './MatchChatDialog.vue', import.meta.url), {
    vue: { ...testVue, onBeforeUnmount(fn) { dispose = fn; } },
    '../fanLiveMotion': motion, '../components/FanNotice.vue': {},
    './matchChatApi': {
      chatErrorCode: e => e.code, chatErrorText: () => 'Riprova', chatRequestId: () => 'synthetic-id',
      matchChatRequest(slug, event, options) { calls.push(options); return request(options); },
      connectMatchChat(slug, event, callbacks) {
        streams.push(callbacks);
        return () => { callbacks.closed = true; };
      },
    },
  }, { slug: 'club', eventId: 42, enabled: true }, { window: {} });
  if (!entry) setup.state.startStream();
  const close = () => { dispose?.(); dispose = null; setup.scope.stop(); };
  t.after(close);
  const stream = streams[0];
  const connect = async () => { stream.onUpdate({ type: 'status', enabled: true }); await flush(); };
  return { ...setup, streams, stream, calls, close, connect };
}

for (const early of [false, true]) {
  test('ownership and absolute public counts converge with ' + (early ? 'early' : 'late') + ' echo', async t => {
    const { state, connect, stream, events, calls } = fixture(t, async opts => opts.method
      ? { reaction: { emoji, count: 3 }, changed: true } : snapshot());
    await connect();
    const row = state.messages.value[0];
    const pending = state.react(row, emoji);
    state.react(row, emoji);
    if (early) stream.onUpdate(update(3));
    await pending;
    stream.onUpdate(update(3));
    const first = row.reactions;
    stream.onUpdate(update(3));
    assert.equal(first, row.reactions);
    assert.deepEqual(row.reactions, [{ emoji, count: 3, mine: true }]);
    stream.onUpdate(update(5));
    const removing = state.react(row, emoji);
    stream.onUpdate(update(4));
    await removing;
    assert.deepEqual(row.reactions, [{ emoji, count: 4, mine: false }]);
    assert.deepEqual(calls.slice(1).map(c => c.data.active), [true, false]);
    assert.deepEqual(events, [['track', 'match_chat_reaction_added']]);
  });
}

test('failed reactions keep the current public total, leave an error and never celebrate', async t => {
  const { state, stream, connect, events } = fixture(t, async o => {
    if (o.method) throw new Error();
    return snapshot();
  });
  await connect();
  const row = state.messages.value[0];
  const failure = state.react(row, emoji);
  stream.onUpdate(update(7));
  await failure;
  assert.deepEqual(row.reactions, [{ emoji, mine: false, count: 7 }]);
  assert.equal(state.error.value, 'Riprova');
  assert.equal(state.reacting.value, '');
  assert.deepEqual(events, []);
});

test('history merges queued messages exactly once without an entrance or a track', async t => {
  const { state, stream, connect, events } = fixture(t);
  const plays = [];
  state.motion.play = (...args) => plays.push(args);
  const history = connect();
  for (const id of [1, 2, 2]) stream.onUpdate({ type: 'message', message: message(id) });
  stream.onUpdate(update(5));
  await history;
  assert.deepEqual(state.messages.value.map(row => row.id), [1, 2]);
  assert.equal(state.messages.value[0].reactions[0].count, 5);
  assert.deepEqual([plays, events], [[], []]);
});

test('reconnect discards stale effects and keeps the reader anchored', async t => {
  let resolve;
  const { state, stream, connect } = fixture(t, o => o.method ? new Promise(done => { resolve = done; }) : snapshot());
  await connect();
  state.scroller.value = { scrollTop: 140, scrollHeight: 1400, clientHeight: 300, querySelectorAll: () => [] };
  const pending = state.react(state.messages.value[0], emoji);
  stream.onDisconnect();
  await connect();
  assert.equal(state.feedback.value.type, 'info');
  resolve({ reaction: { emoji }, changed: true });
  await pending;
  for (let id = 2; id <= 31; id++) stream.onUpdate({ type: 'message', message: message(id) });
  await flush();
  assert.equal(state.messages.value[0].reactions[0].mine, false);
  assert.equal(state.scroller.value.scrollTop, 140);
  assert.equal(state.unread.value, 30);
});

test('closing aborts the pending request and clears feedback and effects', async t => {
  let resolve;
  const { state, stream, calls, close, connect, events } = fixture(t, o => o.method
    ? new Promise(done => { resolve = done; }) : snapshot());
  await connect();
  const pending = state.react(state.messages.value[0], emoji);
  state.notify('OK');
  close();
  resolve({ changed: true, reaction: { emoji } });
  await pending;
  assert.equal(calls.at(-1).signal.aborted, true);
  assert.equal(stream.closed, true);
  assert.equal(state.feedback.value, null);
  assert.deepEqual(events, []);
});

test('outgoing message confirms only after success, with one own echo and a stable retry id', async t => {
  let fail = true;
  const { state, stream, connect, events, calls } = fixture(t, async o => {
    if (!o.method) return snapshot();
    if (fail) throw new Error();
    return { message: message(2), changed: true };
  });
  await connect();
  state.draft.value = 'Forza!';
  await state.send();
  assert.equal(state.sent.value, false);
  assert.equal(state.draft.value, 'Forza!');
  fail = false;
  const sending = state.send();
  assert.equal(state.sendLabel.value, 'Invio…');
  stream.onUpdate({ type: 'message', message: message(2) });
  await sending;
  assert.equal(state.messages.value[1].mine, true);
  assert.equal(state.sendLabel.value, 'Inviato');
  assert.equal(calls[1].data.request_id, calls[2].data.request_id);
  assert.deepEqual(events, [['track', 'match_chat_message_sent']]);
});

test('the preview keeps only the newest content and closes its socket on scope changes', async t => {
  const { state, stream, streams, connect, props } = fixture(t, undefined, true);
  await connect();
  for (let id = 1; id <= 30; id++) stream.onUpdate({ type: 'preview', message: message(id) });
  assert.equal(state.latestMessage.value.id, 30);
  state.opened.value = true;
  props.slug = 'another';
  props.eventId = 12;
  await flush();
  assert.equal(stream.closed, true);
  assert.equal(state.latestMessage.value, null);
  assert.equal(state.opened.value, false);
  assert.equal(streams.length, 2);
});

test('new live messages do not pull a reply draft to the bottom, even close to the latest message', async t => {
  const { state, stream, connect } = fixture(t);
  await connect();
  state.scroller.value = { scrollHeight: 450, clientHeight: 200, scrollTop: 249 };
  state.beginReply(state.messages.value[0]);
  stream.onUpdate({ type: 'message', message: message(2) });
  await flush();
  assert.equal(state.scroller.value.scrollTop, 249);
  assert.equal(state.replyTo.value.id, 1);
  assert.equal(state.unread.value, 1);
  state.archived.value = true;
  for (let i = 0; i < 10; i++) stream.onUpdate({ type: 'message', message: message(3) });
  assert.equal(state.unread.value, 2);
  assert.equal(state.messages.value.length, 2);
});

test('a remote burst updates the affected message only and the final absolute counter wins', async t => {
  const { state, stream, connect, events } = fixture(t);
  await connect();
  const first = state.messages.value[0];
  state.motion.play = () => assert.fail('remote celebration');
  for (let i = 0; i < 100; i++) stream.onUpdate(update(i + 1));
  assert.equal(state.messages.value[0], first);
  assert.deepEqual(first.reactions, [{ emoji, count: 100, mine: false }]);
  assert.deepEqual(events, []);
});
