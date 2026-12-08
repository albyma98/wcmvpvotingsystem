# ArenaBoostX MCP · Prove Level 2A.1

Base Git `eec241d5900210ed3e98480d2553aa6cf58a285f`, con il Level 2A locale conservato. Le verifiche usano database sintetici. Il popolamento aziendale, la configurazione OAuth reale, i job Lightsail e il deployment in esercizio restano da attestare.

## Evidenze di parità

Su Ubuntu WSL con Go 1.26.0 sono passati tutti i **23 test principali**, compresi il sottotest di parità dei tre tool via HTTP/stdio sulla stessa generazione, OAuth con JWT sintetici, Pilot, isolamento, assenza di scritture sulla sorgente, publisher e hot reload/fallback. La prova della pagina con nove metriche è stata rieseguita dopo aver corretto la serializzazione del filtro opzionale `metric_codes`.

Su WSL sono passati anche `go vet -mod=readonly ./...` e `go mod verify`. Su Windows con Go 1.26.11 sono passati tutti e tre i test mirati `TestExpansion`.

| Area | Caso e valore atteso indipendente |
|---|---|
| Votanti Matchday, ramo diretto | 24 schede per 24 profili verificati, con browser condiviso. Attesi 24 votanti, dato che il profilo diretto ha priorità sul legame browser. Una scheda guest rende il fatto non disponibile per quel match. Un duplicato in un altro match fa scendere il complemento a una scheda e sopprime il conteggio dei votanti. Zero confermato per una gara senza voti e con accesso alla fonte. I profili ricompaiono in altre gare e l’aggregazione mensile per persone distinte è rifiutata. |
| Registrazioni Matchday | 12 profili univoci non pendenti, con righe pendenti e fuori società escluse. Una sola registrazione verificata rende la cella soppressa. Una gara moderna con ingresso riconosciuto e zero registrazioni dà zero. Una gara con solo tracking incompatibile dà mancante. |
| QR gestiti | 25 aperture e 11 arrivi, pari a 44%. Righe di un’altra società escluse. 12 aperture e 11 arrivi danno complemento 1: tutte e tre le celle collegate sono soppresse, anche nei bucket mensili che includono l’evento. |
| Durata attiva Matchday | Dieci coppie browser/sessione con intervalli [0,15] e [10,25], più otto secondi di una seconda sessione. Attesi 258 secondi, 11 sessioni, media 258/11. Il cap di 15 s, il timestamp di fallback e l’unione degli intervalli sono verificati. Duplicati, timestamp invalido e sessione vuota non aggiungono durata. Nessuna osservazione e browser insufficiente hanno stati distinti. |
| Compatibilità e report | Il profilo Analytics v2 con registro 2a.1 resta leggibile via HTTP e offre quattro metriche. Una richiesta esplicita di una nuova metrica dichiara che serve un registro più recente. Cursori tra generazioni rifiutati. La pagina evento con tutto il registro rispetta il budget esistente e la seconda pagina non ripete gli eventi. L’indice mostra stati di approvazione e copertura dei fatti separatamente. |
| Privacy | Scansione del file SQLite generato per accertare assenza dei marker raw, colonne d’identità e sessioni misurate. L’authorizer che legge le chiavi browser/sessione e i riferimenti ai profili è solo quello del producer. |

[Test A, B, budget e compatibilità](abx-mcp/internal/founder/analytics_expansion_test.go) · [Test di parità trasporti e OAuth](abx-mcp/internal/mobileaccess/access_test.go) · [Test proiezione Level 2A](abx-mcp/internal/founder/analytics_test.go)

Le formule di prova riproducono il comportamento dei loader Matchday citati nel [registro](ABX_METRIC_REGISTRY.md). Le guardie privacy aggiuntive sono differenze intenzionali rispetto alla UI backend: richiedono 10 unità in una coorte, escludono complementi piccoli e impediscono di aggregare unici per evento come persone di stagione. FAR e retention richiedono ancora la riconciliazione completa.

## Benchmark su crescita delle fixture

Ubuntu WSL, Go 1.26.0 Linux amd64, CGO disabilitato e quattro thread Go. Stesso schema e forma della fixture, con 74 e 290 eventi Live conclusi. Ogni gara generata ha 120 schede, 20 profili verificati, 12 registrazioni, aperture QR gestite e intervalli attivi sintetici. Il publisher esegue backup, proiezione e pubblicazione in una directory temporanea. Si misura una run del publisher per taglia. Per ciascun tool sul reader stdio si misurano 100 richieste sequenziali dopo 10 di riscaldamento. La prova mensile copre due mesi con tutte le metriche. Il conteggio byte comprende tutta la risposta JSON-RPC.

| Gare | Wall publisher | CPU publisher | RSS picco publisher | File SQLite | CPU reader/550 chiamate | RSS finale reader |
|---:|---:|---:|---:|---:|---:|---:|
| 74 | 1,38 s | 1,10 s | 25.072 KiB | 360.448 B | 10,27 s | 20.664 KiB |
| 290 | 3,62 s | 3,87 s | 29.920 KiB | 1.183.744 B | 15,65 s | 21.380 KiB |

| Chiamata | p50/p95 a 74, ms | p50/p95 a 290, ms | Massimo byte |
|---|---:|---:|---:|
| `get_event_voting_summary` | 2,417 / 13,439 | 2,343 / 9,967 | 1.733 |
| `get_matchday_kpis`, tutte le metriche | 6,623 / 18,671 | 6,364 / 15,999 | 17.317 |
| `get_report_coverage`, prima pagina | 19,373 / 36,369 | 20,053 / 32,482 | 22.825 |
| `get_metric_series` per evento, tutte le metriche | 22,312 / 32,115 | 24,998 / 37,500 | 50.853 |
| `get_metric_series` mensile, tutte le metriche | 22,391 / 36,147 | 64,604 / 79,060 | 22.855 |

I fatti passano da 666 a 2.610 e le righe dell’indice da 370 a 1.450. Il piano per i fatti cerca la chiave primaria `org_id,event_id`. La query mensile percorre gli eventi eleggibili e i loro fatti, mentre la pagina evento applica anche il budget di celle. La p95 mensile osservata passa da 36,147 a 79,060 ms. La risposta più grande osservata è circa 49,7 KiB e resta entro il limite esistente. Nessuna misura riguarda HTTP remoto, Lightsail, popolamento aziendale o traffico concorrente controllato. Le fixture Level 2A storiche erano diverse e non danno un confronto controllato con questo benchmark.
