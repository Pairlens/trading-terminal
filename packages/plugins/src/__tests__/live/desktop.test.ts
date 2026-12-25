// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart of every exchange, in the desktop app itself. OPT-IN: it does nothing
 * unless `PAIRLENS_LIVE_DESKTOP=1`.
 *
 * `live.test.ts` runs our connectors in bun, and bun is not what anybody trades
 * in. In the app a request leaves through Rust, a stream leaves through the
 * webview, and what each of them adds to it is the app's own doing: Kalshi was
 * dead on the desktop for the origin the app put on its requests, with every
 * test green.
 *
 * The app has to be running already, with its webview listening on port 9222
 * (`.github/workflows/nightly.yml` builds it so). This opens one address after
 * another in its main window, and waits until every panel there that shows
 * market data says that the data arrived.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { marketRefToPath } from '@pairlens/shared/market-ref'

import { SELECTED_DRIVERS } from './drivers'
import { ready } from './harness'
import type { LiveDriver } from './harness'

const LIVE = process.env.PAIRLENS_LIVE_DESKTOP === '1'
const DEVTOOLS =
  process.env.PAIRLENS_DESKTOP_DEVTOOLS ?? 'http://127.0.0.1:9222'
const SCREENSHOTS = process.env.PAIRLENS_DESKTOP_SCREENSHOTS

/** From a cold start: the app, its plugins, the exchange's pairs, the bars. */
const DATA_WITHIN = 60_000

/**
 * Binance refuses a US address. `live.test.ts` reads its public copy instead,
 * and the app has no switch for that.
 */
const DRIVERS = SELECTED_DRIVERS.filter(
  ({ name }) =>
    process.env.PAIRLENS_LIVE_FROM_US !== '1' || !name.startsWith('binance'),
)

async function pageOf(driver: LiveDriver): Promise<string> {
  const { market, pair, eventId } = await ready(driver)
  if (eventId)
    return marketRefToPath({ cls: 'prediction', market, id: eventId })
  const cls = pair.split('-').length === 3 ? 'perp' : 'spot'
  return marketRefToPath({ cls, market, id: pair })
}

/** What the page says about itself, read inside the app. */
type Page = { path: string; panels: Array<string>; text: string }

const READ_PAGE = `({
  path: decodeURIComponent(location.pathname),
  panels: [...document.querySelectorAll('[data-phase]')].map((el) => el.dataset.phase),
  text: document.body?.innerText ?? '',
})`

class App {
  private constructor(private readonly socket: WebSocket) {}
  private id = 0

  /** The app's main window. The splash screen is a page of its own. */
  static async find(): Promise<App> {
    const until = Date.now() + 90_000
    for (;;) {
      const targets = (await fetch(`${DEVTOOLS}/json/list`)
        .then((response) => response.json())
        .catch(() => [])) as Array<{
        type: string
        url: string
        webSocketDebuggerUrl: string
      }>
      const main = targets.find(
        ({ type, url }) =>
          type === 'page' &&
          url.startsWith('http') &&
          !url.includes('splashscreen'),
      )
      if (main) {
        const socket = new WebSocket(main.webSocketDebuggerUrl)
        await new Promise((resolve, reject) => {
          socket.onopen = resolve
          socket.onerror = () => reject(new Error('The app hung up'))
        })
        return new App(socket)
      }
      if (Date.now() > until) throw new Error('The app has no main window')
      await Bun.sleep(500)
    }
  }

  private send<T>(method: string, params: object): Promise<T> {
    const id = ++this.id
    return new Promise((resolve, reject) => {
      const done = (settle: () => void) => {
        clearTimeout(timer)
        this.socket.removeEventListener('message', onMessage)
        settle()
      }
      const timer = setTimeout(
        () => done(() => reject(new Error(`The app did not answer ${method}`))),
        15_000,
      )
      const onMessage = ({ data }: MessageEvent) => {
        const answer = JSON.parse(String(data))
        if (answer.id !== id) return
        done(() =>
          answer.error
            ? reject(new Error(answer.error.message))
            : resolve(answer.result),
        )
      }
      this.socket.addEventListener('message', onMessage)
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate<T>(expression: string): Promise<T> {
    const { result } = await this.send<{ result: { value: T } }>(
      'Runtime.evaluate',
      { expression, returnByValue: true },
    )
    return result.value
  }

  async screenshot(name: string): Promise<void> {
    if (!SCREENSHOTS) return
    const { data } = await this.send<{ data: string }>(
      'Page.captureScreenshot',
      { format: 'png' },
    )
    mkdirSync(SCREENSHOTS, { recursive: true })
    writeFileSync(join(SCREENSHOTS, `${name}.png`), data, 'base64')
  }

  close(): void {
    this.socket.close()
  }
}

function arrived({ panels }: Page): boolean {
  return panels.length > 0 && panels.every((phase) => phase === 'live')
}

/** What somebody would see, short enough for a notification. */
function whatIsThere({ panels, text }: Page): string {
  const waiting = panels.filter((phase) => phase !== 'live').length
  if (waiting > 0) {
    return `${waiting} of ${panels.length} panels still wait for data`
  }
  const notice = text
    .split('\n')
    .map((line) => line.trim())
    .find((line) => /loading|unavailable|no data|went wrong/i.test(line))
  return notice ?? 'there is no chart on the page'
}

describe.skipIf(!LIVE)('the desktop app', () => {
  let app: App

  beforeAll(async () => {
    app = await App.find()
    // Nobody is there to answer the two questions a first start asks, and the
    // run must not count as somebody using the app.
    await app.evaluate(`
      localStorage.setItem('pairlens:analytics-enabled', 'false')
      localStorage.setItem('pairlens:section-tours-disabled', '1')
      localStorage.setItem('pairlens:get-started-dismissed', '1')
    `)
  }, 100_000)
  afterAll(() => app.close())

  for (const driver of DRIVERS) {
    it(
      `${driver.name}: the chart fills in the desktop app`,
      async () => {
        const address = await pageOf(driver)
        const path = decodeURIComponent(address)
        await app.evaluate(`location.assign(${JSON.stringify(address)})`)

        const until = Date.now() + DATA_WITHIN
        let page: Page = { path: '', panels: [], text: '' }
        // Twice in a row: a panel that is not there yet waits for nothing.
        let filled = 0
        do {
          await Bun.sleep(1_000)
          // Between two pages there is nobody to answer.
          page = await app.evaluate<Page>(READ_PAGE).catch(() => page)
          filled = page.path === path && arrived(page) ? filled + 1 : 0
        } while (filled < 2 && Date.now() < until)
        await app.screenshot(driver.name)

        expect(
          filled,
          `${driver.name}: ${page.path === path ? whatIsThere(page) : `the app shows ${page.path} instead`}`,
        ).toBe(2)
      },
      DATA_WITHIN + 60_000,
    )
  }
})
