# AI-TO-AI HANDOFF — ARENABOOSTX MCP LEVEL 2A

## Checkout e perimetro

Implementazione locale sul branch `main`, base `eec241d5900210ed3e98480d2553aa6cf58a285f`. Le modifiche Level 2A sono nella working tree, senza commit o push. I documenti di audit preesistenti restano la baseline storica. L’attività non ha interrogato il database live, avviato il timer in produzione o cambiato Auth0, Caddy e container in esercizio.

- **Prima:** `list_organizations`, `list_events`, `get_event_status`, `get_organization_overview`, `get_event_voting_summary`, `get_report_snapshot`, resource `arenaboostx://docs/data-dictionary` e prompt `brief_matchday`.
- **Dopo:** stesso catalogo Level 1 più `get_report_coverage`, `get_matchday_kpis` e `get_metric_series` nello stesso registro e su entrambi i trasporti.
- **Metriche effettive:** `direction.concluded_events`, `mvp.ballots`, `acquisition.managed_qr_conversion`, `engagement.legacy_mean_duration`, registro `abx-analytics-2a.1`. I fatti riguardano gare Live concluse. QR è il solo ramo gestito, permanenza legacy è parziale e distinta dal tempo attivo. I totali mensili di tassi e medie sono pesati, con soppressione conservativa dell’intero bucket per la metrica se contiene un evento soppresso.
- **Rinviate:** votanti unici, reach, nuovi profili/utenti, FAR, attivazione, partecipazione, minigiochi, uso di più esperienze, retention, tempo attivo e ricostruito. Richiedono loader e fixture di riconciliazione, durata e copertura. I dati manuali hanno perimetri distinti. Sponsor, marketing audience, CRM, revenue e product intelligence rimangono fasi successive. [Registro](ABX_METRIC_REGISTRY.md)

## Evoluzione dei file

| Area | File |
|---|---|
| Nuovi contratti, aggregati e validazione snapshot | [analytics.go](abx-mcp/internal/founder/analytics.go), [analytics_series.go](abx-mcp/internal/founder/analytics_series.go), [analytics_projection.go](abx-mcp/internal/founder/analytics_projection.go), [metric_registry.go](abx-mcp/internal/founder/metric_registry.go), [snapshot_profile.go](abx-mcp/internal/founder/snapshot_profile.go) |
| Estensioni core e pubblicazione | [founder/server.go](abx-mcp/internal/founder/server.go), [model.go](abx-mcp/internal/founder/model.go), [store.go](abx-mcp/internal/founder/store.go), [events.go](abx-mcp/internal/founder/events.go), [reports.go](abx-mcp/internal/founder/reports.go), [mobile_snapshot.go](abx-mcp/internal/founder/mobile_snapshot.go), [snapshot/create.go](abx-mcp/internal/snapshot/create.go), [snapshot.go](abx-mcp/internal/snapshot/snapshot.go), [publisher](abx-mcp/cmd/abx-nightly-snapshot/main.go) |
| Mobile | [Access](abx-mcp/internal/mobileaccess/access.go), [fixture Pilot Go](abx-mcp/internal/mobilepilot/fixture.go), [fixture SQL](abx-mcp/internal/mobilepilot/fixture.sql) |
| Test | [Analytics](abx-mcp/internal/founder/analytics_test.go), [core/budget](abx-mcp/internal/founder/server_test.go), [nightly](abx-mcp/cmd/abx-nightly-snapshot/main_test.go), [Access](abx-mcp/internal/mobileaccess/access_test.go), [Pilot HTTP](abx-mcp/internal/mobilepilot/http_test.go) |
| Contratti e runbook | [README](abx-mcp/README.md), [nightly](abx-mcp/deploy/nightly-snapshot/README.md), [Pilot](abx-mcp/deploy/mobile-pilot/README.md), [Access](abx-mcp/deploy/mobile-access/README.md), [implementazione](ABX_MCP_LEVEL_2A_IMPLEMENTATION.md), [registro](ABX_METRIC_REGISTRY.md), [specifica](ABX_ANALYTICS_SNAPSHOT_SPEC.md), [prove e misure](ABX_MCP_LEVEL_2A_TEST_RESULTS.md) |

## Invarianti e rischi

