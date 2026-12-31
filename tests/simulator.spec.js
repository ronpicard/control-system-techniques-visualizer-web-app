import { expect, test } from '@playwright/test'

const URL = '/control-system-techniques-visualizer-web-app/'
const MODES = ['pid', 'lqr', 'kf', 'pf', 'bb', 'mpc', 'fz', 'di', 'mrac', 'manual', 'learn']

/** Collects anything the page should never do. */
const watch = (page) => {
  const bad = []
  page.on('pageerror', (e) => bad.push(e.message))
  // The readback hint comes from the pixel checks in these tests, not from the app.
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('willReadFrequently') && bad.push(m.text()))
  page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`))
  return bad
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const reading = async (page, i = 0) => Number((await page.locator('.hud b').nth(i).textContent()).replace('−', '-'))

/** Bright-pixel bounds of the cart, measured just above the rail. */
const cartWidth = (page) =>
  page.locator('.stage-canvas').evaluate((canvas) => {
    const { width, height } = canvas
    const px = canvas.getContext('2d').getImageData(0, 0, width, height).data
    const lum = (x, y) => {
      const i = (y * width + x) * 4
      return 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]
    }
    // The rail is the lowest row that is bright along its whole width.
    let rail = height - 1
    const full = (y) => {
      let n = 0
      for (let x = 0; x < width; x += 4) if (lum(x, y) > 60) n++
      return n > width / 4 / 2
    }
    while (rail > 0 && !full(rail)) rail--
    while (rail > 0 && full(rail)) rail--
    let min = width
    let max = 0
    let hits = 0
    for (let y = rail - Math.round(height * 0.09); y < rail - Math.round(height * 0.03); y++)
      for (let x = 0; x < width; x++)
        if (lum(x, y) > 70) {
          hits++
          min = Math.min(min, x)
          max = Math.max(max, x)
        }
    return { hits, ratio: (max - min) / width }
  })

test('all simulator modes initialize and remain interactive', async ({ page }) => {
  const bad = watch(page)
  await page.goto(URL)
  await expect(page.getByRole('heading', { name: 'Control System Techniques Visualizer' })).toBeVisible()
  await expect(page.locator('#btn-lqr')).toHaveClass(/active/)
  for (const id of ['#panel-lqr', '#lqr-cv', '#lqr-st', '#plant-b', '.chip']) await expect(page.locator(id)).toBeVisible()

  const stage = await page.locator('#lqr-cv').boundingBox()
  const scope = await page.locator('#lqr-g1').boundingBox()
  expect(stage.width).toBeGreaterThan(600)
  expect(stage.height).toBeGreaterThan(250)
  expect(scope.width).toBeGreaterThan(160)
  expect(scope.height).toBeGreaterThan(40)
  await page.locator('#tab-analysis').click()
  expect((await page.locator('#lqr-poles').boundingBox()).width).toBeGreaterThan(160)
  expect((await page.locator('#lqr-bode').boundingBox()).width).toBeGreaterThan(160)
  expect(await page.locator('.app-shell').evaluate((e) => e.getBoundingClientRect().width / window.innerWidth)).toBeGreaterThan(0.95)

  await expect(page.locator('.chip')).toContainText('Settled', { timeout: 8000 })
  const cart = await cartWidth(page)
  expect(cart.hits).toBeGreaterThan(40)
  expect(cart.ratio).toBeGreaterThan(0.05)
  expect(cart.ratio).toBeLessThan(0.2)

  for (const id of MODES) {
    await page.locator(`#btn-${id}`).click()
    await expect(page.locator(`#btn-${id}`)).toHaveClass(/active/)
    await expect(page.locator(`#panel-${id}`)).toBeVisible()
    if (id === 'learn') continue
    for (const tab of ['tune', 'analysis', 'how']) {
      await page.locator(`#tab-${tab}`).click()
      await page.waitForTimeout(60)
    }
    const blank = await page.locator('canvas').evaluateAll((all) =>
      all.filter((c) => {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        return !d.some((v, i) => i % 4 === 3 && v > 0)
      }).map((c) => c.id),
    )
    expect(blank).toEqual([])
    expect(await overflow(page)).toBe(0)
  }
  expect(bad).toEqual([])
})

