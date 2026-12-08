# Mobile Access con Auth0

Questo servizio legge gli snapshot giornalieri minimizzati per il catalogo MCP condiviso. Usa un hostname dedicato, un'applicazione OAuth Auth0 e l'identità Google Workspace del founder. Il servizio non ha accesso al filesystem del backend, al database live o alla copia integrale di lavoro. Legge unicamente versioni pubblicate e ammesse dal profilo e dallo schema. Prima di aggiornare il lettore, consegnare una generazione Analytics v2 verificata. Il lettore rifiuta i backup integrali e i manifest legacy privi di profilo. Il Mobile Pilot mantiene un hostname e una fixture sintetica separati. [Specifiche Analytics v2](../../../ABX_ANALYTICS_SNAPSHOT_SPEC.md)

## Auth0 e Google Workspace

1. Configurare la connessione `google-oauth2` con il client Google web e il callback `https://<tenant>.auth0.com/login/callback`. Registrare esattamente quell'URL in Google. Se l'app Google è esterna e in test, aggiungere il solo account Workspace del founder. Annotare in privato il corrispondente **User ID** Auth0, con prefisso `google-oauth2|`.
2. Creare l'API Auth0 con identificatore `https://mcp.wearingcash.it/mcp`, firma RS256 e profilo JWT Auth0. Aggiungere `abx:snapshot:read`, esporre lo scope via RBAC, assegnarlo all'utente founder e abilitare **Allow Offline Access**. Per l'uso ordinario impostare la durata dei token di accesso intorno a 15 minuti.
3. Creare una **Regular Web Application** dedicata a Claude. Registrare il callback esatto `https://claude.ai/api/mcp/auth_callback`. Usare soltanto la connessione Google e i grant **Authorization Code** e **Refresh Token**. Registrare il Client ID in `oauth.json`. Il Client Secret va fornito a Claude quando si registra il connettore. Usare un metodo client secret supportato da Auth0 e Claude.
4. Nelle impostazioni **del tenant** Auth0, aprire **Settings → Advanced** e abilitare **Resource Parameter Compatibility Profile** e **Include Issuer in Authorization Responses**. Il primo consente ad Auth0 di associare il parametro `resource` inviato da Claude all'API con lo stesso identificatore. [Guida Auth0 MCP](https://auth0.com/ai/docs/mcp/guides/resource-param-compatibility-profile) · [Autenticazione Claude](https://claude.com/docs/connectors/building/authentication)

Il servizio verifica firma RS256, issuer, audience, scadenza, subject, client autorizzato e scope. La discovery pubblica contiene il solo URL dell'API, l'issuer e lo scope. Il container usa chiavi pubbliche Auth0 distribuite dal job host e non ha accesso di rete o Client Secret.

## Preparazione su Lightsail dopo autorizzazione al deploy

I comandi assumono Docker rootful e partono dalla root del repository. Il job `abx-nightly-snapshot.service` deve aver già pubblicato almeno uno snapshot valido. Aggiungere un record DNS per `mcp.wearingcash.it` verso il server Caddy. Usare lo stesso nome dell'API Auth0.

1. Preparare i percorsi e copiare il file di scope già usato per il job.

   ```bash
   sudo install -d -o root -g root -m 0755 /srv/abx-mobile-access /srv/abx-mobile-access/routes
   sudo install -d -o root -g 65532 -m 0750 /srv/abx-mobile-access/auth /srv/abx-mobile-access/snapshots
   sudo install -d -o 65532 -g 65532 -m 0750 /srv/abx-mobile-access/socket
   sudo install -d -o root -g root -m 0700 /etc/abx-mobile-access
   sudo install -o root -g 65532 -m 0640 /etc/abx-nightly-snapshot/founder.json /srv/abx-mobile-access/auth/founder.json
   ```

   Creare `/srv/abx-mobile-access/auth/oauth.json` come `root:65532` con modo `0640`. Usare l'issuer Auth0 con la barra finale, il Client ID dell'applicazione **Claude** e lo User ID esatto dell'utente Google. L'ID utente va inserito soltanto nel file sul server.

   ```json
   {
     "issuer": "https://example.us.auth0.com/",
     "client_id": "CLIENT_ID_APPLICAZIONE_CLAUDE",
     "founder_id": "google-oauth2|IDENTIFICATIVO_FOUNDER"
   }
   ```

   In `/etc/abx-mobile-access/delivery.env`, modo `0600`, scrivere `ABX_AUTH0_HOST=example.us.auth0.com` con lo stesso dominio Auth0, senza schema o barra.

2. Installare il servizio di consegna e provare una prima consegna.

   ```bash
   sudo install -m 0755 abx-mcp/deploy/mobile-access/deliver-mobile-snapshot /opt/abx-mcp/
   sudo install -m 0644 abx-mcp/deploy/mobile-access/abx-mobile-delivery.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl start abx-mobile-delivery.service
   sudo journalctl -u abx-mobile-delivery.service -n 15 --no-pager
   sudo readlink -f /srv/abx-mobile-access/snapshots/latest
   sudo test -s /srv/abx-mobile-access/auth/jwks.json
   ```

   Atteso `Mobile Access snapshot delivered`. Il job crea una nuova directory read-only dopo aver verificato il checksum e sostituisce il link `latest` con un rename atomico. Il lettore risolve il link in un percorso di versione, verifica lo snapshot e aggiorna la connessione entro un minuto. Se la nuova versione è illeggibile, il processo conserva l'ultima aperta e registra `snapshot_refresh=failed`.

   Dopo una consegna riuscita installare l'hook che la avvia a ogni pubblicazione notturna riuscita.

   ```bash
   sudo install -d -m 0755 /etc/systemd/system/abx-nightly-snapshot.service.d
   sudo install -m 0644 abx-mcp/deploy/mobile-access/abx-mobile-delivery.conf \
     /etc/systemd/system/abx-nightly-snapshot.service.d/mobile-delivery.conf
   sudo systemctl daemon-reload
   ```

   Le chiavi pubbliche vengono aggiornate con la consegna notturna. In caso di rotazione di emergenza delle chiavi Auth0, avviare subito `abx-mobile-delivery.service`. Il job ripete anche la consegna dello snapshot corrente senza modificarne i file.

