# ArenaBoostX — Security Audit

30 novembre 2026 · `main` · `aa2d6ade1625360a6577aecee3c53ad80f899fa0`

## Executive summary

**La priorità è bloccare l’escalation da amministratore di club a superadmin.** Il backend accetta il ruolo globale durante la creazione di account da parte di un amministratore circoscritto al proprio club. Accetta inoltre cambi di ruolo privilegiati su account dello stesso club. Il login riconosce quel ruolo e il middleware Master lo usa come autorizzazione. La catena è confermata sul sorgente.

Il confine tra club va corretto anche a livello di risorsa. Alcune operazioni su squadre, catalogo bar e ticket non verificano l’appartenenza al tenant. Il voto Live convalida l’evento ma non l’idoneità del giocatore e usa un identificativo device fornito dal client. Nei minigiochi, alcune ricompense dipendono da identificativi di round o risultati dichiarati dal client. Il webhook bar tratta il completamento della sessione Stripe come pagamento avvenuto, mentre Merch Connect applica controlli più rigorosi su stato, importi e account.

I01 e I02 di [CODEBASE_AUDIT.md](CODEBASE_AUDIT.md) diventano rilievi di esposizione confermata **nel repository**. Git contiene il segreto di firma, un hash legacy di bootstrap riutilizzato come fallback e più revisioni di SQLite con WAL e SHM. La validità dei segreti negli ambienti distribuiti e i contenuti effettivi dei file SQLite restano da determinare. I valori e i contenuti dei database sono omessi dal report.

### Criteri

- **Confermato** indica un controllo mancante, un comportamento errato o un’esposizione dimostrati nel sorgente o nei metadati Git. La classificazione non indica incidenti osservati né verifica in produzione.
- **Potenziale** indica che l’impatto dipende da configurazione, dati, funzionalità abilitata o attore esterno da verificare. **Hardening** indica una misura di riduzione del rischio senza una compromissione dimostrata.
- La confidenza si riferisce alla catena di evidenza esplicitata. I test sotto ogni rilievo sono criteri di accettazione futuri per fixture sintetiche locali. Le righe sono riferite al commit indicato.

Per i riferimenti nei rilievi, `api/` sta per `wcmvpvs-back/service/api/`, `db/` per `wcmvpvs-back/service/database/`, `cmd/` per `wcmvpvs-back/cmd/` e `front/` per `wcmvpvs-front/`.

## Critical

### SEC-01 · Escalation da amministratore di club a superadmin

- **Stato e confidenza.** Confermato, alta. OWASP Broken Access Control / Broken Function Level Authorization.
- **Evidenza.** `api/api-handler.go:188–191` usa `wrapAdmin`. `api/admin-auth.go:59–87` esclude o limita alcuni ruoli e controlla il tenant della sessione, ma non applica una regola per la concessione di ruoli globali. `api/admin-crud.go:778–813` usa il ruolo ricevuto e azzera l’organizzazione se è globale. L’update verifica il tenant del target, poi salva il ruolo ricevuto (`:825–859`). Il DAO persiste il ruolo (`db/database.go:4841–4847,4899–4906`). Il login concede una sessione globale in base al ruolo (`api/admin-crud.go:1185–1205`), e `api/master-portal.go:19–32` si fida di quel privilegio.
- **Scenario e impatto.** Un amministratore di un singolo club può ottenere privilegi trasversali ai tenant e accedere al perimetro Master. È sufficiente un account amministrativo di club, anche compromesso. L’impatto comprende lettura e modifiche a livello piattaforma nei flussi riservati al Master.
- **Remediation.** Applicare una matrice esplicita attore–azione–ruolo–tenant a creazione, modifica e promozione. Riservare i ruoli globali a un flusso amministrativo separato, richiedere autenticazione recente per modifiche privilegiate e registrarle. Bloccare ruoli inattesi per impostazione predefinita. Una volta corretto il codice, censire e ricertificare gli account globali con il responsabile operativo e revocare le sessioni interessate.
- **Verifica.** Con due club sintetici, asserire che gli amministratori locali non possano creare o promuovere un ruolo globale, modificare un account esterno o usare il Master. Verificare le deleghe lecite, i ruoli sconosciuti, la modifica del proprio ruolo e la revoca della sessione dopo un cambio privilegi.

## High

### SEC-02 · Materiale di firma e bootstrap amministrativo in Git

