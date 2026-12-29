// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A pair is held against the one on the chart: pointing at it draws its line,
 * a press keeps it, and a second press takes it off again. One button clears
 * them all.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'

test('a pair is compared by pointing, kept by a press', async ({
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
  // Read from the bars, so they are in.
  await expect(page.getByText('Regime')).toBeVisible()

  const kept = () =>
    page.evaluate(
      () =>
        (
          JSON.parse(
            localStorage.getItem('pairlens:terminal.compareSymbols') ?? '{}',
          )['BTC-USDT'] ?? []
        ).length,
    )
  const chart = page.getByRole('region', { name: 'Chart', exact: true })
  // What the chart says at the top about the line of ether.
  const line = chart.getByText(/^ETH\+\d+\.\d\d%$/)

  await page.getByRole('button', { name: 'Compare' }).click()
  const search = page.getByPlaceholder('Compare with...')
  await expect(search).toBeFocused()
  await search.fill('ETH')
  const ether = page.getByRole('option').filter({ hasText: 'ETH/USDT' }).first()

  await ether.hover()
  await expect(line).toBeVisible()
  expect(await kept()).toBe(0)

  await ether.click()
  await expect(ether).toHaveAttribute('aria-selected', 'true')
  await expect.poll(kept).toBe(1)
  await expect(page.getByRole('radio', { name: 'Percent' })).toBeChecked()

  await ether.click()
  await expect(ether).toHaveAttribute('aria-selected', 'false')
  await expect.poll(kept).toBe(0)

  // Everything off with one press, and back with another.
  await ether.click()
  await expect.poll(kept).toBe(1)
  await page.getByRole('button', { name: 'Clear all comparisons' }).click()
  await expect.poll(kept).toBe(0)
  await page
    .getByRole('region', { name: 'Messages' })
    .getByRole('button', { name: 'Undo' })
    .click()
  await expect.poll(kept).toBe(1)
  // Once on the chart, once in the panel.
  await expect(line).toHaveCount(2)
  await page.getByRole('button', { name: 'Clear all', exact: true }).click()
  await expect.poll(kept).toBe(0)

  await search.focus()
  await page.keyboard.press('Escape')
  await expect(search).toHaveCount(0)
  await expect(line).toHaveCount(0)
  expect(errors).toEqual([])
})
