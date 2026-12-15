import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as sponsorAnalytics from '../sponsorAnalyticsService.js';
import { compileTemplate, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import * as VueSSR from 'vue/server-renderer';
import * as journey from '../fanJourney.js';
import * as brand from '../organizationTheme.js';
import * as liveMotion from '../fanLiveMotion.js';
import * as fanRanking from '../fanRanking.js';
import * as loading from '../fanHomeLoading.js';
import * as assets from '../fanHomeAssets.js';
import * as gameArtwork from '../fanGameArtwork.js';
import * as gameWallSponsors from '../games/gameWallSponsors.js';
import * as sponsorPlacements from '../sponsorPlacements.js';
import * as registration from '../fanRegistration.js';
import * as fanAnalytics from '../fanAnalytics.js';
import * as inlineFeedback from '../inlineFeedback.js';
import { setupSfc, testVue, testWindow } from '../../test/sfcSetup.js';

const player = { id: 7, name: 'Rossi', lastName: 'Rossi', number: '7', image: '' };
const feedbackQuestion = {
  id: 'experience',
  title: 'Come hai vissuto il voto?',
  answers: [
    { value: 'hard', label: 'Difficile', icon: '😣' },
    { value: 'very_easy', label: 'Facilissima', icon: '🤩' },
    { value: 'easy', label: 'Abbastanza semplice', icon: '🙂' },
    { value: 'complex', label: 'Un po’ macchinosa', icon: '😐' },
  ],
};

// Render the real home template to verify which controls appear for the current match.
const { descriptor } = parse(readFileSync(new URL('./FanLiveCento.vue', import.meta.url), 'utf8'));
const homeTemplate = descriptor.template.content.match(/<main class="home-dashboard">[\s\S]*?<\/main>/)[0];
const compiledHome = compileTemplate({ source: homeTemplate, id: 'fan-home-test', ssr: true, ssrCssVars: [] });
assert.deepEqual(compiledHome.errors, []);
const homeHelpers = {};
const homeRenderCode = compiledHome.code.replace(/^import \{([^}]+)\} from "([^"]+)"\r?$/gm, (_, imports, module) => {
  for (const item of imports.split(',')) {
    const [name, alias = name] = item.trim().split(/\s+as\s+/);
    homeHelpers[alias] = (module === 'vue' ? Vue : VueSSR)[name];
  }
  return '';
}).replace('export function ssrRender', 'return function ssrRender');
const homeRender = new Function(...Object.keys(homeHelpers), homeRenderCode)(...Object.values(homeHelpers));
function renderHome({ state, props }) {
  const app = Vue.createSSRApp({ setup: () => ({ presentationReady: true, ...Vue.proxyRefs(state), ...props }), ssrRender: homeRender });
  app.component('MatchChatEntry', { render: () => Vue.h('button', { 'data-test': 'match-chat' }, 'Chat Live') });
  app.component('FanSkeleton', { props: ['kind'], render() { return Vue.h('span', { 'aria-hidden': 'true', 'data-skeleton': this.kind }); } });
  app.component('FanMerchLink', { render: () => null });
  app.component('FanMerchFeatured', { render: () => null });
  app.component('FanStoriesEntry', { render: () => null });
  app.component('MvpPlayerCarousel', { render: () => Vue.h('div', { 'data-test': 'mvp-carousel' }) });
  app.component('FanPlayerCard', { render: () => Vue.h('span', { 'data-test': 'player-card' }) });
  app.component('FanRewardSeal', { render: () => null });
  return VueSSR.renderToString(app);
}

test('the match chat entry appears above the leaderboard for the current match', async (t) => {
  const setup = fixture();
  t.after(() => setup.scope.stop());
  assert.match(await renderHome(setup), /data-test="match-chat".*Classifica tifosi/s);
  setup.props.eventId = 0;
  assert.doesNotMatch(await renderHome(setup), /data-test="match-chat"/);
});

test('the lottery ticket stays hidden by default even after a vote and does not load its QR image', t => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.hasVoted.value = true;
  state.fanLotteryTicket.value = { ticket_code: '0042', qr_data: 'https://example.test/t?event_id=42&code=0042' };
  assert.equal(state.showLotteryTicket.value, false);
  assert.equal(state.lotteryQrUrl.value, '');
});

test('enabled lottery tickets appear after the saved vote and remain visible after closing votes', async t => {
  let voted = false;
  const ticket = { ticket_code: '0042', qr_data: 'https://example.test/t?event_id=42&code=0042' };
  const { state, props, scope } = fixture({
    vote: async () => { voted = true; return { ok: true }; },
    fetchFanProfile: async () => ({ ok: true, data: { registered: true, wallet: 0, user: { nickname: 'Tifoso' }, lottery_ticket: voted ? ticket : null } }),
  }, { props: { activeEvent: { is_active: true, votes_closed: false, show_lottery_ticket: true } } });
  t.after(() => scope.stop());
  await state.loadFanProfile();
  assert.equal(state.showLotteryTicket.value, false);
  await state.castVote(player);
  state.openProfile();
  await flush();
  assert.equal(state.showLotteryTicket.value, true);
  assert.equal(state.lotteryCode.value, '0042');
  assert.ok(state.lotteryQrUrl.value.endsWith(encodeURIComponent(ticket.qr_data)));
  props.activeEvent = { ...props.activeEvent, votes_closed: true, is_concluded: true };
  state.closeSheets();
  state.openProfile();
  await flush();
  assert.equal(state.showLotteryTicket.value, true);
  assert.equal(state.activeSheet.value, 'profile');
});

test('live status applies the society visibility choice to an existing ticket without changing its code', async t => {
  let visible = false;
  const { state, scope } = fixture({ apiClient: { get: async () => ({ data: { event_id: 42, is_active: true, show_lottery_ticket: visible, quiz: {} } }) } },
    { props: { activeEvent: { is_active: true, show_lottery_ticket: true } } });
  t.after(() => scope.stop());
  state.fanLotteryTicket.value = { ticket_code: '0042', qr_data: 'https://example.test/t?code=0042' };
  assert.equal(state.showLotteryTicket.value, true);
  await state.refreshLiveStatus();
  assert.equal(state.showLotteryTicket.value, false);
  assert.equal(state.lotteryQrUrl.value, '');
  assert.equal(state.lotteryCode.value, '0042');
  visible = true;
  await state.refreshLiveStatus();
  assert.equal(state.showLotteryTicket.value, true);
  assert.equal(state.lotteryCode.value, '0042');
});

test('a live response from a previous society cannot enable its lottery QR in the new society', async t => {
  const pending = deferred();
  const { state, props, scope } = fixture({ apiClient: { get: () => pending.promise } }, { props: { initialDataReady: false } });
  t.after(() => scope.stop());
  const loading = state.refreshLiveStatus();
  props.organizationSlug = 'other';
  pending.resolve({ data: { event_id: 42, is_active: true, show_lottery_ticket: true, quiz: {} } });
  await loading;
  assert.equal(state.liveEvent.value, null);
  assert.equal(state.showLotteryTicket.value, false);
});

test('the home lottery shortcut requires registration, the society setting and a ticket, and follows the primary actions', async t => {
  const setup = fixture({}, { props: { activeEvent: { is_active: true, show_lottery_ticket: true, feedback_survey: { questions: [feedbackQuestion] } } } });
  const { state, props, scope } = setup;
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  assert.doesNotMatch(await renderHome(setup), /class="lottery-shortcut"/);
  state.fanLotteryTicket.value = { ticket_code: '0042', qr_data: 'https://example.test/qr' };
  let html = await renderHome(setup);
  assert.match(html, /Il tuo codice: <strong>0042<\/strong>/);
  assert.match(html, /Apri QR/);
  assert.ok(html.indexOf('class="feedback-cta feedback-inline"') < html.indexOf('class="lottery-shortcut"'));
  assert.ok(html.indexOf('class="rank-link"') < html.indexOf('class="lottery-shortcut"'));
  state.handleFeedbackSubmitted();
  html = await renderHome(setup);
  assert.match(html, /Grazie per il feedback!.*class="lottery-shortcut"/s);
  state.isRegistered.value = false;
  assert.doesNotMatch(await renderHome(setup), /class="lottery-shortcut"/);
  state.isRegistered.value = true;
  props.activeEvent = { ...props.activeEvent, show_lottery_ticket: false };
  assert.doesNotMatch(await renderHome(setup), /class="lottery-shortcut"/);
  props.activeEvent = { ...props.activeEvent, show_lottery_ticket: true, votes_closed: true, is_concluded: true };
  assert.match(await renderHome(setup), /class="lottery-shortcut"/);
});

test('a registered fan sees the shortcut immediately from the confirmed vote without opening the profile', async t => {
  const setup = fixture({ vote: async () => ({ ok: true, vote: { code: '0017', qr_data: 'https://example.test/qr17' } }) },
    { props: { activeEvent: { is_active: true, show_lottery_ticket: true } } });
  const { state, scope } = setup;
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  await state.castVote(player);
  assert.equal(state.showLotteryShortcut.value, true);
  assert.equal(state.lotteryCode.value, '0017');
  assert.notEqual(state.activeSheet.value, 'profile');
  assert.match(await renderHome(setup), /Il tuo codice: <strong>0017<\/strong>/);
});

test('registering after a guest vote makes the home shortcut appear with the ticket returned by the server', async t => {
  const ticket = { ticket_code: '0023', qr_data: 'https://example.test/qr23' };
  const setup = fixture({
    vote: async () => ({ ok: true, vote: { code: ticket.ticket_code, qr_data: ticket.qr_data } }),
    registerFanProfile: async () => ({ ok: true, data: { user: { nickname: 'Tifoso' }, wallet: 10 } }),
    fetchFanProfile: async () => ({ ok: true, data: { registered: true, user: { nickname: 'Tifoso' }, wallet: 10, lottery_ticket: ticket } }),
  }, { props: { activeEvent: { is_active: true, show_lottery_ticket: true } } });
  const { state, scope } = setup;
  t.after(() => scope.stop());
  await state.castVote(player);
  assert.equal(state.showLotteryShortcut.value, false);
  assert.equal(state.lotteryQrUrl.value, '');
  state.openRegistration('after_vote');
  const result = await state.registerJourneyFan({ nickname: 'Tifoso', phone: '+393331234567', acceptedTerms: true, ageEligibilityDeclared: true });
  assert.equal(result.ok, true);
  state.completeRegistration();
  state.closeSheets();
  assert.equal(state.showLotteryShortcut.value, true);
  assert.match(await renderHome(setup), /Il tuo codice: <strong>0023<\/strong>/);
});

test('opening the shortcut waits for profile content then scrolls only its panel to the QR and focuses the ticket', async t => {
  for (const reduceMotion of [false, true]) {
    const wallet = deferred();
    const ticket = { ticket_code: '0042', qr_data: 'https://example.test/qr' };
    const { state, scope, window } = fixture({
      fetchFanProfile: async () => ({ ok: true, data: { registered: true, wallet: 0, lottery_ticket: ticket } }),
      fetchFanWallet: () => wallet.promise,
    }, { props: { activeEvent: { is_active: true, show_lottery_ticket: true } } });
    t.after(() => scope.stop());
    window.matchMedia = () => ({ matches: reduceMotion });
    state.isRegistered.value = true;
    state.fanLotteryTicket.value = ticket;
    const scrolls = [], focuses = [];
    let ticketTop = 200;
    state.profileBodyEl.value = { scrollTop: 50, getBoundingClientRect: () => ({ top: 100 }), scrollTo: options => scrolls.push(options) };
    state.lotteryTicketEl.value = { getBoundingClientRect: () => ({ top: ticketTop }), focus: options => focuses.push(options) };
    const opening = state.openLotteryTicket();
    assert.equal(state.activeSheet.value, 'profile');
    await flush();
    assert.deepEqual(scrolls, []);
    ticketTop = 600;
    wallet.resolve({ ok: true, data: walletData() });
    await opening;
    assert.deepEqual(scrolls, [{ top: 542, behavior: reduceMotion ? 'auto' : 'smooth' }]);
    assert.deepEqual(focuses, [{ preventScroll: true }]);
  }
});

test('a late profile response cannot scroll or focus after closing the lottery shortcut destination', async t => {
  const profile = deferred();
  const { state, scope } = fixture({ fetchFanProfile: () => profile.promise }, { props: { activeEvent: { is_active: true, show_lottery_ticket: true } } });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.fanLotteryTicket.value = { ticket_code: '0042', qr_data: 'https://example.test/qr' };
  const scrolls = [], focuses = [];
  state.profileBodyEl.value = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0 }), scrollTo: options => scrolls.push(options) };
  state.lotteryTicketEl.value = { getBoundingClientRect: () => ({ top: 500 }), focus: options => focuses.push(options) };
  const opening = state.openLotteryTicket();
  state.closeSheets();
  profile.resolve({ ok: true, data: { registered: true, wallet: 0, lottery_ticket: { ticket_code: '0042', qr_data: 'https://example.test/qr' } } });
  await opening;
  assert.equal(state.activeSheet.value, '');
  assert.deepEqual(scrolls, []);
  assert.deepEqual(focuses, []);
});

test('all three volleyball games use authoritative cumulative receipts and protect a pending save', t => {
  for (const gameId of ['volley-rush', 'setter-pro', 'monster-block']) {
    const { state, scope, saves } = fixture({}, { props: { activeEvent: { is_active: true, available_minigames: [gameId] } } });
    t.after(() => scope.stop());
    assert.deepEqual(state.earnMissions.value.map(mission => mission.key), ['vote', gameId]);
    state.openGame(gameId);
    assert.equal(state.activeGameId.value, gameId);
    state.isVolleyballSaving.value = true;
    state.closeGame();
    assert.equal(state.activeGameId.value, gameId);
    state.onVolleyballCredit({ event_id: 43, game_id: gameId, game_earned: 100, wallet: 100 });
    assert.equal(state.totalCoins.value, 0);
    const receipt = { event_id: 42, game_id: gameId, game_earned: 2, wallet: 7, coins_earned: 1 };
    state.onVolleyballCredit(receipt);
    state.onVolleyballCredit({ ...receipt, coins_earned: 0 });
    assert.equal(state.totalCoins.value, 7);
    assert.equal(state.journey.value.rewards[gameId], 2);
    assert.equal(state.progress.value.earned, 2);
    assert.equal(saves.length, 0, 'server receipts never issue a second client coin claim');
    state.isVolleyballSaving.value = false;
    state.closeGame();
    assert.equal(state.activeGameId.value, null);
  }
});

test('closing volleyball recovers a server-credited point whose response was lost', async t => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: { registered: false, guest_coins: 1, journey_rewards: { 'volley-rush': 1 } } }) });
  t.after(() => scope.stop());
  state.openGame('volley-rush');
  state.closeGame();
  await flush();
  assert.equal(state.totalCoins.value, 1);
  assert.equal(state.journey.value.rewards['volley-rush'], 1);
});

test('sport rules filter every game entry and direct launch, while preserving the MVP vote', async t => {
  const { state, scope } = fixture({}, { props: { activeEvent: { is_active: true, available_minigames: ['basketball'] } } });
  t.after(() => scope.stop());
  state.quizAvailable.value = true;
  assert.deepEqual(state.earnMissions.value.map(mission => mission.key), ['vote', 'basketball']);
  assert.equal(state.featuredMission.value.game, 'basketball');
  state.openGame('quiz');
  state.openGame('reaction');
  assert.equal(state.activeGameId.value, null);
  state.openGame('basketball');
  assert.equal(state.activeGameId.value, 'basketball');
  state.closeGame();
  state.liveEvent.value = { event_id: 42, is_active: true, available_minigames: [] };
  assert.deepEqual(state.earnMissions.value.map(mission => mission.key), ['vote']);
  assert.equal(state.featuredMission.value, null);
  state.openGame('basketball');
  assert.equal(state.activeGameId.value, null);
  state.hasVoted.value = true;
  state.openJourneyNext();
  assert.equal(state.activeSheet.value, 'earn');
});

test('live polling picks up changed sport assignments from the server', async t => {
  const { state, scope } = fixture({ apiClient: { get: async () => ({ data: { event_id: 42, is_active: true, quiz: { available: false }, available_minigames: ['reaction'] } }) } });
  t.after(() => scope.stop());
  await state.refreshLiveStatus();
  assert.deepEqual(state.earnMissions.value.map(mission => mission.key), ['vote', 'reaction']);
  assert.equal(state.isGameAvailable('tap'), false);
});

test('information opens only its own panel without scrolling or loading wallet and profile', async (t) => {
  for (const registered of [false, true]) {
    let walletLoads = 0;
    const { state, scope } = fixture({ fetchFanWallet: async () => { walletLoads += 1; return { ok: true, data: walletData() }; } });
    t.after(() => scope.stop());
    state.isRegistered.value = registered;
    const focusOptions = [];
    state.platformInfoRef.value = { focus: (options) => focusOptions.push(options) };
    state.activeSheet.value = 'profile';
    await state.openPlatformInfo();
    assert.equal(state.activeSheet.value, 'info');
    assert.equal(state.isRegistrationOpen.value, false);
    assert.equal(walletLoads, 0);
    assert.deepEqual(focusOptions, [{ preventScroll: true }]);
    const restoredFocus = [];
    state.platformInfoTriggerRef.value = { focus: (options) => restoredFocus.push(options) };
    state.closeSheets();
    assert.equal(state.activeSheet.value, '');
    assert.deepEqual(restoredFocus, [{ preventScroll: true }]);
    if (registered) {
      state.openSheet('wallet');
      assert.equal(state.activeSheet.value, 'wallet');
      state.openProfile();
      assert.equal(state.activeSheet.value, 'profile');
    }
  }
});

test('an information focus scheduled for the next frame cannot affect a different panel', async (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  let focused = false;
  state.platformInfoRef.value = { focus: () => { focused = true; } };
  const opening = state.openPlatformInfo();
  state.closeSheets();
  state.openSheet('earn');
  await opening;
  assert.equal(focused, false);
  assert.equal(state.activeSheet.value, 'earn');
});

function walletData(overrides = {}) {
  return {
    wallet: 0, points: 0, movements: [], catalog: [],
    collection: { equipped_frame: '', items: [], badges: [], matches_followed: 0 },
    ...overrides,
  };
}

