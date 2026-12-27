// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order from the button to the exchange. A person connects an OKX account
 * in the built terminal, fills in the ticket and holds the button (slides it,
 * on a phone), and the test reads the request that arrives at the other end.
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

/**
 * Connects a first OKX account from the ticket, and presses the button that
 * goes back to it, or the one that shows the account.
 */
async function connect(
  page: Page,
  mode: 'Paper' | 'Live',
  then: 'Start trading' | 'See your accounts' = 'Start trading',
) {
  const pair = page.url()
  const phone = page.viewportSize()!.width < 768
  if (phone) {
    await page
      .getByRole('navigation', { name: 'Destinations' })
      .getByRole('button', { name: 'Trade' })
      .click()
  }
  // The top bar shows the same button until the chart is there, so a press
  // before the ticket has come up lands where the button no longer is.
  await expect(
    page.getByText(/^Connect your OKX.* account to trade/),
  ).toBeVisible()
  // The chart's header has the same one, before the ticket's. On a wide screen
  // it leads to the Accounts page, so there it is a link.
  await page
    .getByRole(phone ? 'button' : 'link', { name: 'Connect account' })
    .last()
    .click()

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
  await dialog.getByRole('button', { name: then }).click()
  await expect(dialog).toBeHidden()
  // On a wide screen that happened on the Accounts page.
  if (then === 'Start trading') await expect(page).toHaveURL(pair)
}

/** Every order is confirmed by holding the button, or by sliding it across. */
async function confirm(page: Page, name: RegExp) {
  const button = page.getByRole('button', { name })
  await expect(button).toBeEnabled()
  // The phone's tab bar covers what is below the fold.
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  // Waits until nothing is on top of it, such as the notice of an order before.
  await button.hover()
  if ((await button.getAttribute('data-gesture')) === 'slide') {
    const { x, y, width, height } = (await button.boundingBox())!
    await page.mouse.move(x + height / 2, y + height / 2)
    await page.mouse.down()
    await page.mouse.move(x + width, y + height / 2, { steps: 10 })
  } else {
    await page.mouse.down()
    await page.waitForTimeout(1_000)
  }
  await page.mouse.up()
}

test('a paper order in dollars', async ({ page, context }) => {
  const okx = await fakeOkx(context)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Paper')
  await page.getByLabel('Amount', { exact: true }).fill('600')
  await confirm(page, /^Buy BTC/)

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

// The account holds 210,000 dollars, so a limit of 3% is 6,300 of them. It used
// to be read as money, and stopped everyone after losing 3.
test('a daily loss limit is a share of the portfolio', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.addInitScript(() => {
    if (localStorage.getItem('pairlens:risk-config')) return
    localStorage.setItem(
      'pairlens:risk-config',
      JSON.stringify({
        maxDailyLoss: 3,
        dailyLossAction: 'block_all',
        windowStart: Date.now(),
      }),
    )
  })
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Live')
  await expect.poll(okx.listening).toBe(true)
  const lost = () =>
    page.evaluate(
      () => JSON.parse(localStorage.getItem('pairlens:risk-config')!).dailyPnl,
    )

  okx.fill({ side: 'buy', size: '1', price: 60_000 })
  okx.fill({ side: 'sell', size: '0.5', price: 59_000 })
  await expect.poll(lost).toBeCloseTo((-500 / 210_000) * 100, 5)
  await page.getByLabel('Amount', { exact: true }).fill('600')
  await confirm(page, /^Buy BTC/)
  await expect.poll(() => okx.orders).toHaveLength(1)

  okx.fill({ side: 'sell', size: '0.5', price: 48_000 })
  await expect.poll(lost).toBeCloseTo((-6500 / 210_000) * 100, 5)
  await page.getByRole('button', { name: 'New order' }).click({ delay: 150 })
  await page.getByLabel('Amount', { exact: true }).fill('600')
  await confirm(page, /^Buy BTC/)
  await expect(page.getByText(/risk limit/i).first()).toBeVisible()
  expect(okx.orders).toHaveLength(1)
})

// The limit used to stay in the window it was set in, and the next order from
// the other one wrote its own over it: no limit.
test('a limit holds in every open window', async ({ page, context }) => {
  const okx = await fakeOkx(context)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Paper')
  const other = await context.newPage()
  await other.goto('/spot/okx/BTC-USDT')
  const amount = other.getByLabel('Amount', { exact: true })
  await expect(amount).toBeVisible()

  // Not by its shortcut: that is another key on a Mac, which WebKit says it is.
  await page.getByRole('button', { name: 'Account menu' }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  const settings = page.getByRole('dialog').last()
  await settings.getByText(/^Risk/).first().click()
  await settings
    .getByRole('radiogroup', { name: 'Max trades' })
    .getByText('Block all orders')
    .click()

  await other.bringToFront()
  await amount.fill('600')
  await confirm(other, /^Buy BTC/)
  await expect.poll(() => okx.orders).toHaveLength(1)
  const saved = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem('pairlens:risk-config')!),
    )
  await expect.poll(saved).toMatchObject({
    dailyTradesAction: 'block_all',
    dailyTradeCount: 1,
  })
})

// Each window used to know only the purchases it had seen itself, so a loss
// counted for nothing once the window that saw the purchase was closed.
test('a loss counts once in two windows, and still in the last one', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Paper')
  await expect.poll(okx.listening).toBe(true)
  okx.fill({ side: 'buy', size: '1', price: 60_000 })

  const other = await context.newPage()
  const lost = () =>
    other.evaluate(
      () =>
        JSON.parse(localStorage.getItem('pairlens:risk-config') ?? '{}')
          .dailyPnl ?? 0,
    )
  const before = okx.listeners()
  await other.goto('/spot/okx/BTC-USDT')
  await expect.poll(okx.listeners).toBeGreaterThan(before)
  okx.fill({ side: 'sell', size: '0.5', price: 59_000 })
  await expect.poll(lost).toBeCloseTo((-500 / 210_000) * 100, 5)
  await page.close()
  okx.fill({ side: 'sell', size: '0.5', price: 58_000 })
  await expect.poll(lost).toBeCloseTo((-1500 / 210_000) * 100, 5)
})

