// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Hyperliquid from the button to the exchange: the first one on our own
 * library. It has no API keys, so an address and an API wallet are connected,
 * and what arrives there was signed in the browser.
 */
import { expect, test } from '@playwright/test'
import { HYPERLIQUID, fakeHyperliquid } from './fake-hyperliquid'
import { confirm, connect, readyToTrade } from './ready-to-trade'

const CONTRACT = '/perp/hyperliquid/BTC-USDC-USDC'

test.beforeEach(async ({ context, baseURL, page }) => {
  test.setTimeout(60_000)
  await readyToTrade({ context, baseURL, page })
})

test('a live order with leverage, and the one that closes it', async ({
  page,
  context,
}) => {
  const hyperliquid = await fakeHyperliquid(context)
  await page.goto(CONTRACT)
  await connect(page, 'Live', 'Start trading', HYPERLIQUID)
  await page.getByRole('button', { name: '10x', exact: true }).click()
  await page.getByLabel('Contracts', { exact: true }).fill('0.01')
  await confirm(page, /^Buy BTC/)

  await expect.poll(() => hyperliquid.of('order')).toHaveLength(1)
  expect(hyperliquid.of('updateLeverage')).toEqual([
    {
      paper: false,
      action: { type: 'updateLeverage', asset: 0, isCross: true, leverage: 10 },
    },
  ])
  const [{ paper, action }] = hyperliquid.of('order')
  expect(paper).toBe(false)
  // 5% over the price is as far as a market order goes there.
  const market = {
    a: 0,
    p: '63000',
    s: '0.01',
    t: { limit: { tif: 'Ioc' } },
  }
  expect(action['orders']).toMatchObject([{ ...market, b: true, r: false }])
  // Nobody else is named in it, who would be paid for it.
  expect(action).not.toHaveProperty('builder')

  await page.getByRole('button', { name: 'New order' }).click({ delay: 150 })
  await page.getByRole('button', { name: 'Sell', exact: true }).click()
  await page.getByRole('switch', { name: 'Reduce only' }).click()
  await page.getByLabel('Contracts', { exact: true }).fill('0.01')
  await confirm(page, /^Sell BTC/)
  await expect.poll(() => hyperliquid.of('order')).toHaveLength(2)
  const [, close] = hyperliquid.of('order')
  expect(close.action['orders']).toMatchObject([
    { a: 0, b: false, s: '0.01', r: true },
  ])
  expect(hyperliquid.of('updateLeverage')).toHaveLength(1)
})

test('a key that trades for another address says so', async ({
  page,
  context,
}) => {
  const hyperliquid = await fakeHyperliquid(context)
  hyperliquid.giveKeyTo(`0x${'bb'.repeat(20)}`)
  await page.goto(CONTRACT)
  // The other button: the message lies over the one that starts trading.
  await connect(page, 'Paper', 'See your accounts', HYPERLIQUID)
  await expect(
    page.getByText(/This API wallet belongs to another address/),
  ).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 402, height: 874 },
    isMobile: true,
    hasTouch: true,
  })

  test('a paper order goes to the test network', async ({ page, context }) => {
    const hyperliquid = await fakeHyperliquid(context)
    await page.goto(CONTRACT)
    await connect(page, 'Paper', 'Start trading', HYPERLIQUID)
    await page.getByLabel('Contracts', { exact: true }).fill('0.01')
    await confirm(page, /^Slide to buy/)

    await expect.poll(() => hyperliquid.of('order')).toHaveLength(1)
    const [{ paper, action }] = hyperliquid.of('order')
    expect(paper).toBe(true)
    expect(action['orders']).toMatchObject([{ a: 0, b: true, s: '0.01' }])
  })
})
