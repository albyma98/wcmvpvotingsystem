import { files, read, css, transition as tr, play, native, tokens, ms } from './sources.mjs'

const categories = ['Foundation', 'Interaction', 'Navigation & Spatial', 'Loading & Progressive',
  'Reward', 'Community', 'Contextual Feedback', 'Sponsored Signature']
const real = 'REAL_COMPONENT', shared = 'SHARED_PRIMITIVE', approx = 'APPROXIMATION'
const primitive = 'Primitiva', composite = 'Sequenza', legacy = 'Preesistente', protectedStatus = 'Protetta'
const home = 'views/FanLiveCento.test.js', motion = 'fanLiveMotion.test.js', chat = 'match-chat/MatchChatDialog.test.js'
const auth = 'components/FanRegistrationPromptModal.test.js', art = 'components/FanCollectibleArtwork.test.js'
const sponsor = 'sponsorAnalytics.test.js'
const entries = []
let category
function add(id, name, intensity, preview, trigger, description, tracks, example, options = {}) {
  const { status = 'Contestuale', tests = [home], native = false, ...details } = options
  const protectedEntry = status === protectedStatus
  const sources = [...new Set([...tracks.map(t => t.file), ...(options.dependencies || [])])].map(key => files[key])
  const components = sources.filter(f => f.endsWith('.vue'))
  const technologies = [...new Set(tracks.map(t => t.technology))]
  const managed = technologies.includes('WAAPI')
  const editable = tracks.length && !native && !protectedEntry
  for (const [i,t] of tracks.entries()) {
    t.editable = !!editable && (t.technology !== 'Transition' || i === 0) && !['feedback-check','gold'].includes(t.name)
    if (t.editable && t.keyframes) t.factor = 1
  }
  entries.push({
    id, name, category, description, status, intensity: 'L' + intensity, trigger, example,
    preview, tracks, protected: protectedEntry, seek: !!editable, technologies,
    duration: Math.max(0, ...tracks.map(t => t.delay + t.duration + (t.stagger || 0) * ((t.count || 1) - 1))),
    easing: [...new Set(tracks.map(t => t.easing))], properties: [...new Set(tracks.flatMap(t => t.properties))],
    sources, consumers: [...new Set([...components, files.home])],
    parameters: editable ? ['duration', 'delay', 'easing', 'speed', ...(tracks.some(t => t.factor) ? ['factor'] : []), ...(tracks.some(t => t.stagger) ? ['stagger'] : [])] : [],
    reduced: managed ? 'Stato finale senza WAAPI. Annullare al cambio preferenza.' : 'Media query, contenuto statico e azioni subito disponibili.',
    cleanup: 'Rimozione del nodo o della classe. Nessuna coda al nuovo stato.',
    interrupt: managed ? 'Annullare il precedente effetto sullo stesso elemento.' : 'Il nuovo stato sostituisce il precedente.',
    commercial: protectedEntry ? 'Protetta. Vietati retiming, tracking sintetico e compensazioni.' : 'Fuori dai placement misurati. Nessuna impression.',
    economy: category === categories[4] ? 'Solo dati confermati. Nessun accredito o possesso prodotto dalla timeline.' : 'Nessuna mutazione economica.',
    accessibility: 'Conservare testo, focus e azioni anche senza effetto.',
    reuse: status === primitive ? 'Riusa la primitiva alla sorgente.' : 'Solo nel contesto indicato.',
    tests, ...details,
  })
}
const trans = (file, selector, ...props) => props.map(p => tr(file, selector, p))
const effects = (...names) => names.map(n => css(n))
const wa = { dependencies: ['motion'], tests: [motion, home],
  cleanup: 'useFanMotion libera al finish/cancel, hidden, cambio preferenza e scope dispose.' }
const authMotion = { ...wa, tests: [auth, motion], consumers: [files.RegistrationPromptModal] }

