# AI-TO-AI HANDOFF — ArenaBoostX MCP Level 2A.1

Implementazione locale su `main`, base Git `eec241d5900210ed3e98480d2553aa6cf58a285f`. Il Level 2A precedente è rimasto nella working tree. Il catalogo continua ad avere nove tool. La [matrice KPI](ABX_MCP_METRIC_COVERAGE_MATRIX.csv) mappa Engagement Report e Matchday separatamente e il [registro](ABX_METRIC_REGISTRY.md) descrive i fatti realmente leggibili.

## Copertura

Prima c’erano gare concluse, schede MVP, conversione dei QR gestiti e permanenza legacy. L’espansione aggiunge votanti unici nel ramo a profilo diretto verificato, registrazioni verificate del ledger matchday, aperture QR gestite, arrivi QR confermati e durata media delle sessioni attive misurate.

| Gruppo | Consegnato | Rimane fuori |
|---|---|---|
| A · Conteggi e acquisizione | Votanti distinti solo con attribuzione diretta verificata completa. Registrazioni matchday dal ledger e profili validi. Contatori QR con identica maschera di rilascio del relativo tasso. | Reach complessiva, nuove identità con backfill storico, conversione delle registrazioni e fallback QR manuale. Un evento con voti guest non ottiene un conteggio di soli registrati etichettato come votanti totali. |
| B · Engagement | Media del tempo attivo su coppie browser/sessione con intervalli misurati, unione delle sovrapposizioni e copertura parziale. | Attivazione, FAR, interazioni, denominatore della conversione MVP, minigiochi e uso di più esperienze. La durata stimata da azioni richiede la cronologia normalizzata e resta distinta dalla misura attiva e dalla permanenza legacy. |
| C · Retention | Copertura approvata già disponibile per la definizione Engagement Report e mappatura dei prerequisiti Matchday. | Nessun nuovo fatto retention. Ritorno, denominatori e nuovi profili attivi richiedono la ricostruzione delle coorti con la stessa politica di risoluzione e di scelta del precedente. |

### Confine di identità

Matchday risolve per primo un profilo non pendente della società. Associa device e sessioni da più sorgenti, protegge i legami ambigui e può usare storico per associare dispositivi o per stabilire la prima presenza. Le sessioni anonime non formano coorti persistenti. I dati storici usano chiavi browser di scope società. La riconciliazione dei vecchi identificatori sponsor può richiedere HMAC separato. Engagement Report normalizza segnali e fonti operative e usa regole di identità che dipendono dall’evento, con regole proprie per la coorte precedente.

| Evidenza | Regola backend da preservare nel prossimo riuso |
|---|---|
| Browser e segnali | `engagement_report_signals` porta una chiave browser già normalizzata per società. `tracking_events`, permanenze e voti legacy possono partire dal dispositivo tecnico. Il loader operativo normalizza nel medesimo scope società. Il browser rimane un’approssimazione dell’identità. |
| Profili e ospiti | Solo un profilo valido della società con registrazione non pendente ha precedenza su browser o sessione. Matchday risolve i legami nella gara prima del fallback storico. Un legame locale ambiguo non va sostituito automaticamente da uno storico. Engagement usa una riconciliazione dell’identità legata all’evento. |
| Sessioni | Matchday può associare una sessione a un attore univoco. Altrimenti la sessione identifica un ospite soltanto entro la gara e resta fuori dalle coorti persistenti. Il KPI di durata usa invece la coppia tecnica browser/sessione, indipendente dal resolver di audience. |
| Voti e registrazioni | Il voto passa dal profilo diretto al fallback device/sessione quando l’identità non è verificata. Il ledger matchday conserva la prima attribuzione server per profilo, filtrata da società e stato di registrazione. Il fallback per registrazione nel giorno locale dipende da profili osservati e dallo storico delle accettazioni. |
| Reach, FAR e prime osservazioni | Reach è l’unione delle identità risolte dalle sorgenti caricate. FAR conta le identità con azioni significative attribuite. L’acquisizione sul primo evento richiede una passata storica più ampia del periodo grafico, con ordinamento temporale e tie-break per evento. Una singola tabella non copre queste popolazioni. |
| Retention | Matchday richiede lo stesso regime di raccolta, stagione, perimetro e identità persistenti confrontabili nelle due gare. Engagement confronta i profili attivi dei due eventi e usa la coorte precedente come denominatore. Riconciliare prima la definizione del precedente e la copertura di fonte. |

