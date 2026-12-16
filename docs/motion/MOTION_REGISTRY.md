# ABX Motion Registry · v1

Generato da `motion-studio/registry.mjs` con `node motion-studio/catalog.mjs --write`.
I tempi sono in millisecondi. Il totale è il massimo di ritardo + durata + stagger × (gruppi − 1). Per i cicli è un giro, per i trigger indipendenti un riferimento per il confronto. Non misura richieste, lettura, attesa del dito o tempo reale di Vue.

## Token

- `--fan-press` = `100ms`
- `--fan-fast` = `150ms`
- `--fan-state` = `200ms`
- `--fan-spatial` = `300ms`
- `--fan-reward` = `640ms`
- `--fan-stagger` = `25ms`
- `--fan-ease` = `cubic-bezier(.4, 0, .2, 1)`
- `--fan-out` = `cubic-bezier(.2, .75, .2, 1)`
- `--fan-spring` = `cubic-bezier(.2, .85, .3, 1.18)`

## Indice delle 47 voci

| ID | Nome | Categoria | Livello | ms | Tipo | Anteprima |
|---|---|---|---|---:|---|---|
| `foundation` | Motion Foundation | Foundation | L0 | 0 | Primitiva | SHARED_PRIMITIVE |
| `press` | Tactile Press | Interaction | L1 | 300 | Primitiva | SHARED_PRIMITIVE |
| `swap` | Text State Swap | Interaction | L2 | 200 | Primitiva | SHARED_PRIMITIVE |
| `icon` | Icon Swap | Interaction | L2 | 180 | Primitiva | SHARED_PRIMITIVE |
| `shake` | Error Shake | Interaction | L2 | 210 | Primitiva | SHARED_PRIMITIVE |
| `checkbox` | Checkbox Check | Interaction | L2 | 160 | Contestuale | SHARED_PRIMITIVE |
| `rows` | Row Press | Interaction | L1 | 150 | Preesistente | APPROXIMATION |
| `sheet` | Fluid Bottom Sheet | Navigation & Spatial | L3 | 300 | Sequenza | APPROXIMATION |
| `stack` | Card Stack · FLIP | Navigation & Spatial | L3 | 484 | Contestuale | REAL_COMPONENT |
| `reflection` | Card Reflection | Navigation & Spatial | L2 | 700 | Contestuale | SHARED_PRIMITIVE |
| `shop` | Shop Card Tilt | Navigation & Spatial | L2 | 200 | Contestuale | APPROXIMATION |
| `splash` | Adaptive Splash | Loading & Progressive | L2 | 850 | Contestuale | REAL_COMPONENT |
| `skeleton` | Skeleton Shimmer | Loading & Progressive | L2 | 1600 | Primitiva | REAL_COMPONENT |
| `reveal` | Progressive Reveal | Loading & Progressive | L2 | 200 | Primitiva | SHARED_PRIMITIVE |
| `missions` | Mission Grid | Loading & Progressive | L3 | 330 | Contestuale | SHARED_PRIMITIVE |
| `slot` | Home Slot | Loading & Progressive | L2 | 250 | Contestuale | APPROXIMATION |
| `collectible` | Collectible Reveal | Reward | L4 | 1090 | Sequenza | SHARED_PRIMITIVE |
| `foil` | Fan Foil | Reward | L4 | 1090 | Primitiva | SHARED_PRIMITIVE |
| `organic` | Organic Shimmer | Reward | L4 | 640 | Contestuale | REAL_COMPONENT |
| `frame` | Avatar Frame | Reward | L4 | 700 | Contestuale | REAL_COMPONENT |
| `seal` | Reward Seal | Reward | L2 | 300 | Primitiva | REAL_COMPONENT |
| `medal` | Achievement Unlock | Reward | L4 | 990 | Primitiva | REAL_COMPONENT |
| `goal` | Reward Goal | Reward | L4 | 1850 | Sequenza | REAL_COMPONENT |
| `coins` | Coin Flight | Reward | L4 | 1050 | Sequenza | SHARED_PRIMITIVE |
| `wallet` | Living Wallet | Reward | L3 | 300 | Contestuale | SHARED_PRIMITIVE |
| `bonus` | Reward Choreography | Reward | L4 | 1000 | Sequenza | SHARED_PRIMITIVE |
| `feedback` | Feedback Finale | Reward | L4 | 1170 | Sequenza | APPROXIMATION |
| `receipt` | MVP Receipt | Reward | L3 | 740 | Preesistente | APPROXIMATION |
| `invite` | MVP Invite | Reward | L3 | 1350 | Preesistente | SHARED_PRIMITIVE |
| `deal` | Roster Deal | Reward | L3 | 896 | Preesistente | REAL_COMPONENT |
| `roster` | Roster Selection | Reward | L4 | 720 | Preesistente | REAL_COMPONENT |
| `pending` | Pending Vote | Reward | L2 | 1100 | Preesistente | REAL_COMPONENT |
| `champion` | MVP Celebration | Reward | L4 | 1424 | Sequenza | REAL_COMPONENT |
| `reaction` | Reaction Pop | Community | L3 | 270 | Contestuale | SHARED_PRIMITIVE |
| `removal` | Reaction Removal | Community | L3 | 180 | Contestuale | SHARED_PRIMITIVE |
| `message` | Live Message Entry | Community | L2 | 160 | Contestuale | SHARED_PRIMITIVE |
| `preview` | Chat Preview Swap | Community | L2 | 150 | Contestuale | SHARED_PRIMITIVE |
| `chat` | Chat Dialog | Community | L3 | 180 | Contestuale | SHARED_PRIMITIVE |
| `ranking` | Ranking FLIP | Community | L3 | 400 | Primitiva | SHARED_PRIMITIVE |
| `tabs` | Ranking Tabs | Community | L2 | 200 | Contestuale | APPROXIMATION |
| `notice` | Notice Entry | Contextual Feedback | L2 | 200 | Primitiva | REAL_COMPONENT |
| `exit` | Notice Exit | Contextual Feedback | L2 | 150 | Primitiva | REAL_COMPONENT |
| `auth` | Registration Panel | Contextual Feedback | L3 | 320 | Contestuale | APPROXIMATION |
| `step` | Form Step | Contextual Feedback | L2 | 250 | Contestuale | APPROXIMATION |
| `stamp` | Auth Stamp | Contextual Feedback | L3 | 450 | Contestuale | SHARED_PRIMITIVE |
| `flight` | MVP Vote Flight | Sponsored Signature | L5 | 5000 | Protetta | REAL_COMPONENT |
| `partner` | Partner Surface | Sponsored Signature | L1 | 150 | Protetta | APPROXIMATION |

## Foundation