category = categories[0]
add('foundation', 'Motion Foundation', 0, shared, 'Contesto .cento-root o .fan-auth.fan-community',
  'Token di durata, curve e stagger ereditati. L0–L5 è una scala di governance. Le preferenze di sistema prevalgono.', [],
  '<div class="cento-root"><span class="fan-reveal">Pronto</span></div>',
  { status: primitive, dependencies: ['css', 'motion'], tests: [motion, home], reduced: 'I token restano leggibili. I consumer applicano la preferenza.',
    cleanup: 'CSS scoped. useFanMotion.cancel su cambio di visibilità, preferenza e smontaggio.' })

category = categories[1]
add('press', 'Tactile Press', 1, shared, 'Pressione di una scorciatoia abilitata',
  'Area attiva estesa. Rilascio elastico, colori separati.', [
    tr('css', ':enabled:active', 'transform', { name: 'Press' }),
    ...trans('css', '.home-shortcut', 'transform', 'background-color', 'border-color').map(t => ({ ...t, delay: ms(tokens['--fan-press']), name: 'Release ' + t.properties[0] })),
  ], '<div class="home-scroll"><button class="home-shortcut">Gioca</button></div>',
  { status: primitive, native: true, description: 'Durata esemplificativa con rilascio dopo un press. In uso dipende dal dito. Premi la CTA.' })
add('swap', 'Text State Swap', 2, shared, 'Nuova chiave di stato o domanda', 'Il testo entrante assume subito la semantica. Uscente nascosto.',
  trans('css', 'fan-swap-enter-active', 'transform', 'opacity'), '<Transition name="fan-swap"><span :key="state">{{ state }}</span></Transition>',
  { status: primitive, native: true, consumers: [files.home, files.MvpPlayerCarousel] })
add('icon', 'Icon Swap', 2, shared, 'Cambio esito della verifica nickname', 'Sostituzione dell’icona di stato.',
  [play('motion', 'swap', 'play(el, [\n')], 'const motion = useFanMotion()\nmotion.swap(statusIcon.value)', { ...authMotion, status: primitive })
add('shake', 'Error Shake', 2, shared, 'Validazione negativa del campo', 'Un solo accento orizzontale per errore. Escludere guasti di rete.',
  [play('motion', 'shake', 'play(el, [0,')], 'const motion = useFanMotion()\nmotion.shake(input.value)',
  { ...authMotion, status: primitive, consumers: [files.home, files.RegistrationPromptModal], accessibility: 'Errore persistente associato al campo. Non spostare il focus.' })
add('checkbox', 'Checkbox Check', 2, shared, 'Variazione del consenso', 'Accento simmetrico sul controllo nativo.',
  [play('RegistrationPromptModal', 'check', 'motion.play(event.target')], '<input type="checkbox" @change="onChange">', authMotion)
add('rows', 'Row Press', 1, approx, 'Tap riga o focus nickname', 'Transizioni locali della home, incluse le varianti di bordo.',
  [...trans('home', '.row-item', 'transform', 'border-color'), tr('home', '.nick-input', 'border-color')], '<button class="row-item">Profilo</button>',
  { status: legacy, reduced: 'Verificare il singolo selettore legacy. Studio statico.' })

category = categories[2]
add('sheet', 'Fluid Bottom Sheet', 3, approx, 'Apertura o chiusura pannello', 'Backdrop parallelo. Visibility passa a hidden solo a fine uscita.',
  [tr('home', '.overlay', 'opacity'), tr('home', '.sheet', 'transform'), tr('home', '.sheet', 'visibility')],
  '<div class="overlay" :class="{open}"></div>\n<section class="sheet" :class="{open}">…</section>',
  { status: composite, native: true, cleanup: 'Cancellare l’uscita alla riapertura. Inert e pointer events proteggono il pannello chiuso.',
    accessibility: 'Escape, ritorno focus, scroll interno. Non riattivare il footer coperto.' })
