# ArenaBoostX MCP — Catalogo futuro e roadmap

8 dicembre 2026 · Proposte da valutare dopo l’audit di `f9bfc1291352b5e9a89d828fd8dd0577ffae589d`. I nomi proposti qui sono capacità future.

Il primo investimento analitico è portare Matchday KPI e sponsor misurato nello stesso contratto di copertura versionato. La priorità mobile dipende dall’uso effettivo del founder. Per dati aziendali ordinare minimizzazione, sicurezza e test d’accesso prima dell’esposizione. Il [documento di stato](ABX_MCP_CURRENT_STATE.md) elenca i tool attuali.

## Contratto comune proposto

- Mantenere `org_id` e namespace per gli oggetti, selettori enumerati, date civili secondo la definizione KPI, finestre limitate e cursor vincolati a query e generazione. Cross-club o globale solo su coorti predefinite autorizzate al founder.
- Restituire envelope, versione/fonte, unità, metodo, data dati e motivo di copertura. Per tassi indicare numeratore/denominatore se pubblicabili. Zero verificato, valore mancante, fuori copertura e soppresso conservano semantiche distinte.
- Consentire solo raggruppamenti con definizione dichiarata e budget, con soppressione primaria e complementare. Scope dei report approvati separato da aggregati ricalcolati. Escludere contenuti liberi, credenziali, indirizzi, identificatori personali e accesso a SQL o servizi di scrittura.
- Calcolare batch versionati su sorgenti RO offline e salvare solo fatti e dimensioni minime in una nuova generazione. Congelare fixture, registrare definizioni comuni, verificare maggiore/minore compatibilità e assegnare budget query per ogni tool.

Scala 1–5. Complessità 1 indica proiezione semplice su fonte validata e 5 un nuovo confine dati con deduplica e controlli trasversali. Valore 1 indica uso occasionale e 5 supporto ricorrente alle principali decisioni. Frequenze e punteggi sono stime progettuali.

## Level 2 — Business Intelligence

### `get_matchday_kpis` · valore 5 · complessità 4 · ogni matchday

- **Uso e interfaccia.** `org_id,event_id,sections[],compare?`; restituisce fatti per sezione, formula/versione, confronto con match precedente compatibile, periodo, fonte e copertura. Iniziare con direzione, MVP, acquisizione e coinvolgimento.
- **Sorgenti e riuso.** Matchday KPI, loader `matchdayQueryer`, segnali, voti, rollup profili, giochi, feedback e QR. La correlazione sponsor storica resta nel producer autorizzato. Il calcolo puro per metrica fornisce riferimento di parità. [Suite Matchday](wcmvpvs-back/service/api/matchday_kpi.go)
- **Snapshot e dipendenze.** Fatti per evento/org/metric_version con metadata manuale e comparabilità, produzioni con policy per celle sensibili. Eventi chiusi, definizioni, fixture legacy/moderne.
- **Rischi e accettazione.** Mescolare FAR e Engagement porta denominatori errati. Riconciliare valore, numeratore, denominatore, rounding, stato e fonte con backend su fixture eterogenee. Scostamenti intenzionali espliciti. Zero distinto da mancante; nessun export di identità.

### `get_metric_series` · valore 5 · complessità 3 · settimanale

- **Uso e interfaccia.** `org_id,periodo,metrics[],grain,event_scope?`; restituisce bucket per evento o mese, totali con regola aggregazione, conteggio eleggibili/osservati/soppressi, unità e confronto omogeneo. Selezioni da registro su metrica, periodo e skill consentiti.
- **Sorgenti e riuso.** Fatti Matchday, schede, calendario e misure operative con provenienza. Medie ed aggregazioni definite per codici. Report approvati visibili come serie distinta se in scope.
- **Snapshot e dipendenze.** Riutilizzare fatti materializzati e indici per club/metrica/bucket. Serve almeno una famiglia di fatti validata da `get_matchday_kpis`.
- **Rischi e accettazione.** Rapporti mediati senza pesi, deduplica cross-evento, buchi trattati come zero. Confrontare con somma o ricalcolo atteso su fixture per ogni tipo; preservare righe mancanti, unità, pesi e budget su periodo massimo.