- **Stato e confidenza.** Confermato nel repository, alta. Uso negli ambienti distribuiti da verificare. OWASP Cryptographic Failures / Security Misconfiguration. Approfondisce I01.
- **Evidenza.** `.env:5–10` è tracciato da `6fce387`. Un confronto in memoria ha confermato che il segreto di firma è valorizzato e differisce dal template e dal fallback Compose. Le impostazioni del bootstrap valorizzate corrispondono ai fallback Compose, incluso un hash SHA-256 nel formato legacy. `docker-compose.yml:10–19`, `cmd/webapi/load-configuration.go:32–34,65–69` e `cmd/webapi/main.go:47–83,103–106,151–158` formano il percorso di configurazione e bootstrap. `api/admin-crud.go:1331–1343` accetta ancora hash legacy. `api/code_generator.go:41–45` firma il solo codice ticket, mentre `api/ticket-validation-page.go:120–155` verifica anche il record persistito.
- **Scenario e impatto.** Chi accede al repository ha accesso al materiale di firma e al verificatore legacy. Il riuso del materiale in un ambiente impatta la fiducia nei ticket esistenti e il bootstrap degli amministratori. La verifica applicativa richiede comunque un ticket già registrato. La presenza di un hash consente tentativi di recupero offline della password e la portata dipende dal riuso effettivo.
- **Remediation.** Considerare esposto il materiale tracciato e verificare gli ambienti tramite metadati redatti. Rimuovere i fallback fissi e rendere il bootstrap amministrativo esplicito, disabilitato per default e vincolato a provisioning sicuro. Ruotare credenziali e chiavi operative con revoca delle sessioni. Per i ticket prevedere un formato con versione, scopo e scadenza, compatibilità documentata e riemissione quando una chiave è compromessa. Gestire cronologia, copie e cache dopo la rotazione.
- **Verifica.** Validare che una configurazione sintetica priva di segreti non avvii il bootstrap, che i vecchi verificatori privilegiati siano revocati e che ticket validi, scaduti e riemessi seguano la policy di rotazione. Eseguire la scansione Git su output redatto.

### SEC-03 · Snapshot SQLite e sidecar versionati e inclusi nel contesto di build

- **Stato e confidenza.** Confermato per Git e contesto, alta. Natura e attualità dei dati non verificate. OWASP Sensitive Data Exposure / Security Misconfiguration. Approfondisce I02.
- **Evidenza.** `wcmvpvs-back/service/database/mvpvs.db`, `mvpvs.db-wal` e `mvpvs.db-shm` sono tre blob in `HEAD` per **2.802.824 byte** complessivi. `git log --all -- <path>` ha restituito 22 commit per il DB e 10 per ciascun sidecar. `.gitignore:5,21–24` non annulla il tracciamento. `wcmvpvs-back/.dockerignore:1–10` non li esclude dal contesto copiato da `wcmvpvs-back/Dockerfile:9–11`. L’immagine finale riceve i binari a `:21–23`. Compose usa un volume distinto (`docker-compose.yml:13–21`). Lo schema applicativo comprende hash amministrativi, profili e bearer fan (`db/database.go:2990–2999,7792–7798,8232–8249`).
- **Scenario e impatto.** Collaboratori, cloni, backup Git o builder che conservano il contesto possono acquisire i file. Se derivano da dati reali, il database e i frame WAL possono contenere dati personali e materiale di autenticazione. Il tipo di record effettivamente presente rimane indeterminato.
- **Remediation.** Attivare la procedura interna di gestione delle esposizioni. Ricostruire provenienza e distribuzione dei blob e valutare rotazione e obblighi con i responsabili. Escludere dal build context snapshot, WAL, SHM e file di ambiente. Sostituire per lo sviluppo con fixture sintetiche generabili. Coordinare eventuale bonifica di storia, cloni, cache e backup con la retention approvata.
- **Verifica.** Da checkout sintetico, asserire che la build non riceva DB o sidecar e che l’applicazione usi il volume atteso. Verificare la rimozione da indice Git e destinazioni di build controllate. Registrare solo esiti aggregati nelle verifiche autorizzate di provenienza.

### SEC-04 · Mutazioni di squadre, catalogo bar e verifica ticket prive di confine tenant

