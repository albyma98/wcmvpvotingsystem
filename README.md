# wcmvpvotingsystem

## ABX Fan Stories

Dopo il deploy, il backend applica automaticamente la migrazione
`wcmvpvs-back/service/database/fan_stories.sql`. L'iniziativa e i singoli banner
partono disattivati.

1. Accedi con un account superadmin a `/admin/master/new/fan-stories`.
2. In **Disponibilità del banner**, attiva la funzionalità globale.
3. Scegli una società e seleziona **Abilita banner**. Apri `/<slug>/new` con un profilo tifoso autenticato di quella società per vedere l'invito.

La disponibilità è unica per profilo e società. Da **Profilo tifoso → ABX Fan
Stories** è possibile ritirarla anche se il banner o l'iniziativa sono
disattivati. Il ritiro chiude la scheda editoriale, toglie il recapito
dall'elenco e cancella le note. Lo storico delle adesioni e i traguardi già
registrati restano visibili nelle statistiche.

Il Master mostra il nickname quando il profilo non dispone di nome e cognome.
Le partite digitali sono ricavate dai voti e dalla telemetria associata al
profilo. Il conteggio delle interazioni usa le azioni già registrate nella
telemetria delle partite e mostra un trattino quando manca quella copertura.
Il tasso di adesione divide le disponibilità ricevute per i profili raggiunti.
Prima di programmare un'intervista, il superadmin conferma la maggiore età
oppure l'autorizzazione del genitore o tutore raccolta fuori dal flusso. Le
autorizzazioni alla pubblicazione si raccolgono separatamente.

| Metodo | Percorso API | Uso |
| --- | --- | --- |
| GET | `/fan/fan-stories` | Stato del profilo e testi versionati |
| POST | `/fan/fan-stories` | Adesione con le versioni di informativa e testo presentate |
| DELETE | `/fan/fan-stories` | Ritiro della disponibilità |
| POST | `/fan/fan-stories/signals` | Esposizione, apertura e rinvio |
| GET | `/admin/master/fan-stories` | KPI, filtri e adesioni |
| PUT | `/admin/master/fan-stories/settings` | Stato globale |
| PUT | `/admin/master/fan-stories/organizations/{id}` | Stato per società |
| PATCH | `/admin/master/fan-stories/enrollments/{id}` | Stato, note e verifica editoriale |

I sei eventi della campagna sono registrati in SQLite. Per inoltrarli anche
a PostHog EU, imposta `FAN_STORIES_POSTHOG_KEY` nell'ambiente del backend con il
token di progetto concordato e riavvia il servizio. La coda usa un UUID
casuale per evento e invia lo slug della società. Un errore di consegna viene
ritentato senza bloccare l'adesione. I KPI degli utenti unici sono calcolati
in SQLite.

## Joy Volley · Arena Tifosi 3D

Demo navigabile ispirata alla fotografia del palazzetto di Gioia del Colle, con
60 profili tifoso, 280 comparse, ricerca del posto, voto MVP locale, applausi,
sciarpe e ola. Restano disponibili preset camera e tour di 18 secondi.
È una pagina autonoma del frontend, senza dipendenze dal backend.

```powershell
cd wcmvpvs-front
npm install
npm run dev
```

Aprire `http://localhost:5173/arena-demo/`.
[Guida completa, smartphone, build e sviluppi ABX](wcmvpvs-front/arena-demo/README.md).

## Report di engagement della home /new

Nel portale della società, **Storico eventi → Prepara report** apre la revisione
dei 20 KPI dell'evento. È possibile correggere gli indicatori con una motivazione,
aggiornare i dati di base (le percentuali vengono ricalcolate), scegliere il formato
**one pager** o **completo di tre pagine**, quindi confermare e scaricare il PDF.
La versione approvata resta archiviata e può essere scaricata nuovamente.

Il master configura il nome dell'emittente e il logo in **Report e marchio**.
Il nome predefinito è ArenaBoostX ed è un identificativo interno: la firma dei PDF
mostra solo il logo. Sono supportati logo PNG/JPEG e caricamenti
WebP convertiti dal pannello; le immagini vengono validate e ridimensionate.