Il publisher apre SQLite in RO, proietta i dati ammessi dalla copia offline e pubblica una generazione nuova. Le tre tabelle Analytics contengono metadati, fatti per gara e indice di approvazione. Le rappresentazioni sintetiche Level 1 restano. I fatti nuovi conservano soltanto aggregati e stati. Le fonti QR e browser sono lette da un authorizer limitato al publisher. Nessuna tabella di persone, chiave HMAC o payload sorgente entra nei fatti. Distinguere `snapshot_generation_id`, `captured_from/through`, `acquired_from/through` e cutoff ignoto `data_as_of=null`.

Desktop può aprire backup integrali con proiezione Level 1 e snapshot tipizzati. HTTP apre soltanto i profili ammessi dal servizio e controlla la struttura fisica. Il manifesto legacy non tipizzato rimane compatibile su stdio. I runtime HTTP e le autorizzazioni operative del producer sono confini separati. Hot reload mantiene l’ultima generazione valida già aperta. Evitare overwrite e conservare spazio per backup privato, work e generazioni in fallback. Non ripubblicare confronti tra snapshot senza indicare la generazione; soglie e complementi non sono una garanzia contro tutte le inferenze longitudinali.

La copertura è verificata con fixture moderne, legacy e sintetiche. Sul reale servono inventario aggregato di eventi eleggibili e osservati, timeline di copertura, disponibilità manuale e distribuzione dei volumi. La fonte manuale `qr_scans` è documentata ed esclusa. In Ubuntu WSL, su 74 gare eleggibili, il publisher ha impiegato 0,49 s contro 0,36 s del Level 1, con incremento del file di 48 KiB. Le p95 stdio osservate per matchday, coverage e serie sono rispettivamente 6,453, 13,946 e 14,636 ms. Questi valori sono locali e sintetici. Dettagli su CPU, RSS, copertura e query nei [risultati](ABX_MCP_LEVEL_2A_TEST_RESULTS.md).

La suite WSL ha superato 20 test principali, compresi snapshot con WAL, fallback, OAuth con JWT sintetici e socket Unix. Il sottotest dedicato ha confermato parità dei tre tool tra binario stdio e HTTP sulla stessa generazione. Su Windows sono passati i 16 test principali applicabili. `go vet` e `go mod verify` riusciti.

## Checklist pre-deployment

1. Su copia autorizzata, verificare popolamento, completezza del profilo Analytics e confronto dei numeri con i riferimenti backend. Pesare costo e spazio contro Level 1. Stabilire retention della generazione attiva e del fallback con evidenza di quali file sono aperti.
2. Consegnare un file tipizzato con manifest valido prima di riavviare Mobile Access aggiornato. Conservare immagine e generazione per rollback. Non convertire un backup integrale cambiandone il profilo.
3. Dimostrare su Lightsail l’esecuzione alle 23:00 Europe/Rome, il comportamento del timer persistente al recupero, la promozione dopo delivery e il fallback. Misurare competizione con gare serali e I/O con volumi rappresentativi. L’orario non è stato cambiato.
4. Verificare su desktop e Claude Mobile le risposte della medesima generazione, resource, prompt e accesso dal client. Attestare OAuth sul percorso reale con il founder autorizzato, denial per altro subject e revoca delle nuove richieste. Queste prove sono separate dalle fixture locali.
5. Controllare età dello snapshot, esito di delivery, età JWKS, permessi, revisione log e spazio. JWKS oggi segue il job di delivery, con possibilità di refresh operativo indipendente dal timer. Valutare monitoraggio e refresh separato se la rotazione richiede tempi più brevi. Il marker di disattivazione blocca nuove richieste; scadenza token e revoca grant restano policy del provider. Non è stato riprogettato OAuth.

## Level 2B

Validare una famiglia alla volta sul producer. Prima osservare popolamento e comparabilità, poi estendere registro e proiezione con misure sponsor approvate, separate dalle definizioni CTR Engagement. Riusare il pattern per Matchday reach/FAR solo dopo avere estratto la riconciliazione necessaria con fixture moderne e legacy. Se il volume delle righe sintetiche Level 1 pesa sul backup o sul reader, migrare quei conteggi a fatti compatibili attraverso test di parità incrementale. Non introdurre nuovi servizi o schedulatori per aggiungere registri, fatti o diagnostica.
