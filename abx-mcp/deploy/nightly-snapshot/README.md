# Snapshot giornaliero ArenaBoostX

Il timer systemd avvia il job ogni giorno alle **23:00 Europe/Rome**. Il fuso segue l'ora legale. Con `Persistent=true`, systemd recupera un'esecuzione persa quando riattiva il timer. Il job è distinto dal servizio applicativo e dal Mobile Pilot.

Il publisher apre SQLite con `mode=ro` tramite Online Backup, mantenendo accessibili il file live e gli eventuali sidecar nella stessa directory. Scrive la copia intermedia in uno spazio privato, crea un nuovo database minimizzato e rimuove la copia integrale. Il file pubblicato contiene solo organizzazioni autorizzate, eventi Live, ID di entità strutturali, attributi ammessi, marcatori di monitoraggio e misure dei report approvati. Nessun nome, recapito o testo originario viene copiato. Eventuali nomi visualizzati dai tool sono le label istituzionali approvate nel file founder.

La proiezione conserva le definizioni delle metriche esistenti. Per il voto, usa ID sintetici di squadra per mantenere le query già in uso. Per un evento con 1–9 schede salva soltanto un marcatore. Se una ripartizione è soppressa, il file conserva il totale pubblicabile e una ripartizione artificiale che riproduce lo stato `suppressed`, senza il conteggio effettivo delle singole squadre. Per i report, ricostruisce un payload chiuso dagli output della proiezione già in uso e sostituisce le misure soppresse con marcatori. Date invalide e testi fuori dallo schema ammesso sono esclusi. Come con qualunque aggregato, confrontare snapshot consecutivi può rendere visibili variazioni piccole. Il periodo di conservazione va concordato con l'attivazione del lettore.

La pubblicazione verifica integrità SQLite, checksum e rilettura tramite lo Store MCP. `acquired_from` e `acquired_through` indicano la finestra di acquisizione del backup sorgente. `data_as_of` resta nullo quando il cutoff dei dati è ignoto. `captured_from` e `captured_through` indicano la materializzazione dello snapshot servibile. Ogni esecuzione riuscita crea una directory nuova e sostituisce atomicamente il link amministrativo `latest`. Un errore mantiene il puntatore allo snapshot precedente. Gli snapshot esistenti restano sul disco finché l'operatore decide che un lettore non li usa più. [Specifiche Analytics v2](../../../ABX_ANALYTICS_SNAPSHOT_SPEC.md)

Per usare un'istantanea con `immutable=1`, risolvere `latest` alla directory precisa e avviare un nuovo processo con quella directory o con il relativo mount read-only. Una connessione SQLite già aperta mantiene la propria istantanea. Il Mobile Pilot contiene la fixture sintetica e non legge questa directory. L'attivazione dell'accesso ai dati aziendali da Claude richiede un servizio distinto con autenticazione del founder.

## Installazione su Lightsail dopo autorizzazione al deploy

I comandi assumono il checkout nella root del repository e il backend già in esecuzione nello stesso progetto Compose. Il job legge il percorso host del database e non comunica con il daemon Docker mentre gira.

1. Identificare il mount del database, usando il container attivo. Il Compose del repository prevede `/data/mvpvs.db`.

   ```bash
   backend_id=$(docker compose ps -q backend)
   docker inspect --format '{{range .Mounts}}{{if eq .Destination "/data"}}{{println .Source}}{{end}}{{end}}' "$backend_id"
   ```

   Usare il percorso restituito, aggiungendo `/mvpvs.db`. Verificare che punti al file attivo. Per un'installazione con un percorso personalizzato, usare quello effettivo. Il job si aspetta un file regolare e lascia in sede i sidecar SQLite. Una sorgente WAL che non consente lettura degli eventuali sidecar fa fallire il job e conserva l'ultimo snapshot.