Le misurazioni sono indipendenti dallo storico precedente: vengono raccolte
esclusivamente dal percorso `/:slug/new` tramite `/events/{eventId}/report-signals`.
Le tabelle vengono create automaticamente all'avvio del backend, senza migrare
o stimare i vecchi dati. Le misure assenti rimangono N/D e gli zero indicano
assenza di azioni in una raccolta presente. Le presenze in arena sono un dato
esterno inserito dalla società; `?source=arena` attribuisce gli accessi al relativo
canale, senza certificare la presenza fisica.

La raccolta deduplica invii e round, unisce gli intervalli di tempo attivo,
considera visibili gli sponsor al 50% per almeno un secondo e mantiene distinti
profili verificati e stime per browser. Una domanda aggiuntiva su `/new` rileva
la soddisfazione dell'esperienza ArenaBoostX. I PDF contengono solo dati aggregati;
le correzioni sono salvate insieme ai dati originali e non modificano le osservazioni.

I nuovi endpoint amministrativi sono `GET/POST /admin/events/{eventId}/engagement-report`
e `GET/PUT /admin/master/report-branding`. Il marchio richiede il ruolo superadmin;
il report richiede l'accesso alla società proprietaria dell'evento. Il generatore
PDF è caricato solo al download e non richiede servizi esterni o chiavi AI.

## ArenaBoostX Club — portale annuale multi-squadra

Il repository include un terzo verticale separato da Live e Tournament:

- `/club/{slug}`: sito pubblico annuale della società;
- `/club/{slug}/team/{teamSlug}`: calendario, risultati, roster e contenuti della categoria;
- `/club-admin/{slug}`: CMS dedicato alla società;
- `/admin/master` → **Club Hub**: provisioning centrale, credenziali e gestione delle installazioni.

Dal Master è possibile creare in un solo passaggio l'organizzazione, il Club Hub,
le categorie iniziali e l'account del responsabile. Il CMS Club gestisce per ora:

- identità, colori, logo e hero della homepage;
- squadre/categorie e relativi roster;
- annunci e notizie, globali o assegnati a una squadra;
- photo gallery;
- calendario, risultati e punteggi;
- sponsor con logo, sito web e descrizione opzionale.

Le tabelle `club_*`, le sessioni `club_admin_session` e le API `/v1/clubs/*` e
`/v1/club-admin/*` sono dedicate a questo verticale. Il collegamento con il core
avviene tramite `club_sites.organization_id`.

Nel CMS, **Sponsor** permette di creare, modificare ed eliminare i partner del
club. Nome, logo e sito web sono obbligatori; la descrizione è opzionale. Il logo
può essere caricato dal computer (con ottimizzazione automatica) oppure indicato
tramite collegamento. Il sito deve iniziare con `https://` o `http://`.
L'ordine di visualizzazione segue il valore numerico crescente, a parità di
valore segue l'ordine di inserimento. Disattivando **Pubblicato sul sito pubblico**
lo sponsor resta nel CMS come bozza. Gli sponsor pubblicati compaiono nella
modale **I nostri Sponsor** della homepage; il clic sulla scheda apre il sito
del partner in una nuova scheda. I dati sono salvati nella tabella dedicata
`club_sponsors`, creata automaticamente all'avvio del backend aggiornato.

