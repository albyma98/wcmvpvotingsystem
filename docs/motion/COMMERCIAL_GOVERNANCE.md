# Commercial Motion Governance

## Perimetro protetto

La sequenza `src/components/FanMvpVoteFlight.vue` appartiene alla Fan Experience. Dopo la conferma la carta viene presentata per **4.360 ms**, poi raggiunge la ricevuta in **640 ms**. Durante l’atterraggio cessano le condizioni di misura del banner. I 5.000 ms complessivi non sono un’esposizione garantita.

- Conservare la viewability di **1.000 ms** e la full view di **4.000 ms** continuativi nelle condizioni previste. `src/sponsorMeasurement.js` distingue i metodi di misura, campiona ogni 125 ms e limita l’intervallo tra campioni a 350 ms. Non sostituire i campioni con un timeout.
- Preservare disponibilità della creatività, geometria effettiva, identificatori, placement, continuità, deduplica e gestione del documento nascosto. Un placeholder non è una creatività misurabile.
- Il footer in `src/views/FanLiveCento.vue` rimane `inert` durante pannelli attivi, uscite e minigiochi. Anche una notifica trasparente può intercettare tap. Preferire `FanNotice` nello spazio del pannello.
- Il voto resta indipendente da loghi e dati sponsor. Nessuna attesa, compensazione, esposizione retroattiva o mount aggiuntivo. Evitare effetti generici di opacity sulle superfici tracciate.
- Rispettare `src/eventReportTelemetry.js`, `src/fanAnalytics.js`, `src/matchdayAttribution.js` e [la definizione dei KPI](../analytics/matchday-kpi.md). `home_loading_started` e `home_ready` mantengono le barriere applicative esistenti. La prima interazione MVP può precedere `home_ready`.

Lo Studio usa il componente del volo con `PartnerSlot.vue` inerte e immagini SVG sintetiche. Non importa il sistema di misura e non produce dati commerciali. Non rende regolabili tempi e soglie protetti, nemmeno attraverso la velocità. Il player mostra riferimenti nominali. Non usare un video del laboratorio come prova di esposizione o misurazione di una campagna.

## Rischi aperti

1. Una creatività tardiva può non raggiungere i 4 secondi utili, anche con una celebrazione completa. Annotare l’opportunità persa senza inventare eventi.
2. Con movimento ridotto il percorso esistente mostra la ricevuta e salta il volo sponsorizzato. Non aggiungere una compensazione.
3. La Reach matchday storica dipende dalle identità osservate e deduplicate con copertura variabile. La conversione eredita i limiti del denominatore. La Reach sponsor ha una base distinta sulle impression. Evitare di equipararle a un conteggio di `home_ready` o agli accessi QR.
4. La terminazione forzata può perdere telemetria non ancora consegnata. Un’animazione terminata non conferma la ricezione di un segnale.

Qualsiasi cambio di queste definizioni richiede una decisione di prodotto separata. In caso di modifica produttiva, verificare con servizi sintetici le 12 full view standard, il voto anticipato, creatività tardive, cambio visibilità, pannelli, reduced motion e assenza di duplicazioni.
