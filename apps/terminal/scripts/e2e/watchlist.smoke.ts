// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The star beside the price opens the lists. A press puts the pair on one or
 * takes it off, a name makes a new one, and the star closes what it opened.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'

test('a pair goes on a list, off it and on a new one', async ({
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
  await fakeOkx(context)
  await context.addInitScript(() => {
    localStorage.setItem('pairlens:analytics-enabled', 'false')
    localStorage.setItem('pairlens:section-tours-disabled', '1')
    localStorage.setItem('pairlens:get-started-dismissed', '1')
  })
  await page.goto('/spot/okx/BTC-USDT')

  /** The saved lists that have bitcoin on them. */
  const on = () =>
    page.evaluate(() =>
      (
        JSON.parse(
          localStorage.getItem('pairlens:persistence:watchlists:local') ?? '{}',
        ).lists as Array<{ name: string; symbols: Array<string> }>
      )
        .filter((list) => list.symbols.includes('spot:BTC-USDT'))
        .map((list) => list.name),
    )
  const star = page.getByRole('button', { name: 'Manage watchlists' })
  const menu = page.getByRole('dialog', { name: /Bitcoin|BTC/ })
  const list = (name: string) => menu.getByRole('checkbox', { name })

  await star.click()
  await expect(menu).toBeVisible()
  // The star took the focus on its way, which must not open it once more.
  await star.click()
  await expect(menu).toHaveCount(0)

  await star.click()
  await expect(list('Top Crypto')).toBeChecked()
  await expect(list('Favorites')).not.toBeChecked()
  await list('Favorites').click()
  await expect(list('Favorites')).toBeChecked()
  await expect.poll(on).toEqual(['Favorites', 'Top Crypto'])
  await list('Top Crypto').click()
  await expect(list('Top Crypto')).not.toBeChecked()
  await expect.poll(on).toEqual(['Favorites'])

  await menu.getByRole('button', { name: 'New watchlist' }).click()
  const name = menu.getByRole('textbox')
  await expect(name).toBeFocused()
  await name.fill('Swing')
  await name.press('Enter')
  await expect(list('Swing')).toBeChecked()
  await expect.poll(on).toEqual(['Favorites', 'Swing'])

  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(star).toHaveAttribute('aria-pressed', 'true')

  // The words of the toolbar stand over the star. A pointer that comes from
  // there goes through them.
  await page.getByRole('menuitem', { name: 'Price scale: Price' }).hover()
  await expect(page.locator('[data-slot=tooltip-content]')).toBeVisible()
  const { x, y, width, height } = (await star.boundingBox())!
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 12 })
  await page.mouse.down()
  await page.mouse.up()
  await expect(menu).toBeVisible()
  expect(errors).toEqual([])
})
