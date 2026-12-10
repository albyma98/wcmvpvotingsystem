# ArenaBoostX MCP privato

Server per il solo founder. I sei tool della Fase 1 e i tre tool Level 2A leggono snapshot SQLite pubblicati. Il binario desktop usa JSON-RPC su stdin/stdout e log su stderr. I servizi mobile riusano lo stesso catalogo su Streamable HTTP. L'applicazione ArenaBoostX continua a usare il proprio backend, database e deployment.

## Build e test

Eseguire da `abx-mcp/`. Servono Go 1.26 o superiore e accesso al proxy Go per il primo download. Il modulo fissa l'SDK MCP Go ufficiale v1.9.0 e `modernc.org/sqlite` v1.64.0. Il driver SQLite compilato interamente in Go supporta sia SQLite Online Backup sia un authorizer per connessione. [SDK Go](https://github.com/modelcontextprotocol/go-sdk/tree/v1.9.0) · [Driver SQLite](https://pkg.go.dev/modernc.org/sqlite@v1.64.0)

```sh
go mod download
CGO_ENABLED=0 go test ./...
CGO_ENABLED=0 go vet ./...
mkdir -p bin
CGO_ENABLED=0 go build -trimpath -o bin/abx-mcp ./cmd/abx-mcp
CGO_ENABLED=0 go build -trimpath -o bin/abx-snapshot ./cmd/abx-snapshot
```

In PowerShell impostare `$env:CGO_ENABLED = '0'` una volta, creare `bin` con `New-Item -ItemType Directory -Force bin` e usare `go` come primo comando di ciascuna riga, con estensione `.exe` per i due binari. I test usano fixture sintetiche e directory temporanee. Verificano snapshot WAL, immutabilità dei file, rifiuto delle operazioni proibite, isolamento tra società ed eventi, privacy, input, protocollo e parità delle metriche selezionate.

## Snapshot e perimetro di lettura

Usare una copia operativa autorizzata o un database di staging. Il comando produce un nuovo percorso con `arenaboostx.sqlite` e `manifest.json`. La directory padre deve esistere. Scegliere una directory di destinazione distinta e nuova per ogni acquisizione.

```sh
./bin/abx-snapshot -source /srv/abx-archive/source.db -out /srv/abx-snapshots/2026-12-03T1800Z
```

Il produttore apre la sorgente con `mode=ro` e usa SQLite Online Backup per includere le transazioni già registrate in WAL. `journal_mode=DELETE` e `quick_check` riguardano il file di destinazione. Il manifest pubblicato per ultimo contiene checksum e finestra di copia. Usare `-source-as-of` con un timestamp RFC 3339 solo quando la freschezza della sorgente è nota, per esempio dall'inventario dei backup. La data di una copia nuova non certifica la freschezza di un archivio storico. Un errore lascia la directory incompleta, da rimuovere o archiviare secondo la procedura operativa. Conservare i file SQLite e gli eventuali sidecar della sorgente nel loro contesto originale fino alla copia supportata. [SQLite Online Backup](https://www.sqlite.org/backup.html) · [SQLite WAL](https://www.sqlite.org/wal.html)

Lo snapshot grezzo conserva la sensibilità del database di origine. Tenerlo sul sistema autorizzato, con directory e file accessibili soltanto al produttore e all'identità di lettura del server MCP. Il server verifica checksum e assenza di sidecar prima di aprire il file con `mode=ro`, `immutable=1` e `query_only=ON`. Va avviato con permessi di sola lettura per snapshot e configurazione. Il percorso servito deve rimanere immutabile per tutta la sessione. Per aggiornare i dati, pubblicare una directory nuova, cambiare il percorso del launcher e chiudere le sessioni che usano quella precedente.

Creare un `founder.local.json` esterno al repository. Le chiavi `organizations` sono gli ID esatti delle società autorizzate. Un oggetto vuoto consente di restituire l'ID e gli attributi ammessi. `name`, `slug` e le label `teams` sono opzionali e devono appartenere a entità istituzionali approvate dal founder. Il servizio non estrae dal DB nomi, slug, titoli liberi o URL da pubblicare. Gli ID di questo esempio sono dimostrativi.

