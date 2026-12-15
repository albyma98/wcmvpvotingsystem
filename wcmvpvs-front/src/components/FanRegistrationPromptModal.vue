<template>
  <Teleport to="body">
    <Transition name="fan-auth">
      <div v-if="modelValue" class="fan-auth" :class="{ 'fan-community': communityMotion }" :style="themeStyle" @click.self="handleEscape" @keydown.esc.stop.prevent="handleEscape">
        <section ref="panelRef" class="auth-panel" role="dialog" aria-modal="true" :aria-labelledby="activeLegalDocument ? 'fan-legal-title' : 'fan-auth-title'" tabindex="-1" @keydown.tab="trapFocus" @change="checkboxMotion">
          <div class="auth-grabber" aria-hidden="true"></div>
          <header class="auth-header">
            <span class="auth-eyebrow">{{ clubName || 'Il tuo profilo tifoso' }}</span>
            <button type="button" class="auth-close" :aria-label="activeLegalDocument ? 'Chiudi documento' : 'Chiudi registrazione o accesso'" :disabled="loading" @click="handleEscape">×</button>
          </header>
          <div v-if="isFormStage" class="auth-progress" :aria-label="`Passaggio ${stepNumber} di ${authMode === 'login' ? 2 : 3}`">
            <span v-for="n in (authMode === 'login' ? 2 : 3)" :key="n" :class="{ filled: n <= stepNumber }"></span>
          </div>

          <article v-if="activeLegalDocument" class="auth-legal-document" aria-labelledby="fan-legal-title">
            <h2 id="fan-legal-title">{{ legalDocumentBlocks.find((block) => block.type === 'title')?.text }}</h2>
            <template v-for="(block, index) in legalDocumentBlocks" :key="index">
              <h3 v-if="block.type === 'heading'">{{ block.text }}</h3>
              <p v-else-if="block.type === 'paragraph'">{{ block.text }}</p>
            </template>
            <button type="button" class="auth-secondary" @click="closeLegalDocument">Torna {{ stage === 'prompt' ? 'al profilo tifoso' : 'alla registrazione' }}</button>
          </article>
          <Transition v-else name="auth-step" mode="out-in" @after-enter="focusStage">
            <div :key="stage" class="auth-body">
              <template v-if="stage === 'prompt'">
                <div class="auth-ticket" aria-hidden="true"><span>IL TUO POSTO IN CURVA</span><b>Fan Club</b><i>★ ★ ★</i><small>Una squadra. La tua passione.</small></div>
                <h2 id="fan-auth-title">{{ content.title }}</h2>
                <p class="auth-copy">{{ content.subtitle }}</p>
                <div class="auth-benefits"><span>🪙 Monete salvate</span><span>🏆 Visibile in classifica</span><span>🎁 Selezione per i gadget</span></div>
                <p v-if="trigger === 'spend_redeem' && rewardLabel" class="auth-note">Vuoi ottenere: <strong>{{ rewardLabel }}</strong></p>
                <button type="button" class="auth-primary" @click="startForm">{{ content.primaryCta }} <span aria-hidden="true">→</span></button>
                <button type="button" class="auth-secondary" @click="startLogin">Ho già un profilo · Accedi</button>
                <button type="button" class="auth-link" @click="closeAsLater">Continua come ospite</button>
              </template>

              <template v-else-if="stage === 'step1'">
                <span class="auth-step-label">01 · IL TUO NOME IN TRIBUNA</span>
                <h2 id="fan-auth-title">Come ti chiami in curva?</h2>
                <p class="auth-copy">Scegli il nickname con cui comparirai nella classifica di {{ clubName || 'questa società' }}.</p>
                <form @submit.prevent="goStep2">
                  <label class="auth-consent"><input id="fan-auth-age-first" ref="ageInputRef" v-model="form.ageEligibilityDeclared" type="checkbox" required :disabled="loading" /><span>Dichiaro di avere almeno {{ FAN_MINIMUM_AGE }} anni.</span></label>
                  <label for="fan-auth-nickname">Il tuo nickname</label>
                  <input id="fan-auth-nickname" ref="nicknameInputRef" @blur="nicknameStatus === 'invalid' && shakeField(nicknameInputRef)" v-model="form.nickname" required minlength="3" maxlength="24" autocomplete="nickname" placeholder="Inserisci il tuo nickname" :aria-invalid="nicknameStatus === 'taken' || nicknameStatus === 'invalid'" aria-describedby="fan-nickname-status" :disabled="loading || !form.ageEligibilityDeclared" />
                  <p id="fan-nickname-status" class="auth-field-status" :class="{ ok: nicknameStatus === 'available', error: ['taken', 'invalid', 'error'].includes(nicknameStatus) }" aria-live="polite">
                    <span v-if="communityMotion && nicknameStatus !== 'idle'" ref="statusIcon" class="auth-status-icon" aria-hidden="true">
                      <slot v-if="nicknameStatus === 'available'" name="confirmation">✓</slot>
                      <template v-else>{{ nicknameStatus === 'checking' ? '…' : '!' }}</template>
                    </span>
                    {{ nicknameMessage }}
                  </p>
                  <p v-if="errorMessage" class="auth-error" role="alert">{{ errorMessage }}</p>
                  <button class="auth-primary" :disabled="loading || !form.ageEligibilityDeclared || (!canContinueNickname && nicknameStatus !== 'error')">{{ loading ? 'Verifica…' : nicknameStatus === 'error' ? 'Riprova verifica' : 'Continua' }} <span aria-hidden="true">→</span></button>
                  <button type="button" class="auth-link" :disabled="loading" @click="goPrompt">Indietro</button>
                </form>
              </template>

              <template v-else-if="stage === 'step2' || stage === 'login'">
                <span class="auth-step-label">{{ authMode === 'login' ? 'BENTORNATO IN CURVA' : '02 · RESTIAMO IN CONTATTO' }}</span>
                <h2 id="fan-auth-title">{{ authMode === 'login' ? 'Riprendi il tuo posto.' : `Ci siamo, ${form.nickname.trim()}!` }}</h2>
                <p class="auth-copy">{{ authMode === 'login' ? 'Usa il numero con cui hai creato il profilo. Ti inviamo un codice per accedere.' : 'Monete e progressi salvati, classifica tifosi e selezioni dei gadget del club.' }}</p>
                <form @submit.prevent="submit">
                  <label for="fan-auth-phone">Numero di telefono</label>
                  <div class="auth-phone"><span>+39</span><input id="fan-auth-phone" ref="phoneInputRef" v-model="form.phone" required type="tel" inputmode="tel" autocomplete="tel-national" placeholder="333 123 4567" :disabled="loading" /></div>
                  <template v-if="authMode === 'register'">
                    <label class="auth-consent"><input v-model="form.ageEligibilityDeclared" type="checkbox" required :disabled="loading" /><span>Dichiaro di avere almeno {{ FAN_MINIMUM_AGE }} anni.</span></label>
                    <label class="auth-consent"><input v-model="form.acceptedTerms" type="checkbox" required :disabled="loading" /><span>Accetto i <button type="button" class="auth-inline-link" data-legal-document="terms" @click.stop.prevent="openLegalDocument('terms')">Termini del servizio</button>.</span></label>
                    <p class="auth-legal-links">
                      <button type="button" data-legal-document="privacy" @click="openLegalDocument('privacy')">Informativa privacy</button>
                    </p>
                  </template>
                  <p v-if="errorMessage" class="auth-error" role="alert">{{ errorMessage }}</p>
                  <button v-if="phoneAlreadyExists" type="button" class="auth-secondary" :disabled="loading" @click="startLogin">Accedi con questo numero</button>
                  <button class="auth-primary" :disabled="loading || !isPhoneValid || (authMode === 'register' && !hasRegistrationAcceptance)">{{ loading ? 'Un momento…' : phoneVerified && authMode === 'register' ? 'Attiva profilo' : 'Ricevi il codice SMS' }} <span aria-hidden="true">→</span></button>
                  <p class="auth-note">{{ authMode === 'login' ? 'Le tue monete e i tuoi progressi ti aspettano.' : 'Bastano un numero e un codice. La tua passione è già qui.' }}</p>
                  <button type="button" class="auth-link" :disabled="loading" @click="authMode === 'login' ? goPrompt() : stage = 'step1'">Indietro</button>
                </form>
              </template>

              <template v-else-if="stage === 'otp'">
                <span class="auth-step-label">{{ authMode === 'login' ? '02' : '03' }} · VERIFICA IL NUMERO</span>
                <h2 id="fan-auth-title">Il tuo ingresso in curva.</h2>
                <p class="auth-copy">Inserisci il codice di 6 cifre inviato a <strong>{{ prettyPhone }}</strong>.</p>
                <form @submit.prevent="verifyOtpAndSubmit">
                  <label for="fan-auth-code">Codice di verifica</label>
                  <input id="fan-auth-code" ref="otpInputRef" :aria-describedby="errorMessage ? 'fan-otp-error' : undefined" v-model="otpCode" class="auth-otp" required maxlength="6" inputmode="numeric" pattern="[0-9]{6}" autocomplete="one-time-code" placeholder="000000" :disabled="loading" />
                  <p v-if="errorMessage" id="fan-otp-error" class="auth-error" role="alert">{{ errorMessage }}</p>
                  <button class="auth-primary" :disabled="loading || !isOtpValid">{{ loading ? 'Verifica…' : authMode === 'login' ? 'Accedi al profilo' : 'Attiva il mio profilo' }} <span aria-hidden="true">→</span></button>
                  <button type="button" class="auth-secondary" :disabled="loading || resendSeconds > 0" @click="sendOtp(true)">{{ resendSeconds > 0 ? `Reinvia tra ${resendSeconds}s` : 'Reinvia codice' }}</button>
                  <p v-if="otpNotice" class="auth-note" role="status">{{ otpNotice }}</p>
                  <button type="button" class="auth-link" :disabled="loading" @click="editPhone">Modifica numero</button>
                </form>
              </template>

              <template v-else>
                <div class="auth-success-mark" aria-hidden="true"><slot name="confirmation">✓</slot></div>
                <span class="auth-step-label">SEI DEI NOSTRI</span>
                <h2 id="fan-auth-title">{{ authMode === 'login' ? 'Bentornato in curva!' : 'Il tuo profilo è attivo!' }}</h2>
                <p class="auth-copy">{{ authMode === 'login' ? 'Il tuo club, le tue sfide e i tuoi progressi: tutto pronto.' : 'Ora hai il tuo posto in classifica. Ci vediamo in cima!' }}</p>
                <div class="auth-saved"><span>Le tue monete al sicuro</span><strong>🪙 {{ savedCoins }}</strong></div>
                <button type="button" class="auth-primary" @click="closeSuccess">Andiamo! <span aria-hidden="true">→</span></button>
              </template>
            </div>
          </Transition>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useFanMotion } from '../fanLiveMotion';