### `get_sponsor_performance` · valore 5 · complessità 3 · per gara o consuntivo

- **Uso e interfaccia.** `org_id,periodo|event_id,sponsor_id?,group_by?,method?`; riepilogo, impression, viewable, clic, CTR con definizione, dwell, reach pubblicabile, attributi coverage/method. `group_by` enumerato per sponsor, placement o aggregato.
- **Sorgenti e riuso.** `sponsor_measured_exposures`, legacy click in serie separata, `GetMeasuredSponsorAnalytics`, `ReadMeasuredSponsorMatches` e denominatori Matchday. [Sponsor](wcmvpvs-back/service/database/sponsor_analytics.go) · [KPI sponsor](wcmvpvs-back/service/api/matchday_kpi_sponsors.go)
- **Snapshot e dipendenze.** Fatti aggregati per metodo/placement, sponsor istituzionale proiettato. Reach su finestre definite calcolata prima dell’export senza audience key nel file. Richiede policy esposizione sponsor e definizioni CTR.
- **Rischi e accettazione.** Celle piccole, più click per impression, viewability HTML e geometrica, regimi della reach. Testare clic orfano, creatività non cliccabile, duplicati e assenza audience. Nessun URL o ID browser. Le conversioni esterne restano mancanti.

### `get_event_operations` · valore 4 · complessità 3 · ogni gara

- **Uso e interfaccia.** `org_id,event_id,sections[]` per merch, bar, salute o chat. Totali RO, importi con valuta, ordine/rimborso, p95 e slot osservati, volumi moderazione pubblicabili. Reporting shop riusabile dal mensile.
- **Sorgenti e riuso.** `merch_match_*`, pagamenti/rimborsi, bar, chat e sonde. Loader e formule Matchday operations. [Operazioni KPI](docs/analytics/matchday-kpi-operations.md)
- **Snapshot e dipendenze.** Aggregati atomici per evento, scope e valuta, contatori di slot e bucket di latenza approvati, policy moderazione. Richiede manifest delle famiglie di raccolta.
- **Rischi e accettazione.** Errori di attribuzione checkout, ricavi lordi vs netti, quote chat inference e SLO inaccurati. Verificare rimborsi parziali, ordini ambigui e copertura, disponibilità e denominatori senza alcun dato cliente.

### `get_report_coverage` · valore 4 · complessità 2 · settimanale

- **Uso e interfaccia.** `org_id,periodo,profiles?,page?`; restituisce per evento e profilo stato disponibile/mancante/incompatibile, versioni approvate e numero di metriche pubblicabili. Mantiene `get_report_snapshot` come dettaglio, evitando fan-out.
- **Sorgenti e riuso.** Artefatti approvati `engagement_report_snapshots`, lista eventi e proiettore Fase 1.
- **Snapshot e dipendenze.** Indice per evento/profilo su proiezioni prefiltrate e versionate. Redazione al publisher, con fonti indicate e nessun payload raw.
- **Rischi e accettazione.** Confondere approvazione con attualità o implicare presenza di tutte le KPI. Validare coerenza con il dettaglio sullo stesso snapshot, con versione incompatibile, report mancante e nessuna cella pubblicabile.

### `get_org_benchmark` · valore 4 · complessità 4 · mensile

- **Uso e interfaccia.** `org_id,periodo,metrics[],cohort` enum per cluster validati; percentili, valori del club, denominatori, minimi coorte e criteri esclusione. Una distribuzione sufficientemente ampia, senza classifica nominativa.
- **Sorgenti e riuso.** Metric series, sport e contesto matchday verificabile. Definizioni di uniformità per versione tracking e competizione.
- **Snapshot e dipendenze.** Bucket e percentili aggregati al publisher. Minimo documentato di società ed eventi, risultato completo solo quando è inferenzialmente sicuro. Richiede storico con metadati idonei.
- **Rischi e accettazione.** Inferenza per sottrazione, selection bias e confondenti club/sport. Fixture con coorti insufficienti e tracce incompatibili. Sopprimere il percentile quando manca comparabilità. Le conclusioni causali richiedono dati ulteriori.

