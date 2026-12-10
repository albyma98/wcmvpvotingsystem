# ArenaBoostX · Snapshot Analytics v2

Il publisher notturno esistente apre la sorgente SQLite in sola lettura tramite SQLite Online Backup. Una copia integrale privata e temporanea permette di calcolare offline. La transazione del proiettore mantiene la rappresentazione Level 1, scrive i fatti Level 2A e l’indice delle approvazioni, quindi il publisher rimuove la copia di lavoro integrale, verifica il derivato, pubblica il manifest e promuove una directory immutabile. Il timer, la delivery, il polling e il fallback già in uso sono riutilizzati. [Publisher](abx-mcp/cmd/abx-nightly-snapshot/main.go) · [Proiezione](abx-mcp/internal/founder/mobile_snapshot.go) · [Materializzazione](abx-mcp/internal/founder/analytics_projection.go)

## Profili e confini

| Profilo verificato dal runtime | Lettura |
|---|---|
| `legacy_unclassified` | Manifest precedente senza profilo. Desktop stdio conserva il Level 1. |
| `desktop_backup` | Backup integrale dichiarato dal producer di base. Solo desktop stdio. |
| `mobile_minimized` | Proiezione conforme, con profilo esplicito, senza fatti Analytics. Desktop e Mobile Access, tool Level 2A indisponibili. |
| `analytics_minimized` | Derivato aziendale Level 2A. Desktop e Mobile Access possono leggere la stessa generazione. |
| `synthetic_fixture` | Derivato da fixture immutabile incorporata. Desktop per verifica locale e Mobile Pilot. L’immagine Pilot produce il file esclusivamente dalla fixture. |

Mobile Access e Pilot rifiutano profili assenti/incompatibili prima di aprire il file. Per i profili ammessi il reader verifica manifest, SHA-256, assenza di sidecar, whitelist delle tabelle, colonne e oggetti SQLite; rifiuta viste, trigger e colonne nascoste o generate. Il metadato interno deve concordare con versione Analytics e registro. La verifica riguarda il formato e la coerenza, mentre il confine host protegge la provenienza e la sostituzione amministrativa dei file. Un backup integrale legacy può ancora essere letto con le proiezioni Level 1 su stdio. Per il passaggio a un nuovo runtime HTTP occorre pubblicare prima una generazione tipizzata e verificata; un manifest vecchio senza profilo non si promuove modificando un’etichetta. [Manifest](abx-mcp/internal/snapshot/snapshot.go) · [Verifiche fisiche](abx-mcp/internal/founder/snapshot_profile.go) · [Access](abx-mcp/internal/mobileaccess/access.go)

## Contratto di schema

| Tabella | Grano | Contenuto |
|---|---|---|
| `analytics_generation_metadata` | Una riga | Versione schema 2 e registro corrente `abx-analytics-2a.3`. I reader correnti accettano anche `abx-analytics-2a.1` e `abx-analytics-2a.2`. La definizione completa vive nel registro Go. |
| `analytics_event_facts` | Società, evento concluso, codice | Stato e motivo, valore e componenti pubblicabili. PK composta senza rowid, lettura scoped con bind. Non contiene chiavi tecniche, interazioni o osservazioni grezze. |
| `analytics_report_coverage` | Società, evento Live, profilo | Disponibilità dell’ultima approvazione compatibile con lo stesso selettore Level 1, informazioni di versione e numero celle pubblicabili. Lo scan delle revisioni avviene a pubblicazione, anche quando la versione è incompatibile. |

Il format Level 1 conserva la proiezione di schede e team sintetici già necessaria alle query esistenti, i marker delle fonti osservate e i soli aggregati ammessi per le approvazioni. I KPI nuovi sono fatti numerici separati. I QR e le osservazioni legacy alimentano gli aggregati offline, senza creare tabelle di accessi o device nell’artefatto. La soppressione avviene prima della scrittura dei fatti; anche una lettura diretta dei fatti non ricostruisce le componenti soppresse da una diversa colonna del registro.

Il Level 2A.1 mantiene lo schema fisico 2. Il producer può leggere le associazioni dirette di voto e registrazione e le chiavi browser/sessione dei segnali attivi nella sola copia di lavoro. I fatti derivati non replicano questi campi. Un vecchio registro dichiara solo le metriche effettivamente supportate nella propria generazione e restituisce `metric_requires_newer_registry` se viene richiesto esplicitamente un codice introdotto dopo. Il dizionario espone i codici supportati per la generazione aperta.

Il registro `2a.3` conserva lo schema fisico. Il producer riusa gli intervalli attivi già calcolati per la durata media, legge gli avvii `game_started` e somma le impression del ledger sponsor. Le chiavi browser, round e audience servono alla deduplicazione e alle soglie nella copia di lavoro. Il derivato conserva i soli valori aggregati o gli stati di copertura. [Proiezione dei volumi](abx-mcp/internal/founder/analytics_report_volumes.go)

## Provenienza e generazioni

- `snapshot_generation_id` è il digest opaco del manifest rappresentato in modo deterministico, incluso l’hash del database. Copiare una generazione invariata mantiene l’ID anche cambiando directory o trasporto. Le nuove paginazioni sono vincolate all’ID.
- `captured_from/through` è la finestra di materializzazione del file pubblicato. `acquired_from/through` è la finestra dell’acquisizione a monte. `data_as_of` resta nullo se non esiste un cutoff noto. Per i fatti Level 2A non si deducono cutoff delle singole fonti dai timestamp di copia.
- `metric_definition_version` rimane il contratto Level 1 per compatibilità. `analytics_metric_definition_version` identifica il registro usato nei fatti. Al cambio di generazione riavviare la scansione paginata e rivalutare i confronti multi-tool.
- Lo snapshot può rimanere leggibile ma obsoleto quando una run fallisce. Confrontare `read_at` con `acquired_through`, oppure con `captured_through` per una copia legacy, e dichiarare quale timestamp è stato usato.

Il publisher rimuove lo staging privato in uscita normale e dopo errori gestiti. Nessuna cancellazione automatica delle generazioni o dei residui da arresto forzato: prima di introdurla bisogna proteggere la generazione puntata da `latest` e quella ancora aperta in fallback da ogni lettore. Una futura utility dovrà risolvere percorsi all’interno delle directory espressamente previste, rifiutare i symlink inattesi e mostrare le azioni in dry-run.
