# Tracciamento esperienza tifoso `/slug/new`

Gli eventi espliciti dell'esperienza tifoso alimentano la raccolta interna
`/events/{eventId}/report-signals`. PostHog è escluso da `/:slug/new` e da `/new`
sui domini personalizzati, anche quando nel browser è conservato un consenso
precedente. L'avviso di consenso e il collegamento “Preferenze analisi” sono
stati rimossi.

## Percorsi coperti

| Area | Osservazioni |
| --- | --- |
| Home e navigazione | Inizio/caricamento riuscito o fallito, visita, ritorno nella stessa partita, pagina visibile/nascosta, uscita, apertura/chiusura sezioni, CTA cliccate e CTA realmente visibili. |
| MVP | Apertura, scelta del giocatore, richiesta di voto, voto confermato, cambio MVP confermato, errore e latenza, accredito del bonus confermato o fallito. |
| Giochi | Apertura del gioco, round iniziato/completato, modalità live/singola, risultato/punteggio, abbandono di un round iniziato, chiusura, premio accreditato o fallito. L'apertura della schermata iniziale non vale come round giocato. |
| Sponsor | Esposizione qualificata, clic sullo sponsor e visibilità del gioco sponsorizzato; ID pubblico e posizione, senza destinazione URL. |
| Registrazione/accesso | Avvio, passaggi, OTP richiesto/verificato o fallito, completamento e abbandono, senza contenuti dei campi. |
| Shop/profilo | Apertura shop e articolo, avvio/esito riscatto, equipaggiamento cornice, caricamento profilo/wallet/classifica, apertura/esito modifica profilo. |
| Feedback | Apertura, avanzamento, abbandono, invio confermato, errore; solo categorie delle risposte già previste, nessun testo libero. |
| Lotteria | Riga del codice visibile, clic per aprire il profilo, QR realmente visibile; nessun codice biglietto, contenuto QR o firma. |

Il contratto completo di nomi e proprietà è in
`wcmvpvs-front/src/fanAnalytics.js`; il backend applica la stessa lista chiusa e
gli stessi limiti tipizzati prima di memorizzare i dati. Gli eventi di successo
vengono emessi dopo la conferma dell'operazione, evitando di confondere un clic con
un risultato. Richieste asincrone di una società/partita precedente non vengono
attribuite al nuovo contesto.

## Tempo e ritorni

- `active_time`: intervalli fino a 15 secondi, solo con pagina visibile e attività
  recente; dopo 60 secondi di inattività il conteggio si interrompe.
- `visible_seconds`: tempo con pagina visibile, anche senza interazioni.
- `duration_ms`: durata trascorsa nella visita, distinta dal tempo attivo.
- `visit_returned`: nuova apertura/ripristino della stessa partita nel browser.
  Il contatore resta nella sessione della scheda. Non identifica con certezza una
  persona né un ritorno da un dispositivo diverso. Il conteggio non equivale al
  numero di presenti.

L'uscita usa invii keepalive, ma chiusura forzata del browser, assenza di rete e
blocco della telemetria possono causare osservazioni mancanti. Queste durate
restano misure del browser, non presenze certificate.

## Affidabilità della consegna

- **Errori temporanei** (assenza di rete, timeout, 408, 425, 429, 5xx): stessi ID,
  attesa crescente fino a 30 secondi e, dopo dieci errori consecutivi, di circa
  5 minuti. `Retry-After` viene rispettato fino a 10 minuti. Dopo 30 tentativi l'evento è scartato.
  Il tempo trascorso offline non consuma tentativi.
- **Rifiuti definitivi** (altri 4xx): il server salva il gruppo solo se tutti gli
  eventi sono validi. La risposta 400 indica in `rejected` posizione e motivo e in
  `server_time` l'ora del server. Il browser scarta solo quelli non validi. Con un
  server senza dettagli, divide il gruppo fino a isolarli.
