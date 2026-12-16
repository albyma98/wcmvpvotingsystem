# QA dello Studio

Tutti i comandi partono da `wcmvpvs-front/` con dipendenze del lockfile disponibili. I test usano fixture sintetiche.

## Registro e scoperta delle divergenze

```sh
node --test --test-isolation=none motion-studio/registry.test.mjs
```

Il controllo verifica ID, categorie, riferimenti, durate, easing, offset, token, keyframe del perimetro letto, marker protetti, scenari, import locali statici e catalogo Markdown. Le modifiche di sintassi possono richiedere l’aggiornamento degli estrattori. Esaminare la divergenza prima di rigenerare.

```sh
node motion-studio/catalog.mjs --write
node --input-type=module -e "import { registry } from './motion-studio/registry.mjs'; console.log(JSON.stringify(registry))"
```

La seconda riga scrive il registro completo su stdout. Gli snippet e le formule sono di riferimento. Le fonti correlate ai test non garantiscono copertura visiva di ogni singolo effetto.

## Browser

Avviare lo Studio con `node motion-studio/serve.mjs`. In un secondo terminale, con Playwright fornito dall’ambiente e Chromium disponibili, eseguire il comando seguente. Nessuna installazione di test fa parte del progetto.

```sh
node --test --test-isolation=none motion-studio/browser.test.cjs
```

Il runner usa `CHROMIUM_PATH` se impostata, altrimenti `/usr/bin/chromium` o il Chromium già disponibile per Playwright. Blocca le richieste fuori da HTML e asset del server locale, rileva WebSocket ed errori del browser. Copre filtri, catalogo, viewport, preferenze, tutte le demo, timeline, reset, codice, esportazione, cleanup, comandi essenziali di tastiera e passi dei sei scenari. Verificare anche la chiusura dell’iframe, la riproduzione integrale e i cambi rapidi di contesto a mano. Il test di accessibilità automatico controlla i nomi dei controlli, senza certificare VoiceOver.

## Produzione

Conservare una directory nuova per ogni build. Ad esempio, in una shell POSIX, sullo stato di riferimento e poi sul working tree candidato con lo stesso ambiente e installazione.

```sh
BASE=$(mktemp -d)
npm run build -- --outDir "$BASE"
# Passare al candidato conservando la baseline fuori dal repository.
OUT=$(mktemp -d)
node motion-studio/check-isolation.mjs "$BASE" "$OUT"
```

Il controllo usa la configurazione di produzione, aggiunge un osservatore Rollup e confronta percorsi, pesi e contenuti con SHA-256. Un errore deve essere indagato. Non sovrascrivere una baseline con una build del candidato.

```sh
node --test --test-isolation=none src/views/FanLiveCento.test.js
node --test src/fanLiveMotion.test.js src/sponsorAnalytics.test.js src/eventReportTelemetry.test.js src/fanAnalytics.test.js
npm run test:reports
npm run test:arena
npm run test:admin-v2
```

Per tutti i file frontend originali, in Bash con Node 24, eseguire separatamente i file e leggere i conteggi di ciascuno. Gli script nominati sopra ne coprono sottoinsiemi. Non sommarli di nuovo.

```sh
failed=0
while IFS= read -r -d '' file; do
  node --test --test-isolation=none "$file" || failed=1
done < <(git ls-files -co --exclude-standard -z -- '*.test.js')
test "$failed" -eq 0
```

Nella baseline `6377e79` il caso `event survey renders all fixed question IDs and preserves answer codes` in `src/admin-v2/events.test.js` fallisce su “Domanda per i suggerimenti”. Mantenerlo visibile nel resoconto.

Se cambiano i componenti produttivi, ripetere il benchmark descritto nel [budget](PERFORMANCE_BUDGET.md) e le verifiche di voto, retry, accredito, acquisto, ripristino sessione, accessibilità e [misura commerciale](COMMERCIAL_GOVERNANCE.md). La sola demo del volo non può generare una full view.
