// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What every test that places an order needs first: a terminal that talks to
 * nobody but the test's own OKX, an account there, and a hand on the button.
 */
import { expect } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

/** The page may reach itself and OKX, and "Before you trade" is done. */
export async function readyToTrade({
  context,
  page,
  baseURL,
}: {
  context: BrowserContext
  page: Page
  baseURL: string | undefined
}) {
  await context.routeWebSocket(
    (url) => url.host !== new URL(baseURL!).host,
    (socket) => socket.close(),
  )
  await context.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  )
  await context.route('/api/**', (route) => route.abort())
  // The server only lets the page talk to itself. The exchanges the tests
  // answer for are the exceptions.
  await context.route('**/*', async (route) => {
    if (!route.request().isNavigationRequest()) return route.fallback()
    const response = await route.fetch()
    return route.fulfill({
      response,
      headers: {
        ...response.headers(),
        'content-security-policy':
          "connect-src 'self' https://*.okx.com wss://*.okx.com:* https://*.hyperliquid.xyz wss://*.hyperliquid.xyz https://*.hyperliquid-testnet.xyz wss://*.hyperliquid-testnet.xyz",
      },
    })
  })
  // "Before you trade" is done. It has its own tests.
  await page.addInitScript(() => {
    const done = {
      // OKX lets no web page into the accounts it has in Europe.
      'pairlens:country': 'AR',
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
}

const OKX = {
  venue: 'OKX',
  keys: { 'API Key': 'smoke', 'API Secret': 'smoke', Passphrase: 'smoke' },
}

/**
 * Connects a first account from the ticket, at OKX unless told otherwise, and
 * presses the button that goes back to it, or the one that shows the account.
 */
export async function connect(
  page: Page,
  mode: 'Paper' | 'Live',
  then: 'Start trading' | 'See your accounts' = 'Start trading',
  { venue, keys }: { venue: string; keys: Record<string, string> } = OKX,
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
    page.getByText(new RegExp(`^Connect your ${venue}.* account to trade`)),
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
  // Only where there is a page to open an account on.
  if (venue === OKX.venue) {
    await dialog.getByRole('button', { name: /^Yes, I have one/ }).click()
  }
  await dialog.getByRole('button', { name: new RegExp(`^${mode}`) }).click()
  for (const [field, key] of Object.entries(keys)) {
    await dialog.getByLabel(field).fill(key)
  }
  await dialog.getByRole('button', { name: 'Save API Key' }).click()
  await dialog.getByRole('button', { name: then }).click()
  await expect(dialog).toBeHidden()
  // On a wide screen that happened on the Accounts page.
  if (then === 'Start trading') await expect(page).toHaveURL(pair)
}

/** Every order is confirmed by holding the button, or by sliding it across. */
export async function confirm(page: Page, name: RegExp) {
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