3. Avviare il container e verificare il socket.

   ```bash
   export ABX_MOBILE_ACCESS_HOST=mcp.wearingcash.it
   docker compose -f abx-mcp/deploy/mobile-access/compose.yaml up -d --no-deps --build access
   sudo stat -c '%F %a %u:%g' /srv/abx-mobile-access/socket/mcp.sock
   ```

   Atteso `socket 660 65532:65532`. Nessuna porta del container viene pubblicata.

4. Installare la route Caddy. Se il Mobile Pilot è attivo, usare anche il suo override. Prevedere una breve interruzione del proxy la prima volta, necessaria per aggiungere i mount al container Caddy.

   ```bash
   export ABX_MOBILE_PILOT_HOST=mcp-pilot.wearingcash.it
   export ABX_MOBILE_PILOT_ROOT=/srv/abx-mobile-pilot
   sudo install -m 0644 abx-mcp/deploy/mobile-access/access.caddy /srv/abx-mobile-access/routes/access.caddy
   docker compose -f docker-compose.yml \
     -f abx-mcp/deploy/mobile-pilot/caddy.override.yaml \
     -f abx-mcp/deploy/mobile-access/caddy.override.yaml config --quiet
   docker compose -f docker-compose.yml \
     -f abx-mcp/deploy/mobile-pilot/caddy.override.yaml \
     -f abx-mcp/deploy/mobile-access/caddy.override.yaml up -d --no-deps caddy

   curl -fsS "https://$ABX_MOBILE_ACCESS_HOST/.well-known/oauth-protected-resource/mcp"
   curl -sS -D - -o /dev/null "https://$ABX_MOBILE_ACCESS_HOST/mcp"
   ```

   Atteso un JSON con l'issuer Auth0 alla prima richiesta e un `401` con puntatore `resource_metadata` alla seconda.

## Registrazione in Claude e verifica

In Claude.ai, aprire **Customize → Connectors → Add custom connector**. Inserire `https://mcp.wearingcash.it/mcp` e scegliere **OAuth → Your own OAuth client**. Inserire il Client ID e il Client Secret dell'applicazione Auth0 Claude. Accedere con il proprio account Google Workspace.

Da Claude iOS avviare una nuova conversazione e chiamare `list_organizations`. Controllare i soli ID autorizzati, `data_source: snapshot` e `data_as_of`. Dopo la prima consegna notturna controllare che `data_as_of` sia avanzato. Un login di un account diverso dal founder, incluso uno con token valido di Auth0, deve lasciare l'endpoint in `401`.

- Se Auth0 rimanda con audience errata, controllare che **Resource Parameter Compatibility Profile** sia attivo e che **Identifier** coincida con l'URL completo, incluso `/mcp`.
- Se si completa il login Google ma Claude riceve `401`, verificare lo User ID Auth0, il permesso RBAC, il Client ID, l'issuer con barra finale e il file delle chiavi pubbliche. L'audit registra l'esito senza token o soggetti.
- Se occorre bloccare subito le nuove richieste, creare `/srv/abx-mobile-access/auth/disabled`. Il verificatore lo controlla a ogni richiesta. Revocare i grant e i refresh token in Auth0 prima di riabilitare l'accesso quando necessario.
- Per disattivare il servizio, fermare il Compose Mobile Access e rimuovere soltanto `access.caddy` dalla directory delle route, poi ricaricare Caddy. Rimuovere il drop-in `mobile-delivery.conf` e fare `systemctl daemon-reload` per interrompere anche le consegne. Il timer di backup può continuare a produrre gli snapshot per l'operatore.

Le versioni su disco vanno gestite dopo aver verificato quali percorsi sono in uso. Il container può tenere aperta l'ultima copia valida anche quando `latest` punta a una versione successiva illeggibile.

## Verifiche locali

Suite Go e `go vet` superati. Il test locale serve discovery e un tool MCP su socket Unix. Accetta un JWT di test firmato per il founder e rifiuta firma errata, issuer, audience, client o subject diversi, scope mancante, scadenza e credenziali duplicate. Verifica anche il blocco immediato e la sostituzione delle chiavi. Il test di aggiornamento mantiene la versione valida se la successiva è corrotta.

Validate le configurazioni Compose, Caddy e la sintassi dello script di consegna. Una prova in directory temporanee ha verificato il download delle chiavi pubbliche Auth0, la ripetizione della consegna e la conservazione del puntatore quando il checksum della sorgente è errato. L'autorizzazione end-to-end con Auth0 e Claude, la consegna reale su Lightsail e il consumo sotto carico del nuovo servizio restano da verificare.
