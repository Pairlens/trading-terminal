// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart type is tried on before it is chosen: the one under the pointer is
 * drawn on the chart, and only a press keeps it. Read from the pixels, because
 * nothing else in the page says what a chart looks like.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'

test('a chart type is drawn under the pointer and kept by a press', async ({
  baseURL,
  context,
  page,
}) => {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  // The server only lets the page talk to itself. OKX is answered here.
  await context.route('**/*', async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback()
    const response = await route.fetch()
    return route.fulfill({
      response,
      headers: {
        ...response.headers(),
        'content-security-policy':
          "connect-src 'self' https://*.okx.com wss://*.okx.com:*",
      },
    })
  })
  await fakeOkx(context)
  await context.addInitScript(() => {
    localStorage.setItem('pairlens:analytics-enabled', 'false')
    localStorage.setItem('pairlens:section-tours-disabled', '1')
    localStorage.setItem('pairlens:get-started-dismissed', '1')
  })
  await page.goto('/spot/okx/BTC-USDT')

  const button = page.getByRole('menuitem', { name: 'Candlestick' })
  await expect(button).toBeVisible()
  // Read from the bars, so they are in.
  await expect(page.getByText('Regime')).toBeVisible()
  const plot = (await page
    .getByRole('region', { name: 'Chart' })
    .locator('canvas')
    .first()
    .boundingBox())!
  // The newest bars, clear of the menu on the left and the prices on the right.
  const clip = {
    x: plot.x + plot.width * 0.6,
    y: plot.y + plot.height * 0.3,
    width: plot.width * 0.2,
    height: plot.height * 0.4,
  }
  const drawn = async () => (await page.screenshot({ clip })).toString('base64')
  const kept = () =>
    page.evaluate(() =>
      localStorage.getItem('pairlens:terminal.chartType.crypto-spot'),
    )
  // Twice the same picture: nothing moves any more.
  let candles = ''
  await expect
    .poll(async () => {
      const before = candles
      candles = await drawn()
      return candles === before
    })
    .toBe(true)

  await button.click()
  await page.getByRole('menuitemradio', { name: 'Area', exact: true }).hover()
  await expect.poll(drawn).not.toBe(candles)
  expect(await kept()).toBeNull()

  await page.keyboard.press('Escape')
  await expect.poll(drawn).toBe(candles)
  expect(await kept()).toBeNull()

  await button.click()
  await page.getByRole('menuitemradio', { name: 'Area', exact: true }).click()
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(page.getByRole('menuitem', { name: 'Area' })).toBeVisible()
  await expect.poll(drawn).not.toBe(candles)
  expect(await kept()).toBe('"area"')
})
