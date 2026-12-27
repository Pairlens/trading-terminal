// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bots with two windows open. One of them runs the bots, and both have to say
 * the same about them.
 */
import { expect, test } from '@playwright/test'
import { fakeOkx } from './fake-okx'
import type { Page } from '@playwright/test'

const strategy = {
  id: 'strategy',
  name: 'Strategy',
  source: '',
  meta: {
    id: 'strategy',
    title: 'Strategy',
    pane: 'overlay',
    inputs: [],
    series: [],
    strategy: {
      initialCapital: 10_000,
      positionSize: 1,
      fee: 0,
      slippage: 0,
      allowShort: false,
    },
  },
  metaError: null,
  createdAt: 1,
  updatedAt: 1,
}

const bot = (name: string, more: object = {}) => ({
  id: name,
  name,
  scriptId: 'strategy',
  params: {},
  market: 'okx',
  pair: 'BTC-USDT',
  timeframe: '1h',
  mode: 'paper',
  sizing: { kind: 'percent-equity', value: 0.1 },
  guards: {},
  enabled: true,
  createdAt: 1,
  updatedAt: 1,
  ...more,
})

const status = (page: Page, name: string) =>
  page.evaluate(
    (id) =>
      JSON.parse(localStorage.getItem('pairlens:bot-runs') ?? '{}')[id]?.status,
    name,
  )

test('a bot that runs in one window says so in the next one', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(60_000)
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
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
  await context.addInitScript(
    (stored) => {
      for (const [key, value] of Object.entries(stored)) {
        if (localStorage.getItem(key) === null) localStorage.setItem(key, value)
      }
    },
    {
      'pairlens:country': 'ES',
      'pairlens:analytics-enabled': 'false',
      'pairlens:section-tours-disabled': '1',
      'pairlens:get-started-dismissed': '1',
      'pairlens:indicator-scripts': JSON.stringify([strategy]),
      'pairlens:bots': JSON.stringify([bot('Trend'), bot('Range')]),
    },
  )

  await page.goto('/bots?bot=Trend')
  await expect.poll(() => status(page, 'Trend')).toBe('running')
  await expect.poll(() => status(page, 'Range')).toBe('running')

  const other = await context.newPage()
  await other.goto('/bots?bot=Trend')
  const running = (at: Page) => at.getByText('Running', { exact: true })
  await expect(running(page).first()).toBeVisible()
  await expect(running(other).first()).toBeVisible()

  // Deleting one there leaves the other one running here.
  await other.getByRole('button', { name: 'Bot actions' }).last().click()
  await other.getByRole('menuitem', { name: 'Delete' }).click()
  await other.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('switch', { name: /Range/ })).toHaveCount(0)
  await expect.poll(() => status(page, 'Range')).toBeUndefined()
  expect(await status(page, 'Trend')).toBe('running')

  // The other one goes on with it when this window is closed.
  await page.close()
  await expect.poll(() => status(other, 'Trend')).toBe('running')
  await other.getByRole('switch', { name: /Trend/ }).click()
  await expect.poll(() => status(other, 'Trend')).toBe('stopped')
})
