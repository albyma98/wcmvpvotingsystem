<script setup>
import { ref, nextTick } from 'vue'
import { organizationThemeStyle } from '../src/organizationTheme'
import { useFanMotion, useFanNotice } from '../src/fanLiveMotion'
import { useFanRanking } from '../src/fanRanking'
import { journeyProgress } from '../src/fanJourney'
import FanPlayerCard from '../src/components/FanPlayerCard.vue'
import FanMatchCard from '../src/components/FanMatchCard.vue'
import FanMvpVoteFlight from '../src/components/FanMvpVoteFlight.vue'
import FanMvpCelebration from '../src/components/FanMvpCelebration.vue'
import FanMvpRoster from '../src/components/FanMvpRoster.vue'
import MvpPlayerCarousel from '../src/components/MvpPlayerCarousel.vue'
import FanRewardSeal from '../src/components/FanRewardSeal.vue'
import FanRewardGoal from '../src/components/FanRewardGoal.vue'
import FanAvatar from '../src/components/FanAvatar.vue'
import FanCollectionPanel from '../src/components/FanCollectionPanel.vue'
import FanHomeSplash from '../src/components/FanHomeSplash.vue'
import FanSkeleton from '../src/components/FanSkeleton.vue'
import FanNotice from '../src/components/FanNotice.vue'

const props = defineProps(['entry', 'colors', 'still', 'start', 'variant', 'reduced'])
const { id, tracks } = props.entry
const theme = organizationThemeStyle(props.colors)
const club = 'Aurora Basket'
const items = ['Riviera', 'Orione', 'Levante'].map((opponent, i) => ({
  kind: 'match_card', key: 'match_card', event_id: i + 1, club_name: club, opponent, event_date: '2026-03-' + (21 - i),
}))
const players = ['Alex Vela', 'Ari Valle', 'Elia Riva'].map((name, i) => ({
  id: i + 1, name, fullName: name, number: 12 + i, subtitle: 'Ala',
}))
const sponsors = ['left', 'right'].map((side, i) => ({
  placement: 'post_vote_' + side,
  sponsor: { sponsorId: i + 1, name: 'Test ' + side, imageUrl: 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="104" height="45"><text x="52" y="28" fill="#222" text-anchor="middle" font-family="sans-serif" font-weight="bold">DEMO ' + (i + 1) + '</text></svg>') },
}))
const motion = useFanMotion()
const { feedback, notify, dismiss } = useFanNotice()
const initialRows = [{ rank: 1, name: 'Luce', points: 90 }, { rank: 2, name: 'Ari', points: 80, is_me: true }, { rank: 3, name: 'Leo', points: 72 }]
const finalRows = [{ ...initialRows[1], rank: 1, points: 95 }, { ...initialRows[0], rank: 2 }, initialRows[2]]
const after = ref(props.still && !props.start)
const rows = ref(after.value ? finalRows : initialRows)
const { list, keys } = useFanRanking(rows, ref('demo'))
const selected = ref(after.value ? 1 : null)
const flying = ref(false)
const destination = ref(null)
const target = ref(null)
const extra = ref(null)
const wrapper = ref(null)
const notice = () => props.variant === 'error' ? notify('Dati non disponibili. Riprova.', 'error') : notify('Connessione ripristinata', 'info')
if ((id === 'exit' && !after.value) || (id === 'notice' && after.value)) {
  feedback.value = props.variant === 'error' ? { type: 'error', message: 'Dati non disponibili. Riprova.' } : { type: 'info', message: 'Connessione ripristinata' }
}
const progress = journeyProgress({ rewards: { vote: 10, quiz: 15 } })
function animate(el, index, frames = tracks[index].keyframes) {
  const track = tracks[index]
  el.dataset.track = index
  motion.play(el, frames, track.duration, track.easing)
}
function fx(key, index = 0) {
  const t = tracks.find(t => t.key === key)
  return t && !props.still ? { animation: [key, t.duration + 'ms', t.easing, (t.delay + (t.stagger || 0) * index) + 'ms', 'both'].join(' ') } : {}
}
function coin(i) {
  const sign = i % 2 ? 1 : -1
  return { ...fx('coin-fly', i), '--flight-x': '96px', '--flight-y': '-144px',
    '--flight-bend': sign * (25 + i * 8) + 'px', '--flight-lift': -38 - i * 9 + 'px', '--flight-spin': sign * (160 + i * 35) + 'deg' }
}
async function run() {
  const el = target.value
  wrapper.value.getBoundingClientRect()
  after.value = true
  switch (id) {
    case 'flight': flying.value = true; break
    case 'roster': case 'organic': selected.value = 1; break
    case 'ranking': rows.value = finalRows; break
    case 'stack': wrapper.value.querySelector('.deck-toggle')?.click(); break
    case 'notice': notice(); notice(); break
    case 'exit': dismiss(); break
    case 'icon': motion.swap(extra.value); break
    case 'shake': motion.shake(el); break
    case 'reaction': case 'removal': animate(el, 0); animate(extra.value, 1); break
    case 'message': case 'preview': case 'checkbox': animate(el, 0); break
    case 'press':
      motion.play(el, [
        { transform: 'none', easing: tracks[0].easing },
        { transform: 'translateY(1px) scale(.98)', offset: tracks[0].duration / props.entry.duration, easing: tracks[1].easing },
        { transform: 'none' },
      ], props.entry.duration, 'linear')
      break
    case 'sheet': case 'auth':
      animate(el, 0, [{ opacity: 0 }, { opacity: 1 }])
      animate(extra.value, 1, [{ transform: 'translateY(100%)' }, { transform: 'none' }])
      break
    case 'step': case 'receipt': case 'slot':
      animate(el, 0, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }])
      break
    case 'rows': case 'partner': animate(el, 0, [{ transform: 'scale(.98)' }, { transform: 'none' }]); break
    case 'shop': animate(el, 0, [{ transform: 'rotate(2deg)' }, { transform: 'none' }]); break
    case 'tabs': animate(el, 0, [{ transform: 'translateX(-100%)' }, { transform: 'none' }]); break
  }
  await nextTick()
}
defineExpose({ run })
</script>

