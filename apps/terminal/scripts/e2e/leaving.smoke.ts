// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from '@playwright/test'

/**
 * Leaving a page that is still loading. Safari cuts off what the old page was
 * loading, and the terminal took that for a new release and reloaded: you were
 * back where you came from.
 */
test('somebody who leaves while the page loads gets where they are going', async ({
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
  })
  await page.goto('/spot/okx/BTC-USDT')
  await expect(
    page.getByRole('button', { name: 'Manage watchlists' }),
  ).toBeVisible()

  // The next page takes its time, and in that time a chunk of this one fails.
  await page.route('**/workflows', async (route) => {
    await new Promise((done) => setTimeout(done, 1_000))
    await route.fallback()
  })
  await page.evaluate(() => {
    setTimeout(
      () =>
        window.dispatchEvent(
          new Event('vite:preloadError', { cancelable: true }),
        ),
      400,
    )
  })
  await page.goto('/workflows')
  await expect(page).toHaveURL(/\/workflows$/)
  await expect(page.getByText('Start from a plan')).toBeVisible()
})
