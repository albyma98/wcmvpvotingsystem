<template>
  <Transition name="fan-notice" @before-enter="enable" @before-leave="disable">
    <div v-if="notice" class="fan-notice" :class="notice.type">
      <FanRewardSeal v-if="notice.type === 'success'" />
      <span v-else class="notice-sign" aria-hidden="true">{{ notice.type === 'info' ? 'i' : '!' }}</span>
      <span :role="notice.type === 'error' ? 'alert' : 'status'">{{ notice.message }}</span>
      <button type="button" aria-label="Chiudi notifica" @click="$emit('dismiss')">×</button>
    </div>
  </Transition>
</template>

<script setup>
import FanRewardSeal from './FanRewardSeal.vue';

defineProps({ notice: Object });
defineEmits(['dismiss']);
function enable(el) {
  el.inert = false;
  el.removeAttribute('aria-hidden');
}
function disable(el) {
  el.inert = true;
  el.setAttribute('aria-hidden', 'true');
}
</script>

<style scoped>
/* Always in normal flow inside the owning panel. Never floats over the home. */
.fan-notice {
  display: flex; flex: none; align-items: center; gap: 9px; padding: 3px 4px 3px 11px;
  min-width: 0; border-radius: 12px; border: 1px solid var(--line); background: var(--card);
  color: var(--ink); font-size: 13px; font-weight: 650; line-height: 1.35; text-align: left;
  overflow-wrap: anywhere;
}
.success { background: var(--gold-soft); }
.warning, .error { background: var(--red-soft); }
.notice-sign { display: grid; place-items: center; flex: 0 0 21px; height: 21px; border: 1.5px solid currentColor; border-radius: 50%; color: var(--red-text); }
.fan-notice button { margin-left: auto; flex: none; border: 0; border-radius: 10px; background: transparent; color: inherit; min-height: 38px; min-width: 38px; padding: 0; font-size: 21px; cursor: pointer; }
.fan-notice button:focus-visible { outline: 2px solid var(--red-text); }
.fan-notice-leave-active { pointer-events: none; }
@media (prefers-reduced-motion: no-preference) {
  .fan-notice-enter-active { transition: opacity var(--fan-state), transform var(--fan-state) var(--fan-out); }
  .fan-notice-leave-active { transition: opacity var(--fan-fast), transform var(--fan-fast) var(--fan-ease); }
  .fan-notice-enter-from { opacity: 0; transform: translateY(8px) scale(.985); }
  .fan-notice-leave-to { opacity: 0; transform: translateY(4px); }
}
@media (prefers-reduced-motion: reduce) {
  .fan-notice { transition: none; }
}
</style>
