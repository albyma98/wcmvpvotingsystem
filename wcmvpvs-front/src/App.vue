<template>
  <div class="app-shell">
    <section v-if="appView === 'club-not-found'" class="club-domain-not-found"><h1>Pagina non trovata</h1><a href="/">Torna alla home del club</a></section>
    <OrganizationArena v-else-if="appView === 'arena'" :key="organizationSlug" :slug="organizationSlug" />
    <AdminLottery v-else-if="appView === 'lottery'" />
    <MasterWorkspace v-else-if="appView === 'master-v2'" :current-path="currentPath" @navigate="navigateTo" />
    <MasterPortal v-else-if="appView === 'master'" />
    <AdminV2App v-else-if="appView === 'admin-v2'" :key="organizationSlug" :organization-slug="organizationSlug" :current-path="currentPath" />
    <AdminPortal v-else-if="appView === 'portal'" :organization-slug="organizationSlug" />
    <TicketValidationView v-else-if="appView === 'ticket-validation'" />
    <CashLanding v-else-if="appView === 'landing'" />
    <PartnerPortal
      v-else-if="appView === 'partner'"
      :current-path="currentPath"
      :current-search="currentSearch"
    />
    <FanMerchShop
      v-else-if="appView === 'fan-merch'"
      :key="organizationSlug"
      :slug="organizationSlug"
      :route="fanMerchRoute"
      :search="currentSearch"
      @navigate="navigateTo"
    />
    <template v-else-if="appView === 'newui'">
      <LiveExperienceHome
        :event-id="resolvedEventId"
        :team-name="newUiTeamName"
        :team-logo-url="newUiTeamLogoUrl"
        :match-label="newUiMatchLabel"
        :voted-player-image-url="newUiSelectedPlayerImageUrl"
        :voted-player-name="newUiSelectedPlayerName"
        :voted-player-last-name="newUiSelectedPlayerLastName"
        :voted-player-number="newUiSelectedPlayerNumber"
        :registration-prompt-signal="newUiRegistrationPromptSignal"
        :active-event="activeEvent"
        @feature-select="handleNewUiFeatureSelect"
      />
      <NewUiVoteModal
        v-if="showNewUiVoteModal"
        :event-id="resolvedEventId"
        @close="showNewUiVoteModal = false"
        @voted="handleNewUiPlayerVoted"
      />
    </template>
    <template v-else-if="appView === 'newui-cento'">
      <FanHomeSplash
        v-if="!fanPresented" :key="organizationSlug"
        :colors="fanHomeBrand.colors"
        :logo-url="fanHomeBrand.logoUrl"
        :name="fanHomeBrand.name"
        @minimum-duration-elapsed="hasSplashMinimumElapsed = true"
      />
      <FanLiveCento
        :inert="!fanPresented"
        :aria-hidden="!fanPresented || undefined"
        :initial-data-ready="hasCheckedActiveEvent && !isFetchingActiveEvent"
        :presentation-ready="fanPresented"
        :organization-slug="organizationSlug"
        :event-id="resolvedEventId"
        :team-name="newUiTeamName"
        :team-logo-url="newUiTeamLogoUrl"
        :match-label="newUiMatchLabel"
        :voted-player-image-url="newUiSelectedPlayerImageUrl"
        :voted-player-name="newUiSelectedPlayerName"
        :voted-player-last-name="newUiSelectedPlayerLastName"
        :voted-player-number="newUiSelectedPlayerNumber"
        :registration-prompt-signal="newUiRegistrationPromptSignal"
        :active-event="activeEvent"
        :active-event-error="activeEventError"
        @retry-active-event="fetchActiveEvent"
        @vote-restored="restoreFanVote"
        @brand-change="fanHomeBrand = $event"
        @feature-select="handleNewUiFeatureSelect"
      />
      <NewUiVoteModal
        v-if="showNewUiVoteModal"
        :event-id="resolvedEventId"
        @close="showNewUiVoteModal = false"
        @voted="handleNewUiPlayerVoted"
      />
    </template>
    <ClubAdminPortal
      v-else-if="appView === 'club-admin'"
      :slug="clubSlug"
      :custom-domain="Boolean(domainClub)"
    />
    <ClubMVPView
      v-else-if="appView === 'club-mvp'"
      :key="currentPath"
      :slug="clubSlug"
      :match-id="mvpRoute.matchId"
      :custom-domain="Boolean(domainClub)"
    />
    <ClubHomeView
      v-else-if="appView === 'club'"
      :slug="clubSlug"
      :team-slug="clubTeamSlug"
      :custom-domain="Boolean(domainClub)"
      :section="clubSection"
      :search="currentSearch"
      @navigate="navigateTo"
    />
    <TournamentAdminPortal
      v-else-if="appView === 'tournament-admin'"
      :slug="tournamentAdminSlug"
    />
    <OperatorConsole
      v-else-if="appView === 'operator'"
      :token="operatorToken"
    />
    <ScoreboardProjection
      v-else-if="appView === 'projection'"
      :slug="projectionSlug"
      :court="projectionCourt"
    />
    <TournamentSectionView
      v-else-if="appView === 'tournament' && tournamentSection"
      :slug="tournamentSlug"
      :section="tournamentSection"
      @navigate="navigateTo"
    />
    <TournamentHomeView
      v-else-if="appView === 'tournament'"
      :slug="tournamentSlug"
      @navigate="navigateTo"
    />
    <DevStackItDemo v-else-if="appView === 'dev-stack-it'" />
    <VoteScreen
      v-else
      :event-id="resolvedEventId"
      :active-event="activeEvent"
      :active-event-checked="hasCheckedActiveEvent"
      :loading-active-event="isFetchingActiveEvent"
    />

  </div>