const flush = async () => { for (let index = 0; index < 8; index += 1) await Promise.resolve(); };
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function fixture(overrides = {}, options = {}) {
  const saves = [];
  const reportSignals = [];
  const reportContexts = [];
  const reportObservations = [];
  let serverWallet = 0;
  const serverAwards = new Set();
  const window = testWindow(options.storage);
  const api = {
    apiClient: { get: async () => ({ data: { top3: [] } }) },
    fetchFanProfile: async () => ({ ok: true, data: { registered: false, guest_coins: 0 } }),
    fetchVoteStatus: async () => ({ ok: true, hasVoted: false }),
    fetchQuickQuiz: async () => ({ ok: true, data: { questions: [{ id: 1 }] } }),
    vote: async () => ({ ok: true }),
    syncGuestCoins: async (eventId, coins) => { saves.push({ eventId, coins }); return { ok: true, data: { wallet: coins } }; },
    claimFanJourneyReward: async (eventId, key, roundId) => {
      const amounts = { vote: 10, quiz: 15, reaction: 10, tap: 8, 'tap-volley': 8, 'sponsor-rush': 12, 'memory-flash': 8 };
      const receipt = key === 'vote' ? key : `${key}:${roundId}`;
      const coins = serverAwards.has(receipt) ? 0 : amounts[key] || 0;
      serverWallet += coins; serverAwards.add(receipt); saves.push({ eventId, coins: serverWallet });
      return { ok: true, data: { wallet: serverWallet, points: serverWallet, coins_earned: coins, reward_amount: amounts[key] || 0 } };
    },
    fetchFanWallet: async () => ({ ok: true, data: walletData({ wallet: serverWallet, points: serverWallet }) }),
    purchaseFanItem: async () => ({ ok: false }), equipFanItem: async () => ({ ok: false }),
    redeemFanReward: async () => ({ ok: false }), updateFanNickname: async () => ({ ok: false }),
    resolveApiUrl: (path) => path, getOrganizationSlug: () => 'club',
    getDeviceHeaders: () => ({ 'X-Device-ID': 'test-device' }), getFanSessionHeaders: () => ({ 'X-Fan-Session': 'test-session' }),
    registerFanProfile: async () => ({ ok: false }),
    ...overrides,
  };
  const setup = setupSfc(new URL('./FanLiveCento.vue', import.meta.url), {
    vue: options.vue || testVue, '../api': api, '../organizationTheme': brand, '../fanJourney': journey,
    '../fanHomeAssets': options.assets || assets, '../fanHomeLoading': loading,
    '../components/FanSkeleton.vue': {},
    '../fanGameArtwork': gameArtwork,
    '../games/gameWallSponsors': gameWallSponsors,
    '../sponsorPlacements': sponsorPlacements,
    '../useSponsorTracking.js': { provideSponsorTracking() {}, useSponsorPlacement: () => ({}) },
    '../sponsorAnalyticsService.js': sponsorAnalytics,
    '../eventReportTelemetry': { createEventReportTelemetry: (configuration) => {
      reportContexts.push(configuration);
      return { record(name, metadata = {}) {
        const event = { id: `signal-${reportSignals.length + 1}`, name, session_id: 'session-for-test', occurred_at: new Date().toISOString(), metadata: fanAnalytics.sanitizeFanAnalyticsMetadata({ ...configuration.context?.(), ...metadata }) };
        reportSignals.push({ ...event, eventId: configuration.eventId });
        configuration.mirror?.(event);
        return event;
      }, start() {}, observeSponsor() {}, observeVisibility(element, name, metadata) { reportObservations.push({ element, name, metadata }); }, stop() {} };
    }, createReportSignalSender: () => async () => {}, reportSource: () => 'unknown' },
    '../fanRegistration': registration,
    '../fanAnalytics': fanAnalytics, '../inlineFeedback': inlineFeedback,
    '../lib/posthog': { stopPostHogForNewExperience() {} },
    '../components/FanNotice.vue': {}, '../fanLiveMotion': liveMotion, '../fanRanking': fanRanking,
    '../components/FanPlayerCard.vue': {},
    '../components/FanRewardSeal.vue': {}, '../components/FanRewardGoal.vue': {},
    '../components/MvpPlayerCarousel.vue': {},
    '../components/FanMvpRoster.vue': {},
    '../components/FanMvpCelebration.vue': {},
    '../components/FanMvpVoteFlight.vue': {},
    '../components/FanCollectionPanel.vue': {},
    '../components/FanAvatar.vue': {},
    '../components/FanMatchCard.vue': {},
  }, { eventId: 42, organizationSlug: 'club', initialDataReady: true, activeEvent: { is_active: true, votes_closed: false }, ...options.props }, { window });
  return { ...setup, saves, window, api, reportSignals, reportContexts, reportObservations };
}

test('the new experience keeps internal reports without external mirroring or persistent analytics visits', t => {
  const { state, scope, reportSignals, reportContexts } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.openHomeAction('mvp');
  assert.ok(reportSignals.some(event => event.name === 'cta_clicked'));
  assert.equal(reportContexts[0].mirror, undefined);
  assert.equal(reportContexts[0].canPersistVisits, undefined);
  assert.doesNotMatch(descriptor.template.content, /FanAnalyticsPreferences|Preferenze analisi|Accetta analisi|Continua senza analisi/);
});

test('report games count actual unique started and finished rounds, including zero-score losses and replay', (t) => {
  const { state, scope, reportSignals } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.openGame('memory-flash');
  assert.equal(reportSignals.filter(({ name }) => name === 'game_started').length, 0, 'opening the intro is not a played round');
  state.onReportGameCompleted({ roundId: 'unstarted' });
  state.onReportGameStarted({ roundId: 'loss-round-1' });
  state.onReportGameStarted({ roundId: 'loss-round-1' });
  state.onReportGameCompleted({ roundId: 'loss-round-1' });
  state.onReportGameCompleted({ roundId: 'loss-round-1' });
  state.onReportGameStarted({ roundId: 'loss-round-2' });
  state.onReportGameCompleted({ roundId: 'loss-round-2' });
  const rounds = reportSignals.filter(({ name }) => ['game_started', 'game_completed'].includes(name));
  assert.deepEqual(rounds.map(({ name }) => name), ['game_started', 'game_completed', 'game_started', 'game_completed']);
  assert.equal(rounds[1].metadata.round_id, 'loss-round-1');
  assert.equal(rounds[1].metadata.game_id, 'memory-flash');
});

test('report signals follow successful MVP and feedback actions without personal data', async (t) => {
  const { state, scope, reportSignals } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  await state.castVote(player);
  state.handleFeedbackSubmitted({ experience: 'very_easy', report_experience: 'awesome', perks_interest: 'yes', suggestion: 'Private text' });
  assert.deepEqual(reportSignals.filter(({ name }) => ['vote_completed', 'feedback_completed'].includes(name)).map(({ name }) => name), ['vote_completed', 'feedback_completed']);
  const feedback = reportSignals.find(({ name }) => name === 'feedback_completed').metadata;
  assert.equal(feedback.experience, undefined);
  assert.equal(feedback.perks_interest, 'yes');
  assert.equal(JSON.stringify(reportSignals).includes('Private text'), false);
  const failed = fixture({ vote: async () => ({ ok: false }) });
  t.after(() => failed.scope.stop());
  failed.state.resetReportTelemetry();
  await failed.state.castVote(player);
  assert.equal(failed.reportSignals.some(({ name }) => name === 'vote_completed'), false);
  assert.equal(failed.reportSignals.some(({ name }) => name === 'vote_failed'), true);
});

test('report identity keeps its original organization and one device header when fan storage is blocked', (t) => {
  let deviceReads = 0;
  const { state, scope, props, reportContexts } = fixture({
    getDeviceHeaders: () => ({ 'X-Device-ID': `fallback-${++deviceReads}` }),
    getFanSessionHeaders: () => { throw new Error('storage denied'); },
  });
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  props.organizationSlug = 'next-club';
  const oldIdentity = reportContexts[0].identity;
  assert.deepEqual(oldIdentity(), { 'X-Device-ID': 'fallback-1', 'X-Organization-Slug': 'club' });
  assert.deepEqual(oldIdentity(), { 'X-Device-ID': 'fallback-1', 'X-Organization-Slug': 'club' });
  assert.equal(deviceReads, 1);
});

test('internal reports record confirmed MVP changes and form progress with no private data in metadata', async t => {
  const { state, scope, reportSignals, reportContexts } = fixture({
    getFanSessionHeaders: () => ({ 'X-Fan-Session': 'secret-session-value' }),
    vote: async () => ({ ok: true, vote: { code: '0142', qr_data: 'https://private.test/ticket?signature=secret-signature' } }),
  });
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.isRegistered.value = true;
  state.fanNickname.value = 'PrivateFanName';
  state.openHomeAction('mvp');
  await state.castVote(player);
  await state.castVote({ ...player, id: 8 });
  state.onFormTelemetry({ name: 'registration_step', metadata: { count: 2, mode: 'register', outcome: 'otp_verified', phone: '+393339999999', otp: '123456', nickname: 'PrivateFanName', token: 'secret-session-value', name: 'PrivateFanName' } });
  state.onFormTelemetry({ name: 'arbitrary_private_event', metadata: { count: 2 } });
  const changes = reportSignals.filter(event => event.name === 'vote_changed');
  assert.equal(changes.length, 1);
  assert.equal(changes[0].metadata.player_id, 8);
  assert.equal(changes[0].metadata.previous_player_id, 7);
  assert.equal(reportSignals.filter(event => event.name === 'vote_reward_claimed').length, 1);
  assert.equal(reportContexts[0].identity()['X-Fan-Session'], 'secret-session-value');
  const serialized = JSON.stringify(reportSignals);
  for (const privateValue of ['PrivateFanName', '+393339999999', '123456', 'secret-session-value', 'secret-signature', '0142', 'arbitrary_private_event']) assert.equal(serialized.includes(privateValue), false, privateValue);
  const step = reportSignals.find(event => event.name === 'registration_step');
  assert.equal(step.metadata.outcome, 'otp_verified');
  assert.equal(step.metadata.count, 2);
});

test('game openings, live starts and actual abandonment remain distinct from completed rounds', t => {
  const { state, scope, reportSignals } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.openGame('tap-volley');
  state.closeGame();
  assert.equal(reportSignals.filter(event => event.name === 'game_abandoned').length, 0);
  state.openGame('tap-volley');
  state.onReportGameStarted({ roundId: 'live-round-123', mode: 'live' });
  state.closeGame();
  state.closeGame();
  const abandoned = reportSignals.filter(event => event.name === 'game_abandoned');
  assert.equal(abandoned.length, 1);
  assert.equal(abandoned[0].metadata.mode, 'live');
  assert.equal(abandoned[0].metadata.round_id, 'live-round-123');
  state.openGame('tap-volley');
  state.onReportGameStarted({ roundId: 'completed-round-123' });
  state.onReportGameCompleted({ roundId: 'completed-round-123', taps: 10 });
  state.closeGame();
  assert.equal(reportSignals.filter(event => event.name === 'game_abandoned').length, 1);
  assert.equal(reportSignals.find(event => event.name === 'game_completed').metadata.taps, 10);
});

test('QR and feedback exposures register visibility observers without exposing the ticket', t => {
  const { state, scope, reportObservations } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.fanLotteryTicket.value = { ticket_code: '0142', qr_data: 'https://private.test/ticket' };
  const element = { tag: 'section' };
  state.observeLotteryShortcut(element);
  state.observeFeedbackInvitation(element);
  state.bindLotteryTicket(element);
  assert.deepEqual(reportObservations.map(item => item.name), ['lottery_shortcut_view', 'cta_viewed', 'lottery_qr_view']);
  assert.equal(JSON.stringify(reportObservations).includes('0142'), false);
  assert.equal(JSON.stringify(reportObservations).includes('private.test'), false);
  assert.deepEqual(state.lotteryTicketEl.value, element);
});

test('a late game claim cannot report into or close a newly launched game', async t => {
  const pending = deferred();
  const { state, scope, reportSignals } = fixture({ fetchFanProfile: () => pending.promise });
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.openGame('tap');
  const claim = state.onGameClaim({ coins: 30, source: 'tap_challenge_live', keepOpen: true });
  state.closeGame();
  state.openGame('memory-flash');
  pending.resolve({ ok: true, data: { registered: true, wallet: 30, journey_rewards: { tap: 30 } } });
  await claim;
  assert.equal(state.activeGameId.value, 'memory-flash');
  assert.equal(reportSignals.filter(event => ['game_reward_claimed', 'game_reward_failed'].includes(event.name)).length, 0);
});

test('a nickname saved for a former club cannot update or report the current profile', async t => {
  const pending = deferred();
  const { state, props, scope, reportSignals } = fixture({ updateFanNickname: () => pending.promise });
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.fanNickname.value = 'OriginalFan';
  state.nicknameDraft.value = 'PrivateNewNickname';
  const saving = state.submitNickname();
  props.organizationSlug = 'other-club';
  await state.bootstrap();
  pending.resolve({ ok: true, data: { user: { nickname: 'PrivateNewNickname' } } });
  await saving;
  assert.equal(state.fanNickname.value, '');
  assert.equal(state.isSavingNickname.value, false);
  assert.equal(reportSignals.some(event => event.name === 'profile_updated'), false);
});

test('registration saves no gender and leaves the success screen open until completion', async (t) => {
  let submitted;
  const { state, scope } = fixture({
    registerFanProfile: async (form) => { submitted = form; return { ok: true, data: { user: { nickname: form.nickname }, wallet: 24 } }; },
    fetchFanProfile: async () => ({ ok: true, data: { registered: true, user: { nickname: 'CurvaFan', organization_id: 7 }, wallet: 24 } }),
  });
  t.after(() => scope.stop());
  state.openRegistration();
  const result = await state.registerJourneyFan({ nickname: 'CurvaFan', phone: '+393331234567', acceptedTerms: true, ageEligibilityDeclared: true });
  assert.equal('gender' in submitted, false);
  assert.equal(submitted.accepted_terms, true);
  assert.equal(submitted.age_eligibility_declared, true);
  assert.equal(submitted.legal_version, registration.FAN_LEGAL_VERSION);
  assert.equal('enter_lottery' in submitted, false, 'gadget inclusion is decided by the server');
  assert.equal(state.isRegistered.value, true);
  assert.equal(state.isRegistrationOpen.value, true);
  assert.equal(state.activeSheet.value, '');
  assert.deepEqual(result, { ok: true, wallet: 24 });
});

test('login detects a pending account and requests completion of registration', async (t) => {
  const { state, scope } = fixture({
    fetchFanProfile: async () => ({ ok: true, data: { registered: false, registration_pending: true, user: { nickname: 'user_393331234567', organization_id: 7, accepted_terms: false, registration_pending: true }, guest_coins: 0 } }),
  });
  t.after(() => scope.stop());
  state.openRegistration();
  const result = await state.loginJourneyFan();
  assert.equal(result.code, 'REGISTRATION_INCOMPLETE');
  assert.equal(state.isRegistered.value, false);
  assert.equal(state.isRegistrationOpen.value, true);
});

test('guest wallet and avatar entries always open the profile invitation', (t) => {
  let walletReads = 0;
  let profileReads = 0;
  const { state, scope } = fixture({
    fetchFanWallet: async () => { walletReads += 1; return { ok: false }; },
    fetchFanProfile: async () => { profileReads += 1; return { ok: false }; },
  });
  t.after(() => scope.stop());
  state.setCoins(12);
  for (const [open, trigger] of [[() => state.openSheet('wallet'), 'wallet'], [() => state.openProfile(), 'profile_overlay'], [() => state.openSheet('profile'), 'profile_overlay']]) {
    state.isRegistrationOpen.value = false;
    open();
    assert.equal(state.isRegistrationOpen.value, true);
    assert.equal(state.registrationTrigger.value, trigger);
    assert.equal(state.activeSheet.value, '');
    assert.equal(state.totalCoins.value, 12);
  }
  assert.equal(walletReads, 0);
  assert.equal(profileReads, 0);
});

test('guest MVP confirmation invites a profile while registered fans keep their next goal', async (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  await state.castVote(player);
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.showVoteProfilePrompt.value, true);
  state.openRegistration('after_vote');
  assert.equal(state.registrationTrigger.value, 'after_vote');
  state.dismissRegistration();
  assert.equal(state.activeSheet.value, 'vote-result');
  assert.equal(state.isRegistrationOpen.value, false);
  state.isRegistered.value = true;
  assert.equal(state.showVoteProfilePrompt.value, false);
  state.isRegistered.value = false;
  state.celebrationKind.value = 'quiz';
  assert.equal(state.showVoteProfilePrompt.value, false);
});

test('guests can browse and preview the shop but every purchase requires a profile, even without enough coins', async (t) => {
  let purchases = 0;
  const item = { key: 'club_frame', title: 'Cornice club', kind: 'frame', cost: 20, owned: false };
  const { state, scope } = fixture({
    fetchFanWallet: async () => ({ ok: true, data: walletData({ catalog: [item] }) }),
    purchaseFanItem: async () => { purchases += 1; return { ok: false }; },
  });
  t.after(() => scope.stop());
  state.openSheet('spend');
  await flush();
  assert.equal(state.activeSheet.value, 'spend');
  assert.equal(state.isRegistrationOpen.value, false);
  state.previewCollectible(item);
  assert.equal(state.activeSheet.value, 'collectible');
  assert.equal(state.isCollectiblePreview.value, true);
  for (const balance of [0, 40]) {
    state.setCoins(balance);
    await state.redeem(item);
    assert.equal(state.isRegistrationOpen.value, true);
    assert.equal(state.registrationTrigger.value, 'spend_redeem');
    assert.equal(state.registrationRewardLabel.value, 'Cornice club');
    assert.equal(state.totalCoins.value, balance);
    assert.deepEqual(state.collection.value.items, []);
    state.dismissRegistration();
    assert.equal(state.activeSheet.value, 'collectible');
  }
  assert.equal(purchases, 0);
  state.openRegistration('spend_redeem', item.title);
  state.isRegistered.value = true;
  state.completeRegistration();
  assert.equal(state.activeSheet.value, 'spend');
  assert.equal(state.isRegistrationOpen.value, false);
  assert.equal(purchases, 0, 'authentication does not submit an automatic purchase');
});

test('after authentication wallet and avatar requests return to the requested panel', async (t) => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: { registered: true, wallet: 12, user: { nickname: 'CurvaFan' } } }) });
  t.after(() => scope.stop());
  for (const [trigger, destination] of [['wallet', 'wallet'], ['profile_overlay', 'profile'], ['after_vote', 'leaderboard'], ['leaderboard', 'leaderboard']]) {
    state.isRegistered.value = false;
    state.openRegistration(trigger);
    state.isRegistered.value = true;
    state.completeRegistration();
    await flush();
    assert.equal(state.activeSheet.value, destination);
    assert.equal(state.isRegistrationOpen.value, false);
  }
});

test('an expired shop session returns to registration without spending or losing the confirmed balance', async (t) => {
  const item = { key: 'club_frame', title: 'Cornice club', kind: 'frame', cost: 20, owned: false };
  const { state, scope } = fixture({ purchaseFanItem: async () => ({ ok: false, status: 401, code: 'PROFILE_REQUIRED' }) });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.applyWallet(walletData({ wallet: 40, points: 70, catalog: [item] }));
  state.activeSheet.value = 'spend';
  await state.redeem(item);
  assert.equal(state.isRegistered.value, false);
  assert.equal(state.isRegistrationOpen.value, true);
  assert.equal(state.registrationTrigger.value, 'spend_redeem');
  assert.equal(state.shopBusy.value, false);
  assert.equal(state.totalCoins.value, 40);
  assert.equal(state.participationPoints.value, 70);
  assert.deepEqual(state.collection.value.items, []);
});

