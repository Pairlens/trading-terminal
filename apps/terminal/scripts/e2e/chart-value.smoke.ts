// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the price axis of a chart shows: the price, what the whole coin is
 * worth, or how far it moved, and evenly spaced or logarithmic. Read from the
 * buttons and from the line about the candle under the pointer, because the
 * axis is a picture.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'
import type { BrowserContext } from '@playwright/test'

/** A page that knows one coin and one exchange. */
async function oneCoin(context: BrowserContext, baseURL: string | undefined) {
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
}

test('a chart goes from price to market cap and remembers it', async ({
  baseURL,
  context,
  page,
}) => {
  const errors: Array<string> = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await oneCoin(context, baseURL)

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

test('one of them is always lit, and Price brings the prices back', async ({
  baseURL,
  context,
  page,
}) => {
  const errors: Array<string> = []
  page.on('pageerror', (error) => errors.push(String(error)))
  await oneCoin(context, baseURL)
  // Saved by a version that lit "Price" over percentages.
  await context.addInitScript(() => {
    localStorage['pairlens:terminal.priceScaleMode'] ??= '"percentage"'
  })

  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const lit = async (...names: Array<string>) => {
    for (const name of ['Price', 'Market cap', 'Percentage', 'Logarithmic']) {
      await expect(button(name)).toHaveAttribute(
        'aria-pressed',
        String(names.includes(name)),
      )
    }
  }
  const open = async () => {
    await page.goto('/spot/okx/BTC-USDT')
    await expect(page.getByText('Regime')).toBeVisible()
  }

  await open()
  await lit('Percentage')
  await button('Price').click()
  await lit('Price')

  // A logarithm belongs to the money, so percentages do not lose it.
  await button('Logarithmic').click()
  await lit('Price', 'Logarithmic')
  await button('Percentage').click()
  await lit('Percentage')
  await open()
  await lit('Percentage')
  await button('Market cap').click()
  await lit('Market cap', 'Logarithmic')

  // The prices at the side have a menu of their own.
  const plot = (await page
    .getByRole('region', { name: 'Chart', exact: true })
    .locator('canvas')
    .first()
    .boundingBox())!
  await page.mouse.click(plot.x + plot.width - 30, plot.y + plot.height * 0.4, {
    button: 'right',
  })
  const menu = page.getByRole('menu')
  await expect(
    menu.getByRole('menuitemradio', { name: /Market cap/ }),
  ).toBeChecked()
  await menu.getByRole('menuitemradio', { name: /Indexed to 100/ }).click()
  await lit()
  await expect(
    page.getByRole('menuitem', { name: 'Price scale: 100', exact: true }),
  ).toBeVisible()

  await button('Price').click()
  await lit('Price', 'Logarithmic')
  await button('Logarithmic').click()
  await lit('Price')
  expect(errors).toEqual([])
})
