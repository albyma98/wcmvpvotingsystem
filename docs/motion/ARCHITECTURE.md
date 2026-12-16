# Architettura e confini

## Sorgenti e catalogo

Il codice produttivo conserva la responsabilità del comportamento. Tutti i percorsi frontend qui sotto sono relativi a `wcmvpvs-front/`.

- `src/assets/fan-motion.css` fornisce i token in `.cento-root` e `.fan-auth.fan-community`, la pressione, `fan-swap`, `fan-reveal` e `fan-foil`. Evitare di spostare i token in `:root`.
- `src/fanLiveMotion.js` possiede cancellazione WAAPI, shake, swap e slot di notifica. `src/fanRanking.js` associa identità e geometrie successive. Il FLIP della collezione in `src/components/FanCollectionPanel.vue` ha geometria bidimensionale e scala diverse. Condividere il principio, senza sostituire i due algoritmi.
- `FanRewardSeal`, `FanRewardGoal`, `FanNotice` e `FanSkeleton` sono già riusabili. Il foil generico e quello del carosello hanno clipping, traiettorie e trigger distinti. La home mantiene la regia economica e il lifecycle. Nessuna nuova libreria nel percorso produttivo.
- `motion-studio/sources.mjs` estrae gli stili SFC con il compilatore Vue e PostCSS. Le dichiarazioni e i keyframe sono letti a build time. Per le chiamate imperative si leggono i letterali dell’AST senza eseguirli. Le formule dinamiche usano estrazioni mirate con errore esplicito se un ancoraggio sparisce. La geometria FLIP è nota solo al layout. Gli offset CSS riportano i fotogrammi espliciti, gli estremi omessi vengono interpolati dal browser.
- `registry.mjs` assegna ID, contesto, trigger e vincoli. `catalog.mjs` genera la vista Markdown. Ogni traccia conserva durata, ritardo, stagger, proprietà, esempio del sorgente e offset. Il massimo delle tracce è una durata nominale. Nel player le tracce possono rappresentare anche pressioni, varianti, elementi opzionali o trigger successivi. Non dedurre performance reali dalla barra temporale.
- Le costanti di bootstrap, deduplica e soglia sono vincoli applicativi, esclusi dagli slider. Esempi sono il minimo splash di 500 ms, lo stallo a 12 s, le letture da 9 s in `fanHomeLoading.js`, la scadenza degli asset a 6 s e concorrenza 3 in `fanHomeAssets.js`. Il caricamento degli sponsor rimane indipendente dal voto.

## Direzione delle dipendenze

`serve.mjs → vite.config.mjs → registry.mjs → sources.mjs → lettura src/`. Il plugin dedicato serializza il registro nel solo entry point dello Studio. Il secondo HTML monta `Demo.vue` in un iframe same-origin. Importa soltanto Vue, primitive consentite e asset locali. I due documenti non condividono il CSS. Il confine di sicurezza è dato da import ammessi, build separata senza proxy, assenza dei servizi, fixture locali e CSP con `connect-src 'none'`. Il frame same-origin serve all’isolamento del layout, non è una sandbox per contenuti non fidati.

`SponsorBanner.vue` viene sostituito esclusivamente nell’import del volo con `PartnerSlot.vue`. Il controllo dei moduli blocca anche gli import transitivi da `src/` fuori elenco. Le sezioni commerciali sono in sola lettura. Non aggiungere API o componenti di bootstrap alla lista consentita per semplificare una demo.

## Fedeltà delle preview

| Livello | Cosa si verifica | Limite |
|---|---|---|
| REAL_COMPONENT | Componente Vue originale con props sintetiche | Il contenitore e il flusso dati sono di prova. Il volo usa slot locali. |
| SHARED_PRIMITIVE | Stesso CSS, keyframe o composable | Il DOM circostante e la causa dell’evento sono sintetici. |
| APPROXIMATION | Modello visivo dichiarato | Non certifica la geometria, il focus o i tempi dell’intero flusso. |

`Studio.vue` gestisce selezione, preferenze, focus, controlli e sequenza. `Timeline.vue` mostra le sovrapposizioni. `Inspector.vue` distingue valori ABX ed esperimenti. `frame.js` monta una sola demo alla volta. Le tracce controllabili vengono fermate sul tempo richiesto usando `getAnimations()` e `currentTime`. I fotogrammi per i riflessi CSS conservano l’easing per intervallo. L’ampiezza modifica la distanza dalla scala unitaria o dalla traslazione zero nelle tracce WAAPI compatibili. Il grafico mostra la curva selezionata, non modifica il sistema produttivo.

L’animazione nativa con timer, transizioni Vue, geometrie reali o vincoli commerciali rimane a velocità naturale. In questi casi la timeline è descrittiva, gli estremi sono stati della fixture, la pausa e lo scrub sono disattivati. I loop esemplificano un ciclo. La durata di lettura fra i passi è 850 ms. Cambio demo, chiusura e pagina nascosta invalidano la generazione precedente. Al rientro si mostra lo stato finale senza accodare eventi obsoleti.

## Flussi sintetici

- A mostra splash, roster provvisorio, disponibilità progressiva, catalogo ed errore contestuale. Nessun timeout di rete reale.
- B mostra selezione, riflesso, invio, volo, wallet e alternativa statica. L’ultima tappa evita il montaggio del volo.
- C mostra missione, conferma, monete, saldo statico dopo il volo e progressione con medaglia. Nessun secondo pop sullo stesso accredito.
- D mostra conferma, ricordo, FLIP, dettaglio e ritorno alla griglia. La selezione del dettaglio è un passo isolato.
- E mostra messaggio, reazione, aggiornamento remoto statico, riordino e notifica. Nessun WebSocket o EventSource.
- F mostra validazione locale, verifica, conferma, errore di codice, checkbox e timbro. Nessuna informazione personale.
