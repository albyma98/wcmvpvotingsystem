# AI-TO-AI HANDOFF · ABX Intelligence Studio V1

Studio è un modulo locale ArenaBoostX collegato al server MCP esistente. Base Git del lavoro `eec241d5900210ed3e98480d2553aa6cf58a285f`, con il lavoro Level 2A e 2A.1 già presente nel checkout. Studio legge dal catalogo senza ricostruire infrastruttura o modifica ai tool. I dati ottenuti dai client provengono da una generazione Analytics tipizzata e restano nella directory locale dei report. [Architettura](ABX_INTELLIGENCE_STUDIO_ARCHITECTURE.md)

## Stato e uso

Il modello in Claude Code o Codex scrive piano e composizione. Il motore locale raccoglie i fatti dichiarati, valida dataset e calcoli, produce i file e registra la verifica. Il flusso desktop è `discover → collect → analyze → render → verify → review`. `render` e `verify` funzionano sul dataset salvato. Una metrica sconosciuta può essere richiamata via discovery quando il contratto MCP dichiara definizione e aggregazione comprensibili. Una nuova unità descrittiva può essere stampata nel report nei limiti del suo contratto. [Guida operativa](ABX_INTELLIGENCE_STUDIO_USER_GUIDE.md) · [Provider e limiti di copertura Level 2A.1](ABX_MCP_LEVEL_2A1_HANDOFF.md)

| Area | File e decisioni |
|---|---|
| Interfaccia locale | [studio.mjs](abx-intelligence-studio/studio.mjs), [package.json](abx-intelligence-studio/package.json), [.gitignore](abx-intelligence-studio/.gitignore). Node.js 22+, API standard. I report vengono esportati in staging prima del controllo dei digest e della consegna. |
| Planner e contratti | [plan.mjs](abx-intelligence-studio/src/plan.mjs), [schema del piano](abx-intelligence-studio/contracts/plan.schema.json), [schema del dataset](abx-intelligence-studio/contracts/dataset.schema.json), [ReportSpec](abx-intelligence-studio/contracts/report-spec.md). |
| Protocollo e raccolta | [mcp.mjs](abx-intelligence-studio/src/mcp.mjs), [collect.mjs](abx-intelligence-studio/src/collect.mjs). Profilo, generazione, finestre, pagine e proiezioni verificate, stdio su eseguibile locale o SSH. L’adapter replay è separato. |
| Validazione e statistica | [validate.mjs](abx-intelligence-studio/src/validate.mjs), [analysis.mjs](abx-intelligence-studio/src/analysis.mjs). Ricalcolo degli output, riferimenti, controlli delle coorti, protezione dei complementi, pesature e confronto semantico conservativo. |
| Grafica e formati | [render.mjs](abx-intelligence-studio/src/render.mjs), [charts.mjs](abx-intelligence-studio/src/charts.mjs), [report.css](abx-intelligence-studio/src/report.css). HTML indipendente, PDF via Chromium, JSON canonico e CSV pubblicabile. [Design system](ABX_INTELLIGENCE_STUDIO_DESIGN_SYSTEM.md) |
| Client AI | [Skill Claude Code](.claude/skills/abx-report/SKILL.md), [skill Codex](abx-intelligence-studio/skills/codex/abx-report/SKILL.md), [workflow condiviso](abx-intelligence-studio/skills/workflow.md). Il client OAuth mobile mantiene il proprio accesso MCP. |
| Test e demo | [Test Node](abx-intelligence-studio/test), [fixture](abx-intelligence-studio/demo/fixture.go.txt), [setup](abx-intelligence-studio/demo/setup.mjs), [orchestrazione demo](abx-intelligence-studio/demo/run.mjs). Le demo materializzano dati sintetici con il proiettore Go e interrogano il binario MCP reale. [Esiti e artefatti](ABX_INTELLIGENCE_STUDIO_TEST_RESULTS.md) |

## Semantica da conservare

- `snapshot_generation_id` delimita il dataset. Un piano fissato richiede nuova discovery se il puntatore cambia. Le catture offline autorizzate mantengono provenienza, versione e identificatore di generazione.
- Le interpretazioni sono testo editoriale distinto. Le cifre nelle sezioni narrative si riferiscono a osservazioni o calcoli derivati. Le guardie sintattiche e lo schema riducono la superficie di riservatezza. La rilettura conserva il compito di valutare PII eventualmente inserita nel testo, causalità implicita e rappresentazioni fuorvianti.
- Le metriche approvate usano definizioni del prodotto Engagement Report. Studio conserva versione e profilo, espone la misura puntuale e richiede una popolazione canonica confrontabile per rollup automatici. Reach, FAR e retention autonome continuano a dipendere dal backend e dallo snapshot pubblicato. Gli unici per evento sono incompatibili con i totali di persone distinti fra gare.
- Gli output hanno verifica automatica e stato distinto di revisione PDF. Per PDF serve un browser Chromium locale. CSV può essere aperto in Excel, mentre XLSX e i futuri formati Office richiedono un adapter. La lunghezza obiettivo del piano governa la composizione editoriale. La stampa effettiva dipende dalla densità e dal browser.

## Estensione e percorso operativo

Le famiglie Sponsor, CRM, Revenue, Fanbase, Product e Operations possono arrivare attraverso metriche e proiezioni che dichiarano versioni, unità, popolazioni, compatibilità, copertura e regole di aggregazione. Il test futuro forza un nuovo codice attraverso discovery, raccolta, rapporto pesato e HTML. Per nuovi grani, credenziali HTTP native o dataset con altri scope, definire un adapter e aggiungere fixture di comparabilità prima di estendere il composer. [Architettura](ABX_INTELLIGENCE_STUDIO_ARCHITECTURE.md)

Prima di usare lo Studio per decisioni operative, validare una generazione aziendale già autorizzata, riconciliare il campione KPI, verificare gli account reali sulle modalità desktop e mobile e confrontare le prestazioni durante la finestra operativa. I risultati localmente riproducibili sono sintetici. Il rollout Level 2A e 2A.1 ha una checklist separata. [Checklist di deployment](ABX_MCP_LEVEL_2A1_DEPLOYMENT_CHECKLIST.md)
