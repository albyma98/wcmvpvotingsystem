# ArenaBoostX Intelligence Studio · Design system

L’identità riprende il navy e il verde petrolio del report Engagement e il viola del Master Admin. La copertina usa il nome ArenaBoostX e un segno vettoriale geometrico locale. L’impaginazione non carica asset aziendali parametrizzati, font remoti o risorse di rete. [Report Engagement](wcmvpvs-front/src/engagementReportPdf.js) · [Master Admin](wcmvpvs-front/src/master-v2/master.css) · [Marchio nel frontend](wcmvpvs-front/src/master-v2/MasterWorkspace.vue)

## Identità visiva

| Ruolo | Colore | Applicazione |
| --- | --- | --- |
| Navy | `#0E2139` | Copertina, valori principali, intestazioni |
| Inchiostro | `#1B2334` | Testo e tabelle |
| Viola | `#5632C6` | Indice, linee di sezione, rimandi e prima serie |
| Petrolio | `#0C7865` | Raccomandazioni e seconda serie |
| Blu, rame e prugna | `#245E9C`, `#9C3D21`, `#654565` | Serie e stati aggiuntivi |
| Grigio neutro | `#F3F6F9`, `#DCE3EB`, `#536176` | Superfici, righe e metadati |
| Ambra | `#805314` | Ipotesi, limiti e copertura parziale |

La tipografia usa Aptos o Segoe UI con fallback Noto Sans, Arial e `sans-serif`. Le cifre tabulari tengono allineati i prospetti. La gerarchia usa un titolo di copertina, titoli di sezione ancorati all’indice, titoli di blocco e metadati di provenienza con corpo ridotto. La griglia HTML ha larghezza massima di 62 rem e riduce i margini sugli schermi stretti. I PDF usano A4, copertina a pagina intera, margini laterali di 17 mm e intestazioni e numerazione nel margine delle pagine interne. Tabelle, schede e grafici evitano interruzioni dentro i singoli componenti. [Foglio di stile](abx-intelligence-studio/src/report.css)

## Modalità editoriali

**Executive.** Titoli più ampi e schede di sintesi in evidenza. La prima sezione può raccogliere esiti e implicazioni, mentre le successive collegano confronti, criticità e raccomandazioni alle evidenze disponibili.

**Analytical.** Titoli e tabelle più compatti con la stessa gerarchia. La composizione può dare priorità a popolazione, metodo, granularità, qualità e definizioni. La densità varia per il report e le interruzioni di pagina possono essere richieste per sezione.

Ogni copertina riporta periodo, generazione, registro, profilo, classificazione, eventuale destinatario e timestamp disponibili. Le fixture sono marcate in copertina e a piè di report. Il renderer distingue evidenza, interpretazione, ipotesi e raccomandazione e aggiunge limiti, fonti e definizioni utilizzate. Le classificazioni sono etichette editoriali. La condivisione esterna richiede l’autorizzazione del founder.

## Componenti e scale

| Componente | Dati e regole |
| --- | --- |
| Schede, tabelle, ranking | Valori e unità dal dataset o dall’analisi ricalcolata. Il ranking richiede metrica, definizione e granularità confrontabili. Gli stati accompagnano le celle. |
| Linea, area, sparkline | Serie ordinate per dati temporali quando disponibili. Un’assenza interrompe il tratto. L’area parte dallo zero, mentre la linea indica la scala dell’intervallo osservato. |
| Barre, raggruppate e impilate | Base zero e unità comuni. L’impilamento richiede additività e componenti disgiunti, senza rappresentare come totali le categorie incomplete. |
| Donut | Fino a cinque parti non negative, disgiunte e additive, con una sola unità e definizione. Richiede tutte le parti pubblicate e un totale positivo. |
| Scatter | Coppie di osservazioni con la stessa società, gara e finestra. Mostra una distribuzione congiunta utilizzabile per esplorare associazioni. |
| Funnel | Due passaggi dello stesso rapporto percentuale, dal denominatore al numeratore pubblicato. Componenti con provenienze diverse restano fuori. |
| Heatmap, copertura | Palette e scala per i valori della heatmap. Simboli e legenda etichettata distinguono gli stati della copertura. |
| Distribuzione | Istogramma deterministico con estremi leggibili e frequenze ricostruibili dagli input referenziati. |

Tratti, simboli, etichette e stati accompagnano il colore. I grafici SVG hanno nomi accessibili e prospetti HTML espandibili. Annotazioni facoltative citano un punto presente nel grafico. Quando non ci sono valori pubblicabili il blocco mostra una nota e i riferimenti. In stampa le definizioni e le fonti restano consultabili nell’appendice del report. [Componenti grafici](abx-intelligence-studio/src/charts.mjs)

## Output e verifica

HTML autosufficiente con navigazione per ancora, CSS incorporato e SVG deterministici. Chromium, Chrome o Edge stampano lo stesso HTML in un profilo temporaneo locale. L’uso di un singolo layout elimina una seconda implementazione per il PDF. Impostare `ABX_STUDIO_BROWSER` col percorso assoluto del browser se quello installato non viene rilevato. CSV UTF-8 con BOM, campi testuali con quoting e mitigazione delle formule foglio di calcolo. JSON conserva separatamente gli stati e la provenienza di ogni riga. L’esportazione XLSX resta opzionale e rinviata, perché le dipendenze disponibili nel perimetro locale non includono un writer XLSX e il CSV copre già l’uso in foglio di calcolo. [Renderer](abx-intelligence-studio/src/render.mjs)

Il rendering verifica il dataset, riesegue i calcoli derivati e controlla i riferimenti del `ReportSpec` e dell’HTML. Nel testo narrativo i numeri entrano tramite `{{id}}`; ipotesi, interpretazioni e raccomandazioni citano osservazioni o calcoli. La classificazione semantica della prosa e l’impaginazione effettiva restano controlli editoriali. La verifica automatica PDF accerta la struttura, la fine del file e la presenza di più pagine. Lo stato visivo rimane `pending` finché il client non apre il PDF o tutte le pagine rasterizzate e conferma leggibilità, margini e assenza di contenuti tagliati. [Test del renderer](abx-intelligence-studio/test/render.test.mjs)
