// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { devices, expect, test } from '@playwright/test'
import type { BrowserContext, Page } from '@playwright/test'

/**
 * What a phone shows between the icon and the terminal.
 *
 * It was a black screen until all of the code had run, and then the chart for a
 * moment before Discover. Now the page brings the outline of its first screen
 * along. All of that is over before anybody can look closely, so here the code
 * is held back for as long as it takes to look.
 */
const phone = devices['iPhone 15 Pro']
test.use({
  viewport: phone.viewport,
  hasTouch: true,
  isMobile: true,
  userAgent: phone.userAgent,
})

/** Where the outline and the screen behind it both have to put things. */
const PLACES = [
  { name: 'title', boot: '.pl-boot-title', real: '[data-move="title"]' },
  {
    name: 'first kind of market',
    boot: '[data-boot-screen="discover"] [data-boot-tile="spot"]',
    real: '[data-move-tile]:first-of-type',
  },
  {
    name: 'last kind of market',
    boot: '[data-boot-screen="discover"] [data-boot-tile]:last-of-type',
    real: '[data-move-tile]:last-of-type',
  },
  {
    name: 'strip',
    boot: '[data-boot-screen="discover"] .install-banner-open',
    real: '[data-terminal-shell] .install-banner-open',
  },
  {
    name: 'tabs',
    boot: '[data-boot-screen="discover"] .pl-tab[data-tab="discover"]',
    real: '[data-terminal-shell] .pl-tab[data-tab="discover"]',
  },
]

async function offline(context: BrowserContext, baseURL: string | undefined) {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  await context.addInitScript(() => {
    localStorage.setItem('pairlens:analytics-enabled', 'false')
    localStorage.setItem('pairlens:section-tours-disabled', '1')
    localStorage.setItem('pairlens:get-started-dismissed', '1')
    // Every tab that was ever lit, in order.
    const lit: Array<string> = []
    Object.assign(window, { litTabs: lit })
    new MutationObserver(() => {
      const tab = document
        .querySelector('[data-terminal-shell] .pl-tab[data-on]')
        ?.getAttribute('data-tab')
      if (tab && lit.at(-1) !== tab) lit.push(tab)
    }).observe(document, { childList: true, subtree: true, attributes: true })
  })
}

/** The code stays away until `come` is called. */
async function holdCode(context: BrowserContext) {
  let come = () => {}
  const held = new Promise<void>((resolve) => (come = resolve))
  await context.route(/\/assets\/.*\.js$/, async (route) => {
    await held
    await route.continue().catch(() => {})
  })
  return () => come()
}

const boxOf = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox()
  if (!box) throw new Error(`${selector} is not on the screen`)
  return box
}

test('the first screen is there before the code, in the same place', async ({
  context,
  page,
  baseURL,
}) => {
  await offline(context, baseURL)
  const come = await holdCode(context)
  await page.goto('/', { waitUntil: 'commit' })

  const outline = page.locator('[data-boot-screen="discover"]')
  await expect(outline).toBeVisible()
  await expect(page.locator('[data-boot-screen="chart"]')).toBeHidden()
  await expect(outline.locator('.pl-boot-title')).toHaveText('Discover')
  // Not `document.fonts.ready`: in WebKit that waits for the whole page, and so
  // for the code that is held back here.
  await page.waitForFunction(() => {
    const states = [...document.fonts].map((face) => face.status)
    return states.includes('loaded') && !states.includes('loading')
  })
  const before = new Map<string, unknown>()
  for (const { name, boot } of PLACES) before.set(name, await boxOf(page, boot))

  come()
  await expect(page.locator('html')).not.toHaveAttribute('data-boot')
  await expect(page.locator('[data-move="title"]')).toBeVisible()
  await expect(page.locator('#pl-boot')).toBeEmpty()
  for (const { name, real } of PLACES) {
    const was = before.get(name) as Awaited<ReturnType<typeof boxOf>>
    const is = await boxOf(page, real)
    for (const side of ['x', 'y', 'height'] as const) {
      expect(Math.abs(is[side] - was[side]), `${name}: ${side}`).toBeLessThan(2)
    }
  }
  // The chart used to stand there first, for a third of a second.
  const lit = await page.evaluate(
    () => (window as unknown as { litTabs: Array<string> }).litTabs,
  )
  expect(lit).toEqual(['discover'])
})

test('the next start speaks the language of the last one', async ({
  context,
  page,
  baseURL,
}) => {
  await offline(context, baseURL)
  await context.addInitScript(() => {
    localStorage.setItem('pairlens:language', JSON.stringify('es'))
  })
  await page.goto('/')
  await expect(page.locator('html')).not.toHaveAttribute('data-boot')
  const title = await page.locator('[data-move="title"]').textContent()
  const size = (await boxOf(page, '[data-move="title"]')).height

  const come = await holdCode(context)
  await page.goto('/', { waitUntil: 'commit' })
  const outline = page.locator('.pl-boot-title')
  await expect(outline).toBeVisible()
  await expect(outline).toHaveText(title ?? '')
  expect((await boxOf(page, '.pl-boot-title')).height).toBeCloseTo(size, 0)
  come()
})

test('a link to a market starts with its chart', async ({
  context,
  page,
  baseURL,
}) => {
  await offline(context, baseURL)
  const come = await holdCode(context)
  await page.goto('/spot/okx/ETH-USDT', { waitUntil: 'commit' })
  const outline = page.locator('[data-boot-screen="chart"]')
  await expect(outline).toBeVisible()
  await expect(outline).toContainText('ETH-USDT')
  come()
  await expect(page.locator('html')).not.toHaveAttribute('data-boot')
  await expect(
    page.locator('[data-terminal-shell] .pl-tab[data-tab="chart"]'),
  ).toHaveAttribute('data-on')
})

test('only the phone gets the outline and the code of the phone', async ({
  browser,
  baseURL,
}) => {
  const askedFor = async (path: string, wide: boolean) => {
    const context = await browser.newContext({
      baseURL,
      locale: 'en-US',
      viewport: wide ? { width: 1440, height: 900 } : phone.viewport,
    })
    await offline(context, baseURL)
    const come = await holdCode(context)
    const page = await context.newPage()
    await page.goto(path, { waitUntil: 'commit' })
    await expect(page.locator('html')).toHaveAttribute('data-viewport')
    await expect(page.locator('#pl-boot')).toBeAttached()
    const links = await page.locator('link[rel="modulepreload"]').count()
    const outline = await page.locator('#pl-boot').isVisible()
    come()
    await context.close()
    return { links, outline }
  }
  const small = await askedFor('/', false)
  const wide = await askedFor('/', true)
  const tour = await askedFor('/onboarding', false)
  expect(small.outline).toBe(true)
  expect(wide.outline).toBe(false)
  expect(tour.outline).toBe(false)
  expect(small.links).toBeGreaterThan(wide.links)
  expect(tour.links).toBe(wide.links)
})
