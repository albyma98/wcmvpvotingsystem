// Optional external runner. Does not install a browser or dependencies in the project.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')
const { existsSync } = require('node:fs')

test('ABX Motion Studio · Chromium', async t => {
  const { registry } = await import('./registry.mjs')
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  })
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'no-preference' })
  page.setDefaultTimeout(4500)
  const origin = 'http://127.0.0.1:4175'
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('websocket', () => errors.push('WebSocket'))
  await page.route('**/*', route => {
    const { origin: host, pathname } = new URL(route.request().url())
    if (host === origin && (/^\/assets\//.test(pathname) || ['/', '/frame.html'].includes(pathname))) return route.continue()
    errors.push('Richiesta non consentita')
    return route.abort()
  })
  const frame = () => page.frames()[1]
  const by = name => page.getByRole('button', { name, exact: true })
  const click = name => by(name).click()
  const label = name => page.getByLabel(name, { exact: true })
  const search = label('Cerca animazione')
  const select = async id => {
    await search.fill(id)
    await page.locator('[data-entry="' + id + '"]').click()
    await frame().locator('[data-id="' + id + '"]').waitFor()
  }
  const effects = () => frame().evaluate(() => document.getAnimations().map(a => ({
    name:a.animationName, duration:a.effect.getTiming().duration, delay:Math.round(a.effect.getTiming().delay), state:a.playState,
  })))
  const set = (name, value) => label(name).evaluate((el, n) => {
    el.value = n
    el.dispatchEvent(new Event('input',{bubbles:true}))
  },value)

  await page.goto(origin)
  await page.frameLocator('iframe').locator('.fan-match-card').waitFor()
  await t.test('categorie, ricerca, filtri e registro', async () => {
    await page.locator('.group').nth(1).click()
    assert.ok(await page.locator('[data-entry="press"]').isVisible())
    await click('Filtri')
    for (const [k,v] of [['Livello','L5'],['Tecnologia','WAAPI'],['Stato','Protetta']]) await label(k).selectOption(v)
    assert.equal(await page.locator('.items button').count(),1)
    await click('Azzera filtri')
    await click('Filtri')
    await click('Registry')
    assert.equal(await page.locator('tbody tr').count(),registry.entries.length)
    await search.fill('Collectible Reveal')
    await page.locator('td button').click()
    await page.frameLocator('iframe').locator('.caption').waitFor()
    await search.clear()
  })
  await t.test('durata, easing, keyframe scoped, pausa, seek, velocità, reset e JSON', async () => {
    await label('Velocità').selectOption({ label:'0.25×' })
    await set('Durata', 1234)
    await set('Ritardo', 233)
    await label('Easing').selectOption('linear')
    await click('Pausa')
    await set('Posizione temporale', 700)
    assert.ok((await effects()).some(a => a.duration===1234 && a.delay===233 && a.state==='paused'))
    assert.ok(await frame().evaluate(() => document.getAnimations().find(a => a.animationName==='collectible-arrival')
      .effect.getKeyframes().every(k=>k.easing==='linear')))
    await click('Riprendi')
    await click('Replay')
    await label('Traccia').selectOption('4')
    await set('Durata', 987)
    assert.ok((await effects()).some(a=>a.name.startsWith('seal-in') && a.duration===987))
    const [download] = await Promise.all([page.waitForEvent('download'),click('JSON')])
    const data = JSON.parse(require('node:fs').readFileSync(await download.path(),'utf8'))
    assert.equal(data.settings.custom[1].duration,1234)
    assert.equal(data.original.tracks[1].duration,560)
    await click('Reset ABX')
    assert.equal(await label('Durata').inputValue(),'560')
    assert.equal(await label('Velocità').inputValue(),'1')
    await click('Stato iniziale')
    assert.match(await page.locator('.player output').innerText(),/^0 /)
    await click('Stato finale')
    assert.match(await page.locator('.player output').innerText(),/^1090 /)
    await click('Codice')
    assert.match(await page.locator('pre').last().innerText(),/@keyframes collectible-arrival/)
    await click('Dettagli')
    assert.match(await page.locator('dl').innerText(),/FanLiveCento/)
    await click('Parametri')
  })
  await t.test('cinque temi, viewport isolate e layout stretto', async () => {
    const colors = new Set()
    for (const name of ['Blu','Verde','Oro','Viola','Rosso']) {
      await click(name)
      colors.add(await frame().locator('main').evaluate(el=>el.style.getPropertyValue('--red')))
    }
    assert.equal(colors.size,5)
    for (const [i,width] of [360,390,430,1280].entries()) {
      await label('Viewport').selectOption(String(i+1))
      await frame().waitForFunction(w=>innerWidth===w,width)
    }
    await label('Viewport').selectOption('0')
    await page.setViewportSize({width:390,height:844})
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    await page.setViewportSize({width:1440,height:900})
  })
  await t.test('tutte le demo montano, senza errori, con esempi e sorgenti', async () => {
    for (const e of registry.entries) {
      await select(e.id)
      assert.ok(await frame().locator('main').evaluate(el=>el.children.length>0),e.id)
      assert.ok(await frame().evaluate(()=>[...document.getAnimations()].every(a=>a.effect.target?.isConnected)), e.id)
      assert.deepEqual(errors,[],e.id + ': ' + JSON.stringify(errors))
    }
  })
  await t.test('stagger, composable reale e annullamento al cambio demo', async () => {
    await select('missions')
    await set('Stagger',80)
    assert.deepEqual((await effects()).map(a=>a.delay),[0,80,160])
    await select('reaction')
    await set('Ampiezza',.5)
    assert.equal((await effects()).length,2)
    assert.ok(await frame().evaluate(()=>document.getAnimations()[0].effect.getKeyframes()[1].transform.includes('1.12')))
    await select('ranking')
    await frame().locator('li').first().getByText(/Ari/).waitFor()
    await select('stack')
    await frame().locator('.is-expanded').waitFor()
    await select('foundation')
    assert.deepEqual(await effects(),[])
  })
  await t.test('volo protetto, cambio preferenza, chiusura e tastiera', async () => {
    await select('flight')
    await frame().locator('.mvp-vote-flight').waitFor()
    assert.equal(await frame().locator('[data-placement]').count(),2)
    assert.ok(await frame().locator('.mvp-vote-flight').evaluate(el=>el.offsetWidth===innerWidth && el.offsetHeight===innerHeight))
    assert.equal(await label('Durata').count(),0)
    assert.ok(await label('Velocità').isDisabled())
    assert.equal(await label('Posizione temporale').count(),0)
    await page.emulateMedia({reducedMotion:'reduce'})
    await frame().locator('.mvp-vote-flight').waitFor({state:'detached'})
    assert.deepEqual(await effects(),[])
    assert.ok(await page.getByRole('switch').isDisabled())
    await page.emulateMedia({reducedMotion:'no-preference'})
    await page.getByRole('switch').click()
    await select('collectible')
    assert.deepEqual(await effects(),[])
    await page.getByRole('switch').click()
    await page.keyboard.press('Escape')
    assert.equal(page.frames().length,1)
    await click('Apri anteprima')
    await page.frameLocator('iframe').locator('.fan-match-card').waitFor()
    await page.keyboard.press('/')
    assert.ok(await search.evaluate(el=>document.activeElement===el))
  })
  await t.test('sei scenari, interruzione, controlli con nome e nessun servizio', async () => {
    await click('Scenario Lab')
    for (const scenario of await page.locator('.scenario').all()) {
      await scenario.click()
      for (const step of await page.locator('.step').all()) {
        await step.click()
        await step.locator('em').waitFor()
        assert.ok(await step.getAttribute('aria-current'))
      }
    }
    await click('Riproduci sequenza')
    await page.locator('.step').nth(1).and(page.locator('[aria-current]')).waitFor()
    await click('Interrompi sequenza')
    await click('Playground')
    assert.deepEqual(await page.locator('button,input,select,iframe').evaluateAll(nodes=>nodes.filter(el=>
      !el.textContent.trim() && !el.getAttribute('aria-label') && !el.title).map(el=>el.outerHTML)),[])
    assert.deepEqual(errors,[])
  })
})