import { checkFanNickname, resendPhoneAuth, startPhoneAuth, verifyPhoneAuth } from '../api';
import { organizationThemeStyle } from '../organizationTheme';
import { FAN_MINIMUM_AGE, fanRegistrationAcceptance, legalTextBlocks } from '../fanRegistration';
import privacyText from '../legal/fan-privacy.md?raw';
import termsText from '../legal/fan-terms.md?raw';

const props = defineProps({
  modelValue: Boolean,
  communityMotion: Boolean,
  trigger: { type: String, default: 'after_vote' },
  earnedCoins: { type: Number, default: 0 },
  walletCoins: { type: Number, default: 0 },
  rewardLabel: { type: String, default: 'Coupon Match Day' },
  clubName: { type: String, default: '' },
  organizationSlug: { type: String, default: '' },
  documentOnly: { type: String, default: '' },
  themeStyle: { type: Object, default: () => organizationThemeStyle() },
  onSubmit: { type: Function, default: null },
  onLogin: { type: Function, default: null },
});
const emit = defineEmits(['update:modelValue', 'dismissed', 'completed', 'telemetry']);
const motion = useFanMotion();
const statusIcon = ref(null);
function checkboxMotion(event) {
  if (!props.communityMotion || event.target.type !== 'checkbox') return;
  motion.play(event.target, [
    { transform: 'scale(.88)', opacity: .75 }, { transform: 'scale(1)', opacity: 1 },
  ], 160);
}
function shakeField(element) {
  if (props.communityMotion) motion.shake(element);
}
const stage = ref('prompt');
const authMode = ref('register');
const loading = ref(false);
const errorMessage = ref('');
const phoneAlreadyExists = ref(false);
const phoneVerified = ref(false);
const form = reactive({ nickname: '', phone: '', acceptedTerms: false, ageEligibilityDeclared: false });
const activeLegalDocument = ref('');
const legalDocumentBlocks = computed(() => legalTextBlocks(activeLegalDocument.value === 'terms' ? termsText : privacyText, props.clubName));
const hasRegistrationAcceptance = computed(() => form.acceptedTerms && form.ageEligibilityDeclared);
const ageInputRef = ref(null);
const savedCoins = ref(0);
const panelRef = ref(null);
const nicknameInputRef = ref(null);
const phoneInputRef = ref(null);
const otpInputRef = ref(null);
const otpCode = ref('');
const otpNotice = ref('');
const nicknameStatus = ref('idle');
const nicknameMessage = ref('Da 3 a 24 caratteri. Scegli il tuo nome da tifoso.');
const checkedNickname = ref('');
watch(nicknameStatus, status => {
  if (!props.communityMotion || stage.value !== 'step1' || !statusIcon.value) return;
  motion.swap(statusIcon.value);
  if (status === 'taken') shakeField(nicknameInputRef.value);
}, { flush: 'post' });
const resendSeconds = ref(0);
let nicknameTimer;
let resendTimer;
let nicknameRevision = 0;
let sessionRevision = 0;
let returnFocus;
let flowStartedAt = Date.now();
let dismissalReported = false;
function telemetry(name, metadata = {}) {
  emit('telemetry', { name, metadata: { mode: authMode.value, count: stepNumber.value, ...metadata } });
}
function authStep(outcome) { telemetry('registration_step', { outcome }); }
function authFailure(code = '', startedAt = Date.now()) {
  const reason = ({ INVALID_PHONE: 'validation', RATE_LIMITED: 'rate_limited', PHONE_ALREADY_EXISTS: 'conflict', USER_NOT_FOUND: 'not_found', OTP_SEND_FAILED: 'request_failed', INVALID_OTP: 'otp_invalid', OTP_CHECK_FAILED: 'request_failed', PHONE_VERIFICATION_REQUIRED: 'otp_expired', REGISTRATION_INCOMPLETE: 'registration_required', NICKNAME_TAKEN: 'conflict', AGE_ELIGIBILITY_REQUIRED: 'validation', TERMS_REQUIRED: 'validation', LEGAL_VERSION_CHANGED: 'session_expired', NETWORK: 'network', VALIDATION: 'validation' })[code] || 'save_failed';
  telemetry(authMode.value === 'login' ? 'login_failed' : 'registration_failed', { reason, outcome: 'failure', latency_ms: Math.min(86400000, Math.max(0, Date.now() - startedAt)) });
}
const nationalPhone = computed(() => String(form.phone || '').replace(/[\s()-]/g, ''));
const isPhoneValid = computed(() => /^\d{8,15}$/.test(nationalPhone.value));
const e164Phone = computed(() => `+39${nationalPhone.value}`);
const prettyPhone = computed(() => `+39 ${nationalPhone.value}`);
const isOtpValid = computed(() => /^\d{6}$/.test(otpCode.value));
const canContinueNickname = computed(() => nicknameStatus.value === 'available' && checkedNickname.value === form.nickname.trim());
const isFormStage = computed(() => !activeLegalDocument.value && ['step1', 'step2', 'login', 'otp'].includes(stage.value));
const stepNumber = computed(() => stage.value === 'otp' ? (authMode.value === 'login' ? 2 : 3) : stage.value === 'step2' ? 2 : 1);
const content = computed(() => ({
  after_vote: { title: 'Hai votato. Ora fatti riconoscere!', subtitle: 'Crea il profilo tifoso per salvare le monete, comparire in classifica e poter essere selezionato per i gadget del club.', primaryCta: 'Crea il profilo tifoso' },
  leaderboard: { title: 'La curva ti aspetta.', subtitle: 'Scegli il tuo nome, scala la classifica e sfida gli altri tifosi.', primaryCta: 'Entra in classifica' },
  spend_redeem: { title: 'Prima, il tuo profilo tifoso.', subtitle: 'Per acquistare nello shop, crea il profilo o accedi. Salverai le monete, comparirai in classifica e potrai essere selezionato per i gadget del club.', primaryCta: 'Crea il profilo tifoso' },
  after_earn: { title: 'Tifo che vale.', subtitle: `Hai guadagnato ${props.earnedCoins} monete. Crea il profilo per tenerle sempre con te.`, primaryCta: 'Salva le tue monete' },
  wallet: { title: 'Dai un profilo alle tue monete.', subtitle: 'Crea il profilo tifoso per salvare le monete, comparire in classifica e poter essere selezionato per i gadget del club.', primaryCta: 'Crea il profilo tifoso' },
  profile_overlay: { title: 'Il tuo posto in curva.', subtitle: 'Crea il profilo tifoso per salvare le monete, comparire in classifica e poter essere selezionato per i gadget del club.', primaryCta: 'Crea il profilo tifoso' },
}[props.trigger] || { title: 'Il tuo posto in curva.', subtitle: 'Salva le monete, scala la classifica e scopri i premi del tuo club.', primaryCta: 'Crea il tuo profilo' }));

