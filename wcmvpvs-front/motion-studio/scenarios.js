// The reading time between states belongs to the lab, never to the product.
export const scenarios = [
  ['Loading Experience', [
    ['splash', 'Splash adattivo'], ['skeleton', 'Roster in attesa'], ['reveal', 'Home disponibile'],
    ['missions', 'Contenuti secondari'], ['notice', 'Errore recuperabile', 'error'],
  ]],
  ['MVP Experience', [
    ['organic', 'Selezione e riflesso'], ['swap', 'Invio'], ['flight', 'Voto confermato'],
    ['wallet', 'Saldo aggiornato'], ['flight', 'Ricevuta statica', 'reduced'],
  ]],
  ['Reward Experience', [
    ['seal', 'Missione completata'], ['bonus', 'Accredito di prova'], ['coins', 'Volo e accento wallet'],
    ['wallet', 'Saldo dopo il volo', 'static'], ['goal', 'Progressione e sblocco'],
  ]],
  ['Collectible Experience', [
    ['seal', 'Acquisto di prova'], ['collectible', 'Rivelazione'], ['stack', 'Apertura collezione'],
    ['reflection', 'Dettaglio'], ['stack', 'Ritorno alla griglia', 'static'],
  ]],
  ['Community Experience', [
    ['message', 'Messaggio ricevuto'], ['reaction', 'Reazione personale'], ['reaction', 'Aggiornamento remoto', 'remote'],
    ['ranking', 'Cambio posizione'], ['notice', 'Riconnessione'],
  ]],
  ['Authentication Feedback', [
    ['shake', 'Nickname non valido'], ['step', 'Verifica in corso'], ['icon', 'Nickname disponibile'],
    ['shake', 'Codice sintetico errato', 'otp'], ['checkbox', 'Checkbox'], ['stamp', 'Conferma di prova'],
  ]],
]
export const palettes = [
  ['Rosso', '#e42136', '#f4b827', '#fff6f5'], ['Blu', '#276ef1', '#fbb537', '#f2f6ff'],
  ['Verde', '#0ea574', '#ecc052', '#f1fff5'], ['Viola', '#9150ed', '#ffbc4c', '#fcf6ff'],
  ['Oro', '#e6a921', '#4b326d', '#fff9eb'],
]
export const sizes = [['Adatta'], ['360 × 800', 360, 800], ['390 × 844', 390, 844], ['430 × 932', 430, 932], ['Desktop', 1280, 800]]
export const kinds = { SHARED_PRIMITIVE: 'Primitiva condivisa', APPROXIMATION: 'Simulazione', REAL_COMPONENT: 'Componente reale' }
export const labels = ['Foundation', 'Interaction', 'Navigation', 'Loading', 'Reward', 'Community', 'Feedback', 'Sponsored']
