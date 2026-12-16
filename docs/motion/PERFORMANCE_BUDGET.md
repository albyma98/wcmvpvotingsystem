# Budget prestazionale

## Perimetro dello Studio

Il budget aggiuntivo ammesso nella home per il solo laboratorio è **zero** moduli, byte, richieste, listener e nodi. La verifica principale combina l’elenco dei moduli Rollup e il confronto di nomi e contenuti di tutti i file emessi. Due build identiche permettono di escludere l’introduzione di codice o asset del laboratorio in quei file. Non sono una nuova misura di Web Vitals o della rete in un palazzetto.

Il registro e il parsing dei sorgenti vivono nella build separata. Lo Studio monta una demo alla volta. Un solo player aggiorna la timeline durante la riproduzione. Chiudere la preview libera il frame. Una dipendenza aggiuntiva nel percorso fan richiede una nuova valutazione anche se non compare subito a schermo.

## Cambi produttivi futuri

Conservare la build di riferimento prima delle modifiche, lockfile, browser, fixture, viewport, configurazione CPU e rete. Alternare le versioni con una pagina per volta. Almeno dieci campioni per condizione principale, rete rapida e lenta a cache fredda e calda e CPU 3×. Annotare esattamente latenza e banda, anomalie, mediana, minimo, massimo e P90.

- FCP e ultimo LCP osservato fino alla prima interazione. Registrare il candidato.
- TTI MVP dal navigation start al primo momento con prerequisiti confermati, candidato e azione utilizzabili e privi di occlusioni. Distinguere le sessioni senza votazione abilitata. Non usare `home_ready` come proxy.
- TBT diagnostico come somma di `max(0, durata − 50 ms)` sui long task nella finestra dichiarata FCP–TTI MVP. Riportare anche numero e durata totale.
- CLS per finestre di sessione con gap massimo di 1 s e durata massima di 5 s escludendo input recente. Obiettivo di controllo 0,1.
- Byte e richieste fino al TTI, tempo di prima disponibilità effettiva degli sponsor e latenza di apertura delle superfici toccate.

Indagare scostamenti ripetibili superiori al 5% insieme alla differenza assoluta e alla variabilità. Preferire transform e opacity, evitare filtri estesi, loop decorativi, will-change permanente e prefetch non motivato. Preservare Save-Data, caricamento differito, protezioni delle risposte obsolete e priorità commerciale. Nessuna promessa di equivalenza tra laboratorio, benchmark sintetico e produzione.
