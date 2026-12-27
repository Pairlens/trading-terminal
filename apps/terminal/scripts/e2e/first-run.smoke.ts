// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const email = 'smoke@example.test'
const blocker =
  /^\/assets\/.*(?:analytics|track|stats|posthog|telemetry|consent)/i

// Each test gets a fresh profile. Only the built client and auth stubs are reachable.
test.beforeEach(async ({ context, baseURL }) => {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  )

  // #48: refusing a first-party analytics-events-<hash>.js broke the entry
  // graph. Block by path before navigation, including lazy chunks.
  await context.route(
    (url) => blocker.test(url.pathname),
    (route) => route.abort('blockedbyclient'),
  )
  await context.route('/api/**', (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (pathname === '/api/auth/get-session') {
      return route.fulfill({ json: null })
    }
    if (
      pathname === '/api/auth/email-otp/send-verification-otp' &&
      request.method() === 'POST'
    ) {
      expect
        .soft(request.postDataJSON())
        .toMatchObject({ email, type: 'sign-in' })
      return route.fulfill({ json: { success: true } })
    }
    return route.abort()
  })
})

test.afterEach(async ({ page }) => {
  expect((await page.pageErrors()).map((error) => error.message)).toEqual([])
})

function checklist(page: Page) {
  // Discover sometimes marks siblings aria-hidden even while this card is
  // visible. Scope to its labelled section and tap the actual text on screen.
  return page.locator('section[aria-labelledby="first-run-get-started-title"]')
}

async function start(page: Page, mobile = false) {
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveAttribute(
    'data-viewport',
    mobile ? 'mobile' : 'desktop',
  )
  const decline = page.getByText('No thanks', { exact: true })
  await expect(
    decline,
    'The built terminal must mount under the blocker',
  ).toBeVisible()
  if (mobile) await decline.tap()
  else await decline.click()
  if (!mobile) {
    // The page's own tip has the floor, and the checklist waits for it. Close
    // only this one: the Accounts tip must still be pending afterwards.
    const tip = page.getByRole('dialog', { name: 'Every market, one list' })
    await expect(tip).toBeVisible()
    await expect(checklist(page)).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(tip).toBeHidden()
  }
  await expect(checklist(page)).toBeVisible()
  // A missing styles-*.css left the shell mounted but unstyled in #48.
  await expect(checklist(page)).toHaveCSS('position', 'fixed')
  if (mobile) {
    // Wait for route sync to own the address before tapping a row (#47).
    await expect(page).toHaveURL(/\/spot\/[^/]+\/[^/]+$/)
  }
}

async function connect(page: Page, mobile: boolean) {
  const chart = page.url()
  const row = checklist(page).getByText('Connect your first account', {
    exact: true,
  })
  if (mobile) await row.tap()
  else await row.click()
  const picker = page.getByRole('dialog', { name: 'Connect an account' })
  await expect(picker).toBeVisible()
  // The phone consumes ?add=true and stacks the picker over the chart.
  await expect(page).toHaveURL(mobile ? chart : '/accounts')
  await expect(
    page.getByText('Connect your venues', { exact: true }),
  ).toHaveCount(0)
  const exchange = picker.getByRole('button', { name: /^Crypto Exchange/ })
  if (mobile) await exchange.tap()
  else await exchange.click()
  await expect(
    page.getByRole('dialog').getByText(/^Before you trade/),
  ).toBeVisible()
}

test('the styled desktop boots with a content blocker and opens the account picker', async ({
  page,
}) => {
  await start(page)
  await connect(page, false)
})

// Nobody would see it: every logo still shows, after twice as many requests.
test('a logo the list of coins names is not looked up as well', async ({
  context,
  page,
}) => {
  const logo = '/api/storage/symbol-logos/smk.webp'
  const change = { percentChange1h: 1, percentChange24h: 9, percentChange7d: 2 }
  const coin = { symbol: 'SMK', name: 'Smoke', price: 1, volume24h: 1e9 }
  await context.route('/api/top-coins', (route) =>
    route.fulfill({
      json: {
        coins: [
          {
            ...coin,
            ...change,
            rank: 1,
            slug: 'smoke',
            marketCap: 1e12,
            logoUrl: logo,
          },
        ],
        updatedAt: new Date().toISOString(),
      },
    }),
  )
  await context.route(logo, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
    }),
  )
  const lookups: Array<string> = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (pathname.startsWith('/api/symbol-logo/')) lookups.push(pathname)
  })
  await start(page)
  await expect(page.locator(`img[src$="${logo}"]`).first()).toBeAttached()
  expect(lookups).not.toContain('/api/symbol-logo/smk')
})

test.describe('phone', () => {
  test.use({
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
  })

  test.beforeEach(async ({ page }) => {
    await start(page, true)
  })

  test('Welcome tour opens outside the shell and Back restores the chart', async ({
    page,
  }) => {
    const chart = page.url()
    await checklist(page)
      .getByText('Take the Welcome tour', { exact: true })
      .tap()
    await expect(
      page.getByRole('heading', { name: 'Choose your language' }),
    ).toBeVisible()
    await expect(page).toHaveURL('/onboarding')
    await page.getByText('English', { exact: true }).tap()
    await expect(page.getByRole('radio', { name: 'English' })).toBeChecked()
    await page.getByRole('button', { name: 'Continue', exact: true }).tap()
    await expect(
      page.getByRole('button', { name: 'Begin setup' }),
    ).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(chart)
    await expect(
      page
        .getByRole('navigation', { name: 'Destinations' })
        .getByRole('button', { name: 'Chart' }),
    ).toHaveAttribute('aria-current', 'page')
    await expect(checklist(page)).toBeVisible()
  })

  test('Sign in stays on the email form and requests a mock code', async ({
    page,
  }) => {
    await checklist(page)
      .getByText(/^Sign in to sync/)
      .tap()
    await page.getByPlaceholder('you@example.com').fill(email)
    await expect(page).toHaveURL('/sign-in')
    await page.getByRole('button', { name: 'Continue', exact: true }).tap()
    await expect(page.getByText(email, { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Change it' })).toBeVisible()
  })

  test('Connect opens the picker and reaches the trading gate', async ({
    page,
  }) => {
    await connect(page, true)
  })
})