```json
{
  "organizations": {
    "17": {"name": "Club Esempio", "slug": "club-esempio"},
    "18": {}
  },
  "teams": {"51": "Squadra Esempio"}
}
```

```sh
./bin/abx-mcp -snapshot /srv/abx-snapshots/2026-12-03T1800Z -config /etc/abx-mcp/founder.local.json
```

Il binario attende il client su stdin. Usare il client o una prova MCP per invocarlo. L'authorizer installato su ogni connessione rifiuta modifiche, attach, funzioni e colonne fuori catalogo. Il pool ammette una connessione e una chiamata dati in corso per processo. I tool hanno timeout di 2 secondi, input fino a 4 KiB, frame in ingresso fino a 16 KiB e risultato serializzato fino a 60 KiB.

### Docker

Eseguire da `abx-mcp/`. L'immagine finale contiene solo il server. Opzionalmente costruire il produttore come immagine separata con `--target snapshot-tool`. Usare un UID/GID non root che abbia accesso di lettura ai due mount. L'esempio assume che `65532:65532` abbia i permessi necessari sul server host.

```sh
docker build --target mcp -t arenaboostx-mcp:local .
docker run --rm -i --read-only --network none --cap-drop ALL \
  --security-opt no-new-privileges --cpus=0.25 --memory=128m \
  --mount type=bind,src=/srv/abx-snapshots/2026-12-03T1800Z,dst=/snapshot,readonly \
  --mount type=bind,src=/etc/abx-mcp/founder.local.json,dst=/founder.json,readonly \
  arenaboostx-mcp:local -snapshot /snapshot -config /founder.json
```

## Accesso SSH del founder

L'uso remoto può avviare il binario Go direttamente sull'host, sotto un account dedicato senza accesso in scrittura alle copie e alla configurazione. Preparare una chiave SSH separata per il founder. Nel file `authorized_keys` dell'account remoto inserire la sola chiave dedicata con `restrict` e comando forzato. Il comando usa percorsi fissi e non legge `SSH_ORIGINAL_COMMAND`.

```text
restrict,command="/opt/abx-mcp/abx-mcp -snapshot /srv/abx-snapshots/2026-12-03T1800Z -config /etc/abx-mcp/founder.local.json" ssh-ed25519 CHIAVE_PUBBLICA_FOUNDER
```

Usare il formato e il proprietario normalmente richiesti da OpenSSH per `authorized_keys`. Il processo remoto deve poter leggere solo la configurazione e gli snapshot necessari al servizio. Lasciare stdout privo di banner o messaggi del launcher. Registrare e verificare la host key usando il canale amministrativo. Per eseguire il container tramite un comando forzato, usare un launcher fisso gestito dall'host con parametri e mount immutabili. Evitare di assegnare all'account SSH il gruppo `docker`.

Nel file SSH del dispositivo del founder configurare un alias simile al seguente. Sostituire host e percorso chiave con quelli autorizzati.

```sshconfig
Host arenaboostx-mcp
    HostName host-privato.example
    User abx-mcp
    IdentityFile ~/.ssh/abx_mcp
    IdentitiesOnly yes
    BatchMode yes
    StrictHostKeyChecking yes
    RequestTTY no
```

### Claude Code e Codex

Eseguire i comandi sul dispositivo che lancia i subprocess MCP e possiede l'accesso SSH. Le configurazioni sono a livello utente.

```sh
claude mcp add --scope user --transport stdio arenaboostx -- ssh -T arenaboostx-mcp
claude mcp list

codex mcp add arenaboostx -- ssh -T arenaboostx-mcp
codex mcp list
```

