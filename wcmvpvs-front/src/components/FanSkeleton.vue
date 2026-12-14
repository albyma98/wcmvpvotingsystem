<template>
  <span class="fan-skeleton" :class="'fan-skeleton--' + kind" aria-hidden="true">
    <template v-if="kind === 'roster'">
      <span class="hint"></span>
      <span class="track">
        <span v-for="i in 3" :key="i" class="silhouette"></span>
      </span>
    </template>
    <template v-else-if="kind === 'rows'">
      <span v-for="i in 3" :key="i" class="row"></span>
    </template>
  </span>
</template>

<script setup>
defineProps({ kind: { type: String, default: 'line' } });
</script>

<style scoped>
.fan-skeleton {
  display: block;
  position: relative;
  overflow: hidden;
  pointer-events: none;
  flex: none;
  --surface: var(--red-soft);
}
@supports (color: color-mix(in srgb, red, white)) {
  .fan-skeleton { --surface: color-mix(in srgb, var(--red) 9%, var(--card)); }
}
.fan-skeleton--line, .fan-skeleton--balance, .hint, .row, .silhouette {
  background: var(--surface);
  border-radius: 8px;
}
.fan-skeleton--line { height: 1em; width: min(100%, 8rem); }
.fan-skeleton--balance { width: 3ch; height: 1em; }
.hint { display: block; width: 48%; height: 12px; margin: 3px 0; }
.track { display: flex; justify-content: center; gap: 10px; padding: 6px 0; }
.silhouette {
  flex: 0 0 clamp(125px, 34vw, 142px);
  height: calc(clamp(160px, 43vw, 174px) + 8px);
  transform: scale(.88);
  clip-path: polygon(0 9%,17% 4%,50% 0,83% 4%,100% 9%,100% 85%,89% 93%,50% 100%,11% 93%,0 85%);
}
.silhouette::before, .silhouette::after {
  content: '';
  display: block;
  background: var(--card);
  opacity: .7;
  border-radius: 50%;
  width: 34%;
  aspect-ratio: 1;
  margin: 27% auto 0;
}
.silhouette::after { width: 70%; height: 25%; margin-top: 3%; border-radius: 50% 50% 8px 8px; }
.row { display: block; height: 44px; margin-bottom: 6px; }
@media (prefers-reduced-motion: no-preference) {
  .fan-skeleton::after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, transparent 30%, var(--card) 50%, transparent 70%);
    opacity: .5;
    animation: fan-sweep 1.6s ease-in-out infinite;
  }
}
@keyframes fan-sweep { from { transform: translateX(-100%); } to { transform: translateX(100%); } }
</style>