<template>
  <main ref="wrapper" class="cento-root" :class="{ still, reduced }" :style="theme" :data-id="id">
    <div v-if="id === 'foundation'" class="tokens">
      <b>L0 → L5</b>
      <code v-for="(value, key) in entry.tokens" :key="key">{{ key }} &nbsp; {{ value }}</code>
    </div>
    <div v-else-if="['collectible', 'foil', 'reflection', 'shop'].includes(id)" class="award">
      <div v-if="id === 'collectible'" class="light" :style="fx('collectible-light')"></div>
      <div ref="target" class="art" :style="fx('collectible-arrival')">
        <FanMatchCard :memory="items[0]" />
        <span v-if="id === 'reflection'" class="mirror"><i :style="fx('card-reflection')"></i></span>
        <span v-else-if="id !== 'shop'" class="fan-foil"></span>
      </div>
      <div v-if="id === 'collectible'" class="caption">
        <FanRewardSeal :animate="!still" :style="{ '--seal-delay': tracks[4].delay + 'ms' }" />
        <strong :style="fx('collectible-title')">Ricordo acquisito</strong>
      </div>
    </div>
    <FanAvatar v-else-if="id === 'frame'" name="Ari Valle" framed :size="170" />
    <div v-else-if="id === 'seal' || id === 'medal'" class="prize">
      <FanRewardSeal :medal="id === 'medal'" :animate="!still" />
      <strong>{{ id === 'medal' ? 'Tifoso Attivo' : 'Missione completata' }}</strong>
    </div>
    <div v-else-if="id === 'goal'" class="panel">
      <FanRewardGoal :progress="start ? journeyProgress({rewards:{vote:10}}) : progress" :cue="{ from:40, unlock:true, animate:!still }" />
    </div>
    <div v-else-if="id === 'stack'" class="panel collection">
      <FanCollectionPanel nickname="Ari" :club-name="club" registered :busy="reduced" :collection="{ items, matches_followed: 3 }" :initially-expanded="still && !start" />
    </div>
    <div v-else-if="id === 'flight'" class="receipt">
      <div ref="destination"><FanPlayerCard :player="players[0]" selected /></div>
      {{ start ? 'Conferma voto' : 'Voto confermato' }}
      <FanMvpVoteFlight v-if="flying" :player="players[0]" :destination="destination" :sponsors="sponsors" @finished="flying=false" />
    </div>
    <div v-else-if="id === 'champion'" class="panel"><FanMvpCelebration compact :player="players[0]" /></div>
    <div v-else-if="id === 'organic'" class="panel" :inert="reduced"><MvpPlayerCarousel :players="players.slice(0,1)" :selected-player-id="selected" can-confirm /></div>
    <div v-else-if="['deal','roster','pending'].includes(id)" class="panel" :class="{ 'skip-deal': id !== 'deal' }">
      <FanMvpRoster :players="players" active can-vote :selected-player-id="id === 'roster' ? selected : null"
        :pending-player-id="id === 'pending' ? 1 : null" :busy="id === 'pending'" @select="p => selected=p.id" />
    </div>
    <div v-else-if="id === 'wallet' || id === 'coins'" :class="{ flight: id==='coins' }">
      <div class="balance" :style="fx('wallet-pop')"><i>★</i><b :style="fx('balance-change')">{{ start ? 10 : 25 }}</b></div>
      <template v-if="id === 'coins'">
        <strong>+15 monete</strong>
        <i v-for="i in still ? 0 : tracks[0].count" :key="i" :style="coin(i-1)">★</i>
      </template>
    </div>
    <div v-else-if="id === 'bonus' || id === 'invite'" class="prize">
      <div class="bonus" :style="fx('mvp-reward-pop')">{{ id === 'invite' ? 'Vota MVP' : '+15 monete' }}<i v-if="!still" :style="fx('mvp-invite-shine')"></i></div>
      <strong v-if="id === 'bonus'" :style="fx('mvp-copy-in')">Bonus confermato</strong>
    </div>
    <div v-else-if="id === 'feedback'" class="prize">
      <div :style="fx('feedback-halo')"><div :style="fx('feedback-seal')"><FanRewardSeal /></div></div>
      <span v-if="!still" class="confetti" :style="fx('feedback-confetti')">✦　✧　　　✦  ✧</span>
      <strong :style="fx('feedback-copy')">Grazie per la risposta</strong>
    </div>
    <FanHomeSplash v-else-if="id === 'splash'" :name="club" :colors="colors" />
    <div v-else-if="id === 'skeleton'" class="panel"><FanSkeleton kind="roster" /></div>
    <div v-else-if="id === 'missions'" class="missions">
      <b v-for="(name,i) in ['Quiz', 'Reazione', 'Tap']" :key="name" :style="fx('mission-card-in',i)">{{ name }}</b>
    </div>
    <div v-else-if="id === 'sheet' || id === 'auth'" class="sheet-demo" v-show="!start">
      <div ref="target"></div>
      <section ref="extra" class="panel"><b>{{ id === 'auth' ? 'Registrati' : 'Profilo tifoso' }}</b><p>{{ club }}</p><FanAvatar name="Ari" /></section>
    </div>
    <div v-else-if="id === 'press' || id === 'swap'" class="home-scroll">
      <button ref="target" type="button" class="home-shortcut">
        <Transition name="fan-swap"><span :key="after">{{ id === 'press' ? 'Gioca' : after ? 'Invio…' : 'Conferma' }}</span></Transition>
      </button>
    </div>
    <div v-else-if="id === 'ranking'" class="panel">
      <ol ref="list"><li v-for="(row,i) in rows" :key="keys[i]">
        <span v-if="row.is_me" class="rank-accent"></span><b class="leaderboard-rank">{{ row.rank }}</b>
        {{ row.name }} {{ row.is_me ? '· Tu' : '' }}<strong class="row-pts">{{ row.points }}</strong>
      </li></ol>
    </div>
    <div v-else-if="id === 'tabs'" class="tabs panel"><span>Generale</span><span ref="target">Questa giornata</span></div>
    <div v-else-if="id === 'notice' || id === 'exit'" class="panel">
      <b>{{ variant === 'error' ? 'Partita' : 'Chat Live' }}</b><FanNotice :notice="feedback" @dismiss="dismiss" />
    </div>
    <div v-else-if="['reaction','removal','message','preview','chat'].includes(id)" class="panel">
      <section :style="fx('chat-in')">
        <b>Chat Live</b>
        <p :ref="el => { if (['message','preview'].includes(id)) target=el }">Ari · Che rimonta!</p>
        <div v-if="id === 'reaction' || id === 'removal'" class="react" :class="{ mine: (id === 'reaction') === after }">
          <span ref="target">🔥</span><strong ref="extra">{{ variant === 'remote' ? 10 : (id === 'reaction') === after ? 9 : 8 }}</strong>
        </div>
      </section>
    </div>
    <div v-else-if="id === 'checkbox'" class="panel"><label><input ref="target" type="checkbox" :checked="after"> Conferma di prova</label></div>
    <div v-else-if="id === 'shake'" class="panel">
      <b>{{ variant === 'otp' ? 'Codice di prova' : 'Nickname' }}</b>
      <p ref="target" class="field">{{ variant === 'otp' ? '••••••' : 'A' }}</p>
      <small>{{ variant === 'otp' ? 'Codice errato' : 'Nickname non valido' }}</small>
    </div>
    <div v-else-if="id === 'stamp'" class="prize"><div :style="fx('auth-stamp')"><FanRewardSeal /></div><strong>Accesso confermato</strong></div>
    <div v-else ref="target" class="panel" :class="{ 'fan-reveal': id === 'reveal' }">
      <template v-if="id === 'icon'">Nickname disponibile <span ref="extra">✓</span></template>
      <template v-else>{{ { rows:'Profilo tifoso', slot:'Nuova domanda', step:'Verifica in corso…', partner:'Partner demo', receipt:'Voto confermato', reveal: 'Partita disponibile' }[id] }}</template>
    </div>
  </main>
</template>