test('session and saved vote gate interaction, while home_ready still waits for image decoding', async (t) => {
  let finishProfile;
  let finishImages;
  let imageUrls;
  const { state, scope, events } = fixture({
    fetchFanProfile: () => new Promise((resolve) => { finishProfile = resolve; }),
    apiClient: { get: async (path) => ({ data:
      path === '/organization-theme' ? { primary_color: '#123456', logo_url: '/club.png', name: 'Club', sport: 'Pallavolo' }
        : path === '/public/players' ? [{ id: 7, image_url: '/player.png' }]
          : path === '/sponsors' ? [{ id: 1, logo_data: '/sponsor.png' }] : {},
    }) },
  }, { assets: { preloadFanHomeImages: (urls) => {
    imageUrls = [...(imageUrls || []), ...urls];
    if (!finishImages) return new Promise((resolve) => { finishImages = resolve; });
  } } });
  t.after(() => scope.stop());
  const loading = state.bootstrap();
  await new Promise(setImmediate);
  assert.equal(state.isHomeLoading.value, true);
  assert.equal(imageUrls, undefined);
  finishProfile({ ok: true, data: { registered: true, wallet: 75 } });
  while (!finishImages) await new Promise(setImmediate);
  assert.equal(state.totalCoins.value, 75);
  assert.equal(state.isHomeLoading.value, false);
  for (const url of ['/club.png', '/player.png', '/sponsor.png']) assert.ok(imageUrls.includes(url));
  assert.ok(events.some(([name, value]) => name === 'brand-change' && value.colors.primary_color === '#123456'));
  finishImages();
  await loading;
  assert.equal(state.isHomeLoading.value, false);
  assert.equal(state.organizationSport.value, 'Pallavolo');
  assert.deepEqual(events.filter(([name]) => name === 'loading-change').at(-1), ['loading-change', false]);
});

test('collectible artwork uses the society sport even without volleyball games and resets on society changes', async t => {
  const nextTheme = deferred();
  const setup = fixture({ apiClient: { get: async (path, config) => ({ data: path === '/organization-theme'
    ? config.params.organization_slug === 'club' ? { sport: 'Pallavolo' } : await nextTheme.promise
    : {} }) } }, { props: { activeEvent: { is_active: true, available_minigames: ['quiz'] } } });
  const { state, props, scope } = setup;
  t.after(() => scope.stop());
  await flush();
  assert.equal(state.organizationSport.value, 'Pallavolo');
  props.organizationSlug = 'other-club';
  await Vue.nextTick();
  assert.equal(state.organizationSport.value, '');
  nextTheme.resolve({ sport: 'Pallacanestro' });
  await flush();
  assert.equal(state.organizationSport.value, 'Pallacanestro');
});

test('trying a frame shows the actual fan name without equipping or spending', (t) => {
  const item = { key: 'club_frame', title: 'Cornice della società', cost: 20, kind: 'frame', owned: false };
  const { state, scope, saves } = fixture();
  t.after(() => scope.stop());
  state.fanNickname.value = 'Luca';
  state.applyWallet(walletData({ wallet: 30, points: 50, catalog: [item] }));
  state.previewCollectible(item);
  assert.equal(state.activeSheet.value, 'collectible');
  assert.equal(state.isCollectiblePreview.value, true);
  assert.equal(state.selectedCollectible.value.kind, 'frame');
  assert.equal(state.profileNickname.value, 'Luca');
  assert.equal(state.equippedFrame.value, '');
  assert.equal(state.totalCoins.value, 30);
  assert.deepEqual(state.collection.value.items, []);
  assert.deepEqual(saves, []);
});

test('the collectible reveal waits for an owned item returned by the server', async (t) => {
  const response = deferred();
  const item = { key: 'match_card', title: 'Card ricordo', cost: 15, kind: 'match_card', owned: false };
  const actual = { ...item, event_id: 42, club_name: 'Società salvata', opponent: 'Avversaria salvata', event_date: '2026-10-16' };
  const { state, scope } = fixture({ purchaseFanItem: () => response.promise });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.applyWallet(walletData({ wallet: 30, points: 30, catalog: [item] }));
  state.activeSheet.value = 'spend';
  const buying = state.redeem(item);
  assert.equal(state.selectedCollectible.value, null);
  assert.equal(state.activeSheet.value, 'spend');
  response.resolve({ ok: true, data: walletData({ wallet: 15, points: 30, catalog: [{ ...item, owned: true }], collection: { items: [actual], badges: [], equipped_frame: '' } }) });
  await buying;
  assert.equal(state.activeSheet.value, 'collectible');
  assert.equal(state.isCollectiblePreview.value, false);
  assert.equal(state.isCollectibleNew.value, true);
  assert.equal(state.selectedCollectible.value.opponent, 'Avversaria salvata');
  assert.equal(state.totalCoins.value, 15);
  assert.equal(state.participationPoints.value, 30);
});

test('collection inspection only opens owned match metadata and resets on club changes', async (t) => {
  const memory = { key: 'match_card', kind: 'match_card', event_id: 42, opponent: 'Storica' };
  const { state, props, scope } = fixture();
  t.after(() => scope.stop());
  state.applyWallet(walletData({ collection: { items: [memory], badges: [], equipped_frame: '' } }));
  state.inspectCollectible({ ...memory, event_id: 999 });
  assert.equal(state.selectedCollectible.value, null);
  state.inspectCollectible(memory);
  assert.equal(state.selectedCollectible.value.opponent, 'Storica');
  assert.equal(state.collectibleOrigin.value, 'profile');
  props.organizationSlug = 'other';
  await state.bootstrap();
  assert.equal(state.selectedCollectible.value, null);
  assert.equal(state.isCollectibleNew.value, false);
  assert.equal(state.equippedFrame.value, '');
});

test('background collection restoration shows the equipped frame without replacing a confirmed game balance', async (t) => {
  const { state, scope } = fixture({ fetchFanWallet: async () => ({ ok: true, data: walletData({ wallet: 2, points: 45, collection: { items: [{ key: 'club_frame', kind: 'frame' }], badges: [], equipped_frame: 'club_frame' } }) }) });
  t.after(() => scope.stop());
  state.setCoins(18);
  await state.loadWallet({ collectionOnly: true });
  assert.equal(state.totalCoins.value, 18);
  assert.equal(state.equippedFrame.value, 'club_frame');
  assert.equal(state.participationPoints.value, 45);
  state.applyWallet(walletData({ collection: { equipped_frame: 'club_frame', items: [], badges: [] } }));
  assert.equal(state.equippedFrame.value, '', 'header and profile both require actual frame ownership');
});

test('the roster waits until the parent has resolved the active event', async (t) => {
  let playerRequests = 0;
  const { state, scope } = fixture({ apiClient: { get: async (path) => {
    if (path === '/public/players') playerRequests += 1;
    return { data: {} };
  } } }, { props: { initialDataReady: false } });
  t.after(() => scope.stop());
  await state.bootstrap();
  assert.equal(state.isHomeLoading.value, true);
  assert.equal(playerRequests, 0);
});

test('an earlier bootstrap cannot unlock a new event or restore the old wallet', async (t) => {
  const profiles = [deferred(), deferred()];
  let calls = 0;
  const { state, scope, props } = fixture({ fetchFanProfile: () => profiles[calls++].promise });
  t.after(() => scope.stop());
  const first = state.bootstrap();
  props.eventId = 43;
  const second = state.bootstrap();
  profiles[0].resolve({ ok: true, data: { registered: true, wallet: 250 } });
  await first;
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.isHomeLoading.value, true);
  profiles[1].resolve({ ok: true, data: { registered: false, guest_coins: 7 } });
  await second;
  assert.equal(state.isHomeLoading.value, false);
  assert.equal(state.totalCoins.value, 7);
});

test('confirmed vote leads to quiz and an earned first badge without duplicate credits', async (t) => {
  const { state, scope, saves } = fixture();
  t.after(() => scope.stop());
  await state.castVote(player);
  assert.equal(state.activeSheet.value, 'vote-result');
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.voteBonusCoins.value, 10);
  assert.equal(state.progress.value.remaining, 15);
  state.quizAvailable.value = true;
  state.openJourneyNext();
  assert.equal(state.activeGameId.value, 'quiz');
  await state.onGameClaim({ coins: 15 });
  assert.equal(state.totalCoins.value, 25);
  assert.equal(state.progress.value.unlocked, true);
  assert.equal(state.celebrationKind.value, 'quiz');
  state.openGame('quiz');
  await state.onGameClaim({ coins: 15 });
  await state.castVote(player);
  assert.equal(saves.length, 3);
  assert.equal(state.totalCoins.value, 40);
});

test('failed vote shows an error and grants nothing', async (t) => {
  const { state, scope, saves } = fixture({ vote: async () => ({ ok: false, message: 'Votazioni chiuse' }) });
  t.after(() => scope.stop());
  await state.castVote(player);
  assert.equal(state.hasVoted.value, false);
  assert.equal(state.voteError.value, 'Votazioni chiuse');
  assert.equal(state.progress.value.earned, 0);
  assert.equal(saves.length, 0);
  assert.notEqual(state.activeSheet.value, 'vote-result');
});

test('a closing earn sheet still covers the sponsor footer until its transform finishes', async (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.activeSheet.value = 'earn';
  await Vue.nextTick();

  const exit = deferred();
  const sheet = {
    classList: { contains: () => false },
    getAnimations: () => [{ transitionProperty: 'transform', finished: exit.promise }],
  };
  state.phoneEl.value = { querySelector: selector => selector === '.sheet.open' ? sheet : null };
  state.activeSheet.value = '';
  await flush();
  assert.equal(state.leavingSheets.value.has('earn'), true);
  exit.resolve();
  await flush();
  assert.equal(state.leavingSheets.value.size, 0);
});

test('wallet motion ignores hydration and unchanged balances, then follows the latest confirmed delta', async (t) => {
  const { state, scope } = fixture({}, { props: { presentationReady: true } });
  t.after(() => scope.stop());
  state.setCoins(85);
  state.isHomeLoading.value = false;
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, '');

  state.setCoins(95);
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, 'is-credit');
  state.setCoins(70);
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, 'is-debit');
  state.walletMotion.value = ''; // animationend
  state.setCoins(70);
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, '');
});

test('reduced motion consumes confirmed wallet changes without queuing a later accent', async (t) => {
  const { state, scope, window } = fixture({}, { props: { presentationReady: true } });
  t.after(() => scope.stop());
  window.matchMedia = () => ({ matches: true });
  state.isHomeLoading.value = false;
  await Vue.nextTick();
  state.setCoins(95);
  await Vue.nextTick();
  assert.equal(state.totalCoins.value, 95);
  assert.equal(state.walletMotion.value, '');

  window.matchMedia = () => ({ matches: false });
  state.setCoins(90);
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, 'is-debit');
});

test('wallet motion waits for the inline landing and yields to existing coin celebrations', async (t) => {
  const { state, scope } = fixture({}, { props: { presentationReady: true } });
  t.after(() => scope.stop());
  state.isHomeLoading.value = false;
  await Vue.nextTick();
  state.homeVoteFlight.value = { source: null };
  state.setCoins(10);
  await Vue.nextTick();
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.walletMotion.value, '');
  state.homeVoteFlight.value = null;
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, 'is-credit');

  state.walletPulse.value = true;
  state.setCoins(25);
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, '');
  state.walletPulse.value = false;
  await Vue.nextTick();
  assert.equal(state.walletMotion.value, '');
});

test('inline MVP confirms explicitly, keeps retryable selection and shows only confirmed coins', async (t) => {
  const result = deferred();
  const reward = deferred();
  const requests = [];
  const setup = fixture({
    vote: async (request) => {
      requests.push(request);
      return requests.length === 1 ? { ok: false, message: 'Riprova tra poco' } : result.promise;
    },
    claimFanJourneyReward: () => reward.promise,
  });
  const { state, scope } = setup;
  t.after(() => scope.stop());
  state.rawPlayers.value = [{ id: 7, first_name: 'Mario', last_name: 'Rossi', jersey_number: 7, role: 'Palleggiatore' }];
  const source = { left: 90, top: 160, width: 125, height: 170 };
  state.isHomeLoading.value = false;
  state.homeMvpCarousel.value = { getPlayerCardRect(id) { assert.equal(id, 7); return source; } };
  assert.match(await renderHome(setup), /data-test="mvp-carousel"/);
  assert.equal(state.canConfirmHomeVote.value, false);
  state.selectHomeMvp(state.homeMvpPlayers.value[0]);
  assert.equal(requests.length, 0);
  assert.equal(state.canConfirmHomeVote.value, true);
  state.confirmHomeVote(8);
  assert.equal(requests.length, 0);
  await state.confirmHomeVote(7);
  assert.equal(state.voteError.value, 'Riprova tra poco');
  assert.equal(state.homeVoteFlight.value, null);
  assert.equal(state.canConfirmHomeVote.value, true);
  assert.equal(state.homeVoteReward.value, 0);

  const voting = state.confirmHomeVote(7);
  state.confirmHomeVote(7);
  assert.equal(requests.length, 2);
  assert.equal(state.isVoting.value, true);
  assert.equal(state.homeVoteFlight.value, null);
  result.resolve({ ok: true });
  await flush();
  const html = await renderHome(setup);
  assert.match(html, /Hai votato il tuo MVP!.*Mario Rossi/s);
  assert.match(html, /is-vote-next/);
  assert.match(html, /class="[^"]*is-in-flight[^"]*"[^>]*><span data-test="player-card"/);
  assert.deepEqual(state.homeVoteFlight.value.source, source);
  assert.doesNotMatch(html, /data-test="mvp-carousel"/);
  assert.equal(state.activeSheet.value, '');
  assert.equal(state.homeVoteReward.value, 0);
  assert.equal(state.isRegistrationOpen.value, false);
  let focused = false;
  state.homeMvpTitle.value = { focus() { focused = true; } };
  state.finishHomeVoteFlight();
  await Vue.nextTick();
  assert.equal(focused, true);
  assert.equal(state.homeVoteFlight.value, null);
  assert.equal(state.isRegistrationOpen.value, true, 'open the prompt as soon as the card lands, even while the bonus is pending');
  assert.equal(state.registrationTrigger.value, 'after_vote');
  reward.resolve({ ok: true, data: { wallet: 10, reward_amount: 10, coins_earned: 10 } });
  await voting;
  assert.equal(state.homeVoteReward.value, 10);
  assert.equal(state.totalCoins.value, 10);
});

test('the full-screen confirmation returns a signed-in fan to their vote without opening registration', async (t) => {
  const { state, scope } = fixture({
    fetchFanProfile: async () => ({ ok: true, data: { registered: true, user: { nickname: 'Fan' }, wallet: 0 } }),
  });
  t.after(() => scope.stop());
  await state.loadFanProfile();
  state.isHomeLoading.value = false;
  await state.castVote(player, { inline: true });
  assert.ok(state.homeVoteFlight.value);
  state.finishHomeVoteFlight();
  await Vue.nextTick();
  assert.equal(state.isRegistrationOpen.value, false);
  assert.equal(state.showHomeVoteReceipt.value, true);
});

test('a saved MVP opens in compact mode, can be edited explicitly and stays compact when voting closes', async (t) => {
  const setup = fixture({ fetchVoteStatus: async () => ({ ok: true, hasVoted: true, playerId: 7 }) });
  const { state, props, scope } = setup;
  t.after(() => scope.stop());
  state.rawPlayers.value = [{ id: 7, last_name: 'Rossi' }, { id: 8, last_name: 'Bianchi' }];
  await state.loadVoteStatus();
  assert.match(await renderHome(setup), /Hai votato il tuo MVP!.*Rossi/s);
  state.editHomeVote();
  assert.match(await renderHome(setup), /data-test="mvp-carousel"/);
  state.selectHomeMvp(state.homeMvpPlayers.value[0]);
  assert.equal(state.canConfirmHomeVote.value, false);
  state.selectHomeMvp(state.homeMvpPlayers.value[1]);
  assert.equal(state.canConfirmHomeVote.value, true);
  props.activeEvent = { is_active: true, votes_closed: true };
  await Vue.nextTick();
  assert.equal(state.canConfirmHomeVote.value, false);
  assert.match(await renderHome(setup), /Hai votato il tuo MVP!.*Rossi.*Riepilogo/s);
});

test('home voting differentiates empty roster, network errors, scheduled and unavailable matches', async (t) => {
  const setup = fixture({ fetchVoteStatus: async () => ({ ok: false }) });
  const { state, props, scope } = setup;
  t.after(() => scope.stop());
  assert.match(await renderHome(setup), /Nessun giocatore disponibile/);
  await state.loadVoteStatus();
  assert.match(await renderHome(setup), /Impossibile verificare il tuo voto/);
  props.activeEvent = { is_active: false, start_datetime: '2099-12-31T18:00:00Z' };
  assert.match(await renderHome(setup), /Partita programmata/);
  props.activeEvent = { is_active: false };
  assert.match(await renderHome(setup), /Votazioni non aperte/);
  props.eventId = 0;
  assert.match(await renderHome(setup), /Nessuna partita/);
});

test('a selected MVP stays pending until the vote is confirmed and blocks double taps', async (t) => {
  const answer = deferred();
  let requests = 0;
  const { state, scope } = fixture({ vote: () => { requests += 1; return answer.promise; } });
  t.after(() => scope.stop());
  state.openSheet('mvp');
  const voting = state.castVote(player);
  assert.equal(state.pendingVotePlayerId.value, player.id);
  assert.equal(state.isVoting.value, true);
  assert.equal(state.hasVoted.value, false);
  assert.equal(state.voteRevealRevision.value, 0);
  assert.equal(state.totalCoins.value, 0);
  await state.castVote({ ...player, id: 8 });
  assert.equal(requests, 1);
  answer.resolve({ ok: false, message: 'Connessione interrotta' });
  await voting;
  assert.equal(state.pendingVotePlayerId.value, null);
  assert.equal(state.isVoting.value, false);
  assert.equal(state.activeSheet.value, 'mvp');
  assert.equal(state.voteRevealRevision.value, 0);
  assert.equal(state.voteError.value, 'Connessione interrotta');
});

test('the reveal starts after vote confirmation and the gold flight waits for actual credit', async (t) => {
  const receipt = deferred();
  const { state, scope, window } = fixture({ claimFanJourneyReward: () => receipt.promise });
  t.after(() => scope.stop());
  state.openSheet('mvp');
  state.voteBonusEl.value = { getBoundingClientRect: () => ({ left: 160, top: 400, width: 16, height: 16 }) };
  state.voteResultEl.value = { getBoundingClientRect: () => ({ left: 20, top: 150, width: 300, height: 400 }) };
  state.walletEl.value = { getBoundingClientRect: () => ({ left: 240, top: 20, width: 60, height: 30 }) };
  const voting = state.castVote(player);
  await flush();
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.activeSheet.value, 'vote-result');
  assert.equal(state.voteRevealRevision.value, 1);
  assert.equal(state.isVoteRevealRunning.value, true);
  assert.equal(state.isSavingCoins.value, true);
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.voteBonusCoins.value, 0);
  assert.deepEqual(state.coinFlights.value, []);
  receipt.resolve({ ok: true, data: { wallet: 10, coins_earned: 10, reward_amount: 10 } });
  await voting;
  assert.equal(state.totalCoins.value, 10, 'the real balance does not wait for decorative effects');
  assert.equal(state.voteBonusCoins.value, 10);
  assert.deepEqual(state.coinFlights.value, []);
  for (const [id, callback] of [...window.timers]) { window.timers.delete(id); callback(); }
  await flush();
  assert.equal(state.isVoteRevealRunning.value, false);
  assert.equal(state.coinFlights.value.length, 6);
  assert.equal(state.coinFlights.value[0].top, '408px', 'coins start at the actual bonus, after the sheet has opened');
  assert.equal(state.walletPulse.value, true);
  state.closeSheets();
  assert.deepEqual(state.coinFlights.value, []);
  assert.equal(state.walletPulse.value, false);
  assert.equal(window.timers.size, 0);
});

