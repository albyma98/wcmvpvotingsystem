# ABX Motion Studio

Laboratorio interno per ispezionare, riprodurre e verificare il movimento di ArenaBoostX. La home di riferimento è `/:slug/new`. Le prove usano dati sintetici. Nessuna azione produce voti, acquisti, crediti, OTP o misurazioni.

## Avvio locale

Usare Node compatibile con Vite 7 (20.19+ o 22.12+, collaudato con Node 24) e il lockfile del frontend. Partire dalla radice del repository.

```sh
cd wcmvpvs-front
npm ci
node motion-studio/serve.mjs
```

Omettere `npm ci` se le dipendenze sono già ripristinate. Aprire [127.0.0.1:4175](http://127.0.0.1:4175/). Fermare con Ctrl+C. Riavviare dopo aver modificato il codice. Il comando esegue una build isolata in una directory temporanea e serve soltanto il risultato. Non richiede .env, account o backend.

Per una preview remota in un ambiente con inoltro **privato** delle porte usare `node motion-studio/serve.mjs --host` e la preview della porta 4175, percorso `/`. Usare un tunnel locale autenticato se il proxy non conserva host e percorsi. `--host` ascolta su tutte le interfacce. Evitarlo su reti pubbliche. Il laboratorio contiene frammenti di sorgente. Nessun deploy o collegamento pubblico è previsto.

## Percorso di verifica per il founder

1. In **Playground**, selezionare Collectible Reveal. Fare Replay a 0,5×, trascinare il cursore sulla timeline, scegliere una traccia e cambiare la durata. Il parametro originale rimane visibile. Reset ABX ripristina tempi e velocità della demo.
2. Cambiare il colore del club e passare a 390 × 844. Il riquadro dimensiona una pagina isolata e la scala per farla entrare nel pannello. Non emula GPU, touch, tastiera, safe area o Safari.
3. In **Dettagli** leggere trigger, limiti e sorgenti. In **Codice** copiare un esempio o la regola originale. JSON scarica un confronto locale. Non applica modifiche.
4. In **Scenario Lab**, selezionare uno dei sei flussi e premere “Riproduci sequenza”. Ciascun passo può essere aperto separatamente. La pausa di lettura tra passi è solo didattica. Ridotto mostra i risultati statici anche nelle sequenze.
5. In **Registry**, filtrare le voci e aprire il relativo esempio. `/` attiva la ricerca, Escape richiude prima l’espansione, poi l’anteprima. Le icone con lucchetto segnalano superfici commerciali protette.

## Manuale

- [Architettura e limiti](ARCHITECTURE.md)
- [Catalogo generato](MOTION_REGISTRY.md) e [registro JavaScript](../../wcmvpvs-front/motion-studio/registry.mjs)
- [ABX Motion Guidelines](MOTION_GUIDELINES.md)
- [Come aggiungere una nuova animazione ad ArenaBoostX](CONTRIBUTING.md)
- [Governance commerciale](COMMERCIAL_GOVERNANCE.md)
- [Accessibilità](ACCESSIBILITY.md) e [budget prestazionale](PERFORMANCE_BUDGET.md)
- [QA e comandi di test](TESTING.md)
- [Changelog](CHANGELOG.md)

## Uso con agenti AI

I due adattatori leggono la stessa [guida operativa](CONTRIBUTING.md). Aprire il repository dalla radice in un client che supporti le skill di progetto. In Claude Code usare `/abx-motion verifica il cambio di posizione nella classifica`. In Codex usare `$abx-motion verifica il comportamento ridotto del sigillo`. L’eventuale scelta automatica dipende dal client, dalla descrizione e dalla configurazione locale. Se la skill non compare, leggere direttamente la guida. Nessuna istruzione globale è necessaria.
