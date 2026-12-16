import { writeFileSync } from 'node:fs'
import { registry } from './registry.mjs'
import { files } from './sources.mjs'

export const destination = new URL('../../docs/motion/MOTION_REGISTRY.md', import.meta.url)
export function markdown({ categories, entries, tokens, version } = registry) {
  const code = s => '`' + s + '`'
  const path = s => '[src/' + s + '](../../wcmvpvs-front/src/' + s + ')'
  const lines = [
    '# ABX Motion Registry · v' + version, '',
    'Generato da ' + code('motion-studio/registry.mjs') + ' con ' + code('node motion-studio/catalog.mjs --write') + '.',
    'I tempi sono in millisecondi. Il totale è il massimo di ritardo + durata + stagger × (gruppi − 1). Per i cicli è un giro, per i trigger indipendenti un riferimento per il confronto. Non misura richieste, lettura, attesa del dito o tempo reale di Vue.',
    '', '## Token', '',
    ...Object.entries(tokens).map(([k,v]) => '- ' + code(k) + ' = ' + code(v)), '',
    '## Indice delle ' + entries.length + ' voci', '',
    '| ID | Nome | Categoria | Livello | ms | Tipo | Anteprima |',
    '|---|---|---|---|---:|---|---|',
    ...entries.map(e => '| ' + [code(e.id), e.name, e.category, e.intensity, e.duration, e.status, e.preview].join(' | ') + ' |'), '',
  ]
  for (const category of categories) {
    lines.push('## ' + category, '')
    for (const e of entries.filter(v => v.category === category)) {
      lines.push('### ' + e.name + ' · ' + code(e.id), '', e.trigger + '. ' + e.description, '',
        '- Sorgenti — ' + e.sources.map(path).join(', '),
        '- Utilizzo — ' + e.consumers.map(code).join(', '),
        '- Stato — ' + [e.intensity, e.status, e.reuse, e.preview].join(' · '),
        '- Parametri Studio — ' + (e.parameters.join(', ') || 'sola lettura') + '. ' + e.duration + ' ms di riferimento.',
        '- Movimento ridotto — ' + e.reduced,
        '- Interruzioni — ' + e.interrupt + ' ' + e.cleanup,
        '- Accessibilità — ' + e.accessibility,
        '- Vincoli — ' + e.economy + ' ' + e.commercial,
        '- Copertura correlata — ' + e.tests.map(path).join(', '), '')
      if (e.tracks.length) {
        lines.push('| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |',
          '|---|---|---|---:|---:|---|---|---|---|')
        for (const t of e.tracks) {
          lines.push('| ' + [code(t.name), t.technology, files[t.file].split('/').pop(),
            t.duration + (t.cycle ? ' ↻' : ''), t.delay, t.stagger ? t.stagger + ' × ' + t.count + ' gruppi' : '—',
            code(t.easing), t.offsets.map(o => +(o * 100).toFixed(2)).join(' → '), t.properties.join(', ')].join(' | ') + ' |')
        }
        lines.push('')
      }
      lines.push('```' + (e.example.startsWith('<') ? 'vue' : 'js'), e.example, '```', '')
    }
  }
  return lines.join('\n')
}
if (process.argv.includes('--write')) writeFileSync(destination, markdown())