</template>

<script setup>
import { computed, defineAsyncComponent, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import FanEntryError from './components/FanEntryError.vue';

// These entries used to be part of the shell, whose failure already had a
// reload action. Keep that recovery path if an old chunk is no longer served.
function lazyFanEntry(loader) {
  return defineAsyncComponent({ loader, errorComponent: FanEntryError, timeout: 15000 });
}
const VoteScreen = lazyFanEntry(() => import('./components/VoteScreen.vue'));
const LiveExperienceHome = lazyFanEntry(() => import('./views/LiveExperienceHome.vue'));
const NewUiVoteModal = lazyFanEntry(() => import('./components/NewUiVoteModal.vue'));
import FanHomeSplash from './components/FanHomeSplash.vue';

// Dev playground components
const DevStackItDemo = defineAsyncComponent(() => import('./views/DevStackItDemo.vue'));
const OrganizationArena = defineAsyncComponent(() => import('./arena/OrganizationArena.vue'));

// Layout fan alternativo (/:slug/new), caricato solo quando serve.
const FanLiveCento = defineAsyncComponent(() => import('./views/FanLiveCento.vue'));
const FanMerchShop = defineAsyncComponent(() => import('./merch/FanMerchShop.vue'));

// Tournament Mode — caricato solo su /t/:slug, così il bundle del torneo
// non pesa sul time-to-interactive dell'app club (deep-link da QR in arena).
const TournamentHomeView = defineAsyncComponent(() => import('./views/TournamentHomeView.vue'));
const TournamentAdminPortal = defineAsyncComponent(() => import('./views/TournamentAdminPortal.vue'));
const OperatorConsole = defineAsyncComponent(() => import('./views/OperatorConsole.vue'));
const ScoreboardProjection = defineAsyncComponent(() => import('./views/ScoreboardProjection.vue'));
const TournamentSectionView = defineAsyncComponent(() => import('./views/TournamentSectionView.vue'));

// Club Hub — verticale annuale multi-squadra, separato da Live e Tournament.
const ClubHomeView = defineAsyncComponent(() => import('./views/ClubHomeView.vue'));
const ClubAdminPortal = defineAsyncComponent(() => import('./views/ClubAdminPortal.vue'));
const ClubMVPView = defineAsyncComponent(() => import('./views/ClubMVPView.vue'));

// Admin components loaded only when the URL matches an admin route
const AdminPortal = defineAsyncComponent(() => import('./components/AdminPortal.vue'));
const AdminV2App = defineAsyncComponent(() => import('./admin-v2/AdminV2App.vue'));
const MasterPortal = defineAsyncComponent(() => import('./components/MasterPortal.vue'));
const MasterWorkspace = defineAsyncComponent(() => import('./master-v2/MasterWorkspace.vue'));
const AdminLottery = defineAsyncComponent(() => import('./components/AdminLottery.vue'));
const PartnerPortal = defineAsyncComponent(() => import('./components/PartnerPortal.vue'));
const TicketValidationView = defineAsyncComponent(() => import('./components/TicketValidationView.vue'));
const CashLanding = defineAsyncComponent(() => import('./components/CashLanding.vue'));
import { apiClient, fetchVoteStatus, setMatchdayObservation } from './api';
import { clubDomainRoute, clubMVPEntryRoute } from './clubDomain';
import { readAdminV2Route } from './admin-v2/router/routes';
import { isMasterWorkspacePath } from './master-v2/routes';
import { readFanMerchRoute } from './merch/shopModel';

function readEventId(search) {
  const params = new URLSearchParams(search || '');
  const raw = params.get('eventId') ?? params.get('eventID');
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

const currentPath = ref(typeof window !== 'undefined' ? window.location.pathname : '/');
const currentSearch = ref(typeof window !== 'undefined' ? window.location.search : '');
const currentEventId = ref(typeof window !== 'undefined' ? readEventId(window.location.search) : undefined);
const fanMerchRoute = computed(() => readFanMerchRoute(currentPath.value));
const domainClub = inject('clubDomain', null);
const domainRoute = computed(() => clubDomainRoute(domainClub, currentPath.value));
const activeEvent = ref(null);
const activeEventError = ref(false);
const isFetchingActiveEvent = ref(false);
const hasCheckedActiveEvent = ref(false);
const hasSplashMinimumElapsed = ref(false);
const fanHomeBrand = ref({});
const fanPresented = computed(() => hasSplashMinimumElapsed.value && Boolean(fanHomeBrand.value.colors));

const pathSegments = computed(() =>
  currentPath.value
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean),
);

const isClubPath = computed(() => pathSegments.value[0] === 'club' && pathSegments.value.length >= 2);
const isClubAdminPath = computed(() => pathSegments.value[0] === 'club-admin' && pathSegments.value.length >= 2);
const clubSlug = computed(() =>
  domainRoute.value?.clubSlug || (isClubPath.value || isClubAdminPath.value ? pathSegments.value[1] : ''),
);
const clubTeamSlug = computed(() =>
  domainRoute.value?.teamSlug || (isClubPath.value && pathSegments.value[2] === 'team' ? (pathSegments.value[3] ?? '') : ''),
);
const clubSection = computed(() => {
  if (domainRoute.value) return domainRoute.value.section || '';
  const section = pathSegments.value[2];
  return isClubPath.value && pathSegments.value.length === 3 && ['galleria', 'annunci'].includes(section) ? section : '';
});
const mvpRoute = computed(() => clubMVPEntryRoute(domainClub, currentPath.value));

const isNewUiPath = computed(() => {
  const segments = pathSegments.value;
  if (!segments.length) {
    return false;
  }
  return segments[0] === 'newui' || segments[segments.length - 1] === 'newui';
});

// /:slug/new → layout fan alternativo (FanLiveCento), variante di newui.
const isNewUiCentoPath = computed(() => {
  const segments = pathSegments.value;
  return segments.length >= 1 && segments[segments.length - 1] === 'new';
});

const isNewUiLikeView = (view) => view === 'newui' || view === 'newui-cento';

const organizationSlug = computed(() => {
  if (pathSegments.value.length) {
    if (isNewUiPath.value) {
      if (pathSegments.value[0] === 'newui') {
        return pathSegments.value[1] ?? '';
      }
      if (pathSegments.value[pathSegments.value.length - 1] === 'newui') {
        return pathSegments.value[0] ?? '';
      }
    }

    if (
      pathSegments.value[0] !== 'admin' &&
      pathSegments.value[0] !== 'partner'
    ) {
      return pathSegments.value[0];
    }
  }

  const params = new URLSearchParams(currentSearch.value || '');
  const fromQuery =
    params.get('organization_slug') || params.get('org') || params.get('organization') || '';
  return fromQuery.trim();
});

const isTournamentPath = computed(
  () => pathSegments.value[0] === 't' && pathSegments.value.length >= 2,
);
// /ta/:slug → pannello admin del torneo (mondo parallelo alle società)
const isTournamentAdminPath = computed(
  () => pathSegments.value[0] === 'ta' && pathSegments.value.length >= 2,
);
const tournamentAdminSlug = computed(() =>
  isTournamentAdminPath.value ? pathSegments.value[1] : '',
);
// /op/:token → console operatore campo (magic link + PIN)
const isOperatorPath = computed(
  () => pathSegments.value[0] === 'op' && pathSegments.value.length >= 2,
);
const operatorToken = computed(() =>
  isOperatorPath.value ? pathSegments.value[1] : '',
);
// /proietta/:slug/:court → tabellone da proiettare (pubblico, full-screen)
const isProjectionPath = computed(
  () => pathSegments.value[0] === 'proietta' && pathSegments.value.length >= 2,
);
const projectionSlug = computed(() =>
  isProjectionPath.value ? pathSegments.value[1] : '',
);
const projectionCourt = computed(() =>
  isProjectionPath.value ? decodeURIComponent(pathSegments.value[2] ?? '') : '',
);
const tournamentSlug = computed(() =>
  isTournamentPath.value ? pathSegments.value[1] : '',
);
const tournamentSection = computed(() =>
  isTournamentPath.value ? (pathSegments.value[2] ?? '') : '',
);

const appView = computed(() => {
  if (pathSegments.value.length === 2 && pathSegments.value[1] === 'arena' && !['admin', 't', 'ta', 'club', 'club-admin', 'operator', 'proietta', 'partner'].includes(pathSegments.value[0])) return 'arena';
  if (domainRoute.value) return domainRoute.value.view;
  if (currentPath.value === '/dev/stack-it-demo') {
    return 'dev-stack-it';
  }
  // /t/:slug è il deep-link del torneo: view full-screen autonoma, nessuna
  // chrome dell'app club (App.vue non ha header/nav globali: "bare" è implicito).
  if (isOperatorPath.value) {
    return 'operator';
  }
  if (isProjectionPath.value) {
    return 'projection';
  }
  if (isClubAdminPath.value) {
    return 'club-admin';
  }
  if (isClubPath.value) {
    return mvpRoute.value ? 'club-mvp' : 'club';
  }
  if (isTournamentAdminPath.value) {
    return 'tournament-admin';
  }
  if (isTournamentPath.value) {
    return 'tournament';
  }
  if (isMasterWorkspacePath(currentPath.value)) return 'master-v2';
  if (currentPath.value.startsWith('/admin/master')) {
    return 'master';
  }
  if (readAdminV2Route(currentPath.value)) return 'admin-v2';
  const hasOrganizationLotteryRoute =
    pathSegments.value.length >= 3 &&
    pathSegments.value[1] === 'admin' &&
    pathSegments.value[2] === 'lottery';
  if (currentPath.value.startsWith('/admin/lottery') || hasOrganizationLotteryRoute) {
    return 'lottery';
  }
  if (pathSegments.value.length >= 2 && pathSegments.value[1] === 'admin') {
    return 'portal';
  }
  if (currentPath.value.startsWith('/admin')) {
    return 'portal';
  }
  if (currentPath.value.startsWith('/lottery/validate')) {
    return 'ticket-validation';
  }
  if (currentPath.value.startsWith('/welcome')) {
    return 'landing';
  }
  if (currentPath.value.includes('/partner')) {
    return 'partner';
  }
  if (fanMerchRoute.value) {
    return 'fan-merch';
  }
  if (isNewUiCentoPath.value) {
    return 'newui-cento';
  }
  if (isNewUiPath.value) {
    return 'newui';
  }
  return 'public';
});

const resolvedEventId = computed(() => currentEventId.value ?? activeEvent.value?.id);
const newUiTeamName = computed(() => {
  const organizationName = String(activeEvent.value?.organization_name || '').trim();
  if (organizationName) {
    return organizationName;
  }

  const fallbackName = String(activeEvent.value?.team1_name || '').trim();
  return fallbackName || 'TEAM';
});
const newUiTeamLogoUrl = computed(() => {
  const directLogo = String(
    activeEvent.value?.organization_logo_url ||
      activeEvent.value?.logo_url ||
      activeEvent.value?.organization?.logo_url ||
      '',
  ).trim();

  return directLogo;
});
const newUiMatchLabel = computed(() => {
  const homeTeamName = String(activeEvent.value?.team1_name || '').trim();
  const awayTeamName = String(activeEvent.value?.team2_name || '').trim();

  if (homeTeamName && awayTeamName) {
    return `${homeTeamName} - ${awayTeamName}`;
  }

  return 'Vota • Gioca • Vinci • Partecipa';
});

const showNewUiVoteModal = ref(false);
const newUiSelectedPlayer = ref(null);
const newUiRegistrationPromptSignal = ref(0);

const NEW_UI_VOTE_STORAGE_KEY = 'newui:voted-player';

function sanitizeStoredPlayer(candidate) {
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const id = Number(candidate.id);
  if (!Number.isFinite(id) || id <= 0) {
    return null;
  }

  return {
    id,
    name: typeof candidate.name === 'string' ? candidate.name : '',
    lastName: typeof candidate.lastName === 'string' ? candidate.lastName : '',
    number: candidate.number == null ? '' : String(candidate.number),
    avatar: typeof candidate.avatar === 'string' ? candidate.avatar : '',
  };
}

function readStoredVotedPlayer(eventId) {
  if (typeof window === 'undefined' || !eventId) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(`${NEW_UI_VOTE_STORAGE_KEY}:${eventId}`);
    if (!raw) {
      return null;
    }
    return sanitizeStoredPlayer(JSON.parse(raw));
  } catch (error) {
    return null;
  }
}

