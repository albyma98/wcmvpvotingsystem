# ReportSpec V1

Un documento JSON descrive una composizione editoriale. I dati e i calcoli vivono in `dataset.json` e `analysis.json`. L’ordine delle sezioni e dei blocchi è libero. Copertina, indice, qualità e registro delle evidenze sono generati dal renderer. `executive` e `analytical` usano la stessa semantica dei dati.

```json
{
  "schemaVersion": "abx-studio-report/1",
  "title": "La stagione di Albatros",
  "subtitle": "Segnali misurati e priorità",
  "audience": "Direzione",
  "classification": "interno",
  "lang": "it",
  "mode": "executive",
  "sections": [{
    "title": "Acquisizione",
    "blocks": [
      { "type": "narrative", "kind": "evidence", "text": "La conversione osservata è {{id-reale-dal-dataset}}." },
      { "type": "kpi", "title": "Conversione", "entries": [{ "label": "QR gestiti", "ref": "id-reale-dal-dataset" }] }
    ]
  }]
}
```

Gli ID dell’esempio sono segnaposto. Usa gli ID effettivi dall’output del collector e dall’analisi deterministica. `classification` accetta `riservato`, `interno`, `condivisibile` ed è un’etichetta editoriale. `lang` accetta `it` ed `en`. La sezione può avere `pageBreak: true` per iniziare una pagina PDF.

| Blocco | Campi e condizioni |
|---|---|
| `narrative`, `insight`, `callout` | `kind` tra `evidence`, `interpretation`, `hypothesis`, `recommendation`, `methodology`, `limitation`. Usa `text` con `{{id}}` per citazioni numeriche. `refs` è facoltativo quando i riferimenti sono nel testo. Interpretazioni, ipotesi e raccomandazioni richiedono evidenze. |
| `kpi`, `table`, `ranking` | `title` e `entries` con `{label,ref}`. Per una tabella con più colonne usare `columns: [{key,label}]` e righe `{label,refs:{chiave:id}}`. |
| `line`, `area`, `bar`, `grouped-bar`, `sparkline` | `series: [{label,points:[{label,ref}]}]`. Mantieni l’ordine temporale. Usa categorie allineate quando confronti più serie. Ogni serie usa una definizione coerente e le serie condividono l’unità. |
| `stacked-bar`, `donut` | Parti disgiunte di una metrica additiva. Verifica che il grafico abbia una popolazione coerente e celle pubblicabili. |
| `scatter` | Ogni punto usa `ref` per y e `xRef` per x. Le due osservazioni appartengono alla stessa società, evento e finestra. Gli assi possono avere unità differenti. |
| `funnel` | Una serie con due punti dello stesso rapporto pubblicabile. Usa `component: "denominator"` per il primo e `component: "numerator"` per il secondo. |
| `heatmap` | Ogni punto usa anche `row` per l’etichetta della riga. Mantieni la stessa misura e unità per le celle confrontate. |
| `distribution` | Una serie di valori confrontabili. Il grafico calcola le frequenze a partire dai riferimenti. |
| `coverage` | Accetta riferimenti anche a osservazioni senza valore. Le celle mostrano il loro stato. |

I testi narrativi usano segnaposto per cifre, con evidenze separate per ipotesi e raccomandazioni. La guardia sintattica è affiancata dal controllo editoriale per affermazioni formulate a parole, comparabilità, causalità e riservatezza. Se un blocco fallisce la validazione, correggi il riferimento o usa una sezione di limiti e rigenera salvando lo stesso dataset.
