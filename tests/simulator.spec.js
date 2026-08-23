import { expect, test } from '@playwright/test'

const controllerIds = [
  'pid',
  'lqr',
  'kf',
  'pf',
  'bb',
  'mpc',
  'fz',
  'di',
  'mrac',
  'manual',
  'learn',
]

test('all simulator modes initialize and remain interactive', async ({ page }) => {
  const runtimeErrors = []
  const failedResources = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  page.on('response', (response) => {
    if (response.status() >= 400) {
      failedResources.push(`${response.status()} ${response.url()}`)
    }
  })

  await page.goto('/control-system-techniques-visualizer-web-app/')

  await expect(
    page.getByRole('heading', { name: 'Control System Techniques Visualizer' }),
  ).toBeVisible()
  await expect(page.locator('.lab-title')).toHaveCount(0)
  await expect(page.locator('#btn-lqr')).toHaveClass(/active/)
  await expect(page.locator('#panel-lqr')).toBeVisible()
  await expect(page.locator('#lqr-cv')).toBeVisible()
  await expect(page.locator('.brand-copy p')).toBeVisible()
  await expect(page.locator('.plant-stats')).toBeVisible()
  await expect(page.locator('.friction-bar')).toBeVisible()

  const cartBox = await page.locator('#lqr-cv').boundingBox()
  const plotBox = await page.locator('#lqr-g1').boundingBox()
  const polesBox = await page.locator('#lqr-poles').boundingBox()
  expect(cartBox).toBeTruthy()
  expect(plotBox).toBeTruthy()
  expect(polesBox).toBeTruthy()
  expect(cartBox.width).toBeGreaterThan(240)
  expect(cartBox.height).toBeLessThanOrEqual(260)
  expect(cartBox.width / cartBox.height).toBeGreaterThan(2.1)
  expect(plotBox.width).toBeGreaterThan(160)
  expect(polesBox.width).toBeGreaterThan(160)

  await page.locator('#panel-lqr .pb.pr').dispatchEvent('mousedown')
  await page.waitForTimeout(120)
  await page.evaluate(() => {
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })

  await expect(page.locator('#lqr-st')).toContainText('θ:')
  const renderedCanvas = await page.locator('#lqr-cv').evaluate((canvas) => {
    return canvas.toDataURL().length > 500
  })
  expect(renderedCanvas).toBe(true)

  const cartMetrics = await page.locator('#lqr-cv').evaluate((canvas) => {
    const context = canvas.getContext('2d')
    const { width, height } = canvas
    const pixels = context.getImageData(0, 0, width, height).data
    const yStart = Math.floor(height * 0.52)
    const yEnd = Math.floor(height * 0.8)
    const columnHits = new Array(width).fill(0)
    for (let y = yStart; y < yEnd; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = (y * width + x) * 4
        const luminance =
          0.2126 * pixels[index] + 0.7152 * pixels[index + 1] + 0.0722 * pixels[index + 2]
        if (luminance > 95) columnHits[x] += 1
      }
    }
    const minHits = Math.max(3, Math.floor((yEnd - yStart) * 0.12))
    let minX = width
    let maxX = 0
    let hits = 0
    for (let x = 0; x < width; x += 1) {
      if (columnHits[x] >= minHits) {
        hits += columnHits[x]
        if (x < minX) minX = x
        if (x > maxX) maxX = x
      }
    }
    return { hits, cartWidthRatio: hits === 0 ? 0 : (maxX - minX) / width }
  })
  expect(cartMetrics.hits).toBeGreaterThan(40)
  expect(cartMetrics.cartWidthRatio).toBeGreaterThan(0.06)
  expect(cartMetrics.cartWidthRatio).toBeLessThan(0.16)

  const shellWidthRatio = await page.evaluate(() => {
    const shell = document.querySelector('.app-shell')
    return shell.getBoundingClientRect().width / window.innerWidth
  })
  expect(shellWidthRatio).toBeGreaterThan(0.95)

  const cartLook = await page.locator('#lqr-cv').evaluate((canvas) => {
    const context = canvas.getContext('2d')
    const { width, height } = canvas
    const pixels = context.getImageData(0, 0, width, height).data
    // Sample the left side of the compact cart body (avoid the center pivot highlight).
    const yStart = Math.floor(height * 0.62)
    const yEnd = Math.floor(height * 0.72)
    const xStart = Math.floor(width * 0.445)
    const xEnd = Math.floor(width * 0.485)
    let blueCartHits = 0
    let whiteCartHits = 0
    for (let y = yStart; y < yEnd; y += 1) {
      for (let x = xStart; x < xEnd; x += 1) {
        const index = (y * width + x) * 4
        const r = pixels[index]
        const g = pixels[index + 1]
        const b = pixels[index + 2]
        if (b > r + 40 && b > 120 && g > 80) blueCartHits += 1
        if (
          r > 200 &&
          g > 200 &&
          b > 200 &&
          Math.abs(r - g) < 25 &&
          Math.abs(g - b) < 25
        ) {
          whiteCartHits += 1
        }
      }
    }
    // Circular wheels sit on the rail and leave dark disk pixels under the cart.
    const wheelYStart = Math.floor(height * 0.7)
    const wheelYEnd = Math.floor(height * 0.8)
    const wheelXStart = Math.floor(width * 0.455)
    const wheelXEnd = Math.floor(width * 0.49)
    let darkWheelHits = 0
    for (let y = wheelYStart; y < wheelYEnd; y += 1) {
      for (let x = wheelXStart; x < wheelXEnd; x += 1) {
        const index = (y * width + x) * 4
        const r = pixels[index]
        const g = pixels[index + 1]
        const b = pixels[index + 2]
        if (r < 50 && g < 60 && b < 80) darkWheelHits += 1
      }
    }
    return { blueCartHits, whiteCartHits, darkWheelHits }
  })
  expect(cartLook.blueCartHits).toBeGreaterThan(20)
  expect(cartLook.whiteCartHits).toBeLessThan(20)
  expect(cartLook.darkWheelHits).toBeGreaterThan(8)

  for (const controllerId of controllerIds.filter((id) => id !== 'lqr')) {
    await page.locator(`#btn-${controllerId}`).click()
    await expect(page.locator(`#btn-${controllerId}`)).toHaveClass(/active/)
    await expect(page.locator(`#panel-${controllerId}`)).toBeVisible()
    await page.waitForTimeout(80)
  }

  expect(runtimeErrors).toEqual([])
  expect(failedResources).toEqual([])
})

