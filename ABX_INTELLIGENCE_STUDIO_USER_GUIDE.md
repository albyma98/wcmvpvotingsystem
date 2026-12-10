# ABX Intelligence Studio · Guida d’uso

## Avvio locale

Apri il checkout nella cartella del repository. Studio richiede Node.js 22 o successivo. PDF richiede Chromium, Chrome o Microsoft Edge installato. Le demo richiedono anche il toolchain Go indicato da `abx-mcp/go.mod` e il checkout con Level 2A.1. Studio funziona senza `npm install`. [Modulo](abx-intelligence-studio/package.json)

Per il founder con l’alias SSH già configurato, salva il seguente file in `abx-intelligence-studio/studio-connection.local.json`. Il file è escluso da Git. Usa la chiave attraverso il normale client SSH e conserva le credenziali fuori da Studio. L’opzione `BatchMode=yes` evita che una richiesta interattiva interrompa la raccolta.

```json
{
  "transport": "stdio",
  "command": "ssh",
  "args": ["-T", "-o", "BatchMode=yes", "arenaboostx-mcp"],
  "timeoutMs": 15000
}
```

Usa solo una configurazione creata e controllata dal founder. `command` e `args` appartengono al file di connessione locale e non vanno copiati da una risposta MCP o dal ReportPlan. Su Windows, se `ssh` risolve a un client diverso da quello configurato, usa il percorso dell’eseguibile OpenSSH autorizzato. L’alias, la chiave e il comando forzato lato server sono quelli già previsti dal [README MCP](abx-mcp/README.md).

## Claude Code, Codex e mobile

- **Claude Code.** Apri Claude Code dalla radice del checkout e usa `/abx-report Generami un PDF approfondito sul trend di acquisizione della società negli ultimi tre mesi.` La skill di progetto è stata predisposta per Claude Code `2.1.337`, la versione rilevata in locale. [Skill del progetto](.claude/skills/abx-report/SKILL.md) · [Documentazione Claude Code](https://code.claude.com/docs/en/skills)
- **Codex.** Chiedi `Usa abx-intelligence-studio/skills/workflow.md per generare il report sulla copertura Matchday della stagione`. Per l’invocazione `$abx-report` è disponibile la skill da copiare in `.agents/skills/abx-report/SKILL.md` per questo progetto o nella directory utente delle skill. Riapri il client se il catalogo locale non si aggiorna. [Skill Codex](abx-intelligence-studio/skills/codex/abx-report/SKILL.md) · [Documentazione Codex](https://developers.openai.com/codex/skills)
- **Claude Mobile.** Il connettore MCP privato configurato e autorizzato via Auth0 può leggere e interpretare i dati disponibili sul dispositivo. Il comando locale e i binari di Studio richiedono una sessione desktop in grado di eseguire il checkout e Chromium. La procedura mobile esistente riguarda MCP. Per rendere disponibile l’intero workflow da mobile servirebbero capacità di esecuzione e consegna file nel client o un renderer remoto autorizzato. [Runbook Mobile Access](abx-mcp/deploy/mobile-access/README.md)

## Flusso a riga di comando

I comandi seguenti partono dalla radice del checkout. `report-plan.json` e `report-spec.json` sono input preparati dall’assistente, da salvare dentro l’area locale ignorata. Il nome di run è nuovo per ogni raccolta. Dopo `collect` il dataset resta riutilizzabile offline. [ReportPlan](abx-intelligence-studio/contracts/plan.schema.json) · [Dataset](abx-intelligence-studio/contracts/dataset.schema.json) · [ReportSpec](abx-intelligence-studio/contracts/report-spec.md)

```text
node abx-intelligence-studio/studio.mjs discover --connection abx-intelligence-studio/studio-connection.local.json
node abx-intelligence-studio/studio.mjs collect --connection abx-intelligence-studio/studio-connection.local.json --plan REPORT_PLAN.json --run 2026-12-08_report-societa
node abx-intelligence-studio/studio.mjs analyze --run 2026-12-08_report-societa
node abx-intelligence-studio/studio.mjs render --run 2026-12-08_report-societa --spec REPORT_SPEC.json
node abx-intelligence-studio/studio.mjs verify --run 2026-12-08_report-societa
```

Per iterare sui calcoli dopo aver letto il dataset usa `analyze --calculations CALCULATIONS.json`. L’override viene archiviato nella run. Per rigenerare un formato cambia lo spec e usa `render --formats html,pdf,json,csv` con il sottoinsieme desiderato. Apri i file elencati in `validation.json`. Per registrare un PDF effettivamente ispezionato usa `review --run NOME --note "Tutte le pagine controllate"`. Tu e l’assistente potete lavorare sulla composizione anche quando la connessione MCP non è attiva.

I report aziendali stanno in `abx-intelligence-studio/reports/`. Una run conserva `report-plan.json`, `dataset.json`, `analysis.json`, `report-spec.json`, `validation.json` e i formati selezionati. Mantieni la directory accessibile soltanto al founder. Su Windows verifica gli ACL della directory padre. Conserva nel piano il quesito operativo depurato da dati personali. Per condividere estratti aziendali con terzi controlla l’autorizzazione e le evidenze con il destinatario previsto.

## Leggere correttamente i risultati

Con il registro `abx-analytics-2a.3` puoi chiedere un riepilogo per società con votazioni MVP, impression sponsor misurate, avvii di gioco osservati e ore attive misurate. Specifica le gare e il destinatario. Studio usa la copertura di ciascun valore per decidere quali totali presentare. [Registro delle metriche](ABX_METRIC_REGISTRY.md)

- Le date sono incluse a sinistra ed escluse a destra, nel calendario Europe/Rome. Per l’intera stagione il collector divide la richiesta in finestre disgiunte di massimo 90 giorni; i mesi completi restano interi. Per le ultime gare usa `lastEvents` entro una finestra dichiarata.
- Le medie pesate usano componenti pubblicate. Unici per gara, coorti soppresse e mesi senza osservazioni mantengono lo stato di origine. KPI materializzati e KPI Engagement Report approvati hanno identificatori distinti. I risultati numerici hanno riferimenti nella sezione delle fonti.
- Se la generazione cambia con un piano fissato, aggiorna discovery e definizioni e parti con una run nuova. Se un codice manca, restringi il report alle evidenze disponibili e documenta la domanda aperta. Un errore di accesso non dimostra l’assenza di dati.
- Chiama `verify` prima della consegna. Per un PDF con stato `pending`, controlla impaginazione, titoli, scale dei grafici, legenda, tabelle, riferimenti e qualità del testo. Le interpretazioni, ipotesi e raccomandazioni vanno rilette nel contesto aziendale.

## Demo e formati

Esegui `node abx-intelligence-studio/demo/run.mjs --date 2026-12-08 --suffix prova` per generare le cinque demo. Il comando usa solo fixture sintetiche create in una directory temporanea, poi le legge dal server MCP Go su stdio. Seleziona un caso con `--only matchday`, `season`, `comparative`, `executive` o `exploration`. Usa `--resume` per riutilizzare i dataset demo già raccolti. Per specificare le installazioni locali imposta `ABX_STUDIO_BROWSER` al percorso del browser e `ABX_STUDIO_GO` al percorso del compilatore Go. [Risultati delle prove](ABX_INTELLIGENCE_STUDIO_TEST_RESULTS.md)

Il PDF è pensato per la lettura, l’HTML è autonomo e navigabile, JSON conserva anche la copertura e CSV contiene le sole osservazioni numeriche pubblicabili. Excel può importare direttamente il CSV UTF-8. XLSX, PPTX e DOCX richiedono ulteriori adapter di esportazione.