test('closing a pending vote keeps the result saved without reopening the panel', async (t) => {
  const answer = deferred();
  const { state, scope, window } = fixture({ vote: () => answer.promise });
  t.after(() => scope.stop());
  state.openSheet('mvp');
  const voting = state.castVote(player);
  state.closeSheets();
  answer.resolve({ ok: true });
  await voting;
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.activeSheet.value, '');
  assert.equal(state.voteRevealRevision.value, 0);
  assert.equal(window.timers.size, 0);
});

test('changing MVP replays the confirmation without granting or animating another bonus', async (t) => {
  const { state, scope, saves, window } = fixture();
  t.after(() => scope.stop());
  await state.castVote(player);
  state.openSheet('mvp');
  const anotherPlayer = { ...player, id: 8, name: 'Bianchi' };
  await state.castVote(anotherPlayer);
  assert.equal(state.votedPlayerId.value, 8);
  assert.equal(state.voteRevealRevision.value, 2);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.voteBonusCoins.value, 0);
  assert.equal(saves.length, 1);
  for (const [id, callback] of [...window.timers]) { window.timers.delete(id); callback(); }
  await flush();
  assert.deepEqual(state.coinFlights.value, []);
  assert.equal(state.walletPulse.value, false);
});

test('reduced motion keeps the confirmation immediate without animated coins or timers', async (t) => {
  const { state, scope, window } = fixture();
  t.after(() => scope.stop());
  window.matchMedia = () => ({ matches: true });
  await state.castVote(player);
  assert.equal(state.activeSheet.value, 'vote-result');
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.voteBonusCoins.value, 10);
  assert.equal(state.isVoteRevealRunning.value, false);
  assert.equal(state.walletPulse.value, false);
  assert.equal(window.timers.size, 0);

  state.closeSheets();
  state.isHomeLoading.value = false;
  await state.castVote({ ...player, id: 8 }, { inline: true });
  assert.equal(state.votedPlayerId.value, 8);
  assert.equal(state.showHomeVoteReceipt.value, true);
  assert.equal(state.homeVoteFlight.value, null);
  assert.equal(state.isRegistrationOpen.value, true);
});

test('an old club vote cannot reveal a card or clear a newer pending selection', async (t) => {
  const oldAnswer = deferred();
  const newAnswer = deferred();
  const { state, scope, props } = fixture({ vote: ({ playerId }) => playerId === 7 ? oldAnswer.promise : newAnswer.promise });
  t.after(() => scope.stop());
  await state.bootstrap();
  state.openSheet('mvp');
  const oldVoting = state.castVote(player);
  props.organizationSlug = 'another-club';
  await state.bootstrap();
  state.openSheet('mvp');
  const newVoting = state.castVote({ ...player, id: 8 });
  oldAnswer.resolve({ ok: true });
  await oldVoting;
  assert.equal(state.isVoting.value, true);
  assert.equal(state.pendingVotePlayerId.value, 8);
  assert.equal(state.hasVoted.value, false);
  assert.equal(state.voteRevealRevision.value, 0);
  newAnswer.resolve({ ok: true });
  await newVoting;
  assert.equal(state.votedPlayerId.value, 8);
  assert.equal(state.isVoting.value, false);
  assert.equal(state.pendingVotePlayerId.value, null);
});

test('a delayed bonus cannot reenter the same club after navigating away and back', async (t) => {
  const receipt = deferred();
  const { state, scope, props } = fixture({ claimFanJourneyReward: () => receipt.promise });
  t.after(() => scope.stop());
  await state.bootstrap();
  const voting = state.castVote(player);
  await flush();
  assert.equal(state.isSavingCoins.value, true);
  props.organizationSlug = 'another-club';
  await state.bootstrap();
  props.organizationSlug = 'club';
  await state.bootstrap();
  receipt.resolve({ ok: true, data: { wallet: 10, coins_earned: 10, reward_amount: 10 } });
  await voting;
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.voteBonusCoins.value, 0);
  assert.equal(state.isSavingCoins.value, false);
  assert.equal(state.activeSheet.value, '');
});

test('unmount cancels an active reveal and queued coin effects', async (t) => {
  let dispose;
  const { state, scope, window } = fixture({}, { vue: { ...testVue, onBeforeUnmount: (callback) => { dispose = callback; } } });
  t.after(() => scope.stop());
  await state.castVote(player);
  assert.equal(state.isVoteRevealRunning.value, true);
  assert.equal(window.timers.size, 1);
  dispose();
  await flush();
  assert.equal(state.isVoteRevealRunning.value, false);
  assert.deepEqual(state.coinFlights.value, []);
  assert.equal(state.walletPulse.value, false);
  assert.equal(window.timers.size, 0);
});

test('unmount ignores an unconfirmed vote response', async (t) => {
  const answer = deferred();
  let dispose;
  const { state, scope, window } = fixture({ vote: () => answer.promise }, { vue: { ...testVue, onBeforeUnmount: (callback) => { dispose = callback; } } });
  t.after(() => scope.stop());
  state.openSheet('mvp');
  const voting = state.castVote(player);
  dispose();
  answer.resolve({ ok: true });
  await voting;
  assert.equal(state.hasVoted.value, false);
  assert.equal(state.voteRevealRevision.value, 0);
  assert.equal(window.timers.size, 0);
});

test('playing after the MVP vote advances the home progress bar and unlocks the badge', async (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  await state.castVote(player);
  state.openGame('reaction');
  await state.onGameClaim({ coins: 10 });
  assert.equal(state.totalCoins.value, 20);
  assert.equal(state.progress.value.current, 20);
  assert.equal(state.progress.value.remaining, 5);
  assert.equal(state.progress.value.percent, 80);
  state.openGame('memory-flash');
  await state.onGameClaim({ coins: 8 });
  assert.equal(state.totalCoins.value, 28);
  assert.equal(state.progress.value.current, 25);
  assert.equal(state.progress.value.unlocked, true);
});

test('game earnings unlock the badge and buying a frame preserves points and the achievement', async (t) => {
  const item = { key: 'club_frame', title: 'Cornice club', cost: 20, kind: 'frame', owned: false };
  const { state, scope } = fixture({ purchaseFanItem: async () => ({ ok: true, data: walletData({
    wallet: 10, points: 30, catalog: [{ ...item, owned: true }],
    collection: { equipped_frame: '', items: [{ ...item, owned: true }], badges: [], matches_followed: 1 },
  }) }) });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  for (const [game, coins] of [['reaction', 10], ['sponsor-rush', 12], ['memory-flash', 8]]) {
    state.openGame(game);
    await state.onGameClaim({ coins });
  }
  assert.equal(state.hasVoted.value, false);
  assert.equal(state.progress.value.earned, 30);
  assert.equal(state.progress.value.unlocked, true);
  state.applyWallet(walletData({ wallet: 30, points: 30, catalog: [item] }));
  await state.redeem(item);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.participationPoints.value, 30);
  assert.equal(state.collection.value.items[0].key, 'club_frame');
  assert.equal(state.progress.value.current, 25);
  assert.equal(state.progress.value.unlocked, true);
});

test('game earnings advance progress only after saving succeeds, including a retry', async (t) => {
  let attempts = 0;
  const { state, scope } = fixture({ claimFanJourneyReward: async (_, key) => key === 'vote'
    ? { ok: true, data: { wallet: 10, coins_earned: 10, reward_amount: 10 } }
    : ++attempts === 1 ? { ok: false } : { ok: true, data: { wallet: 20, coins_earned: 10, reward_amount: 10 } } });
  t.after(() => scope.stop());
  await state.castVote(player);
  state.openGame('reaction');
  await state.onGameClaim({ coins: 10 });
  assert.equal(state.progress.value.current, 10);
  assert.equal(state.totalCoins.value, 10);
  assert.ok(state.coinError.value);
  await state.onGameClaim(state.pendingGameClaim.value);
  assert.equal(state.progress.value.current, 20);
  assert.equal(state.totalCoins.value, 20);
});

test('every confirmed basketball basket updates wallet and badge progress across repeated games', (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.openGame('basketball');
  state.onBasketballCredit({ event_id: 42, wallet: 1, basketball_earned: 1, coins_earned: 1 });
  assert.equal(state.progress.value.current, 1);
  assert.equal(state.activeGameId.value, 'basketball');
  assert.ok(state.doneKeys.value.includes('basketball'));
  state.closeGame();
  state.openGame('basketball');
  state.onBasketballCredit({ event_id: 42, wallet: 2, basketball_earned: 2, coins_earned: 1 });
  assert.equal(state.totalCoins.value, 2);
  assert.equal(state.progress.value.current, 2);
  state.onBasketballCredit({ event_id: 42, wallet: 2, basketball_earned: 2, coins_earned: 0 });
  assert.equal(state.progress.value.current, 2);
  state.onBasketballCredit({ event_id: 42, wallet: 25, basketball_earned: 25, coins_earned: 1 });
  assert.equal(state.progress.value.unlocked, true);
  const mission = state.earnMissions.value.find((item) => item.key === 'basketball');
  assert.equal(mission.repeatable, true);
  state.doneKeys.value = state.earnMissions.value.map((item) => item.key);
  assert.equal(state.featuredMission.value.key, 'reaction');
});

test('basketball receipts for another event or invalid balances do not change the home', (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.onBasketballCredit({ event_id: 43, wallet: 100, basketball_earned: 100, coins_earned: 1 });
  state.onBasketballCredit({ event_id: 42, wallet: -1, basketball_earned: 1, coins_earned: 1 });
  state.onBasketballCredit({ event_id: 42, wallet: 1, basketball_earned: NaN, coins_earned: 1 });
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.progress.value.current, 0);
});

test('wall sponsors include hidden assignments for the current society, game and side', async (t) => {
  const oldCatalog = deferred();
  const oldTheme = deferred();
  const { state, props, scope } = fixture({
    apiClient: { get: async (path, config) => {
      if (path === '/organization-theme') {
        if (config.params.organization_slug === 'club') return oldTheme.promise;
        return { data: { game_wall_sponsors: { basketball_left: 99, basketball_right: 21, playmaker_left: 21 } } };
      }
      if (path !== '/sponsors') return { data: {} };
      if (config.headers['X-Organization-Slug'] === 'club') return oldCatalog.promise;
      assert.equal(config.params.include_placements, 1);
      return { data: [{ id: 21, logo_data: '/partner.png', organization_id: 7, creative_id: 9, is_active: false }] };
    } },
  }, {
    props: { initialDataReady: false },
  });
  t.after(() => scope.stop());
  const signal = new AbortController().signal;
  const oldRequest = state.loadSponsors(signal);
  props.organizationSlug = 'other-club';
  await Vue.nextTick();
  await state.organizationThemeRequest;
  await state.loadSponsors(signal);
  state.activeGameId.value = 'basketball';
  assert.equal(state.wallSponsors.value.left, undefined);
  const { sponsorId, creativeId, organizationId, imageUrl } = state.wallSponsors.value.right;
  assert.deepEqual({ sponsorId, creativeId, organizationId, imageUrl }, {
    sponsorId: 21, creativeId: 9, organizationId: 7, imageUrl: '/partner.png',
  });
  assert.deepEqual(state.sponsors.value, []);
  oldCatalog.resolve({ data: [{ id: 21, logo_data: '/wrong-club.png', organization_id: 6 }] });
  oldTheme.resolve({ data: { game_wall_sponsors: { playmaker_right: 21 } } });
  await oldRequest;
  state.activeGameId.value = 'playmaker';
  assert.equal(state.wallSponsors.value.left.imageUrl, '/partner.png');
  assert.equal(state.wallSponsors.value.right, undefined);
});

test('post-vote placements can show hidden sponsors without listing them on the home screen', async (t) => {
  const { state, props, scope } = fixture({
    apiClient: { get: async (path, config) => {
      if (path === '/organization-theme') {
        const assignments = {
          club: { post_vote_left: 12, post_vote_right: 34 },
          'other-club': { post_vote_right: 12 },
        };
        return { data: { post_vote_sponsors: assignments[config.params.organization_slug] } };
      }
      if (path !== '/sponsors') return { data: {} };
      const data = config.headers['X-Organization-Slug'] === 'club'
        ? [{ id: 34, logo_data: '/right.png', is_active: false }, { id: 12, logo_data: '/left.png', is_active: true }]
        : [{ id: 12, logo_data: '/other.png' }];
      return { data };
    } },
  });
  t.after(() => scope.stop());
  const signal = new AbortController().signal;
  const placements = () => state.postVoteSponsors.value.map(({ placement, sponsor }) => [placement, sponsor.imageUrl]);

  await Promise.all([state.organizationThemeRequest, state.loadSponsors(signal)]);
  assert.deepEqual(placements(), [['post_vote_left', '/left.png'], ['post_vote_right', '/right.png']]);
  assert.deepEqual(state.sponsors.value.map(({ sponsorId }) => sponsorId), [12]);
  props.organizationSlug = 'other-club';
  assert.deepEqual(placements(), []);
  await Vue.nextTick();
  await Promise.all([state.organizationThemeRequest, state.loadSponsors(signal)]);
  assert.deepEqual(placements(), [['post_vote_right', '/other.png']]);
  props.organizationSlug = 'unassigned';
  await Vue.nextTick();
  await Promise.all([state.organizationThemeRequest, state.loadSponsors(signal)]);
  assert.deepEqual(placements(), []);
});

test('Playmaker is repeatable and every server-confirmed assist advances wallet and the first goal', (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  const mission = state.earnMissions.value.find((item) => item.key === 'playmaker');
  assert.equal(mission.repeatable, true);
  assert.equal(mission.rewardUnit, 'assist');
  state.onMission(mission);
  assert.equal(state.activeGameId.value, 'playmaker');
  state.onPlaymakerCredit({ event_id: 42, wallet: 1, playmaker_earned: 1, coins_earned: 1 });
  state.onPlaymakerCredit({ event_id: 42, wallet: 2, playmaker_earned: 2, coins_earned: 1 });
  state.onPlaymakerCredit({ event_id: 42, wallet: 2, playmaker_earned: 2, coins_earned: 0 });
  assert.equal(state.totalCoins.value, 2);
  assert.equal(state.progress.value.earned, 2);
  assert.ok(state.doneKeys.value.includes('playmaker'));
  state.closeGame(); state.openGame('playmaker');
  state.onPlaymakerCredit({ event_id: 42, wallet: 25, playmaker_earned: 25, coins_earned: 1 });
  assert.equal(state.progress.value.unlocked, true);
  assert.equal(state.activeGameId.value, 'playmaker');
});

test('Playmaker rejects stale receipts and preserves confirmed progress when an older profile arrives', async (t) => {
  let finish;
  const { state, scope } = fixture({ fetchFanProfile: () => new Promise((resolve) => { finish = resolve; }) });
  t.after(() => scope.stop());
  state.onPlaymakerCredit({ event_id: 43, wallet: 100, playmaker_earned: 100 });
  state.onPlaymakerCredit({ event_id: 42, wallet: -1, playmaker_earned: 10 });
  assert.equal(state.totalCoins.value, 0);
  const loading = state.loadFanProfile();
  state.onPlaymakerCredit({ event_id: 42, wallet: 25, playmaker_earned: 25, coins_earned: 1 });
  finish({ ok: true, data: { registered: false, guest_coins: 1, journey_rewards: { playmaker: 1 } } });
  await loading;
  assert.equal(state.totalCoins.value, 25);
  assert.equal(state.progress.value.current, 25);
});

test('Playmaker saved progress restores independently from wallet spending and closes after saving', async (t) => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: {
    registered: true, wallet: 3, journey_rewards: { basketball: 10, playmaker: 15 },
  } }) });
  t.after(() => scope.stop());
  await state.loadFanProfile();
  assert.equal(state.progress.value.unlocked, true);
  assert.equal(state.totalCoins.value, 3);
  state.openGame('playmaker');
  state.isPlaymakerSaving.value = true; state.closeGame();
  assert.equal(state.activeGameId.value, 'playmaker');
  state.isPlaymakerSaving.value = false; state.closeGame();
  assert.equal(state.activeGameId.value, null);
  assert.equal(state.activeSheet.value, 'earn');
});

test('Crossover Rush is repeatable and confirmed duels update wallet and badge once', (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  const mission = state.earnMissions.value.find((item) => item.key === 'crossover');
  assert.equal(mission.repeatable, true);
  assert.equal(mission.rewardUnit, 'duello vinto');
  state.onMission(mission);
  assert.equal(state.activeGameId.value, 'crossover');
  state.onCrossoverCredit({ event_id: 42, wallet: 1, crossover_earned: 1, coins_earned: 1 });
  state.onCrossoverCredit({ event_id: 42, wallet: 1, crossover_earned: 1, coins_earned: 0 });
  assert.equal(state.progress.value.earned, 1);
  assert.equal(state.totalCoins.value, 1);
  state.closeGame(); state.openGame('crossover');
  state.onCrossoverCredit({ event_id: 42, wallet: 25, crossover_earned: 25, coins_earned: 1 });
  assert.equal(state.progress.value.unlocked, true);
  assert.ok(state.doneKeys.value.includes('crossover'));
});

test('Crossover ignores stale receipts and restores combined progress while saving blocks closing', async (t) => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: {
    registered: true, wallet: 2, journey_rewards: { basketball: 10, playmaker: 10, crossover: 5 },
  } }) });
  t.after(() => scope.stop());
  await state.loadFanProfile();
  state.onCrossoverCredit({ event_id: 43, wallet: 900, crossover_earned: 900 });
  state.onCrossoverCredit({ event_id: 42, wallet: -1, crossover_earned: 2 });
  assert.equal(state.totalCoins.value, 2);
  assert.equal(state.progress.value.earned, 25);
  state.openGame('crossover'); state.isCrossoverSaving.value = true; state.closeGame();
  assert.equal(state.activeGameId.value, 'crossover');
  state.isCrossoverSaving.value = false; state.closeGame();
  assert.equal(state.activeSheet.value, 'earn');
});

test('basketball progress is restored from the profile and saving finishes before closing the game', async (t) => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: {
    registered: true, wallet: 4, journey_rewards: { basketball: 28 },
  } }) });
  t.after(() => scope.stop());
  await state.loadFanProfile();
  assert.equal(state.totalCoins.value, 4);
  assert.equal(state.progress.value.unlocked, true);
  state.openGame('basketball');
  state.isBasketballSaving.value = true;
  state.closeGame();
  assert.equal(state.activeGameId.value, 'basketball');
  state.isBasketballSaving.value = false;
  state.closeGame();
  assert.equal(state.activeGameId.value, null);
  assert.equal(state.activeSheet.value, 'earn');
});

