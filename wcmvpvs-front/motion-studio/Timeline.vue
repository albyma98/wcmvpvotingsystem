<script setup>
import Icon from './Icon.vue'
const props = defineProps(['entry','elapsed','index','locked'])
defineEmits(['select','seek'])
const pct = n => (n / props.entry.duration * 100) + '%'
</script>
<template>
  <div class="timeline" v-if="entry.duration">
    <div class="row"><Icon name="timeline" /><strong>Timeline</strong><small>{{ entry.tracks.length }}</small>
      <span class="right">{{ locked ? 'Sola lettura' : 'Trascina per esplorare' }}</span>
    </div>
    <div class="ruler">
      <span v-for="i in 5" :key="i">{{ Math.round((i-1)*entry.duration/4) }}{{ i===5?' ms':'' }}</span>
      <input v-if="!locked" type="range" min="0" :max="entry.duration" :value="elapsed" aria-label="Posizione temporale" @input="$emit('seek',+$event.target.value)">
    </div>
    <div class="tracks">
      <div v-for="(track,i) in entry.tracks" :key="i" :style="{'--tint':'var(--track'+i%4+')'}" class="track">
        <button :title="track.name" :aria-pressed="i===index" @click="$emit('select',i)">{{ track.name }}</button>
        <div class="lane" :title="track.delay+' ms + '+track.duration+' ms'+(track.stagger?' · stagger '+track.stagger+' ms':'')">
          <div v-for="j in track.count || 1" :key="j" class="bar" :class="{active:i===index}"
            :style="{left:pct(track.delay+(track.stagger||0)*(j-1)),width:pct(track.duration),top:((j-1)*50/(track.count||1))+'%',height:track.count?'45%':'100%'}">
            <i v-for="k in track.offsets" :key="k" :style="{left:(k*100)+'%'}"></i>
          </div>
          <div class="needle" :style="{left:pct(elapsed)}"></div>
        </div>
      </div>
    </div>
  </div>
  <div class="timeline" v-else>Token ereditati · nessuna timeline</div>
</template>