function writeStoredVotedPlayer(eventId, player) {
  if (typeof window === 'undefined' || !eventId) {
    return;
  }

  if (!player) {
    window.localStorage.removeItem(`${NEW_UI_VOTE_STORAGE_KEY}:${eventId}`);
    return;
  }

  try {
    window.localStorage.setItem(`${NEW_UI_VOTE_STORAGE_KEY}:${eventId}`, JSON.stringify(player));
  } catch (error) {
    // no-op: localStorage may be unavailable on some browsers
  }
}

const newUiSelectedPlayerImageUrl = computed(() =>
  typeof newUiSelectedPlayer.value?.avatar === 'string' ? newUiSelectedPlayer.value.avatar : '',
);
const newUiSelectedPlayerName = computed(() =>
  typeof newUiSelectedPlayer.value?.name === 'string' ? newUiSelectedPlayer.value.name : '',
);
const newUiSelectedPlayerLastName = computed(() =>
  typeof newUiSelectedPlayer.value?.lastName === 'string' ? newUiSelectedPlayer.value.lastName : '',
);
const newUiSelectedPlayerNumber = computed(() =>
  newUiSelectedPlayer.value?.number == null ? '' : String(newUiSelectedPlayer.value.number),
);

function handlePopState() {
  currentPath.value = window.location.pathname;
  currentSearch.value = window.location.search;
  currentEventId.value = readEventId(window.location.search);

  if (appView.value === 'public') {
    fetchActiveEvent();
  }
}