test('push, pause, step, scrub and restart work', async ({ page }) => {
  const bad = watch(page)
  await page.goto(URL)
  const push = page.locator('.push.pr')
  const box = await push.boundingBox()
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await expect(page.locator('.chip')).toHaveText('Shoved')
  await page.mouse.up()
  await expect(page.locator('.chip')).not.toHaveText('Shoved')

  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  const time = page.locator('.scrub output')
  await page.waitForTimeout(150)
  const t0 = parseFloat(await time.textContent())
  await page.getByRole('button', { name: 'Step back' }).click()
  await expect(time).toHaveText(`${(t0 - 1 / 60).toFixed(2)} s`)
  await page.getByRole('button', { name: 'Step forward' }).click()
  await expect(time).toHaveText(`${t0.toFixed(2)} s`)
  await page.getByRole('slider', { name: /Scrub/ }).focus()
  await page.keyboard.press('Home')
  await expect(time).toHaveText('0.00 s')
  await page.getByRole('button', { name: 'Restart' }).click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
  expect(bad).toEqual([])
})

test('the bob and the cart target can be dragged on the stage', async ({ page }) => {
  await page.goto(`${URL}#di`)
  await expect(page.locator('.chip')).toContainText('Settled', { timeout: 8000 })
  await page.keyboard.press('Space')
  await page.keyboard.press('Space') // stops the self-demo, so nothing else moves the bob
  const box = await page.locator('.stage-canvas').boundingBox()
  const cx = box.x + box.width / 2
  // Find the bob and the marker by the cursor they give.
  const find = async (x, from, to) => {
    for (let y = from; Math.abs(y - to) > 4; y += Math.sign(to - from) * 4) {
      await page.mouse.move(x, y)
      if ((await page.locator('.stage-canvas').evaluate((c) => c.style.cursor)) === 'grab') return y
    }
    return null
  }
  const bob = await find(cx, box.y + 20, box.y + box.height / 2)
  expect(bob).not.toBeNull()
  await page.mouse.move(cx, bob + 14)
  await page.mouse.down()
  await page.mouse.move(cx + 90, bob + 40, { steps: 8 })
  await expect(page.locator('.chip')).toHaveText('Held by you')
  await expect.poll(() => reading(page)).toBeGreaterThan(3)
  await page.mouse.up()
  await expect(page.locator('.chip')).not.toHaveText('Held by you')
  await expect(page.locator('.chip')).toContainText('Settled', { timeout: 12000 })

  const flag = await find(cx, box.y + box.height - 2, box.y + box.height * 0.7)
  expect(flag).not.toBeNull()
  await page.mouse.move(cx, flag)
  await page.mouse.down()
  await page.mouse.move(cx + 200, flag, { steps: 6 })
  await page.mouse.up()
  expect(Number(await page.locator('#target').inputValue())).toBeGreaterThan(0.6)
  await expect.poll(() => reading(page, 1), { timeout: 8000 }).toBeGreaterThan(0.5)
})

test('auto-tune shows its trials, then its result, and keeps the page responsive', async ({ page }) => {
  await page.goto(`${URL}#lqr`)
  await page.getByRole('button', { name: 'Auto-tune' }).click()
  await expect(page.locator('.tuned')).toContainText('Cost', { timeout: 20000 })
  await expect(page.locator('.changes li').first()).toBeVisible()
  await page.getByRole('button', { name: 'Put my setting back' }).click()
  await expect(page.locator('.autotune')).toHaveCount(0)
})

test('manual mode ends, keeps a best time and stands the pole up again', async ({ page }) => {
  await page.goto(`${URL}#manual`)
  await expect(page.getByRole('button', { name: 'Stand it up' })).toBeVisible({ timeout: 8000 })
  expect(parseFloat(await page.locator('.score small b').textContent())).toBeGreaterThan(0.5)
  await page.getByRole('button', { name: 'Stand it up' }).click()
  await expect(page.locator('.chip')).toContainText('Upright')
})

