// Build-time only. Fail on unfamiliar syntax instead of silently publishing stale timings.
import { readFileSync } from 'node:fs'
import { parse, babelParse } from 'vue/compiler-sfc'
import postcss from 'postcss'

export const files = {
  home: 'views/FanLiveCento.vue', css: 'assets/fan-motion.css', motion: 'fanLiveMotion.js',
  ranking: 'fanRanking.js', loading: 'fanHomeLoading.js', assets: 'fanHomeAssets.js',
  dialog: 'match-chat/MatchChatDialog.vue', preview: 'match-chat/MatchChatEntry.vue',
}
for (const name of ['MvpPlayerCarousel', 'FanMvpRoster', 'FanMvpVoteFlight', 'FanMvpCelebration',
  'FanPlayerCard', 'FanHomeSplash', 'FanSkeleton', 'FanCollectionPanel', 'FanMatchCard',
  'FanAvatar', 'FanRewardGoal', 'FanRewardSeal', 'FanNotice', 'FanRegistrationPromptModal']) {
  files[name.replace(/^Fan/, '')] = 'components/' + name + '.vue'
}
export const source = {}
export const tokens = {}
export const frames = new Map()
const declarations = []
const scripts = {}
for (const [file, path] of Object.entries(files)) {
  const text = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
  source[file] = text
  const vue = path.endsWith('.vue') && parse(text, { filename: path }).descriptor
  scripts[file] = vue ? vue.scriptSetup?.content : text
  const styles = vue ? vue.styles.map(s => s.content) : path.endsWith('.css') ? [text] : []
  for (const style of styles) {
    const root = postcss.parse(style)
    root.walkAtRules('keyframes', rule => {
      if (frames.has(rule.params)) throw Error('Ambiguous keyframes ' + rule.params)
      frames.set(rule.params, { rule, file })
    })
    root.walkDecls(d => {
      if (file === 'css' && d.prop.startsWith('--fan-')) tokens[d.prop] = d.value
      declarations.push({ file, prop: d.prop, selector: d.parent.selector, value: d.value, code: d.toString() })
    })
  }
}
export function read(file, pattern) {
  const match = source[file].match(pattern)
  if (!match) throw Error(files[file] + ' missing ' + pattern)
  return match[1]
}
export function ms(s) {
  if (!/^[\d.]+m?s$/.test(s)) throw Error('Unsupported time ' + s)
  return Math.round(parseFloat(s) * (s.endsWith('ms') ? 1 : 1000))
}
function timing(input) {
  const value = input.replace(/var\((--fan-[\w-]+)\)/g, (_, key) => tokens[key])
    .replace(/var\(--[\w-]+, (\d+ms)\)/g, '$1')
    .replace(/var\(--(card|spark)-delay\)/g, "0ms")
    .replace(/calc\((\d+ms) \+ var\(--ring-index\) \* \d+ms\)/, '$1')
    .replace(/calc\((\d+ms) \+ (\d+ms)\)/, (_, a, b) => ms(a) + ms(b) + 'ms')
    .replace(/var\(--reveal-duration\)/, read('MvpVoteFlight', /const revealDuration = (\d+)/) + 'ms')
  if (/var\(|calc\(/.test(value)) throw Error('Unsupported timing ' + value)
  const [duration, delay = 0] = (value.match(/[\d.]+m?s\b/g) || []).map(ms)
  const easing = value.match(/cubic-bezier\([^)]+\)|\b(?:linear|ease(?:-in-out|-out|-in)?)\b/)?.[0] || 'ease'
  return { duration, delay, easing }
}
export function css(name, options = {}, variant = 0) {
  const { rule, file } = frames.get(name)
  const decl = declarations.filter(d => d.file === file && d.prop === 'animation' && d.value.startsWith(name + ' '))[variant]
  const properties = new Set()
  rule.walkDecls(d => properties.add(d.prop))
  const offsets = rule.nodes.filter(n => n.type === 'rule').flatMap(n => n.selectors)
    .map(v => v === 'from' ? 0 : v === 'to' ? 1 : parseFloat(v) / 100)
  return { name, file, technology: 'CSS', key: name, ...timing(decl.value),
    cycle: decl.value.includes('infinite'), offsets, properties: [...properties],
    snippet: decl.selector + ' { ' + decl.code + ' }\n' + rule.toString(), ...options }
}
export function transition(file, selector, property, options = {}) {
  const decl = declarations.find(d => d.file === file && d.prop === 'transition' &&
    d.selector.includes(selector) && postcss.list.comma(d.value).some(p => p.startsWith(property + ' ')))
  if (!decl) throw Error('Missing transition ' + [file, selector, property])
  const part = postcss.list.comma(decl.value).find(p => p.startsWith(property + ' '))
  return { name: selector + ' ' + property, file, technology: 'Transition', properties: [property],
    offsets: [0, 1], ...timing(part), snippet: decl.selector + ' { ' + decl.code + ' }', ...options }
}

// Read only literal frame objects. Never evaluate or import the application's chat or auth code.
function literal(node) {
  if (node.type === 'UnaryExpression' && node.operator === '-') return -literal(node.argument)
  if (node.type === 'ArrayExpression') return node.elements.map(literal)
  if (node.type === 'ObjectExpression') return Object.fromEntries(node.properties.map(p => [p.key.name, literal(p.value)]))
  if (['StringLiteral', 'NumericLiteral'].includes(node.type)) return node.value
  throw Error('Expected literal, found ' + node.type)
}
function findCall(node, text, anchor) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'CallExpression' && text.startsWith(anchor, node.start)) return node
  for (const value of Object.values(node)) {
    const hit = findCall(value, text, anchor)
    if (hit) return hit
  }
}
export function play(file, name, anchor, branch) {
  const text = scripts[file]
  const call = findCall(babelParse(text, { sourceType: 'module' }), text, anchor)
  if (!call) throw Error('Missing play call ' + anchor)
  const [, data, duration, easing] = call.arguments.map(n => branch ? n[branch] : n)
  const keyframes = name === 'shake' ? literal(data.callee.object).map(x => ({ transform: 'translateX(' + x + 'px)' }))
    : name === 'ranking' ? [{ transform: 'translateY(Δpx)' }, { transform: 'none' }] : literal(data)
  return { name, file, technology: 'WAAPI', keyframes, duration: literal(duration), delay: 0,
    easing: easing ? literal(easing) : tokens['--fan-out'], offsets: keyframes.map((_, i) => i / (keyframes.length - 1)),
    properties: [...new Set(keyframes.flatMap(f => Object.keys(f)))], snippet: text.slice(call.start, call.end) }
}
export function native(file, name, pattern, properties, offsets, options = {}) {
  const [snippet, duration, easing] = source[file].match(pattern)
  return { name, file, technology: 'WAAPI', properties, offsets, duration: Number(duration),
    easing, delay: 0, snippet, ...options }
}
