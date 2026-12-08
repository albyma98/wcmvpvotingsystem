# ABX Intelligence Studio V1 · Risultati delle verifiche

Le prove sono locali e tutte le osservazioni provengono da fixture sintetiche esplicitamente marcate. Nel checkout non era configurata una generazione Analytics aziendale già autorizzata attraverso Studio. Gli esiti di esercizio, OAuth reale, delivery e carico Lightsail richiedono la [verifica operativa separata](ABX_MCP_LEVEL_2A1_DEPLOYMENT_CHECKLIST.md).

## Verifiche funzionali e regressioni

Su Windows sono passati tutti i **25 test Studio**, con `ABX_STUDIO_TEST_PDF=1` per includere la stampa multipagina con il browser reale. Sono passati anche i pacchetti Go dell’MCP sulla stessa piattaforma secondo le esclusioni indicate sotto.

| Area | Verifica |
|---|---|
| Planner | Date di calendario, finestre stagionali, codici aperti, filtri per evento, combinazioni incompatibili e campi estranei. |
| Collector | Discovery, paginazione, riduzione pagina al limite di risposta, copertura, scope, stati mancanti e soppressi, retry temporaneo, cambio di generazione e riacquisizione, replay e timeout stdio. |
| Statistica | Rapporto pesato, delta e punti percentuali, quantili, trend, anomalie, confronti, unità e popolazioni, protezione di componenti soppressi e unici non aggregabili. |
| Validazione | Generazione, duplicazioni, integrità referenziale, compatibilità, periodo, zero osservato, stati senza valore, proiezioni e testo con indicatori di dati sensibili. |
| Renderer | HTML autonomo, anchor integre, report originale con calcoli verificati, limitazione su grafici vuoti, esportazione JSON/CSV e stampa locale multipagina. |
| Workflow | Prova indipendente su due società sintetiche, cinque gare ciascuna e retention approvata incompleta. Le coorti sovrapposte o in finestre non confrontabili sono gestite secondo la definizione. |
| Regressioni MCP | `CGO_ENABLED=0 go test -mod=readonly -count=1 ./...` passato su Windows, con i casi riservati a Linux esclusi dalla suite di quella piattaforma. La precedente esecuzione Linux della parità stdio/HTTP sul codice MCP è riportata nei risultati Level 2A.1. |

Fonte dei casi e delle prove di regressione. [Suite Studio](abx-intelligence-studio/test) · [Test MCP Level 2A.1](ABX_MCP_LEVEL_2A1_TEST_RESULTS.md)

## Estensione con una metrica futura

La fixture MCP aggiunge `future.clean_entries`, unità percentuale, versione 6 e regola `weighted_ratio`. La discovery recupera formula e popolazione. Il collector acquisisce due osservazioni con componenti 12/40 e 16/20. Il motore calcola `(12 + 16) / (40 + 20) × 100 = 46,6667%`. Il renderer sceglie una serie temporale conforme all’unità e crea un HTML con testo, grafico, formula e anchor. Il test controlla il valore e la tracciabilità fino alle due osservazioni, senza modifiche al registro o al codice della metrica. [Caso di estensione](abx-intelligence-studio/test/collector.test.mjs)

Un nuovo tool con envelope diverso richiede un adapter di acquisizione. Il test attesta l’estensibilità sotto il contratto MCP esistente e la regola di aggregazione dichiarata.

## Cinque demo end-to-end

Node.js 22.20, Go 1.26.11, Windows amd64 ed Edge 158 locale. La fixture usa due società consentite e una società di controllo fuori scope. Gli eventi sintetici coprono otto mesi. Il publisher Go produce il derivato, SDK MCP Go e Studio comunicano su stdio. Le cinque demo finali usano la stessa generazione sintetica `6be9f08bf3e95c6dc793943eceb69b73b56c8be40090648d949cc7f404ba90d3`. Il markup e i calcoli sono riproducibili dai dataset salvati. [Codice dei casi](abx-intelligence-studio/demo/run.mjs)

