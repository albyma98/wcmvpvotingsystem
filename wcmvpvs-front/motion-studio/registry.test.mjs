import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { registry } from './registry.mjs'
import { tokens, files, frames, source } from './sources.mjs'
import { destination, markdown } from './catalog.mjs'
import { scenarios, kinds } from './scenarios.js'
import { parse, babelParse } from 'vue/compiler-sfc'

const { entries } = registry
const get = id => entries.find(e => e.id === id)
const src = path => new URL('../src/' + path, import.meta.url)
const validEase = s => {
  if (/^(ease(-in|-out|-in-out)?|linear)$/.test(s)) return true
  if (!/^cubic-bezier\([-\d., ]+\)$/.test(s)) return false
  const p = s.slice(13,-1).split(',').map(Number)
  return p.length === 4 && p.every(Number.isFinite) && [p[0],p[2]].every(x=>x >= 0 && x <= 1)
}

test('schema effettivo, ID stabili e tassonomia', () => {
  assert.equal(new Set(entries.map(e=>e.id)).size,entries.length)
  assert.deepEqual(new Set(entries.map(e=>e.category)),new Set(registry.categories))
  for (const e of entries) {
    assert.match(e.id,/^[a-z][a-z-]*$/)
    assert.match(e.intensity,/^L[0-5]$/)
    assert.ok(kinds[e.preview])
    for (const key of ['name','trigger','description','status','reduced','cleanup','interrupt','commercial',
      'economy','accessibility','reuse','example','tests','sources','consumers']) assert.ok(e[key]?.length,e.id + ' ' + key)
    assert.ok(!e.seek || e.tracks.some(t=>t.editable))
  }
})
test('ogni sorgente, consumer e test esiste', () => {
  for (const e of entries) {
    for (const path of [...e.sources, ...e.consumers, ...e.tests]) assert.ok(existsSync(src(path)),path)
    for (const t of e.tracks) {
      assert.ok(e.sources.includes(files[t.file]))
      assert.ok(t.snippet.length && t.properties.length)
    }
  }
})
test('tempi finiti, easing valido, offset e durata composita', () => {
  for (const e of entries) {
    for (const t of e.tracks) {
      assert.ok(validEase(t.easing),t.name + ' ' + t.easing)
      for (const value of [t.duration,t.delay,t.stagger ?? 0]) assert.ok(Number.isFinite(value) && value>=0,t.name)
      assert.ok(t.duration || t.properties.includes('visibility'))
      assert.ok(t.offsets.length && t.offsets.every(n=>n>=0 && n<=1))
      assert.ok(t.delay+t.duration <= e.duration)
    }
  }
  assert.equal(get('collectible').duration,1090)
  assert.equal(get('champion').duration,1424)
  assert.equal(get('goal').duration,1850)
  assert.deepEqual(get('stack').tracks.map(t=>t.duration),[420,452,484])
  assert.equal(get('coins').duration,1050)
})
test('censimento di tutti i keyframe delle superfici dichiarate', () => {
  const keys = entries.flatMap(e=>e.tracks.map(t=>t.key)).filter(Boolean)
  assert.deepEqual(new Set(keys),new Set(frames.keys()))
})
test('token e chiamate WAAPI provengono dalle primitive', () => {
  assert.equal(get('press').tracks[0].duration+'ms',tokens['--fan-press'])
  assert.equal(get('missions').tracks[0].stagger+'ms',tokens['--fan-stagger'])
  assert.equal(get('wallet').duration+'ms',tokens['--fan-spatial'])
  assert.equal(get('organic').duration+'ms',tokens['--fan-reward'])
  assert.equal(get('reveal').duration+'ms',tokens['--fan-state'])
  assert.equal(get('preview').duration+'ms',tokens['--fan-fast'])
  assert.match(source.motion,/duration, easing = 'var\(--fan-out\)'/)
  assert.equal(get('seal').tracks[0].easing,tokens['--fan-spring'])
  assert.equal(get('foil').tracks[0].easing,tokens['--fan-ease'])
  assert.equal(get('reaction').tracks[0].easing,tokens['--fan-out'])
  assert.equal(get('reaction').duration,270)
  assert.equal(get('removal').tracks[0].duration,160)
  assert.equal(get('shake').tracks[0].keyframes[1].transform,'translateX(-4px)')
})
test('protezioni commerciali in sola lettura', () => {
  for (const e of entries.filter(e=>e.category==='Sponsored Signature' || e.intensity==='L5')) {
    assert.ok(e.protected)
    assert.equal(e.seek,false)
    assert.deepEqual(e.parameters,[])
    assert.ok(e.tracks.every(t=>!t.editable))
  }
  assert.equal(get('flight').duration,5000)
  assert.match(source.MvpVoteFlight,/:full-duration="4000"/)
  assert.match(source.home,/class="sponsors".*:inert="Boolean\(activeSheet \|\| leavingSheets.size \|\| activeGameId\)"/)
  assert.match(readFileSync(src('sponsorMeasurement.js'),'utf8'),/continuous >= 1000/)
})
test('sei scenari con riferimenti risolti', () => {
  assert.equal(scenarios.length,6)
  for (const [,steps] of scenarios) for (const [id,label] of steps) assert.ok(get(id) && label)
})
test('nessun ciclo locale tra moduli e componenti dello Studio', () => {
  const visited = new Set()
  function visit(url, parents=[]) {
    const file = url.href
    assert.ok(!parents.includes(file),parents.concat(file).join(' → '))
    if (visited.has(file)) return
    visited.add(file)
    const raw = readFileSync(url,'utf8')
    const text = file.endsWith('.vue') ? parse(raw).descriptor.scriptSetup?.content : raw
    for (const node of babelParse(text || '', {sourceType:'module'}).program.body) {
      const path = node.source?.value
      if (!path?.startsWith('.') || /\.(css|webp)$/.test(path)) continue
      visit(new URL(/\.(m?js|vue)$/.test(path) ? path : path+'.js', url),[...parents,file])
    }
  }
  for (const name of ['index.js','frame.js','serve.mjs','catalog.mjs']) visit(new URL(name,import.meta.url))
})
test('catalogo Markdown allineato al registro', () => {
  assert.equal(readFileSync(destination,'utf8').replace(/\r\n/g, '\n'),markdown())
})

test('il confine dello Studio blocca servizi diretti e transitivi anche con query Vite', async () => {
  const { config } = await import('./vite.config.mjs')
  const { fileURLToPath } = await import('node:url')
  const plugin = config().plugins[0]
  const component = name => fileURLToPath(src('components/' + name + '.vue'))
  const check = id => plugin.buildEnd.call({ getModuleIds: () => [id], error: message => { throw Error(message) } })
  assert.match(plugin.resolveId('./SponsorBanner.vue',component('FanMvpVoteFlight')),/\/PartnerSlot.vue$/)
  assert.equal(plugin.resolveId('./SponsorBanner.vue',component('FanMatchCard')),undefined)
  check(component('FanRewardSeal')+'?vue&type=style')
  for (const name of ['api.js','fanAnalytics.js','eventReportTelemetry.js','components/SponsorBanner.vue']) {
    assert.throws(() => check(fileURLToPath(src(name))+'?vue&type=script'),/Modulo esterno al laboratorio/)
  }
})