test('a delayed profile response cannot roll back basketball progress or wallet after a made basket', async (t) => {
  let finish;
  const { state, scope } = fixture({ fetchFanProfile: () => new Promise((resolve) => { finish = resolve; }) });
  t.after(() => scope.stop());
  const loading = state.loadFanProfile();
  state.onBasketballCredit({ event_id: 42, wallet: 25, basketball_earned: 25, coins_earned: 1 });
  finish({ ok: true, data: { registered: false, guest_coins: 1, journey_rewards: { basketball: 1 } } });
  await loading;
  assert.equal(state.totalCoins.value, 25);
  assert.equal(state.progress.value.current, 25);
  assert.equal(state.progress.value.unlocked, true);
});

test('wallet failure preserves the vote and retries the same bonus without inventing coins', async (t) => {
  const requested = [];
  const setup = fixture({ claimFanJourneyReward: async (_, key) => {
    const coins = key === 'vote' ? 10 : 15;
    requested.push(coins);
    return requested.length === 1 ? { ok: false } : { ok: true, data: { wallet: coins, coins_earned: coins, reward_amount: coins } };
  } });
  const { state, scope } = setup;
  t.after(() => scope.stop());
  await state.castVote(player);
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.voteBonusCoins.value, 0);
  assert.equal(state.journey.value.pendingVoteBonus, true);
  const mvpCard = (await renderHome(setup)).match(/<section[^>]*aria-labelledby="home-mvp-title".*?<\/section>/s)?.[0];
  assert.match(mvpCard ?? '', /Riprova a salvare il bonus voto<\/button>/);
  await state.retryVoteBonus();
  await state.retryVoteBonus();
  assert.deepEqual(requested, [10, 10]);
  assert.equal(state.progress.value.earned, 10);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.journey.value.pendingVoteBonus, false);
  assert.doesNotMatch(await renderHome(setup), /Riprova a salvare il bonus voto/);
});

test('a wallet response for an old match cannot update the new match', async (t) => {
  let finish;
  const { state, scope, props } = fixture({ claimFanJourneyReward: () => new Promise((resolve) => { finish = resolve; }) });
  t.after(() => scope.stop());
  const action = state.castVote(player);
  while (!finish) await new Promise(setImmediate);
  props.eventId = 43;
  finish({ ok: true, data: { wallet: 10 } });
  await action;
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.progress.value.earned, 0);
});

test('completed badge survives reload and does not carry over to another match', (t) => {
  const { state, scope, props, window } = fixture();
  t.after(() => scope.stop());
  window.localStorage.setItem(journey.journeyStorageKey('club', 42), JSON.stringify({ rewards: { vote: 10, quiz: 15 } }));
  state.loadJourney();
  assert.equal(state.progress.value.unlocked, true);
  props.eventId = 43;
  state.loadJourney();
  assert.equal(state.progress.value.earned, 0);
});

test('an old match vote status cannot mark the next match as already voted', async (t) => {
  let finish;
  const { state, scope, props } = fixture({ fetchVoteStatus: () => new Promise((resolve) => { finish = resolve; }) });
  t.after(() => scope.stop());
  const action = state.loadVoteStatus();
  props.eventId = 43;
  finish({ ok: true, hasVoted: true, playerId: 7 });
  await action;
  assert.equal(state.hasVoted.value, false);
});

test('the saved MVP restores the complete player card from the roster after a reload', async (t) => {
  const { state, scope } = fixture({
    fetchVoteStatus: async () => ({ ok: true, hasVoted: true, playerId: 7 }),
    apiClient: { get: async (path) => ({ data: path === '/public/players'
      ? [{ id: 7, first_name: 'Mario', last_name: 'Rossi', jersey_number: 0, role: 'Guardia', image_url: '/rossi.png', is_called_up: true }]
      : {} }) },
  });
  t.after(() => scope.stop());
  await state.loadPlayers();
  await state.loadVoteStatus();
  assert.equal(state.votedPlayerCard.value.fullName, 'Mario Rossi');
  assert.equal(state.votedPlayerCard.value.number, '0');
  assert.equal(state.votedPlayerCard.value.subtitle, 'Guardia');
  assert.equal(state.displayVotedImage.value, '/rossi.png');
  assert.equal(state.displayVotedName.value, 'M. Rossi');
  await state.castVote(state.players.value[0]);
  assert.equal(state.votedPlayerCard.value.fullName, 'Mario Rossi');
  assert.equal(state.votedPlayerCard.value.subtitle, 'Guardia');
});

test('the player card keeps the restored parent details when the roster is unavailable', (t) => {
  const { state, scope } = fixture({}, { props: {
    votedPlayerName: 'A. Bianchi', votedPlayerLastName: 'Bianchi',
    votedPlayerNumber: 12, votedPlayerImageUrl: '/bianchi.png',
  } });
  t.after(() => scope.stop());
  assert.equal(state.votedPlayerCard.value.name, 'A. Bianchi');
  assert.equal(state.votedPlayerCard.value.number, 12);
  assert.equal(state.votedPlayerCard.value.image, '/bianchi.png');
  assert.equal(state.votedPlayerCard.value.badge, 'AB');
});

test('final MVP cards include every tied winner and stay hidden until the match is concluded', (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.rawPlayers.value = [{ id: 7, first_name: 'Mario', last_name: 'Rossi', jersey_number: 7, image_url: '/roster.png' }];
  state.liveEvent.value = { event_id: 42, is_concluded: false, mvp: [
    { player_id: 7, first_name: 'Mario', last_name: 'Rossi', image_url: '/winner.png', votes: 18 },
    { player_id: 8, first_name: 'Anna', last_name: 'Bianchi', image_url: '/bianchi.png', votes: 18 },
  ] };
  assert.equal(state.finalMvpPlayers.value.length, 0);
  state.liveEvent.value.is_concluded = true;
  assert.equal(state.finalMvpPlayers.value.length, 2);
  assert.equal(state.finalMvpPlayers.value[0].image, '/winner.png');
  assert.equal(state.finalMvpPlayers.value[0].number, '7');
  assert.equal(state.finalMvpPlayers.value[1].name, 'A. Bianchi');
  assert.equal(state.finalMvpPlayers.value[1].subtitle, '18 voti');
});

test('a saved vote with a lost response recovers its bonus from the server status', async (t) => {
  const { state, scope, saves } = fixture({ fetchVoteStatus: async () => ({ ok: true, hasVoted: true, playerId: 7 }) });
  t.after(() => scope.stop());
  await state.loadVoteStatus();
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.progress.value.current, 10);
  await state.loadVoteStatus();
  assert.equal(saves.length, 1);
});

test('featured mission follows quiz availability and completed activities', (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.quizAvailable.value = true;
  assert.equal(state.featuredMission.value.key, 'quiz');
  state.doneKeys.value = ['quiz'];
  assert.equal(state.featuredMission.value.key, 'reaction');
  state.liveEvent.value = { event_id: 42, is_active: true, is_concluded: true };
  assert.equal(state.featuredMission.value, null);
  assert.equal(state.canVote.value, false);
  assert.equal(state.showMatchSummary.value, true);
});

test('the leaderboard sends the fan session and normalizes legacy coin rows into points', async (t) => {
  let headers;
  const { state, scope } = fixture({ apiClient: { get: async (path, config) => {
    if (!path.includes('coins-leaderboard')) return { data: {} };
    headers = config.headers;
    return { data: { top3: [], userRank: { rank: 3, coins: 40 }, nearby: [{ rank: 2, coins: 40, name: 'Rivale' }, { rank: 3, coins: 40, is_me: true }] } };
  } } });
  t.after(() => scope.stop());
  await state.refreshLeaderboard();
  assert.equal(headers['X-Fan-Session'], 'test-session');
  assert.deepEqual(state.leaderboardRows.value.map((row) => row.rank), [2, 3]);
  assert.equal(state.leaderboardRows.value[1].points, 40);
  assert.equal(state.leaderboardRows.value.filter((row) => row.is_me).length, 1);
});

test('live status exposes only final MVPs in the end-of-match recap', async (t) => {
  const { state, scope } = fixture({ apiClient: { get: async () => ({ data: { event_id: 42, is_active: false, votes_closed: true, is_concluded: true, quiz: { available: false }, mvp: [{ first_name: 'Mario', last_name: 'Rossi', votes: 18 }] } }) } });
  t.after(() => scope.stop());
  await state.refreshLiveStatus();
  assert.equal(state.showMatchSummary.value, true);
  assert.equal(state.canVote.value, false);
  assert.equal(state.finalMvpLabel.value, 'Mario Rossi');
  state.openJourneyNext();
  assert.equal(state.activeSheet.value, 'match-summary');
});

test('server rewards restore the badge on a fresh browser profile', async (t) => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: { registered: true, wallet: 5, journey_rewards: { vote: 10, quiz: 15 } } }) });
  t.after(() => scope.stop());
  await state.loadFanProfile();
  assert.equal(state.progress.value.unlocked, true);
  assert.equal(state.totalCoins.value, 5);
  assert.ok(state.doneKeys.value.includes('quiz'));
});

test('legacy podium, current fan and nearby rows form one ordered list without repeating the fan', async (t) => {
  for (const position of [1, 2, 3, 8]) {
    const top3 = [1, 2, 3].map((rank) => ({ name: `Fan ${rank}`, coins: 100 - rank }));
    const nearby = [position - 1, position, position + 1].filter((rank) => rank > 0).map((rank) => ({ rank, name: `Fan ${rank}`, coins: 100 - rank, is_me: rank === position }));
    const { state, scope } = fixture({ apiClient: { get: async () => ({ data: { top3, userRank: { rank: position, coins: 100 - position }, nearby } }) } });
    t.after(() => scope.stop());
    state.fanNickname.value = 'Il mio nickname';
    await state.refreshLeaderboard();
    const rows = state.leaderboardRows.value;
    const ranks = rows.map((row) => row.rank);
    assert.equal(ranks.length, new Set(ranks).size);
    assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b));
    assert.deepEqual(rows.filter((row) => row.is_me).map((row) => [row.rank, row.name]), [[position, 'Il mio nickname']]);
  }
});

test('the open leaderboard requests the complete list and highlights the fan once beyond the podium', async (t) => {
  const requests = [];
  const ranking = Array.from({ length: 8 }, (_, index) => ({ rank: index + 1, name: index === 6 ? 'Io' : 'Omonimo', points: 100 - index, is_me: index === 6, equipped_frame: index === 6 ? 'club_frame' : '' }));
  const { state, scope } = fixture({ apiClient: { get: async (path, config) => {
    if (!path.includes('coins-leaderboard')) return { data: {} };
    requests.push(config);
    return { data: { ranking, top3: ranking.slice(0, 3), userRank: { rank: 7, points: 94 }, nearby: ranking.slice(5) } };
  } } });
  t.after(() => scope.stop());
  state.openLeaderboard();
  await flush();
  assert.deepEqual(requests[0].params, { view: 'list', period: 'event' });
  assert.equal(state.leaderboardRows.value.length, 8);
  assert.deepEqual(state.leaderboardRows.value.filter((row) => row.is_me).map((row) => row.rank), [7]);
  assert.equal(state.leaderboardRows.value[6].equipped_frame, 'club_frame');
  state.closeSheets();
  await state.refreshLeaderboard();
  assert.deepEqual(requests.at(-1).params, {});
});

test('leaderboard periods switch scores and reopen on the event without replacing the home total', async t => {
  const requests = [];
  const { state, scope } = fixture({ apiClient: { get: async (path, config) => {
    if (!path.includes('coins-leaderboard')) return { data: {} };
    requests.push({ path, ...config.params });
    const points = config.params?.period === 'event' ? 12 : 120;
    return { data: { ranking: [{ rank: 1, name: 'Io', points, is_me: true }], userRank: { rank: 1, points } } };
  } } });
  t.after(() => scope.stop());
  await state.refreshLeaderboard();
  assert.equal(state.leaderboardUser.value.points, 120);
  state.openLeaderboard();
  assert.deepEqual(state.leaderboardRows.value, []);
  await flush();
  assert.equal(state.leaderboardPeriod.value, 'event');
  assert.equal(state.leaderboardRows.value[0].points, 12);
  assert.equal(state.leaderboardUser.value.points, 120);
  await state.selectLeaderboardPeriod('general');
  assert.equal(state.leaderboardRows.value[0].points, 120);
  assert.equal(requests.at(-1).period, 'general');
  await state.selectLeaderboardPeriod('event');
  assert.equal(state.leaderboardRows.value[0].points, 12);
  await state.selectLeaderboardPeriod('general');
  state.closeSheets();
  state.openLeaderboard();
  await flush();
  assert.equal(state.leaderboardPeriod.value, 'event');
  assert.equal(state.leaderboardRows.value[0].points, 12);
  assert.equal(requests.at(-1).path, '/events/42/coins-leaderboard');
});

test('a late response from the other leaderboard period cannot overwrite the selected period', async t => {
  const pending = deferred();
  const { state, props, scope } = fixture({ apiClient: { get: async (path, config) => {
    if (config.params?.period === 'event') return pending.promise;
    return { data: { ranking: [{ rank: 1, name: 'Generale', points: 100 }] } };
  } } });
  t.after(() => scope.stop());
  state.openLeaderboard();
  await state.selectLeaderboardPeriod('general');
  pending.resolve({ data: { ranking: [{ rank: 1, name: 'Giornata', points: 10 }] } });
  await flush();
  assert.equal(state.leaderboardRows.value[0].name, 'Generale');
  // The event/club guard also covers navigation during an in-flight request.
  state.leaderboardPeriod.value = 'event';
  const loading = state.refreshLeaderboard();
  props.eventId = 43;
  await loading;
  assert.equal(state.leaderboardRows.value[0].name, 'Generale');
});

test('an empty complete ranking does not reuse an old podium or invent a current fan row', async (t) => {
  const { state, scope } = fixture({ apiClient: { get: async () => ({ data: { ranking: [], top3: [{ name: 'Old fan', points: 1 }] } }) } });
  t.after(() => scope.stop());
  state.leaderboardRows.value = [{ rank: 1, name: 'Old fan', points: 1, is_me: true }];
  await state.refreshLeaderboard();
  assert.deepEqual(state.leaderboardRows.value, []);
  assert.equal(state.leaderboardUser.value, null);
});

test('a retry after a lost response restores progress without re-awarding the vote bonus', async (t) => {
  let attempts = 0;
  const { state, scope } = fixture({ claimFanJourneyReward: async () => ++attempts === 1 ? { ok: false } : { ok: true, data: { wallet: 10, coins_earned: 0, reward_amount: 10 } } });
  t.after(() => scope.stop());
  await state.castVote(player);
  await state.retryVoteBonus();
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.progress.value.earned, 10);
  assert.equal(state.voteBonusCoins.value, 0);
});

test('the wallet sheet loads confirmed balance, points, movements, catalog and collection together', async (t) => {
  const movement = { id: 1, delta: -25, balance: 15, label: 'Cornice club', created_at: '2026-10-16 18:30:00' };
  const item = { key: 'club_frame', title: 'Cornice club', kind: 'frame', cost: 25, owned: true };
  const { state, scope } = fixture({ fetchFanWallet: async () => ({ ok: true, data: walletData({
    wallet: 15, points: 40, movements: [movement], catalog: [item],
    collection: { equipped_frame: 'club_frame', items: [item], badges: [{ title: 'Tifoso Attivo' }], matches_followed: 2 },
  }) }) });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.openSheet('wallet');
  await flush();
  assert.equal(state.activeSheet.value, 'wallet');
  assert.equal(state.totalCoins.value, 15);
  assert.equal(state.participationPoints.value, 40);
  assert.deepEqual(state.walletMovements.value, [movement]);
  assert.equal(state.collection.value.equipped_frame, 'club_frame');
  assert.equal(state.collection.value.matches_followed, 2);
  assert.equal(state.catalog.value[0].owned, true);
  assert.equal(state.walletError.value, '');
});

test('a failed or malformed wallet read preserves the last confirmed state and can be retried', async (t) => {
  let attempts = 0;
  const { state, scope } = fixture({ fetchFanWallet: async () => ++attempts === 1
    ? { ok: true, data: { wallet: 999, points: 999 } }
    : { ok: true, data: walletData({ wallet: 8, points: 30 }) } });
  t.after(() => scope.stop());
  state.applyWallet(walletData({ wallet: 12, points: 30 }));
  await state.loadWallet();
  assert.ok(state.walletError.value);
  assert.equal(state.totalCoins.value, 12);
  assert.equal(state.participationPoints.value, 30);
  await state.loadWallet();
  assert.equal(state.totalCoins.value, 8);
  assert.equal(state.participationPoints.value, 30);
  assert.equal(state.walletError.value, '');
});

test('an earlier wallet request cannot overwrite a newer wallet and collection response', async (t) => {
  const requests = [];
  const { state, scope } = fixture({ fetchFanWallet: () => {
    const request = deferred(); requests.push(request); return request.promise;
  } });
  t.after(() => scope.stop());
  const oldRead = state.loadWallet();
  const newRead = state.loadWallet();
  requests[1].resolve({ ok: true, data: walletData({ wallet: 25, points: 50 }) });
  await newRead;
  requests[0].resolve({ ok: true, data: walletData({ wallet: 2, points: 2 }) });
  await oldRead;
  assert.equal(state.totalCoins.value, 25);
  assert.equal(state.participationPoints.value, 50);
  assert.equal(state.isLoadingWallet.value, false);
});

test('wallet reads for a previous match or organization cannot enter the current home', async (t) => {
  for (const nextProps of [{ eventId: 43 }, { organizationSlug: 'other-club' }]) {
    const response = deferred();
    const { state, props, scope } = fixture({ fetchFanWallet: () => response.promise });
    t.after(() => scope.stop());
    const loading = state.loadWallet();
    Object.assign(props, nextProps);
    response.resolve({ ok: true, data: walletData({ wallet: 900, points: 900 }) });
    await loading;
    assert.equal(state.totalCoins.value, 0);
    assert.equal(state.participationPoints.value, 0);
    assert.deepEqual(state.collection.value.items, []);
  }
});

test('an old wallet read refreshes again instead of rolling back a newly credited basket', async (t) => {
  const old = deferred();
  let calls = 0;
  const { state, scope } = fixture({ fetchFanWallet: () => ++calls === 1
    ? old.promise : Promise.resolve({ ok: true, data: walletData({ wallet: 25, points: 25 }) }) });
  t.after(() => scope.stop());
  const loading = state.loadWallet();
  state.onBasketballCredit({ event_id: 42, wallet: 25, basketball_earned: 25, coins_earned: 1 });
  old.resolve({ ok: true, data: walletData({ wallet: 1, points: 1 }) });
  await loading;
  await flush();
  assert.equal(calls, 2);
  assert.equal(state.totalCoins.value, 25);
  assert.equal(state.participationPoints.value, 25);
  assert.equal(state.progress.value.unlocked, true);
});

