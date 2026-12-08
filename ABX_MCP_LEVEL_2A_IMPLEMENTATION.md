# ArenaBoostX MCP · Implementazione Level 2A

Base `eec241d5900210ed3e98480d2553aa6cf58a285f`. Il publisher esistente produce fatti per quattro metriche e un indice dei report approvati. MCP legge soltanto dati materializzati. I tre nuovi tool sono registrati nella stessa factory dei sei tool originari, della resource e del prompt. Il core rimane indipendente dal backend applicativo e dal login.

## Contratti

Come nel Level 1, gli ID sono istituzionali e scoped, `periodo={from,to}` usa giorni Europe/Rome con fine esclusa, fino a 90 giorni. I tool Level 2A su uno snapshot senza fatti rispondono con `coverage.status=unavailable` e motivazione `analytics_snapshot_required`, dopo il controllo di scope.

| Tool | Parametri | Risultato |
|---|---|---|
| `get_report_coverage` | `org_id`, `periodo`, `profiles?` tra latest/executive/marketing/sponsor/analytics, `page?` (1–50). | Tutti gli eventi Live eleggibili nel periodo contati a livello società e una pagina dei relativi stati. Per profilo, `available`, `missing`, `source_missing`, `incompatible` o `unsupported_revision`. Include versione quando riconoscibile e numero di celle con valore pubblicabile quando disponibile, anche zero per un report valido senza valori ammessi. `latest` replica il selettore Level 1 senza filtro. |
| `get_matchday_kpis` | `org_id`, `event_id`, `sections?` tra direction/mvp/acquisition/engagement, `metric_codes?`, `compare?` none/previous. Con entrambi i filtri usa l’intersezione. | Definizioni, valore e stato, numeratore/denominatore dove ammessi, con `basis=recalculated_offline`. Confronto opzionale con la gara conclusa strettamente precedente nella stessa stagione dal 1º luglio. Calcola differenze soltanto su risultati pubblicabili dello stesso metodo e stato, nella stessa generazione. I confronti sono operativi e non normalizzati per competizione. |
| `get_metric_series` | `org_id`, `periodo`, `metric_codes`, `grain` event/month, `event_scope?` concluded, `page?` solo per event, con massimo 25. | Elenco bucket con eventi eleggibili, osservati, esclusi e soppressi per metrica; definizioni, metodo, stato, valore e componenti. Mese civile locale, anche parziale ai bordi del periodo. Budget 2.000 gare per query mensile, poi indisponibilità esplicita. Un bucket con una gara soppressa resta soppresso per quella metrica. |

Esempi su ID sintetici.

```json
{"org_id":1,"event_id":101,"sections":["mvp","acquisition"],"compare":"previous"}
{"org_id":1,"periodo":{"from":"2025-03-01","to":"2025-04-01"},"profiles":["executive"],"page":{"limit":5}}
{"org_id":1,"periodo":{"from":"2025-03-01","to":"2025-04-01"},"metric_codes":["acquisition.managed_qr_conversion"],"grain":"month"}
```

Le definizioni vivono nel [Metric Registry](ABX_METRIC_REGISTRY.md). Il runtime legge le PK dei fatti e dell’indice per società, evento e codice/profilo. L’indice deriva dalla stessa selezione delle approvazioni del Level 1, sulla proiezione già sanificata. Il runtime Level 2A non carica revisioni JSON, righe sorgenti, profili o chiavi tecniche. Il proiettore riusa il conteggio schede esistente, traduce in SQL aggregato il ramo QR gestito e il loader delle permanenze, senza estrarre il bootstrap Go del backend. La parità numerica è verificata nel perimetro di queste definizioni, con stati di rilascio più conservativi per coorti piccole. [Registro MCP](abx-mcp/internal/founder/server.go) · [Query](abx-mcp/internal/founder/analytics.go) · [Serie](abx-mcp/internal/founder/analytics_series.go)

## Compatibilità e verifica operativa

Desktop può aprire i backup originari e la stessa generazione Analytics usata da Mobile Access. Mobile Pilot costruisce e apre soltanto il profilo sintetico. Mobile Access valida il profilo e la struttura del file prima di installarlo. Se esiste già una generazione valida aperta, una candidata illegibile non la sostituisce. Vecchi snapshot senza profilo rimangono utilizzabili su desktop. Prima di aggiornare un runtime HTTP è necessario consegnargli uno snapshot tipizzato conforme.

La diagnosi di copertura distingue colonna/tabella assente, assenza di osservazioni, fonte parziale, soglia e versione report incompatibile. Per le fixture la popolazione e la parità sono documentate nelle [prove Level 2A](ABX_MCP_LEVEL_2A_TEST_RESULTS.md). La tabella di integrazione manuale QR non è usata e non è stata ispezionata su copie aziendali. Gli override manuali presenti nella fixture dei report sono soppressi dalla proiezione approvata. Il popolamento reale di distribuzioni, fonti manuali e regimi moderni/legacy resta da attestare su derivati autorizzati.

Il timer rimane alle 23:00 Europe/Rome. Una gara serale può protrarsi oltre la finestra, e il timer persistente può recuperare una run a un orario di traffico imprevisto. Il backup e il proiettore condividono risorse host, anche in sola lettura. La checklist pre-deployment richiede misure su copia rappresentativa e osservazione separata del recupero timer. Lo [snapshot spec](ABX_ANALYTICS_SNAPSHOT_SPEC.md) documenta profili, metadati e retention.
