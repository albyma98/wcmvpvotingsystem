import { createApp, nextTick } from 'vue'
import Demo from './Demo.vue'
import '../src/assets/fan-motion.css'
import 'virtual:frames.css'
import './frame.css'

let current
let controlled = []

function clear() {
  for (const effect of document.getAnimations()) effect.cancel()
  current?.unmount()
  current = null
  for (const effect of controlled) effect.cancel()
  controlled = []
}

async function render(spec) {
  clear()
  const owner = current = createApp(Demo, spec)
  const demo = owner.mount('#app')
  await nextTick()
  if (current !== owner || spec.still) return
  await demo.run()
  if (current !== owner || !spec.entry.seek) return
  // Freeze real CSS animations (including pseudo-elements) and the shared WAAPI calls.
  // No animation clock survives a demo change.
  controlled = document.getAnimations()
  const seen = new Map()
  const counts = new Map()
  for (const effect of controlled) {
    effect.pause()
    const name = effect.animationName?.replace(/-(?:data-v-)?[a-f0-9]{8}$/, '')
    const node = effect.effect.target
    const index = Number(node?.dataset?.track)
    const matches = spec.entry.tracks.filter(t => t.key && t.key === name)
    const occurrence = counts.get(name) || 0
    counts.set(name, occurrence + 1)
    const track = spec.entry.tracks[index] || matches[occurrence] || matches[0]
    if (track) {
      const i = seen.get(track) || 0
      seen.set(track, i + 1)
      effect.effect.updateTiming({
        iterations: 1, duration: track.duration, easing: track.key ? 'linear' : track.easing,
        delay: track.delay + i * (track.stagger || 0),
      })
      // CSS easing belongs to each keyframe interval, not to the effect as a whole.
      if (track.factor !== undefined) {
        const adjusted = track.keyframes.map(f => ({
          ...f, transform: f.transform?.replace(/(scale|translate[XY])\((-?[.\d]+)/g, (_, fn, n) => {
            const origin = fn === 'scale' ? 1 : 0
            return fn + '(' + (origin + (Number(n) - origin) * track.factor)
          }),
        }))
        effect.effect.setKeyframes(adjusted)
      }
      if (track.key && track.customEasing) {
        effect.effect.setKeyframes(effect.effect.getKeyframes().map(k => ({ ...k, easing: track.easing })))
      }
    }
    effect.currentTime = 0
  }
}
function seek(time) {
  for (const effect of controlled) effect.currentTime = time
}
window.preview = { render, clear, seek }
window.addEventListener('pagehide', clear)
