// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What every exchange is sent, word by word.
 *
 * Each kind of order goes through the whole connector, and what leaves is held
 * next to what left before. These were written down on 30 December 2026, the
 * day ccxt went, when each of them was still compared with the order ccxt
 * would have sent. So a line that changes here is an order that changes, and
 * whoever changed it says why.
 *
 * When that is what you wanted: `bun run test --update-snapshots`, and read
 * the difference as an exchange would.
 */
import { afterAll, describe, expect, it } from 'bun:test'
import { openCountryFor } from '../test-utils/open-country'
import { NO_PAPER, tapConnectors } from '../test-utils/tapped-connectors'
import type { TappedConnector } from '../test-utils/tapped-connectors'
import type { WireMessage } from '../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'

// How the terminal makes them.
const OWN_ID = '0123456789abcdef0123456789abcdef'

const limit = { side: 'buy', type: 'limit', size: '3', price: '59000' }
const market = { side: 'buy', type: 'market', size: '3' }
const sale = { ...market, side: 'sell' }
const money = { size: '250', tgtCcy: 'quote_ccy' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }
const exits = { stopPrice: '55000', targetPrice: '70000' }

type Order = Record<string, unknown>
const BOTH: Record<string, Order> = {
  'a limit': limit,
  'a purchase': market,
  'a sale': sale,
  'a stop': { ...sale, trigger: stop },
  'a stop at a limit': {
    ...limit,
    side: 'sell',
    price: '54900',
    trigger: stop,
  },
  'a target': { ...sale, trigger: target },
  'a target at a limit': {
    ...limit,
    side: 'sell',
    price: '69000',
    trigger: target,
  },
  'a limit with a stop and a target': { ...limit, exits },
  'a purchase with a stop and a target': { ...market, exits },
}
const COINS: Record<string, Order> = {
  ...BOTH,
  'a purchase for money': { ...market, ...money },
  'a sale for money': { ...sale, ...money },
  'a stop and a target as one': { ...sale, bracket: exits },
}
const FUTURES: Record<string, Order> = {
  ...BOTH,
  // The same four, for a position that is there.
  ...Object.fromEntries(
    Object.entries(BOTH).flatMap(([name, order]) =>
      'trigger' in order
        ? [[`${name} that closes`, { ...order, reduceOnly: true }]]
        : [],
    ),
  ),
  'one that closes': { ...sale, reduceOnly: true },
  'one with leverage': { ...limit, leverage: 7 },
}

/** Different every time: when it was, and what proves who said it. */
const EACH_TIME = new Set(['timestamp', 'nonce', 'signature'])

/** What a request needs: who asks, when, the signature and the format. */
const KNOWN_HEADER =
  /^(accept|locale|content-type|authorization|key|sign|timestamp|cb-version|x-simulated-trading|paptrading)$|(api-?key|access-key|key-version|passphrase|api-sign|access-sign|signature|timestamp|nonce|window)$/

const connectors = await tapConnectors()
const plugins: Array<PluginInstance> = []
afterAll(async () => {
  for (const plugin of plugins) await plugin.destroy?.()
})

function steady(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(steady)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([key, each]) => [
      key,
      EACH_TIME.has(key) ? '~' : steady(each),
    ]),
  )
}

const line = ({ host, path, body }: WireMessage) =>
  `${host}${path} ${JSON.stringify(steady(body))}`

async function openAccount(venue: TappedConnector, mode: 'live' | 'paper') {
  const country = openCountryFor(venue.market)
  const plugin = venue.create(venue.manifest)
  plugins.push(plugin)
  await plugin.initialize?.({
    ...venue.account,
    credentialId: 'mine',
    mode,
    country,
  })
  return async (params: Order) => {
    venue.sent.length = 0
    const { market: at, pair } = venue
    const answer = (await plugin.execute({
      capability: 'trading:orders',
      params: { market: at, pair, credentialId: 'mine', mode, ...params },
      context: { market: at, pair, timeframe: '1m', mode, country },
    })) as { error?: string }
    return {
      headers: venue.sent.flatMap(({ headers }) => Object.keys(headers)),
      said: venue.sent.length > 0 ? venue.sent.map(line) : answer.error,
    }
  }
}

for (const venue of connectors) {
  describe(venue.market, () => {
    const tgtCcy = venue.futures ? 'contracts' : 'base_ccy'
    const all = Object.entries(venue.futures ? FUTURES : COINS)

    it('live', async () => {
      const send = await openAccount(venue, 'live')
      const left: Record<string, unknown> = {}
      const headers = new Set<string>()
      for (const [name, order] of [
        ...all.map(([kind, asked]): [string, Order] => [
          kind,
          { action: 'place', tgtCcy, clientOrderId: OWN_ID, ...asked },
        ]),
        ['a cancel', { action: 'cancel', orderId: '77' }] as const,
      ]) {
        const answer = await send(order)
        left[name] = answer.said
        for (const header of answer.headers) headers.add(header)
      }
      expect(left).toMatchSnapshot()
      // ccxt told seven exchanges in a header or an id that an order was its
      // own, and was paid for it. Nothing rides along with ours.
      expect([...headers].filter((name) => !KNOWN_HEADER.test(name))).toEqual(
        [],
      )
    })

    it.skipIf(NO_PAPER.has(venue.market))('paper', async () => {
      const send = await openAccount(venue, 'paper')
      const asked = { action: 'place', tgtCcy, clientOrderId: OWN_ID, ...limit }
      expect((await send(asked)).said).toMatchSnapshot()
    })
  })
}
