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
  await expect(page.locator('#btn-pid')).toHaveClass(/active/)
  await expect(page.locator('#panel-pid')).toBeVisible()
  await expect(page.locator('#pid-cv')).toBeVisible()

  await page.locator('#panel-pid .pb.pr').dispatchEvent('mousedown')
  await page.waitForTimeout(120)
  await page.evaluate(() => {
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
  })

  await expect(page.locator('#pid-st')).toContainText('θ:')
  const renderedCanvas = await page.locator('#pid-cv').evaluate((canvas) => {
    return canvas.toDataURL().length > 500
  })
  expect(renderedCanvas).toBe(true)

  for (const controllerId of controllerIds.slice(1)) {
    await page.locator(`#btn-${controllerId}`).click()
    await expect(page.locator(`#btn-${controllerId}`)).toHaveClass(/active/)
    await expect(page.locator(`#panel-${controllerId}`)).toBeVisible()
    await page.waitForTimeout(80)
  }

  expect(runtimeErrors).toEqual([])
  expect(failedResources).toEqual([])
})
