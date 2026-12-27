// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from '@playwright/test'

/**
 * The star, the venue and the account stand in the chart. While the chart's
 * code was still on its way they stood in the top bar, and whoever pressed one
 * just then pressed nothing.
 */
test('the star is in one place from the start', async ({
  context,
  page,
  baseURL,
}) => {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  await context.addInitScript(() => {
    localStorage.setItem('pairlens:analytics-enabled', 'false')
    localStorage.setItem('pairlens:section-tours-disabled', '1')
    localStorage.setItem('pairlens:get-started-dismissed', '1')
    new MutationObserver(() => {
      const inTopBar = 'header button[aria-label="Manage watchlists"]'
      if (document.querySelector(inTopBar)) {
        document.documentElement.dataset.starInTopBar = ''
      }
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/spot/okx/BTC-USDT')

  const star = page.getByRole('button', { name: 'Manage watchlists' })
  await expect(page.getByRole('region', { name: 'Chart' })).toContainText('BTC')
  await expect(star).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-star-in-top-bar')

  await star.click()
  await expect(
    page.getByRole('button', { name: 'New watchlist' }),
  ).toBeVisible()
})