test('plots have HTML titles above readable axes and grids', async ({ page }) => {
  await page.addInitScript(() => {
    const proto = CanvasRenderingContext2D.prototype
    const { fillText, stroke } = proto
    window.seen = {}
    const at = (c) => (window.seen[c.canvas.id] ||= { text: {}, strokes: 0 })
    proto.fillText = function (t, ...rest) {
      const m = this.getTransform()
      at(this).text[String(t)] = (parseFloat(this.font.match(/([\d.]+)px/)[1]) * Math.hypot(m.a, m.b)) / Math.min(2, window.devicePixelRatio)
      return fillText.call(this, t, ...rest)
    }
    proto.stroke = function (...a) {
      at(this).strokes++
      return stroke.apply(this, a)
    }
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(URL)
  await page.locator('#tab-analysis').click()

  const plots = {
    'lqr-g1': [/^Angle \(°\)/, [/^[−-]?\d+$/]],
    'lqr-g2': [/^Force \(N\)/, [/^\d+$/]],
    'lqr-g4': [/^Running cost/i, [/ s$/]],
    'lqr-poles': [/^Poles \(s-plane\)/, [/^decays$/, /^grows$/, /\dj$/, /^[−-]?\d+(\.\d+)?$/]],
    'lqr-bode': [/Bode/, [/dB/, /rad\/s/, /^1$/, /^100/, /°/]],
    'kf-g1': [/^Angle \(°\)/, [/^\d+$/]],
    'pf-g1': [/^Angle \(°\)/, [/^\d+$/]],
    'pf-particles-cv': [/Particle cloud/i, [/lean/, /rate/]],
    'bb-g2': [/^Force \(N\)/, [/^\d+$/]],
    'mpc-plan-cv': [/Planned force/i, [/ahead|step| s$/]],
    'mrac-g1': [/^Angle \(°\)/, [/^\d+$/]],
    'mrac-g4': [/Adaptive gains/i, [/ s$/]],
  }
  for (const [id, [title, labels]] of Object.entries(plots)) {
    const mode = id.split('-')[0]
    if (!(await page.locator(`#panel-${mode}`).isVisible())) {
      await page.locator(`#btn-${mode}`).click()
      await page.locator('#tab-analysis').click()
    }
    await page.waitForTimeout(300)
    const at = await page.locator(`#${id}`).evaluate((canvas) => {
      const t = canvas.closest('.plot-slot').querySelector('.plot-title')
      return { text: t.textContent.trim(), gap: canvas.getBoundingClientRect().top - t.getBoundingClientRect().bottom, size: parseFloat(getComputedStyle(t).fontSize), seen: window.seen[canvas.id] }
    })
    expect(at.text, id).toMatch(title)
    expect(at.gap, id).toBeGreaterThanOrEqual(-1)
    expect(at.size, id).toBeGreaterThanOrEqual(13)
    expect(at.seen.strokes, id).toBeGreaterThan(0)
    const texts = Object.keys(at.seen.text)
    for (const l of labels) expect(texts.some((t) => l.test(t)), `${id} ${l} in ${texts}`).toBe(true)
    for (const [t, px] of Object.entries(at.seen.text)) expect(px, `${id} "${t}"`).toBeGreaterThanOrEqual(10.9)
  }
})

test('every lesson opens without spilling and leads back to the lab', async ({ page }) => {
  const bad = watch(page)
  await page.goto(`${URL}#learn`)
  await expect(page.locator('.lesson-list button')).toHaveCount(14)
  for (let i = 1; i <= 14; i++) {
    await page.locator(`#lesson-${i}`).click()
    await expect(page.locator('.lesson h2')).toBeVisible()
    expect(await page.locator('.lesson').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
  }
  await page.getByRole('button', { name: /^Try it live/ }).click()
  await expect(page.locator('.stage-canvas')).toBeVisible()
  expect(bad).toEqual([])
})

for (const [width, height] of [[320, 568], [350, 600], [390, 844], [430, 932], [844, 390], [768, 1024]]) {
  test.describe(`touch ${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true })
    test('stage and push buttons share the screen and nothing overflows', async ({ page }) => {
      const bad = watch(page)
      await page.goto(URL)
      for (const id of MODES) {
        await page.locator(`#btn-${id}`).tap()
        await expect(page.locator(`#panel-${id}`)).toBeVisible()
        expect(await overflow(page)).toBe(0)
        if (id === 'learn') continue
        const stage = await page.locator('.stage-canvas').boundingBox()
        expect(stage.height).toBeGreaterThan(150)
        for (const side of ['.pl', '.pr']) {
          const b = await page.locator(`.push${side}`).boundingBox()
          expect(b.y + b.height).toBeLessThanOrEqual(height)
          expect(b.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1)
          expect(b.x + b.width).toBeLessThanOrEqual(width)
          expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(43.9)
        }
        for (const tab of ['scopes', 'tune', 'analysis', 'how']) {
          await page.locator(`#tab-${tab}`).tap()
          expect(await page.locator('#details').evaluate((e) => e.scrollWidth - e.clientWidth), `${id} ${tab}`).toBeLessThanOrEqual(0)
        }
        await page.locator('.push.pr').tap()
      }
      expect(bad).toEqual([])
    })
  })
}

test('works in a frame with scripts only, where storage is blocked', async ({ page }) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  // Files need the open CORS header that GitHub Pages sends.
  await page.route('**/control-system-techniques-visualizer-web-app/**', async (route) => {
    const r = await route.fetch()
    await route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } })
  })
  await page.goto(URL)
  await page.setContent(`<iframe sandbox="allow-scripts" style="border:0;width:1000px;height:700px" src="${URL}#manual"></iframe>`)
  const frame = page.frameLocator('iframe')
  await expect(frame.getByRole('button', { name: 'Stand it up' })).toBeVisible({ timeout: 10000 })
  expect(errors).toEqual([])
})
