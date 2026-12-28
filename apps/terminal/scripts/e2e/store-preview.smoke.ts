// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A board in the Workspace Store is looked at with its real panels in it: the
 * price of the exchange on the card that grows, and again on the board's own
 * page. It is a picture all the same, so nothing in it can be pressed and
 * nobody's settings change.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'
import type { Page } from '@playwright/test'

const BOARD = 'template:scalpers-cockpit'

/** What the pretend OKX says bitcoin costs. */
const PRICE = /60,000\.0/

const panel = (page: Page, type: string) =>
  page.locator(`section[data-pane-type="${type}"]`)

/** Everything somebody could have chosen: lists that were fetched are not. */
const choices = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      Object.entries(localStorage).filter(([key]) =>
        /terminal\.|chart|layout|pair-picker|picture|recent|watchlist/.test(
          key,
        ),
      ),
    ),
  )

test('a board is looked at with real panels, and nothing is touched', async ({
  context,
  page,
  baseURL,
}) => {
  test.setTimeout(45_000)
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  // The server only lets the page talk to itself, OKX is answered here.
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
  await page.addInitScript(() => {
    localStorage.setItem('pairlens:country', 'ES')
    localStorage.setItem('pairlens:analytics-enabled', 'false')
    localStorage.setItem('pairlens:section-tours-disabled', '1')
    localStorage.setItem('pairlens:get-started-dismissed', '1')
  })

  await page.goto('/workspace-store')
  const card = page.locator(`[data-desk="${BOARD}"]`)
  await expect(card).toBeVisible()
  await expect(page.locator('[data-pane-type]')).toHaveCount(0)
  const before = await choices(page)

  // The mouse rests on a card, and it grows.
  await card.getByRole('link').hover()
  await expect(panel(page, 'chart')).toContainText(PRICE)
  await expect(panel(page, 'chart')).toHaveCSS('opacity', '1')
  // Without an account the ticket is there to be seen, not a way to connect.
  await expect(panel(page, 'trade-entry')).toContainText('Buy')
  await expect(panel(page, 'trade-entry')).toHaveCSS('opacity', '1')
  expect(
    await panel(page, 'trade-entry').evaluate(
      (pane) => pane.closest('[inert]') !== null,
    ),
  ).toBe(true)

  // The mouse leaves, and nothing is left of it.
  await page.mouse.move(2, 2)
  await expect(page.locator('[data-pane-type]')).toHaveCount(0)

  await card.getByRole('link').click()
  await expect(page).toHaveURL(/template=/)
  await expect(panel(page, 'chart')).toContainText(PRICE)
  await expect(panel(page, 'orderbook')).toBeAttached()

  expect(await choices(page)).toEqual(before)
})