- **Stato e confidenza.** Confermato, alta. Broken Access Control / BOLA.
- **Evidenza.** `api/admin-crud.go:51–112` inoltra le operazioni squadre al DAO globale, con update e delete per solo ID (`db/database.go:3529–3537`). `api/bar_admin.go:81–98,130–176,217–233` usa ID senza contesto tenant per mutare prodotti, categorie e menu, e il catalogo è gestito globalmente dal DAO (`db/database.go:6644–6696`). Il gating del bar controlla la feature del tenant richiesto (`api/api-context-wrapper.go:54–70`). Il validatore admin dei ticket usa l’ID evento senza `ensureEventInOrganization` e restituisce l’oggetto DAO a chi presenta una firma valida (`api/validate-ticket.go:17–30,56–94`).
- **Scenario e impatto.** Un amministratore locale può alterare squadre di altri club o oggetti del catalogo condiviso. Il profilo bar può raggiungere le rotte bar ammesse dal middleware. Un amministratore con un QR valido di un altro tenant può ottenere la risposta amministrativa relativa al ticket. La portata di cancellazioni su entità referenziate dipende dallo schema e dai vincoli effettivi.
- **Remediation.** Definire l’ownership delle risorse. Per elementi globali riservare la scrittura al Master. Per risorse tenant, far rispettare l’appartenenza nel DAO e nella query di scrittura. Applicare lo scope evento anche al validatore admin e restituire un DTO minimo.
- **Verifica.** Fixture con due club e catalogo condiviso. Asserire letture e scritture consentite per ruolo, assenza di mutazioni cross-tenant e rifiuto della verifica incrociata di ticket. Coprire record legacy senza organizzazione.

### SEC-05 · Integrità del voto Live dipendente dal device dichiarato e senza controllo sul candidato

- **Stato e confidenza.** Confermato, alta. Broken Access Control / Sensitive Business Flow.
- **Evidenza.** `api/post-vote.go:16–35,43–97,105–150` controlla evento attivo, chiusura e tenant. Il client decide il device del voto e il giocatore. La sessione fan è opzionale e il suo tenant non viene verificato nel ramo che assegna `fanID`. L’upsert `db/database.go:3056–3069` impone unicità per evento/device, aggiorna candidato e utente e non verifica che il giocatore appartenga al roster dell’evento. Lo schema a `:1758` separa le due FK. I limiti di `api/vote-rate-limit.go:10–17,68–81` riguardano frequenza, non titolarità.
- **Scenario e impatto.** Un partecipante può alterare il peso del voto anonimo con identità device distinte, indicare un giocatore fuori roster o interferire con un voto associato a un identificativo di cui sia già in possesso. Risultati, premi e associazione al profilo diventano inaffidabili. Un identificativo non noto non è automaticamente indovinabile.
- **Remediation.** Verificare candidato, convocazione, tenant e stato evento nella stessa operazione. Usare una identità partecipante emessa dal server o verificata, con un criterio anti-abuso compatibile con Wi-Fi condiviso. Consentire il cambio voto e il recupero ricevuta solo al titolare. Verificare il tenant della sessione fan prima di associarla.
- **Verifica.** Con due club e un roster chiuso, rifiutare giocatori estranei, sessioni di un altro club e mutazioni di un voto altrui. Affermare un solo voto per avente diritto, aggiornamento legittimo, rispetto della chiusura in concorrenza e tenuta con IP condiviso.

### SEC-06 · Accreditamento minigiochi non vincolato a un completamento verificato

- **Stato e confidenza.** Confermato, alta. Insecure Design / Sensitive Business Flow.
- **Evidenza.** `api/fan_journey.go:23–67` accetta un ID round dal client e verifica disponibilità gioco e scoping del fan. `db/fan_minigame_rewards.go:32–85` deduplica l’ID, con verifica di evidenze specifiche per il quiz. Per gli altri premi ammessi, l’ID nuovo non viene collegato a un round completato dal server. Il branded game legge score e completamento dichiarati dal client (`api/branded_game.go:197–212,217–235,278–349`) e può usarli per monete e classifica.
- **Scenario e impatto.** Un utente può ottenere crediti o punteggi senza soddisfare le condizioni effettive del gioco. I crediti alterano wallet, tifo, classifiche e accesso alle ricompense. Il danno economico dipende dal valore dei premi attivati dal club.
- **Remediation.** Legare la ricompensa a un round emesso dal server, proprietario, gioco, evento e scadenza. Validare l’esito dove tecnicamente possibile, applicare unicità sul round server, tetti e riconciliazione. Per giochi interamente client-side rendere esplicito il livello di fiducia e limitare il valore dei premi collegati.
- **Verifica.** Asserire assenza di accredito senza round idoneo, fra tenant diversi e dopo scadenza. Il retry dello stesso round deve produrre al massimo un movimento. Verificare classifica, accrediti guest e passaggio guest→profilo.

### SEC-07 · Il webhook Stripe bar confonde completamento e pagamento