function handleNewUiFeatureSelect(featureId) {
  if (featureId === 'vote-mvp') {
    showNewUiVoteModal.value = true;
  }
}

function handleNewUiPlayerVoted(player) {
  if (!player) {
    return;
  }
  newUiSelectedPlayer.value = sanitizeStoredPlayer(player) || player;
  writeStoredVotedPlayer(resolvedEventId.value, newUiSelectedPlayer.value);
  showNewUiVoteModal.value = false;
  newUiRegistrationPromptSignal.value += 1;
}

function storedRosterPlayer(players, playerId) {
  const selected = players.find((player) => Number(player?.id) === Number(playerId));
  if (!selected) {
    return null;
  }
  const fullName = [String(selected?.first_name || '').trim(), String(selected?.last_name || '').trim()]
    .filter(Boolean)
    .join(' ')
    .trim();
  return sanitizeStoredPlayer({
    id: Number(selected.id),
    name: fullName,
    lastName: String(selected?.last_name || '').trim(),
    number: selected?.jersey_number == null ? '' : String(selected.jersey_number),
    avatar: String(selected?.image_url || '').trim(),
  });
}

// /new already requests both the roster and vote status. Keep the existing
// storage format, and never erase a saved selection on a failed status read.
function restoreFanVote({ eventId, playerId, hasVoted, players }) {
  if (appView.value !== 'newui-cento' || eventId !== resolvedEventId.value) return;
  const stored = readStoredVotedPlayer(eventId);
  if (!hasVoted) {
    newUiSelectedPlayer.value = null;
    writeStoredVotedPlayer(eventId, null);
  } else if (stored?.id === playerId) {
    newUiSelectedPlayer.value = stored;
  } else {
    const player = storedRosterPlayer(players, playerId);
    if (player) {
      newUiSelectedPlayer.value = player;
      writeStoredVotedPlayer(eventId, player);
    }
  }
}