function validationMessage(nickname) {
  if (nickname.length < 3 || nickname.length > 24) return 'Scegli un nickname da 3 a 24 caratteri.';
  if (!/^[A-Za-z0-9._ -]+$/.test(nickname)) return 'Usa lettere, numeri, spazi, punto, trattino o underscore.';
  return '';
}
async function checkNickname() {
  if (!form.ageEligibilityDeclared) return false;
  clearTimeout(nicknameTimer);
  const nickname = form.nickname.trim();
  const revision = ++nicknameRevision;
  const invalid = validationMessage(nickname);
  checkedNickname.value = '';
  if (invalid) { nicknameStatus.value = 'invalid'; nicknameMessage.value = invalid; return false; }
  nicknameStatus.value = 'checking';
  nicknameMessage.value = 'Controllo disponibilità nella società…';
  try {
    const response = await checkFanNickname(nickname);
    if (revision !== nicknameRevision || !props.modelValue) return false;
    if (!response.ok) throw new Error(response.message || 'Controllo non riuscito. Riprova tra poco.');
    checkedNickname.value = nickname;
    nicknameStatus.value = response.data?.available ? 'available' : 'taken';
    nicknameMessage.value = response.data?.available ? 'È libero. Questo posto è tuo!' : 'Già usato in questa società. Prova un altro nome.';
    return Boolean(response.data?.available);
  } catch (error) {
    if (revision !== nicknameRevision) return false;
    nicknameStatus.value = 'error'; nicknameMessage.value = error.message || 'Impossibile verificare il nickname.';
    return false;
  }
}
watch(() => form.nickname, () => {
  clearTimeout(nicknameTimer); ++nicknameRevision;
  checkedNickname.value = ''; nicknameStatus.value = 'idle'; errorMessage.value = '';
  if (!form.ageEligibilityDeclared) return;
  const invalid = validationMessage(form.nickname.trim());
  nicknameMessage.value = invalid || 'Controllo disponibilità nella società…';
  if (invalid) { nicknameStatus.value = 'invalid'; return; }
  nicknameStatus.value = 'checking';
  nicknameTimer = setTimeout(checkNickname, 350);
}, { flush: 'sync' });
watch(() => form.ageEligibilityDeclared, (eligible) => {
  clearTimeout(nicknameTimer); ++nicknameRevision;
  checkedNickname.value = ''; nicknameStatus.value = 'idle';
  if (eligible && form.nickname.trim()) void checkNickname();
}, { flush: 'sync' });
watch(() => form.phone, () => { phoneVerified.value = false; phoneAlreadyExists.value = false; errorMessage.value = ''; });
watch(() => props.modelValue, async (open) => {
  if (open) { returnFocus = typeof document !== 'undefined' ? document.activeElement : null; if (['privacy', 'terms'].includes(props.documentOnly)) activeLegalDocument.value = props.documentOnly; await focusStage(); }
  else { reset(); returnFocus?.focus?.(); }
}, { immediate: true });
watch(() => props.organizationSlug, () => {
  reset();
  if (props.modelValue && ['privacy', 'terms'].includes(props.documentOnly)) activeLegalDocument.value = props.documentOnly;
});
watch(stage, async () => { motion.cancel(); errorMessage.value = ''; await focusStage(); });
async function focusStage() {
  await nextTick();
  const target = activeLegalDocument.value ? panelRef.value : stage.value === 'step1' ? (form.ageEligibilityDeclared ? nicknameInputRef.value : ageInputRef.value) : ['step2', 'login'].includes(stage.value) ? phoneInputRef.value : stage.value === 'otp' ? otpInputRef.value : panelRef.value;
  target?.focus();
}
async function openLegalDocument(document) {
  if (!['privacy', 'terms'].includes(document)) return;
  activeLegalDocument.value = document;
  await focusStage();
  if (panelRef.value) panelRef.value.scrollTop = 0;
}
async function closeLegalDocument() {
  if (props.documentOnly) { emit('update:modelValue', false); return; }
  const document = activeLegalDocument.value;
  activeLegalDocument.value = '';
  await nextTick();
  panelRef.value?.querySelector(`[data-legal-document="${document}"]`)?.focus();
}
function handleEscape() { if (activeLegalDocument.value) void closeLegalDocument(); else closeAsLater(); }
function trapFocus(event) {
  const nodes = panelRef.value?.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]');
  if (!nodes?.length) { event.preventDefault(); return; }
  const first = nodes[0], last = nodes[nodes.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.value)) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panelRef.value)) { event.preventDefault(); first.focus(); }
}
function reset() {
  motion.cancel();
  ++sessionRevision; ++nicknameRevision;
  clearTimeout(nicknameTimer); clearInterval(resendTimer);
  stage.value = 'prompt'; authMode.value = 'register'; loading.value = false;
  Object.assign(form, { nickname: '', phone: '', acceptedTerms: false, ageEligibilityDeclared: false });
  activeLegalDocument.value = '';
  errorMessage.value = ''; phoneVerified.value = false; phoneAlreadyExists.value = false;
  savedCoins.value = 0; otpCode.value = ''; otpNotice.value = ''; resendSeconds.value = 0;
  flowStartedAt = Date.now(); dismissalReported = false;
}
onBeforeUnmount(() => { ++sessionRevision; ++nicknameRevision; clearTimeout(nicknameTimer); clearInterval(resendTimer); returnFocus?.focus?.(); });
function startForm() { authMode.value = 'register'; stage.value = 'step1'; flowStartedAt = Date.now(); authStep('started'); if (form.nickname) checkNickname(); }
function startLogin() { authMode.value = 'login'; phoneVerified.value = false; errorMessage.value = ''; stage.value = 'login'; flowStartedAt = Date.now(); telemetry('login_started', { outcome: 'started' }); }
function goPrompt() { authStep('back'); stage.value = 'prompt'; }
async function goStep2() {
  if (loading.value) return;
  if (!form.ageEligibilityDeclared) { errorMessage.value = 'Per registrarti devi dichiarare di avere almeno 14 anni.'; authFailure('VALIDATION'); return; }
  const revision = sessionRevision;
  loading.value = true;
  const available = await checkNickname();
  if (revision !== sessionRevision) return;
  loading.value = false;
  if (available) { stage.value = 'step2'; authStep('advanced'); }
  else authFailure(nicknameStatus.value === 'error' ? '' : 'VALIDATION');
}
function closeAsLater() { if (loading.value) return; if (stage.value === 'success') { closeSuccess(); return; } if (!dismissalReported) { dismissalReported = true; telemetry('registration_dismissed', { reason: 'user_closed', duration_ms: Math.min(86400000, Math.max(0, Date.now() - flowStartedAt)) }); } emit('dismissed', props.trigger); emit('update:modelValue', false); }
function closeSuccess() { emit('update:modelValue', false); emit('completed', authMode.value); }
function editPhone() { authStep('back'); phoneVerified.value = false; otpCode.value = ''; stage.value = authMode.value === 'login' ? 'login' : 'step2'; }
function mapOtpError(code) {
  const registrationErrors = { AGE_ELIGIBILITY_REQUIRED: 'Per registrarti devi dichiarare di avere almeno 14 anni.', TERMS_REQUIRED: 'Accetta i Termini del servizio per creare il profilo.', LEGAL_VERSION_CHANGED: 'I documenti sono stati aggiornati. Ricarica la pagina e consulta i nuovi testi.', PHONE_VERIFICATION_REQUIRED: 'Verifica il numero con il codice SMS.' };
  if (registrationErrors[code]) return registrationErrors[code];
  return ({ INVALID_PHONE: 'Numero non valido. Controlla e riprova.', RATE_LIMITED: 'Troppi tentativi. Riprova tra qualche minuto.', PHONE_ALREADY_EXISTS: 'Questo numero ha già un profilo. Accedi per ritrovarlo.', USER_NOT_FOUND: 'Profilo non trovato. Verifica il numero o crea un profilo.', OTP_SEND_FAILED: 'Invio del codice non riuscito. Riprova tra poco.', INVALID_OTP: 'Codice non valido o scaduto. Controlla e riprova.', OTP_CHECK_FAILED: 'Verifica non riuscita. Riprova.' })[code] || 'Verifica del telefono non riuscita. Riprova.';
}
function startResendCountdown() {
  clearInterval(resendTimer); resendSeconds.value = 30;
  resendTimer = setInterval(() => { resendSeconds.value = Math.max(0, resendSeconds.value - 1); if (!resendSeconds.value) clearInterval(resendTimer); }, 1000);
}
async function submit() {
  if (loading.value || !isPhoneValid.value || (authMode.value === 'register' && !hasRegistrationAcceptance.value)) return;
  if (phoneVerified.value && authMode.value === 'register') {
    const revision = sessionRevision;
    loading.value = true;
    try { await finishAuth(); } catch { if (revision === sessionRevision) { authFailure('NETWORK'); errorMessage.value = 'Salvataggio non riuscito. Riprova.'; } } finally { if (revision === sessionRevision) loading.value = false; }
  } else await sendOtp(false);
}
async function sendOtp(isResend = false) {
  if (loading.value || !isPhoneValid.value || (isResend && resendSeconds.value > 0)) return;
  if (authMode.value === 'register' && !hasRegistrationAcceptance.value) return;
  const revision = sessionRevision;
  const requestStartedAt = Date.now();
  loading.value = true; errorMessage.value = ''; otpNotice.value = ''; phoneAlreadyExists.value = false;
  try {
    const response = isResend ? await resendPhoneAuth(e164Phone.value) : authMode.value === 'register' ? await startPhoneAuth(e164Phone.value, authMode.value, fanRegistrationAcceptance(form)) : await startPhoneAuth(e164Phone.value, authMode.value);
    if (revision !== sessionRevision) return;
    if (!response.ok) {
      authFailure(response.code, requestStartedAt);
      errorMessage.value = mapOtpError(response.code);
      phoneAlreadyExists.value = response.code === 'PHONE_ALREADY_EXISTS';
      if (response.code === 'INVALID_PHONE' && !isResend) shakeField(phoneInputRef.value);
      return;
    }
    if (!isResend) { otpCode.value = ''; stage.value = 'otp'; } else otpNotice.value = 'Un nuovo codice è stato inviato.';
    startResendCountdown();
    authStep(isResend ? 'otp_resent' : 'otp_requested');
  } catch { if (revision === sessionRevision) { authFailure('NETWORK', requestStartedAt); errorMessage.value = 'Invio non riuscito. Controlla la connessione e riprova.'; } }
  finally { if (revision === sessionRevision) loading.value = false; }
}
async function finishAuth() {
  if (authMode.value === 'register' && !hasRegistrationAcceptance.value) { authFailure('VALIDATION'); errorMessage.value = 'Conferma età e termini prima di creare il profilo.'; stage.value = 'step2'; return; }
  const revision = sessionRevision;
  const requestStartedAt = Date.now();
  authStep('details_submitted');
  const result = authMode.value === 'login'
    ? await props.onLogin?.({ phone: e164Phone.value, trigger: props.trigger })
    : await props.onSubmit?.({ nickname: form.nickname.trim(), phone: e164Phone.value, acceptedTerms: form.acceptedTerms, ageEligibilityDeclared: form.ageEligibilityDeclared, trigger: props.trigger });
  if (revision !== sessionRevision) return;
  if (!result || result.ok === false) {
    authFailure(result?.code, requestStartedAt);
    if (result?.code === 'PHONE_VERIFICATION_REQUIRED') {
      phoneVerified.value = false; stage.value = 'step2';
      errorMessage.value = mapOtpError(result.code);
      return;
    }
    if (result?.code === 'REGISTRATION_INCOMPLETE') {
      authMode.value = 'register'; stage.value = 'step1';
      if (form.nickname) await checkNickname();
      return;
    }
    errorMessage.value = result?.message || 'Impossibile caricare il profilo. Riprova.';
    if (result?.code === 'NICKNAME_TAKEN') { stage.value = 'step1'; await checkNickname(); }
    return;
  }
  savedCoins.value = Math.max(0, Number(result.wallet ?? props.walletCoins) || 0);
  stage.value = 'success';
  if (authMode.value === 'login') telemetry('login_completed', { outcome: 'success', duration_ms: Math.min(86400000, Math.max(0, Date.now() - flowStartedAt)) });
}
async function verifyOtpAndSubmit() {
  if (loading.value || !isOtpValid.value) return;
  if (authMode.value === 'register' && !hasRegistrationAcceptance.value) { stage.value = 'step2'; return; }
  const revision = sessionRevision;
  const requestStartedAt = Date.now();
  loading.value = true; errorMessage.value = '';
  try {
    if (!phoneVerified.value) {
      const response = await verifyPhoneAuth(e164Phone.value, otpCode.value);
      if (revision !== sessionRevision) return;
      if (!response.ok) {
        authFailure(response.code, requestStartedAt);
        errorMessage.value = mapOtpError(response.code);
        if (response.code === 'INVALID_OTP') shakeField(otpInputRef.value);
        return;
      }
      phoneVerified.value = true;
      authStep('otp_verified');
    }
    await finishAuth();
  } catch { if (revision === sessionRevision) { authFailure('NETWORK', requestStartedAt); errorMessage.value = 'Connessione non riuscita. Riprova.'; } }
  finally { if (revision === sessionRevision) loading.value = false; }
}
</script>