test('shop purchases wait for acknowledgement, prevent duplicate clicks and block overlapping games', async (t) => {
  const purchase = deferred();
  const calls = [];
  const item = { key: 'club_frame', title: 'Cornice club', kind: 'frame', cost: 25, owned: false };
  const { state, scope } = fixture({ purchaseFanItem: (...args) => { calls.push(args); return purchase.promise; } });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.applyWallet(walletData({ wallet: 60, points: 90, catalog: [item] }));
  const buying = state.redeem(item);
  void state.redeem(item);
  state.openGame('basketball');
  assert.equal(state.shopBusy.value, true);
  assert.equal(state.activeGameId.value, null);
  assert.equal(state.totalCoins.value, 60);
  assert.deepEqual(state.collection.value.items, []);
  assert.deepEqual(calls, [[42, 'club_frame']]);
  purchase.resolve({ ok: true, data: walletData({ wallet: 35, points: 90, catalog: [{ ...item, owned: true }],
    collection: { equipped_frame: '', items: [item], badges: [], matches_followed: 1 },
  }) });
  await buying;
  assert.equal(state.totalCoins.value, 35);
  assert.equal(state.participationPoints.value, 90);
  assert.equal(state.collection.value.items[0].key, 'club_frame');
  assert.equal(state.shopBusy.value, false);
  assert.ok(state.shopMessage.value);
  await state.redeem(state.catalog.value[0]);
  assert.equal(calls.length, 1, 'an already owned item cannot trigger a second purchase');
});

test('a lost purchase response never subtracts locally and a wallet refresh recovers ownership', async (t) => {
  let purchases = 0;
  const item = { key: 'club_frame', title: 'Cornice club', kind: 'frame', cost: 25, owned: false };
  const { state, scope } = fixture({
    purchaseFanItem: async () => { purchases += 1; return { ok: false }; },
    fetchFanWallet: async () => ({ ok: true, data: walletData({ wallet: 25, points: 50, catalog: [{ ...item, owned: true }],
      collection: { equipped_frame: '', items: [item], badges: [], matches_followed: 1 },
    }) }),
  });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.applyWallet(walletData({ wallet: 50, points: 50, catalog: [item] }));
  await state.redeem(item);
  assert.equal(state.totalCoins.value, 50);
  assert.equal(state.participationPoints.value, 50);
  assert.deepEqual(state.collection.value.items, []);
  assert.ok(state.walletError.value);
  await state.loadWallet();
  assert.equal(state.totalCoins.value, 25);
  assert.equal(state.participationPoints.value, 50);
  assert.equal(state.collection.value.items[0].key, 'club_frame');
  await state.redeem(state.catalog.value[0]);
  assert.equal(purchases, 1);
});

test('a purchase completed for an earlier match cannot change the new match wallet or collection', async (t) => {
  const purchase = deferred();
  const item = { key: 'match_memory', title: 'Ricordo partita', kind: 'memory', cost: 25, owned: false };
  const { state, props, scope } = fixture({ purchaseFanItem: () => purchase.promise });
  t.after(() => scope.stop());
  state.isRegistered.value = true;
  state.applyWallet(walletData({ wallet: 50, points: 50, catalog: [item] }));
  const buying = state.redeem(item);
  props.eventId = 43;
  await state.bootstrap();
  purchase.resolve({ ok: true, data: walletData({ wallet: 25, points: 50,
    collection: { equipped_frame: '', items: [item], badges: [], matches_followed: 1 },
  }) });
  await buying;
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.participationPoints.value, 0);
  assert.deepEqual(state.collection.value.items, []);
  assert.equal(state.shopMessage.value, '');
  assert.equal(state.shopBusy.value, false);
});

test('equipping a frame applies only server confirmation and cannot mutate another organization', async (t) => {
  const requests = [];
  const { state, props, scope } = fixture({ equipFanItem: (...args) => {
    const response = deferred(); requests.push({ args, response }); return response.promise;
  } });
  t.after(() => scope.stop());
  state.applyWallet(walletData({ wallet: 4, points: 80, collection: { equipped_frame: '', items: [{ key: 'club_frame', kind: 'frame' }], badges: [], matches_followed: 1 } }));
  const equipping = state.equipCollectionItem('club_frame');
  void state.equipCollectionItem('club_frame');
  assert.equal(state.collection.value.equipped_frame, '');
  assert.equal(state.shopBusy.value, true);
  assert.deepEqual(requests[0].args, [42, 'club_frame']);
  assert.equal(requests.length, 1);
  requests[0].response.resolve({ ok: true, data: walletData({ wallet: 4, points: 80,
    collection: { equipped_frame: 'club_frame', items: [{ key: 'club_frame', kind: 'frame' }], badges: [], matches_followed: 1 },
  }) });
  await equipping;
  assert.equal(state.collection.value.equipped_frame, 'club_frame');
  assert.equal(state.participationPoints.value, 80);
  const removing = state.equipCollectionItem('');
  props.organizationSlug = 'different-club';
  await state.bootstrap();
  requests[1].response.resolve({ ok: true, data: walletData({ wallet: 900, points: 900 }) });
  await removing;
  assert.equal(state.collection.value.equipped_frame, '');
  assert.equal(state.totalCoins.value, 0);
});

test('game progress records the authoritative server reward instead of the emitted client amount', async (t) => {
  const { state, scope } = fixture();
  t.after(() => scope.stop());
  state.openGame('reaction');
  await state.onGameClaim({ coins: 999 });
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.progress.value.earned, 10);
  assert.equal(state.progress.value.unlocked, false);
  state.openGame('memory-flash');
  await state.onGameClaim({ coins: 999 });
  assert.equal(state.totalCoins.value, 18);
  assert.equal(state.progress.value.earned, 18);
  assert.equal(state.progress.value.unlocked, false);
});

test('points rankings prefer permanent points over a smaller spendable wallet balance', async (t) => {
  const { state, scope } = fixture({ apiClient: { get: async () => ({ data: {
    top3: [{ rank: 1, name: 'Capitano', points: 90, coins: 1 }],
    userRank: { rank: 2, points: 80, coins: 3 },
    nearby: [{ rank: 1, name: 'Capitano', points: 90, coins: 1 }, { rank: 2, points: 80, coins: 3, is_me: true }], next_rank_gap: 11,
  } }) } });
  t.after(() => scope.stop());
  await state.refreshLeaderboard();
  assert.equal(state.leaderboardRows.value[0].points, 90);
  assert.equal(state.leaderboardUser.value.points, 80);
  assert.equal(state.leaderboardRows.value[1].points, 80);
  assert.equal(state.leaderboardRows.value.filter((row) => row.is_me).length, 1);
  state.applyWallet(walletData({ wallet: 0, points: 80 }));
  assert.equal(state.leaderboardUser.value.rank, 2);
  assert.equal(state.leaderboardUser.value.points, 80);
});

test('the home shows feedback without the badge or featured challenge and returns focus to Gioca', async t => {
  for (const game of ['basketball', 'volley-rush']) {
    const initialEvent = { is_active: true, available_minigames: [game], feedback_survey: { questions: [feedbackQuestion] } };
    const setup = fixture({}, { props: { activeEvent: initialEvent } });
    const { state, props, scope, window } = setup;
    t.after(() => scope.stop());
    assert.equal(state.progress.value.unlocked, false);
    let html = await renderHome(setup);
    assert.match(html, /class="feedback-cta feedback-inline"/);
    assert.match(html, /La tua voce conta/);
    assert.match(html, /Come hai vissuto il voto/);
    assert.doesNotMatch(html, /Tifoso Attivo|Sfida del momento|feedback-link|Come sta andando\?/);

    state.handleFeedbackSubmitted();
    html = await renderHome(setup);
    assert.doesNotMatch(html, /class="feedback-cta feedback-inline"|feedback-link|Tifoso Attivo|Sfida del momento/);
    assert.match(html, /Grazie per il feedback!/);

    const body = {};
    const focused = [];
    window.document = { body, activeElement: body };
    state.feedbackThanksTitle.value = { focus() { window.document.activeElement = this; } };
    state.homePlayButton.value = { focus: options => focused.push(options) };
    state.onFeedbackThanksEntered();
    assert.equal(window.document.activeElement, state.feedbackThanksTitle.value);
    assert.equal(window.timers.size, 1);
    assert.match(await renderHome(setup), /Grazie per il feedback!/);
    const [[timerId, dismissThanks]] = window.timers;
    window.timers.delete(timerId);
    dismissThanks();
    html = await renderHome(setup);
    assert.doesNotMatch(html, /class="feedback-cta feedback-inline"|Grazie per il feedback!|Tifoso Attivo|Sfida del momento/);
    assert.match(html, /<b>Gioca<\/b>/);
    assert.deepEqual(focused, [{ preventScroll: true }]);

    state.openHomeAction('earn');
    assert.equal(state.activeSheet.value, 'earn');
    state.onMission(state.earnMissions.value.find((mission) => mission.game === game));
    assert.equal(state.activeGameId.value, game);

    const restored = fixture({}, { storage: window.storage, props: { activeEvent: initialEvent } });
    t.after(() => restored.scope.stop());
    assert.equal(restored.state.hasSubmittedFeedback.value, true);
    const restoredHtml = await renderHome(restored);
    assert.doesNotMatch(restoredHtml, /class="feedback-cta feedback-inline"|Grazie per il feedback!|Tifoso Attivo|Sfida del momento/);
    props.eventId = 43;
    await Vue.nextTick();
    assert.match(await renderHome(setup), /class="feedback-cta feedback-inline"/, 'a new match asks for its own feedback');
  }
});

test('inline feedback saves each answer before advancing, retries, and resumes a partial response', async (t) => {
  const first = deferred();
  const finalSave = deferred();
  const requests = [];
  const api = { saveEventFeedbackAnswer: (...args) => {
    requests.push(args);
    if (args[2] === 'suggestion' && args[3]) return finalSave.promise;
    return requests.length === 1 ? first.promise : Promise.resolve({ ok: true });
  } };
  const teamQuestion = { id: 'team_spirit', title: 'Quanto ti sei sentito coinvolto?', answers: [{ value: 'high', label: 'Moltissimo', icon: '🔥' }] };
  const activeEvent = { is_active: true, feedback_survey: {
    questions: [feedbackQuestion, teamQuestion],
    selected_questions: ['experience', 'team_spirit', 'suggestion'],
  } };
  const setup = fixture(api, { props: { activeEvent } });
  const { state, window, scope, reportSignals } = setup;
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  const html = await renderHome(setup);
  assert.match(html, /Come hai vissuto il voto\?/);
  assert.match(html, /🤩.*😊.*😐.*☹️/s);
  assert.match(html, /aria-label="Abbastanza semplice"/);
  assert.doesNotMatch(html, />Abbastanza semplice</);
  // The server-provided labels remain visible when the first scale is customized.
  const customizedEvent = structuredClone(activeEvent);
  customizedEvent.feedback_survey.questions[0].answers[0].label = 'Configurazione diversa';
  const customized = fixture(api, { props: { activeEvent: customizedEvent } });
  t.after(() => customized.scope.stop());
  assert.match(await renderHome(customized), /feedback-answer-options.*Configurazione diversa/s);

  const saving = state.answerFeedbackInline('easy');
  await state.answerFeedbackInline('hard');
  assert.equal(requests.length, 1);
  assert.match(requests[0][1], /^[0-9a-f]{32}$/);
  assert.deepEqual(requests[0].slice(2), ['experience', 'easy']);
  assert.match(await renderHome(setup), /aria-busy="true".*Come hai vissuto il voto/s);
  first.resolve({ ok: false });
  await saving;
  assert.match(await renderHome(setup), /Impossibile salvare la risposta/);
  await state.answerFeedbackInline('easy');
  assert.deepEqual(requests[1], requests[0]);
  assert.match(await renderHome(setup), /Quanto ti sei sentito coinvolto\?/);
  assert.equal(state.hasSubmittedFeedback.value, false);
  assert.equal(reportSignals.some(({ name }) => name === 'feedback_completed'), false);

  const restored = fixture(api, { storage: window.storage, props: { activeEvent } });
  t.after(() => restored.scope.stop());
  restored.state.resetReportTelemetry();
  assert.match(await renderHome(restored), /Quanto ti sei sentito coinvolto\?/);
  restored.state.previousFeedbackQuestion();
  await restored.state.answerFeedbackInline('complex');
  assert.deepEqual(requests[2], [42, requests[0][1], 'experience', 'complex']);
  await restored.state.answerFeedbackInline('high');
  assert.match(await renderHome(restored), /Se potessi migliorare qualcosa/);
  const submitting = restored.state.answerFeedbackInline('Più giochi');
  assert.doesNotMatch(await renderHome(restored), /Grazie per il feedback!/);
  finalSave.resolve({ ok: false });
  await submitting;
  const failedHtml = await renderHome(restored);
  assert.match(failedHtml, /Impossibile salvare la risposta/);
  assert.doesNotMatch(failedHtml, /Grazie per il feedback!/);
  await restored.state.answerFeedbackInline('');
  assert.deepEqual(requests.slice(3).map((request) => request.slice(2)), [
    ['team_spirit', 'high'], ['suggestion', 'Più giochi'], ['suggestion', ''],
  ]);
  assert.match(await renderHome(restored), /Grazie per il feedback!/);
  assert.equal(restored.state.hasSubmittedFeedback.value, true);
  assert.equal(window.localStorage.getItem('wcmvpvs-feedback:42'), '1');
  const completed = restored.reportSignals.find(({ name }) => name === 'feedback_completed').metadata;
  assert.equal(completed.experience, undefined);
  assert.equal(completed.feedback_response_id, requests[0][1]);
});

test('one selected question completes the inline survey without showing unselected questions', async (t) => {
  const requests = [];
  const setup = fixture({ saveEventFeedbackAnswer: async (...args) => {
    requests.push(args);
    return { ok: true };
  } }, { props: { activeEvent: { is_active: true, feedback_survey: {
    questions: [feedbackQuestion, { id: 'perks_interest', title: 'Vuoi più vantaggi?', answers: [{ value: 'yes', label: 'Sì' }] }],
    selected_questions: ['perks_interest'],
  } } } });
  t.after(() => setup.scope.stop());
  const { state, window } = setup;
  assert.deepEqual(state.feedbackQuestions.value.map(({ id }) => id), ['perks_interest']);
  assert.match(await renderHome(setup), /Vuoi più vantaggi/);
  await state.answerFeedbackInline('yes');
  assert.deepEqual(requests.map((request) => request.slice(2)), [['perks_interest', 'yes']]);
  assert.equal(window.localStorage.getItem('wcmvpvs-feedback:42'), '1');
  assert.match(await renderHome(setup), /Grazie per il feedback!/);
});

test('an absent or disabled feedback survey leaves the allowed challenge in the game catalog', async t => {
  for (const feedback of [{}, { show_feedback_survey: false, feedback_survey: { questions: [feedbackQuestion] } }]) {
    const setup = fixture({}, { props: { activeEvent: { is_active: true, available_minigames: ['setter-pro'], ...feedback } } });
    t.after(() => setup.scope.stop());
    const html = await renderHome(setup);
    assert.doesNotMatch(html, /class="feedback-cta feedback-inline"|feedback-link|Tifoso Attivo|Sfida del momento|Setter Pro/);
    assert.match(html, /<b>Gioca<\/b>/);
    assert.ok(setup.state.earnMissions.value.some((mission) => mission.game === 'setter-pro'));
  }
});

test('a previous live snapshot cannot offer its feedback while the next match is loading', async (t) => {
  const request = deferred();
  const { props, state, scope, window } = fixture({ saveEventFeedbackAnswer: () => request.promise }, { props: { activeEvent: { id: 42 } } });
  t.after(() => scope.stop());
  state.liveEvent.value = { event_id: 42, feedback_survey: { questions: [feedbackQuestion] } };
  assert.equal(state.hasFeedbackSurvey.value, true);
  const saving = state.answerFeedbackInline('easy');

  props.initialDataReady = false;
  props.eventId = 43;
  await Vue.nextTick();
  assert.equal(state.hasFeedbackSurvey.value, false);
  request.resolve({ ok: true });
  await saving;
  await state.answerFeedbackInline('easy');
  assert.equal(state.feedbackDraft.value.responseId, '');
  assert.equal(window.localStorage.getItem('wcmvpvs-feedback:43'), null);
});

test('the home preserves the concluded match summary after feedback', async t => {
  const setup = fixture({}, { props: { activeEvent: { is_active: true, votes_closed: true, available_minigames: ['basketball'], feedback_survey: { questions: [feedbackQuestion] } } } });
  const { state, scope, window } = setup;
  t.after(() => scope.stop());
  assert.match(await renderHome(setup), /class="feedback-cta feedback-inline"/);
  state.handleFeedbackSubmitted();
  let html = await renderHome(setup);
  assert.doesNotMatch(html, /Sfida del momento|class="feedback-cta feedback-inline"/);
  assert.match(html, /Grazie per il feedback!/);
  window.document = { activeElement: {} };
  state.onFeedbackThanksEntered();
  assert.equal(window.timers.size, 1);
  const [[timerId, dismissThanks]] = window.timers;
  window.timers.delete(timerId);
  dismissThanks();
  html = await renderHome(setup);
  assert.doesNotMatch(html, /feedback-celebration|Grazie per il feedback!/);
  assert.match(html, /Vedi il riepilogo/);
  state.liveEvent.value = { event_id: 42, is_active: true, is_concluded: true, available_minigames: ['basketball'] };
  html = await renderHome(setup);
  assert.doesNotMatch(html, /Sfida del momento/);
  assert.match(html, /Vedi il riepilogo/);
});

test('completed feedback ignores another answer for the match', async (t) => {
  const { state, scope, window } = fixture();
  t.after(() => scope.stop());
  await state.answerFeedbackInline('easy');
  assert.equal(state.feedbackDraft.value.responseId, '');
  state.liveEvent.value = { event_id: 42, is_active: true, feedback_survey: { questions: [feedbackQuestion] } };
  assert.equal(state.hasFeedbackSurvey.value, true);
  state.handleFeedbackSubmitted();
  assert.equal(window.localStorage.getItem('wcmvpvs-feedback:42'), '1');
  await state.answerFeedbackInline('easy');
  assert.equal(state.feedbackDraft.value.responseId, '');
});

test('cached wallet balances are isolated by organization and match and ignore the old global cache', (t) => {
  const { state, props, scope, window } = fixture();
  t.after(() => scope.stop());
  window.localStorage.setItem('wallet:coins', '999');
  assert.equal(state.readStoredCoins(), 0);
  state.setCoins(27);
  assert.equal(window.localStorage.getItem('wallet:coins:club:42'), '27');
  props.organizationSlug = 'other-club';
  assert.equal(state.readStoredCoins(), 0);
  state.setCoins(4);
  props.organizationSlug = 'club';
  assert.equal(state.readStoredCoins(), 27);
  props.eventId = 43;
  assert.equal(state.readStoredCoins(), 0);
  state.setCoins(8);
  props.organizationSlug = 'other-club'; props.eventId = 42;
  assert.equal(state.readStoredCoins(), 4);
  assert.equal(window.localStorage.getItem('wallet:coins:club:43'), '8');
});

test('switching organizations clears the previous fan identity even while profile loading is unavailable', async (t) => {
  const { state, props, scope } = fixture({ fetchFanProfile: async () => ({ ok: false }) });
  t.after(() => scope.stop());
  await state.bootstrap();
  state.isRegistered.value = true;
  state.fanNickname.value = 'OldClubFan';
  state.nicknameDraft.value = 'OldClubDraft';
  state.fanLotteryTicket.value = { ticket_code: 'OLD-CLUB' };
  state.setCoins(80);
  props.organizationSlug = 'different-club';
  await state.bootstrap();
  assert.equal(state.totalCoins.value, 0);
  assert.equal(state.isRegistered.value, false);
  assert.equal(state.fanNickname.value, '');
  assert.equal(state.nicknameDraft.value, '');
  assert.equal(state.fanLotteryTicket.value, null);
});