Il codice Level 2A.1 esegue tre operazioni più ristrette nel producer. Verifica e deduplica i profili diretti dei voti, conta le registrazioni collegate a profili verificati e raggruppa intervalli temporali per browser e sessione secondo l’algoritmo Matchday. Il proiettore pubblica solo fatti aggregati o stati e non introduce identificatori nello snapshot. Nessun segreto è necessario per questi rami. Evitare di usare questi fatti come sostituti della reach o di costruire coorti sommando utenti unici di gare diverse. [Loader Matchday](wcmvpvs-back/service/api/matchday_kpi_sources.go) · [KPI e retention Matchday](wcmvpvs-back/service/api/matchday_kpi_performance.go) · [Identità Engagement](wcmvpvs-back/service/api/engagement_report_metrics.go)

## Report componibili e limiti

- **Partita.** Usare `get_matchday_kpis` con `sections` o codici scelti dal dizionario. Indicare campo `basis`, metodo, stato e provenienza. Aggiungere i valori approvati con `get_report_snapshot` in una sezione esplicita. Per differenze tra gare, `compare=previous` usa la precedente gara conclusa nella stessa stagione e definizioni confrontabili.
- **Società e mese.** Usare `get_metric_series` con `grain=event|month`. Le definizioni vengono restituite dal tool anche se i codici vengono omessi. L’indice `get_report_coverage` distingue le approvazioni dal numero di fatti materializzati disponibili, mancanti o soppressi per evento.
- **Stagione e confronti tra società.** Dividere il periodo in finestre disgiunte di massimo 90 giorni in Europe/Rome. Quando possibile usare confini di mese per evitare doppie righe mensili. Paginare ciascuna finestra, verificare `snapshot_generation_id` a ogni chiamata e ripartire se cambia. Riconciliare le definizioni, i periodi e il tipo di copertura prima di confrontare società autorizzate.
- **Acquisizione ed engagement.** I QR gestiti danno aperture, arrivi e conversione sullo stesso perimetro. Il ledger matchday descrive registrazioni attribuite e la permanenza legacy o misurata descrive popolazioni diverse. I votanti diretti sono per singola gara. Il client può produrre tabelle o grafici da questi fatti e segnalare la copertura, senza ricostruire celle soppresse da totali o differenze.
- **Fidelizzazione.** Riutilizzare soltanto il tasso approvato `event_retention` quando presente e pubblicabile, con la sua definizione Engagement Report. Un report sulla fidelizzazione calcolata in autonomia rimane incompleto. La conversione QR non certifica presenza né registrazione.

Quando si ricompongono finestre, sommare solo fatti additivi. Per tassi e medie sommare i numeratori e i denominatori compatibili, mantenendo visibile la copertura. Una finestra con celle soppresse non dà un totale di stagione ricostruibile per la metrica. Gli unici per evento restano non aggregabili. Il contatore di pubblicabilità in `get_report_coverage` è una proprietà dell’indice, senza valori di audience o report.

## Versione, compatibilità e deployment

Snapshot Analytics schema fisico 2. Il nuovo producer scrive registry `abx-analytics-2a.2`. I nuovi reader accettano `2a.1` e `2a.2`, dichiarano la versione effettivamente aperta e usano il dizionario per la generazione corrente. Su `2a.1` le richieste esplicite alle nuove metriche indicano `metric_requires_newer_registry`. Lo stdio con backup integrale pre-Analytics mantiene Level 1. I runtime HTTP mantengono il rifiuto dei profili non sicuri e la validazione fisica. Rimangono invariati timer, delivery, hot reload e fallback.

