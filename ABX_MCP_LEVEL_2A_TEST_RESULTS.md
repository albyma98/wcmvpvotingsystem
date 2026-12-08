# ArenaBoostX MCP · Prove e misure Level 2A

Base del confronto `eec241d5900210ed3e98480d2553aa6cf58a285f`. I test e le misure usano fixture locali sintetiche. Nessuno snapshot aziendale è stato aperto. L’analisi di copertura distingue i dati costruiti nelle fixture da quelli ancora da verificare su un derivato autorizzato.

## Convalida

La suite Go ha superato **20 test principali su Ubuntu WSL con Go 1.26.0**, inclusi pubblicazione, hot reload, fallback e socket Unix. Il sottotest di parità dei tre tool è stato eseguito separatamente con il percorso esplicito del binario stdio e ha superato il confronto con Streamable HTTP sulla stessa generazione sintetica. Su Windows con Go 1.26.11 la suite ha superato i **16 test principali applicabili**, con i quattro test Linux saltati. `go vet -mod=readonly ./...` e `go mod verify` sono riusciti su WSL. La sintassi Bash del delivery è valida sul blob Git LF. Il checkout Windows con CRLF non è utilizzabile direttamente come script Linux e non è stato modificato.

| Area | Caso verificato o prova predisposta |
|---|---|
| Core e compatibilità | I test originali coprono sei tool, dizionario, prompt, scope, proiezioni, input e scritture rifiutate. I test ora richiedono un catalogo di nove tool. Sul legacy lo stdio mantiene MCP Level 1 e dichiara gli Analytics indisponibili. |
| Quattro metriche e tre tool | Fixture di gara conclusa, voti, QR e permanenze. Valori confrontati con le query/formule del backend su stessi perimetri. Test di paginazione del catalogo esistente, profili e versione incompatibile di report, confronto con precedente, open scope e codici sconosciuti. |
| Numeratori, denominatori e privacy | QR pesato per aperture con denominatore e complemento, permanenza pesata per numero di osservazioni, schede zero contro fonte assente, aggregazione invalida, eventi mancanti e coorti soppresse. Nessuna cifra o componente nel bucket che contiene una gara soppressa. La fixture verifica che ripetere una sola chiave browser non raggiunga la soglia. |
| Schema e confini | Verifica dello snapshot derivato a livello file, rifiuto HTTP dei profili incompatibili e delle versioni legacy. Test con profilo dichiarato ma tabella/colonna inattesa, colonna generata o vista. Impronta di generazione e conservazione della sorgente verificati sulle fixture. |
| Publisher, fallback e authorizer | Online Backup con WAL committato, integrità, isolamento, due pubblicazioni e conservazione della versione valida al fallimento. Fallback in caso di refresh illeggibile. Nessun aggiornamento dello snapshot in-place. |
| Trasporti, Auth0 e limiti | Suite con socket Unix, JWT e discovery sintetici, controlli delle richieste, rate, concorrenza, timeout e banda di risposta. Il sottotest di parità usa un binario stdio separato e Mobile Access su socket locale, la stessa generazione, e confronta le risposte strutturate dei tre tool al netto di `read_at`. |

[Test Level 2A](abx-mcp/internal/founder/analytics_test.go) · [Test core e budget](abx-mcp/internal/founder/server_test.go) · [Test publisher](abx-mcp/cmd/abx-nightly-snapshot/main_test.go) · [Test Access](abx-mcp/internal/mobileaccess/access_test.go) · [Test Pilot](abx-mcp/internal/mobilepilot/http_test.go)

Per ripetere la suite in Linux da `abx-mcp`, compilare il binario stdio usato dal sottotest di parità e passarlo alla suite. Senza il percorso del binario, quel solo sottotest segnala skip. I test del publisher e del socket Unix hanno esclusioni esplicite su Windows.

```bash
abx_stdio=$(mktemp)
trap 'rm -f -- "$abx_stdio"' EXIT
CGO_ENABLED=0 go build -mod=readonly -o "$abx_stdio" ./cmd/abx-mcp
CGO_ENABLED=0 ABX_STDIO_TEST_BINARY="$abx_stdio" go test -mod=readonly -count=1 -timeout 120s -v ./...
CGO_ENABLED=0 go vet -mod=readonly ./...
go mod verify
```