// A refused sign-in used to end the news about orders until the next start.
// So did a trade in the perpetual, for the spot orders on the same key.
test('a loss counts after OKX first refused to say anything', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  // Spot and futures each sign in, and each is turned away twice.
  okx.refuseSignIns(4)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Live')
  await expect.poll(okx.listeners, { timeout: 20_000 }).toBe(2)
  const lost = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem('pairlens:risk-config') ?? '{}')
          .dailyPnl ?? 0,
    )

  // One contract is a hundredth of a bitcoin.
  okx.fill({ side: 'buy', size: '1', price: 60_000, perpetual: true })
  okx.fill({ side: 'sell', size: '1', price: 59_000, perpetual: true })
  await expect.poll(lost).toBeCloseTo((-10 / 210_000) * 100, 5)
  okx.fill({ side: 'buy', size: '1', price: 60_000 })
  okx.fill({ side: 'sell', size: '1', price: 59_000 })
  await expect.poll(lost).toBeCloseTo((-1010 / 210_000) * 100, 5)
})

// One key opens spot and futures, and at OKX both are the same money.
test('the money of one account counts once', async ({ page, context }) => {
  await fakeOkx(context)
  await page.goto('/perp/okx-futures/BTC-USDT-USDT')
  await connect(page, 'Live', 'See your accounts')
  // 90,000 USDT and 2 BTC at 60,000, on the account and in the total.
  await expect(page.getByText('$210,000.00', { exact: true })).toHaveCount(2)
})

// A chart of a token on a chain used to hide every exchange from what asked
// next. The account opened a moment later could not be read, its orders were
// not heard, and nothing it lost reached the daily loss limit.
test('an account opens beside a chart of a token', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Live')
  await expect.poll(okx.listening).toBe(true)

  // The next day, with the keys still locked.
  okx.hangUp()
  await page.goto(
    '/dex/jupiter/JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN-USDC',
  )
  await page.getByRole('button', { name: 'Accounts', exact: true }).click()
  await page.getByRole('button', { name: 'Unlock' }).first().click()
  await page.getByLabel('Password').fill('correct horse battery')
  await page.keyboard.press('Enter')

  await expect(page.getByText('$210,000.00', { exact: true })).toHaveCount(2)
  await expect.poll(okx.listening).toBe(true)
})

test('a live futures order, and the one that closes it', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.goto('/perp/okx-futures/BTC-USDT-USDT')
  await connect(page, 'Live')
  await page.getByRole('button', { name: '10x', exact: true }).click()
  await page.getByLabel('Contracts', { exact: true }).fill('3')
  await confirm(page, /^Buy BTC/)

  await expect.poll(() => okx.orders).toHaveLength(1)
  const position = { instId: 'BTC-USDT-SWAP', ordType: 'market', sz: '3' }
  expect(okx.leverage).toMatchObject([{ lever: 10, mgnMode: 'cross' }])
  expect(okx.orders[0]).toMatchObject({
    paper: false,
    body: { ...position, side: 'buy' },
  })
  expect(okx.orders[0]?.body).not.toHaveProperty('reduceOnly')

  // Pressed for as long as a person does, on a receipt still being printed.
  await page.getByRole('button', { name: 'New order' }).click({ delay: 150 })
  await page.getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByRole('switch', { name: 'Reduce only' }).click()
  await page.getByLabel('Contracts', { exact: true }).fill('3')
  await confirm(page, /^Sell BTC/)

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
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1',
  })

  test('the strip that installs it has a place of its own', async ({
    page,
    context,
  }) => {
    await fakeOkx(context)
    await page.goto('/spot/okx/BTC-USDT')
    const strip = page.getByRole('region', {
      name: 'Install Pairlens on your phone',
    })
    const top = page.getByRole('button', { name: 'Change pair' })
    await expect(top).toBeVisible()
    const edge = async () => {
      const box = await strip.boundingBox()
      return box ? box.y + box.height : 0
    }
    expect((await top.boundingBox())?.y).toBeGreaterThan(await edge())
    await page.getByRole('button', { name: 'Discover', exact: true }).click()
    const title = page.getByRole('heading', { name: 'Discover' })
    await expect(title).toBeVisible()
    expect((await title.boundingBox())?.y).toBeGreaterThan(await edge())

    await strip.getByRole('button', { name: 'Install Pairlens' }).click()
    const guide = page.getByRole('dialog', { name: 'Make it an app.' })
    await expect(guide).toContainText('Add to Home Screen')
    await guide.getByRole('button', { name: 'Close' }).click()
    await expect(guide).toBeHidden()

    // Closed is closed.
    await strip.getByRole('button', { name: 'Dismiss' }).click()
    await expect(strip).toBeHidden()
    await page.reload()
    await expect(top).toBeVisible()
    await expect(strip).toBeHidden()
  })

  test('a live order at a price', async ({ page, context }) => {
    const okx = await fakeOkx(context)
    await page.goto('/spot/okx/BTC-USDT')
    await connect(page, 'Live')
    // The price is there already, and changes its look when it is tapped.
    await page.getByLabel('Limit').click()
    await page.getByLabel('Limit').fill('50000')
    await page.getByLabel('Amount').fill('600')
    await confirm(page, /^Slide to buy/)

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
    await confirm(page, /^Slide to buy/)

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