async function fetchNewUiPlayerById(playerId) {
  if (!playerId) {
    return null;
  }

  try {
    const { data } = await apiClient.get('/public/players');
    const players = Array.isArray(data?.players) ? data.players : Array.isArray(data) ? data : [];
    return storedRosterPlayer(players, playerId);
  } catch (error) {
    console.error('Impossibile caricare il giocatore votato per newui', error);
    return null;
  }
}

async function hydrateNewUiVote() {
  if (!isNewUiLikeView(appView.value) || !resolvedEventId.value) {
    newUiSelectedPlayer.value = null;
    return;
  }

  const eventId = resolvedEventId.value;
  const view = appView.value;
  const slug = organizationSlug.value;
  const storedPlayer = readStoredVotedPlayer(eventId);
  if (storedPlayer) {
    newUiSelectedPlayer.value = storedPlayer;
  }

  const voteStatus = await fetchVoteStatus(eventId);
  if (eventId !== resolvedEventId.value || view !== appView.value || slug !== organizationSlug.value) return;
  if (!voteStatus?.ok || !voteStatus.hasVoted || !voteStatus.playerId) {
    if (!voteStatus?.hasVoted) {
      newUiSelectedPlayer.value = null;
      writeStoredVotedPlayer(eventId, null);
    }
    return;
  }

  if (storedPlayer?.id === voteStatus.playerId) {
    return;
  }

  const playerFromApi = await fetchNewUiPlayerById(voteStatus.playerId);
  if (eventId !== resolvedEventId.value || view !== appView.value || slug !== organizationSlug.value) return;
  if (playerFromApi) {
    newUiSelectedPlayer.value = playerFromApi;
    writeStoredVotedPlayer(eventId, playerFromApi);
  }
}

