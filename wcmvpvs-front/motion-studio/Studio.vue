<script setup>
import { computed, ref, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import registry from 'virtual:registry'
import { palettes, sizes, scenarios, kinds, labels } from './scenarios'
import Icon from './Icon.vue'
import Inspector from './Inspector.vue'
import Timeline from './Timeline.vue'

const { entries, categories } = registry
const query = ref(''), filters = ref(false), search = ref(null)
const options = { intensity: 'Livello', technologies: 'Tecnologia', status: 'Stato' }
const values = k => [...new Set(entries.flatMap(e => e[k]))].sort()
const selected = ref({})
const results = computed(() => entries.filter(e =>
  [e.name, e.category, e.id, e.description, ...e.sources].join(' ').toLowerCase().includes(query.value.toLowerCase().trim()) &&
  Object.entries(selected.value).every(([k, v]) => !v || [e[k]].flat().includes(v))))
const opened = ref([categories[4]])
const filtering = computed(() => query.value || Object.values(selected.value).some(Boolean))
function expand(c) {
  if (filtering.value) return
  opened.value = opened.value.includes(c) ? opened.value.filter(v => v !== c) : [...opened.value, c]
}
const mode = ref('Playground'), chosen = ref('collectible'), index = ref(1), scenario = ref(0), step = ref(0)
const lab = computed(() => mode.value === 'Scenarios')
const steps = computed(() => scenarios[scenario.value][1])
const current = computed(() => entries.find(e => e.id === (lab.value ? steps.value[step.value][0] : chosen.value)))
const variant = computed(() => lab.value && steps.value[step.value][2])
const custom = ref({}), speed = ref(1), theme = ref(0), viewport = ref(0)
const changes = computed(() => Object.keys(custom.value).length > 0)
const entry = computed(() => {
  const original = current.value
  const tracks = original.tracks.map((t,i) => ({ ...t, ...custom.value[i], customEasing: !!custom.value[i]?.easing }))
  const duration = Math.max(0, ...tracks.map(t => t.duration + t.delay + (t.stagger || 0) * (t.count - 1 || 0)))
  return { ...original, tracks, duration, tokens: registry.tokens }
})
const mq = matchMedia('(prefers-reduced-motion: reduce)')
const system = ref(mq.matches), userReduced = ref(false)
const reduced = computed(() => system.value || userReduced.value || variant.value === 'reduced')
const silent = computed(() => reduced.value || ['static','remote'].includes(variant.value))
const locked = computed(() => silent.value || !entry.value.seek)
const stage = ref(null), frame = ref(null), zoom = ref(false), bounds = ref([0,0])
const closed = ref(false), running = ref(false), elapsed = ref(0), sequencing = ref(false)
const sizeStyle = computed(() => {
  const [, w, h] = sizes[viewport.value]
  if (!w) return {}
  const [x,y] = bounds.value
  const scale = Math.min(1, (x - 30) / w, (y - 28) / h)
  return { width: w + 'px', height: h + 'px', transform: 'translate(-50%, -50%) scale(' + scale + ')' }
})
const observer = new ResizeObserver(([e]) => { bounds.value = [e.contentRect.width, e.contentRect.height] })
watch(stage, (el, old) => { if (old) observer.unobserve(old); if (el) observer.observe(el) })
const api = () => frame.value?.contentWindow?.preview
let generation = 0, raf, timer
function stop(clear = false) {
  generation++
  clearTimeout(timer)
  cancelAnimationFrame(raf)
  running.value = sequencing.value = false
  if (clear) api()?.clear()
}
function defaults() {
  custom.value = {}
  speed.value = 1
  index.value = current.value.id === 'collectible' ? 1 : 0
}
function tick() {
  let prev = performance.now()
  running.value = true
  const next = now => {
    elapsed.value = Math.min(entry.value.duration, elapsed.value + Math.max(0, now - prev) * speed.value)
    if (!locked.value) api()?.seek(elapsed.value)
    prev = now
    if (elapsed.value < entry.value.duration) raf = requestAnimationFrame(next)
    else {
      running.value = false
      if (entry.value.tracks.some(t => t.cycle) && locked.value) render('end', sequencing.value)
      else advance()
    }
  }
  raf = requestAnimationFrame(next)
}
function advance() {
  if (!sequencing.value) return
  if (step.value === steps.value.length - 1) { sequencing.value = false; return }
  timer = setTimeout(() => selectStep(step.value + 1, true), 850)
}
async function render(action = 'play', sequence = false) {
  stop()
  const run = generation
  sequencing.value = sequence
  await nextTick()
  if (!api() || run !== generation || document.hidden) return
  const [, primary_color, secondary_color, tertiary_color] = palettes[theme.value]
  const end = action === 'end' || silent.value || !entry.value.duration
  const start = action === 'start'
  const still = silent.value || (!entry.value.seek && (end || start))
  elapsed.value = end ? entry.value.duration : 0
  await api().render({ entry: entry.value, colors: { primary_color, secondary_color, tertiary_color },
    still, start: start && !end, variant: variant.value, reduced: reduced.value })
  if (run !== generation) return
  if (!still && entry.value.seek) api().seek(elapsed.value)
  if (end || start) advance()
  else tick()
}
function toggle() {
  if (running.value && !locked.value) stop()
  else if (!locked.value && elapsed.value < entry.value.duration) tick()
  else render()
}
function seek(time) {
  if (locked.value) return
  stop()
  elapsed.value = time
  api()?.seek(time)
}
function move(id, tab = 'Playground') {
  stop(true)
  chosen.value = id
  mode.value = tab
  closed.value = zoom.value = false
  defaults()
  if (!opened.value.includes(current.value.category)) opened.value = [current.value.category]
  if (tab !== 'Registry') render()
}
function selectStep(i, sequence = false) {
  step.value = i
  closed.value = false
  defaults()
  render('play', sequence)
}
function changeTab(tab) {
  step.value = 0
  move(chosen.value, tab)
}
function configure(field, value) {
  const i = index.value
  if (locked.value || !current.value.tracks[i]?.editable || !entry.value.parameters.includes(field)) return
  const updates = { ...custom.value[i], [field]: value }
  if (current.value.tracks[i][field] === value) delete updates[field]
  if (Object.keys(updates).length) custom.value[i] = updates
  else delete custom.value[i]
  render()
}
function close() {
  stop(true)
  zoom.value = false
  closed.value = true
  nextTick(() => stage.value?.querySelector('button')?.focus())
}
function key(e) {
  if (e.key === 'Escape') {
    if (zoom.value) zoom.value = false
    else if (!closed.value && mode.value !== 'Registry') close()
  }
  if (e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) {
    e.preventDefault()
    search.value?.focus()
  }
}
function ready() {
  const inner = frame.value?.contentDocument
  inner?.addEventListener('keydown', e => {
    if (e.key === 'Escape') key(e)
  })
  render('play', sequencing.value)
}
function preference() { system.value = mq.matches }
function visibility() { if (document.hidden) stop(true); else render('end') }
watch([theme, viewport, zoom], () => render())
watch([userReduced, system], () => render('end'))
onMounted(() => {
  mq.addEventListener('change', preference)
  document.addEventListener('visibilitychange', visibility)
  document.addEventListener('keydown', key)
})
onBeforeUnmount(() => {
  stop(true)
  mq.removeEventListener('change', preference)
  document.removeEventListener('visibilitychange', visibility)
  document.removeEventListener('keydown', key)
  observer.disconnect()
})
</script>

<template>
  <header>
    <div class="brand">
      <svg viewBox="0 0 42 32" width="38" aria-hidden="true"><path fill="currentColor" d="M1 29 15 3h7L8 29zm11 0L26 3h7L19 29zm12 0 8-15 9 15h-8l-1-3-1 3z"/></svg>
      <strong>ABX <span>Motion Studio</span></strong>
    </div>
    <nav aria-label="Strumenti">
      <button v-for="tab in ['Playground','Scenarios','Registry']" :key="tab" :aria-pressed="mode===tab" @click="changeTab(tab)">
        <Icon :name="tab"/>{{ tab==='Scenarios' ? 'Scenario Lab' : tab }}
      </button>
    </nav>
    <div class="utilities">
      <span class="local"><i/>Locale</span>
      <button class="switch" role="switch" :aria-checked="reduced" :disabled="system || variant==='reduced'" @click="userReduced=!userReduced">
        {{ system ? 'Ridotto · sistema' : 'Movimento ridotto' }}<i/>
      </button>
    </div>
  </header>
  <main :class="{ zoom, catalog: mode==='Registry' }">
    <aside v-if="!zoom" class="library">
      <template v-if="!lab">
        <h2>Libreria <small>{{ results.length }}</small></h2>
        <div class="find">
          <label><Icon name="search"/><input ref="search" v-model="query" type="search" placeholder="Cerca animazione" aria-label="Cerca animazione"><kbd v-if="!query">/</kbd></label>
          <button title="Filtri" aria-label="Filtri" :aria-expanded="filters" @click="filters=!filters"><Icon name="filters"/></button>
        </div>
        <div v-if="filters" class="filters">
          <select v-for="(label,k) in options" :key="k" :aria-label="label" :value="selected[k]||''" @change="selected[k]=$event.target.value">
            <option value="">{{ label }}</option><option v-for="v in values(k)" :key="v">{{ v }}</option>
          </select>
        </div>
        <button v-if="filtering" class="link" @click="query=''; selected={}">Azzera filtri</button>
        <div class="groups">
          <template v-for="(cat,i) in categories" :key="cat">
            <section v-if="results.some(e=>e.category===cat)">
              <button class="group" :title="cat" :aria-disabled="!!filtering" :aria-expanded="!!filtering || opened.includes(cat)" @click="expand(cat)">
                <Icon :name="labels[i]" :size="17"/>{{ labels[i] }}<span>{{ results.filter(e=>e.category===cat).length }}</span>
                <Icon :name="filtering || opened.includes(cat)?'down':'right'" :size="13"/>
              </button>
              <div v-if="filtering || opened.includes(cat)" class="items">
                <button v-for="e in results.filter(e=>e.category===cat)" :key="e.id" :data-entry="e.id"
                  :aria-pressed="chosen===e.id && mode==='Playground'" @click="move(e.id)">{{ e.name }} <Icon v-if="e.protected" name="lock" :size="13"/></button>
              </div>
            </section>
          </template>
          <p v-if="!results.length">Nessun risultato</p>
        </div>
      </template>
      <template v-else>
        <h2>Scenari <small>{{ scenarios.length }}</small></h2>
        <div class="groups">
          <button v-for="([title],i) in scenarios" :key="title" class="scenario" :aria-pressed="scenario===i" @click="scenario=i; selectStep(0)">
            <b>{{ 'ABCDEF'[i] }}</b>{{ title }}
          </button>
        </div>
        <p>Fixture sintetiche. Gli intervalli fra gli stati servono alla lettura. Non misurano il flusso reale.</p>
      </template>
    </aside>
    <section v-if="mode==='Registry'" class="registry">
      <div class="row"><h1>Motion Registry</h1><small>v{{ registry.version }} · {{ results.length }} voci</small></div>
      <table>
        <thead><tr><th>Nome</th><th>Categoria</th><th>Livello</th><th>Durata</th><th>Stato</th><th>Anteprima</th></tr></thead>
        <tbody><tr v-for="e in results" :key="e.id">
          <td><button @click="move(e.id)">{{ e.name }} <Icon v-if="e.protected" name="lock"/></button></td>
          <td>{{ e.category }}</td><td><small>{{ e.intensity }}</small></td><td>{{ e.duration }} ms</td><td>{{ e.status }}</td><td>{{ kinds[e.preview] }}</td>
        </tr></tbody>
      </table>
    </section>
    <section v-else class="workbench">
      <div class="titlebar">
        <div>
          <div class="row" aria-live="polite"><h1>{{ entry.name }}</h1><small class="level">{{ entry.intensity }}</small><Icon v-if="entry.protected" name="lock"/></div>
          <div class="subtitle" :class="{ warning: entry.preview==='APPROXIMATION' }">
            {{ kinds[entry.preview] }} <span>·</span> {{ entry.category }}
            <template v-if="changes"> · Esperimento</template>
          </div>
        </div>
        <div class="tools">
          <div class="palette" role="group" aria-label="Tema">
            <button v-for="([name,color],i) in palettes" :key="name" :title="name" :aria-label="name" :aria-pressed="theme===i" :style="{'--swatch': color}" @click="theme=i"></button>
          </div>
          <label class="screen" title="Dimensioni iframe, senza emulazione"><Icon name="phone"/>
            <select v-model="viewport" aria-label="Viewport"><option v-for="([label],i) in sizes" :key="label" :value="i">{{ label }}</option></select>
          </label>
          <button aria-label="Espandi anteprima" :aria-pressed="zoom" @click="zoom=!zoom"><Icon name="expand"/></button>
        </div>
      </div>
      <div ref="stage" class="stage">
        <template v-if="!closed">
          <iframe ref="frame" title="Animazione con dati sintetici" src="./frame.html" :style="sizeStyle" :class="{ device: viewport }" @load="ready" />
          <span class="badge" :class="{ warning: silent }">{{ silent ? 'Stato statico' : entry.protected ? 'Protetta · demo' : 'Preview' }}</span>
          <button class="close" title="Chiudi anteprima" aria-label="Chiudi anteprima" @click="close"><Icon name="close"/></button>
        </template>
        <button v-else class="primary" @click="closed=false">Apri anteprima</button>
      </div>
      <div v-if="!closed" class="player">
        <button class="primary" :disabled="!entry.duration || silent" @click="toggle">
          <Icon :name="running && !locked ? 'pause' : 'play'" />{{ running && !locked ? 'Pausa' : elapsed && elapsed<entry.duration && !locked ? 'Riprendi' : 'Play' }}
        </button>
        <button aria-label="Replay" title="Replay" @click="render()"><Icon name="replay"/></button>
        <span class="divider"></span>
        <button aria-label="Stato iniziale" title="Stato iniziale" :disabled="silent" @click="render('start')"><Icon name="start"/></button>
        <button aria-label="Stato finale" title="Stato finale" @click="render('end')"><Icon name="end"/></button>
        <output>{{ Math.round(elapsed) }} <span>/ {{ entry.duration }} ms</span></output>
        <select v-model="speed" :disabled="locked" aria-label="Velocità">
          <option v-for="s in [.25,.5,1,2]" :key="s" :value="s">{{ s }}×</option>
        </select>
      </div>
      <Timeline v-if="!closed" :entry="entry" :elapsed="elapsed" :index="index" :locked="locked" @seek="seek" @select="index=$event" />
    </section>
    <aside v-if="lab && !zoom" class="steps">
      <h2>{{ scenarios[scenario][0] }}</h2>
      <button class="primary" @click="sequencing ? render('end') : selectStep(0,true)">
        <Icon :name="sequencing?'close':'play'"/>{{ sequencing ? 'Interrompi sequenza' : 'Riproduci sequenza' }}
      </button>
      <button v-for="([id,label,v],i) in steps" :key="i" :aria-current="step===i ? 'step':undefined" class="step" @click="selectStep(i)">
        <b>{{ i+1 }}</b><span>{{ label }}<em>{{ kinds[entries.find(e=>e.id===id).preview] }}{{ v ? ' · '+v : '' }}</em></span>
      </button>
      <p>{{ entry.description }}</p>
    </aside>
    <Inspector v-else-if="mode==='Playground' && !zoom" :entry="entry" :original="current" :index="index" :locked="locked || closed"
      :settings="{ speed, theme:palettes[theme], viewport:sizes[viewport], reduced, custom }" :changed="changes"
      @select="index=$event" @change="configure" @reset="defaults(); render()" />
  </main>
</template>