Con 74 e 290 gare di fixture, il publisher ha impiegato rispettivamente 1,38 s e 3,62 s. La risposta massima osservata è stata 50.853 B. La p95 della serie mensile con nove metriche è passata da 36,147 a 79,060 ms. Sono misure stdio locali su Ubuntu WSL, con due taglie di fixture e nessun dato aziendale. [Misure complete](ABX_MCP_LEVEL_2A1_TEST_RESULTS.md)

In Ubuntu WSL sono passati i 23 test principali, inclusi la parità HTTP/stdio dei tre tool, il fallback, la compatibilità 2a.1, le soglie correlate e OAuth su fixture. Le prove numeriche del gruppo A e delle sessioni attive confrontano risultati attesi espliciti. La matrice contiene 30 KPI Engagement Report, 94 KPI Matchday e 2 fatti core. Nessuna riga dichiara popolamento aziendale verificato. [Matrice](ABX_MCP_METRIC_COVERAGE_MATRIX.csv) · [Test](ABX_MCP_LEVEL_2A1_TEST_RESULTS.md)

1. Verificare su un derivato autorizzato popolamento, differenze moderne/legacy, limiti dei batch sorgente e originali approvazioni.
2. Aggiornare i reader compatibili con entrambi i registri quando la generazione valida `2a.1` è ancora disponibile. (Per un runtime precedente alla 2A, applicare anche il gate del profilo tipizzato.) Attestare apertura e parità prima di promuovere `2a.2`.
3. Tenere la generazione `2a.1` verificata per rollback. Un reader precedente può rifiutare `2a.2`. Provare aggiornamento e rollback in staging senza modificare il timer.
4. Verificare chiamata reale da Claude Mobile e desktop, subject founder, misure Lightsail e costo nella finestra matchday. Nessun test sintetico attesta la configurazione remota.

## File e passi successivi

- **Producer e runtime:** [acquisizione e identità diretta](abx-mcp/internal/founder/analytics_acquisition.go), [sessioni](abx-mcp/internal/founder/analytics_session.go), [projection](abx-mcp/internal/founder/analytics_projection.go), [registry](abx-mcp/internal/founder/metric_registry.go), [query e copertura](abx-mcp/internal/founder/analytics.go), [serie](abx-mcp/internal/founder/analytics_series.go), [server e dizionario](abx-mcp/internal/founder/server.go), [schema](abx-mcp/internal/founder/snapshot_profile.go), [authorizer](abx-mcp/internal/founder/store.go) e fixture [Pilot](abx-mcp/internal/mobilepilot/fixture.sql).
- **Test e documentazione:** [fixture e casi Level 2A.1](abx-mcp/internal/founder/analytics_expansion_test.go), [regressione analytics](abx-mcp/internal/founder/analytics_test.go), [core](abx-mcp/internal/founder/server_test.go), [README](abx-mcp/README.md), [specifica](ABX_ANALYTICS_SNAPSHOT_SPEC.md), [risultati e benchmark](ABX_MCP_LEVEL_2A1_TEST_RESULTS.md).
- **Intelligence Studio v1:** partire da un flusso client con scoperta delle definizioni, piano di raccolta in finestre, verifica della generazione, controllo delle coorti e output con citazioni delle fonti. Riutilizzare gli strumenti del client per le visualizzazioni e i documenti.
- **Level 2B:** separare in una libreria pura il resolver Matchday e definire una fixture completa per ogni famiglia di prove. Allineare le coorti e il precedente prima di esporre retention, reach o FAR. Tenere eventuali correlazioni riservate nel perimetro autorizzato del producer.
