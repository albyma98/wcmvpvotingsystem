# ABX Intelligence Studio V1 · Architettura

Studio è un’applicazione a riga di comando locale. Claude Code o Codex interpreta il quesito, redige `ReportPlan`, seleziona i calcoli e compone `ReportSpec`. Il codice locale esegue acquisizione, validazione, statistica e rendering. Il server ArenaBoostX rimane la fonte read-only di fatti e metadati. Studio usa Node.js e Chromium locale per PDF, con il toolchain Go riservato alle demo. Non richiede installazione npm, servizi permanenti o una seconda API AI. [Guida](ABX_INTELLIGENCE_STUDIO_USER_GUIDE.md)

| Componente | Implementazione | Confine |
|---|---|---|
| Report Planner | `src/plan.mjs`, `contracts/plan.schema.json` e skill | Periodo, scope, grano, metriche, confronto, destinatario, riservatezza, struttura e formati. L’AI rivede il piano dopo la discovery. |
| Discovery e collector | `src/mcp.mjs`, `src/collect.mjs` | Inizializzazione stdio, catalogo tool e risorse, dizionario, sonda limitata per le definizioni, risoluzione delle società autorizzate, selezione stretta delle metriche. |
| Dataset canonico | `contracts/dataset.schema.json`, `src/validate.mjs` | Evidenze con ID, valore e componenti pubblicabili, unità, scope, provenienza, metodo, popolazione, stato, timestamp, versione e generazione. |
| Statistica | `src/analysis.mjs` | Calcoli riproducibili, registrati con la formula o il metodo, gli ID delle osservazioni usate e l’esito di comparabilità. |
| Composizione | `contracts/report-spec.md`, `src/render.mjs` | L’AI sceglie blocchi e ordine. Le cifre nelle sezioni narrative usano riferimenti. Le categorie di evidenza, lettura, ipotesi e azione restano distinguibili. |
| Visualizzazione e rendering | `src/charts.mjs`, `src/report.css`, `src/render.mjs` | Grafici SVG deterministici, HTML autosufficiente, stampa locale, JSON e CSV. Modalità Executive e Analytical sulla stessa base. |
| Orchestrazione e QA | `studio.mjs` e skill | Pipeline per fasi, export in staging, manifest con digest SHA-256, ricalcolo e controllo dei riferimenti, revisione visiva separata. |

## Acquisizione e minimizzazione

I codici vengono scoperti dalla generazione aperta, insieme a unità, formula, popolazione, metodo, numeratori, denominatori e versione quando dichiarati. `get_metric_series` e `get_matchday_kpis` sono gli adattatori per fatti autonomi, `get_report_coverage` cataloga copertura e approvazioni e `get_report_snapshot` fornisce misure approvate su richiesta esplicita. Il dizionario attuale identifica i codici autonomi. La formula completa di ogni KPI approvato richiede anche il riferimento canonico del prodotto Engagement Report. I codici approvati sono qualificati da versione e profilo, con aggregazione conservativa. [Registro Level 2A.1](ABX_METRIC_REGISTRY.md) · [Matrice KPI](ABX_MCP_METRIC_COVERAGE_MATRIX.csv)

Ogni risposta paginata viene controllata contro la generazione e lo scope del workflow. Una richiesta che copre una stagione si divide in finestre disgiunte. Per grano mensile il collector preserva i confini dei mesi interni. Un cambiamento di generazione provoca una riacquisizione completa e limitata quando il piano è libero. Se il piano contiene `expectedGeneration`, la discovery e le scelte semantiche devono essere rinnovate prima della raccolta. I limiti dei risultati MCP, le pagine e il numero di chiamate rimangono controllati.

L’adapter stdio accetta una configurazione fidata separata da piani e definizioni. Lancia l’eseguibile con argomenti distinti e usa il normale trasporto SSH del founder. Studio controlla il profilo e la provenienza delle risposte, proietta soltanto i campi ammessi e salva il dataset minimo. L’adapter replay è disponibile in libreria per fixture o catture autorizzate. La CLI apre stdio e l’autenticazione OAuth rimane nel connettore HTTP esistente. Nessun token, file SQLite di produzione o credenziale entra nei dataset o nei report. Gli output locali sono esclusi da Git. [Snapshot e isolamento](ABX_ANALYTICS_SNAPSHOT_SPEC.md)

## Regole analitiche

L’engine applica somma, rapporto pesato o vincolo per evento secondo il registro. I rapporti usano componenti confrontabili e pubblicate. Celle soppresse impediscono somme o differenze che potrebbero ricostruirle. Campioni parziali mantengono lo stato di copertura. Gli unici osservati per evento restano non aggregabili come persone distinte. La validazione verifica anche scope, finestra, ID duplicati, coerenza di unità e componenti, e generazione. Le descrittive includono media, mediana, quantili, deviazione standard campionaria, distribuzione, trend descrittivo, anomalie, ranking e copertura. Confronti e risultati non validi hanno un esito esplicito riutilizzabile come limite editoriale.

La presentazione di un risultato derivato conserva i riferimenti. Linee e confronti rispettano le unità, gli scatter verificano la stessa gara e le visualizzazioni parte-tutto richiedono aggregazione additiva e scope disgiunti. I calcoli e le tabelle sono deterministici. Il motore genera HTML con CSS di stampa e lo stampa in PDF attraverso il browser locale. Lo stesso documento guida entrambi i formati e i browser possono cambiare font o paginazione. La verifica visuale controlla la specifica esportazione. [Design system](ABX_INTELLIGENCE_STUDIO_DESIGN_SYSTEM.md)

## Estensione

Una metrica nuova compatibile con le attuali risposte entra attraverso la discovery e usa le regole del registro, senza codice dedicato nel motore. Un nuovo grano, una popolazione con chiavi di composizione differenti o un tool futuro con un altro envelope richiede un adapter di acquisizione e una regola di validazione. Lo spec può riutilizzare i blocchi e gli ID per altri formati. Per numeri scritti in lettere, implicazioni causali o contenuti aziendali sensibili resta necessaria la rilettura editoriale.