const flip = native('CollectionPanel', 'card', /card\.animate\([\s\S]*?duration: (\d+) \+ i \* \d+, easing: '([^']+)'/, ['transform'], [0, 1])
const increment = +read('CollectionPanel', /duration: \d+ \+ i \* (\d+)/)
add('stack', 'Card Stack · FLIP', 3, real, 'Espansione o chiusura dei ricordi', 'Prime tre carte. Aumenta la durata per indice, senza ritardo iniziale.',
  [0, 1, 2].map(i => ({ ...flip, name: 'Carta ' + (i + 1), duration: flip.duration + i * increment })),
  '<FanCollectionPanel registered :collection="collection" />', { native: true, tests: ['components/FanCollectionPanel.test.js', home],
    cleanup: 'Cancellare le animazioni sulle carte a cambio deck e unmount. Mantenere il focus nella collezione.' })
add('reflection', 'Card Reflection', 2, shared, 'Hover reale o focus-visible del ricordo', 'Luce singola sul ricordo. Nel laboratorio il passaggio è attivato dal player.',
  effects('card-reflection'), '<button><FanMatchCard :memory="memory" /></button>', { tests: ['components/FanMatchCard.test.js', art] })
add('shop', 'Shop Card Tilt', 2, approx, 'Interazione con il ricordo', 'Varianti locali di rotazione e pressione nelle due superfici.',
  [tr('home', '.shop-artwork', 'transform'), tr('CollectionPanel', '.memory-open', 'transform')], '<FanMatchCard :memory="memory" />',
  { tests: [art, home] })

