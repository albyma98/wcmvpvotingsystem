# Accessibilità e interruzioni

## Stato statico prima del movimento

Rendere il risultato immediatamente nel DOM. Limitare i keyframe decorativi a `@media (prefers-reduced-motion: no-preference)`. I token rimangono definiti anche con preferenza ridotta. Per WAAPI in Vue creare `useFanMotion()` durante setup. Il composable verifica connessione dell’elemento, visibilità, preferenza e supporto. Per un effetto esterno gestire esplicitamente cancellazione e rimozione listener.

- Aggiornare subito `aria-pressed`, `aria-expanded` e il testo associato al campo. Un errore che richiede azione deve essere leggibile anche dopo la notifica. Evitare annunci per ogni evento remoto.
- Usare `role="status"` per conferme appropriate e `role="alert"` solo per errori rilevanti. Segnalare i contenuti in attesa con `aria-busy` sul contenitore. Rendere gli skeleton non interattivi ed esclusi dalla lettura.
- Conservare l’ordine dei nodi e la posizione del lettore. Non spostare il focus verso un toast. Impedire interazione con un pannello chiuso durante tutta la sua uscita. Verificare anche la restituzione del focus all’azione che lo ha aperto.
- Mantenere i controlli nativi con label e tasto Spazio. Nessun incentivo al consenso. Non attribuire un successo a un semplice montaggio.
- In modalità ridotta il laboratorio rende direttamente lo stato della fixture, evita il volo e disabilita seek e velocità. La preferenza di sistema ha precedenza. Cambiare preferenza durante una sequenza interrompe la riproduzione corrente senza avviare effetti retroattivi.

## Verifica manuale

Con tastiera e VoiceOver provare Tab, Shift+Tab, Invio, Spazio, Escape e accesso ai pulsanti del player. Controllare nomi e valori degli slider, focus visibile, copia, annunci di validazione e conferme prive di movimento. Provare cambio scheda e ritorno, tastiera iOS aperta, rotazione e zoom testo. Il test automatico dei controlli e il ridimensionamento dell’iframe non coprono un dispositivo fisico.
