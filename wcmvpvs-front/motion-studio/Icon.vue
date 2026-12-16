<script setup>
defineProps({ name: String, size: { default: 16 } })
const paths = {
  play: 'M6 4v16l14-8Z', pause: 'M7 5v14M17 5v14', replay: 'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  start: 'M5 5v14M19 5 9 12l10 7Z', end: 'M19 5v14M5 5l10 7-10 7Z',
  close:'m6 6 12 12M6 18 18 6', right:'m9 6 6 6-6 6', down:'m6 9 6 6 6-6',
  copy:'M9 9h12v12H9zM15 5V3H3v12h2', check:'m4 12 5 5L20 6',
  export:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2 6 5 5',
  filters:'M3 6h4m4 0h10M7 4h4v4H7ZM3 17h10m4 0h4m-8-2h4v4h-4Z',
  phone:'M7 2h10q2 0 2 2v16q0 2-2 2H7q-2 0-2-2V4q0-2 2-2ZM11 18h2',
  expand:'M9 4H4v5m11-5h5v5M9 20H4v-5m11 5h5v-5', lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3m-4 5v1',
  Playground:'M3 3h18v18H3zM10 8l6 4-6 4Z', Registry:'M3 4h18v16H3zM3 10h18M3 15h18M9 10v10',
  Scenarios:'M9 3h6m-5 0v7l-6 9q-1 2 2 2h12q3 0 2-2l-6-9V3M7 15h10',
  Foundation:'m12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  Interaction:'m4 4 17 7-7 2 5 6-2 2-6-6-2 6Z', Navigation:'M3 5h18v14H3ZM3 10h18M9 10v9',
  Loading:'M12 3v3m6-1-2 2m5 5h-3m1 6-2-2m-5 5v-3m-7 1 2-2m-4-5h3M5 5l2 2',
  Reward:'M7 3h10v5q0 7-5 7T7 8ZM7 6H2q0 6 6 6m9-6h5q0 6-6 6m-4 3v5m-4 1h8',
  Community:'M13 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0ZM2 20q0-5 7-5t7 5M17 5q6 3 0 6m1 4q4 1 4 5',
  Feedback:'M3 4h18v13H9l-5 4ZM8 9h8m-8 4h4', Sponsored:'m12 2 9 4q0 12-9 16Q3 18 3 6Zm-4 9 3 3 5-5',
  timeline:'M4 5h7v3H4zm5 6h10v3H9zm5 6h7v3h-7z', code:'m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-10-1v6m0-10v.5',
  motion:'M2 12h5l4-9 4 18 3-9h4', menu:'M3 6h18M3 12h18M3 18h18',
}
</script>
<template>
  <svg :width="size" :height="size" viewBox="0 0 24 24" :fill="name === 'play' ? 'currentColor' : 'none'" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path :d="paths[name]" /></svg>
</template>
