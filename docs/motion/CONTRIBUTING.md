# Come aggiungere una nuova animazione ad ArenaBoostX

Questa è la procedura canonica della skill **abx-motion** per Claude Code e Codex. Lavorare nel perimetro autorizzato dalla richiesta. Consultare lo stato Git e distinguere una demo interna da una modifica destinata ai tifosi. Individuare route, componente, trigger, soggetto che possiede lo stato e test esistenti. I riferimenti `src/` e `motion-studio/` sono relativi a `wcmvpvs-front/`.

## Decisione A–E

**A. Esiste una primitiva adatta?** Cercare nome, proprietà, trigger e consumer nel [registro generato](MOTION_REGISTRY.md) e leggere la voce in [registry.mjs](../../wcmvpvs-front/motion-studio/registry.mjs). Aprire il sorgente autorevole. Se esiste, riusarla. Altrimenti provare una composizione. Creare una nuova primitiva solo se rimane un’esigenza distinta e dimostrabile.

**B. Comunica qualcosa di utile?** Se la risposta è negativa mantenere L0. Altrimenti scegliere il livello più basso che spiega lo stato, seguendo [le linee guida](MOTION_GUIDELINES.md). Preferire i token del contesto. Documentare qualsiasi eccezione.

**C. Dipende da un’operazione economica?** In caso affermativo attendere conferma, appartenenza allo scope e novità dell’esito. Rispettare la distinzione tra saldo, guadagni e punti. Negli altri casi usare il trigger applicativo, ad esempio `changed` della reazione personale. Nessuna scrittura o telemetria al termine di un effetto.

**D. Interagisce con superfici commerciali?** Se sì leggere [le regole commerciali](COMMERCIAL_GOVERNANCE.md) prima di intervenire. Verificare anche possibili occlusioni indirette. Se no mantenere gli stessi vincoli di isolamento, attribuzione e deduplica.

**E. Rispetta accessibilità e budget?** Se no correggere prima di procedere. Se sì eseguire i [test](TESTING.md) e aggiornare catalogo, preview e documentazione. Riportare esattamente i controlli effettuati e quelli mancanti.

## Checklist di implementazione

- [ ] Definire trigger, stato statico iniziale e finale, conferma e percorso di errore.
- [ ] Individuare il proprietario del transform. Separare superficie decorativa e wrapper misurato.
- [ ] Conservare DOM, focus, tastiera, lettura, aria-live e gesture. Provare cambio di preferenza a metà effetto.
- [ ] Invalidare risposta obsoleta, replay, timer e flight al cambio contesto. Nessun RAF persistente.
- [ ] Evitare occlusioni e mount extra nelle zone misurate. Nessuna modifica commerciale implicita.
- [ ] Eseguire i controlli su [budget](PERFORMANCE_BUDGET.md) e [accessibilità](ACCESSIBILITY.md). Testare anche effetti cancellati.
- [ ] Aggiornare gli ID e i consumer solo dove necessario, senza registrare doppioni. Fornire esempi e riferimenti ai test.

## Esempi

Testo di stato dentro il contesto esistente della home.

```vue
<Transition name="fan-swap">
  <span :key="state">{{ label }}</span>
</Transition>
```

Validazione già eseguita, con testo associato al campo anche in modalità statica.

```js
import { useFanMotion } from './fanLiveMotion'
const motion = useFanMotion()
function presentInvalidField(input, message) {
  validationMessage.value = message
  motion.shake(input)
}
```

Conferma discreta nel flusso di un pannello. Verificare prima che non ci sia già una celebrazione adatta.

```vue
<script setup>
import { useFanNotice } from './fanLiveMotion'
import FanNotice from './components/FanNotice.vue'
const { feedback, notify, dismiss } = useFanNotice()
function onConfirmedNickname() {
  notify('Nickname aggiornato', 'success')
}
</script>
<template>
  <FanNotice :notice="feedback" @dismiss="dismiss" />
</template>
```

**Antipattern** da respingere in revisione

- `animation.finished.then(creditWallet)` lega un effetto facoltativo a un accredito.
- `:key="Date.now()"` su una lista intera distrugge focus, identità e continuità delle misure.
- Una copia di `fan-foil` con un nuovo nome e una differenza minima di durata introduce manutenzione evitabile.
- Un timeout che avvia il reveal anche su richiesta fallita produce una falsa conferma.
- Un componente commerciale montato nel laboratorio o una richiesta HTTP per una demo violano l’isolamento.

## Estensione del registro e della preview

1. Aggiungere o aggiornare la sorgente reale solo quando il task lo consente. Verificare con i test più vicini, per esempio `src/fanLiveMotion.test.js`, `src/views/FanLiveCento.test.js` o `src/components/FanCollectionPanel.test.js`.
2. In `sources.mjs` dichiarare il file se manca. Preferire `css` per keyframe, `transition` per dichiarazioni, `play` per frame JS letterali e `native` per tempi collegati a formule locali. Ancorare e testare formule, limiti e varianti. Non eseguire codice applicativo per leggerne i valori.
3. In `registry.mjs` scegliere un ID durevole e una voce `add` nella categoria appropriata. Impostare stato di riuso, intensità, trigger, consumer, sorgenti, tracce, proprietà, lifecycle, vincoli e test. Se l’effetto è solo contestuale, descriverlo come tale.
4. In `Demo.vue` associare l’ID a una fixture sintetica e alla primitiva effettiva. Per un componente nuovo rivedere le dipendenze transitive prima di consentirlo in `vite.config.mjs`. Se serve un servizio reale riprodurre solo la parte grafica e dichiararne il livello. Usare `native: true` per disabilitare il controllo temporale dove non è attendibile.
5. Se utile aggiungere uno stato a `scenarios.js`. Eseguire `node motion-studio/catalog.mjs --write`, aggiornare i test di sorgente e browser, confrontare la build, aggiornare il changelog. Nessun nuovo evento di produzione per misurare la demo.