### Copertura osservata sulle fixture

- La fixture moderna ha due gare concluse comparabili a marzo per il test numerico e una gara ad aprile con soglie non raggiunte. Si verificano QR 10/20 e 30/40, combinati come 40/60, e permanenze medie da 30 e 60 secondi con pesi 10 e 20, combinate come 50 secondi. Il bucket di aprile resta soppresso per le tre metriche sensibili anche se la coorte ha una gara conclusa.
- La fixture legacy verifica il caso `votes` presente con zero righe e sorgenti QR/permanenza assenti. Il conteggio schede è zero, i due tassi o medie sono mancanti. Una versione report corretta manualmente nella fixture moderna esclude la rispettiva cella dalla proiezione. La fonte manuale `qr_scans` resta fuori dal perimetro del ramo gestito.
- La fixture benchmark ha 74 gare eleggibili a marzo, incluse 72 generate, 296 fatti e 370 righe di indice per i cinque selettori. QR e permanenza hanno osservazioni per 73 gare e nessuna per la gara residua. Il voto contiene una gara con conteggio soppresso. I report di prova includono 19 approvazioni executive con metriche pubblicabili. Queste proporzioni valgono esclusivamente per la fixture.

## Benchmark locale

Ubuntu WSL, Go 1.26.0 Linux amd64, `CGO_ENABLED=0`, `GOMAXPROCS=4`. Due binari per ogni versione, costruiti dalla baseline Git o dalla working tree su fonte sintetica identica in directory temporanee. Ogni producer è stato eseguito una volta e misurato con `/usr/bin/time`. I reader stdio hanno gestito richieste sequenziali, 10 di riscaldamento e 100 misurate per tool. RSS del reader è la lettura `VmRSS` a fine serie. CPU del processo misurata per tutta la serie con `/proc`, e il totale dipende dal numero e tipo di richieste. Questi tempi sono osservazioni di sviluppo su una singola fixture, senza traffico Lightsail o controllo di carico concorrente.

| Publisher | Wall | CPU user+sys | RSS max | SQLite | Manifest |
|---|---:|---:|---:|---:|---:|
| Level 1 | 0,36 s | 0,29 s | 24.432 KiB | 720.896 B | 239 B |
| Level 2A | 0,49 s | 0,45 s | 26.840 KiB | 770.048 B | 361 B |

Il derivato SQLite Level 2A è cresciuto di 48 KiB (+6,8%) nella fixture. Il reader Level 1 ha usato 0,31 s di CPU per 220 chiamate e 19.932 KiB RSS finale. Level 2A ha usato 2,75 s per 550 chiamate e 18.924 KiB RSS finale. I mix di lavoro sono diversi.

| Tool | Level 1 p50 / p95 | Level 2A p50 / p95 |
|---|---:|---:|
| `get_event_voting_summary` | 1,191 / 1,749 ms | 1,833 / 9,271 ms |
| `get_report_snapshot` | 1,190 / 1,587 ms | 1,559 / 2,408 ms |
| `get_matchday_kpis` | — | 2,519 / 6,453 ms |
| `get_report_coverage` | — | 5,826 / 13,946 ms |
| `get_metric_series` mensile | — | 6,093 / 14,636 ms |

La p95 osservata dei tool core è più alta nella run Level 2A. Una sola coppia di run su un host di sviluppo non isola l’effetto dell’envelope dall’effetto dell’host. La serie mensile ha letto un mese e tre metriche; l’indice report ha usato la prima pagina predefinita. Il piano SQLite sulla fixture ha dato `SEARCH ... USING PRIMARY KEY (org_id=? AND event_id=?)` per fatti e copertura. La selezione di periodo usa l’indice per società e `julianday` per filtrare e ordinare. Il costo cresce con gli eventi del club, entro i limiti di pagina e il massimo mensile; nessun parsing ripetuto delle approvazioni nel runtime Level 2A.

Restano da misurare su copia rappresentativa la durata del backup con WAL vero, le latenze su dataset più grandi, il consumo della delivery e il comportamento durante matchday e ripartenza del timer. Lo stato end-to-end di Claude Mobile, timer e revoca in produzione resta fuori da queste prove.
