<script setup>
import { nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import { apiClient, getFanSessionToken } from '../api';

const props = defineProps({
  slug: String,
  registered: Boolean,
  visible: Boolean,
  profileHost: Object,
  focusFallback: Object,
});

const state = ref(null);
const phase = ref('');
const busy = ref(false);
const error = ref('');
const loadError = ref(false);
const banner = ref(null);
const dialog = ref(null);
const title = ref(null);
const titleId = useId();
const descriptionId = useId();
const bannerTitle = useId();
let scope;
let observer;
let trigger;

function request(current, method = 'get', suffix = '', data) {
  return apiClient({
    url: '/fan/fan-stories' + suffix, method, data, timeout: 10000,
    headers: { 'X-Organization-Slug': current.slug, 'X-Fan-Session': current.token },
    signal: current.controller.signal,
  }).then(response => response.data);
}

async function load(current = scope) {
  if (!current?.token) return;
  loadError.value = false;
  try {
    const data = await request(current);
    if (current === scope) state.value = data;
    return data;
  } catch (failure) {
    if (current === scope && failure.response?.status !== 401) loadError.value = true;
    return null;
  }
}

watch(() => [props.slug, props.registered], ([slug]) => {
  let token = '';
  try { if (slug) token = getFanSessionToken(slug); } catch { /* Storage unavailable. */ }
  if (scope?.slug === slug && scope?.token === token) return;
  scope?.controller.abort();
  scope = { slug, token, controller: new AbortController(), viewed: false };
  if (dialog.value?.open) dialog.value.close();
  phase.value = '';
  state.value = null;
  busy.value = false;
  error.value = '';
  loadError.value = false;
  void load();
}, { immediate: true });

async function track(event) {
  try {
    await request(scope, 'post', '/signals', { event });
  } catch { /* Measurement must not interrupt participation. */ }
}

watch(() => [banner.value, props.visible], ([element, visible]) => {
  observer?.disconnect();
  if (!element || !visible || scope?.viewed || typeof IntersectionObserver === 'undefined') return;
  const current = scope;
  observer = new IntersectionObserver(([entry]) => {
    if (current !== scope || current.viewed || !entry.isIntersecting || entry.intersectionRatio < 0.5) return;
    observer.disconnect();
    current.viewed = true;
    void track('fan_stories_banner_viewed');
  }, { threshold: 0.5 });
  observer.observe(element);
}, { flush: 'post' });

onBeforeUnmount(() => {
  scope?.controller.abort();
  observer?.disconnect();
  if (dialog.value?.open) dialog.value.close();
  scope = null;
});

async function open(mode, event) {
  if (phase.value || busy.value) return;
  if (mode === 'join' && !state.value?.banner_visible) return;
  if (mode === 'withdraw' && !state.value?.can_withdraw) return;
  trigger = event.currentTarget;
  phase.value = mode;
  error.value = '';
  dialog.value.showModal();
  if (mode === 'join') void track('fan_stories_banner_clicked');
  await nextTick();
  title.value?.focus();
}

async function close(notNow = false) {
  if (busy.value) return;
  if (notNow && phase.value === 'join') void track('fan_stories_not_now_clicked');
  dialog.value.close();
  phase.value = '';
  await nextTick();
  (trigger?.isConnected ? trigger : props.focusFallback)?.focus();
}

async function submit(mode) {
  if (busy.value) return;
  const current = scope;
  const joining = mode === 'join';
  const documents = state.value?.documents;
  if (joining && !documents) return;
  busy.value = true;
  error.value = '';
  try {
    await request(current, joining ? 'post' : 'delete', '', joining ? {
      privacy_version: documents.privacy_version,
      consent_version: documents.consent_version,
    } : undefined);
    if (scope !== current) return;
    state.value = { banner_visible: false, can_withdraw: joining, status: joining ? 'available' : 'withdrawn' };
    phase.value = joining ? 'joined' : 'withdrawn';
    await nextTick();
    title.value?.focus();
  } catch (failure) {
    if (scope !== current) return;
    const code = failure.response?.data?.error;
    if (code === 'fan_stories_documents_changed' || code === 'fan_stories_unavailable') {
      await load(current);
      if (scope !== current) return;
    }
    error.value = ({
      fan_stories_documents_changed: 'I testi sono stati aggiornati. Consultali prima di confermare.',
      fan_stories_unavailable: 'L’adesione non è più disponibile.',
      fan_verification_required: 'Accedi di nuovo al profilo tifoso per continuare.',
    })[code] || 'Non siamo riusciti a salvare la richiesta. Riprova.';
  } finally {
    if (scope === current) busy.value = false;
  }
}
</script>

<template>
  <section v-if="state?.banner_visible" ref="banner" class="abx-stories" :aria-labelledby="bannerTitle">
    <div class="abx-stories-copy">
      <span class="abx-stories-eyebrow">ABX FAN STORIES</span>
      <h2 :id="bannerTitle">Non tutti vivono lo sport come te.</h2>
      <p>È il momento di dare voce alla tua passione. Diventa protagonista del nostro nuovo progetto editoriale.</p>
      <button type="button" class="abx-stories-cta" aria-haspopup="dialog" @click="open('join', $event)">
        Voglio esserci <span aria-hidden="true">↗</span>
      </button>
    </div>
    <div class="abx-stories-art" aria-hidden="true">
      <div class="abx-stories-wave"><i v-for="height in [16, 28, 45, 65, 36, 57, 78, 42, 63, 39, 28, 14]" :key="height" :style="{ '--wave-height': height + '%' }"></i></div>
      <div class="abx-stories-mic"><span></span></div>
    </div>
  </section>

  <Teleport v-if="profileHost" :to="profileHost">
    <section v-if="state?.can_withdraw || state?.status === 'withdrawn' || loadError" class="abx-stories-profile" aria-label="ABX Fan Stories">
      <strong>ABX Fan Stories</strong>
      <button v-if="state?.can_withdraw" type="button" aria-haspopup="dialog" @click="open('withdraw', $event)">Ritira disponibilità</button>
      <span v-else-if="state?.status === 'withdrawn'">Disponibilità ritirata</span>
      <button v-else type="button" @click="load()">Riprova a caricare</button>
    </section>
  </Teleport>

  <dialog ref="dialog" class="abx-stories-dialog" :aria-labelledby="titleId" :aria-describedby="descriptionId"
    :aria-busy="busy" @cancel.prevent="close()">
    <div v-if="phase" class="abx-stories-dialog-inner">
      <div class="abx-stories-dialog-head">
        <span class="abx-stories-eyebrow">ABX FAN STORIES</span>
        <button type="button" class="abx-stories-close" aria-label="Chiudi" :disabled="busy" @click="close()">×</button>
      </div>
      <h2 :id="titleId" ref="title" tabindex="-1">
        {{ phase === 'joined' ? 'Sei nella lista!' : phase === 'withdrawn' ? 'Disponibilità ritirata' : phase === 'withdraw' ? 'Ritirare la disponibilità?' : state?.documents?.title || 'ABX Fan Stories' }}
      </h2>
      <div :id="descriptionId" class="abx-stories-dialog-copy">
        <template v-if="phase === 'join' && state?.documents">
          <p v-for="paragraph in state.documents.intro" :key="paragraph">{{ paragraph }}</p>
          <p class="abx-stories-disclosure">{{ state.documents.consent }}</p>
        </template>
        <p v-else-if="phase === 'joined'">Grazie per la tua disponibilità. Potremmo contattarti presto per raccontarti tutti i dettagli.</p>
        <p v-else-if="phase === 'withdraw'">ArenaBoostX non userà più il tuo recapito per contattarti per questa iniziativa.</p>
        <p v-else-if="phase === 'withdrawn'">La tua disponibilità per ABX Fan Stories è stata ritirata.</p>
      </div>
      <details v-if="phase === 'join' && state?.documents" :key="state.documents.privacy_version" class="abx-stories-privacy">
        <summary>Informativa privacy ABX Fan Stories</summary>
        <p v-for="paragraph in state.documents.privacy" :key="paragraph">{{ paragraph }}</p>
        <a href="mailto:alberto@arenaboostx.com">Contatta il titolare</a>
        <p class="abx-stories-policy-version">Versione {{ state.documents.privacy_version }}</p>
      </details>
      <p v-if="error" class="abx-stories-error" role="alert">{{ error }}</p>
      <div class="abx-stories-actions">
        <template v-if="phase === 'join' && state?.documents">
          <button type="button" class="abx-stories-primary" :disabled="busy" @click="submit('join')">{{ busy ? 'Salvataggio…' : 'Ci sto!' }}</button>
          <button type="button" :disabled="busy" @click="close(true)">Non ora</button>
        </template>
        <template v-else-if="phase === 'withdraw'">
          <button type="button" class="abx-stories-primary" :disabled="busy" @click="submit('withdraw')">{{ busy ? 'Salvataggio…' : 'Sì, ritira' }}</button>
          <button type="button" :disabled="busy" @click="close()">Annulla</button>
        </template>
        <button v-else type="button" class="abx-stories-primary" @click="close()">Chiudi</button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.abx-stories {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: grid;
  align-items: center;
  padding: 17px 16px;
  border: 1px solid #f8d49f44;
  border-radius: 17px;
  background: linear-gradient(112deg, #25162a 8%, #381d35 60%, #522536);
  color: #fff8f2;
}
.abx-stories-copy { position: relative; z-index: 1; max-width: 78%; }
.abx-stories-eyebrow { display: block; color: #ffd29e; font-size: 10px; font-weight: 850; letter-spacing: .15em; }
.abx-stories h2, .abx-stories-dialog h2 { margin: 5px 0 0; font: 760 clamp(19px, 4.7vw, 26px)/1.06 Fraunces, Georgia, serif; letter-spacing: -.018em; }
.abx-stories p { max-width: 37ch; margin: 7px 0 0; color: #f3dfdc; font-size: 12px; line-height: 1.42; }
.abx-stories button, .abx-stories-dialog button, .abx-stories-profile button { cursor: pointer; font: inherit; }
.abx-stories .abx-stories-cta {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  min-height: 40px;
  margin-top: 10px;
  padding: 0 12px;
  border: 1px solid #ffe0ae;
  border-radius: 9px;
  background: #ffdda6;
  color: #3c2432;
  font-size: 12px;
  font-weight: 850;
}
@media (hover: hover) { .abx-stories-cta:hover { background: #fff0d4; } }
.abx-stories-cta span { font-size: 15px; }
.abx-stories-art {
  position: absolute;
  inset: 0 0 0 46%;
  pointer-events: none;
  background: radial-gradient(ellipse at 81% 51%, #ec96564a, transparent 52%);
}
.abx-stories-art::before {
  position: absolute;
  inset: 0;
  background: repeating-radial-gradient(circle at 80% 51%, #f6bd833b 0 1px, transparent 1px 14px);
  mask-image: radial-gradient(ellipse at 80% 52%, #000, transparent 69%);
  content: '';
}
.abx-stories-wave {
  position: absolute;
  inset: 16% 0 17% 10%;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: clamp(3px, 1vw, 6px);
  opacity: .56;
  mask-image: linear-gradient(90deg, transparent, #000 48%, #000 86%, transparent);
}
.abx-stories-wave i { width: 2px; height: var(--wave-height); border-radius: 2px; background: linear-gradient(transparent, #ffd793 50%, transparent); }
.abx-stories-mic {
  position: absolute;
  top: 50%;
  right: max(12px, 11%);
  width: clamp(41px, 14vw, 62px);
  aspect-ratio: 1 / 1.14;
  transform: translateY(-42%) rotate(21deg);
  border: clamp(2px, .6vw, 4px) solid #edb78f;
  border-top: 0;
  border-radius: 0 0 50% 50%;
  filter: drop-shadow(0 5px 10px #180d1bba);
}
.abx-stories-mic::after {
  position: absolute;
  inset: auto 29% -13px;
  height: 2px;
  background: #edb78f;
  box-shadow: 0 1px #6f3335;
  content: '';
}
.abx-stories-mic::before {
  position: absolute;
  bottom: -13px;
  left: calc(50% - 1px);
  width: 2px;
  height: 13px;
  background: #edb78f;
  content: '';
}
.abx-stories-mic span {
  position: absolute;
  inset: -16% 14% 10%;
  border: 1px solid #fff1c4;
  border-radius: 50% 50% 45% 45% / 30%;
  background: repeating-linear-gradient(0deg, transparent 0 2px, #4526318c 2px 3px), linear-gradient(90deg, #8c5352, #edb583 25%, #ffd8a5 53%, #8e464a);
  box-shadow: inset 0 -8px 0 #a76558, 0 0 20px #ffb46255;
}
.abx-stories-dialog {
  width: min(460px, calc(100% - 26px));
  max-height: min(86dvh, 720px);
  box-sizing: border-box;
  margin: auto;
  padding: 0;
  border: 1px solid #f7ce9b60;
  border-radius: 21px;
  background: #2b1b2a;
  color: #fff8f2;
  box-shadow: 0 20px 68px #1c0c21a0;
  font-family: Inter, system-ui, sans-serif;
  overscroll-behavior: contain;
}
.abx-stories-dialog::backdrop { background: #170d21b8; }
.abx-stories-dialog-inner { padding: 19px clamp(16px, 5vw, 25px) 22px; }
.abx-stories-dialog-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.abx-stories-dialog h2 { font-size: clamp(25px, 5vw, 32px); }
.abx-stories-dialog h2:focus { outline: none; }
.abx-stories-dialog-copy, .abx-stories-privacy { color: #f3dfdc; font-size: 14px; line-height: 1.5; }
.abx-stories-dialog-copy p, .abx-stories-privacy p { margin: 10px 0; }
.abx-stories-dialog-copy .abx-stories-disclosure { padding: 10px 12px; border-left: 2px solid #ffd29e; background: #ffcca714; font-size: 13px; }
.abx-stories-privacy { padding: 1px 0 4px; font-size: 13px; }
.abx-stories-privacy summary, .abx-stories-privacy a { color: #ffd29e; cursor: pointer; text-underline-offset: 3px; }
.abx-stories-privacy summary { text-decoration: underline; }
.abx-stories-policy-version { opacity: .82; }
.abx-stories-actions { display: grid; grid-template-columns: 1fr auto; gap: 9px; margin-top: 14px; }
.abx-stories-dialog button { min-height: 44px; padding: 0 12px; border: 1px solid #f7ce9b69; border-radius: 9px; background: transparent; color: #fff8f2; font-size: 14px; font-weight: 750; }
.abx-stories-dialog .abx-stories-close { min-width: 42px; padding: 0; border: 0; font-size: 25px; line-height: 1; }
.abx-stories-dialog .abx-stories-primary { background: #ffdda6; border-color: #ffdda6; color: #3c2432; }
.abx-stories-dialog button:disabled { cursor: wait; opacity: .65; }
.abx-stories-error { margin: 8px 0 0; color: #ffb9b4; font-size: 13px; }
.abx-stories-profile {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 12px;
  border: 1px solid var(--line, #d7cfcc);
  border-radius: 12px;
  background: var(--card, #fff);
  color: var(--ink, #261927);
  font-size: 12px;
}
.abx-stories-profile button { min-height: 44px; padding: 0 2px; border: 0; background: transparent; color: var(--red-text, #8d3140); text-decoration: underline; text-underline-offset: 3px; }
.abx-stories :focus-visible, .abx-stories-dialog :focus-visible, .abx-stories-profile button:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }
@media (min-width: 390px) {
  .abx-stories { padding: 18px 19px; }
  .abx-stories-copy { max-width: 74%; }
}
</style>
