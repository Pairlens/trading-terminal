// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The exchange host's construction-time decisions, driven against a recording
 * fake class: what lands in the ccxt constructor config, and what the venue's
 * capture/seed hooks are allowed to carry across the discard-and-rebuild
 * lifecycle.
 */

import { describe, expect, it } from 'bun:test'
import { CcxtExchangeHost } from '../exchange-host'
import { bitfinexCcxtVenue } from '../venues/bitfinex'
import { htxCcxtVenue } from '../venues/htx'
import { mexcCcxtVenue } from '../venues/mexc'
import { okxCcxtVenue } from '../venues/okx'
import type {
  CcxtExchangeCtor,
  CcxtExchangeLike,
  CcxtVenueConfig,
} from '../types'

function recordingVenue(overrides: Partial<CcxtVenueConfig> = {}): {
  venue: CcxtVenueConfig
  configs: Array<Record<string, unknown>>
  instances: Array<CcxtExchangeLike>
} {
  const configs: Array<Record<string, unknown>> = []
  const instances: Array<CcxtExchangeLike> = []
  class FakeExchange {
    id = 'fakex'
    has: Record<string, unknown> = {}
    timeframes: Record<string, string> = {}
    urls: Record<string, unknown> = { api: {} }
    options: Record<string, unknown> = {}
    fetchImplementation?: unknown
    constructor(config: Record<string, unknown>) {
      configs.push(config)
      instances.push(this as unknown as CcxtExchangeLike)
    }
    async close() {}
  }
  const venue: CcxtVenueConfig = {
    exchangeId: 'fakex',
    marketId: 'fakex',
    displayName: 'Fakex',
    credentialKeys: [
      { key: 'apiKey', required: true },
      { key: 'apiSecret', required: true },
    ],
    defaultMode: 'live',
    maxHistoryLimit: 100,
    loadExchangeClass: async () => FakeExchange as unknown as CcxtExchangeCtor,
    ...overrides,
  }
  return { venue, configs, instances }
}

const CREDENTIALS = { apiKey: 'KEY-0123456789', secret: 'SECRET-0123456789' }

describe('public fetchCurrencies', () => {
  it('is disabled on a public instance — nothing reads exchange.currencies', async () => {
    const { venue, configs } = recordingVenue()
    const host = new CcxtExchangeHost({ venue })
    await host.acquire()
    expect(configs[0]?.['has']).toEqual({ fetchCurrencies: false })
    await host.destroy()
  })

  it('stays enabled on an authed instance', async () => {
    const { venue, configs } = recordingVenue()
    const host = new CcxtExchangeHost({ venue, credentials: CREDENTIALS })
    await host.acquire()
    expect(configs[0]?.['has']).toBeUndefined()
    await host.destroy()
  })

  it('stays enabled where the venue declares it load-bearing (Kraken)', async () => {
    const { venue, configs } = recordingVenue({ needsPublicCurrencies: true })
    const host = new CcxtExchangeHost({ venue })
    await host.acquire()
    expect(configs[0]?.['has']).toBeUndefined()
    await host.destroy()
  })
})

describe('ws cache caps', () => {
  it('bounds ccxt trade and OHLCV retention the bridge never reads', async () => {
    const { venue, configs } = recordingVenue()
    const host = new CcxtExchangeHost({ venue })
    await host.acquire()
    const options = configs[0]?.['options'] as Record<string, unknown>
    expect(options['tradesLimit']).toBe(200)
    expect(options['OHLCVLimit']).toBe(60)
    await host.destroy()
  })

  it('lets a venue override the caps through its own options', async () => {
    const { venue, configs } = recordingVenue({
      options: { options: { OHLCVLimit: 10 } },
    })
    const host = new CcxtExchangeHost({ venue })
    await host.acquire()
    const options = configs[0]?.['options'] as Record<string, unknown>
    expect(options['OHLCVLimit']).toBe(10)
    expect(options['tradesLimit']).toBe(200)
    await host.destroy()
  })
})