- **Orologio errato**: se il server rifiuta un orario, tutti gli eventi in coda con
  lo stesso errore vengono corretti con un unico scarto e contrassegnati da
  `clock_corrected`. Ordine e intervalli restano invariati, anche se l'orologio
  cambia durante la visita. Dopo un'attesa la coda parte dagli eventi più recenti,
  che rivelano l'errore prima di salvare gli altri.
- **Limiti della correzione**: uno scarto entro 5 minuti in avanti o 30 giorni
  indietro è accettato e non viene corretto. Gli eventi già salvati non vengono
  riscritti: la continuità con quelli corretti dopo non è garantita, per esempio
  se la pagina si chiude con più gruppi in coda.
- **Risposte perse**: ogni evento mantiene il proprio ID e il server lo salva una
  sola volta per partita.

Gli scarti sono riportati nei metadati del primo evento utile come `dropped_rejected`,
`dropped_clock`, `dropped_overflow` e `dropped_expired`. Non alimentano KPI:

```sql
SELECT event_id,
       SUM(COALESCE(json_extract(metadata,'$.dropped_rejected'),0)) AS rifiutati,
       SUM(COALESCE(json_extract(metadata,'$.dropped_clock'),0))    AS orologio,
       SUM(COALESCE(json_extract(metadata,'$.dropped_overflow'),0)) AS coda_piena,
       SUM(COALESCE(json_extract(metadata,'$.dropped_expired'),0))  AS tentativi_esauriti
FROM engagement_report_signals GROUP BY event_id;
```

Sono indicativi, non un totale esatto. Per difetto: se il tifoso non invia altri
eventi dalla stessa scheda, il conteggio non arriva al server. Per eccesso: un evento
salvato la cui risposta è andata persa può risultare scartato se i tentativi
successivi falliscono. Un backend precedente ignora questi contatori.

### Ordine di deployment

1. **Backend**, poi verifica che `POST /events/{id}/report-signals` risponda 204 a un
   gruppo valido e 400 con `rejected` e `server_time` a uno non valido.
2. **Frontend**.

Il frontend precedente funziona con il backend nuovo come prima. Il frontend nuovo
funziona anche con il backend precedente, ma senza dettagli scarta gli eventi con
orario errato invece di correggerli e perde i contatori. In caso di rollback
l'ordine è inverso: prima il frontend, poi il backend. Non servono migrazioni.

## Privacy

La nuova esperienza non inizializza PostHog e non crea identificatori per questo
fornitore. Un'eventuale istanza avviata su un'altra pagina non può inviare eventi
da `/new` e la sua registrazione della sessione viene interrotta all'ingresso.
L'integrazione PostHog delle altre pagine resta separata.

I metadati delle misurazioni interne escludono nome/cognome, telefono, email,
OTP, nickname, testo digitato, token/sessioni di autenticazione,
URL/query/referrer, dati del biglietto o del QR.
I numeri del roster e dello sponsor sono ID pubblici; browser e dispositivo sono
categorie generiche. Il contratto non include coordinate, valori dei campi o
messaggi d'errore grezzi.

La raccolta interna mantiene l'identificazione tecnica già esistente, con device
hash per società e profilo verificato ricavato dal server. Le informative e la
versione di accettazione sono state aggiornate insieme alla rimozione di PostHog.

## Report e analisi

Gli eventi diagnostici nuovi vengono conservati, ma il report esistente continua
a usare solo i 13 tipi di segnale originali per audience, tempo stimato,
copertura, retention e attribuzione delle fonti dei 30 KPI. Un errore di caricamento
o un passaggio del modulo non amplia retroattivamente il denominatore del report.

`VITE_POSTHOG_KEY` non abilita il tracciamento sulla nuova esperienza. I test
verificano l'esclusione di PostHog anche con consensi salvati e nei cambi di
pagina, oltre ai contratti e alla consegna delle statistiche interne.
