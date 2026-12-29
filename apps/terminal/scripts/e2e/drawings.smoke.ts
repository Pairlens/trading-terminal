// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Drawing on the chart in the built terminal: with a real pointer, a trade that
 * goes from a drawing to the exchange with its stop and its target on it, and
 * the assistant, which draws in front of you.
 */
import { expect, test } from '@playwright/test'
import { PRICE, fakeOkx } from './fake-okx'
import { WITH_PRETEND_AI, pretendAi } from './pretend-ai'
import { confirm, connect, readyToTrade } from './ready-to-trade'
import type { Page } from '@playwright/test'

test.beforeEach(async ({ context, baseURL, page }) => {
  test.setTimeout(60_000)
  await readyToTrade({ context, baseURL, page })
})

/** Takes a tool out of the toolbar beside the chart. */
async function pick(page: Page, family: string, tool: string) {
  await page
    .getByRole('toolbar', { name: 'Drawing tools' })
    .getByRole('button', { name: new RegExp(`^${family}`) })
    .hover()
  await page.getByRole('button', { name: tool, exact: true }).click()
}

/** Clicks the chart, at a share of its width and of its height. */
async function clickAt(page: Page, across: number, down: number) {
  const chart = (await page.locator('.draw-layer').first().boundingBox())!
  const x = chart.x + (chart.width - 80) * across
  const y = chart.y + (chart.height - 24) * down
  await page.mouse.move(x, y, { steps: 6 })
  await page.mouse.down()
  await page.mouse.up()
}

test('a trade that was drawn goes out with its stop and target', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.goto('/spot/okx/BTC-USDT')
  await connect(page, 'Paper')

  await pick(page, 'Plan a trade', 'Long position')
  // Under the price, and up from there: click, move, click.
  await clickAt(page, 0.4, 0.7)
  await clickAt(page, 0.6, 0.3)
  await page.getByRole('button', { name: 'Fill the ticket' }).click()

  const field = (name: string) => page.getByRole('spinbutton', { name })
  const read = async (name: string) => Number(await field(name).inputValue())
  await expect(field('Take profit')).toBeVisible()
  const entry = await read('Limit price')
  const target = await read('Take profit')
  const stop = await read('Stop loss')
  expect(stop).toBeLessThan(entry)
  expect(entry).toBeLessThan(target)
  // Nothing leaves before the button.
  expect(okx.orders).toHaveLength(0)

  await page.getByLabel('Amount', { exact: true }).fill('600')
  await expect(page.getByText('At the target')).toBeVisible()
  await confirm(page, /^Buy BTC/)
  await expect.poll(() => okx.orders).toHaveLength(1)
  expect(okx.orders[0]).toMatchObject({
    paper: true,
    body: { instId: 'BTC-USDT', side: 'buy', ordType: 'limit' },
  })
  const { px, attachAlgoOrds } = okx.orders[0].body as {
    px: string
    attachAlgoOrds: Array<Record<string, string>>
  }
  expect(Number(px)).toBe(entry)
  expect(attachAlgoOrds).toHaveLength(1)
  expect(Number(attachAlgoOrds[0].tpTriggerPx)).toBe(target)
  expect(Number(attachAlgoOrds[0].slTriggerPx)).toBe(stop)
})

test('the assistant draws what it adds, and goes home', async ({
  page,
  context,
}) => {
  await fakeOkx(context)
  await context.addInitScript((stored) => {
    for (const [key, value] of Object.entries(stored))
      localStorage.setItem(key, value)
  }, WITH_PRETEND_AI)
  await pretendAi(context, [
    { calls: [{ name: 'get_candles', args: { pair: 'BTC-USDT' } }] },
    {
      calls: [
        { name: 'draw_horizontal_line', args: { price: PRICE, label: 'Here' } },
        { name: 'add_indicator', args: { type: 'EMA', period: 20 } },
      ],
    },
    { text: 'Two things are on your chart now.' },
  ])
  await page.goto('/spot/okx/BTC-USDT')
  await expect(page.locator('.draw-layer').first()).toBeVisible()
  await page.keyboard.press('Control+/')
  const question = page.locator('.assistant-window textarea')
  await question.fill('Mark the level')
  await question.press('Enter')

  const hand = page.locator('.drawing-hand')
  await expect(hand).toBeVisible()
  const from = (await hand.boundingBox())!
  // On the chart it goes from the left to the right, along the line.
  await expect
    .poll(async () => (await hand.boundingBox())?.x ?? 0)
    .toBeGreaterThan(from.x + 300)
  await expect(page.getByText('Two things are on your chart')).toBeVisible()
  await expect(hand).toHaveCount(0, { timeout: 15_000 })

  const saved = await page.evaluate(() => [
    localStorage.getItem('pairlens:terminal.drawings'),
    localStorage.getItem('pairlens:terminal.indicators'),
  ])
  expect(saved[0]).toMatch(/"id":"assistant-[^}]*"label":"Here"/)
  expect(saved[1]).toContain('EMA')
})
