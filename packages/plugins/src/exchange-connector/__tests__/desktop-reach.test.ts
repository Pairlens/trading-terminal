// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The desktop app only reaches the addresses it has on a list: one for its
 * window (`csp.rs`) and one for the requests that go through Rust
 * (`capabilities/default.json`). An address that is on neither works in every
 * test and in a browser, and is dead in the app people install.
 */
import { describe, expect, test } from 'bun:test'
import { binanceConnector, binanceFuturesConnector } from '../binance'
import { bitfinexConnector } from '../bitfinex'
import { bitgetConnector } from '../bitget'
import { bitvavoConnector } from '../bitvavo'
import { bybitConnector, bybitFuturesConnector } from '../bybit'
import { coinbaseConnector } from '../coinbase'
import { cryptocomConnector } from '../cryptocom'
import { gateConnector } from '../gate'
import { htxConnector } from '../htx'
import { hyperliquidConnector } from '../hyperliquid'
import { kalshiConnector } from '../kalshi'
import { krakenConnector, krakenFuturesConnector } from '../kraken'
import { kucoinConnector, kucoinFuturesConnector } from '../kucoin'
import { mexcConnector } from '../mexc'
import { okxConnector, okxFuturesConnector } from '../okx'
import { polymarketConnector } from '../polymarket'
import { upbitConnector } from '../upbit'

const DESKTOP = '../../../../../apps/desktop/src-tauri/'
const textOf = (path: string) =>
  Bun.file(new URL(DESKTOP + path, import.meta.url)).text()

const [, forWindow = ''] =
  /BASELINE_CONNECT_SRC: &str = "([^"]+)"/.exec(await textOf('src/csp.rs')) ??
  []
const forRust = await textOf('capabilities/default.json')

/** `https://*.okx.com` as both lists mean it: any host under it, not itself. */
const lets = (rule: string, { protocol, host }: URL): boolean => {
  const [scheme, name = ''] = rule.replace(/\/\*$/, '').split('://')
  if (`${scheme}:` !== protocol) return false
  return name.startsWith('*.') ? host.endsWith(name.slice(1)) : host === name
}
const windowLets = (url: URL) =>
  forWindow.split(' ').some((rule) => lets(rule, url))
const rustLets = (url: URL) =>
  [...forRust.matchAll(/"url": "([^"]+)"/g)].some(([, rule]) => lets(rule, url))

const CONNECTORS = [
  binanceConnector,
  binanceFuturesConnector,
  bitfinexConnector,
  bitgetConnector,
  bitvavoConnector,
  bybitConnector,
  bybitFuturesConnector,
  coinbaseConnector,
  cryptocomConnector,
  gateConnector,
  htxConnector,
  hyperliquidConnector,
  kalshiConnector,
  polymarketConnector,
  krakenConnector,
  krakenFuturesConnector,
  kucoinConnector,
  kucoinFuturesConnector,
  mexcConnector,
  okxConnector,
  okxFuturesConnector,
  upbitConnector,
]

/** What an exchange answers that hands out the way to an account. */
const DOOR = {
  listenKey: 'key',
  result: { token: 'key' },
  data: {
    token: 'key',
    instanceServers: [{ endpoint: 'wss://ws-api-spot.kucoin.com/' }],
  },
}

/** Everywhere it goes for somebody, with a paper account and without. */
const PLACES = [null, 'US', 'ES', 'AU', 'SG', 'TH'].flatMap((region) =>
  [false, true].map((paper) => ({ region, paper, broker: null })),
)

describe.each(CONNECTORS.map((each) => [each.marketId, each.file] as const))(
  'the desktop app reaches %s',
  (_, file) => {
    test('for a question', () => {
      const urls = PLACES.flatMap((where) => file.rest(where) ?? [])
      expect(urls.length).toBeGreaterThan(0)
      for (const url of urls.map((each) => new URL(each))) {
        expect([url.host, windowLets(url), rustLets(url)]).toEqual([
          url.host,
          true,
          true,
        ])
      }
    })

    test('for what it streams', () => {
      const urls = PLACES.flatMap((where) =>
        Object.values(file.sockets).map(({ url }) => {
          const at = url(where)
          return typeof at === 'string' ? at : at.read(DOOR).url
        }),
      )
      // Kalshi has a connection too, which a window cannot open.
      if (!file.asksEveryMs) expect(urls.length).toBeGreaterThan(0)
      for (const url of urls.map((each) => new URL(each))) {
        expect([url.host, windowLets(url)]).toEqual([url.host, true])
      }
    })
  },
)