- **Stato e confidenza.** Confermato nel codice, alta. La perdita economica dipende dall’abilitazione di pagamenti non immediati e dal flusso di evasione. Insecure Design / Integrity Failures.
- **Evidenza.** `api/bar.go:390–442` verifica la firma, ma il payload decodificato usa il solo tipo e ID sessione per segnare pagato. Mancano riscontro dello stato effettivo, importo e valuta rispetto all’ordine e deduplica persistente degli eventi. `:351–387` è una conferma pubblica che invoca Stripe e aggiorna per riferimento senza un controllo tenant/proprietario. Merch Connect verifica account, importo, valuta, sessione, PaymentIntent e idempotenza (`api/merch_lifecycle.go:213–249`, `api/merch_stripe.go:360–394,414–479`). La firma comune applica HMAC e finestra temporale (`api/bar.go:491–523`).
- **Scenario e impatto.** Una sessione completata ma ancora non pagata può autorizzare la consegna. Eventi duplicati o fuori ordine possono produrre transizioni incoerenti. Chi detiene un riferimento di sessione può interrogare la conferma da un altro contesto, senza che questo provi la possibilità di simulare un pagamento Stripe.
- **Remediation.** Unificare verifica e transizione in una macchina a stati, con binding dell’ordine a tenant, sessione e account, invarianti su totale e valuta, deduplica e gestione esplicita dei pagamenti asincroni. Rendere la conferma pubblica strettamente autorizzata e limitata a quel checkout o rimuoverne la mutazione. Imporre timeout, limiti body e osservabilità della riconciliazione.
- **Verifica.** Con trasporto Stripe simulato e fixture sintetiche, coprire completed non pagato, pagamento riuscito, importo/valuta errati, duplicati, fuori ordine, tenant errato e rifiuto delle firme non valide. Il test deve asserire che l’evasione resti bloccata fino a pagamento verificato.

### SEC-08 · Sessione fan persistente e mutazione dell’identità guest al lookup

- **Stato e confidenza.** Confermato per implementazione, alta. Abuso di wallet altrui condizionato alla disponibilità del relativo identificativo. Identification and Authentication Failures / BOLA.
- **Evidenza.** Il frontend salva bearer fan in `localStorage` (`front/src/api.ts:805,855`). Il DAO conserva il token direttamente e recupera la sessione senza controllo su scadenza o revoca in quel percorso (`db/database.go:7792–7798,8227–8249`). Il lookup può sostituire il device con quello dichiarato dal chiamante e adottare economia guest nel tenant del fan prima dei controlli effettuati dal chiamante a valle (`:8253–8283`). `api/fan_journey.go:49–59` esemplifica un controllo tenant successivo al lookup.
- **Scenario e impatto.** Un bearer sottratto rimane utilizzabile finché persiste il record e permette accesso alle operazioni fan. Un fan già autenticato che conosca il device guest altrui può interferire con wallet o partecipazioni. Un backup contenente bearer in chiaro aumenta la portata dell’esposizione.
- **Remediation.** Memorizzare solo il digest del token, introdurre TTL, revoca e rotazione. Rendere il lookup senza effetti e controllare tenant e stato profilo prima di aggiornare dati. Autorizzare adozione guest con una prova di possesso emessa dal server, separata dal device analitico. Valutare cookie HttpOnly con protezione CSRF per il browser.
- **Verifica.** Coprire bearer scaduti, revocati, errato tenant e device non posseduto. Il solo lookup non deve spostare fondi. Dimostrare conservazione dei saldi, trasferimento guest legittimo e idempotenza con due dispositivi sintetici.

## Medium

### SEC-09 · Le sessioni amministrative conservano privilegi dopo modifiche e revoche

- **Stato e confidenza.** Confermato, alta. `api/admin-auth.go:130–176,179–203`, `api/admin-crud.go:825–888,1214–1231`.
- **Evidenza e impatto.** L’autorizzazione legge ruolo e tenant dalla sessione in memoria, con scadenza rinnovata. Modifica ed eliminazione account non invalidano la mappa. Logout elimina il token del cookie, con copertura incompleta per i client legacy autorizzati via bearer. Il rinnovo avviene dopo un lookup sotto lock distinto, con possibile interferenza con la cancellazione concorrente. Una sessione preesistente può mantenere accesso dopo declassamento o rimozione.
- **Remediation e verifica.** Introdurre versione/revoca per account, TTL assoluto e aggiornamento atomico della sessione. Testare cambio ruolo e password, rimozione, logout cookie e bearer, richieste concorrenti e riapertura di stream autenticati.