## Level 3 — Sales Intelligence

### `get_commercial_pipeline` · valore 5 · complessità 3 · settimanale

- **Uso e interfaccia.** `periodo,org_id?,view,group_by?`; viste pipeline/pilot/contratti/incassi registrati con conteggi e valore aggregato per stato e valuta. Vista globale riservata al founder e selezionabile esplicitamente.
- **Sorgenti e riuso.** `crm_companies`, `crm_records`, mapping via `abx_org_id` e tassonomie/validazioni CRM. [Schema](wcmvpvs-back/service/api/crm_migrations/001_crm.sql) · [Record](wcmvpvs-back/service/api/crm_records.go)
- **Snapshot e dipendenze.** Export CRM minimizzato gestibile come generazione separata o store locale separato. Occorre policy commerciale per stage, importi e valuta. Record senza mappatura restano identificati solo per quota di copertura.
- **Rischi e accettazione.** PII nel JSON CRM, deal deducibili, importazioni duplicabili e informazioni negoziali. Conteggi per stage riconciliati, importi trattati come registrati e privi di dettagli persona/contratto. Eventi commerciale e contabile separati.

### `get_customer_health` · valore 4 · complessità 4 · mensile e prima dei rinnovi

- **Uso e interfaccia.** `org_id,periodo,signals[]`; indicatori spiegabili di uso, stabilità, copertura e milestone di implementazione. Il report mostra motivi e osservazioni con data.
- **Sorgenti e riuso.** Legame CRM e KPI su match, `crm_performance`, overview, KPI copertura, stato pilot/contratto. [CRM Performance](wcmvpvs-back/service/api/crm_performance.go)
- **Snapshot e dipendenze.** Fatti condivisi BI/CRM e regole per abbinamento club e calendario; richiede pipeline e metric series.
- **Rischi e accettazione.** Stagionalità e calendario incompleto possono sembrare churn. Validare confronti periodali e assenza mapping. Nessun punteggio opaco o diagnosi automatica di rinnovo; i segnali sono descrittivi.

## Level 4 — Product Intelligence

### `get_fan_lifecycle_aggregates` · valore 5 · complessità 5 · mensile

- **Uso e interfaccia.** `org_id,periodo,view,grain` con view acquisition/retention/games/wallet e gruppi definiti. Funnel e retention di coorti, replay, emissione e riscatto virtuale con unità e copertura.
- **Sorgenti e riuso.** Registrazioni matchday, segnali engagement, first-entry, round e ledger. Deduplica KPI nel producer. [Fonti](wcmvpvs-back/service/api/matchday_kpi_sources.go) · [Calcolo Engagement](wcmvpvs-back/service/api/engagement_report_combined.go)
- **Snapshot e dipendenze.** Coorti aggregate per singolo club e time bucket ampio. Estrazione con regole identità versionate e reporting first observed. Dipende da fatti BI, policy privacy e storico confrontabile.
- **Rischi e accettazione.** Gruppi piccoli, coorti incrociate e scarsità di visite passive. Testare cambio regime, dispositivi condivisi e soppressione complementare. Unicità cross-club fuori scope.

### `get_community_program_metrics` · valore 3 · complessità 3 · mensile