describe('ws reconnect pacing', () => {
  it("turns off ccxt's own redial backoff, so the watch driver is the only one", async () => {
    // ccxt 4.5.97 added a per-URL exponential backoff (1 s doubling to 60 s).
    // Stacked under the driver's own it would double every wait.
    const { venue, configs } = recordingVenue()
    const host = new CcxtExchangeHost({ venue })
    await host.acquire()
    const options = configs[0]?.['options'] as Record<string, unknown>
    expect(options['ws']).toEqual({ backoff: { max: 0 } })
    await host.destroy()
  })

  it('a zero ceiling really does make ccxt redial at once', async () => {
    const module = await import('ccxt/js/src/pro/okx.js')
    const Exchange = (module.default ?? module) as unknown as new (
      config: Record<string, unknown>,
    ) => { calculateWsBackoffDelay: (url: string) => number }
    const url = 'wss://ws.okx.invalid/ws/v5/public'
    const paced = new Exchange({ options: { ws: { backoff: { max: 0 } } } })
    const delays = [1, 2, 3, 4].map(() => paced.calculateWsBackoffDelay(url))
    expect(delays).toEqual([0, 0, 0, 0])
    // And the default is the one being switched off: the second dial waits.
    const stock = new Exchange({})
    stock.calculateWsBackoffDelay(url)
    expect(stock.calculateWsBackoffDelay(url)).toBeGreaterThan(0)
  })
})

describe('inbound frame counting', () => {
  /**
   * The silence watchdog is only as good as this count. Since ccxt 4.5.97 the
   * socket hands every frame to `routeMessage`, which sends text, arrays and
   * bytes to their own handlers and only objects to `handleMessage`. These run
   * the venues' real classes and real ccxt clients, one frame shape each, so a
   * ccxt bump that moves the entry point again fails here, not as a reconnect
   * storm on a quiet market.
   */
  type FrameClient = { onMessage: (event: { data: unknown }) => void }
  type ClientFactory = { client: (url: string) => FrameClient }

  async function framesCounted(
    venue: CcxtVenueConfig,
    frames: Array<unknown>,
  ): Promise<number> {
    let inbound = 0
    const host = new CcxtExchangeHost({
      venue,
      onInbound: () => {
        inbound += 1
      },
    })
    const { exchange } = await host.acquire()
    const client = (exchange as unknown as ClientFactory).client(
      `wss://frames.invalid/${venue.marketId}`,
    )
    for (const data of frames) {
      try {
        client.onMessage({ data })
      } catch {
        // A frame the venue's parser rejects is still a frame that arrived.
      }
    }
    await host.destroy()
    return inbound
  }

  it('counts Bitfinex array frames, its whole data feed and its heartbeats', async () => {
    const frames = ['[17082,"hb"]', '[17082,[7616.5,0.1,7617,0.2]]']
    expect(await framesCounted(bitfinexCcxtVenue, frames)).toBe(2)
  })

  it('counts the text pong OKX answers its own ping with', async () => {
    expect(await framesCounted(okxCcxtVenue, ['pong'])).toBe(1)
  })

  it('counts MEXC text frames', async () => {
    expect(
      await framesCounted(mexcCcxtVenue, ['{"id":0,"code":0}', 'pong']),
    ).toBe(2)
  })

  it('counts plain JSON objects, the HTX ping included', async () => {
    expect(await framesCounted(htxCcxtVenue, ['{"ping":1765880000000}'])).toBe(
      1,
    )
  })
})

describe('capture and seed across rebuilds', () => {
  it('hands the venue-captured state to the next instance for the same country', async () => {
    const captured: Array<unknown> = []
    const seeded: Array<unknown> = []
    const { venue } = recordingVenue({
      captureOptions: (exchange) => {
        captured.push(exchange)
        return { token: 'bullet-1' }
      },
      seedOptions: (_exchange, value) => {
        seeded.push(value)
      },
    })
    const host = new CcxtExchangeHost({ venue })
    host.setCountry('DE')
    await host.acquire()
    await host.close()
    host.setCountry('DE')
    await host.acquire()
    expect(captured).toHaveLength(1)
    expect(seeded).toEqual([{ token: 'bullet-1' }])
    await host.destroy()
  })

  it('drops the capture when the country changed — endpoints move with it', async () => {
    const seeded: Array<unknown> = []
    const { venue } = recordingVenue({
      captureOptions: () => ({ token: 'bullet-1' }),
      seedOptions: (_exchange, value) => {
        seeded.push(value)
      },
    })
    const host = new CcxtExchangeHost({ venue })
    host.setCountry('DE')
    await host.acquire()
    await host.close()
    host.setCountry('US')
    await host.acquire()
    expect(seeded).toHaveLength(0)
    await host.destroy()
  })

  it('a throwing capture never breaks the close, and seeds nothing', async () => {
    const seeded: Array<unknown> = []
    const { venue } = recordingVenue({
      captureOptions: () => {
        throw new Error('capture broke')
      },
      seedOptions: (_exchange, value) => {
        seeded.push(value)
      },
    })
    const host = new CcxtExchangeHost({ venue })
    await host.acquire()
    await host.close()
    await host.acquire()
    expect(seeded).toHaveLength(0)
    await host.destroy()
  })
})
