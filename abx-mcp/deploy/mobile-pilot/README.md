# ArenaBoostX · Level 1.5a Mobile Pilot

Il pilot espone il catalogo condiviso, compresi i tre tool Level 2A, via MCP Streamable HTTP. L’immagine materializza Analytics v2 esclusivamente dalla fixture sintetica incorporata. Il lettore verifica il profilo sintetico e il relativo schema. Il pilot usa un account Claude individuale e una chiave Bearer temporanea. Le connessioni arrivano dall'infrastruttura Anthropic su HTTPS 443 anche quando l'utente usa Claude su iPhone. La procedura richiede un deploy autorizzato su un host Linux sempre acceso. [Custom Connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) · [Autenticazione Claude](https://claude.com/docs/connectors/building/authentication)

## Decisioni e limiti

- Il target Docker `mobile-pilot` usa il binario `abx-mobile-pilot`. Il percorso di servizio è fisso e lo snapshot viene creato dalla sola fixture SQL incorporata in fase di build. Il profilo Compose monta soltanto socket e credenziale. Catalogo, proiezioni, query, filtro founder, timeout tool di 2 secondi, limite argomenti di 4 KiB e limite risultato di 60 KiB vengono da `founder.NewServer`. Il binario stdio e la versione SDK Go fissata a `v1.9.0` sono quelli del Level 1. Usare argomenti JSON interi nella prova. La release `v1.9.1` documenta una correzione per rappresentazioni intere quali `3.0` e `1e2`. [Handler HTTP Go](https://pkg.go.dev/github.com/modelcontextprotocol/go-sdk@v1.9.0/mcp#StreamableHTTPOptions) · [Release 1.9.1](https://github.com/modelcontextprotocol/go-sdk/releases/tag/v1.9.1)
- L'handler SDK è stateless e usa risposte JSON per le chiamate dei tool. Con Bearer valido `GET` e `DELETE` ricevono `405`. Il servizio controlla host, path, assenza di query e `Origin` se presente. Consente `Origin` solo per il sito HTTPS del pilot. Vale lo stesso catalogo di risorse e prompt statici di stdio.
- Il socket è l'unico listener del processo. Il container usa UID/GID `65532:65532`, root filesystem read-only, `network_mode: none`, capability rimosse e `no-new-privileges`. Solo l'istanza Caddy riceve i due mount aggiuntivi, in sola lettura. Il suo virtual host usa TLS dedicato e un upstream Unix. Caddy, kernel e risorse della macchina restano condivisi. Il socket presuppone che Caddy possa accedervi come root o tramite GID del socket.
- La chiave ha 256 bit casuali. Il servizio usa il digest SHA-256 e la scadenza UTC da un file sostituibile, letti per richiesta. La rimozione revoca le nuove richieste. Una chiamata già ammessa può completarsi. Un arresto ordinato può lasciarla completare durante il drain. Chi possiede la chiave può usarla fino a revoca o scadenza. Un Custom Connector Team/Enterprise con credenziale statica la condivide tra i membri che possono usare il connettore. Usare l'account individuale del founder.
- Due token bucket condivisi in memoria limitano l'ingresso a 2 richieste/s con burst 24 e il founder a 1 richiesta/s con burst 12. Il throttling restituisce `429` con `Retry-After: 1`. Sono ammessi al massimo 4 POST in lavorazione (poi `503` con retry), 32 connessioni Unix e una query dati alla volta. Un flood può consumare il budget globale e interrompere temporaneamente l'accesso legittimo. Nei test o in caso di `429`, rallentare le chiamate e riprovare.
- Il limite nominale degli header Go è 8 KiB. Il body è limitato a 16 KiB, anche in chunked. Il content encoding è rifiutato. Budget Go di 2 s per header, 4 s per lettura, 5 s per context della richiesta, 8 s per scrittura e 15 s per idle. I tool mantengono il proprio deadline di 2 s, anche per versioni MCP in cui il client disconnect non cancella immediatamente il tool. Caddy ha 1 s per il dial e 6 s per gli header dell'upstream.
- L'audit HTTP contiene timestamp, esito di ammissione e durata. L'audit tool aggiunge nome fisso, esito e durata. Gli eventi di sovraccarico sono campionati. Caddy non abilita l'access log sul virtual host del pilot, risponde con un errore generico se l'upstream cade e respinge le query prima dell'upstream. Non abilitare debug, access logging globale sul pilot o log di payload. Il driver Docker `local` limita il log del pilot a tre file da 2 MiB.
- Vincoli iniziali del container: 128 MiB, 0,25 vCPU, 64 PID, `GOMAXPROCS=1` e `GOMEMLIMIT=96MiB`. Il limite Go è un obiettivo per heap e runtime, quello Docker è il limite del container.

## Preparazione dopo autorizzazione al deploy

I comandi seguenti partono dalla root del repository **sull'host Linux di Caddy** e assumono Docker Compose v2 e Docker rootful senza user namespace remapping. In un ambiente rootless o con remap, verificare gli UID/GID mappati dei due container e l'accesso al socket e al file credenziale prima di pubblicare l'hostname.

1. Riservare `mcp-pilot.wearingcash.it` o un hostname equivalente per il pilot. Creare il record DNS verso Caddy e verificare la disponibilità di HTTPS pubblico sulla porta 443 e del certificato. Usare il nome esatto anche nei comandi e in Claude. Il sito ha una route HTTP che restituisce `404`. Il controllo del certificato resta a Caddy.
2. Impostare le directory e costruire l'immagine.

   ```bash
   export ABX_MOBILE_PILOT_HOST=mcp-pilot.wearingcash.it
   export ABX_MOBILE_PILOT_ROOT=/srv/abx-mobile-pilot
   pilot() { docker compose -f abx-mcp/deploy/mobile-pilot/compose.yaml "$@"; }
   edge() { docker compose -f docker-compose.yml -f abx-mcp/deploy/mobile-pilot/caddy.override.yaml "$@"; }

   sudo install -d -o root -g root -m 0755 "$ABX_MOBILE_PILOT_ROOT" "$ABX_MOBILE_PILOT_ROOT/routes"
   sudo install -d -o 65532 -g 65532 -m 0750 "$ABX_MOBILE_PILOT_ROOT/socket"
   sudo install -d -o root -g 65532 -m 0750 "$ABX_MOBILE_PILOT_ROOT/credentials"

   docker info --format 'Cgroup driver: {{.CgroupDriver}}'
   pilot config --quiet
   edge config --quiet
   pilot build
   ```

   Usare un daemon che applica le quote cgroup. Un daemon configurato con driver `none` non garantisce i limiti CPU e RAM del Compose.

3. Generare o ruotare il Bearer. Il file sul server contiene solo digest e data di scadenza. Eseguire i comandi in una sessione privata, con tracing disattivato. Copiare la chiave mostrata direttamente in un gestore di segreti o nel campo API key di Claude.

   ```bash
   set +x
   issue_pilot_key() (
     set -e
     key=$(openssl rand -hex 32)
     digest=$(printf %s "$key" | sha256sum | cut -d ' ' -f1)
     expires=$(date -u -d '+24 hours' +%Y-%m-%dT%H:%M:%SZ)
     tmp=$(sudo mktemp "$ABX_MOBILE_PILOT_ROOT/credentials/.bearer.XXXXXX")
     trap 'sudo rm -f -- "$tmp"' EXIT
     printf '%s %s\n' "$digest" "$expires" | sudo tee "$tmp" >/dev/null
     sudo chown root:65532 "$tmp"
     sudo chmod 0640 "$tmp"
     sudo mv -fT "$tmp" "$ABX_MOBILE_PILOT_ROOT/credentials/bearer"
     printf 'Chiave da copiare in Claude: %s\nScade: %s\n' "$key" "$expires"
   )
   issue_pilot_key
   ```

4. Avviare il pilot e abilitare il sito. Il primo `up` di Caddy con l'override ricrea **solo Caddy** per aggiungere i mount. Prevedere una breve interruzione del reverse proxy esistente. `--no-deps` evita la ricreazione del backend e del frontend. Montare il Caddyfile aggiornato con l'import opzionale. L'override deve rimanere nei comandi che ricreano Caddy durante il pilot.

   ```bash
   pilot up -d --no-deps pilot
   for attempt in 1 2 3 4 5; do
     sudo test -S "$ABX_MOBILE_PILOT_ROOT/socket/mcp.sock" && break
     sleep 1
   done
   sudo test -S "$ABX_MOBILE_PILOT_ROOT/socket/mcp.sock" || exit 1
   sudo install -o root -g root -m 0644 abx-mcp/deploy/mobile-pilot/pilot.caddy \
     "$ABX_MOBILE_PILOT_ROOT/routes/pilot.caddy"
   edge up -d --no-deps caddy

   curl -sS -D - -o /dev/null "https://$ABX_MOBILE_PILOT_HOST/mcp"
   curl -sS -o /dev/null -w '%{http_code}\n' "https://$ABX_MOBILE_PILOT_HOST/"
   ```

   Attesi `401` con `WWW-Authenticate: Bearer` su `/mcp`, e `404` su `/`. Usare `pilot logs --tail 30 pilot` per l'audit. Un `502` indica che Caddy non raggiunge il socket. Controllare UID/GID, permessi, mount e stato del processo. In caso di chiusura forzata il socket può restare su disco. Fermare il pilot, verificare che il PID sia terminato e rimuovere **solo** `$ABX_MOBILE_PILOT_ROOT/socket/mcp.sock` se è ancora un socket, poi avviare il servizio. La normale chiusura su SIGTERM rimuove il socket automaticamente.
5. Se l'host ha un filtro di ingresso, consentire su 443 gli IP **outbound** pubblicati da Anthropic per raggiungere il sito MCP. Verificare che un eventuale filtro specifico dell'hostname sia compatibile con ACME e con i domini pubblici già serviti da Caddy. La configurazione del pilot non applica un filtro IP. [Riferimento IP Anthropic](https://platform.claude.com/docs/en/api/ip-addresses#outbound-ip-addresses)

## Configurazione Claude.ai e verifica su iPhone

1. Accedere su [Claude.ai](https://claude.ai/customize/connectors) con l'account **individuale** del founder. Aprire **Customize → Connectors → + Add → Add custom connector**.
2. Inserire `https://mcp-pilot.wearingcash.it/mcp` (o il nome scelto), premere **Continue** e assegnare il nome **ArenaBoostX Mobile Pilot**.
3. In **Sign-in method** selezionare **API key**. In **Send as** scegliere **Authorization: Bearer**. Incollare soltanto la chiave esadecimale di 64 caratteri. Claude aggiunge il prefisso `Bearer`. Premere **Add**. Se una chiave è scaduta o è stata ruotata, rimuovere e ricreare il connettore con la nuova chiave se l'interfaccia non consente di aggiornare la configurazione.
4. Spegnere Windows. Aprire l'app Claude su iPhone con lo **stesso account**, preferibilmente su rete cellulare. In una nuova chat toccare **+ → Connectors**, abilitare **ArenaBoostX Mobile Pilot** e approvare le chiamate se richiesto. Se il connettore non compare, verificare che sia presente su Claude.ai per lo stesso account e riaprire l'app.
5. Incollare il prompt sottostante. Nella conversazione espandere le attività degli strumenti per verificare le invocazioni. Sul server l'audit deve mostrare i sei nomi tool. Una risposta testuale di Claude da sola non è una prova di invocazione.

   > Usa il connettore ArenaBoostX Mobile Pilot. Esegui in sequenza questi sei tool, con gli argomenti indicati, e riporta per ciascuno data_source e il dato principale della risposta. Chiama list_organizations con {}. Chiama list_events con org_id 1 e periodo dal 2025-03-01 al 2025-04-01. Chiama get_event_status con org_id 1 ed event_id 101. Chiama get_organization_overview con org_id 1. Chiama get_event_voting_summary con org_id 1, event_id 101 e group_by team. Chiama get_report_snapshot con org_id 1, event_id 101 e profile executive. Usa i valori restituiti dagli strumenti.

   Attesi `data_source: snapshot` per tutti, `Club Sintetico Pilot`, eventi 101 e 102, evento 101 concluso, 24 schede pubblicabili, ripartizione 12 + 12 e KPI `visitors = 37`. La singola scheda dell'evento 102 è soppressa. Una richiesta per `org_id: 2, event_id: 201` restituisce `not_found`. Il periodo usa il formato richiesto dai tool `{"from":"2025-03-01","to":"2025-04-01"}`.

6. Eseguire una prova di revoca. Rimuovere il file `bearer` come indicato sotto. Da una **nuova chat** invocare di nuovo `list_organizations`. Atteso rifiuto `401` e audit `unauthorized`. Una chat precedente può conservare i risultati sintetici già ricevuti.

## Rollback indipendente

```bash
sudo rm -f -- "$ABX_MOBILE_PILOT_ROOT/credentials/bearer"
sudo rm -f -- "$ABX_MOBILE_PILOT_ROOT/routes/pilot.caddy"
edge exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
edge exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
pilot stop pilot
```

Controllare che il connettore fallisca e rimuoverlo da Claude. Rimuovere il record DNS quando termina il pilot. Il rollback richiede un reload di Caddy e lo stop del solo pilot. Se si vogliono rimuovere anche i mount opzionali, pianificare una ricreazione del solo Caddy con `docker compose -f docker-compose.yml up -d --no-deps caddy`. Il backend e i suoi volumi non entrano nella procedura.

## Aggiornamento dello snapshot e alternativa ad aggregati

Il processo tiene aperta una connessione SQLite con `immutable=1`. SQLite presume che il file non cambi e può conservare pagine e statement in cache. Un overwrite del file, un rename sullo stesso percorso o lo switch di un symlink **non** costituiscono un aggiornamento valido. Alcune connessioni potrebbero continuare a leggere l'inode precedente, mentre le nuove potrebbero leggere una versione diversa da quella verificata all'avvio.

Per questo pilot l'unità di pubblicazione è **l'immagine**. Cambiare la fixture sintetica in sorgente. Costruire e identificare l'immagine con un tag di versione o digest. La build genera un nuovo SQLite, verifica il backup e pubblica il manifest per ultimo. Verificare catalogo, risultati e checksum sulla nuova immagine. Conservare il riferimento all'immagine precedente per il rollback. Fermare l'istanza e ricrearla con la nuova immagine mantenendo la directory del socket. Il processo apre e verifica il nuovo snapshot, con un nuovo pool. Durante il cambio può esserci un breve `502`. Riavviare la scansione paginata quando cambia lo snapshot, perché il Level 1 lega il cursore al checksum. Per il rollback di uno snapshot, ripartire dall'immagine precedente con lo stesso ciclo. Il timestamp `data_as_of` della fixture indica il riferimento sintetico. Le date `captured_from` e `captured_through` indicano la materializzazione durante la build e possono precedere il deploy se Docker riusa l'immagine.

Per questo pilot le 24 schede sintetiche permettono il riuso integrale delle query e sono verificabili a mano. Per un futuro snapshot derivato, **aggregati materializzati** per evento e squadra eviterebbero di replicare una riga per scheda e di conservare identificativi, anche sostitutivi, a livello di giocatore. La soluzione richiederebbe un reader specifico o una revisione delle query dietro gli stessi contratti MCP, perché il reader corrente calcola conteggi con `COUNT`, `EXISTS` e join. Un modello aggregato dovrebbe preservare conteggio totale, conteggi attribuibili alle due squadre, quota non attribuibile, evidenze per fonte, presenza e assenza di copertura, selezione per profilo e ordine delle approvazioni. Deve distinguere uno zero osservato da un valore mancante e riprodurre le soppressioni al confine di 10, anche in finestre sovrapposte e tra snapshot. Verificare la parità per ciascun tool su fixture moderne e legacy prima di scegliere questa strada. Il pilot non introduce un secondo reader.

## Test e risultati

Verifiche locali su Linux amd64 con Go 1.26.11, SDK Go MCP 1.9.0, Docker 29.9.2 e Caddy 2.8.4. Caddy di test era limitato a loopback e usava una CA locale verificata dal client.

| Verifica | Risultato |
| --- | --- |
| `CGO_ENABLED=0 go test -mod=readonly -count=1 ./...` | Superato. Copre controlli Level 1 già esistenti, chiave assente, errata, duplicata, scaduta, file corrotto, rotazione e revoca. Verifica anche host, path, Origin, encoding, limite body con lunghezza dichiarata e chunked, deadline della richiesta, rate limiting e saturazione della concorrenza. |
| `CGO_ENABLED=1 go test -mod=readonly -race -count=1 ./...` e `go vet ./...` | Superati. Il test di concorrenza ammette quattro richieste contemporanee e verifica `503` per la quinta. |
| MCP e regressione stdio | Negoziazione `2025-11-25` via socket Unix. Catalogo esatto di sei tool, chiamate riuscite, isolamento tra società e soppressione dei conteggi. Un test separato ha confrontato il binario stdio avviato come subprocess con le risposte HTTP via Caddy. Catalogo e risultati strutturati dei sei tool identici, escluse le tre date dipendenti dal momento di cattura e lettura. Stdout del subprocess conteneva soltanto i messaggi MCP attesi. |
| Container e rete | Avvio con il Compose del pilot e un tag di immagine di test. Verificati UID/GID del container `65532:65532`, rootfs read-only, `CapEff=0`, `NoNewPrivs=1`, rete `none` con solo loopback, nessuna porta pubblicata, mount credenziali read-only e mount socket scrivibile. Il socket era `0660` e Caddy lo raggiungeva dal proprio mount read-only. Nessun mount o servizio ArenaBoostX di produzione era presente. |
| Caddy e rollback | `docker compose config --quiet` per i due profili e `caddy validate` superati. Senza snippet, il JSON adattato di Caddy coincideva con quello del Caddyfile originale. Nel test HTTPS erano attesi e sono arrivati `401`, `403`, `404`, `405`, `429` e `502` nelle rispettive condizioni. Verificati il rifiuto dopo rimozione della chiave, la rimozione del socket con SIGTERM e il ritiro dell'endpoint dopo reload di Caddy senza la route. Chiave e marker sintetici aggiunti alla query e allo User-Agent erano assenti dai log del pilot e di Caddy nei casi provati. |
| Build dell'immagine | Compilazione Go e generazione fixture superate. La build Docker a più stadi si è fermata sulla copia dello strato della toolchain per spazio insufficiente nel daemon Cloud. Il target runtime originale `mobile-pilot` è stato costruito fornendo via `--build-context mobile-pilot-build=docker-image://…` uno stage locale con il binario compilato e lo snapshot generato dalla stessa ricetta. I test runtime usano quell'immagine. |

### Consumo misurato

Una misura a riposo e una misura con 36 chiamate riuscite in rotazione sui sei tool, distanziate di 1,05 s, su una connessione HTTPS persistente. Il client passa per Caddy e il socket Unix. RSS dal processo MCP Linux e CPU dal tempo schedulato dei suoi thread. La latenza include il proxy locale. Il daemon Cloud rootless era privo di controller cgroup, quindi le misure sono del processo e non verificano l'applicazione delle quote Docker.

| Scenario | RSS processo | CPU cumulata | Latenza HTTPS locale |
| --- | ---: | ---: | ---: |
| Riposo, 10,01 s | 14,81 MiB | 0,39 ms | — |
| 36 chiamate, 36,80 s | 14,81–17,32 MiB | 66,86 ms, circa 0,18% di un core nel periodo | Mediana 44,52 ms · p95 50,77 ms · max 52,31 ms |

Queste misure valgono per la fixture piccola e il carico provato. Restano da verificare su un host autorizzato la build Docker completa, le quote cgroup effettive, il DNS e TLS pubblici, e la prova da Claude.ai e iOS con Windows spento.