### SEC-10 · Un accesso di stato al ticket può riscattarlo

- **Stato e confidenza.** Confermato, alta. `api/api-handler.go:20–21`, `api/ticket-validation-page.go:19–46,120–155,224–248`, `db/database.go:4485`.
- **Evidenza e impatto.** Entrambe le rotte pubbliche GET chiamano la procedura che riscatta il ticket dopo la verifica della firma. Anteprime, prefetch o terzi con il QR possono consumarlo prima dell’avente diritto. Il link contiene materiale di riscatto e alcuni handler registrano il codice nei log.
- **Remediation e verifica.** Separare consultazione read-only da riscatto esplicito e autorizzato. Usare nonce per evento e azione, scadenza e riscatto atomico. Evitare credenziali in query quando possibile e imporre `no-store` e `no-referrer` dove restano link firmati. Asserire che GET ripetuti e scanner di anteprima non cambino stato e che il riscatto concorrente abbia un solo successo.

### SEC-11 · Telemetria legacy consente attribuzioni arbitrarie e mutazioni di altri record AI

- **Stato e confidenza.** Confermato, alta. `api/api-handler.go:40–42,74`, `api/tracking_events.go:41–75,86–134`, `db/database.go:5655–5705,9666–9685`, `api/ai_handlers.go:120–146`.
- **Evidenza e impatto.** L’evento viene identificato dal server, ma la telemetria accetta identità fan, organizzazione, device, sessione, nome evento e metadata dal client e li persiste. L’outcome delle interazioni AI viene aggiornato solo per ID, indipendentemente da tenant o titolare. Un utente può falsare attribuzioni, funnel e indicatori usati nei report. Il rischio è di integrità e contaminazione dei tenant, senza lettura diretta dei record attraverso questa mutazione.
- **Remediation e verifica.** Derivare identità e tenant da contesto/autenticazione, ammettere tipi e metadata limitati, verificare titolarità della singola interazione e applicare transizioni idempotenti. Testare due club con identità incongruenti e aggregazioni immutate da input non autorizzati.

### SEC-12 · Endpoint AI pubblici senza budget robusti e con input non minimizzato

- **Stato e confidenza.** Confermati i controlli mancanti, alta. Esposizione a costi provider e propagazione di dati condizionate dall’abilitazione della funzione. `api/api-handler.go:40–42`, `api/ai_handlers.go:44–112`, `api/ai_service.go:174–190,218–234,319–348`, `db/database.go:9078–9095`.
- **Evidenza e impatto.** Upsell e popup decodificano il body senza limite specifico e registrano prompt/risposta in SQLite. Il popup accetta un ID sessione dal client come chiave di cooldown. Le query dei segnali usano evento e sessione, senza verificare ownership nell’handler. Con provider configurato, input e segnali entrano nel prompt. Sono possibili spesa, crescita del database e trattamento superfluo di dati. La deduzione di informazioni altrui dalla risposta del modello rimane potenziale e richiede conoscenza di identificativi.
- **Remediation e verifica.** Usare un grant server di evento/sessione, budget per tenant, limiti di body e concorrenza, timeout e fallback. Inviare solo campi necessari e mantenere log redatti e a retention finita. Con provider simulato, asserire rifiuto oltre budget, omissione di dati sensibili, eventi e sessioni coerenti e comportamento deterministico su timeout.

### SEC-13 · Abuso di SMS/WhatsApp e limiti OTP incompleti

- **Stato e confidenza.** Confermato nel codice, alta. Costo e consegna dipendono da configurazione e controlli del provider. `api/auth_otp.go:18–20,40–110,113–170,173–229`, `api/notifications_admin.go:10–29`, `api/voting_template_preview.go:20–38`, `api/api-handler.go:142`.
- **Evidenza e impatto.** Start/resend hanno limiti in memoria per numero e IP, pensati per Wi-Fi condiviso. La verifica non usa il medesimo limite locale. Il test WhatsApp precedente consente invii verso numeri accettati dal parser senza quota specifica dell’handler, a differenza del test template. Ne derivano rischio di traffico e spesa SMS, tentativi ripetuti e contatti impropri da account amministrativi. Il controllo OTP finale resta del provider.
- **Remediation e verifica.** Aggiungere budget persistenti per tenant, numero, sessione e provider, contatori distinti per verifica e invio, policy di destinazione e audit dell’operatore. Legare l’OTP a una challenge locale con tenant, finalità e scadenza. Testare su mock il blocco oltre quota, retry, due club con lo stesso numero sintetico e conservazione del flusso condiviso in arena.

