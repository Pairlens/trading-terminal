// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart can say what the whole coin is worth instead of what one costs. Read
 * from the line about the candle under the pointer, because the axis is a
 * picture.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'

test('a chart goes from price to market cap and remembers it', async ({
  baseURL,
  context,
  page,
}) => {
  const errors: Array<string> = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  // Twenty million bitcoin at the price OKX gives here.
  await context.route('/api/top-coins', (route) =>
    route.fulfill({
      json: {
        coins: [
          {
            rank: 1,
            symbol: 'BTC',
            slug: 'bitcoin',
            name: 'Bitcoin',
            price: 60_000,
            marketCap: 1.2e12,
            volume24h: 1e10,
            percentChange1h: 0,
            percentChange24h: 0,
            percentChange7d: 0,
            logoUrl: null,
          },
        ],
        updatedAt: new Date().toISOString(),
      },
    }),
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

  const cap = page.getByRole('button', { name: 'Market cap', exact: true })
  const candle = page.locator('[data-chart-hud]')
  const open = async (address: string) => {
    await page.goto(address)
    // Read from the bars, so they are in.
    await expect(page.getByText('Regime')).toBeVisible()
    await expect(cap).toBeVisible()
  }
  /** Something lies over the chart, so the pointer goes by place. */
  const reads = async (text: string) => {
    const plot = (await page
      .getByRole('region', { name: 'Chart', exact: true })
      .locator('canvas')
      .first()
      .boundingBox())!
    await page.mouse.move(
      plot.x + plot.width * 0.5,
      plot.y + plot.height * 0.5,
      { steps: 3 },
    )
    await expect(candle).toContainText(text)
  }

  await open('/spot/okx/BTC-USDT')
  await expect(cap).toHaveAttribute('aria-pressed', 'false')
  await reads('60,000')

  await cap.click()
  await expect(cap).toHaveAttribute('aria-pressed', 'true')
  await reads('$1.2000T')
  await expect(candle).not.toContainText('60,000')

  await open('/spot/okx/BTC-USDT')
  await expect(cap).toHaveAttribute('aria-pressed', 'true')

  // Nobody says how much ether there is, so there is nothing to switch to.
  await page.goto('/spot/okx/ETH-USDT')
  await expect(page.getByText('Regime')).toBeVisible()
  await expect(cap).toHaveCount(0)
  expect(errors).toEqual([])
})
