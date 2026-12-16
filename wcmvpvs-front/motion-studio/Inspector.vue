<script setup>
import { ref, computed } from 'vue'
import Icon from './Icon.vue'
import { kinds } from './scenarios'
const props = defineProps(['entry','original','index','locked','settings','changed'])
defineEmits(['select','change','reset'])
const tab = ref(0), copied = ref('')
const track = computed(() => props.entry.tracks[props.index])
const readonly = computed(() => props.locked || !track.value?.editable)
const base = computed(() => props.original.tracks[props.index])
const fields = { duration:'Durata', delay:'Ritardo', stagger:'Stagger' }
const curves = computed(() => [...new Set([base.value.easing, ...Object.values(props.entry.tokens).filter(v=>v.startsWith('cubic')), 'linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'])])
const points = computed(() => {
  const curve = track.value.easing
  const p = { linear:[0,0,1,1], ease:[.25,.1,.25,1], 'ease-in':[.42,0,1,1], 'ease-out':[0,0,.58,1], 'ease-in-out':[.42,0,.58,1] }
  const [a,b,c,d] = p[curve] || curve.slice(13,-1).split(',').map(Number)
  return [a*240, 91-b*68, c*240, 91-d*68]
})
function info(e) {
  return {
    Categoria: e.category + ' · ' + e.intensity, Stato: e.status, Anteprima: kinds[e.preview],
    Trigger: e.trigger, 'Durata ABX': props.original.duration + ' ms', Tecnologie: e.technologies,
    'Proprietà': e.properties, 'Reduced motion': e.reduced, Interruzioni: e.interrupt, Cleanup: e.cleanup,
    'Accessibilità': e.accessibility, Economia: e.economy, Commerciale: e.commercial,
    Riuso: e.reuse, Sorgenti: e.sources, Consumer: e.consumers, Test: e.tests,
  }
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
    copied.value = 'Copiato'
  } catch { copied.value = 'Seleziona e copia il testo manualmente.' }
}
function download() {
  const data = { version: 1, laboratoryOnly: true, id: props.entry.id, original: props.original, settings: props.settings }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], { type:'application/json' }))
  a.download = 'abx-' + data.id + '.json'
  a.click()
  URL.revokeObjectURL(a.href)
}
</script>
<template>
  <aside class="inspector">
    <div class="tabs">
      <button v-for="(label,i) in ['Parametri','Dettagli','Codice']" :key="label" :aria-pressed="tab===i" @click="tab=i; copied=''">{{ label }}</button>
    </div>
    <div class="details" :key="entry.id+':'+tab">
      <div class="row"><h2>Inspector</h2><small :class="{warning:changed}">{{ entry.protected ? 'Protetta' : changed ? 'Esperimento' : readonly ? 'Sola lettura' : 'ABX default' }}</small></div>
      <select v-if="track" aria-label="Traccia" :value="index" @change="$emit('select', +$event.target.value)">
        <option v-for="(t,i) in entry.tracks" :key="i" :value="i">{{ t.name }}</option>
      </select>
      <template v-if="tab===0 && track">
        <div class="params">
          <template v-for="(name,k) in fields" :key="k">
            <label v-if="k in track">
              <span class="row">{{ name }}<del v-if="base[k]!==track[k]">{{ base[k] }}</del><output>{{ track[k] }} ms</output></span>
              <input v-if="!readonly" type="range" :aria-label="name" :min="k==='duration'?1:0" :max="Math.max(base[k],k==='stagger'?200:1500)" :value="track[k]" @input="$emit('change',k,+$event.target.value)">
            </label>
          </template>
          <label v-if="track.factor != null">
            <span class="row">Ampiezza <output>{{ Math.round(track.factor * 100) }}%</output></span>
            <input v-if="!readonly" type="range" aria-label="Ampiezza" min="0" max="1.5" step=".05" :value="track.factor" @input="$emit('change','factor',+$event.target.value)">
          </label>
        </div>
        <label class="ease">Easing
          <select aria-label="Easing" :value="track.easing" :disabled="readonly" @change="$emit('change','easing',$event.target.value)">
            <option v-for="curve in curves" :key="curve" :value="curve">{{ curve }}</option>
          </select>
          <del v-if="base.easing!==track.easing">{{ base.easing }}</del>
        </label>
        <div class="graph">
          <svg viewBox="-4 -26 248 135" role="img" aria-label="Curva di interpolazione">
            <path d="M0 91 240 23" stroke="#525762" stroke-dasharray="4 5"/>
            <path :d="'M0 91L'+points.slice(0,2).join(' ')+'M240 23L'+points.slice(2).join(' ')" stroke="#88917e"/>
            <path :d="'M0 91C'+points.join(' ')+' 240 23'" stroke="currentColor" stroke-width="2.5" fill="none"/>
            <circle v-for="i in [0,2]" :key="i" :cx="points[i]" :cy="points[i+1]" r="3" fill="currentColor"/>
          </svg>
        </div>
        <div class="tags"><small v-for="field in track.properties" :key="field">{{ field }}</small></div>
        <p>{{ entry.description }}</p>
        <p class="muted">{{ track.cycle ? 'Durata di un ciclo. ' : '' }}{{ readonly ? 'Tempi di riferimento. Controllo manuale disabilitato.' : 'Le modifiche valgono solo nello Studio.' }}</p>
      </template>
      <template v-else-if="tab===2">
        <p v-for="source in entry.sources" :key="source" class="path">src/{{ source }}</p>
        <section v-for="(code,label) in { 'Esempio':entry.example, 'Sorgente':track?.snippet || JSON.stringify(entry.tokens,null,2) }" :key="label">
          <div class="row">{{ label }} <button class="right" @click="copy(code)"><Icon name="copy"/>Copia</button></div>
          <pre>{{ code }}</pre>
        </section>
        <span role="status">{{ copied }}</span>
      </template>
      <template v-else>
        <p>{{ entry.description }}</p>
        <p v-if="track">Keyframe · {{ track.offsets.map(v=>Math.round(v*100)+'%').join(' → ') }}</p>
        <dl><template v-for="(v,k) in info(entry)" :key="k">
          <dt>{{ k }}</dt><dd>{{ Array.isArray(v)?v.join('\n'):v }}</dd>
        </template></dl>
      </template>
    </div>
    <div class="bottom">
      <button :disabled="!changed && settings.speed===1" @click="$emit('reset')"><Icon name="replay"/>Reset ABX</button>
      <button @click="download"><Icon name="export"/>JSON</button>
    </div>
  </aside>
</template>