### SEC-14 · Limiti HTTP e streaming non uniformi

- **Stato e confidenza.** Confermato sulla differenza di controlli, alta. Saturazione effettiva potenziale. `api/bar.go:390–403`, `api/sse_votes.go:13–49`, `api/sse_coins.go:15–42`, `api/sse_hub.go:73–97`, `api/club_match_stream.go:23–43,78–117`, `api/match_chat_stream.go:30–56,115–175`, `Caddyfile:39–44`.
- **Evidenza e impatto.** Il webhook bar legge il body intero prima della verifica. SSE pubblici rimuovono le deadline generali e l’hub inserisce sottoscrizioni senza quote proprie. WebSocket ClubHub ha ping e limite frame ma l’hub non applica i cap presenti nella chat. Connessioni lente o molte sottoscrizioni possono penalizzare traffico legittimo. Un `ReadHeaderTimeout` globale e controlli chat mitigano parti del rischio.
- **Remediation e verifica.** Limiti per endpoint e per origine fidata, budget per evento/tenant/processo, timeout per singola scrittura, backpressure e liberazione risorse. Eseguire una prova di carico locale con client sintetici, inclusa connessione lenta, e misurare errori, goroutine, memoria e latenza della UI.

### SEC-15 · Token amministrativo nella query di uno stream

- **Stato e confidenza.** Confermato il trasporto, alta. L’esposizione effettiva tramite log o APM è potenziale. `api/admin-auth.go:40–53`, `front/src/components/AdminBarSection.vue:950–972`, `api/sse_bar_orders.go:31–57`.
- **Evidenza e impatto.** Compatibilità SSE bar tramite token di sessione amministrativo nella query. URL possono essere conservati da strumenti di osservabilità, proxy e diagnostica. Il token è valido anche come bearer per il ruolo associato.
- **Remediation e verifica.** Preferire cookie HttpOnly same-origin o un grant monoservizio, monouso o con TTL breve e audience SSE. Redigere query sensibili e porre un limite alla durata dei flussi autenticati. Verificare log sintetici e rifiuto dei token URL amministrativi generici dopo migrazione.

### SEC-16 · Fiducia negli header inoltrati e mappe rate limit senza limite di cardinalità

- **Stato e confidenza.** Potenziale per IP falsificabile all’ingresso effettivo, confermato per conservazione delle chiavi. Alta sull’implementazione. `api/vote-rate-limit.go:25–37,53–65`, `api/auth_utils.go:25–42`, `api/auth_otp.go:211–230`, `front/nginx/default.conf:13–17,34–38`, `Caddyfile:39–44`.
- **Evidenza e impatto.** Il backend usa il primo IP dichiarato nella catena inoltrata senza verificare il peer. nginx aggiunge alla catena ricevuta. Il percorso pubblico Compose passa per Caddy, per cui la raggiungibilità di una catena non sanificata dipende dalla topologia e da ingressi alternativi. In memoria si potano timestamp per la chiave toccata, mantenendo le chiavi nuove anche dopo la finestra. Impatti possibili su limiti, attribuzione IP e memoria.
- **Remediation e verifica.** Accettare header di client solo da proxy autorizzati e normalizzarli al confine. Limitare lunghezza e cardinalità delle chiavi, introdurre scadenza e quota globale. Verificare la topologia in rete locale e il recupero di memoria dopo richieste sintetiche con identità diverse, senza colpire endpoint reali.

### SEC-17 · Checkout bar senza vincolo esplicito a un tenant e origine di ritorno configurata

- **Stato e confidenza.** Confermato il ramo permissivo. Impatto potenziale in base al deploy e ai flussi di pagamento. `api/api-context-wrapper.go:54–83`, `api/bar.go:206–240,316–345,526–562`, `api/bar.go:687–715`, `cmd/webapi/load-configuration.go:49–53`.
- **Evidenza e impatto.** Il gate bar consente richieste senza tenant. La creazione ordini usa il tenant del contesto e lo scope di update ammette ordini legacy con tenant zero. Una configurazione di ritorno relativa ricade su origini ricavate dalla richiesta. Sono possibili ordini orfani o mutazioni di ordini legacy tra club, se tali record esistono. Un’origine di ritorno non autorizzata può spostare fuori dal sito il completamento del checkout e portare con sé il relativo riferimento.
- **Remediation e verifica.** Richiedere tenant valido e abilitato in creazione e ownership stretta in modifica. Riconciliare gli ordini legacy prima di assegnare scope. Usare return URL HTTPS autorizzata per tenant, indipendente da header client non fidati. Coprire tenant assente, ordini senza owner, domini autorizzati e origini estranee su provider simulato.