category = categories[3]
add('splash', 'Adaptive Splash', 2, real, 'Ingresso home', 'Minimo ' + read('HomeSplash', /elapsed'\), (\d+)/) +
  ' ms, recupero dopo 12 s. Timeline di un giro dello spinner, non del bootstrap.', effects('splash-spin'),
  '<FanHomeSplash :colors="colors" :name="club" @minimum-duration-elapsed="ready" />',
  { consumers: ['App.vue'], dependencies: ['loading', 'assets'], native: true, cleanup: 'Entrambi i timeout rimossi allo smontaggio.' })
add('skeleton', 'Skeleton Shimmer', 2, real, 'Roster non ancora disponibile', 'Sweep su geometria riservata. Un ciclo in preview.',
  effects('fan-sweep'), '<FanSkeleton kind="roster" />',
  { status: primitive, tests: [home, 'fanHomeAssets.test.js'], accessibility: 'Placeholder aria-hidden. Stato busy sul contenitore, nessun controllo fittizio.' })
add('reveal', 'Progressive Reveal', 2, shared, 'Prima disponibilità dei dati', 'Una sola apparizione per mount, senza rimontare al polling.',
  effects('fan-content-in'), '<section v-if="ready" class="fan-reveal">…</section>', { status: primitive, dependencies: ['loading'] })
add('missions', 'Mission Grid', 3, shared, 'Catalogo attivo', 'Ingressi per indice, qui su tre elementi. Press e artwork rispondono separatamente.',
  [css('mission-card-in', { count: 3, stagger: ms(tokens['--fan-stagger']) }), ...trans('home', '.mission-card', 'transform', 'border-color', 'box-shadow'),
    tr('home', '.mission-card-artwork', 'transform')], '<div class="mission-grid is-active"><button class="mission-card">…</button></div>')
add('slot', 'Home Slot', 2, approx, 'Scambio contenuto inline', 'Uscita prima dell’ingresso, con blocco dei tap in uscita.',
  [...trans('home', '.home-slot-leave', 'transform', 'opacity'),
    ...trans('home', '.home-slot-enter', 'transform', 'opacity').map(t => ({ ...t, delay: tr('home', '.home-slot-leave', 'opacity').duration }))],
  '<Transition name="home-slot" mode="out-in">…</Transition>', { native: true })

category = categories[4]
const seal = (delay = 0) => [css('seal-in', { delay }), css('seal-check', { delay: delay + css('seal-check').delay })]
const medal = (delay = 0) => [
  css('seal-in', { delay, duration: +read('RewardSeal', /animation-duration: (\d+)ms/) }),
  css('fan-foil-pass', { delay: delay + +read('RewardSeal', /--foil-delay: calc.* \+ (\d+)ms/) }),
]
add('collectible', 'Collectible Reveal', 4, shared, 'Acquisizione confermata di un nuovo oggetto',
  'Ingresso del ricordo, riflesso diagonale e sigillo. Lo Studio usa la carta reale su una superficie isolata.',
  [...effects('collectible-light', 'collectible-arrival', 'fan-foil-pass', 'collectible-title'), ...seal(+read('home', /--seal-delay: (\d+)ms/))],
  '<FanMatchCard :memory="memory" />\n<span v-if="collectibleMotion" class="fan-foil" aria-hidden="true"></span>',
  { status: composite, dependencies: ['MatchCard'], tests: [home, art], interrupt: 'Stop alla chiusura, cambio contesto o preferenza. Non ripetere sul dettaglio.' })
add('foil', 'Fan Foil', 4, shared, 'Nuovo premio su superficie ritagliata', 'Un solo riflesso, senza intercettare tap.',
  effects('fan-foil-pass'), '<span class="fan-foil" aria-hidden="true"></span>', { status: primitive, consumers: [files.home, files.RewardSeal] })
add('organic', 'Organic Shimmer', 4, real, 'Candidato stabile nel carosello', 'Riflesso più tilt del solo ritratto. Il wrapper conserva la geometria di misura.',
  [...effects('foil-pass', 'portrait-settle'), ...trans('MvpPlayerCarousel', '.mvp-carousel__player', 'transform', 'border-color')],
  '<MvpPlayerCarousel :players="players" :selected-player-id="id" @select="select" />',
  { native: true, cleanup: 'Eliminare il timer di assestamento e il foil in invio. Stop al cambio di selezione.' })
add('frame', 'Avatar Frame', 4, real, 'Montaggio cornice, poi eventuale hover o focus', 'Due trigger distinti. Il riflesso segue il puntatore compatibile.',
  effects('frame-equip', 'avatar-reflection'), '<FanAvatar name="Ari" framed />', { native: true, tests: [art, home] })
add('seal', 'Reward Seal', 2, real, 'Conferma visiva', 'Success Check con tratto SVG su sigillo.',
  seal(), '<FanRewardSeal :animate="confirmed" />', { status: primitive, consumers: [files.home, files.RewardGoal, files.CollectionPanel, files.Notice] })
add('medal', 'Achievement Unlock', 4, real, 'Nuovo superamento della soglia Tifoso Attivo', 'Variante medaglia inline, solo su un passaggio reale.',
  medal(), '<FanRewardSeal medal :animate="cue.animate" />', { status: primitive, tests: [home, 'fanJourney.test.js'] })
add('goal', 'Reward Goal', 4, real, 'Progressione confermata con sblocco', 'Barra, medaglia e check. Il valore accessibile precede il movimento.',
  [css('goal-fill'), ...medal(+read('RewardGoal', /--seal-delay: (\d+)ms/)), ...seal(+read('RewardGoal', /goal-check \{ --seal-delay: (\d+)ms/))],
  '<FanRewardGoal :progress="progress" :cue="cue" />',
  { status: composite, tests: ['fanJourney.test.js', home], economy: 'Monete guadagnate, non saldo spendibile o punti. Niente replay alla riapertura.' })
add('coins', 'Coin Flight', 4, shared, 'Bonus confermato nel pannello risultato', 'Sei traiettorie verso il wallet dopo il pannello. Coordinate sintetiche.',
  [css('coin-fly', { count: +read('home', /coinFlights\.value = Array\.from\(\{ length: (\d+)/), stagger: +read('home', /animationDelay: .\$\{index \* (\d+)/) }), css('wallet-pop')],
  'if (rewardCue.value?.animate) animateEarnedCoins()',
  { status: composite, cleanup: 'Revisione e visibilità ricontrollate dopo nextTick e apertura. Pulizia a 1100 ms o alla chiusura.' })
add('wallet', 'Living Wallet', 3, shared, 'Cambio effettivo del saldo', 'Number Pop-in verticale con verso inverso in addebito. Nessuna interpolazione numerica.',
  effects('balance-change'), '<span class="wallet-amount" :key="totalCoins" :class="walletMotion">{{ totalCoins }}</span>',
  { interrupt: 'Ultima variazione soltanto. Niente pop durante il volo, a idratazione o valore invariato.' })
add('bonus', 'Reward Choreography', 4, shared, 'Bonus nel risultato MVP', 'Accento locale. Il volo è condizionale e può partire dopo la guardia di 760 ms. Vedi scenario C.',
  [css('mvp-reward-pop'), css('mvp-invite-shine', {}, 1), css('mvp-copy-in')], '<div class="vote-result-bonus has-reward-motion">…</div>',
  { status: composite })
add('feedback', 'Feedback Finale', 4, approx, 'Ultima risposta salvata', 'Accento, spunta, coriandoli e testo. In preview grafica ridotta.',
  [...effects('feedback-halo', 'feedback-seal', 'feedback-check', 'feedback-confetti', 'feedback-copy'),
    css('feedback-confetti', { name: 'gold', delay: ms(read('home', /confetti-gold \{ animation-delay: ([.\d]+s)/)) })],
  '<div class="feedback-celebration">…</div>', { status: composite, cleanup: 'Timer di focus a 1200 ms, cancellato al teardown.' })
add('receipt', 'MVP Receipt', 3, approx, 'Contrazione roster e passaggio alla ricevuta', 'Durate per fase. Il trigger di Gioca segue il contesto della home.',
  [...trans('home', '.mvp-collapse', 'height', 'padding', 'opacity'), ...effects('mvp-receipt-in', 'home-play-in')],
  '<Transition name="mvp-collapse">…</Transition>', { native: true, status: legacy })
add('invite', 'MVP Invite', 3, shared, 'Attivazione invito al voto', 'Singolo passaggio sul richiamo.',
  effects('mvp-invite-shine'), '<div class="mvp-vote-invite is-active">…</div>', { status: legacy })
const roster = { status: legacy, tests: ['components/FanMvpRoster.test.js', home], native: true }
const deal = { count: 3, stagger: +read('MvpRoster', /Math.min\(index \* (\d+)/) }
add('deal', 'Roster Deal', 3, real, 'Pannello roster attivo', 'Tre carte di esempio. Il delay in produzione è limitato a 228 ms.',
  [css('mvp-card-deal', deal), css('mvp-card-shine', deal), ...trans('MvpRoster', '.mvp-player', 'transform', 'opacity', 'filter'),
    tr('MvpRoster','.mvp-card-surface','filter'), tr('MvpRoster','.mvp-card-energy','opacity'),
    tr('MvpRoster','.mvp-card-glint','opacity'), tr('MvpRoster','.mvp-player','transform',
      { name: 'Press', duration: +read('MvpRoster', /transition-duration: (\d+)ms/) })],
  '<FanMvpRoster :players="players" active />', roster)
add('roster', 'Roster Selection', 4, real, 'Selezione alternativa nella griglia', 'Corona, anello e sei raggi con tre ritardi ciclici.',
  [...effects('mvp-card-crown', 'mvp-card-ring'), css('mvp-card-spark', { count: 3, stagger: +read('MvpRoster', /spark % 3\) \* (\d+)/) })],
  '<FanMvpRoster :players="players" active :selected-player-id="id" />', roster)
add('pending', 'Pending Vote', 2, real, 'Voto in attesa', 'Carica e spinner ciclici solo durante la richiesta.',
  effects('mvp-card-charge', 'mvp-card-spin'), '<FanMvpRoster active busy :players="players" :pending-player-id="id" />', roster)
const celebration = 'MvpCelebration'
add('champion', 'MVP Celebration', 4, real, 'Risultato voto nel pannello', 'Scena compatta separata dal volo sponsorizzato. 28 pezzi in sette gruppi.',
  [...effects('mvp-light-up', 'mvp-rays-open', 'mvp-shadow-land', 'mvp-champion-reveal', 'mvp-champion-shine', 'mvp-seal-stamp', 'mvp-banner-land'),
    css('mvp-impact-ring', { count: 3, stagger: +read(celebration, /ring-index\) \* (\d+)ms/) }),
    css('mvp-confetti-burst', { count: 7, delay: +read(celebration, /animationDelay: .\$\{(\d+)/), stagger: +read(celebration, /id % 7\) \* (\d+)/) })],
  '<FanMvpCelebration :player="player" compact />', { status: composite, native: true })

category = categories[5]
const chatMotion = { ...wa, tests: [chat, motion], consumers: [files.dialog] }
const counter = play('dialog', 'counter', "motion.play(button.querySelector('.chat-count')")
for (const active of [true, false]) {
  const id = active ? 'reaction' : 'removal'
  add(id, active ? 'Reaction Pop' : 'Reaction Removal', 3, shared, 'Reazione personale ' + (active ? 'aggiunta' : 'rimossa') + ' con changed',
    'Emoji e contatore sincronizzati. Escludere cronologia, eco e aggiornamento remoto.',
    [play('dialog', id, "motion.play(button.querySelector('.chat-emoji')", active ? 'consequent' : 'alternate'), counter,
      ...trans('dialog', '.chat-react', 'background-color', 'border-color', 'color')],
    'const motion = useFanMotion()\nif (response.changed) motion.play(el, frames, duration)', chatMotion)
}
add('message', 'Live Message Entry', 2, shared, 'Nuovo messaggio live seguito', 'Sola riga entrante. Non spostare chi sta leggendo la cronologia.',
  [play('dialog', 'message', 'motion.play(node,')], 'const motion = useFanMotion()\nmotion.play(node, frames, duration)', chatMotion)
add('preview', 'Chat Preview Swap', 2, shared, 'Ultimo messaggio cambiato', 'Cooldown 220 ms e controllo inert.',
  [play('preview', 'preview', 'motion.play(previewText')], 'const motion = useFanMotion()\nmotion.play(previewText.value, frames, duration)',
  { ...chatMotion, consumers: [files.preview] })
add('chat', 'Chat Dialog', 3, shared, 'Ingresso chat e pressione emoji', 'Ingresso del dialogo e pressione locale distinta.',
  [css('chat-in'), tr('dialog', '.chat-emoji', 'transform')], '<MatchChatDialog v-if="open" />', { tests: [chat] })
add('ranking', 'Ranking FLIP', 3, shared, 'Nuovo snapshot dello stesso periodo', '14 righe visibili al massimo. Oltre 80 solo accento personale. Nessuna identità inferita per omonimi.',
  [play('ranking', 'ranking', 'motion.play(node,'), ...['leaderboard-rank', 'rank-accent', 'row-pts'].map(key =>
    play('ranking', key, "motion.play(node.querySelector('." + key + "')"))],
  'const { list, keys, cancel } = useFanRanking(rows, context)',
  { ...wa, native: true, status: primitive, cleanup: 'useFanMotion.cancel e snapshot invalidato dopo scroll o cambio periodo. Conservare il DOM delle righe.' })
add('tabs', 'Ranking Tabs', 2, approx, 'Cambio periodo', 'Indicatore e colore. Non confrontare graduatorie di scope differenti.',
  [tr('home', '.leaderboard-periods::before', 'transform'), tr('home', '.leaderboard-periods button', 'color')],
  '<div class="leaderboard-periods" :class="{\'is-event\': event}">…</div>')

category = categories[6]
for (const leave of [false, true]) {
  add(leave ? 'exit' : 'notice', leave ? 'Notice Exit' : 'Notice Entry', 2, real, leave ? 'Dismiss o scadenza' : 'Notifica inline accettata',
    'Uno slot con deduplica e priorità. Scade dopo 3600 ms salvo errore persistente.',
    trans('Notice', leave ? '.fan-notice-leave' : '.fan-notice-enter', 'opacity', 'transform'),
    'const { feedback, notify, dismiss } = useFanNotice()\nnotify(message, "success")\n// <FanNotice :notice="feedback" @dismiss="dismiss" />',
    { ...wa, native: true, status: primitive, cleanup: 'Timer rimosso da dismiss e dispose. In uscita inert e niente tap.',
      accessibility: 'Status o alert inline. Non sottrarre il focus. Mantenere anche l’errore presso il controllo.' })
}
add('auth', 'Registration Panel', 3, approx, 'Apertura registrazione', 'Backdrop e pannello. Nessun servizio di autenticazione.',
  [tr('RegistrationPromptModal', '.fan-auth-enter', 'opacity'), tr('RegistrationPromptModal', '.auth-panel', 'transform')],
  '<Transition name="fan-auth">…</Transition>', { native: true, tests: [auth] })
add('step', 'Form Step', 2, approx, 'Passo di verifica cambiato', 'Ingresso del passo e indicatore, con transizioni di focus e pressione distinte.',
  [...trans('RegistrationPromptModal', '.auth-step', 'opacity', 'transform'), tr('RegistrationPromptModal', '.auth-progress', 'background'),
    ...trans('RegistrationPromptModal', '.auth-primary', 'transform', 'box-shadow'), tr('RegistrationPromptModal', 'input:not', 'border-color')],
  '<Transition name="auth-step">…</Transition>', { native: true, tests: [auth] })
add('stamp', 'Auth Stamp', 3, shared, 'Conferma autenticazione', 'Timbro della schermata conclusiva, senza verifica reale.',
  effects('auth-stamp'), '<div class="auth-success-mark">…</div>', { tests: [auth] })

category = categories[7]
const flight = 'MvpVoteFlight'
const reveal = css('mvp-vote-progress').duration
const landing = native(flight, 'Landing', /animation = element.animate\(\[\s*\{ transform: position\(\) \}[\s\S]*?duration: (\d+), easing: '([^']+)'/,
  ['transform'], [0, +read(flight, /offset: (\.\d+) \}/), 1], { delay: reveal })
add('flight', 'MVP Vote Flight', 5, real, 'Voto confermato e destinazione disponibile',
  'Volo reale con due slot sintetici inerti. Nessun banner di misura. La soglia commerciale non è una durata di animazione.',
  [native(flight, 'Reveal', /const revealDuration = (\d+);[\s\S]*?easing: '([^']+)'/, ['transform', 'opacity'],
    [0, +read(flight, /offset: (\d+) \/ revealDuration/) / reveal, +read(flight, /offset: (\d+) \/ revealDuration \}/) / reveal, 1]),
    css('mvp-vote-message'), css('mvp-vote-progress'), landing,
    ...['backdrop', 'sponsors', 'message', 'auth-invite'].map(name => tr(flight, '__' + name, 'opacity', { delay: reveal, name }))],
  '<FanMvpVoteFlight :player="player" :destination="receipt" @finished="finish" />',
  { status: protectedStatus, native: true, tests: [home, sponsor, 'eventReportTelemetry.test.js'], dependencies: ['PlayerCard'],
    reduced: 'Non montare il volo. Mostrare la ricevuta, senza impression sostitutive.',
    cleanup: 'Cancel su resize e unmount. Rimuovere il listener. Mai ritardare il voto per una creatività.',
    interrupt: 'Destinazione disconnessa o animazione cancellata → ricevuta confermata.',
    commercial: 'Viewability 1000 ms, full view 4000 ms continui. Footer inert. Nessuna esposizione nello Studio.' })
add('partner', 'Partner Surface', 1, approx, 'Pressione chip sponsor', 'Unicamente geometria del chip. Nessun logo, link o tracker.',
  trans('home', '.sponsor-chip', 'transform', 'border-color'), '<button class="sponsor-chip">…</button>',
  { status: protectedStatus, native: true, tests: [home, sponsor], reduced: 'Interazione legacy. Nel laboratorio la superficie rimane statica.' })

export const registry = { version: 1, categories, tokens, entries }