### Motion Foundation · `foundation`

Contesto .cento-root o .fan-auth.fan-community. Token di durata, curve e stagger ereditati. L0–L5 è una scala di governance. Le preferenze di sistema prevalgono.

- Sorgenti — [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L0 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — sola lettura. 0 ms di riferimento.
- Movimento ridotto — I token restano leggibili. I consumer applicano la preferenza.
- Interruzioni — Il nuovo stato sostituisce il precedente. CSS scoped. useFanMotion.cancel su cambio di visibilità, preferenza e smontaggio.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

```vue
<div class="cento-root"><span class="fan-reveal">Pronto</span></div>
```

## Interaction

### Tactile Press · `press`

Pressione di una scorciatoia abilitata. Durata esemplificativa con rilascio dopo un press. In uso dipende dal dito. Premi la CTA.

- Sorgenti — [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L1 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — sola lettura. 300 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `Press` | Transition | fan-motion.css | 100 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |
| `Release transform` | Transition | fan-motion.css | 200 | 100 | — | `cubic-bezier(.2, .85, .3, 1.18)` | 0 → 100 | transform |
| `Release background-color` | Transition | fan-motion.css | 150 | 100 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 100 | background-color |
| `Release border-color` | Transition | fan-motion.css | 150 | 100 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 100 | border-color |

```vue
<div class="home-scroll"><button class="home-shortcut">Gioca</button></div>
```

### Text State Swap · `swap`

Nuova chiave di stato o domanda. Il testo entrante assume subito la semantica. Uscente nascosto.

- Sorgenti — [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css)
- Utilizzo — `views/FanLiveCento.vue`, `components/MvpPlayerCarousel.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — sola lettura. 200 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `fan-swap-enter-active transform` | Transition | fan-motion.css | 200 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |
| `fan-swap-enter-active opacity` | Transition | fan-motion.css | 150 | 0 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 100 | opacity |

```vue
<Transition name="fan-swap"><span :key="state">{{ state }}</span></Transition>
```

### Icon Swap · `icon`

Cambio esito della verifica nickname. Sostituzione dell’icona di stato.

- Sorgenti — [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `components/FanRegistrationPromptModal.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 180 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanRegistrationPromptModal.test.js](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `swap` | WAAPI | fanLiveMotion.js | 180 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | opacity, transform |

```js
const motion = useFanMotion()
motion.swap(statusIcon.value)
```

### Error Shake · `shake`

Validazione negativa del campo. Un solo accento orizzontale per errore. Escludere guasti di rete.

- Sorgenti — [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `views/FanLiveCento.vue`, `components/FanRegistrationPromptModal.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 210 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Errore persistente associato al campo. Non spostare il focus.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanRegistrationPromptModal.test.js](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `shake` | WAAPI | fanLiveMotion.js | 210 | 0 | — | `ease-in-out` | 0 → 25 → 50 → 75 → 100 | transform |

```js
const motion = useFanMotion()
motion.shake(input.value)
```

### Checkbox Check · `checkbox`

Variazione del consenso. Accento simmetrico sul controllo nativo.

- Sorgenti — [src/components/FanRegistrationPromptModal.vue](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `components/FanRegistrationPromptModal.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 160 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanRegistrationPromptModal.test.js](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `check` | WAAPI | FanRegistrationPromptModal.vue | 160 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform, opacity |

```vue
<input type="checkbox" @change="onChange">
```

### Row Press · `rows`

Tap riga o focus nickname. Transizioni locali della home, incluse le varianti di bordo.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L1 · Preesistente · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — duration, delay, easing, speed. 150 ms di riferimento.
- Movimento ridotto — Verificare il singolo selettore legacy. Studio statico.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.row-item transform` | Transition | FanLiveCento.vue | 100 | 0 | — | `ease` | 0 → 100 | transform |
| `.row-item border-color` | Transition | FanLiveCento.vue | 150 | 0 | — | `ease` | 0 → 100 | border-color |
| `.nick-input border-color` | Transition | FanLiveCento.vue | 150 | 0 | — | `ease` | 0 → 100 | border-color |

```vue
<button class="row-item">Profilo</button>
```

## Navigation & Spatial

### Fluid Bottom Sheet · `sheet`

Apertura o chiusura pannello. Backdrop parallelo. Visibility passa a hidden solo a fine uscita.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L3 · Sequenza · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — sola lettura. 300 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Cancellare l’uscita alla riapertura. Inert e pointer events proteggono il pannello chiuso.
- Accessibilità — Escape, ritorno focus, scroll interno. Non riattivare il footer coperto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.overlay opacity` | Transition | FanLiveCento.vue | 300 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | opacity |
| `.sheet transform` | Transition | FanLiveCento.vue | 300 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |
| `.sheet visibility` | Transition | FanLiveCento.vue | 0 | 300 | — | `ease` | 0 → 100 | visibility |

```vue
<div class="overlay" :class="{open}"></div>
<section class="sheet" :class="{open}">…</section>
```

### Card Stack · FLIP · `stack`

Espansione o chiusura dei ricordi. Prime tre carte. Aumenta la durata per indice, senza ritardo iniziale.

- Sorgenti — [src/components/FanCollectionPanel.vue](../../wcmvpvs-front/src/components/FanCollectionPanel.vue)
- Utilizzo — `components/FanCollectionPanel.vue`, `views/FanLiveCento.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 484 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. Cancellare le animazioni sulle carte a cambio deck e unmount. Mantenere il focus nella collezione.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanCollectionPanel.test.js](../../wcmvpvs-front/src/components/FanCollectionPanel.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `Carta 1` | WAAPI | FanCollectionPanel.vue | 420 | 0 | — | `cubic-bezier(.2,.75,.2,1)` | 0 → 100 | transform |
| `Carta 2` | WAAPI | FanCollectionPanel.vue | 452 | 0 | — | `cubic-bezier(.2,.75,.2,1)` | 0 → 100 | transform |
| `Carta 3` | WAAPI | FanCollectionPanel.vue | 484 | 0 | — | `cubic-bezier(.2,.75,.2,1)` | 0 → 100 | transform |

```vue
<FanCollectionPanel registered :collection="collection" />
```

### Card Reflection · `reflection`

Hover reale o focus-visible del ricordo. Luce singola sul ricordo. Nel laboratorio il passaggio è attivato dal player.

- Sorgenti — [src/components/FanMatchCard.vue](../../wcmvpvs-front/src/components/FanMatchCard.vue)
- Utilizzo — `components/FanMatchCard.vue`, `views/FanLiveCento.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 700 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanMatchCard.test.js](../../wcmvpvs-front/src/components/FanMatchCard.test.js), [src/components/FanCollectibleArtwork.test.js](../../wcmvpvs-front/src/components/FanCollectibleArtwork.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `card-reflection` | CSS | FanMatchCard.vue | 700 | 0 | — | `ease-out` | 0 → 15 → 100 | transform, opacity |

```vue
<button><FanMatchCard :memory="memory" /></button>
```

### Shop Card Tilt · `shop`

Interazione con il ricordo. Varianti locali di rotazione e pressione nelle due superfici.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue), [src/components/FanCollectionPanel.vue](../../wcmvpvs-front/src/components/FanCollectionPanel.vue)
- Utilizzo — `views/FanLiveCento.vue`, `components/FanCollectionPanel.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — duration, delay, easing, speed. 200 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanCollectibleArtwork.test.js](../../wcmvpvs-front/src/components/FanCollectibleArtwork.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.shop-artwork transform` | Transition | FanLiveCento.vue | 200 | 0 | — | `ease` | 0 → 100 | transform |
| `.memory-open transform` | Transition | FanCollectionPanel.vue | 200 | 0 | — | `ease` | 0 → 100 | transform |

```vue
<FanMatchCard :memory="memory" />
```

## Loading & Progressive

### Adaptive Splash · `splash`

Ingresso home. Minimo 500 ms, recupero dopo 12 s. Timeline di un giro dello spinner, non del bootstrap.

- Sorgenti — [src/components/FanHomeSplash.vue](../../wcmvpvs-front/src/components/FanHomeSplash.vue), [src/fanHomeLoading.js](../../wcmvpvs-front/src/fanHomeLoading.js), [src/fanHomeAssets.js](../../wcmvpvs-front/src/fanHomeAssets.js)
- Utilizzo — `App.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 850 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Entrambi i timeout rimossi allo smontaggio.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `splash-spin` | CSS | FanHomeSplash.vue | 850 ↻ | 0 | — | `linear` | 100 | transform |

```vue
<FanHomeSplash :colors="colors" :name="club" @minimum-duration-elapsed="ready" />
```

### Skeleton Shimmer · `skeleton`

Roster non ancora disponibile. Sweep su geometria riservata. Un ciclo in preview.

- Sorgenti — [src/components/FanSkeleton.vue](../../wcmvpvs-front/src/components/FanSkeleton.vue)
- Utilizzo — `components/FanSkeleton.vue`, `views/FanLiveCento.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · REAL_COMPONENT
- Parametri Studio — duration, delay, easing, speed. 1600 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Placeholder aria-hidden. Stato busy sul contenitore, nessun controllo fittizio.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js), [src/fanHomeAssets.test.js](../../wcmvpvs-front/src/fanHomeAssets.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `fan-sweep` | CSS | FanSkeleton.vue | 1600 ↻ | 0 | — | `ease-in-out` | 0 → 100 | transform |

```vue
<FanSkeleton kind="roster" />
```

### Progressive Reveal · `reveal`

Prima disponibilità dei dati. Una sola apparizione per mount, senza rimontare al polling.

- Sorgenti — [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css), [src/fanHomeLoading.js](../../wcmvpvs-front/src/fanHomeLoading.js)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 200 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `fan-content-in` | CSS | fan-motion.css | 200 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 | opacity, transform |

```vue
<section v-if="ready" class="fan-reveal">…</section>
```

### Mission Grid · `missions`

Catalogo attivo. Ingressi per indice, qui su tre elementi. Press e artwork rispondono separatamente.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, stagger. 330 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mission-card-in` | CSS | FanLiveCento.vue | 280 | 0 | 25 × 3 gruppi | `ease-out` | 0 → 100 | opacity, transform |
| `.mission-card transform` | Transition | FanLiveCento.vue | 160 | 0 | — | `ease` | 0 → 100 | transform |
| `.mission-card border-color` | Transition | FanLiveCento.vue | 160 | 0 | — | `ease` | 0 → 100 | border-color |
| `.mission-card box-shadow` | Transition | FanLiveCento.vue | 160 | 0 | — | `ease` | 0 → 100 | box-shadow |
| `.mission-card-artwork transform` | Transition | FanLiveCento.vue | 220 | 0 | — | `ease` | 0 → 100 | transform |

```vue
<div class="mission-grid is-active"><button class="mission-card">…</button></div>
```

### Home Slot · `slot`

Scambio contenuto inline. Uscita prima dell’ingresso, con blocco dei tap in uscita.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — sola lettura. 250 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.home-slot-leave transform` | Transition | FanLiveCento.vue | 100 | 0 | — | `ease` | 0 → 100 | transform |
| `.home-slot-leave opacity` | Transition | FanLiveCento.vue | 100 | 0 | — | `ease` | 0 → 100 | opacity |
| `.home-slot-enter transform` | Transition | FanLiveCento.vue | 150 | 100 | — | `ease` | 0 → 100 | transform |
| `.home-slot-enter opacity` | Transition | FanLiveCento.vue | 150 | 100 | — | `ease` | 0 → 100 | opacity |

```vue
<Transition name="home-slot" mode="out-in">…</Transition>
```

## Reward

### Collectible Reveal · `collectible`

Acquisizione confermata di un nuovo oggetto. Ingresso del ricordo, riflesso diagonale e sigillo. Lo Studio usa la carta reale su una superficie isolata.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue), [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css), [src/components/FanRewardSeal.vue](../../wcmvpvs-front/src/components/FanRewardSeal.vue), [src/components/FanMatchCard.vue](../../wcmvpvs-front/src/components/FanMatchCard.vue)
- Utilizzo — `views/FanLiveCento.vue`, `components/FanRewardSeal.vue`, `components/FanMatchCard.vue`
- Stato — L4 · Sequenza · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 1090 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Stop alla chiusura, cambio contesto o preferenza. Non ripetere sul dettaglio. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js), [src/components/FanCollectibleArtwork.test.js](../../wcmvpvs-front/src/components/FanCollectibleArtwork.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `collectible-light` | CSS | FanLiveCento.vue | 160 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 | opacity, transform |
| `collectible-arrival` | CSS | FanLiveCento.vue | 560 | 120 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 68 → 100 | opacity, transform |
| `fan-foil-pass` | CSS | fan-motion.css | 640 | 450 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 35 → 60 → 100 | opacity, transform |
| `collectible-title` | CSS | FanLiveCento.vue | 300 | 650 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 | opacity, transform |
| `seal-in` | CSS | FanRewardSeal.vue | 300 | 740 | — | `cubic-bezier(.2, .85, .3, 1.18)` | 0 → 70 | opacity, transform |
| `seal-check` | CSS | FanRewardSeal.vue | 200 | 840 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | stroke-dashoffset |

```vue
<FanMatchCard :memory="memory" />
<span v-if="collectibleMotion" class="fan-foil" aria-hidden="true"></span>
```

### Fan Foil · `foil`

Nuovo premio su superficie ritagliata. Un solo riflesso, senza intercettare tap.

- Sorgenti — [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css)
- Utilizzo — `views/FanLiveCento.vue`, `components/FanRewardSeal.vue`
- Stato — L4 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 1090 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `fan-foil-pass` | CSS | fan-motion.css | 640 | 450 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 35 → 60 → 100 | opacity, transform |

```vue
<span class="fan-foil" aria-hidden="true"></span>
```

### Organic Shimmer · `organic`

Candidato stabile nel carosello. Riflesso più tilt del solo ritratto. Il wrapper conserva la geometria di misura.

- Sorgenti — [src/components/MvpPlayerCarousel.vue](../../wcmvpvs-front/src/components/MvpPlayerCarousel.vue)
- Utilizzo — `components/MvpPlayerCarousel.vue`, `views/FanLiveCento.vue`
- Stato — L4 · Contestuale · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 640 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Eliminare il timer di assestamento e il foil in invio. Stop al cambio di selezione.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `foil-pass` | CSS | MvpPlayerCarousel.vue | 640 | 0 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 36 → 100 | opacity, transform |
| `portrait-settle` | CSS | MvpPlayerCarousel.vue | 640 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 → 35 | transform |
| `.mvp-carousel__player transform` | Transition | MvpPlayerCarousel.vue | 180 | 0 | — | `ease` | 0 → 100 | transform |
| `.mvp-carousel__player border-color` | Transition | MvpPlayerCarousel.vue | 180 | 0 | — | `ease` | 0 → 100 | border-color |

```vue
<MvpPlayerCarousel :players="players" :selected-player-id="id" @select="select" />
```

### Avatar Frame · `frame`

Montaggio cornice, poi eventuale hover o focus. Due trigger distinti. Il riflesso segue il puntatore compatibile.

- Sorgenti — [src/components/FanAvatar.vue](../../wcmvpvs-front/src/components/FanAvatar.vue)
- Utilizzo — `components/FanAvatar.vue`, `views/FanLiveCento.vue`
- Stato — L4 · Contestuale · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 700 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanCollectibleArtwork.test.js](../../wcmvpvs-front/src/components/FanCollectibleArtwork.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `frame-equip` | CSS | FanAvatar.vue | 700 | 0 | — | `cubic-bezier(.2,.75,.2,1)` | 0 → 100 | opacity, transform |
| `avatar-reflection` | CSS | FanAvatar.vue | 700 | 0 | — | `ease-out` | 0 → 15 → 100 | transform, opacity |

```vue
<FanAvatar name="Ari" framed />
```

### Reward Seal · `seal`

Conferma visiva. Success Check con tratto SVG su sigillo.

- Sorgenti — [src/components/FanRewardSeal.vue](../../wcmvpvs-front/src/components/FanRewardSeal.vue)
- Utilizzo — `views/FanLiveCento.vue`, `components/FanRewardGoal.vue`, `components/FanCollectionPanel.vue`, `components/FanNotice.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · REAL_COMPONENT
- Parametri Studio — duration, delay, easing, speed. 300 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `seal-in` | CSS | FanRewardSeal.vue | 300 | 0 | — | `cubic-bezier(.2, .85, .3, 1.18)` | 0 → 70 | opacity, transform |
| `seal-check` | CSS | FanRewardSeal.vue | 200 | 100 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | stroke-dashoffset |

```vue
<FanRewardSeal :animate="confirmed" />
```

### Achievement Unlock · `medal`

Nuovo superamento della soglia Tifoso Attivo. Variante medaglia inline, solo su un passaggio reale.

- Sorgenti — [src/components/FanRewardSeal.vue](../../wcmvpvs-front/src/components/FanRewardSeal.vue), [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css)
- Utilizzo — `components/FanRewardSeal.vue`, `views/FanLiveCento.vue`
- Stato — L4 · Primitiva · Riusa la primitiva alla sorgente. · REAL_COMPONENT
- Parametri Studio — duration, delay, easing, speed. 990 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js), [src/fanJourney.test.js](../../wcmvpvs-front/src/fanJourney.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `seal-in` | CSS | FanRewardSeal.vue | 540 | 0 | — | `cubic-bezier(.2, .85, .3, 1.18)` | 0 → 70 | opacity, transform |
| `fan-foil-pass` | CSS | fan-motion.css | 640 | 350 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 35 → 60 → 100 | opacity, transform |

```vue
<FanRewardSeal medal :animate="cue.animate" />
```

### Reward Goal · `goal`

Progressione confermata con sblocco. Barra, medaglia e check. Il valore accessibile precede il movimento.

- Sorgenti — [src/components/FanRewardGoal.vue](../../wcmvpvs-front/src/components/FanRewardGoal.vue), [src/components/FanRewardSeal.vue](../../wcmvpvs-front/src/components/FanRewardSeal.vue), [src/assets/fan-motion.css](../../wcmvpvs-front/src/assets/fan-motion.css)
- Utilizzo — `components/FanRewardGoal.vue`, `components/FanRewardSeal.vue`, `views/FanLiveCento.vue`
- Stato — L4 · Sequenza · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — duration, delay, easing, speed. 1850 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Monete guadagnate, non saldo spendibile o punti. Niente replay alla riapertura. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/fanJourney.test.js](../../wcmvpvs-front/src/fanJourney.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `goal-fill` | CSS | FanRewardGoal.vue | 520 | 440 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 | transform |
| `seal-in` | CSS | FanRewardSeal.vue | 540 | 860 | — | `cubic-bezier(.2, .85, .3, 1.18)` | 0 → 70 | opacity, transform |
| `fan-foil-pass` | CSS | fan-motion.css | 640 | 1210 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 35 → 60 → 100 | opacity, transform |
| `seal-in` | CSS | FanRewardSeal.vue | 300 | 1300 | — | `cubic-bezier(.2, .85, .3, 1.18)` | 0 → 70 | opacity, transform |
| `seal-check` | CSS | FanRewardSeal.vue | 200 | 1400 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | stroke-dashoffset |

```vue
<FanRewardGoal :progress="progress" :cue="cue" />
```

### Coin Flight · `coins`

Bonus confermato nel pannello risultato. Sei traiettorie verso il wallet dopo il pannello. Coordinate sintetiche.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L4 · Sequenza · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, stagger. 1050 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Revisione e visibilità ricontrollate dopo nextTick e apertura. Pulizia a 1100 ms o alla chiusura.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `coin-fly` | CSS | FanLiveCento.vue | 800 | 0 | 50 × 6 gruppi | `cubic-bezier(.35, .05, .65, 1)` | 0 → 18 → 35 → 85 → 100 | opacity, transform |
| `wallet-pop` | CSS | FanLiveCento.vue | 350 | 700 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 → 35 → 65 | transform, box-shadow |

```js
if (rewardCue.value?.animate) animateEarnedCoins()
```

### Living Wallet · `wallet`

Cambio effettivo del saldo. Number Pop-in verticale con verso inverso in addebito. Nessuna interpolazione numerica.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 300 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Ultima variazione soltanto. Niente pop durante il volo, a idratazione o valore invariato. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `balance-change` | CSS | FanLiveCento.vue | 300 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 55 → 100 | opacity, transform |

```vue
<span class="wallet-amount" :key="totalCoins" :class="walletMotion">{{ totalCoins }}</span>
```

### Reward Choreography · `bonus`

Bonus nel risultato MVP. Accento locale. Il volo è condizionale e può partire dopo la guardia di 760 ms. Vedi scenario C.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L4 · Sequenza · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 1000 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mvp-reward-pop` | CSS | FanLiveCento.vue | 550 | 0 | — | `cubic-bezier(.16, 1, .3, 1)` | 0 → 65 → 100 | opacity, transform |
| `mvp-invite-shine` | CSS | FanLiveCento.vue | 850 | 150 | — | `ease` | 0 → 100 | transform |
| `mvp-copy-in` | CSS | FanLiveCento.vue | 400 | 300 | — | `ease` | 0 → 100 | opacity, transform |

```vue
<div class="vote-result-bonus has-reward-motion">…</div>
```

### Feedback Finale · `feedback`

Ultima risposta salvata. Accento, spunta, coriandoli e testo. In preview grafica ridotta.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L4 · Sequenza · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — duration, delay, easing, speed. 1170 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Timer di focus a 1200 ms, cancellato al teardown.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `feedback-halo` | CSS | FanLiveCento.vue | 650 | 80 | — | `cubic-bezier(.16, 1, .3, 1)` | 0 → 100 | transform, opacity |
| `feedback-seal` | CSS | FanLiveCento.vue | 580 | 50 | — | `cubic-bezier(.2, .75, .25, 1)` | 0 → 62 → 100 | opacity, transform |
| `feedback-check` | CSS | FanLiveCento.vue | 300 | 240 | — | `ease-out` | 0 → 100 | stroke-dashoffset |
| `feedback-confetti` | CSS | FanLiveCento.vue | 950 | 160 | — | `ease-out` | 0 → 35 → 100 | opacity, transform |
| `feedback-copy` | CSS | FanLiveCento.vue | 420 | 120 | — | `cubic-bezier(.16, 1, .3, 1)` | 0 → 100 | opacity, transform |
| `gold` | CSS | FanLiveCento.vue | 950 | 220 | — | `ease-out` | 0 → 35 → 100 | opacity, transform |

```vue
<div class="feedback-celebration">…</div>
```

### MVP Receipt · `receipt`

Contrazione roster e passaggio alla ricevuta. Durate per fase. Il trigger di Gioca segue il contesto della home.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L3 · Preesistente · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — sola lettura. 740 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.mvp-collapse height` | Transition | FanLiveCento.vue | 240 | 0 | — | `ease` | 0 → 100 | height |
| `.mvp-collapse padding` | Transition | FanLiveCento.vue | 240 | 0 | — | `ease` | 0 → 100 | padding |
| `.mvp-collapse opacity` | Transition | FanLiveCento.vue | 160 | 0 | — | `ease` | 0 → 100 | opacity |
| `mvp-receipt-in` | CSS | FanLiveCento.vue | 240 | 0 | — | `ease-out` | 0 | opacity, transform |
| `home-play-in` | CSS | FanLiveCento.vue | 520 | 220 | — | `ease` | 45 | box-shadow |

```vue
<Transition name="mvp-collapse">…</Transition>
```

### MVP Invite · `invite`

Attivazione invito al voto. Singolo passaggio sul richiamo.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L3 · Preesistente · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 1350 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mvp-invite-shine` | CSS | FanLiveCento.vue | 1100 | 250 | — | `ease` | 0 → 100 | transform |

```vue
<div class="mvp-vote-invite is-active">…</div>
```

### Roster Deal · `deal`

Pannello roster attivo. Tre carte di esempio. Il delay in produzione è limitato a 228 ms.

- Sorgenti — [src/components/FanMvpRoster.vue](../../wcmvpvs-front/src/components/FanMvpRoster.vue)
- Utilizzo — `components/FanMvpRoster.vue`, `views/FanLiveCento.vue`
- Stato — L3 · Preesistente · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 896 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanMvpRoster.test.js](../../wcmvpvs-front/src/components/FanMvpRoster.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mvp-card-deal` | CSS | FanMvpRoster.vue | 580 | 0 | 38 × 3 gruppi | `cubic-bezier(.16, .8, .25, 1)` | 0 → 70 → 100 | opacity, transform |
| `mvp-card-shine` | CSS | FanMvpRoster.vue | 680 | 140 | 38 × 3 gruppi | `ease` | 0 → 100 | transform |
| `.mvp-player transform` | Transition | FanMvpRoster.vue | 240 | 0 | — | `cubic-bezier(.2, .85, .25, 1.3)` | 0 → 100 | transform |
| `.mvp-player opacity` | Transition | FanMvpRoster.vue | 220 | 0 | — | `ease` | 0 → 100 | opacity |
| `.mvp-player filter` | Transition | FanMvpRoster.vue | 220 | 0 | — | `ease` | 0 → 100 | filter |
| `.mvp-card-surface filter` | Transition | FanMvpRoster.vue | 220 | 0 | — | `ease` | 0 → 100 | filter |
| `.mvp-card-energy opacity` | Transition | FanMvpRoster.vue | 220 | 0 | — | `ease` | 0 → 100 | opacity |
| `.mvp-card-glint opacity` | Transition | FanMvpRoster.vue | 180 | 0 | — | `ease` | 0 → 100 | opacity |
| `Press` | Transition | FanMvpRoster.vue | 80 | 0 | — | `cubic-bezier(.2, .85, .25, 1.3)` | 0 → 100 | transform |

```vue
<FanMvpRoster :players="players" active />
```

### Roster Selection · `roster`

Selezione alternativa nella griglia. Corona, anello e sei raggi con tre ritardi ciclici.

- Sorgenti — [src/components/FanMvpRoster.vue](../../wcmvpvs-front/src/components/FanMvpRoster.vue)
- Utilizzo — `components/FanMvpRoster.vue`, `views/FanLiveCento.vue`
- Stato — L4 · Preesistente · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 720 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanMvpRoster.test.js](../../wcmvpvs-front/src/components/FanMvpRoster.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mvp-card-crown` | CSS | FanMvpRoster.vue | 580 | 0 | — | `cubic-bezier(.2, .8, .3, 1)` | 0 → 35 → 65 → 100 | transform |
| `mvp-card-ring` | CSS | FanMvpRoster.vue | 620 | 0 | — | `ease-out` | 0 → 100 | opacity, transform |
| `mvp-card-spark` | CSS | FanMvpRoster.vue | 650 | 0 | 35 × 3 gruppi | `cubic-bezier(.12, .65, .3, 1)` | 0 → 20 → 100 | opacity, transform |

```vue
<FanMvpRoster :players="players" active :selected-player-id="id" />
```

### Pending Vote · `pending`

Voto in attesa. Carica e spinner ciclici solo durante la richiesta.

- Sorgenti — [src/components/FanMvpRoster.vue](../../wcmvpvs-front/src/components/FanMvpRoster.vue)
- Utilizzo — `components/FanMvpRoster.vue`, `views/FanLiveCento.vue`
- Stato — L2 · Preesistente · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 1100 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanMvpRoster.test.js](../../wcmvpvs-front/src/components/FanMvpRoster.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mvp-card-charge` | CSS | FanMvpRoster.vue | 1100 ↻ | 0 | — | `ease-in-out` | 0 → 100 → 50 | opacity, transform |
| `mvp-card-spin` | CSS | FanMvpRoster.vue | 800 ↻ | 0 | — | `linear` | 100 | transform |

```vue
<FanMvpRoster active busy :players="players" :pending-player-id="id" />
```

### MVP Celebration · `champion`

Risultato voto nel pannello. Scena compatta separata dal volo sponsorizzato. 28 pezzi in sette gruppi.

- Sorgenti — [src/components/FanMvpCelebration.vue](../../wcmvpvs-front/src/components/FanMvpCelebration.vue)
- Utilizzo — `components/FanMvpCelebration.vue`, `views/FanLiveCento.vue`
- Stato — L4 · Sequenza · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 1424 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `mvp-light-up` | CSS | FanMvpCelebration.vue | 800 | 0 | — | `ease-out` | 0 → 45 → 100 | opacity, transform |
| `mvp-rays-open` | CSS | FanMvpCelebration.vue | 1200 | 0 | — | `cubic-bezier(.16, 1, .3, 1)` | 0 → 100 | opacity, transform |
| `mvp-shadow-land` | CSS | FanMvpCelebration.vue | 720 | 0 | — | `ease-out` | 0 → 100 | opacity, transform |
| `mvp-champion-reveal` | CSS | FanMvpCelebration.vue | 720 | 0 | — | `cubic-bezier(.16, .85, .25, 1)` | 0 → 44 → 72 → 100 | opacity, transform |
| `mvp-champion-shine` | CSS | FanMvpCelebration.vue | 700 | 270 | — | `ease` | 0 → 100 | transform |
| `mvp-seal-stamp` | CSS | FanMvpCelebration.vue | 430 | 380 | — | `cubic-bezier(.16, 1, .3, 1)` | 0 → 65 → 100 | opacity, transform |
| `mvp-banner-land` | CSS | FanMvpCelebration.vue | 500 | 330 | — | `cubic-bezier(.16, 1, .3, 1)` | 0 → 65 → 100 | opacity, transform |
| `mvp-impact-ring` | CSS | FanMvpCelebration.vue | 850 | 140 | 115 × 3 gruppi | `ease-out` | 0 → 15 → 100 | opacity, transform |
| `mvp-confetti-burst` | CSS | FanMvpCelebration.vue | 1100 | 180 | 24 × 7 gruppi | `cubic-bezier(.15, .6, .3, 1)` | 0 → 16 → 48 → 100 | opacity, transform |

```vue
<FanMvpCelebration :player="player" compact />
```

## Community

### Reaction Pop · `reaction`

Reazione personale aggiunta con changed. Emoji e contatore sincronizzati. Escludere cronologia, eco e aggiornamento remoto.

- Sorgenti — [src/match-chat/MatchChatDialog.vue](../../wcmvpvs-front/src/match-chat/MatchChatDialog.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `match-chat/MatchChatDialog.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 270 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/match-chat/MatchChatDialog.test.js](../../wcmvpvs-front/src/match-chat/MatchChatDialog.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `reaction` | WAAPI | MatchChatDialog.vue | 270 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 50 → 100 | transform |
| `counter` | WAAPI | MatchChatDialog.vue | 180 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform, opacity |
| `.chat-react background-color` | Transition | MatchChatDialog.vue | 150 | 0 | — | `ease` | 0 → 100 | background-color |
| `.chat-react border-color` | Transition | MatchChatDialog.vue | 150 | 0 | — | `ease` | 0 → 100 | border-color |
| `.chat-react color` | Transition | MatchChatDialog.vue | 150 | 0 | — | `ease` | 0 → 100 | color |

```js
const motion = useFanMotion()
if (response.changed) motion.play(el, frames, duration)
```

### Reaction Removal · `removal`

Reazione personale rimossa con changed. Emoji e contatore sincronizzati. Escludere cronologia, eco e aggiornamento remoto.

- Sorgenti — [src/match-chat/MatchChatDialog.vue](../../wcmvpvs-front/src/match-chat/MatchChatDialog.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `match-chat/MatchChatDialog.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 180 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/match-chat/MatchChatDialog.test.js](../../wcmvpvs-front/src/match-chat/MatchChatDialog.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `removal` | WAAPI | MatchChatDialog.vue | 160 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | opacity, transform |
| `counter` | WAAPI | MatchChatDialog.vue | 180 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform, opacity |
| `.chat-react background-color` | Transition | MatchChatDialog.vue | 150 | 0 | — | `ease` | 0 → 100 | background-color |
| `.chat-react border-color` | Transition | MatchChatDialog.vue | 150 | 0 | — | `ease` | 0 → 100 | border-color |
| `.chat-react color` | Transition | MatchChatDialog.vue | 150 | 0 | — | `ease` | 0 → 100 | color |

```js
const motion = useFanMotion()
if (response.changed) motion.play(el, frames, duration)
```

### Live Message Entry · `message`

Nuovo messaggio live seguito. Sola riga entrante. Non spostare chi sta leggendo la cronologia.

- Sorgenti — [src/match-chat/MatchChatDialog.vue](../../wcmvpvs-front/src/match-chat/MatchChatDialog.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `match-chat/MatchChatDialog.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 160 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/match-chat/MatchChatDialog.test.js](../../wcmvpvs-front/src/match-chat/MatchChatDialog.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `message` | WAAPI | MatchChatDialog.vue | 160 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | opacity, transform |

```js
const motion = useFanMotion()
motion.play(node, frames, duration)
```

### Chat Preview Swap · `preview`

Ultimo messaggio cambiato. Cooldown 220 ms e controllo inert.

- Sorgenti — [src/match-chat/MatchChatEntry.vue](../../wcmvpvs-front/src/match-chat/MatchChatEntry.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `match-chat/MatchChatEntry.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed, factor. 150 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/match-chat/MatchChatDialog.test.js](../../wcmvpvs-front/src/match-chat/MatchChatDialog.test.js), [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `preview` | WAAPI | MatchChatEntry.vue | 150 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | opacity, transform |

```js
const motion = useFanMotion()
motion.play(previewText.value, frames, duration)
```

### Chat Dialog · `chat`

Ingresso chat e pressione emoji. Ingresso del dialogo e pressione locale distinta.

- Sorgenti — [src/match-chat/MatchChatDialog.vue](../../wcmvpvs-front/src/match-chat/MatchChatDialog.vue)
- Utilizzo — `match-chat/MatchChatDialog.vue`, `views/FanLiveCento.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 180 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/match-chat/MatchChatDialog.test.js](../../wcmvpvs-front/src/match-chat/MatchChatDialog.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `chat-in` | CSS | MatchChatDialog.vue | 180 | 0 | — | `ease-out` | 0 | opacity, transform |
| `.chat-emoji transform` | Transition | MatchChatDialog.vue | 100 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |

```vue
<MatchChatDialog v-if="open" />
```

### Ranking FLIP · `ranking`

Nuovo snapshot dello stesso periodo. 14 righe visibili al massimo. Oltre 80 solo accento personale. Nessuna identità inferita per omonimi.

- Sorgenti — [src/fanRanking.js](../../wcmvpvs-front/src/fanRanking.js), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L3 · Primitiva · Riusa la primitiva alla sorgente. · SHARED_PRIMITIVE
- Parametri Studio — sola lettura. 400 ms di riferimento.
- Movimento ridotto — Stato finale senza WAAPI. Annullare al cambio preferenza.
- Interruzioni — Annullare il precedente effetto sullo stesso elemento. useFanMotion.cancel e snapshot invalidato dopo scroll o cambio periodo. Conservare il DOM delle righe.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `ranking` | WAAPI | fanRanking.js | 320 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |
| `leaderboard-rank` | WAAPI | fanRanking.js | 280 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 50 → 100 | transform, opacity |
| `rank-accent` | WAAPI | fanRanking.js | 400 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 50 → 100 | opacity |
| `row-pts` | WAAPI | fanRanking.js | 200 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform, opacity |

```js
const { list, keys, cancel } = useFanRanking(rows, context)
```

### Ranking Tabs · `tabs`

Cambio periodo. Indicatore e colore. Non confrontare graduatorie di scope differenti.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — duration, delay, easing, speed. 200 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.leaderboard-periods::before transform` | Transition | FanLiveCento.vue | 200 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |
| `.leaderboard-periods button color` | Transition | FanLiveCento.vue | 200 | 0 | — | `ease` | 0 → 100 | color |

```vue
<div class="leaderboard-periods" :class="{'is-event': event}">…</div>
```

## Contextual Feedback

### Notice Entry · `notice`

Notifica inline accettata. Uno slot con deduplica e priorità. Scade dopo 3600 ms salvo errore persistente.

- Sorgenti — [src/components/FanNotice.vue](../../wcmvpvs-front/src/components/FanNotice.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `components/FanNotice.vue`, `views/FanLiveCento.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · REAL_COMPONENT
- Parametri Studio — sola lettura. 200 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Timer rimosso da dismiss e dispose. In uscita inert e niente tap.
- Accessibilità — Status o alert inline. Non sottrarre il focus. Mantenere anche l’errore presso il controllo.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.fan-notice-enter opacity` | Transition | FanNotice.vue | 200 | 0 | — | `ease` | 0 → 100 | opacity |
| `.fan-notice-enter transform` | Transition | FanNotice.vue | 200 | 0 | — | `cubic-bezier(.2, .75, .2, 1)` | 0 → 100 | transform |

```js
const { feedback, notify, dismiss } = useFanNotice()
notify(message, "success")
// <FanNotice :notice="feedback" @dismiss="dismiss" />
```

### Notice Exit · `exit`

Dismiss o scadenza. Uno slot con deduplica e priorità. Scade dopo 3600 ms salvo errore persistente.

- Sorgenti — [src/components/FanNotice.vue](../../wcmvpvs-front/src/components/FanNotice.vue), [src/fanLiveMotion.js](../../wcmvpvs-front/src/fanLiveMotion.js)
- Utilizzo — `components/FanNotice.vue`, `views/FanLiveCento.vue`
- Stato — L2 · Primitiva · Riusa la primitiva alla sorgente. · REAL_COMPONENT
- Parametri Studio — sola lettura. 150 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Timer rimosso da dismiss e dispose. In uscita inert e niente tap.
- Accessibilità — Status o alert inline. Non sottrarre il focus. Mantenere anche l’errore presso il controllo.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/fanLiveMotion.test.js](../../wcmvpvs-front/src/fanLiveMotion.test.js), [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.fan-notice-leave opacity` | Transition | FanNotice.vue | 150 | 0 | — | `ease` | 0 → 100 | opacity |
| `.fan-notice-leave transform` | Transition | FanNotice.vue | 150 | 0 | — | `cubic-bezier(.4, 0, .2, 1)` | 0 → 100 | transform |

```js
const { feedback, notify, dismiss } = useFanNotice()
notify(message, "success")
// <FanNotice :notice="feedback" @dismiss="dismiss" />
```

### Registration Panel · `auth`

Apertura registrazione. Backdrop e pannello. Nessun servizio di autenticazione.

- Sorgenti — [src/components/FanRegistrationPromptModal.vue](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.vue)
- Utilizzo — `components/FanRegistrationPromptModal.vue`, `views/FanLiveCento.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — sola lettura. 320 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanRegistrationPromptModal.test.js](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.fan-auth-enter opacity` | Transition | FanRegistrationPromptModal.vue | 250 | 0 | — | `ease` | 0 → 100 | opacity |
| `.auth-panel transform` | Transition | FanRegistrationPromptModal.vue | 320 | 0 | — | `cubic-bezier(.32,.72,.28,1)` | 0 → 100 | transform |

```vue
<Transition name="fan-auth">…</Transition>
```

### Form Step · `step`

Passo di verifica cambiato. Ingresso del passo e indicatore, con transizioni di focus e pressione distinte.

- Sorgenti — [src/components/FanRegistrationPromptModal.vue](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.vue)
- Utilizzo — `components/FanRegistrationPromptModal.vue`, `views/FanLiveCento.vue`
- Stato — L2 · Contestuale · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — sola lettura. 250 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanRegistrationPromptModal.test.js](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.auth-step opacity` | Transition | FanRegistrationPromptModal.vue | 150 | 0 | — | `ease` | 0 → 100 | opacity |
| `.auth-step transform` | Transition | FanRegistrationPromptModal.vue | 180 | 0 | — | `ease` | 0 → 100 | transform |
| `.auth-progress background` | Transition | FanRegistrationPromptModal.vue | 250 | 0 | — | `ease` | 0 → 100 | background |
| `.auth-primary transform` | Transition | FanRegistrationPromptModal.vue | 180 | 0 | — | `ease` | 0 → 100 | transform |
| `.auth-primary box-shadow` | Transition | FanRegistrationPromptModal.vue | 180 | 0 | — | `ease` | 0 → 100 | box-shadow |
| `input:not border-color` | Transition | FanRegistrationPromptModal.vue | 180 | 0 | — | `ease` | 0 → 100 | border-color |

```vue
<Transition name="auth-step">…</Transition>
```

### Auth Stamp · `stamp`

Conferma autenticazione. Timbro della schermata conclusiva, senza verifica reale.

- Sorgenti — [src/components/FanRegistrationPromptModal.vue](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.vue)
- Utilizzo — `components/FanRegistrationPromptModal.vue`, `views/FanLiveCento.vue`
- Stato — L3 · Contestuale · Solo nel contesto indicato. · SHARED_PRIMITIVE
- Parametri Studio — duration, delay, easing, speed. 450 ms di riferimento.
- Movimento ridotto — Media query, contenuto statico e azioni subito disponibili.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Fuori dai placement misurati. Nessuna impression.
- Copertura correlata — [src/components/FanRegistrationPromptModal.test.js](../../wcmvpvs-front/src/components/FanRegistrationPromptModal.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `auth-stamp` | CSS | FanRegistrationPromptModal.vue | 450 | 0 | — | `cubic-bezier(.2,1.6,.5,1)` | 0 → 100 | opacity, transform |

```vue
<div class="auth-success-mark">…</div>
```

## Sponsored Signature

### MVP Vote Flight · `flight`

Voto confermato e destinazione disponibile. Volo reale con due slot sintetici inerti. Nessun banner di misura. La soglia commerciale non è una durata di animazione.

- Sorgenti — [src/components/FanMvpVoteFlight.vue](../../wcmvpvs-front/src/components/FanMvpVoteFlight.vue), [src/components/FanPlayerCard.vue](../../wcmvpvs-front/src/components/FanPlayerCard.vue)
- Utilizzo — `components/FanMvpVoteFlight.vue`, `components/FanPlayerCard.vue`, `views/FanLiveCento.vue`
- Stato — L5 · Protetta · Solo nel contesto indicato. · REAL_COMPONENT
- Parametri Studio — sola lettura. 5000 ms di riferimento.
- Movimento ridotto — Non montare il volo. Mostrare la ricevuta, senza impression sostitutive.
- Interruzioni — Destinazione disconnessa o animazione cancellata → ricevuta confermata. Cancel su resize e unmount. Rimuovere il listener. Mai ritardare il voto per una creatività.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Viewability 1000 ms, full view 4000 ms continui. Footer inert. Nessuna esposizione nello Studio.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js), [src/sponsorAnalytics.test.js](../../wcmvpvs-front/src/sponsorAnalytics.test.js), [src/eventReportTelemetry.test.js](../../wcmvpvs-front/src/eventReportTelemetry.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `Reveal` | WAAPI | FanMvpVoteFlight.vue | 4360 | 0 | — | `cubic-bezier(.26,.63,.35,1)` | 0 → 16.51 → 20.64 → 100 | transform, opacity |
| `mvp-vote-message` | CSS | FanMvpVoteFlight.vue | 260 | 160 | — | `ease-out` | 0 → 100 | opacity, transform |
| `mvp-vote-progress` | CSS | FanMvpVoteFlight.vue | 4360 | 0 | — | `linear` | 0 → 100 | transform |
| `Landing` | WAAPI | FanMvpVoteFlight.vue | 640 | 4360 | — | `cubic-bezier(.45,.14,.28,1)` | 0 → 36 → 100 | transform |
| `backdrop` | Transition | FanMvpVoteFlight.vue | 360 | 4360 | — | `ease` | 0 → 100 | opacity |
| `sponsors` | Transition | FanMvpVoteFlight.vue | 240 | 4360 | — | `ease` | 0 → 100 | opacity |
| `message` | Transition | FanMvpVoteFlight.vue | 240 | 4360 | — | `ease` | 0 → 100 | opacity |
| `auth-invite` | Transition | FanMvpVoteFlight.vue | 240 | 4360 | — | `ease` | 0 → 100 | opacity |

```vue
<FanMvpVoteFlight :player="player" :destination="receipt" @finished="finish" />
```

### Partner Surface · `partner`

Pressione chip sponsor. Unicamente geometria del chip. Nessun logo, link o tracker.

- Sorgenti — [src/views/FanLiveCento.vue](../../wcmvpvs-front/src/views/FanLiveCento.vue)
- Utilizzo — `views/FanLiveCento.vue`
- Stato — L1 · Protetta · Solo nel contesto indicato. · APPROXIMATION
- Parametri Studio — sola lettura. 150 ms di riferimento.
- Movimento ridotto — Interazione legacy. Nel laboratorio la superficie rimane statica.
- Interruzioni — Il nuovo stato sostituisce il precedente. Rimozione del nodo o della classe. Nessuna coda al nuovo stato.
- Accessibilità — Conservare testo, focus e azioni anche senza effetto.
- Vincoli — Nessuna mutazione economica. Protetta. Vietati retiming, tracking sintetico e compensazioni.
- Copertura correlata — [src/views/FanLiveCento.test.js](../../wcmvpvs-front/src/views/FanLiveCento.test.js), [src/sponsorAnalytics.test.js](../../wcmvpvs-front/src/sponsorAnalytics.test.js)

| Traccia | Tecnologia | File | Durata | Delay | Stagger | Easing | Offset % | Proprietà |
|---|---|---|---:|---:|---|---|---|---|
| `.sponsor-chip transform` | Transition | FanLiveCento.vue | 120 | 0 | — | `ease` | 0 → 100 | transform |
| `.sponsor-chip border-color` | Transition | FanLiveCento.vue | 150 | 0 | — | `ease` | 0 → 100 | border-color |

```vue
<button class="sponsor-chip">…</button>
```
