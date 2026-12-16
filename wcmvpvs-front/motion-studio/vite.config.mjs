import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { normalizePath } from 'vite'
import vue from '@vitejs/plugin-vue'
import { registry } from './registry.mjs'
import { frames } from './sources.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))
const src = normalizePath(resolve(root, '../src')) + '/'
const allowed = new Set([
  'assets/fan-motion.css', 'fanRanking.js', 'fanLiveMotion.js', 'fanJourney.js', 'organizationTheme.js',
  ...['FanAvatar', 'FanCollectionPanel', 'FanHomeSplash', 'FanMatchCard', 'FanMvpCelebration',
    'FanMvpRoster', 'FanMvpVoteFlight', 'FanNotice', 'FanPlayerCard', 'FanRewardGoal', 'FanRewardSeal',
    'FanSkeleton', 'MvpPlayerCarousel'].map(name => 'components/' + name + '.vue'),
  ...['avatar-frame', 'avatar-frame-small', 'match-card', 'match-card-volleyball']
    .map(name => 'assets/fan-collectibles/' + name + '.webp'),
])
function isolation() {
  return {
    name: 'abx-local-studio', enforce: 'pre',
    resolveId(id, importer) {
      if (id === './SponsorBanner.vue' && importer && normalizePath(importer) === src + 'components/FanMvpVoteFlight.vue') {
        return normalizePath(resolve(root, 'PartnerSlot.vue'))
      }
      if (id === 'virtual:registry' || id === 'virtual:frames.css') return '\0' + id
    },
    load(id) {
      if (id === '\0virtual:registry') return 'export default ' + JSON.stringify(registry)
      if (id === '\0virtual:frames.css') return [...frames.values()].map(({ rule }) => rule.toString()).join('\n')
    },
    buildEnd(error) {
      if (error) return
      for (const id of this.getModuleIds()) {
        const path = normalizePath(id.split('?')[0])
        if (path.startsWith(src) && !allowed.has(path.slice(src.length))) this.error('Modulo esterno al laboratorio: ' + path)
      }
    },
  }
}
export function config(outDir, host) {
  return {
    root, configFile: false, publicDir: false, envDir: false, envPrefix: 'ABX_STUDIO_NO_ENV_',
    plugins: [isolation(), vue()], css: { postcss: { plugins: [] } },
    build: { outDir, rollupOptions: { input: [resolve(root, 'index.html'), resolve(root, 'frame.html')] } },
    preview: {
      host, port: 4175, strictPort: true, headers: {
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'",
        'Referrer-Policy': 'no-referrer',
      },
    },
  }
}