async function fetchActiveEvent() {
  if (appView.value !== 'public' && !isNewUiLikeView(appView.value)) {
    return;
  }

  if (isFetchingActiveEvent.value) {
    return;
  }

  const view = appView.value;
  const slug = organizationSlug.value;
  const stillCurrent = () => view === appView.value && slug === organizationSlug.value;
  isFetchingActiveEvent.value = true;
  activeEventError.value = false;
  hasCheckedActiveEvent.value = false;
  try {
    const matchday = view === 'newui-cento';
    const { data } = await apiClient.get('/active-event', matchday ? { params: { matchday: '1' }, timeout: 9000 } : undefined);
    if (!stillCurrent()) return;
    if (matchday) {
      setMatchdayObservation(slug, Number(data?.id), data?.matchday_grant);
    }
    activeEvent.value = data ?? null;
    // Keep this match addressable for the recap after the admin closes it.
    if (appView.value === 'newui-cento' && data?.id && !currentEventId.value && typeof window !== 'undefined') {
      const matchUrl = new URL(window.location.href);
      matchUrl.searchParams.set('eventId', String(data.id));
      window.history.replaceState(window.history.state, '', matchUrl);
      currentSearch.value = matchUrl.search;
      currentEventId.value = data.id;
    }
  } catch (error) {
    if (!stillCurrent()) return;
    if (error?.response?.status === 204 || error?.response?.status === 404) {
      activeEvent.value = null;
    } else {
      console.error('Impossibile recuperare l\'evento attivo', error);
      activeEvent.value = null;
      activeEventError.value = true;
    }
  } finally {
    isFetchingActiveEvent.value = false;
    if (stillCurrent()) hasCheckedActiveEvent.value = true;
    else if (appView.value === 'public' || isNewUiLikeView(appView.value)) void fetchActiveEvent();
  }
}