2. Compilare e installare il binario. Il target Docker usa la stessa toolchain del modulo e copia sul sistema soltanto l'eseguibile.

   ```bash
   build_dir=$(mktemp -d)
   docker build --target nightly-snapshot --output "type=local,dest=$build_dir" ./abx-mcp
   sudo install -d -m 0755 /opt/abx-mcp
   sudo install -m 0755 "$build_dir/abx-nightly-snapshot" /opt/abx-mcp/abx-nightly-snapshot
   sudo install -d -o root -g root -m 0700 /etc/abx-nightly-snapshot \
     /var/lib/abx-nightly-snapshot/private /var/lib/abx-nightly-snapshot/published
   ```

3. Creare come root `/etc/abx-nightly-snapshot/source.env` con modo `0600` e con una sola variabile. Sostituire il percorso d'esempio con quello verificato nel primo passo.

   ```dotenv
   ABX_NIGHTLY_SOURCE=/var/lib/docker/volumes/mvp_backend-data/_data/mvpvs.db
   ```

   In `/etc/abx-nightly-snapshot/founder.json`, sempre modo `0600`, configurare gli ID delle sole società autorizzate. L'esempio usa un ID illustrativo. Nomi, slug e label delle squadre sono facoltativi e devono essere istituzionali. È possibile usare come riferimento il file founder già approvato per SSH. Una configurazione che non corrisponde ad alcuna società nella copia viene rifiutata.

   ```json
   {"organizations":{"17":{}}}
   ```

4. Installare il servizio e il timer. Avviare una prima esecuzione manuale dopo l'autorizzazione, idealmente fuori da una partita. Il servizio non ha accesso di rete, apre la sorgente da una vista del filesystem read-only e scrive solo nelle directory private del job. Usa una CPU quota del 50%, un timeout e un lock per le esecuzioni concorrenti.

   ```bash
   sudo install -m 0644 abx-mcp/deploy/nightly-snapshot/abx-nightly-snapshot.service /etc/systemd/system/
   sudo install -m 0644 abx-mcp/deploy/nightly-snapshot/abx-nightly-snapshot.timer /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl start abx-nightly-snapshot.service
   sudo journalctl -u abx-nightly-snapshot.service -n 20 --no-pager
   sudo readlink -f /var/lib/abx-nightly-snapshot/published/latest
   ```

   Attesi `nightly snapshot published` e una directory con timestamp. In caso di errore, verificare percorso e permessi della sorgente, accessibilità di WAL/SHM, spazio disponibile e scope. Dopo un'interruzione forzata, ispezionare privatamente eventuali directory incomplete `capture-*` e `.stage-*` quando il job è fermo. Lo spazio libero deve contenere almeno la copia integrale durante l'acquisizione, la proiezione e le versioni conservate.

5. Solo dopo un'esecuzione riuscita abilitare la pianificazione.

   ```bash
   sudo systemctl enable --now abx-nightly-snapshot.timer
   sudo systemctl list-timers abx-nightly-snapshot.timer
   ```

   Per fermare la pianificazione, usare `sudo systemctl disable --now abx-nightly-snapshot.timer`. Non occorre riavviare il backend o Caddy. I dati pubblicati restano nella directory amministrativa. Il backup integrale è un passaggio temporaneo e non costituisce un backup di ripristino permanente.

## Verifiche locali

I test usano fixture sintetiche. Confrontano dati, scope, fonti e copertura dei sei tool sulla copia integrale e su quella minimizzata. Verificano anche le tabelle legacy, le società fuori perimetro, gli eventi non Live, l'assenza di marcatori privati nel file, i conteggi soppressi e gli ID sintetici. Il test del publisher apre una sorgente WAL, pubblica due versioni distinte e verifica che un fallimento lasci intatta la seconda versione e rimuova le copie di lavoro.

Il calendario è stato verificato passando da ora solare a ora legale e viceversa. Su Lightsail restano da verificare la prima esecuzione con il volume effettivo, i permessi di lettura SQLite e il tempo di acquisizione.
