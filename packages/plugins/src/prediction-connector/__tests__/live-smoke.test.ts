// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Public-REST smoke tests against the real venues.
 *
 * Skipped unless `PAIRLENS_LIVE_TESTS=1`, so CI stays hermetic. Run them by
 * hand after a change to one of the two connectors:
 *
 *     PAIRLENS_LIVE_TESTS=1 bun test packages/plugins/src/prediction-connector
 *
 * They read only public endpoints and never place an order. Note that Kalshi's
 * hosts 403 any request carrying an `Origin` header — under bun there is none,
 * which is exactly why this file can reach it and a browser build cannot.
 */

import { afterAll, describe, expect, it } from 'bun:test'
import {
  createKalshiMarketConnectorPlugin,
  kalshiConnector,
  kalshiMarketConnectorManifest,
} from '../../exchange-connector/kalshi'
import { appNetwork } from '../../exchange-connector/network'
import {
  createPolymarketMarketConnectorPlugin,
  polymarketConnector,
  polymarketMarketConnectorManifest,
} from '../../exchange-connector/polymarket'
import { onceFree } from '../../test-utils/async'
import { ACCOUNT, WALLET_KEY } from '../../test-utils/fake-polymarket'
import { polymarketPredictionVenue } from '../venues/polymarket'
import { createPredictionConnectorPlugin } from '../index'
import { memoryStorage } from './fake-exchange'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type {
  PredictionEventsQuery,
  PredictionEventsResponse,
} from '@pairlens/shared/instrument-types'

const LIVE = process.env['PAIRLENS_LIVE_TESTS'] === '1'

/** One of each for all of them, as in the app: it knows what it may still ask. */
const VENUES = {
  kalshi: createKalshiMarketConnectorPlugin(kalshiMarketConnectorManifest),
  polymarket: createPolymarketMarketConnectorPlugin(
    polymarketMarketConnectorManifest,
  ),
}
type Venue = keyof typeof VENUES
afterAll(async () => {
  for (const plugin of Object.values(VENUES)) await plugin.destroy?.()
})

const eventsOf = (
  plugin: PluginInstance,
  market: Venue,
  params: PredictionEventsQuery,
) =>
  plugin.execute({
    capability: 'market-data:events',
    params,
    context: {
      pair: '',
      market,
      timeframe: '1m',
      mode: 'paper',
      country: 'DE',
    },
  }) as Promise<PredictionEventsResponse>

const browseEvents = (market: Venue, limit = 5): Promise<unknown> =>
  eventsOf(VENUES[market], market, { limit })

type BrowseResult = {
  market: string
  events: Array<{
    title: string
    markets: Array<{
      title: string
      outcomes: Array<{ pairKey: string; label: string }>
    }>
  }>
}

/**
 * What "the browse works" means, on either venue.
 *
 * All three of these regressed at least once against a fully green mock
 * suite, because none of them can be observed from a mock: whether the venue
 * accepts the scope at all, which payload field carries the question, and
 * which of a listing row's two outcome forms the pair key is built from.
 */
function assertBrowsable(response: BrowseResult, market: string): void {
  expect(response.market).toBe(market)
  expect(response.events.length).toBeGreaterThan(0)
  const event = response.events[0]
  expect(event.title.length).toBeGreaterThan(0)
  expect(event.markets.length).toBeGreaterThan(0)

  for (const entry of event.markets) {
    // A title that is the raw id means the payload read fell through.
    expect(
      entry.title.startsWith('0x'),
      `market title is a condition hash: ${entry.title}`,
    ).toBe(false)
    expect(entry.outcomes.length).toBeGreaterThan(0)
    for (const outcome of entry.outcomes) {
      // Route-safe by construction: no handle separator survives.
      expect(outcome.pairKey).toBe(outcome.pairKey.toUpperCase())
      expect(outcome.pairKey).not.toContain('_')
      expect(outcome.pairKey).not.toContain(':')
    }
  }
}

