<template>
  <div class="vote-result-goal" :class="{ 'is-unlocked': progress.unlocked, 'is-close': near }">
    <div class="vote-goal-heading">
      <FanRewardSeal v-if="progress.unlocked" medal :animate="unlock" />
      <span v-else class="vote-goal-medal" aria-hidden="true">★</span>
      <span role="status">
        <small>{{ progress.unlocked ? 'TRAGUARDO RAGGIUNTO' : 'IL TUO PROSSIMO TRAGUARDO' }}</small>
        <b>{{ progress.unlocked ? FAN_BADGE_NAME : progress.remaining === 1 ? 'Manca 1 moneta al badge' : `Mancano ${progress.remaining} monete al badge` }}</b>
      </span>
      <strong>{{ progress.current }}<small>/{{ FIRST_FAN_GOAL }}</small></strong>
      <FanRewardSeal v-if="progress.unlocked" class="goal-check" :animate="unlock" />
    </div>
    <div class="journey-bar" role="progressbar" :aria-label="FAN_BADGE_NAME" :aria-valuenow="progress.current" :aria-valuemax="FIRST_FAN_GOAL">
      <span :class="{ 'is-rewarded': cue?.animate && cue.from < progress.percent }"
        :style="{ transform: 'scaleX(' + progress.percent / 100 + ')', '--goal-from': (cue?.from ?? progress.percent) / 100 }"></span>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { FIRST_FAN_GOAL, FAN_BADGE_NAME } from '../fanJourney';
import FanRewardSeal from './FanRewardSeal.vue';

const props = defineProps({ progress: { type: Object, required: true }, cue: Object });
const unlock = computed(() => Boolean(props.cue?.animate && props.cue.unlock));
// Visual emphasis only. The actual goal is computed in fanJourney.
const near = computed(() => !props.progress.unlocked && props.progress.percent >= 80);
</script>

<style scoped>
.vote-result-goal {
  width: 100%; padding: 11px 12px; border-radius: 14px; background: var(--card); border: 1px solid var(--line);
  font-size: 12px; text-align: left; --seal-delay: 860ms;
}
.vote-goal-heading { display: flex; align-items: center; gap: 9px; }
.vote-goal-medal { display: grid; place-items: center; flex: none; width: 31px; height: 35px; border-radius: 10px; background: var(--gold-soft); color: var(--gold-deep); font-size: 20px; }
.vote-goal-heading [role=status] { flex: 1; min-width: 0; }
.vote-goal-heading [role=status] small { display: block; margin-bottom: 3px; color: var(--muted); font-size: 8px; font-weight: 750; letter-spacing: .08em; }
.vote-goal-heading b { display: block; font-size: 11px; line-height: 1.4; }
.vote-goal-heading strong { flex: none; color: var(--red-text); font-size: 21px; font-weight: 900; font-variant-numeric: tabular-nums; }
.vote-goal-heading strong small { margin-left: 1px; color: var(--muted); font-size: 11px; font-weight: 600; }
.journey-bar { height: 9px; border-radius: 99px; background: var(--red-soft); margin-top: 10px; overflow: hidden; }
.journey-bar > span { display: block; height: 100%; border-radius: inherit; transform-origin: left center; background: linear-gradient(90deg, var(--red), var(--gold)); }
.is-close .journey-bar > span { box-shadow: inset -4px 0 0 #fff8; }
.is-unlocked { border-color: var(--gold); background: linear-gradient(115deg, var(--card), var(--gold-soft)); }
.is-unlocked b { font: 750 17px/1.1 'Fraunces', serif; }
.goal-check { --seal-delay: 1300ms; }
@media (prefers-reduced-motion: no-preference) {
  .is-rewarded { animation: goal-fill 520ms var(--fan-out) 440ms both; }
  @keyframes goal-fill { from { transform: scaleX(var(--goal-from)); } }
}
</style>
