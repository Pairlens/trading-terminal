// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One account on two devices. What somebody arranges on the first is on the
 * second, a new device takes nothing away, and the two keep up from there.
 */
import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

const PAIR = '/spot/okx/BTC-USDT'
const LINE = {
  'okx:BTC-USDT': [
    { id: 'drawn-once', type: 'hline', price: 60_000, visible: true },
  ],
}

type Row = Record<string, unknown>

/** What the account's server keeps, by the address it is kept at. */
class Account {
  rows = new Map<string, Row>()

  answer(method: string, url: URL, body: Row | null) {
    if (url.pathname === '/api/auth/get-session') {
      const at = '2026-12-27T00:00:00.000Z'
      return {
        session: { id: 's', userId: 'u', token: 't', expiresAt: '2099-01-01' },
        user: {
          id: 'u',
          name: 'Smoke',
          email: 'smoke@example.test',
          emailVerified: true,
          createdAt: at,
          updatedAt: at,
        },
      }
    }
    if (url.pathname === '/api/user/chart-state') {
      const key = `chart ${String(body?.pairKey ?? url.searchParams.get('pairKey'))}`
      if (method === 'PUT' && body) this.rows.set(key, body)
      const none = { drawings: [], indicators: [], settings: {} }
      return this.rows.get(key) ?? none
    }
    if (url.pathname.startsWith('/api/user/workspace/')) {
      if (method === 'PUT' && body) {
        this.rows.set(url.pathname, { ...body, updatedAt: Date.now() })
      }
      return this.rows.get(url.pathname) ?? null
    }
    return {}
  }

  /** The boards somebody arranged. */
  get boards(): Array<string> {
    const row = this.rows.get('/api/user/workspace/boards')
    const { items = {} } = (row?.panels ?? {}) as { items?: Row }
    return Object.keys(items)
  }
}

/** A browser of its own, signed in to the account. */
async function device(
  browser: Browser,
  baseURL: string,
  account: Account,
  stored: Record<string, string> = {},
): Promise<Page> {
  const context = await browser.newContext()
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  )
  await context.route('/api/**', (route) => {
    const request = route.request()
    const answer = account.answer(
      request.method(),
      new URL(request.url()),
      request.method() === 'PUT' ? request.postDataJSON() : null,
    )
    return answer
      ? route.fulfill({ json: answer })
      : route.fulfill({ status: 404, json: { error: 'Not found' } })
  })
  await context.addInitScript(
    (mine) => {
      for (const [key, value] of Object.entries(mine)) {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
      }
    },
    {
      'pairlens:auth-token': 't',
      'pairlens:analytics-enabled': 'false',
      'pairlens:section-tours-disabled': '1',
      'pairlens:get-started-dismissed': '1',
      ...stored,
    },
  )
  return context.newPage()
}

const closeButton = (page: Page, panel: string) =>
  page.getByRole('button', { name: `Close ${panel}`, exact: true })

const drawings = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('pairlens:terminal.drawings') ?? '{}'),
  )

test('two devices show the same boards and drawings', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(60_000)
  const account = new Account()

  const laptop = await device(browser, baseURL!, account, {
    'pairlens:terminal.drawings': JSON.stringify(LINE),
  })
  await laptop.goto(PAIR)
  await closeButton(laptop, 'Risk').click()
  await expect(closeButton(laptop, 'Risk')).toHaveCount(0)
  await expect.poll(() => account.boards).toEqual(['terminal.layout'])

  // Nothing was ever arranged here, so it has nothing to say about it.
  const desktop = await device(browser, baseURL!, account)
  await desktop.goto(PAIR)
  await expect(closeButton(desktop, 'Venue ladder')).toBeAttached()
  await expect(closeButton(desktop, 'Risk')).toHaveCount(0)
  await expect.poll(() => drawings(desktop)).toEqual(LINE)

  const before = account.rows.get('/api/user/workspace/boards')
  await closeButton(desktop, 'Venue ladder').click()
  await expect
    .poll(() => account.rows.get('/api/user/workspace/boards'))
    .not.toBe(before)
  await laptop.reload()
  await expect(closeButton(laptop, 'Order book')).toBeAttached()
  await expect(closeButton(laptop, 'Venue ladder')).toHaveCount(0)
  await expect(closeButton(laptop, 'Risk')).toHaveCount(0)
  expect(await drawings(laptop)).toEqual(LINE)

  // A page that is still loading something would complain about it.
  for (const page of [laptop, desktop]) await page.context().close()
})