describe.skipIf(!LIVE)('live prediction venues', () => {
  it('kalshi: the default browse returns questions and ticker-form keys', async () => {
    const response = (await browseEvents('kalshi')) as BrowseResult
    assertBrowsable(response, 'kalshi')
    // Passthrough addressing: the key IS the venue's ticker, so it has to be
    // ticker-shaped rather than a sanitized handle.
    const key = response.events[0].markets[0].outcomes[0].pairKey
    expect(key).toMatch(/^[A-Z0-9.-]+$/)
  }, 60_000)

  it('polymarket: the default browse returns questions, not hashes', async () => {
    // Regression: this threw ArgumentsRequired on every unsearched open of the
    // Events pane, because no combination of status/sort/limit is a scope
    // selector on a venue that declares no eventScopeParams.
    const response = (await browseEvents('polymarket')) as BrowseResult
    assertBrowsable(response, 'polymarket')
  }, 60_000)

  /**
   * A reload on a device that has never browsed this venue: the pair key from
   * the URL is ALL the runtime has, and the persisted map is empty. Every step
   * — resolving the key, floor-widening the window, parsing rows whose volume
   * slot is empty — has to work from cold, and none of it can be observed from
   * a mock.
   */
  for (const [label, timeframes] of [
    ['kalshi', ['1h', '1d']],
    ['polymarket', ['5m', '1h']],
  ] as const) {
    it(`${label}: a cold-start pair key serves history and live candles`, async () => {
      // Warm run only to obtain a REAL key, exactly as the pair picker would.
      const browsed = (await browseEvents(label)) as BrowseResult
      const key = browsed.events[0].markets[0].outcomes[0].pairKey

      // Everything below runs on a runtime with NO persisted map.
      const plugin =
        label === 'kalshi'
          ? VENUES.kalshi
          : createPolymarketMarketConnectorPlugin(
              polymarketMarketConnectorManifest,
              { names: null },
            )
      try {
        for (const timeframe of timeframes) {
          const context = {
            pair: key,
            market: label,
            timeframe,
            mode: 'paper' as const,
            country: 'DE',
          }
          // The terminal's availability probe. A zero-length answer here is
          // what marks the whole pair unavailable and hides the book and tape.
          const historyOf = (limit: number) =>
            onceFree(() =>
              plugin.execute({
                capability: 'market-data:history',
                params: { pair: key, timeframe, limit },
                context,
              }),
            ) as Promise<Array<unknown>>
          const probed = await historyOf(1)
          expect(
            probed.length,
            `${label} ${timeframe} availability probe (${key})`,
          ).toBeGreaterThan(0)

          const backfill = await historyOf(300)
          expect(
            backfill.length,
            `${label} ${timeframe} backfill (${key})`,
          ).toBeGreaterThan(0)

          const snapshot = await new Promise<Array<unknown> | null>(
            (resolve) => {
              const stop = plugin.subscribe?.(
                {
                  capability: 'market-data:candles',
                  params: { pair: key, timeframe },
                  context,
                },
                (data) => {
                  const frame = data as {
                    type?: string
                    candles?: Array<unknown>
                  }
                  if (frame?.type === 'snapshot') {
                    stop?.()
                    resolve(frame.candles ?? [])
                  }
                },
              )
              setTimeout(() => {
                stop?.()
                resolve(null)
              }, 25_000)
            },
          )
          expect(
            snapshot,
            `${label} ${timeframe} live snapshot (${key})`,
          ).not.toBeNull()
          expect(snapshot!.length).toBeGreaterThan(0)
        }
      } finally {
        if (plugin !== VENUES.kalshi) await plugin.destroy?.()
      }
    }, 180_000)
  }

  it('kalshi: the crypto windows still settle where we say', async () => {
    const settledOn = kalshiConnector.upDown!.map((series) => [
      series.asset,
      series.settlementSource.replace(' RTI', ''),
    ])
    const { events } = await eventsOf(VENUES.kalshi, 'kalshi', {
      preset: 'crypto-updown',
    })
    // Between two windows a coin has none for a moment, and never all five.
    expect(events.length).toBeGreaterThan(0)
    for (const { upDown, markets } of events) {
      const [, source] = settledOn.find(([coin]) => coin === upDown!.asset)!
      expect(markets[0].rules, upDown!.asset).toContain(source)
      expect(upDown!.referencePrice, upDown!.asset).toBeGreaterThan(0)
    }
  }, 60_000)

  it('polymarket: every up/down series still settles where we say', async () => {
    // Regression: the venue moved all eight from Binance candles to a Chainlink
    // average, and the terminal went on naming Binance to people trading them.
    const { events } = await eventsOf(VENUES.polymarket, 'polymarket', {
      preset: 'crypto-updown',
    })
    for (const series of polymarketConnector.upDown!) {
      const label = `${series.asset} ${series.horizon}`
      // Soonest first, so this is the window that is trading.
      const live = events.find(
        ({ upDown }) =>
          upDown?.asset === series.asset && upDown.horizon === series.horizon,
      )?.upDown
      expect(live, `${label} has an open window`).toBeDefined()
      expect(live!.settlementSource, label).toBe(series.settlementSource)
      // Not a placeholder for a window that opens tomorrow.
      expect(live!.opensMs, `${label} is trading`).toBeLessThan(Date.now())
      // The opening price lands about two minutes in; ten allows for a slow one.
      if (Date.now() - live!.opensMs > 10 * 60_000) {
        expect(live!.referenceBasis, `${label} price to beat`).toBe('venue')
      }
    }
  }, 60_000)

  it('polymarket: positions come back named, with a key that opens', async () => {
    // Nobody holds the key to this address, but it has been sent contracts. So
    // its positions are asked for, and who we are is answered here: nothing of
    // ours reaches Polymarket, which would open an account for it.
    const HELD_BY_NOBODY = `0x${'1'.padStart(40, '0')}`
    const plugin = createPolymarketMarketConnectorPlugin(
      polymarketMarketConnectorManifest,
      {
        names: null,
        network: {
          ...appNetwork,
          fetch: async (url, init) => {
            if (url.includes('/public-profile')) {
              return Response.json({ proxyWallet: ACCOUNT })
            }
            if (url.includes('/auth/')) {
              return Response.json({
                apiKey: 'a',
                secret: 'Yg==',
                passphrase: 'c',
              })
            }
            return appNetwork.fetch(url.replace(ACCOUNT, HELD_BY_NOBODY), init)
          },
        },
      },
    )
    try {
      await plugin.initialize?.({
        walletId: 'w1',
        getPrivateKey: async () => WALLET_KEY,
      })
      const result = (await plugin.execute({
        capability: 'trading:positions',
        params: { credentialId: 'w1' },
        context: {
          pair: '',
          market: 'polymarket',
          timeframe: '',
          mode: 'live',
          country: 'DE',
        },
      })) as { positions: Array<{ pairKey: string; marketTitle: string }> }
      expect(result.positions.length).toBeGreaterThan(0)
      for (const position of result.positions) {
        // Digits alone mean the row fell back to its token id.
        expect(position.pairKey).toMatch(/[A-Z]/)
        expect(position.marketTitle.length).toBeGreaterThan(0)
      }
    } finally {
      await plugin.destroy?.()
    }
  }, 60_000)

  // ccxt's file for it stays for a release, and while it does it is the answer
  // key. Its orders never were one: it signs them for the wrong account.
  it('polymarket: the same candles as through ccxt, under the same key', async () => {
    const before = createPredictionConnectorPlugin(
      polymarketPredictionVenue,
      polymarketMarketConnectorManifest,
      { outcomeStorage: memoryStorage() },
    )
    try {
      const { events } = await eventsOf(before, 'polymarket', { limit: 5 })
      const pair = events[0].markets[0].outcomes[0].pairKey
      const closes = async (plugin: PluginInstance) => {
        const candles = (await plugin.execute({
          capability: 'market-data:history',
          params: { pair, timeframe: '1m', limit: 100 },
          context: {
            pair,
            market: 'polymarket',
            timeframe: '1m',
            mode: 'paper',
            country: 'DE',
          },
        })) as Array<{ ts: number; close: number }>
        return new Map(candles.map(({ ts, close }) => [ts, close]))
      }
      const [ours, theirs] = [
        await closes(VENUES.polymarket),
        await closes(before),
      ]
      // The last ones are still moving.
      const shared = [...theirs.keys()]
        .filter((ts) => ours.has(ts))
        .slice(0, -3)
      expect(shared.length).toBeGreaterThan(50)
      const same = shared.filter((ts) => ours.get(ts) === theirs.get(ts))
      expect(same.length / shared.length).toBeGreaterThan(0.95)
    } finally {
      await before.destroy?.()
    }
  }, 60_000)

  for (const venue of ['kalshi', 'polymarket'] as const) {
    it(`${venue}: a full board lists each event once, and open`, async () => {
      const { events } = (await browseEvents(
        venue,
        100,
      )) as PredictionEventsResponse
      const ids = events.map((event) => event.id)
      expect(ids).toEqual([...new Set(ids)])
      expect(
        events
          .filter((event) => !event.markets.some((m) => m.status === 'open'))
          .map((event) => event.title),
      ).toEqual([])
    }, 60_000)
  }
})