| Report | Controllo caratteristico | Osservazioni nel dataset / CSV | Artefatti locali |
|---|---|---:|---|
| Matchday Intelligence | Gara singola, approvazione distinta dal fatto offline, 48 schede, 25 arrivi su 50 aperture, 16 registrazioni e 12 secondi misurati. | 8 / 8 | [PDF](abx-intelligence-studio/reports/2026-12-08_demo-matchday-qa/report.pdf) · [HTML](abx-intelligence-studio/reports/2026-12-08_demo-matchday-qa/report.html) · [JSON](abx-intelligence-studio/reports/2026-12-08_demo-matchday-qa/dataset.json) · [CSV](abx-intelligence-studio/reports/2026-12-08_demo-matchday-qa/data.csv) |
| Season Intelligence | Serie oltre 90 giorni, rapporto QR pesato, discontinuità visibile nel mese soppresso e unici per gara indisponibili su grano mensile. | 40 / 30 | [PDF](abx-intelligence-studio/reports/2026-12-08_demo-season-qa/report.pdf) · [HTML](abx-intelligence-studio/reports/2026-12-08_demo-season-qa/report.html) · [JSON](abx-intelligence-studio/reports/2026-12-08_demo-season-qa/dataset.json) · [CSV](abx-intelligence-studio/reports/2026-12-08_demo-season-qa/data.csv) |
| Comparative Intelligence | Cinque gare per società, confronto descrittivo di volumi nello stesso significato e asse comune. | 20 / 18 | [PDF](abx-intelligence-studio/reports/2026-12-08_demo-comparative-qa/report.pdf) · [HTML](abx-intelligence-studio/reports/2026-12-08_demo-comparative-qa/report.html) · [JSON](abx-intelligence-studio/reports/2026-12-08_demo-comparative-qa/dataset.json) · [CSV](abx-intelligence-studio/reports/2026-12-08_demo-comparative-qa/data.csv) |
| Executive Business Review | Riepilogo direzionale, 24 gare concluse per club e priorità con riferimenti allo stato della copertura. | 64 / 58 | [PDF](abx-intelligence-studio/reports/2026-12-08_demo-executive-qa/report.pdf) · [HTML](abx-intelligence-studio/reports/2026-12-08_demo-executive-qa/report.html) · [JSON](abx-intelligence-studio/reports/2026-12-08_demo-executive-qa/dataset.json) · [CSV](abx-intelligence-studio/reports/2026-12-08_demo-executive-qa/data.csv) |
| Arbitrary Analytical Request | Scatter tra conversione QR e durata attiva per la stessa gara, distribuzione, ipotesi e raccomandazioni con evidenze. | 45 / 38 | [PDF](abx-intelligence-studio/reports/2026-12-08_demo-exploration-qa/report.pdf) · [HTML](abx-intelligence-studio/reports/2026-12-08_demo-exploration-qa/report.html) · [JSON](abx-intelligence-studio/reports/2026-12-08_demo-exploration-qa/dataset.json) · [CSV](abx-intelligence-studio/reports/2026-12-08_demo-exploration-qa/data.csv) |

I report aziendali e quelli dimostrativi sono esclusi da Git. In un altro checkout rigenerare le demo con `node abx-intelligence-studio/demo/run.mjs --date 2026-12-08 --suffix qa`. Un’altra esecuzione produce una nuova generazione sintetica con gli stessi risultati attesi. È possibile riusare i dataset demo già acquisiti con `--resume`.

## Verifica degli artefatti finali

- Tutti e cinque i PDF A4 sono stati aperti e rasterizzati con Poppler. Sono state ispezionate tutte le **25 pagine**, rispettivamente 4, 6, 4, 5 e 6 nell’ordine della tabella, per leggibilità, interruzioni, sintesi, grafici, tabelle, marcatura sintetica e fonti. Ogni `validation.json` registra `confirmed_by_operator`.
- Un lettore indipendente ha aperto tutti gli HTML, JSON e CSV e ha confrontato link interni e record pubblicabili. ID, valore, unità e generazione del CSV corrispondono al JSON. Le osservazioni indisponibili sono escluse dal CSV e preservate nel dataset come stati.
- In una copia usa e getta del Matchday, l’alterazione del file HTML è stata rifiutata da `verify`. La rigenerazione offline dallo stesso piano e dataset ha riprodotto HTML, JSON e CSV byte per byte. Il PDF è trattato come nuova stampa, con controllo strutturale e revisione visiva separati.
- Nel primo giro Windows un avvio del browser ha interrotto la stampa del confronto. Il renderer ora riprova una volta con un profilo isolato nuovo e verifica il PDF prodotto. Le ancore brevi eliminano gli avvisi Poppler osservati nella prima prova. Tutte le stampe finali hanno superato la verifica.