test('an authoritative empty server reward list clears a stale local badge and completed claims', async (t) => {
  const { state, scope, window } = fixture({ fetchFanProfile: async () => ({ ok: true, data: {
    registered: true, wallet: 0, journey_rewards: {},
  } }) });
  t.after(() => scope.stop());
  window.localStorage.setItem(journey.journeyStorageKey('club', 42), JSON.stringify({ rewards: { vote: 10, quiz: 15, basketball: 5 } }));
  state.loadJourney();
  state.doneKeys.value = ['vote', 'quiz', 'basketball'];
  assert.equal(state.progress.value.unlocked, true);
  await state.loadFanProfile();
  assert.equal(state.progress.value.earned, 0);
  assert.equal(state.progress.value.unlocked, false);
  assert.deepEqual(state.journey.value.rewards, {});
  assert.equal(state.doneKeys.value.includes('quiz'), false);
  assert.equal(state.doneKeys.value.includes('basketball'), false);
  const stored = JSON.parse(window.localStorage.getItem(journey.journeyStorageKey('club', 42)));
  assert.deepEqual(stored.rewards, {});
});

test('Tap Volley is independently filtered, launched and credited without changing basket progress', async t => {
  const { state, scope } = fixture({}, { props: { activeEvent: { is_active: true, available_minigames: ['tap-volley'] } } });
  t.after(() => scope.stop());
  assert.deepEqual(state.earnMissions.value.map(mission => mission.key), ['vote', 'tap-volley']);
  assert.equal(state.featuredMission.value.title, 'Tap Volley Challenge');
  state.openGame('tap');
  assert.equal(state.activeGameId.value, null);
  state.onMission(state.featuredMission.value);
  assert.equal(state.activeGameId.value, 'tap-volley');
  await state.onGameClaim({ coins: 999, roundId: 'volley-round-123' });
  assert.equal(state.totalCoins.value, 8);
  assert.equal(state.journey.value.rewards['tap-volley'], 8);
  assert.equal(state.journey.value.rewards.tap, undefined);
  assert.equal(state.celebrationName.value, 'Tap Volley Challenge');
});

test('Tap Volley live restores its server reward without issuing another credit', async t => {
  const { state, scope, saves } = fixture({ fetchFanProfile: async () => ({ ok: true, data: { registered: true, wallet: 38, journey_rewards: { 'tap-volley': 30, tap: 8 } } }) });
  t.after(() => scope.stop());
  state.openGame('tap-volley');
  await state.onGameClaim({ coins: 999, source: 'tap_challenge_live', keepOpen: true });
  assert.equal(state.totalCoins.value, 38);
  assert.equal(state.journey.value.rewards['tap-volley'], 30);
  assert.equal(state.journey.value.rewards.tap, 8);
  assert.equal(state.activeGameId.value, 'tap-volley');
  assert.deepEqual(saves, []);
});

test('Tap Challenge single-player claims eight coins for each distinct game', async (t) => {
  const claims = [];
  const { state, scope } = fixture({
    claimFanJourneyReward: async (...args) => {
      claims.push(args);
      return { ok: true, data: { wallet: claims.length * 8, coins_earned: 8, reward_amount: 8, reward_total: claims.length * 8 } };
    },
    syncGuestCoins: async () => { throw new Error('Tap single-player must use the journey reward endpoint'); },
  });
  t.after(() => scope.stop());
  state.openGame('tap');
  await state.onGameClaim({ coins: 8 });
  assert.equal(state.totalCoins.value, 8);
  assert.equal(state.progress.value.earned, 8);
  assert.equal(state.journey.value.rewards.tap, 8);
  assert.equal(state.activeSheet.value, 'vote-result');
  state.openGame('tap');
  await state.onGameClaim({ coins: 8 });
  assert.equal(claims.length, 2);
  assert.deepEqual(claims.map((args) => args.slice(0, 2)), [[42, 'tap'], [42, 'tap']]);
  assert.notEqual(claims[0][2], claims[1][2]);
  assert.equal(state.totalCoins.value, 16);
  assert.equal(state.progress.value.earned, 16);
});

test('Tap live refreshes cumulative server rewards and never trusts or recredits the emitted amount', async (t) => {
  let profiles = 0;
  const { state, scope, saves } = fixture({ fetchFanProfile: async () => {
    const coins = ++profiles === 1 ? 6 : 9;
    return { ok: true, data: { registered: true, wallet: coins, journey_rewards: { tap: coins } } };
  } });
  t.after(() => scope.stop());
  state.openGame('tap');
  await state.onGameClaim({ coins: 999, source: 'tap_challenge_live', keepOpen: true });
  assert.equal(state.totalCoins.value, 6);
  assert.equal(state.progress.value.earned, 6);
  assert.equal(state.journey.value.rewards.tap, 6);
  assert.equal(state.activeGameId.value, 'tap');
  assert.equal(state.pendingGameClaim.value, null);
  assert.equal(saves.length, 0);
  await state.onGameClaim({ coins: 999, source: 'tap_challenge_live', keepOpen: true });
  assert.equal(state.totalCoins.value, 9);
  assert.equal(state.progress.value.earned, 9);
  assert.equal(state.journey.value.rewards.tap, 9);
  assert.equal(state.activeGameId.value, 'tap');
  assert.equal(profiles, 2);
  assert.equal(saves.length, 0);
});

test('a lost minigame response retries the same round and restores cumulative progress only once', async (t) => {
  const ids = [];
  const { state, scope } = fixture({ claimFanJourneyReward: async (_, key, roundId) => {
    ids.push(roundId);
    if (ids.length === 1) return { ok: false };
    return { ok: true, data: { wallet: ids.length === 2 ? 10 : 20, reward_amount: 10, reward_total: ids.length === 2 ? 10 : 20, coins_earned: ids.length === 2 ? 0 : 10 } };
  } });
  t.after(() => scope.stop());
  state.openGame('reaction');
  await state.onGameClaim({ coins: 10 });
  assert.ok(state.coinError.value);
  assert.equal(state.totalCoins.value, 0);
  await state.onGameClaim(state.pendingGameClaim.value);
  assert.equal(ids[0], ids[1]);
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.journey.value.rewards.reaction, 10);
  state.openGame('reaction');
  await state.onGameClaim({ coins: 10 });
  assert.notEqual(ids[1], ids[2]);
  assert.equal(state.totalCoins.value, 20);
  assert.equal(state.journey.value.rewards.reaction, 20);
});

test('a fast bootstrap joins simultaneous requests and emits one ready signal', async t => {
  const requests = [];
  const { state, scope, reportSignals } = fixture({
    apiClient: { get: async path => {
      requests.push(path);
      return { data: path === '/public/players' ? [{ id: 7 }] : {} };
    } },
    fetchVoteStatus: async () => { requests.push('vote-status'); return { ok: true, hasVoted: false }; },
  });
  t.after(() => scope.stop());
  const first = state.bootstrap();
  assert.equal(first, state.bootstrap());
  await first;
  for (const path of ['vote-status', '/public/players', '/sponsors']) {
    assert.equal(requests.filter(item => item === path).length, 1);
  }
  for (const name of ['home_loading_started', 'home_ready']) {
    assert.equal(reportSignals.filter(event => event.name === name).length, 1);
  }
  assert.equal(state.isHomeLoading.value, false);
  assert.equal(state.canVote.value, true);
});

test('a slow roster keeps an inaccessible skeleton, then enables MVP before the leaderboard settles', async t => {
  const roster = deferred();
  const leaderboard = deferred();
  const setup = fixture({ apiClient: { get: async path => {
    if (path === '/public/players') return roster.promise;
    if (path.endsWith('coins-leaderboard')) return leaderboard.promise;
    return { data: {} };
  } } });
  const { state, scope, reportSignals } = setup;
  t.after(() => scope.stop());
  const boot = state.bootstrap();
  await new Promise(setImmediate);
  assert.equal(state.isHomeLoading.value, false);
  assert.equal(state.canConfirmHomeVote.value, false);
  const placeholder = await renderHome(setup);
  assert.match(placeholder, /aria-hidden="true" data-skeleton="roster"/);
  assert.doesNotMatch(placeholder, /data-test="mvp-carousel"/);
  roster.resolve({ data: [{ id: 7, last_name: 'Rossi' }] });
  await new Promise(setImmediate);
  assert.match(await renderHome(setup), /data-test="mvp-carousel"/);
  state.selectHomeMvp(state.homeMvpPlayers.value[0]);
  assert.equal(state.canConfirmHomeVote.value, true);
  assert.ok(!reportSignals.some(event => event.name === 'home_ready'));
  leaderboard.resolve({ data: {} });
  await boot;
  assert.ok(reportSignals.some(event => event.name === 'home_ready'));
});

test('a missing session or balance never unlocks the vote or overwrites confirmed coins', async t => {
  const { state, scope } = fixture({ fetchFanProfile: async () => ({ ok: true, data: { registered: true } }) });
  t.after(() => scope.stop());
  state.setCoins(81);
  state.isWalletReady.value = true;
  await state.bootstrap();
  assert.equal(state.sessionError.value, true);
  assert.equal(state.canVote.value, false);
  assert.equal(state.totalCoins.value, 81);
});

test('session retry recovers once and reconciles a previous vote after profile rewards', async t => {
  let attempts = 0;
  let claims = 0;
  const profile = deferred();
  const { state, scope, events } = fixture({
    fetchFanProfile: async () => ++attempts === 1 ? { ok: false } : profile.promise,
    fetchVoteStatus: async () => ({ ok: true, hasVoted: true, playerId: 7 }),
    claimFanJourneyReward: async () => { claims++; return { ok: false }; },
  });
  t.after(() => scope.stop());
  await state.bootstrap();
  assert.equal(state.sessionError.value, true);
  const retry = state.bootstrap();
  await flush();
  assert.equal(state.canVote.value, false);
  assert.equal(claims, 0);
  profile.resolve({ ok: true, data: { wallet: 82, registered: true, journey_rewards: { vote: 10 } } });
  await retry;
  assert.equal(state.showHomeVoteReceipt.value, true);
  assert.equal(state.totalCoins.value, 82);
  assert.equal(state.walletMotion.value, '');
  assert.equal(events.filter(([name]) => name === 'vote-restored').length, 1);
  assert.equal(claims, 0);
});

test('an unverified previous vote cannot be bypassed through the game catalog', async t => {
  let votes = 0;
  const { state, scope } = fixture({
    fetchVoteStatus: async () => ({ ok: false }),
    vote: async () => { votes++; return { ok: true }; },
  });
  t.after(() => scope.stop());
  await state.bootstrap();
  await state.castVote(player);
  assert.equal(votes, 0);
  assert.match(state.voteStatusError.value, /verificare/);
});

test('sponsor network failure leaves no placeholder placement and reconnect restores the real catalog', async t => {
  let calls = 0;
  const { state, scope } = fixture({ apiClient: { get: async path => {
    if (path !== '/sponsors') return { data: {} };
    if (++calls === 1) throw new Error('offline');
    return { data: [{ id: 2, logo_data: '/brand.png' }] };
  } } });
  t.after(() => scope.stop());
  await state.bootstrap();
  assert.equal(state.sponsors.value.length, 0);
  assert.equal(state.postVoteSponsors.value.length, 0);
  state.refreshMissingSections();
  state.refreshMissingSections();
  await flush();
  assert.equal(calls, 2);
  assert.equal(state.sponsors.value.length, 1);
});

test('post-vote logos never block confirmation, even when assigned and still decoding', async t => {
  for (const assigned of [false, true]) {
    const logos = deferred();
    const { state, scope, reportSignals } = fixture({
      apiClient: { get: async path => {
        if (path === '/public/players') return { data: [{ id: 7, last_name: 'Rossi' }] };
        if (path === '/organization-theme') return { data: { post_vote_sponsors: assigned ? { post_vote_left: 2 } : {} } };
        if (path === '/sponsors') return { data: [{ id: 2, logo_data: '/left.png' }] };
        return { data: {} };
      } },
    }, { assets: { preloadFanHomeImages: urls => urls.includes('/left.png') ? logos.promise : Promise.resolve() } });
    t.after(() => scope.stop());
    const waiting = state.bootstrap();
    await new Promise(setImmediate);
    state.selectHomeMvp(state.homeMvpPlayers.value[0]);
    assert.equal(state.homeMvpSelectedId.value, 7);
    assert.equal(state.canConfirmHomeVote.value, true);
    assert.equal(reportSignals.some(e => e.name === 'home_ready'), false);
    logos.resolve();
    await waiting;
    assert.equal(state.canConfirmHomeVote.value, true);
    assert.equal(reportSignals.filter(e => e.name === 'home_ready').length, 1);
  }
});

test('switching event during a roster read discards only the old response', async t => {
  const late = deferred();
  let calls = 0;
  const { state, props, scope, reportSignals } = fixture({
    apiClient: { get: async path => {
      if (path !== '/public/players') return { data: {} };
      if (++calls === 1) return late.promise;
      return { data: [{ id: 8, last_name: 'Verdi' }] };
    } },
  });
  t.after(() => scope.stop());
  const previous = state.bootstrap();
  await new Promise(setImmediate);
  props.eventId = 43;
  await state.bootstrap();
  late.resolve({ data: [{ id: 7, last_name: 'Rossi' }] });
  await previous;
  assert.deepEqual(state.homeMvpPlayers.value.map(p => p.id), [8]);
  assert.deepEqual(reportSignals.filter(e => e.name === 'home_ready').map(e => e.eventId), [43]);
  assert.equal(calls, 2);
});

test('an expired or aborted read cannot later resolve as valid data', async () => {
  const late = deferred();
  await assert.rejects(loading.fanRead(late.promise, { timeout: 5 }), /timed out/);
  const controller = new AbortController();
  const pending = loading.fanRead(late.promise, { signal: controller.signal });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  late.resolve({ ok: true });
});

test('opening Gioca warms just the first playable module, without starting a game or recording a round', async t => {
  const { state, scope, props, reportSignals, window } = fixture({}, {
    props: { activeEvent: { is_active: true, available_minigames: ['quiz', 'basketball', 'tap'] } },
  });
  t.after(() => scope.stop());
  const loaded = [];
  for (const key of state.gameLoaders.keys()) {
    state.gameLoaders.set(key, async () => { loaded.push(key); });
  }
  state.quizAvailable.value = false;
  state.openSheet('earn');
  assert.deepEqual(loaded, ['basketball']);
  assert.equal(state.activeGameId.value, null);
  assert.ok(!reportSignals.some(e => e.name === 'game_opened' || e.name === 'game_started'));
  window.navigator = { connection: { saveData: true } };
  state.warmFirstGame();
  assert.equal(loaded.length, 1);
  window.navigator.connection.saveData = false;
  props.activeEvent = { is_active: true, available_minigames: ['setter-pro'] };
  state.warmFirstGame();
  assert.deepEqual(loaded, ['basketball', 'volleyball']);
});

test('a late Shop waits through touch release until the original click, cancel or unmount', async () => {
  const win = new EventTarget();
  const guard = loading.createFanRevealGuard(win);
  for (const end of ['click', 'pointercancel', 'blur', 'reset']) {
    guard.reset();
    guard.press({ isPrimary: true, pointerType: 'touch' });
    let inserted = false;
    const wait = guard.wait().then(() => { inserted = true; });
    win.dispatchEvent(new Event('pointerup'));
    await flush();
    assert.equal(inserted, false);
    if (end === 'reset') guard.reset();
    else win.dispatchEvent(new Event(end));
    await wait;
    assert.equal(inserted, true);
  }
  guard.reset();
  guard.press({ isPrimary: true, pointerType: 'mouse' });
  assert.equal(guard.wait(), undefined);
});

test('the first confirmed vote can precede the sponsor catalog and home_ready without a second submission', async t => {
  const catalog = deferred();
  const votes = [];
  const { state, scope, reportSignals } = fixture({
    apiClient: { get: async path => {
      if (path === '/public/players') return { data: [{ id: 7, last_name: 'Rossi' }] };
      if (path === '/organization-theme') return { data: { post_vote_sponsors: { post_vote_left: 2 } } };
      if (path === '/sponsors') return catalog.promise;
      return { data: {} };
    } },
    vote: async request => { votes.push(request); return { ok: true }; },
  });
  t.after(() => scope.stop());
  const loading = state.bootstrap();
  await new Promise(setImmediate);
  state.selectHomeMvp(state.homeMvpPlayers.value[0]);
  assert.equal(state.canConfirmHomeVote.value, true);
  await Promise.all([state.confirmHomeVote(7), state.confirmHomeVote(7)]);
  assert.deepEqual(votes, [{ eventId: 42, playerId: 7 }]);
  assert.equal(state.hasVoted.value, true);
  assert.equal(state.postVoteSponsors.value.length, 0);
  assert.ok(!reportSignals.some(e => e.name === 'home_ready'));
  catalog.resolve({ data: [{ id: 2, logo_data: '/left.png' }] });
  await loading;
  assert.equal(state.postVoteSponsors.value.length, 1);
  const lifecycle = reportSignals.map(e => e.name).filter(name =>
    ['vote_opened', 'vote_submitted', 'vote_completed', 'home_ready'].includes(name));
  assert.deepEqual(lifecycle, ['vote_opened', 'vote_submitted', 'vote_completed', 'home_ready']);
});

test('Save-Data and 2G suppress speculative covers and modules but allow catalog entry', async t => {
  for (const connection of [{ saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }]) {
    const urls = [];
    const { state, scope, window, reportSignals } = fixture({}, {
      assets: { preloadFanHomeImages: async batch => { urls.push(...batch); } },
    });
    t.after(() => scope.stop());
    window.navigator = { connection };
    const modules = [];
    for (const key of state.gameLoaders.keys()) state.gameLoaders.set(key, async () => modules.push(key));
    await state.bootstrap();
    const covers = new Set(Object.values(gameArtwork.FAN_GAME_ARTWORK));
    assert.ok(!urls.some(url => covers.has(url)));
    state.prepareCatalog();
    assert.equal(state.artworkReady.value, false);
    state.openSheet('earn');
    assert.equal(state.activeSheet.value, 'earn');
    assert.equal(state.artworkReady.value, true);
    assert.deepEqual(modules, []);
    assert.ok(!reportSignals.some(e => e.name === 'game_started' || e.name === 'game_opened'));
  }
});

test('pointer, focus and click share the first eligible game preparation', t => {
  const { state, scope } = fixture({}, {
    props: { activeEvent: { is_active: true, available_minigames: ['reaction', 'basketball'] } },
  });
  t.after(() => scope.stop());
  const loaded = [];
  for (const key of state.gameLoaders.keys()) state.gameLoaders.set(key, async () => loaded.push(key));
  state.prepareCatalog();
  state.prepareCatalog();
  state.openSheet('earn');
  assert.deepEqual(loaded, ['reaction']);
  assert.equal(state.activeGameId.value, null);
});

