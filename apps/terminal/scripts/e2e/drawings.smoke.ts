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

test('a short that was drawn sells the perpetual', async ({
  page,
  context,
}) => {
  const okx = await fakeOkx(context)
  await page.goto('/perp/okx-futures/BTC-USDT-USDT')
  await connect(page, 'Paper')

  await pick(page, 'Plan a trade', 'Short position')
  // Over the price, and down from there.
  await clickAt(page, 0.4, 0.3)
  await clickAt(page, 0.6, 0.7)
  await page.getByRole('button', { name: 'Fill the ticket' }).click()

  const field = (name: string) => page.getByRole('spinbutton', { name })
  const read = async (name: string) => Number(await field(name).inputValue())
  await expect(field('Take profit')).toBeVisible()
  const entry = await read('Limit price')
  const target = await read('Take profit')
  const stop = await read('Stop loss')
  expect(target).toBeLessThan(entry)
  expect(entry).toBeLessThan(stop)
  expect(okx.orders).toHaveLength(0)

  await page.getByRole('spinbutton', { name: 'Contracts' }).fill('2')
  await confirm(page, /^Sell BTC/)
  await expect.poll(() => okx.orders).toHaveLength(1)
  expect(okx.orders[0]).toMatchObject({
    paper: true,
    body: {
      instId: 'BTC-USDT-SWAP',
      side: 'sell',
      ordType: 'limit',
      sz: '2',
    },
  })
  const { attachAlgoOrds } = okx.orders[0].body as {
    attachAlgoOrds: Array<Record<string, string>>
  }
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
  await page.getByRole('button', { name: 'Open the assistant' }).click()
  const chat = page.getByRole('dialog', { name: 'Assistant' })
  // The word for the AI is there once the AI is.
  await expect(chat.getByText('slow', { exact: true })).toBeVisible()

  // Every place the hand is put while its pen is on the chart. Told by the
  // page, because a slow machine draws the whole line in a few frames.
  const drawnAt = await page.evaluateHandle(() => {
    const places: Array<number> = []
    new MutationObserver((changes) => {
      for (const { target, oldValue } of changes) {
        if (!(target as Element).matches('.drawing-hand')) continue
        const x = /translate\(([-\d.]+)px/.exec(oldValue ?? '')
        if (x && oldValue?.includes('z-index')) places.push(Number(x[1]))
      }
    }).observe(document.body, {
      subtree: true,
      attributeFilter: ['style'],
      attributeOldValue: true,
    })
    return places
  })
  await chat.getByRole('textbox').fill('Mark the level')
  await chat.getByRole('textbox').press('Enter')

  await expect(page.getByText('Two things are on your chart')).toBeVisible()
  // It goes along with the line, all the way to the price axis, and then home.
  const chart = (await page.locator('.draw-layer').first().boundingBox())!
  await expect
    .poll(() => drawnAt.evaluate((all) => Math.max(...all) - all[0]))
    .toBeGreaterThan(chart.width * 0.75)
  await expect(page.locator('.drawing-hand')).toHaveCount(0, {
    timeout: 15_000,
  })

  const saved = await page.evaluate(() => [
    localStorage.getItem('pairlens:terminal.drawings'),
    localStorage.getItem('pairlens:terminal.indicators'),
  ])
  expect(saved[0]).toMatch(/"id":"assistant-[^}]*"label":"Here"/)
  expect(saved[1]).toContain('EMA')
})

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 402, height: 729 },
    isMobile: true,
    hasTouch: true,
  })

  test('a finger sets the points, and the list has what was drawn', async ({
    page,
    context,
  }) => {
    await fakeOkx(context)
    await page.goto('/spot/okx/BTC-USDT')
    const press = (name: string | RegExp) =>
      page.getByRole('button', { name, exact: true }).first().tap()
    const saved = () =>
      page.evaluate(() => {
        const all = localStorage.getItem('pairlens:terminal.drawings')
        return Object.values(JSON.parse(all ?? '{}')).flat() as Array<{
          type: string
          points: Array<{ ts: number }>
          color: string
          visible: boolean
        }>
      })

    await press('Trend line')
    // The cross stands on the chart by itself: one press is a point.
    await expect(page.getByText('Trend line, point 1 of 2')).toBeVisible()
    await press('Set point')
    await expect(page.getByText('Trend line, point 2 of 2')).toBeVisible()
    await page.mouse.move(150, 300)
    await page.mouse.down()
    await page.mouse.move(260, 220, { steps: 8 })
    await page.mouse.up()
    await press('Set the last point')
    // And then it can be restyled, there and then.
    await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible()
    await press('Color 1')
    await expect.poll(saved).toMatchObject([{ type: 'line', visible: true }])
    const [line] = await saved()
    expect(line.points[1].ts).toBeGreaterThan(line.points[0].ts)
    await press('Done')

    await press('Drawing tools')
    await press('Horizontal ray')
    await press('Set point')
    await press('Done')
    await press('Drawings on this chart: 2')
    const list = page.getByRole('list', { name: 'Drawings' })
    await expect(list.getByRole('listitem').first()).toContainText(
      'Horizontal ray',
    )
    await press('Hide all')
    await expect
      .poll(async () => (await saved()).map(({ visible }) => visible))
      .toEqual([false, false])
  })
})
