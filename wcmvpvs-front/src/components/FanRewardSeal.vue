<template>
  <span class="reward-seal" :class="{ 'is-medal': medal, 'is-arriving': animate }" aria-hidden="true">
    <svg v-if="medal" viewBox="0 0 32 36" fill="none">
      <path d="m8 3 8 12L24 3M11 3l5 8 5-8" stroke="currentColor" stroke-width="3" />
      <circle cx="16" cy="23" r="10" stroke="currentColor" stroke-width="2" />
      <path d="m16 17 1.7 3.5 3.8.6-2.8 2.7.6 3.8-3.3-1.8-3.3 1.8.6-3.8-2.8-2.7 3.8-.6Z" fill="currentColor" />
    </svg>
    <svg v-else viewBox="0 0 24 24" fill="none">
      <path d="m5 12 4.5 4.5L19 7" pathLength="1" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
    </svg>
    <span v-if="medal && animate" class="fan-foil"></span>
  </span>
</template>

<script setup>
defineProps({ medal: Boolean, animate: Boolean });
</script>

<style scoped>
.reward-seal {
  position: relative; display: inline-grid; place-items: center; flex: none;
  width: 23px; height: 23px; border-radius: 50%; overflow: hidden;
  color: #623807; background: linear-gradient(135deg, #fff5cf, #f8c654 62%, #d59936);
  box-shadow: inset 0 1px 1px #fff9, inset 0 -2px 2px #99490636, 0 2px 4px #6529001a;
}
.reward-seal.is-medal { width: 38px; height: 42px; border-radius: 12px; }
.reward-seal svg { width: 76%; height: 80%; }
@media (prefers-reduced-motion: no-preference) {
  .is-arriving { animation: seal-in var(--fan-spatial) var(--fan-spring) var(--seal-delay, 0ms) both; }
  .is-arriving:not(.is-medal) path { stroke-dasharray: 1; animation: seal-check var(--fan-state) var(--fan-out) calc(var(--seal-delay, 0ms) + 100ms) both; }
  .is-arriving.is-medal { animation-duration: 540ms; --foil-delay: calc(var(--seal-delay, 0ms) + 350ms); }
  @keyframes seal-in {
    from { opacity: 0; transform: scale(.72) rotate(-12deg); }
    70% { opacity: 1; transform: scale(1.05) rotate(3deg); }
  }
  @keyframes seal-check { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
}
</style>
