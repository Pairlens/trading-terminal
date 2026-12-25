// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order from the button to the exchange. A person connects an OKX account
 * in the built terminal, fills in the ticket and holds the button, and the
 * test reads the request that arrives at the other end.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'
import type { Page } from '@playwright/test'

test.beforeEach(async ({ context, baseURL, page }) => {
  test.setTimeout(60_000)
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  )
  await context.route('/api/**', (route) => route.abort())
  // The server only lets the page talk to itself. OKX is the one exception
  // here, and it is answered by the test.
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
  // "Before you trade" is done. It has its own tests.
  await page.addInitScript(() => {
    const done = {
      'pairlens:country': 'ES',
      'pairlens:legal-acknowledged': JSON.stringify({
        version: 1,
        at: '2026-12-25T00:00:00.000Z',
      }),
      'pairlens:analytics-enabled': 'false',
      'pairlens:section-tours-disabled': '1',
      'pairlens:get-started-dismissed': '1',
    }
    for (const [key, value] of Object.entries(done)) {
      localStorage.setItem(key, value)
    }
  })
})

/** Connects a first OKX account from the ticket, and ends on the ticket. */
async function connect(page: Page, mode: 'Paper' | 'Live') {
  const pair = page.url()
  const phone = page.viewportSize()!.width < 768
  if (phone) {
    await page
      .getByRole('navigation', { name: 'Destinations' })
      .getByRole('button', { name: 'Trade' })
      .click()
  }
  // The top bar has the same button, before the ticket's.
  await page.getByRole('button', { name: 'Connect account' }).last().click()

  const dialog = page.getByRole('dialog').last()
  await dialog.getByRole('button', { name: /^Password/ }).click()
  await dialog.getByLabel('New password').fill('correct horse battery')
  await dialog.getByLabel('Confirm password').fill('correct horse battery')
  await dialog.getByRole('button', { name: 'Continue' }).click()
  await dialog.getByRole('button', { name: 'Done' }).click()
  await dialog.getByRole('button', { name: /^Yes, I have one/ }).click()
  await dialog.getByRole('button', { name: new RegExp(`^${mode}`) }).click()
  for (const field of ['API Key', 'API Secret', 'Passphrase']) {
    await dialog.getByLabel(field).fill('smoke')
  }
  await dialog.getByRole('button', { name: 'Save API Key' }).click()
  await expect(dialog.getByLabel('API Key')).toBeHidden()
  if (phone) return
  // On a wide screen that happened on the Accounts page.
  await expect(page.getByText('account connected.')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(pair)
}

/** Every order is confirmed by holding the button. */
async function hold(page: Page, name: RegExp) {
  const button = page.getByRole('button', { name })
  await expect(button).toBeEnabled()
  // The phone's tab bar covers what is below the fold.
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // Waits until nothing is on top of it, such as the notice of an order before.
  await button.hover()
  await page.mouse.down()
  await page.waitForTimeout(1_000)
  await page.mouse.up()
}

test('a paper order in dollars', async ({ page, context }) => {
  const okx = await fakeOkx(context)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Paper')
  await page.getByPlaceholder('0.00').fill('600')
  await hold(page, /^Buy BTC/)

  await expect.poll(() => okx.orders).toHaveLength(1)
  expect(okx.orders[0]).toMatchObject({
    paper: true,
    body: {
      instId: 'BTC-USDT',
      side: 'buy',
      ordType: 'market',
      sz: '600',
      tgtCcy: 'quote_ccy',
    },
  })
})

// One key opens spot and futures, and at OKX both are the same money.
test('the money of one account counts once', async ({ page, context }) => {
  await fakeOkx(context)
  await page.goto('/perp/okx-futures/BTC-USDT-USDT')
  await connect(page, 'Live')
  await page.goForward()
  await expect(page).toHaveURL(/accounts/)
  // 90,000 USDT and 2 BTC at 60,000, on the account and in the total.
  await expect(page.getByText('$210.00K', { exact: true })).toHaveCount(2)
})

test('a live futures order, and the one that closes it', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.goto('/perp/okx-futures/BTC-USDT-USDT')
  await connect(page, 'Live')
  await page.getByRole('button', { name: '10x', exact: true }).click()
  await page.getByPlaceholder('0.00').fill('3')
  await hold(page, /^Buy BTC/)

  await expect.poll(() => okx.orders).toHaveLength(1)
  const position = { instId: 'BTC-USDT-SWAP', ordType: 'market', sz: '3' }
  expect(okx.leverage).toMatchObject([{ lever: 10, mgnMode: 'cross' }])
  expect(okx.orders[0]).toMatchObject({
    paper: false,
    body: { ...position, side: 'buy' },
  })
  expect(okx.orders[0]?.body).not.toHaveProperty('reduceOnly')

  await page.getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByRole('switch', { name: 'Reduce only' }).click()
  await page.getByPlaceholder('0.00').fill('3')
  await hold(page, /^Sell BTC/)

  await expect.poll(() => okx.orders).toHaveLength(2)
  expect(okx.orders[1]).toMatchObject({
    paper: false,
    body: { ...position, side: 'sell', reduceOnly: true },
  })
  expect(okx.leverage).toHaveLength(1)
})

test.describe('on a phone', () => {
  // An iPhone with the bars of its browser.
  test.use({
    viewport: { width: 402, height: 729 },
    isMobile: true,
    hasTouch: true,
  })

  test('a live order at a price', async ({ page, context }) => {
    const okx = await fakeOkx(context)
    await page.goto('/spot/okx/BTC-USDT')
    await connect(page, 'Live')
    // The price is there already, and changes its look when it is tapped.
    await page.getByLabel('Limit').click()
    await page.getByLabel('Limit').fill('50000')
    await page.getByLabel('Amount').fill('600')
    await hold(page, /^Slide to buy/)

    await expect.poll(() => okx.orders).toHaveLength(1)
    expect(okx.orders[0]).toMatchObject({
      paper: false,
      body: {
        instId: 'BTC-USDT',
        side: 'buy',
        ordType: 'limit',
        px: '50000',
        sz: '0.012',
      },
    })
  })

  test('a paper futures order', async ({ page, context }) => {
    const okx = await fakeOkx(context)
    await page.goto('/perp/okx-futures/BTC-USDT-USDT')
    await connect(page, 'Paper')
    await page.getByRole('button', { name: 'Market', exact: true }).click()
    await page.getByRole('button', { name: '5x', exact: true }).click()
    await page.getByLabel('Contracts').fill('3')
    await hold(page, /^Slide to buy/)

    await expect.poll(() => okx.orders).toHaveLength(1)
    expect(okx.leverage).toMatchObject([{ lever: 5 }])
    expect(okx.orders[0]).toMatchObject({
      paper: true,
      body: {
        instId: 'BTC-USDT-SWAP',
        side: 'buy',
        ordType: 'market',
        sz: '3',
      },
    })
  })
})
