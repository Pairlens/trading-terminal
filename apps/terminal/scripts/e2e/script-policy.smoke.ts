// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from '@playwright/test'
import type { BrowserContext } from '@playwright/test'

/**
 * The page may run the code of its own build and nothing else
 * (`scripts/script-policy.ts`). The built app is asked both ways round: does
 * everything of ours still run, and does nothing else.
 */

/** Every screen that loads files of its own. */
const SCREENS = [
  '/',
  '/spot/okx/BTC-USDT',
  '/indicators',
  '/plugins',
  '/workspace-store',
  '/workflows',
  '/research',
  '/accounts',
  '/sign-in',
]

type Refused = { what: string; which: string }

async function alone(context: BrowserContext, baseURL: string | undefined) {
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.route(
    (url) => url.origin !== baseURL || url.pathname.startsWith('/api/'),
    (route) => route.abort(),
  )
  await context.addInitScript(() => {
    localStorage.setItem('pairlens:analytics-enabled', 'false')
    localStorage.setItem('pairlens:section-tours-disabled', '1')
    localStorage.setItem('pairlens:get-started-dismissed', '1')
    const refused: Array<Refused> = []
    Object.assign(window, { refused })
    document.addEventListener('securitypolicyviolation', (event) => {
      refused.push({ what: event.effectiveDirective, which: event.blockedURI })
    })
  })
}

for (const shell of ['computer', 'phone'] as const) {
  test(`a ${shell} runs everything of ours`, async ({
    context,
    page,
    baseURL,
  }) => {
    test.setTimeout(90_000)
    if (shell === 'phone')
      await page.setViewportSize({ width: 402, height: 874 })
    await alone(context, baseURL)
    for (const screen of shell === 'phone' ? SCREENS.slice(0, 2) : SCREENS) {
      await page.goto(screen)
      await expect(page.locator('html')).toHaveAttribute('data-viewport')
      await page.waitForLoadState('networkidle')
      const refused = await page.evaluate(
        () => (window as unknown as { refused: Array<Refused> }).refused,
      )
      expect(
        refused.filter(
          ({ what, which }) =>
            // The server of these tests lets nothing out. Zod asks whether it
            // may write code of its own, and does without when it may not.
            what !== 'connect-src' && which !== 'eval',
        ),
        screen,
      ).toEqual([])
    }
  })
}

test('a script that came in as text does not run', async ({
  context,
  page,
  baseURL,
}) => {
  await alone(context, baseURL)
  await page.goto('/accounts')
  await expect(page.locator('html')).toHaveAttribute('data-viewport')

  const ran = await page.evaluate(async () => {
    // A test may run what a page may not, but only until its first pause.
    await new Promise((resolve) => setTimeout(resolve))
    const seen: Array<string> = []
    Object.assign(window, { ran: (way: string) => seen.push(way) })
    const place = document.body.appendChild(document.createElement('div'))

    // What a name, a post or an answer would bring if one were ever drawn as
    // markup by mistake.
    place.innerHTML = `
      <img src="data:," onerror="ran('onerror')">
      <svg onload="ran('onload')"></svg>
      <iframe srcdoc="<script>parent.ran('srcdoc')</script>"></iframe>
      <iframe src="javascript:parent.ran('frame')"></iframe>
      <a href="javascript:ran('link')">Press</a>`
    place.querySelector('a')?.click()

    const add = (from: Partial<HTMLScriptElement>) =>
      place.appendChild(Object.assign(document.createElement('script'), from))
    add({ text: "ran('script')" })
    add({ src: "data:text/javascript,ran('data')" })
    add({ src: 'https://example.com/ran.js' })
    try {
      ;(0, eval)("ran('eval')")
    } catch {
      // It says so by throwing.
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return seen
  })
  expect(ran).toEqual([])

  const refused = await page.evaluate(() =>
    (window as unknown as { refused: Array<Refused> }).refused.map(
      ({ which }) => which,
    ),
  )
  // Refused by the policy, and not lost on the way for another reason.
  expect(refused).toContain('inline')
  expect(refused).toContain('eval')
  expect(refused).toContain('https://example.com/ran.js')
})

test('plugins, their sandbox and Python still get to run', async ({
  context,
  page,
  baseURL,
}) => {
  await alone(context, baseURL)
  await page.goto('/accounts')
  await expect(page.locator('html')).toHaveAttribute('data-viewport')

  const answers = await page.evaluate(async () => {
    // A test may run what a page may not, but only until its first pause.
    await new Promise((resolve) => setTimeout(resolve))
    const file = (text: string) =>
      URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))
    const plugin = (await import(file('export const answer = 1'))) as {
      answer: number
    }
    const worker = await new Promise((resolve, reject) => {
      const sandbox = new Worker(file('postMessage(2)'), { type: 'module' })
      sandbox.onmessage = (event) => resolve(event.data)
      sandbox.onerror = () => reject(new Error('the worker did not start'))
    })
    // The smallest module there is: the two words every one begins with.
    const python = await WebAssembly.compile(
      new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0]),
    )
    return [plugin.answer, worker, python instanceof WebAssembly.Module]
  })
  expect(answers).toEqual([1, 2, true])
})