- **Uso e interfaccia.** `org_id,periodo,program,grain` per feedback, chat, Fan Stories o Arena. Conteggi per categoria predefinita e tassi di partecipazione con denominatore.
- **Sorgenti e riuso.** KPI feedback/chat, segnali/fasi Fan Stories e oggetti Arena. [Chat KPI](wcmvpvs-back/service/api/matchday_kpi_chat_measurement.go) · [Stories](wcmvpvs-back/service/database/fan_stories_admin.go)
- **Snapshot e dipendenze.** Materializzare conteggi per programma e finestre standard, includere maturazione per fasi. Soglie più alte per contenuti e moderazione dove motivate.
- **Rischi e accettazione.** Fasi editoriali e segnalazioni inferibili, campioni self-selected. Convalida fasce aggregate e scope; nessun testo, profilo, media o data precisa di una persona. Stato missing quando programma senza copertura.

### `get_club_competition_summary` · valore 3 · complessità 3 · per evento o mese

- **Uso e interfaccia.** `org_id,periodo,experience,event_id?` con experience ClubHub o torneo. Riepilogo sito/visite, piano gare, esecuzione torneo e MVP Light aggregato nel namespace giusto.
- **Sorgenti e riuso.** Store ClubHub, visite, MVP Light, tornei/bracket e voto. [ClubHub MVP](docs/club-mvp-light.md) · [Tornei](wcmvpvs-back/service/api/tournament_store.go)
- **Snapshot e dipendenze.** Dimensioni e misure minimizzate per esperienza, senza tabella credenziali. Mappatura esplicita club-evento e fixture collisioni ID.
- **Rischi e accettazione.** Collisione fra `events.id`, `club_matches.id` e `matches.id`; ruolo ops scambiato con founder. Verificare separazione, assenza dati personali e parità degli aggregati in ciascun contesto.

## Level 5 — Founder Intelligence

### `get_founder_portfolio_snapshot` · valore 5 · complessità 4 · settimanale

- **Uso e interfaccia.** `periodo,sections[],cohort?`; unione governata di adoption, affidabilità, sponsor, pipeline e revenue per uso direzionale. Output fatti chiave, copertura congiunta, identificativi istituzionali e riferimenti alle metriche di origine.
- **Sorgenti e riuso.** Tabelle materializzate prodotte dalle famiglie BI, CRM e Product. Nessuna query con join su individui.
- **Snapshot e dipendenze.** Vista versionata con cutoff per fonte, bridge `abx_org_id` e riferimenti ai fatti a monte. Richiede validità delle chiavi e approvazione della governance commerciale.
- **Rischi e accettazione.** Sommare valute, confondere fonti e inventare forecasting. Verificare riconciliazione, composizione coverage, limiti fan-out e differenze di periodo. Usa le provenienze aggregate nel rapporto.

### `get_matchday_award_candidates` · valore 3 · complessità 3 · periodico, solo dopo definizione del programma

- **Uso e interfaccia.** `periodo,award_definition_version,cohort`; criteri, candidati istituzionali eleggibili, misura e motivi di esclusione. Pensato per club/partite e per uso interno del founder.
- **Sorgenti e riuso.** Benchmark e fatti KPI con criteri preapprovati. Per **ABX Perspectives**, una skill client può già usare i fatti portfolio con citazioni: un tool narrativo separato aggiungerebbe duplicazione.
- **Snapshot e dipendenze.** Usare aggregati esistenti, tabella di definizioni/candidature istituzionali solo dopo sponsor e founder. Richiede copertura e regole di parità e tie-break, con revisione prima di comunicare i vincitori.
- **Rischi e accettazione.** Metriche manipolabili, coorti differenti e premio percepito come classifica persone. Bloccare classifiche individuali, riprodurre le selezioni da fixture, verificare coerenza fra criteri e coverage e generare solo esiti interni.

## Gap e avanzamento