Nel CMS, **Homepage → Font della home e delle modali** permette di scegliere
separatamente i font dei titoli e dei testi, con anteprima e salvataggio per club.
ENDURA usa un webfont dedicato: la fonte ufficiale individuata è
[Endura di AlperCakici](https://www.myfonts.com/collections/endura-font-alpercakici).
Dopo aver ottenuto il kit con licenza web, ospitare il CSS con la dichiarazione
`@font-face` della famiglia `ENDURA` e i relativi file del font, quindi impostare
`VITE_CLUB_ENDURA_STYLESHEET` all’URL HTTPS del CSS e ricompilare il frontend.
Per Docker la variabile viene letta dal `.env` della root; per Vite in sviluppo
va inserita in `wcmvpvs-front/.env.local`. Il font resta disabilitato finché
la sorgente non è configurata; la home e l’anteprima caricano il CSS quando
ENDURA è selezionato. I file del kit non sono inclusi nel repository.

## Visite ClubHub

In **Admin master → Club Hub**, ogni club mostra le **visite totali** e le
**visite uniche**, cumulative dall'attivazione del tracciamento. Ogni apertura
riuscita della home o di una pagina squadra aggiunge una visita totale, compresi
i ricaricamenti. Le richieste dei contenuti delle modali e le pagine CMS non
aggiungono visite. Il pulsante **Aggiorna** ricarica anche i contatori.

Un identificativo casuale persistente nel browser distingue le visite uniche
per club; non identifica persone. Browser, dispositivi o domini diversi,
navigazione privata e cancellazione dei dati possono produrre nuovi unici.
Se il browser blocca lo storage, l'identificativo dura solo nella pagina aperta.
Il server conserva solo un hash dell'identificativo specifico del club, senza
IP o user agent, e deduplica gli invii della stessa apertura tramite `visitId`.

La raccolta usa `POST /v1/clubs/{slug}/visits` e non restituisce statistiche.
I contatori sono esposti esclusivamente in `GET /admin/master/clubs`, protetto
dal ruolo superadmin; non compaiono nelle API pubbliche né nel CMS Club.
La tabella `club_visits` viene creata automaticamente all'avvio del backend e
i suoi dati vengono eliminati insieme al relativo ClubHub. I dati precedenti
all'aggiornamento non vengono ricostruiti. Occorre aggiornare backend e frontend.

## Domini personalizzati ClubHub

Dal Master → Club Hub → **Domini**, associare un dominio alla società. L'opzione
**Collega anche www** crea un alias con lo stesso record TXT di verifica. I nomi
sono univoci fra tutti i club; la gestione è riservata ai superadmin.

Configurazione del server, una sola volta nel `.env` della root:

```dotenv
CLUB_DOMAIN_TARGET=mvp.wearingcash.it
CLUB_DOMAIN_TARGET_IPS=IP_PUBBLICO_DEL_SERVER
CLUB_DOMAIN_RESERVED_HOSTS=
```

`CLUB_DOMAIN_TARGET_IPS` accetta IPv4/IPv6 separati da virgola. Se lasciato vuoto,
il verificatore usa gli indirizzi A/AAAA di `CLUB_DOMAIN_TARGET`. Impostare IP
pubblici reali, raggiungibili sulle porte 80 e 443. Ulteriori hostname della
piattaforma possono essere riservati con `CLUB_DOMAIN_RESERVED_HOSTS`.

Dopo il primo aggiornamento di backend, frontend e Caddyfile, ogni nuovo dominio
si configura dal Master senza ricompilazioni o modifiche a Caddy. L'ambiente
Docker esistente legge le variabili dal `.env`; il backend rimane esposto solo
sulla rete interna. Applicare il nuovo Caddyfile con:

```sh
docker compose up -d --build backend frontend
docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
```

Nel pannello DNS del registrar inserire i record mostrati dal Master. Ad esempio:

| Tipo | Nome | Valore |
| --- | --- | --- |
| A | `@` | IPv4 pubblico del server |
| AAAA | `@` | IPv6 pubblico del server, soltanto se disponibile |
| CNAME | `www` | `mvp.wearingcash.it` o il target configurato |
| TXT | `_clubhub` | Codice `clubhub-verification=…` generato dal Master |

Il nome TXT completo viene mostrato nel pannello: alcuni registrar richiedono
soltanto la parte relativa alla zona. Per sottodomini usare il nome indicato dal
Master. I domini internazionalizzati vanno inseriti nella forma ASCII/Punycode.

Il backend ricontrolla i DNS ogni minuto (anche a pannello chiuso). Il pulsante
**Verifica ora** permette un controllo immediato. Sono necessari sia il TXT
corretto sia tutti gli indirizzi A/AAAA diretti al server ammesso. Mantenere il
TXT: se la verifica fallisce, il dominio torna in attesa e l'accesso viene negato.
Una verifica non aggiornata da 24 ore non autorizza più il dominio.

Il Caddyfile usa [On-Demand TLS](https://caddyserver.com/docs/automatic-https#on-demand-tls):
l'endpoint interno `/internal/club-domains/ask` autorizza l'emissione dei
certificati soltanto per domini verificati di club attivi. L'HTTPS viene emesso
al primo accesso e rinnovato da Caddy; lo stato «Autorizzato» conferma la verifica
DNS, non l'avvenuta emissione del certificato. Gli endpoint interni sono bloccati
dal proxy pubblico. Anche le richieste successive vengono autorizzate, così la
rimozione del dominio vale pure se il certificato è già in cache.

La home si apre su `/`; le categorie sono disponibili anche su `/team/{slug}`
e il CMS conserva `/club-admin/{slug}`. Gli alias vengono portati al dominio
principale quando quest'ultimo è verificato. Percorsi appartenenti ad altri club
o alle altre applicazioni non vengono mostrati sui domini personalizzati.
Gli indirizzi della piattaforma `/club/{slug}` restano disponibili.

Acquisto del dominio e modifica iniziale dei DNS restano operazioni del registrar;
questa integrazione automatizza verifica, autorizzazione, associazione e HTTPS.

## Creazione di un nuovo admin

### 1. Creare il primo amministratore

Le API protette richiedono che esista almeno un amministratore per poter accedere al pannello `/admin`. Se il database è vuoto è necessario inserirne uno manualmente nella tabella `admins` del file SQLite predefinito `wcmvpvs-back/service/database/mvpvs.db`.

```bash
# Genera l'hash SHA-256 della password che vuoi assegnare
PASSWORD_HASH=$(echo -n 'scegli-una-password-sicura' | sha256sum | awk '{print $1}')

# Inserisci l'admin iniziale (sostituisci username/ruolo se necessario)
sqlite3 wcmvpvs-back/service/database/mvpvs.db "INSERT INTO admins (username, password_hash, role) VALUES ('admin', '$PASSWORD_HASH', 'superadmin');"
```

L'API utilizza l'hash SHA-256 esadecimale delle password, come mostrato dalle funzioni `hashAdminPassword` e `CreateAdmin` nel backend.【F:wcmvpvs-back/service/api/admin-crud.go†L240-L266】【F:wcmvpvs-back/service/database/database.go†L362-L387】

### 2. Accedere al portale amministrativo

Una volta creato il primo amministratore, accedi al portale visitando `http://localhost:3000/admin` (oppure la porta configurata nel deployment) e autentica l'utente creato con la combinazione username/password scelta. Il portale è gestito dal componente `AdminPortal.vue` e consente di amministrare squadre, giocatori, eventi, voti e account admin.【F:wcmvpvs-front/src/App.vue†L3-L24】【F:wcmvpvs-front/src/components/AdminPortal.vue†L156-L210】

### 3. Creare ulteriori amministratori

Nel portale seleziona la sezione **Admin**, compila il form con username, password e ruolo del nuovo utente e premi **Crea admin**. La chiamata inviata al backend utilizza l'endpoint protetto `POST /admins`, che salva l'account e rende immediatamente disponibile l'accesso con le nuove credenziali.【F:wcmvpvs-front/src/components/AdminPortal.vue†L156-L205】【F:wcmvpvs-back/service/api/admin-crud.go†L226-L289】

## Deploy su un server Ubuntu con Docker Compose

La repository include tutto il necessario per eseguire l'applicazione (backend Go + frontend Vue) su un server Ubuntu 22.04/24.04 con Docker e Docker Compose.

1. **Installare i prerequisiti**

   ```bash
   sudo apt-get update
   sudo apt-get install -y docker.io docker-compose-plugin
   sudo systemctl enable --now docker
   ```

2. **Preparare la configurazione**

   ```bash
   git clone https://github.com/albyma98/wcmvpvotingsystem.git
   cd wcmvpvotingsystem
   cp .env.example .env
   ```

   Modifica il file `.env` impostando:

   - `VOTE_SECRET`: stringa usata per firmare i ticket di voto;
   - `BOOTSTRAP_ADMIN_*`: dati per creare automaticamente il primo amministratore.

   Per generare l'hash SHA-256 della password iniziale:

   ```bash
   PASSWORD_HASH=$(echo -n 'scegli-una-password-sicura' | sha256sum | awk '{print $1}')
   sed -i "s/^BOOTSTRAP_ADMIN_PASSWORD_HASH=.*/BOOTSTRAP_ADMIN_PASSWORD_HASH=${PASSWORD_HASH}/" .env
   ```

3. **Avviare i container**

   ```bash
   docker compose up --build -d
   ```

   - Il backend espone le API su `http://<server>:3000` e salva il database SQLite nel volume `backend-data` (montato in `/data`).
   - Il frontend è raggiungibile su `http://<server>:8080` e, grazie alla configurazione di nginx (`wcmvpvs-front/nginx/default.conf`), inoltra automaticamente le richieste `GET/POST` a `/api/*` verso il backend interno.【F:wcmvpvs-front/nginx/default.conf†L1-L20】

4. **Aggiornare o riavviare il servizio**

   ```bash
   docker compose pull
   docker compose up --build -d
   ```

   I dati (squadre, eventi, voti) rimangono persistenti grazie al volume Docker nominato `backend-data` collegato al file SQLite del backend.【F:docker-compose.yml†L6-L37】

5. **Verificare lo stato**

   ```bash
   docker compose ps
   docker compose logs -f backend
   ```

   Assicurati che l'admin di bootstrap sia stato creato controllando i log del backend (messaggio `admin ... creato`). È possibile disabilitare la creazione automatica impostando `BOOTSTRAP_ADMIN_ENABLED=false` o lasciando vuoto `BOOTSTRAP_ADMIN_PASSWORD_HASH`.【F:wcmvpvs-back/cmd/webapi/main.go†L42-L70】

## Limiti per reti condivise

Le soglie per IP consentono l'uso del Wi-Fi condiviso del palazzetto; i limiti individuali restano attivi.

| Operazione | Per IP | Limite individuale |
| --- | --- | --- |
| Voto (`POST /vote`, comprese le modifiche) | 2.000 richieste ogni 10 secondi | 5 richieste ogni 30 secondi per dispositivo |
| Invio/reinvio OTP (`POST /auth/start` e `/auth/resend`) | 6.000 richieste ogni 10 minuti | 3 richieste ogni 10 minuti per numero |

I contatori sono in memoria nel singolo processo backend e condivisi tra club ed eventi. Il superamento restituisce HTTP 429; le richieste tornano disponibili alla scadenza della rispettiva finestra. Le nuove soglie richiedono la distribuzione e il riavvio del backend.

## OTP SMS (Twilio Verify) - API examples

Il backend espone gli endpoint OTP sotto `/api/auth/*` (proxy frontend) / `/auth/*` (backend diretto).

```bash
# Start register (crea utente pending + invia OTP)
curl -i -X POST http://localhost:3000/auth/start \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+393331234567","mode":"register"}'

# Start login (utente già esistente + invia OTP)
curl -i -X POST http://localhost:3000/auth/start \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+393331234567","mode":"login"}'

# Verify code (approva OTP e ritorna token sessione)
curl -i -X POST http://localhost:3000/auth/verify \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+393331234567","code":"123456"}'

# Resend OTP
curl -i -X POST http://localhost:3000/auth/resend \
  -H 'Content-Type: application/json' \
  -d '{"phone":"+393331234567"}'
```

---

## Feature: Branded Mini-Game Modal

Un formato di advertising interattivo che permette agli sponsor di presentare un mini-game brandizzato durante la partita. I fan giocano, vincono coin, e vengono esposti al brand sponsor.

### Come si configura lato admin

1. Apri il portale admin → sezione **Eventi**
2. In creazione o modifica evento, individua il blocco **Branded Mini-Game** (punto arancione)
3. Attiva il toggle "Attiva mini-game sponsor"
4. Compila il form che appare:

| Campo | Descrizione | Obbligatorio |
|---|---|---|
| ID Sponsor | Identificativo interno (es. `acme-2025`) | ✅ |
| Nome Sponsor | Nome visualizzato ai fan (es. `ACME Sport`) | ✅ |
| URL Logo | Link pubblico all'immagine logo | No |
| Colore primario | Sfondo header e CTA (hex) | No |
| Colore secondario | Testo su sfondo primario (hex) | No |
| Tipo gioco | `Tap Battle`, `Memory Flash`, `Sponsor Rush` | ✅ |
| CTA Label | Testo pulsante link sponsor (es. "Scopri di più") | No |
| CTA URL | URL https dove mandare il fan | No |
| Tipo reward | `coins` o `nessun premio` | ✅ |
| Coin reward | Monete assegnate al completamento | Se reward=coins |
| Partite max | Quante volte può giocare per evento (default 1) | ✅ |

5. Clicca **Salva impostazioni** — la config viene serializzata come JSON nella colonna `branded_game_config` dell'evento.

La preview a destra del form si aggiorna in tempo reale mostrando il pulsante di entry come lo vedrà il fan.

### Struttura JSON `branded_game_config`

```json
{
  "sponsor_id": "acme-2025",
  "sponsor_name": "ACME Sport",
  "sponsor_logo_url": "https://cdn.example.com/acme-logo.png",
  "primary_color": "#1a73e8",
  "secondary_color": "#ffffff",
  "game_type": "tap_challenge",
  "cta_label": "Scopri ACME Sport",
  "cta_url": "https://acmesport.it",
  "reward_type": "coins",
  "reward_coins": 50,
  "max_plays_per_user": 1
}
```

### API endpoints

```
GET  /events/{eventId}/branded-game
     → config pubblica + { can_play, plays_used, plays_remaining }
     → 404 se show_branded_game=false

POST /events/{eventId}/branded-game/result
     Body: { score, duration_ms, completed, payload, session_id }
     → { rewarded_coins, remaining_plays }
     → 409 se plays esauriti
     → 429 se rate limit superato (20 req/min per device)
```

### Come sviluppare un nuovo `game_type`

1. **Crea il componente** in `wcmvpvs-front/src/components/minigames/NuovoGioco.vue` rispettando il contratto:
   ```vue
   <script setup>
   const props = defineProps({
     eventId: { type: Number },
     walletCoins: { type: Number, default: 0 },
   });
   const emit = defineEmits(['claim', 'exit']);
   // emit('claim', { coins: N, keepOpen?: false })
   // emit('exit')
   </script>
   ```

2. **Registra il tipo** in `BrandedGameModal.vue`:
   ```js
   const gameComponentMap = {
     tap_challenge: defineAsyncComponent(() => import('./minigames/TapChallenge.vue')),
     memory_flash:  defineAsyncComponent(() => import('./minigames/MemoryFlashGame.vue')),
     sponsor_rush:  defineAsyncComponent(() => import('./minigames/SponsorRushGame.vue')),
     nuovo_gioco:   defineAsyncComponent(() => import('./minigames/NuovoGioco.vue')), // ← aggiungi
   };
   ```

3. **Aggiungi il tipo** alla whitelist backend in `branded_game.go`:
   ```go
   var validGameTypes = map[string]struct{}{
     "tap_challenge": {},
     "memory_flash":  {},
     "sponsor_rush":  {},
     "nuovo_gioco":   {}, // ← aggiungi
   }
   ```

4. **Aggiorna il select** nell'admin form in `AdminPortal.vue`:
   ```html
   <option value="nuovo_gioco">Nuovo Gioco 🎯</option>
   ```

5. Aggiungi la label nel `gameTypeLabel` computed di `BrandedGameEntry.vue` e `BrandedGameModal.vue`.

Il mini-game non deve sapere nulla di branded game: riceve `eventId` e `walletCoins`, emette `claim` o `exit`. Il wrapper `BrandedGameModal` gestisce branding, tracking, e submit result.