const shopMemory = { key: 'match_card', kind: 'match_card', cost: 15, title: 'Ricordo', owned: false };
const ownedMemory = { ...shopMemory, owned: true, event_id: 42, opponent: 'Rivali' };
const purchaseWallet = () => walletData({ wallet: 15, points: 50, catalog: [ownedMemory],
  collection: { items: [ownedMemory], badges: [], equipped_frame: '' } });

function rewardShop(t, purchaseFanItem, { registered = true, wallet = 30 } = {}) {
  const setup = fixture({ purchaseFanItem, fetchFanWallet: async () => ({ ok: true, data: purchaseWallet() }) });
  t.after(() => setup.scope.stop());
  const { state } = setup;
  state.resetReportTelemetry();
  state.isRegistered.value = registered;
  state.applyWallet(walletData({ wallet, points: 50, catalog: [shopMemory] }));
  state.activeSheet.value = 'spend';
  state.previewCollectible(shopMemory);
  return setup;
}

test('a single confirmed purchase replaces the preview once, refresh and inspection never celebrate', async t => {
  const receipt = deferred();
  let requests = 0;
  const { state, reportSignals, reportObservations } = rewardShop(t, () => { requests++; return receipt.promise; });
  const buying = state.redeem(shopMemory);
  await state.redeem(shopMemory);
  assert.equal(state.collectibleMotion.value, false);
  assert.equal(state.isCollectiblePreview.value, true);
  assert.equal(state.totalCoins.value, 30);
  receipt.resolve({ ok: true, data: purchaseWallet() });
  await buying;
  assert.equal(state.collectibleMotion.value, true);
  assert.equal(state.totalCoins.value, 15);
  assert.equal(state.participationPoints.value, 50);
  state.closeSheets();
  assert.equal(state.collectibleMotion.value, false);
  await state.openSheet('profile');
  state.inspectCollectible(ownedMemory);
  assert.equal(state.isCollectibleNew.value, false);
  state.closeCollectible();
  await flush();
  assert.equal(state.returnMemoryId.value, 42);
  await state.redeem(state.catalog.value[0]);
  assert.equal(requests, 1);
  assert.equal(reportSignals.filter(s => s.name === 'redemption_completed').length, 1);
  assert.equal(reportSignals.some(s => s.name.startsWith('sponsor_')), false);
  assert.deepEqual(reportObservations, []);
});

for (const [reason, options, status, registration] of [
  ['insufficient funds', { wallet: 14 }, 0, false],
  ['guest', { registered: false }, 0, true],
  ['expired session', {}, 401, true],
  ['failed purchase', {}, 503, false],
  ['missing item in receipt', {}, 200, false],
]) {
  test(`${reason} cannot activate a collectible reveal`, async t => {
    let calls = 0;
    const { state } = rewardShop(t, async () => {
      calls++;
      return { ok: status === 200, status, data: walletData({ wallet: 30, points: 50 }) };
    }, options);
    await state.redeem(shopMemory);
    assert.equal(calls, status ? 1 : 0);
    assert.equal(state.isRegistrationOpen.value, registration);
    assert.equal(state.isCollectibleNew.value, false);
    assert.equal(state.collectibleMotion.value, false);
    assert.equal(state.totalCoins.value, options.wallet ?? 30);
    assert.deepEqual(state.collection.value.items, []);
    if (status === 200 || status === 503) assert.ok(state.walletError.value);
  });
}

test('an idempotent server response opens an owned object without replaying acquisition', async t => {
  const { state, reportSignals } = rewardShop(t, async () => ({ ok: true, data: { ...purchaseWallet(), purchased: false } }));
  await state.redeem(shopMemory);
  assert.equal(state.isCollectiblePreview.value, false);
  assert.equal(state.isCollectibleNew.value, false);
  assert.equal(state.collectibleMotion.value, false);
  assert.ok(!reportSignals.some(e => e.name === 'redemption_completed'));
});

test('closing a preview in flight cannot reopen a sheet on purchase confirmation', async t => {
  const response = deferred();
  const { state } = rewardShop(t, () => response.promise);
  const purchase = state.redeem(shopMemory);
  state.closeSheets();
  state.openSheet('spend');
  response.resolve({ ok: true, data: purchaseWallet() });
  await purchase;
  assert.equal(state.activeSheet.value, 'spend');
  assert.equal(state.collectibleMotion.value, false);
  assert.equal(state.totalCoins.value, 15);
  assert.deepEqual(state.collection.value.items, [ownedMemory]);
});

test('frame removal and equip reflect only confirmed inventory and never trigger acquisition', async t => {
  const frame = { key: 'club_frame', kind: 'frame', event_id: 0 };
  const inventory = equipped => walletData({ wallet: 7, points: 54, collection: { items: [frame], equipped_frame: equipped } });
  let response;
  const { state, scope } = fixture({ equipFanItem: () => response.promise });
  t.after(() => scope.stop());
  state.applyWallet(inventory(''));
  for (const key of ['club_frame', '']) {
    response = deferred();
    const update = state.equipCollectionItem(key);
    assert.notEqual(state.equippedFrame.value, key);
    response.resolve({ ok: true, data: inventory(key) });
    await update;
    assert.equal(state.equippedFrame.value, key);
    assert.equal(state.collectibleMotion.value, false);
    assert.equal(state.totalCoins.value, 7);
    assert.equal(state.participationPoints.value, 54);
  }
});

test('only the confirmed crossing of the event goal unlocks a badge, once across rounds and restore', async t => {
  const { state, scope, window, reportSignals } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.journey.value = journey.normalizeJourney({ rewards: { quiz: 15 } });
  state.openGame('reaction');
  await state.onGameClaim({ coins: 90 });
  assert.equal(state.progress.value.earned, 25);
  assert.deepEqual(state.rewardCue.value, { from: 60, unlock: true, animate: true });
  await flush(); // The wallet accent is scheduled after the result sheet renders.
  assert.equal(state.walletPulse.value, true);
  state.closeSheets();
  assert.equal(state.rewardCue.value, null);
  assert.equal(state.walletPulse.value, false);
  assert.equal(window.timers.size, 0);
  state.openGame('reaction');
  await state.onGameClaim({ coins: 10 });
  assert.equal(state.progress.value.earned, 35);
  assert.equal(state.rewardCue.value.unlock, false);
  assert.equal(reportSignals.filter(s => s.name === 'game_reward_claimed').length, 2);
  const restored = fixture({}, { storage: window.storage });
  t.after(() => restored.scope.stop());
  restored.state.loadJourney();
  assert.equal(restored.state.progress.value.earned, 35);
  assert.equal(restored.state.rewardCue.value, null);
  assert.deepEqual(Object.keys(restored.state.journey.value).sort(), ['pendingVoteBonus', 'rewards']);
});

test('server ownership and restored totals prevent celebrating an old achievement', async t => {
  for (const known of [true, false]) {
    const { state, scope } = fixture({ claimFanJourneyReward: async () => ({ ok: true, data: {
      wallet: 25, coins_earned: 10, reward_amount: 10, reward_total: known ? 10 : 30,
    } }) });
    t.after(() => scope.stop());
    state.journey.value = journey.normalizeJourney({ rewards: { quiz: 15 } });
    if (known) state.applyWallet(walletData({ collection: { items: [], badges: [{ key: 'tifoso_attivo', event_id: 42 }] } }));
    state.openGame('reaction');
    await state.onGameClaim({ coins: 10 });
    assert.equal(state.progress.value.unlocked, true);
    assert.equal(state.rewardCue.value.unlock, false);
  }
});

test('a pending or failed vote bonus cannot unlock, retry is confirmed once with no sponsor signals', async t => {
  const retry = deferred();
  let calls = 0;
  const { state, scope, reportSignals } = fixture({ claimFanJourneyReward: () => ++calls === 1 ? { ok: false } : retry.promise });
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.journey.value = journey.normalizeJourney({ rewards: { quiz: 15 }, pendingVoteBonus: true });
  await state.retryVoteBonus({ inline: true });
  assert.equal(state.rewardCue.value, null);
  const receipt = state.retryVoteBonus({ inline: true });
  assert.equal(state.progress.value.unlocked, false);
  assert.equal(state.journey.value.pendingVoteBonus, true);
  retry.resolve({ ok: true, data: { wallet: 25, coins_earned: 10, reward_amount: 10 } });
  await receipt;
  assert.equal(state.rewardCue.value.unlock, true);
  assert.equal(state.journey.value.pendingVoteBonus, false);
  await state.retryVoteBonus({ inline: true });
  assert.equal(calls, 2);
  assert.equal(reportSignals.filter(s => s.name === 'vote_reward_claimed').length, 1);
  assert.equal(reportSignals.some(s => s.name.startsWith('sponsor_')), false);
});

test('motion changes clear all decorative work without changing a confirmed achievement', async t => {
  for (const initial of [false, true]) {
    const { state, scope, window } = fixture();
    t.after(() => scope.stop());
    window.matchMedia = () => ({ matches: initial });
    state.journey.value = journey.normalizeJourney({ rewards: { quiz: 15 } });
    state.openGame('reaction');
    await state.onGameClaim({ coins: 10 });
    assert.equal(state.rewardCue.value.animate, !initial);
    window.matchMedia = () => ({ matches: !initial });
    state.interruptRewards();
    assert.equal(state.rewardCue.value.animate, false);
    assert.equal(state.progress.value.unlocked, true);
    assert.equal(state.rewardCue.value.unlock, true);
    assert.equal(state.walletPulse.value, false);
    assert.deepEqual(state.coinFlights.value, []);
    assert.equal(window.timers.size, 0);
  }
});

test('backgrounding during a purchase keeps inventory without queuing a delayed celebration', async t => {
  const receipt = deferred();
  const { state } = rewardShop(t, () => receipt.promise);
  const purchase = state.redeem(shopMemory);
  state.interruptRewards();
  receipt.resolve({ ok: true, data: purchaseWallet() });
  await purchase;
  assert.equal(state.isCollectiblePreview.value, false);
  assert.equal(state.collectibleMotion.value, false);
  assert.equal(state.totalCoins.value, 15);
});

test('live game receipts preserve one unlock through consecutive and repeated credits', t => {
  const { state, scope, reportSignals } = fixture();
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.openGame('basketball');
  for (const n of [24, 25, 25, 26]) {
    state.onBasketballCredit({ event_id: 42, wallet: n, basketball_earned: n, coins_earned: 1 });
    assert.equal(state.rewardCue.value.unlock, n >= 25);
    if (n >= 25) assert.equal(state.rewardCue.value.from, 96);
  }
  assert.equal(reportSignals.filter(s => s.name === 'game_reward_claimed').length, 3);
  assert.equal(state.totalCoins.value, 26);
  state.closeGame();
  assert.equal(state.rewardCue.value, null);
});

test('a concurrent claim is ignored and a late response from a different scope has no effect', async t => {
  for (const change of [{ eventId: 43 }, { organizationSlug: 'other' }]) {
    const receipt = deferred();
    let claims = 0;
    const { state, scope, props } = fixture({ claimFanJourneyReward: () => { claims++; return receipt.promise; } });
    t.after(() => scope.stop());
    state.journey.value = journey.normalizeJourney({ rewards: { quiz: 15 } });
    state.openGame('reaction');
    const pending = state.onGameClaim({ coins: 10 });
    await state.onGameClaim({ coins: 10 });
    assert.equal(claims, 1);
    Object.assign(props, change);
    receipt.resolve({ ok: true, data: { wallet: 25, reward_amount: 10, coins_earned: 10 } });
    await pending;
    assert.equal(state.rewardCue.value, null);
    assert.equal(state.totalCoins.value, 0);
    assert.equal(state.progress.value.unlocked, false);
  }
});

test('closing a transitioning reward sheet cancels the pending coin flight but keeps the grant', async t => {
  const opening = deferred();
  const { state, scope, window } = fixture();
  t.after(() => scope.stop());
  state.voteResultEl.value = { closest: () => ({ getAnimations: () => [
    { transitionProperty: 'transform', finished: opening.promise },
  ] }) };
  state.walletEl.value = { getBoundingClientRect: () => assert.fail('an interrupted flight must not be measured') };
  state.openGame('reaction');
  await state.onGameClaim({ coins: 10 });
  await flush();
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.walletPulse.value, false);
  assert.deepEqual(state.coinFlights.value, []);
  state.closeSheets();
  opening.resolve();
  await flush();
  assert.equal(state.totalCoins.value, 10);
  assert.equal(state.rewardCue.value, null);
  assert.equal(state.walletPulse.value, false);
  assert.deepEqual(state.coinFlights.value, []);
  assert.equal(window.timers.size, 0);
});

test('a passive wallet update or a restored bonus with no new credit never starts a reward', async t => {
  const { state, scope } = fixture({ claimFanJourneyReward: async () => ({ ok: true, data: {
    wallet: 25, coins_earned: 0, reward_amount: 10,
  } }) });
  t.after(() => scope.stop());
  state.journey.value = journey.normalizeJourney({ rewards: { quiz: 15 }, pendingVoteBonus: true });
  await state.retryVoteBonus({ inline: true });
  assert.equal(state.progress.value.unlocked, true);
  assert.equal(state.rewardCue.value, null);
  state.applyWallet(walletData({ wallet: 35, points: 90, collection: {
    items: [], badges: [{ key: 'tifoso_attivo', event_id: 42 }],
  } }));
  assert.equal(state.rewardCue.value, null);
  assert.equal(state.totalCoins.value, 35);
  assert.equal(state.progress.value.earned, 25);
});

test('Escape dismisses shop purchases and returns an inspected memory to the expanded profile', async t => {
  const { state } = rewardShop(t, async () => ({ ok: true, data: purchaseWallet() }));
  await state.redeem(shopMemory);
  state.onKeydown({ key: 'Escape' });
  assert.equal(state.activeSheet.value, '');
  assert.equal(state.collectibleMotion.value, false);
  await state.openSheet('profile');
  state.inspectCollectible(ownedMemory);
  state.onKeydown({ key: 'Escape' });
  await flush();
  assert.equal(state.activeSheet.value, 'profile');
  assert.equal(state.returnMemoryId.value, 42);
});

test('contextual feedback follows successful profile writes and expires on panel or event changes', async t => {
  const { state, scope, props } = fixture({ updateFanNickname: async () => ({ ok: true }) });
  t.after(() => scope.stop());
  state.activeSheet.value = 'profile';
  state.nicknameDraft.value = 'XY';
  await state.submitNickname();
  assert.ok(state.nicknameError.value);
  assert.equal(state.feedback.value, null);
  state.nicknameDraft.value = 'Fan21';
  await state.submitNickname();
  assert.equal(state.feedback.value.type, 'success');
  state.closeSheets();
  assert.equal(state.feedback.value, null);
  state.notify('OK');
  props.eventId = 78;
  assert.equal(state.feedback.value, null);
});

test('a late profile confirmation cannot show over another sheet or a sponsored or reward experience', async t => {
  const pending = deferred();
  const { state, scope } = fixture({ updateFanNickname: () => pending.promise });
  t.after(() => scope.stop());
  state.activeSheet.value = 'profile';
  state.nicknameDraft.value = 'Fan21';
  const save = state.submitNickname();
  state.closeSheets();
  pending.resolve({ ok: true });
  await save;
  assert.equal(state.feedback.value, null);
  state.notify('OK');
  state.rewardCue.value = { unlock: true };
  assert.equal(state.feedback.value, null);
  state.notify('Info');
  state.homeVoteFlight.value = { player: {} };
  assert.equal(state.feedback.value, null);
});

test('the live ranking keeps server ranks on ties, updates consecutively and clears a previous tab immediately', async t => {
  let ranking = [{ name: 'A', rank: 2, points: 10 }, { name: 'B', rank: 1, points: 10 }];
  const { state, scope } = fixture({ apiClient: { get: async () => ({ data: { ranking } }) } });
  t.after(() => scope.stop());
  state.openLeaderboard();
  await flush();
  assert.deepEqual(state.leaderboardRows.value.map(row => row.name), ['B', 'A']);
  ranking = [{ name: 'C', rank: 1, points: 20 }, { name: 'B', rank: 2, points: 10 }];
  await state.refreshLeaderboard();
  assert.deepEqual(state.rankKeys.value, ['name:C', 'name:B']);
  const loading = state.selectLeaderboardPeriod('general');
  assert.deepEqual(state.leaderboardRows.value, []);
  await loading;
  assert.equal(state.leaderboardRows.value[1].points, 10);
});

test('EventSource recovery stays local to the current leaderboard without new requests or analytics', async t => {
  const sources = [];
  const original = globalThis.EventSource;
  globalThis.EventSource = class {
    constructor() { sources.push(this); }
    close() { this.closed = true; }
  };
  t.after(() => {
    if (original) globalThis.EventSource = original;
    else delete globalThis.EventSource;
  });
  const requests = [];
  const { state, scope, reportSignals } = fixture({ apiClient: { get: async path => {
    requests.push(path);
    return { data: { ranking: [] } };
  } } });
  t.after(() => { state.stopCoinsStream(); scope.stop(); });
  state.resetReportTelemetry();
  state.activeSheet.value = 'leaderboard';
  await flush();
  const priorRequests = requests.length;
  state.startCoinsStream();
  const stream = sources[0];
  const initial = reportSignals.length;
  stream.onopen();
  assert.equal(state.feedback.value, null);
  stream.onerror();
  assert.equal(state.streamInterrupted.value, true);
  stream.onopen();
  const recovery = state.feedback.value;
  assert.equal(recovery.type, 'info');
  stream.onopen();
  assert.equal(state.feedback.value, recovery);
  assert.equal(requests.length, priorRequests);
  assert.equal(sources.length, 1);
  assert.equal(reportSignals.length, initial);
  stream.onmessage();
  await flush();
  assert.deepEqual(requests.slice(priorRequests), ['/events/42/coins-leaderboard']);
  state.closeSheets();
  state.stopCoinsStream();
  stream.onerror();
  stream.onopen();
  assert.equal(stream.closed, true);
  assert.equal(state.feedback.value, null);
  assert.equal(state.streamInterrupted.value, false);
});

test('frame feedback requires confirmed ownership and does not duplicate reward signals', async t => {
  const inventory = equipped => walletData({ wallet: 12, points: 43, collection: {
    items: [{ key: 'club_frame', kind: 'frame', event_id: 0 }], equipped_frame: equipped,
  } });
  let response;
  const { state, scope, reportSignals } = fixture({ equipFanItem: () => response.promise });
  t.after(() => scope.stop());
  state.resetReportTelemetry();
  state.activeSheet.value = 'profile';
  state.applyWallet(inventory(''));
  for (const key of ['club_frame', '']) {
    response = deferred();
    const update = state.equipCollectionItem(key);
    assert.equal(state.feedback.value, null);
    response.resolve({ ok: true, data: inventory(key) });
    await update;
    assert.equal(state.feedback.value.message, key ? 'Cornice indossata' : 'Cornice rimossa');
    state.dismiss();
    assert.equal(state.rewardCue.value, null);
  }
  assert.equal(reportSignals.filter(s => s.name === 'frame_equipped').length, 2);
  assert.equal(reportSignals.some(s => s.name.startsWith('sponsor') || s.name.startsWith('redemption')), false);
});