| Fase | Stato al commit e nell’audit | Prossimo gate |
|---|---|---|
| Level 1 — Core Infrastructure | Completata per implementazione core, test fixture e percorso SSH → MCP → snapshot. Claude Code CLI connesso. Parziale sul ciclo operativo di refresh, revoca attestata e uso dall’interfaccia dei client. | Confermare chiamata da Claude Code/Codex. Definire finestra refresh e retention, provenienza e controllo operativo. Verificare scope, interruzione e permessi effettivi. |
| Level 1.5a — Mobile Pilot | Nessuna implementazione o prova nel checkout. Eventuali lavori fuori repo ignoti. | Decisione founder sulla necessità mobile. Pilota sintetico con OAuth e client effettivo, nessuna dipendenza dal backup desktop, test revoca e denial. |
| Level 1.5b — Mobile Production | Nessun HTTP Auth0 o dataset mobile attuale verificabile. | Successo pilot più snapshot minimizzato, TLS, test founder-only, revoca, parità, limiti/costi/retention. Revisione security. |
| Level 2 — Business Intelligence | Parziale a livello di dati backend e report; MCP core espone sei operazioni e 14 codici di report a condizioni. | Fonte data e copertura verificabili, fatti versionati, `get_report_coverage`, prima fetta di `get_matchday_kpis`, sponsor e serie. |
| Level 3 — Sales Intelligence | CRM e legame società esistenti. Exposure MCP assente. | Accordo di perimetro commerciale, qualità mapping e stati, pipeline aggregata. Seguire con customer health. |
| Level 4 — Product Intelligence | Telemetria, giochi, retention e altre fonti esistono con coperture disomogenee. | Baseline per famiglia, privacy coorti, dati minimi ed eventuale raccolta opt-in per esperimenti causali. |
| Level 5 — Founder Intelligence | Alcuni briefing comporre oggi lato client. Portfolio integrato, Perspectives e Award non verificati come funzionalità. | Fatti validati cross-dominio, comparabilità, definizioni programma e decisione editoriale founder. |

### Tre percorsi

| Direzione | Valore | Complessità e manutenzione | Sicurezza | Scalabilità |
|---|---|---|---|---|
| Minimalista | Briefing desktop, diagnostica coverage e pochi KPI approvati. Rapido per uso personale. | Bassa. Gestione chiave, refresh controllato, retention e controllo note di copertura. | Nessun endpoint MCP pubblico. Publisher e backup integrale richiedono protezione a riposo. | Buona per uso saltuario e una macchina. Fan-out e startup più sensibili a crescita file. |
| Bilanciata | Desktop affidabile più serie Matchday/sponsor, copertura report e primo uso sales. Mobile come gate separato quando utile. | Media. Export minimizzato SQLite, un catalogo di KPI e pipeline di parità. | Riduce dati a riposo e ampiezza dello scope. HTTP con dataset minimizzato solo dopo pilot provato. | Sostiene nuove famiglie senza replicare semantica o crescere proporzionalmente al DB live. |
| Completa | Portfolio cross-dominio, mobile, product cohorts, report ricorrenti e benchmark. | Alta. Governance versioni, materializzazioni, osservabilità e policy per famiglie. | Confine OAuth pubblico con esclusività logica richiesta, autorizzazioni e retention più articolate. | Utile per volume e frequenze dimostrati. Richiede misure per decidere se aggiungere storicizzazione separata. |

### Ordine di lavoro consigliato

1. Verificare i client, documentare refresh/revoca e misurare backup/offline sul setup esistente.
2. Formalizzare metric definitions, policy e proiezioni. Aggiungere indice di coverage dei report e una famiglia di fatti Matchday. Riutilizzare lo stesso pattern per sponsor e serie.
3. Decidere se mobile offre valore sufficiente. Se sì, pilot sintetico in parallelo, produzione solo dopo le prove di cui allo [stato sicurezza](ABX_MCP_SECURITY_STATUS.md).
4. Collegare CRM e fatti commerciali minimizzati. Estendere a revenue, coorti, benchmark ed esperimenti secondo copertura.
5. Costruire il portfolio e i workflow editoriali dopo aver misurato adozione. Mantenere un producer, un envelope e pochi tool modulari finché bastano.

Gating esplicito su freshness, comparabilità e assenza di scritture. Dashboard, rendering e briefing rimangono al client. Un data warehouse, più servizi permanenti e decine di endpoint specializzati hanno senso solo se il carico, l’uso e la retention lo giustificano.