<style scoped>
.fan-auth { position: fixed; inset: 0; z-index: 240; display: flex; align-items: flex-end; justify-content: center; background: #23161a70; backdrop-filter: blur(4px); color: var(--ink); font-family: 'Inter', system-ui, sans-serif; }
.fan-auth * { box-sizing: border-box; }
.auth-panel { width: 100%; max-width: 430px; max-height: 94dvh; overflow-y: auto; overscroll-behavior: contain; padding: 10px 24px calc(22px + env(safe-area-inset-bottom)); border-radius: 28px 28px 0 0; background: radial-gradient(90% 35% at 50% 0, var(--hero-glow), transparent 80%), var(--bg); box-shadow: 0 -8px 40px #23161a26; outline: none; }
.auth-grabber { width: 38px; height: 5px; margin: 0 auto 12px; border-radius: 99px; background: var(--red-line); }
.auth-header { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
.auth-eyebrow, .auth-step-label { font-size: 10px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--red-text); }
.auth-eyebrow { overflow-wrap: anywhere; }
.auth-close { flex: none; width: 32px; height: 32px; border: 2px solid var(--line); border-radius: 50%; background: var(--card); color: var(--muted); font-size: 23px; line-height: 1; }
.auth-progress { display: flex; gap: 6px; margin-bottom: 24px; }
.auth-progress span { flex: 1; height: 4px; border-radius: 99px; background: var(--line); transition: background .25s; }
.auth-progress .filled { background: var(--red); }
.auth-body { text-align: left; }
h2 { margin: 10px 0 12px; color: var(--ink); font-family: 'Fraunces', Georgia, serif; font-size: clamp(27px, 7.4vw, 34px); font-weight: 750; line-height: 1.08; letter-spacing: -.035em; overflow-wrap: anywhere; }
.auth-copy { margin: 0 0 22px; color: var(--muted); font-size: 13px; line-height: 1.65; }
.auth-copy strong { color: var(--ink); white-space: nowrap; }
.auth-ticket { position: relative; display: flex; flex-direction: column; align-items: center; gap: 5px; width: 230px; max-width: 90%; margin: 4px auto 28px; padding: 20px 10px; background: var(--card); border: 2px solid var(--red-line); border-radius: 17px; box-shadow: 0 5px 0 var(--red-soft); transform: rotate(-4deg); }
.auth-ticket::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: 40px; border-top: 2px dashed var(--line); }
.auth-ticket span { color: var(--red-text); font-size: 8px; letter-spacing: .15em; font-weight: 800; }
.auth-ticket b { font: 750 35px 'Fraunces', Georgia, serif; color: var(--ink); }
.auth-ticket i { color: var(--gold-deep); font-style: normal; letter-spacing: .25em; font-size: 15px; margin-bottom: 10px; }
.auth-ticket small { color: var(--muted); font-size: 9px; }
.auth-benefits { display: flex; flex-wrap: wrap; gap: 7px; margin-bottom: 24px; }
.auth-benefits span { padding: 8px 9px; border: 1px solid var(--line); border-radius: 11px; background: var(--card); color: var(--ink); font-size: 10px; font-weight: 700; }
button, input { font-family: inherit; }
button { cursor: pointer; -webkit-tap-highlight-color: transparent; }
button:disabled { opacity: .5; cursor: default; }
button:focus-visible, input:focus-visible { outline: 3px solid var(--red-line); outline-offset: 3px; }
.auth-primary, .auth-secondary { display: flex; width: 100%; align-items: center; justify-content: center; gap: 14px; min-height: 50px; padding: 13px 16px; border-radius: 15px; font-size: 13px; font-weight: 800; transition: transform .18s, box-shadow .18s; }
.auth-primary { margin-top: 16px; border: 2px solid var(--red); color: var(--on-primary); background: var(--red); box-shadow: 0 4px 0 var(--red-deep); }
.auth-primary span { font-size: 20px; line-height: 1; }
.auth-primary:not(:disabled):active { transform: translateY(3px); box-shadow: 0 1px 0 var(--red-deep); }
.auth-primary:disabled { box-shadow: none; }
.auth-secondary { margin-top: 12px; border: 2px solid var(--line); background: var(--card); color: var(--ink); box-shadow: 0 3px 0 #23161a0d; }
.auth-link { display: block; margin: 18px auto 0; padding: 6px; border: 0; background: transparent; color: var(--muted); font-size: 11px; font-weight: 700; }
form > label { display: block; margin-bottom: 8px; color: var(--ink); font-size: 12px; font-weight: 750; }
input:not([type=checkbox]) { width: 100%; min-width: 0; min-height: 53px; padding: 13px 14px; border: 2px solid var(--line); border-radius: 14px; background: var(--card); color: var(--ink); font-size: 16px; font-weight: 650; transition: border-color .18s; }
input:not([type=checkbox]):focus { border-color: var(--red); outline: none; }
input::placeholder { color: var(--muted); opacity: .7; }
input[aria-invalid=true] { border-color: var(--red-text); }
.auth-field-status { min-height: 34px; margin: 8px 0 12px; font-size: 11px; line-height: 1.5; color: var(--muted); }
.auth-field-status.ok { color: var(--ink); font-weight: 750; }
.fan-community .auth-field-status { display: flex; align-items: flex-start; gap: 7px; }
.auth-status-icon { flex: 0 0 18px; height: 18px; display: grid; place-items: center; border-radius: 50%; background: var(--red-soft); font-weight: 850; }
.auth-status-icon :deep(.reward-seal) { width: 18px; height: 18px; }
.auth-success-mark :deep(.reward-seal) { width: 48px; height: 48px; }
.fan-auth:not(.fan-community) .auth-field-status.ok::before { content: '✓ '; color: var(--gold-deep); }
.auth-field-status.error, .auth-error { color: var(--red-text); }
.auth-phone { display: flex; align-items: center; gap: 10px; }
.auth-phone > span { padding: 16px 12px; border: 2px solid var(--line); border-radius: 14px; background: var(--card); font-size: 14px; font-weight: 750; }
form > .auth-consent { display: flex; align-items: flex-start; gap: 10px; padding: 13px; margin: 17px 0 0; border: 2px solid var(--line); border-radius: 14px; background: var(--card); font-size: 11px; font-weight: 500; line-height: 1.6; cursor: pointer; }
form > .auth-consent:first-child { margin: 0 0 16px; }
.auth-inline-link, .auth-legal-links button { border: 0; background: transparent; padding: 0; color: var(--red-text); font: inherit; text-decoration: underline; text-underline-offset: 3px; text-align: left; }
.auth-legal-links { margin: 12px 0 4px; padding: 0; border: 0; background: transparent; box-shadow: none; font-size: 12px; line-height: 1.6; }
.auth-legal-links button { min-height: 32px; background: transparent; box-shadow: none; }
.auth-legal-document h3 { margin: 24px 0 8px; color: var(--ink); font-size: 15px; }
.auth-legal-document p { color: var(--muted); font-size: 14px; line-height: 1.7; overflow-wrap: anywhere; }
.auth-consent input { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--red); }
.auth-note { margin: 14px 0 0; color: var(--muted); font-size: 10px; line-height: 1.6; text-align: center; }
.auth-error { margin: 12px 0; font-size: 12px; line-height: 1.5; }
input.auth-otp { text-align: center; font-size: 27px; letter-spacing: .25em; font-variant-numeric: tabular-nums; }
.auth-success-mark { display: grid; place-items: center; width: 74px; height: 74px; margin: 5px 0 24px; border: 2px solid var(--gold); border-radius: 24px; background: var(--gold-soft); color: var(--gold-deep); font-size: 40px; box-shadow: 0 5px 0 var(--line); animation: auth-stamp .45s cubic-bezier(.2,1.6,.5,1); }
.auth-saved { display: flex; justify-content: space-between; align-items: center; padding: 16px; margin: 20px 0; border: 2px solid var(--gold); border-radius: 15px; background: var(--gold-soft); color: var(--gold-deep); }
.auth-saved span { font-size: 11px; font-weight: 700; }
.auth-saved strong { font: 750 25px 'Fraunces', Georgia, serif; }
.fan-auth-enter-active, .fan-auth-leave-active { transition: opacity .25s; }
.fan-auth-enter-active .auth-panel, .fan-auth-leave-active .auth-panel { transition: transform .32s cubic-bezier(.32,.72,.28,1); }
.fan-auth-enter-from, .fan-auth-leave-to { opacity: 0; }
.fan-auth-enter-from .auth-panel, .fan-auth-leave-to .auth-panel { transform: translateY(100%); }
.auth-step-enter-active, .auth-step-leave-active { transition: opacity .15s, transform .18s; }
.auth-step-enter-from { opacity: 0; transform: translateY(10px); }
.auth-step-leave-to { opacity: 0; transform: translateY(-6px); }
@keyframes auth-stamp { from { opacity: 0; transform: scale(.65) rotate(-12deg); } to { opacity: 1; transform: scale(1) rotate(0); } }
@media (max-height: 650px) { .auth-panel { max-height: 97dvh; } .auth-ticket { margin-bottom: 18px; padding-block: 12px; } .auth-copy { margin-bottom: 14px; } }
@media (prefers-reduced-motion: reduce) { .fan-auth *, .fan-auth-enter-active, .fan-auth-leave-active { animation: none !important; transition: none !important; } }
</style>
