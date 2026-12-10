# ArenaBoostX MCP · Checklist Level 2A e 2A.1

La checklist prepara la promozione dei componenti esistenti. Intelligence Studio funziona in locale e non partecipa al rollout. In questo lavoro le verifiche di rollout su Lightsail, OAuth reale, Caddy e Claude Mobile restano operative da eseguire dopo l’autorizzazione. [Runbook publisher](abx-mcp/deploy/nightly-snapshot/README.md) · [Runbook Mobile Access](abx-mcp/deploy/mobile-access/README.md)

## Gate prima della promozione

- [ ] Registrare commit, manifest, versione fisica, versione registro, profilo, checksum, puntatore `latest`, versione in uso nei reader e perimetro di società del founder. Separare Pilot sintetico, desktop stdio e Mobile Access aziendale.
- [ ] Costruire e testare con il toolchain del modulo, verificando stdio e Streamable HTTP sulla stessa generazione. Provare Level 1, input errati, riduzione delle celle, profili incompatibili, fallback e protezioni dei dati.
- [ ] Preparare una generazione tipizzata e verificata prima di attivare un reader HTTP che la richiede. Per passare da Level 2A a 2A.1, tenere accessibile una generazione `analytics_minimized` con registro `2a.1` e verificare che il reader aggiornato legga sia `2a.1` sia `2a.2`. Il reader precedente può rifiutare `2a.2`.
- [ ] Usare una copia aziendale già autorizzata o il suo derivato minimizzato attraverso MCP. Verificare checksum e integrità del manifest, popolamento di ciascuna delle nove metriche per regime moderno e legacy, approvazioni, società, periodi, valori mancanti e celle soppresse. Riconciliare un campione di fatti con le definizioni backend usando viste o report già autorizzati. Registrare codice, versione e differenze deliberate di privacy.
- [ ] Misurare spazio per copia temporanea, derivato, snapshot in staging e generazioni mantenute. Rilevare CPU, memoria, I/O, durata del job, latenza tool e baseline piattaforma. Usare le prove sintetiche per i confronti locali e pianificare la prima misura sul perimetro autorizzato lontano da un matchday.

## Ordine e verifica in esercizio

1. Attestare il percorso di pubblicazione e la generazione valida sotto il profilo atteso. Confermare che directory, proprietà e permessi limitino backup e derivati ai processi autorizzati. Preparare separatamente il derivato tipizzato in staging e validarlo con il nuovo reader prima del cambio di traffico.
2. Aggiornare in modo controllato i reader e verificare la generazione di transizione con una chiamata core e una Analytics. Su stdio avviare un nuovo processo con la directory risolta e montata in lettura. Su HTTP verificare la consegna atomica verso `latest` e la rilettura. Solo dopo aprire `2a.2` al reader aggiornato e confermare la parità desktop/mobile.
3. Controllare `abx-nightly-snapshot.timer`, `Persistent=true`, l’orario **23:00 Europe/Rome**, il lock di esecuzione e il job di delivery separato. Attestare journal, checksum, avanzamento della finestra di cattura e assenza di copie integrali residue dopo una run riuscita. Tenere sotto osservazione il primo aggiornamento notturno. [Timer e storage](abx-mcp/deploy/nightly-snapshot/README.md)
4. Verificare hot reload e fallback su generazioni di prova. Dopo un derivato invalido il servizio deve continuare a servire l’ultima generazione valida e rendere rilevabile la freschezza. Verificare anche la failure della delivery senza sostituire il puntatore in uso.
5. Attestare discovery OAuth, issuer, audience, scope e configurazione del client esistente, senza riportare credenziali. Verificare account founder e rifiuto di un account distinto, credenziali mancanti e token revocati o scaduti. Provare il blocco immediato in un ambiente autorizzato con il flag previsto e verificare la revoca dei grant. Per SSH controllare alias, chiave autorizzata e comando forzato. Registrare un riscontro desktop e uno Claude Mobile sulla stessa generazione. [Auth0 e revoca](abx-mcp/deploy/mobile-access/README.md)
6. Misurare costo di pubblicazione, RSS, CPU, latenza, I/O e spazio sul volume effettivo. Concordare durata di conservazione e quota in base alle misure. Proteggere la generazione di rollback, `latest` e le copie ancora aperte in fallback prima di pianificare una rimozione. Il job documentato non elimina automaticamente le generazioni precedenti.

## Rollback

- Sospendere la promozione se firma o profilo sono rifiutati, le metriche divergono, il servizio risponde fuori scope o il carico supera la soglia operativa approvata. Bloccare l’accesso prima della diagnosi se fallisce la verifica founder-only.
- Ripromuovere con meccanismo atomico l’ultimo derivato integro e compatibile. Attendere o verificare la rilettura HTTP e riaprire lo stdio. Se occorre ripristinare il vecchio binario, ripristinare prima un registro compatibile. Conservare immutati i file serviti mentre i processi li usano.
- Confermare con i due trasporti il digest di generazione, la freschezza e le proiezioni. Conservare la versione fallita in area privata per la diagnosi compatibilmente con la policy di retention. Riprendere il timer e la delivery solo dopo aver verificato il puntatore e il gate di compatibilità.

## Promozione del registro `abx-analytics-2a.3`

- [ ] Preparare il derivato `analytics_minimized` con il producer aggiornato, partendo da una sorgente già autorizzata. Verificare che conservi solo gli aggregati. Il reader aggiornato legge sia `2a.1` sia `2a.2`, perciò le copie precedenti restano utilizzabili come rollback.
- [ ] Attestare il reader aggiornato con la generazione di transizione prima di promuovere `2a.3`. Per SSH controllare il binario effettivo e la directory risolta dal launcher. L’alias che serve uno snapshot della Fase 1 richiede sia il nuovo reader sia il derivato tipizzato.
- [ ] Dopo la promozione, verificare `analytics_metric_definition_version`, `snapshot_generation_id` e `acquired_through`. Interrogare `sponsor.measured_impressions`, `gaming.observed_game_starts` e `engagement.measured_active_hours` sulle gare Joy Volley del 25 ottobre, 1° novembre e 15 novembre 2026. Riportare gli stati di copertura prima di usare i numeri nel PDF per la società. [Registro](ABX_METRIC_REGISTRY.md)