### SEC-18 · Dati personali e codici ticket conservati nei log e nei metadata

- **Stato e confidenza.** Confermato il logging di codici e l’accettazione di metadata liberi, alta. Contenuto effettivo e accesso ai log non verificati. `api/post-vote.go:70–75,133–150`, `api/ticket-validation-page.go:66–69,120–135`, `api/tracking_events.go:99–125`, `api/ai_handlers.go:72–76,107–112`, `db/database.go:5666–5699`.
- **Evidenza e impatto.** Log con codice ticket e, per tentativi limitati, device e IP. La raccolta legacy conserva metadata non vincolati a uno schema. Upsell e popup conservano input e output. Diagnostica, supporto e copie possono quindi estendere inutilmente l’accesso a dati di contatto, device e informazioni su interazioni, compresi utenti giovani.
- **Remediation e verifica.** Redigere identificativi e codici, adottare una allowlist per proprietà analitiche, separare audit operativo da telemetria e applicare retention e cancellazione verificabili. Usare valori sintetici riconoscibili per asserire assenza di PII nei log, payload provider ed export e copertura della cancellazione per tenant.

## Low

### SEC-19 · Fallback SHA-256 per nuove password amministrative

- **Stato e confidenza.** Confermato, alta. `api/admin-crud.go:1308–1343`, `wcmvpvs-back/vendor/golang.org/x/crypto/bcrypt/bcrypt.go:85–98`.
- **Evidenza e impatto.** Un errore di bcrypt, incluso il rifiuto di password oltre il limite in byte, degrada il nuovo hash a SHA-256 senza sale. Questo riduce la resistenza in caso di furto del database.
- **Remediation e verifica.** Rifiutare input che bcrypt non può gestire o introdurre una migrazione esplicita ad algoritmo adeguato e policy di lunghezza. Asserire che password lunghe e multibyte non causino fallback, che le nuove credenziali siano sempre hashate con l’algoritmo previsto e che il legacy richieda upgrade o reset.

### SEC-20 · Hardening di container, build e policy browser

- **Stato e confidenza.** Hardening, alta sul manifest. `wcmvpvs-back/Dockerfile:18–29`, `front/Dockerfile:6–20`, `front/.dockerignore:1–7`, `docker-compose.yml:52–63`, `Caddyfile:9–23,31–44`, `cmd/webapi/security.go:9–20`.
- **Evidenza e impatto.** Il backend non dichiara un utente runtime non-root. La build frontend copia il contesto senza escludere file d’ambiente locali e output; `VITE_*` è destinato al browser. Le immagini sono selezionate via tag. La CSP pubblica permette `unsafe-eval` e origini CDN per script. Queste scelte ampliano l’impatto di future vulnerabilità di origine o runtime. I blocchi Caddy degli endpoint interni e l’autorizzazione dei domini sono controlli da conservare.
- **Remediation e verifica.** Avviare backend e sidecar con utenza dedicata, limitando capacità e scritture al volume necessario. Escludere configurazioni locali, rendere riproducibili le immagini con digest e verificare i requisiti CSP con una policy Report-Only prima di stringerla. Test locale di permessi volume, bundle, WS/SSE, domini custom e assenza di materiale sensibile nel contesto.

### SEC-21 · CSRF e login dei pannelli specializzati da uniformare

- **Stato e confidenza.** Hardening, media-alta. `api/admin-auth.go:17–27,40–53`, `api/club.go:258–329`, `api/tournament_admin.go:242–309`, `cmd/webapi/cors.go:9–23`.
- **Evidenza e impatto.** Cookie HttpOnly, `SameSite=Lax` e controlli di scope riducono il rischio. Il middleware generale non mostra una seconda verifica CSRF per le mutazioni autenticate con cookie. I login ClubHub e torneo eseguono autenticazione separata e non mostrano il limiter comune del login amministrativo. La raggiungibilità di richieste cross-site utili dipende da origine, dominio e modalità di distribuzione.
- **Remediation e verifica.** Uniformare protezioni dei login, verificare `Origin` o token CSRF per mutazioni browser, usare cookie `Secure` negli ambienti TLS e verificare la catena del proxy. Provare login sintetico su ingressi distinti, origin non fidata, autorizzazioni per evento/club e corretto funzionamento same-origin.

