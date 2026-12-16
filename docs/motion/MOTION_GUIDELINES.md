# ABX Motion Guidelines

**Prima lo stato, poi il movimento.** Ogni effetto chiarisce un input, una relazione spaziale o una conferma osservabile. Senza questo beneficio usare L0.

| Livello | Uso | Intervallo orientativo | Verifica |
|---|---|---|---|
| L0 Static | Dati ordinari, cronologia, polling invariato, preferenza ridotta | 0 ms | Stesso contenuto e stesse azioni |
| L1 Tactile | Pressione e rilascio, selezione locale | 80–140 ms in pressione | Non restringere hitbox o interferire con scroll |
| L2 Contextual | Testi, icone, errore, consenso, conferma breve | 150–250 ms | Semantica immediata, massimo un accento |
| L3 Social & Spatial | Chat, classifica, notifica e pannelli | 200–420 ms | Continuità dei nodi e degli input |
| L4 Reward | Monete, medaglie, collezionabili | 400–1.500 ms per effetto pertinente | Solo premio nuovo e confermato |
| L5 Sponsored Signature | Celebrazione MVP esistente | Sequenza protetta | [Governance commerciale](COMMERCIAL_GOVERNANCE.md) |

Gli intervalli guidano scelte future. Per il comportamento corrente prevalgono [tracce e valori del catalogo](MOTION_REGISTRY.md). Il check del sigillo, ad esempio, dura 200 ms e parte 100 ms dopo la sua entrata. Il Goal con medaglia dura complessivamente 1.850 ms per effetto delle sovrapposizioni e dei ritardi.

## Scelta della primitiva

| Se serve | Cercare prima | Cosa evitare |
|---|---|---|
| Rispondere a un tap | `press`, `--fan-press` e `--fan-spring` al rilascio | Hover obbligatorio, listener touch globali |
| Comunicare un nuovo stato | `swap`, `icon`, `reveal` | Smontare la scheda o duplicare il testo accessibile |
| Evidenziare una validazione | `shake` una sola volta e messaggio persistente | Usarlo su ogni battuta o su un guasto di rete |
| Confermare un fatto vicino all’azione | `notice`, `exit`, `seal` | Toast flottante sopra tastiera, sponsor o CTA |
| Conservare un percorso spaziale | `sheet`, `stack`, `ranking` | Confrontare periodi diversi o dedurre identità dal rango |
| Dare materialità a un premio | `foil` e `collectible` | Condividere il transform con scroll snap o wrapper di misura |
| Aggiornare un valore | `wallet`, `coins`, `goal` | Interpolare valori economici o sommare due celebrazioni |
| Mostrare attesa o disponibilità | `skeleton`, `reveal` | Zero fittizio, azioni abilitate senza prerequisiti, sponsor segnaposto |

## Durate e curve

Usare `--fan-ease` per scambi simmetrici, `--fan-out` per l’assestamento in arrivo e `--fan-spring` quando serve un rimbalzo contenuto. Preferire i tempi esistenti. Se necessario documentare lo scostamento con un caso riproducibile. Lo stagger distribuisce gli ingressi del catalogo. Non serializzare azioni disponibili e non introdurre attese su una richiesta di voto.

## Concorrenza

- Leggere la risposta applicativa e verificare società, evento e revisione. Aggiornare una volta dati e semantica. L’animazione rimane opzionale.
- Per aggiornamenti ravvicinati mantenere l’ultimo stato. `useFanMotion` cancella l’effetto precedente sullo stesso elemento. Non sovrapporre CSS e WAAPI sullo stesso transform.
- `useFanNotice` gestisce un solo messaggio. Priorità crescente da info a success, warning ed error. Duplicati consecutivi non riavviano il timer. Scadenza ordinaria dopo 3.600 ms. Mantenere un errore azionabile vicino al controllo.
- Per wallet e badge verificare la differenza tra snapshot confermati. Nessuna celebrazione alla prima idratazione, alla riapertura, al retry già noto o quando manca la conferma. Un accredito non cambia il punteggio per effetto dell’animazione.
- Preservare focus, selezione del testo, swipe e ancoraggio allo scroll. In FLIP misurare soltanto i nodi identificabili e visibili, invalidare dopo `nextTick` se cambia il contesto.
- Alla chiusura, cambio di visibilità o preferenza, eliminare effetti e listener di proprietà del componente. Non riesumare una sequenza superata al ritorno.

Prima della consegna eseguire le verifiche di [accessibilità](ACCESSIBILITY.md), [budget](PERFORMANCE_BUDGET.md) e [QA](TESTING.md).