function navigateTo(path, replace = false) {
  if (typeof window === 'undefined') {
    currentPath.value = path || '/';
    currentSearch.value = '';
    currentEventId.value = undefined;
    return;
  }

  try {
    const target = new URL(path, window.location.origin);
    if (replace) {
      window.history.replaceState({}, '', target);
    } else {
      window.history.pushState({}, '', target);
    }
    currentPath.value = target.pathname;
    currentSearch.value = target.search;
    currentEventId.value = readEventId(target.search);
  } catch (error) {
    console.error('Navigazione non riuscita', error);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('popstate'));
  }
}

onMounted(() => {
  window.addEventListener('popstate', handlePopState, { passive: true });
  if (appView.value === 'public' || isNewUiLikeView(appView.value)) {
    fetchActiveEvent();
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('popstate', handlePopState);
});

watch([appView, organizationSlug], ([view]) => {
  setMatchdayObservation('', 0, '');
  activeEvent.value = null;
  hasSplashMinimumElapsed.value = false;
  fanHomeBrand.value = {};
  if (view === 'public' || isNewUiLikeView(view)) {
    fetchActiveEvent();
  } else {
    hasCheckedActiveEvent.value = false;
  }
});

watch(
  [appView, resolvedEventId, organizationSlug],
  ([view]) => {
    if (view === 'newui-cento') newUiSelectedPlayer.value = null;
    else void hydrateNewUiVote();
  },
  { immediate: true },
);
</script>

<style scoped>
.club-domain-not-found{padding:48px 24px;text-align:center}.club-domain-not-found a{display:inline-block;margin-top:20px;text-decoration:underline}
.app-shell {
  min-height: 100vh;
  background: linear-gradient(180deg, #0f172a 0%, #1e293b 50%, #0f172a 100%);
}
</style>
