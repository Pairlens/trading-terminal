// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A question about a report, while the answer is being written. The page goes
 * along until the question is at the top and never the other way, and it stays
 * where the reader puts it.
 */
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const LINE =
  'The lows of the last three weeks rise, and each of them was bought with more money than the one before it. '
const FIRST = `I will look at the page of the company.\n\n${LINE.repeat(6)}`
const ANSWER = [
  '**It can, but it needs a reason.**',
  LINE.repeat(3),
  '### What speaks for it',
  `- ${LINE}\n- ${LINE}\n- ${LINE}`,
  ...Array.from({ length: 6 }, () => LINE.repeat(4)),
].join('\n\n')

/** Where the AI would be. Nothing leaves the page: see `slowAi`. */
const AI = 'http://127.0.0.1:11434/v1'

/**
 * An AI that looks one thing up and then writes. It answers in the page,
 * because a test has no other way to send an answer in pieces.
 */
function slowAi({ address, first, then }: Record<string, string>) {
  const real = window.fetch
  const headers = { 'content-type': 'text/event-stream' }
  const answer = async (to: RequestInfo | URL, init?: RequestInit) => {
    const url = to instanceof Request ? to.url : String(to)
    if (!url.startsWith(address)) return real(to, init)
    if (init?.method !== 'POST')
      return Response.json({ data: [{ id: 'slow' }] })
    const { messages } = JSON.parse(String(init.body)) as {
      messages: Array<{ role: string }>
    }
    const looks = !messages.some(({ role }) => role === 'tool')
    const steps: Array<[object, string | null]> = [
      [{ role: 'assistant' }, null],
      ...((looks ? first : then).match(/[^]{1,24}/g) ?? []).map(
        (content): [object, null] => [{ content }, null],
      ),
    ]
    const look = { name: 'open_page', arguments: '{"url":"https://a.test/"}' }
    if (looks)
      steps.push([
        {
          tool_calls: [
            { index: 0, id: 'look', type: 'function', function: look },
          ],
        },
        null,
      ])
    steps.push([{}, looks ? 'tool_calls' : 'stop'])
    const lines = steps.map(
      ([delta, finish_reason]) =>
        `data: ${JSON.stringify({
          id: 'x',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'slow',
          choices: [{ index: 0, delta, finish_reason }],
        })}\n\n`,
    )
    const bytes = new TextEncoder()
    const body = new ReadableStream({
      async pull(stream) {
        await new Promise((resolve) => setTimeout(resolve, 12))
        const line = lines.shift()
        if (line) stream.enqueue(bytes.encode(line))
        else stream.close()
      },
    })
    return new Response(body, { headers })
  }
  Object.assign(window, { fetch: answer })
}

const about = {
  kind: 'one',
  ref: { cls: 'spot', market: 'okx', id: 'BTC-USDT' },
  name: 'BTC',
}
const entry = {
  id: 'r-1',
  ask: { about, question: 'why', where: 'everywhere' },
  key: 'coin:BTC|why',
  status: 'done',
  origin: 'page',
  language: 'en',
  tries: 1,
  ai: null,
  headline: 'Not yet',
  summary: 'It needs a close above 63.',
  again: false,
}
const report = {
  headline: 'Not yet',
  summary: 'It needs a close above 63.',
  blocks: Array.from({ length: 5 }, (_, i) => ({
    kind: 'text',
    title: `Reason ${i + 1}`,
    text: LINE.repeat(5),
    cited: [],
  })),
  price: null,
  checks: [],
  dates: [],
  missing: [],
  next: [],
  sources: [],
  members: [],
}

test.beforeEach(async ({ context, baseURL }) => {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  await context.addInitScript(slowAi, {
    address: AI,
    first: FIRST,
    then: ANSWER,
  })
  const now = Date.now()
  await context.addInitScript(
    (stored) => {
      for (const [key, value] of Object.entries(stored))
        localStorage.setItem(key, value)
    },
    {
      'pairlens:analytics-enabled': 'false',
      'pairlens:section-tours-disabled': '1',
      'pairlens:get-started-dismissed': '1',
      'pairlens:ai.provider': 'local-inference',
      'pairlens:plugin-ledger': JSON.stringify({
        'local-inference': {
          pluginId: 'local-inference',
          source: 'bootstrap',
          enabled: true,
          config: { baseUrl: AI, model: 'slow' },
          version: '0.1.0',
        },
      }),
      'pairlens:research.reports': JSON.stringify({
        version: 1,
        items: [
          {
            ...entry,
            askedAt: now,
            finishedAt: now,
            readAt: now,
            good: { day: now + 7 * 86_400_000, because: 'age' },
          },
        ],
      }),
      'pairlens:research.report.r-1': JSON.stringify(report),
    },
  )
})

/** Asks at the end of the report, and writes down where the page is. */
async function ask(page: Page) {
  await page.goto('/research?report=r-1')
  await expect(page.getByText('Reason 5')).toBeAttached()
  // The word for the AI is there once the AI is.
  await expect(page.locator('.rs-question .rs-word')).toBeVisible()
  await page.locator('.rs').evaluate((scroller) => {
    scroller.scrollTop = scroller.scrollHeight
    const tops: Array<number> = []
    Object.assign(window, { tops })
    const look = () => {
      tops.push(Math.round(scroller.scrollTop))
      requestAnimationFrame(look)
    }
    look()
  })
  const field = page.locator('.rs-question input')
  await field.fill('Could it come back to its high?')
  await field.press('Enter')
  await expect(page.locator('.rs-follow-up')).toBeVisible()
}
const top = (page: Page) =>
  page.locator('.rs').evaluate((scroller) => Math.round(scroller.scrollTop))
const questionAt = (page: Page) =>
  page.locator('.rs').evaluate((scroller) => {
    const question = scroller.querySelector('.rs-follow-up')!
    return Math.round(
      question.getBoundingClientRect().top -
        scroller.getBoundingClientRect().top,
    )
  })
const done = (page: Page) =>
  expect(
    page.locator('.rs-follow-up').getByRole('button', { name: 'Copy' }),
  ).toBeVisible({ timeout: 20_000 })

for (const [shell, size] of [
  ['computer', { width: 1440, height: 900 }],
  ['phone', { width: 402, height: 874 }],
] as const) {
  test.describe(`on a ${shell}`, () => {
    test.use({ viewport: size })

    test('the page goes along with an answer, and only down', async ({
      page,
    }) => {
      await ask(page)
      await done(page)
      // At the top, where the answer starts.
      await expect.poll(() => questionAt(page)).toBeLessThan(30)
      expect(await questionAt(page)).toBeGreaterThan(0)
      const back = await page.evaluate(() => {
        const { tops } = window as unknown as { tops: Array<number> }
        return tops.filter((now, i) => i > 0 && now < tops[i - 1] - 1)
      })
      expect(back).toEqual([])
    })

    test('the page is the reader’s once they move it', async ({ page }) => {
      await ask(page)
      const answer = page.locator('.rs-follow-up .rs-answer')
      await expect(answer).toContainText('It can, but it needs a reason.')
      // A finger that is on a line loses its hold when that line is replaced.
      const line = await answer.locator('strong').elementHandle()
      await page.mouse.move(size.width / 2, size.height / 2)
      const before = await top(page)
      await page.mouse.wheel(0, -200)
      await expect.poll(() => top(page)).toBeLessThan(before - 100)
      await page.waitForTimeout(300)
      const reading = await top(page)
      await done(page)
      await page.waitForTimeout(500)
      expect(await top(page)).toBe(reading)
      expect(await line.evaluate((element) => element.isConnected)).toBe(true)
    })
  })
}
