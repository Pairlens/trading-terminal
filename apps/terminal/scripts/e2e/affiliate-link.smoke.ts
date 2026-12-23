// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from '@playwright/test'

const SIGN_UP = 'https://www.okx.com/join/47447298'

test('an affiliate link counts when the desktop app sends a sign-up to the browser', async ({
  context,
  page,
  baseURL,
}) => {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  )
  await context.route('/api/**', (route) => route.abort())
  await context.route(
    'https://api.pairlens.finance/api/affiliate-links?ref=crypto-jane',
    (route) =>
      route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' },
        json: { links: { okx: { url: SIGN_UP } } },
      }),
  )
  await context.route(SIGN_UP, (route) =>
    route.fulfill({ contentType: 'text/html', body: 'Join OKX' }),
  )

  // A slow connection: the code that remembers the link arrives after the
  // router has already dropped it from the address.
  await context.route('/assets/*.js', async (route) => {
    const response = await route.fetch()
    const body = await response.text()
    if (body.includes('pairlens.referral-code')) {
      await page.waitForURL((url) => !url.searchParams.has('ref'))
    }
    await route.fulfill({ response, body })
  })

  await page.goto('/?ref=crypto-jane', { waitUntil: 'domcontentloaded' })
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem('pairlens.referral-code')),
    )
    .toBe('crypto-jane')

  // What the desktop app opens (signUpHandOffUrl), in the same browser. In a
  // tab of its own, as it does: the terminal is still on its way to
  // `?section=spot` here, and that would cancel a move away from it.
  const tab = await context.newPage()
  await tab.goto('/go.html?venue=okx', { waitUntil: 'commit' })
  await expect(tab).toHaveURL(SIGN_UP)
  // The terminal may still be loading in the first one.
  await context.unrouteAll({ behavior: 'ignoreErrors' })
})
