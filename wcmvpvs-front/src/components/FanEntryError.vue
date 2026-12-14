<template>
  <div class="fan-entry-error" role="alert">
    <p>Non è stato possibile caricare la schermata.</p>
    <button type="button" @click="reload">Ricarica la pagina</button>
  </div>
</template>

<script setup>
defineOptions({ inheritAttrs: false });
function reload() { window.location.reload(); }
</script>

<style scoped>
.fan-entry-error {
  position: fixed;
  inset: 0;
  z-index: 1001;
  display: grid;
  place-content: center;
  gap: 16px;
  padding: 24px;
  background: #0f172a;
  color: white;
  text-align: center;
}
button { padding: 12px; border: 1px solid currentColor; border-radius: 12px; }
</style>