test('plots render titles above canvases with visible white grids', async ({ page }) => {
  await page.addInitScript(() => {
    const originalFillText = CanvasRenderingContext2D.prototype.fillText
    const originalStroke = CanvasRenderingContext2D.prototype.stroke
    window.__plotTexts = {}
    window.__plotFonts = {}
    window.__plotGridStrokes = {}
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      const id = this.canvas && this.canvas.id
      if (id) {
        if (!window.__plotTexts[id]) window.__plotTexts[id] = []
        if (!window.__plotFonts[id]) window.__plotFonts[id] = {}
        const value = String(text)
        if (!window.__plotTexts[id].includes(value)) window.__plotTexts[id].push(value)
        const match = String(this.font).match(/(\d+(?:\.\d+)?)px/)
        if (match) window.__plotFonts[id][value] = Number(match[1])
      }
      return originalFillText.call(this, text, ...rest)
    }
    CanvasRenderingContext2D.prototype.stroke = function (...rest) {
      const id = this.canvas && this.canvas.id
      const style = String(this.strokeStyle || '')
      if (id && /rgba?\(\s*255\s*,\s*255\s*,\s*255/i.test(style)) {
        if (!window.__plotGridStrokes[id]) window.__plotGridStrokes[id] = []
        window.__plotGridStrokes[id].push(style)
      }
      return originalStroke.apply(this, rest)
    }
  })

  await page.goto('/control-system-techniques-visualizer-web-app/')
  await expect(page.locator('#panel-lqr')).toBeVisible()
  await page.waitForTimeout(400)

  for (const controllerId of ['kf', 'pf', 'bb', 'mpc', 'mrac']) {
    await page.locator(`#btn-${controllerId}`).click()
    await page.waitForTimeout(250)
  }

  const { plotTexts, plotFonts, plotGridStrokes, titleLayout } = await page.evaluate(() => {
    const titleFor = (id) => {
      const canvas = document.getElementById(id)
      const title = canvas && canvas.closest('.plot-slot')?.querySelector('.plot-title')
      if (!canvas || !title) return null
      const canvasBox = canvas.getBoundingClientRect()
      const titleBox = title.getBoundingClientRect()
      const style = getComputedStyle(title)
      return {
        text: title.textContent.trim(),
        above: titleBox.bottom <= canvasBox.top + 1,
        centered:
          Math.abs((titleBox.left + titleBox.right) / 2 - (canvasBox.left + canvasBox.right) / 2) <
          8,
        align: style.textAlign,
        fontSize: parseFloat(style.fontSize),
      }
    }
    return {
      plotTexts: window.__plotTexts,
      plotFonts: window.__plotFonts,
      plotGridStrokes: window.__plotGridStrokes,
      titleLayout: {
        'lqr-g1': titleFor('lqr-g1'),
        'lqr-g2': titleFor('lqr-g2'),
        'lqr-poles': titleFor('lqr-poles'),
        'lqr-bode': titleFor('lqr-bode'),
        'kf-g1': titleFor('kf-g1'),
        'pf-g1': titleFor('pf-g1'),
        'pf-particles-cv': titleFor('pf-particles-cv'),
        'bb-g2': titleFor('bb-g2'),
        'mpc-plan-cv': titleFor('mpc-plan-cv'),
        'mr-g1': titleFor('mr-g1'),
        'mr-g3': titleFor('mr-g3'),
      },
    }
  })

  // Titles live in HTML centered above each canvas — not painted into the plot.
  expect(titleLayout['lqr-g1']).toEqual(
    expect.objectContaining({ text: 'Angle (°)', above: true, centered: true, align: 'center' }),
  )
  expect(titleLayout['lqr-g2']).toEqual(
    expect.objectContaining({ text: 'Cost', above: true, centered: true }),
  )
  expect(titleLayout['lqr-poles']).toEqual(
    expect.objectContaining({ text: 'Poles (s-plane)', above: true, centered: true }),
  )
  expect(titleLayout['lqr-bode']).toEqual(
    expect.objectContaining({ text: 'Bode Magnitude', above: true, centered: true }),
  )
  expect(titleLayout['kf-g1']).toEqual(
    expect.objectContaining({ text: 'Angle (°)', above: true, centered: true }),
  )
  expect(titleLayout['pf-g1']).toEqual(
    expect.objectContaining({ text: 'Angle (°)', above: true, centered: true }),
  )
  expect(titleLayout['pf-particles-cv']).toEqual(
    expect.objectContaining({ text: 'Particle Cloud', above: true, centered: true }),
  )
  expect(titleLayout['bb-g2']).toEqual(
    expect.objectContaining({ text: 'Force (N)', above: true, centered: true }),
  )
  expect(titleLayout['mpc-plan-cv'].text).toMatch(/^Planned Force \(N\)/)
  expect(titleLayout['mpc-plan-cv']).toEqual(
    expect.objectContaining({ above: true, centered: true }),
  )
  expect(titleLayout['mr-g1']).toEqual(
    expect.objectContaining({ text: 'Angle (°)', above: true, centered: true }),
  )
  expect(titleLayout['mr-g3']).toEqual(
    expect.objectContaining({ text: 'Adaptive Gains', above: true, centered: true }),
  )

  for (const id of Object.keys(titleLayout)) {
    expect(plotTexts[id] || []).not.toContain(titleLayout[id].text)
    expect(titleLayout[id].fontSize).toBeGreaterThanOrEqual(13)
  }

  // Axis / legend text remains on-canvas.
  expect(plotTexts['lqr-g1']).toEqual(expect.arrayContaining(['+45', '-45', 'Time →']))
  expect(plotTexts['lqr-g2']).toEqual(expect.arrayContaining(['Time →']))
  expect(plotTexts['lqr-poles']).toEqual(expect.arrayContaining(['Re', 'Im']))
  // Axis scale numbers sit on the poles plot alongside Re/Im.
  const poleTick = (plotTexts['lqr-poles'] || []).find((t) => /^-?\d+(\.\d+)?$/.test(t))
  expect(poleTick).toBeTruthy()
  expect(plotFonts['lqr-poles'][poleTick]).toBeGreaterThanOrEqual(30)
  expect(plotTexts['lqr-bode']).toEqual(
    expect.arrayContaining(['dB', 'ω (rad/s)', '0.01', '1', '100']),
  )
  // Amplitude axis markers (signed dB extents); no on-plot PM/GM overlays.
  expect(plotTexts['lqr-bode'].some((t) => /^[+-]?\d+$/.test(t))).toBe(true)
  expect(plotTexts['lqr-bode'].every((t) => !/^PM:/.test(t) && !/^GM:/.test(t))).toBe(true)
  expect(plotTexts['kf-g1']).toEqual(
    expect.arrayContaining(['— True', '— Estimate', '· Measured', 'Time →']),
  )
  expect(plotTexts['pf-g1']).toEqual(
    expect.arrayContaining(['— True', '— Estimate', '· Measured']),
  )
  expect(plotTexts['pf-particles-cv']).toEqual(
    expect.arrayContaining(['θ (rad) →', 'θ̇ (rad/s)']),
  )
  expect(plotTexts['bb-g2']).toEqual(expect.arrayContaining(['Time →']))
  expect(plotTexts['mpc-plan-cv']).toEqual(expect.arrayContaining(['Horizon step →']))
  expect(plotTexts['mr-g1']).toEqual(
    expect.arrayContaining(['— Actual', '--- Ref model', 'Time →']),
  )
  expect(plotTexts['mr-g3']).toEqual(expect.arrayContaining(['Time →']))

  // Axis tick text stays large enough to read.
  expect(plotFonts['lqr-g1']['Time →']).toBeGreaterThanOrEqual(30)
  expect(plotFonts['lqr-poles'].Re).toBeGreaterThanOrEqual(30)

  // Grid strokes use visible white (not near-invisible dark lines).
  for (const id of ['lqr-g1', 'lqr-g2', 'kf-g1', 'bb-g2', 'mr-g1', 'mr-g3']) {
    expect(plotGridStrokes[id]?.length || 0).toBeGreaterThan(0)
  }
})