## Copertura, verifiche mancanti e dipendenze

| Area | Copertura verificata | Verifica ulteriore |
|---|---|---|
| Autenticazione e accessi | Middleware admin, partner, fan, ClubHub e torneo, login/logout, scope evento e club. Verificate catene fino ai DAO per i finding. | Matrice di permessi completa con ruolo sconosciuto, sessione revocata e due tenant. Verifica di ingressi, TLS, cookie e protezione CSRF in ambiente isolato. |
| Voti, punteggi, premi e analytics | Voto Live, wallet e accrediti, chiusura transazionale, ticket, punteggio ClubHub con `siteID` e revisione, punteggio operatore torneo con scoping evento, ingressi analitici legacy e report. | Matrice per roster e campo, passaggio guest→registrato, confini tra eventi, comportamento sotto carico e retry. Controllare anche gli strumenti operatore e le rotte nel deploy di prova. |
| Stripe e comunicazioni | Checkout e webhook bar e Connect, verifica firme e idempotenza, recupero merch, OTP e test WhatsApp, handler AI e preparazione report. | Fixture firmate localmente, retry e out-of-order, mock di provider e controllo budget. Stato di pagamento e vincoli configurati nei deployment restano da attestare. |
| API e frontend | Risoluzione tenant, parametri SQL critici, filtri e routing, persistenza token, sink HTML esaminati. Nei percorsi esaminati non emerge SQL injection confermata. La presenza di un singolo `v-html` su icone statiche non prova una XSS. | Revisione dei sink secondari e upload con fixture in caso di modifica. Contratti di risposta e logging su dati sintetici. Nessuna conclusione globale di assenza di vulnerabilità. |
| Streaming e chat | WS chat con confronto origine, limiti di sessione, frame e deadline, SSE/WS principali e auth bar. | Prova sotto carico autorizzata in locale, isolamento tra eventi, verifica revoca e riconnessione dopo cambio ruoli o chiusura chat. |
| Infrastruttura e supply chain | Manifest, regole Caddy/nginx, metadati Git, lock npm, `go.mod`, pin del vendor e immagini di base. Disponibili `go`, Node e Docker. `govulncheck`, OSV-Scanner, Trivy e Grype non risultano nel `PATH`. | Nessun esito CVE attestato. Dopo autorizzazione usare un feed advisory aggiornato o una copia offline approvata. Incrociare lock npm, grafo Go effettivo, codice Chi vendorizzato, SQLite compilato e SBOM dei digest runtime. |

La revisione è statica. Il confronto dei segreti ha emesso esclusivamente indicatori booleani e nomi delle variabili. I file DB sono stati esaminati tramite metadati Git. Non sono stati eseguiti server, migrazioni, test di sfruttamento, chiamate a provider o richieste alla produzione. L’audit precedente documenta i limiti di CGO e le verifiche di build già disponibili. La sola modifica persistente di questa fase è `SECURITY_AUDIT.md`.

## Piano di remediation prioritario

1. **P0 · Ruoli e esposizioni.** Correggere SEC-01 e verificare SEC-09 nello stesso ciclo di autorizzazione. Ricertificare gli account globali creati o promossi, riesaminare gli audit amministrativi e invalidare le sessioni interessate. In parallelo, assegnare SEC-02 e SEC-03 al responsabile operativo per accertare provenienza, distribuzione, rotazione e necessità di risposta all’incidente. Evitare di copiare valori e record negli strumenti di triage.
2. **P1 · Integrità e pagamenti.** Isolare le mutazioni per tenant, verificare roster e titolarità del voto, vincolare le ricompense al completamento. Bloccare l’evasione bar senza pagamento verificato. Rendere il riscatto ticket esplicito e preservare la transizione dei QR già emessi durante il rilascio correttivo. Trattare i bearer fan come credenziali revocabili, con migrazione che preservi wallet e storico.
3. **P2 · Abusi, PII e disponibilità.** Correggere identità telemetrica e ownership delle interazioni AI. Introdurre budget Twilio/AI, limiti distribuiti e log redatti. Applicare limiti HTTP/streaming e controllare la fiducia nei proxy in una replica locale. Eliminare le credenziali amministrative dagli URL.
4. **P3 · Strati di difesa e regressioni.** Uniformare password, protezioni browser e privilegi runtime dei container. Integrare la matrice tenant/ruoli e una scansione advisory riproducibile nella pipeline autorizzata. Conservare le misure di compatibilità finché i flussi QR, sessioni e pagamenti sono verificati con fixture.