Avviare una sessione e chiedere una chiamata a `list_organizations`. Verificare che restituisca solo le società abilitate e `data_source: snapshot`. Per revocare l'accesso rimuovere la chiave pubblica dal server e chiudere le sessioni attive. I client AI possono usare i risultati come contesto del modello e conservarli secondo la configurazione dell'account. [Claude Code MCP](https://code.claude.com/docs/en/mcp) · [Codex MCP](https://developers.openai.com/codex/mcp)

## Level 1.5a · Mobile Pilot

La prova con i Custom Connectors di Claude usa un servizio HTTP separato e uno snapshot sintetico. [Runbook del pilot, test e verifica su iPhone](deploy/mobile-pilot/README.md)

## Snapshot giornaliero per Mobile Access

Il publisher separato prepara una copia minimizzata ogni giorno alle 23:00. [Installazione, perimetro e verifica](deploy/nightly-snapshot/README.md)

## Mobile Access con Auth0

Il servizio dedicato espone gli snapshot giornalieri al solo account founder autorizzato. [Configurazione e verifica Auth0](deploy/mobile-access/README.md)

## Contratti della Fase 1

| Tool | Input | Dati restituiti |
| --- | --- | --- |
| `list_organizations` | `active?`, `sport?` (`Calcio`, `Pallacanestro`, `Pallavolo`), `page?` | Dati strutturali ammessi, stato bar e indicatore di arena assegnata. |
| `list_events` | `org_id`, `periodo`, `status?` (`active`, `concluded`, `upcoming`, `other`), `page?` | Calendario Live per società, squadre, inizio e stato da snapshot. |
| `get_event_status` | `org_id`, `event_id` | Fase, apertura del voto, flag configurati e schede pubblicabili. |
| `get_organization_overview` | `org_id`, `periodo?` | Eventi totali, attivati, conclusi, con fonti di monitoraggio osservate, ultimo evento con attività e schede pubblicabili. |
| `get_event_voting_summary` | `org_id`, `event_id`, `group_by?` (`none`, `team`) | Schede salvate ed eventuale ripartizione tra le due squadre iscritte. |
| `get_report_snapshot` | `org_id`, `event_id`, `profile?` (`executive`, `marketing`, `sponsor`, `analytics`), `selector?` (`latest_approved`) | Data di approvazione, versione del report originale e KPI numerici autorizzati. Senza profilo seleziona l'ultima approvazione a livello evento, anche dal generatore originale. |

`periodo` è `{ "from": "YYYY-MM-DD", "to": "YYYY-MM-DD" }` in `Europe/Rome`, con inizio incluso, fine esclusa e massimo 90 giorni. Senza periodo, l'overview usa 90 giorni di calendario fino al giorno della fonte, se noto, oppure fino al giorno della copia. Gli stati derivati dalla data usano lo stesso riferimento. L'ordinamento dei match riprende il modello dello storico applicativo e interpreta come UTC le date prive di fuso. `page` è `{ "limit": 20, "cursor": "..." }`, con limite massimo 50. Il cursore lega offset, snapshot e filtri. `arenaboostx://docs/data-dictionary` e `brief_matchday` offrono un riferimento e un prompt statico.

Ogni risposta tool riporta `schema_version`, `sqlite_schema_version`, `metric_definition_version`, `data_source`, fonti disponibili nello schema (`sources`), `read_at`, `data_as_of` (timestamp della sorgente o `null`), `captured_from`, `captured_through`, `scope` e `coverage`. Errori di invocazione gestiti dai tool includono gli stessi metadati e un codice staccato dai dettagli interni. `missing`, `not_measurable` e `suppressed` preservano i valori indisponibili come `null`. Il conteggio esatto delle schede usa la definizione di `GetEventVoteCount`. Il rollup considera gli eventi **di proprietà** della società. L'attivazione riprende le evidenze di `crmEvents` presenti nello snapshot. [Conteggio voto](../wcmvpvs-back/service/database/database.go#L3074) · [CRM performance](../wcmvpvs-back/service/api/crm_performance.go#L68)

Il totale pubblicabile comprende zeri osservati e almeno 10 schede per match positivo. Il rollup si basa sui soli match pubblicabili. La ripartizione richiede copertura piena e almeno 10 schede in ciascuna squadra. Il report approvato viene proiettato al momento della lettura, con allowlist di conteggi di soggetti distinti e di rapporti che hanno almeno 10 soggetti nel numeratore e nel complemento. La proiezione esclude override manuali, testi, note, dati di identità e dati relativi a un singolo sponsor. I valori pubblicabili sono quelli approvati. Lo schema prevede le versioni report 1 e 3, con scansione fino a 200 revisioni e limite di 2 MiB per payload. Eventi o schema legacy possono offrire solo un sottoinsieme dei campi. Un ID inesistente o fuori perimetro restituisce lo stesso `not_found`.

## Level 2A · Analytics

Il publisher notturno aggiunge fatti per gare concluse, schede MVP, conversione dei QR gestiti e permanenza legacy. Pubblica anche un indice di copertura delle approvazioni. Le formule e le condizioni di rilascio sono versionate.

Il registro Level 2A.1 aggiunge votanti con attribuzione diretta verificata, registrazioni matchday, aperture e arrivi dei QR gestiti e tempo medio delle sessioni attive misurate. Il dizionario MCP indica i codici della generazione attiva; si può omettere `metric_codes` nella serie per usare tutte le definizioni disponibili. Le pagine evento possono essere più brevi con più metriche. Il conteggio dei votanti con attribuzione diretta resta per singola gara. `get_report_coverage` distingue ora stati dei report e copertura dei fatti materializzati.

Il registro `abx-analytics-2a.3` aggiunge impression sponsor misurate, avvii di gioco osservati e ore attive misurate. Per il report usa `sponsor.measured_impressions`, `gaming.observed_game_starts` e `engagement.measured_active_hours`. I tool restano gli stessi. Il reader aggiornato legge anche le generazioni `2a.1` e `2a.2`. Per ottenere i dati aziendali serve ripubblicare uno snapshot con il producer aggiornato e collegarlo al reader già compatibile. Le fonti storiche possono restituire celle mancanti, parziali o soppresse. [Registro delle metriche](../ABX_METRIC_REGISTRY.md)

| Tool | Input | Dati restituiti |
| --- | --- | --- |
| `get_report_coverage` | `org_id`, `periodo`, `profiles?`, `page?` | Conteggio eventi Live eleggibili, pagina con stato per profilo, versione del report e numero di metriche pubblicabili. |
| `get_matchday_kpis` | `org_id`, `event_id`, `sections?`, `metric_codes?`, `compare?` | Fatti materializzati, definizioni, denominatori pubblicabili e confronto opzionale con la gara precedente nella stagione. |
| `get_metric_series` | `org_id`, `periodo`, `metric_codes`, `grain` (event/month), `event_scope?` (concluded), `page?` solo per event | Serie e coorti osservate/escluse/soppresse, con rapporti pesati. |

I risultati riportano `snapshot_profile`, `snapshot_generation_id`, gli eventuali `analytics_schema_version`, `analytics_metric_definition_version` e la finestra di acquisizione a monte. Con uno snapshot precedente funzionano i tool Level 1 e i nuovi tool dichiarano `analytics_snapshot_required`. Per aggiornare Mobile Access occorre consegnare prima una generazione tipizzata e verificata. I backup integrali e i file senza profilo sono rifiutati da HTTP.

[Contratti Level 2A](../ABX_MCP_LEVEL_2A_IMPLEMENTATION.md) · [Registro metriche](../ABX_METRIC_REGISTRY.md) · [Snapshot Analytics v2](../ABX_ANALYTICS_SNAPSHOT_SPEC.md) · [Test](../ABX_MCP_LEVEL_2A_TEST_RESULTS.md)

## Estensione del catalogo

`internal/snapshot` gestisce il formato e il lettore, `internal/founder` contiene scope, DTO, query, registry e registrazione MCP. Aggiungere i nuovi tool tramite `register` con schema input esplicito, proiezione di uscita dedicata e fonti necessarie. Le sorgenti aggiuntive per i fatti vanno autorizzate nel publisher, con test di parità e privacy. Il reader usa le tabelle Analytics già materializzate. Publisher e runtime restano separati dal bootstrap del backend.
