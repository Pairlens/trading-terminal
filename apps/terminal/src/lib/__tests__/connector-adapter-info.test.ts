// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a venue's manifest tells the terminal about itself.
 *
 * `getConnectorAdapterInfo` is the only place a manifest becomes a
 * `MarketAdapterInfo`, and every venue surface downstream (the picker, the
 * timeframe control, the ticket's order-type toggle) reads that struct rather
 * than the manifest. A field that stops being read fails silently: the chart
 * offers Kalshi a 15m timeframe its OHLCV endpoint answers 400 to, and the
 * ticket offers a market order the venue refuses outright.
 *
 * Walks the real bundled manifests, so a connector whose metadata drifts
 * fails here rather than in a user's chart.
 */

import { describe, expect, test } from 'bun:test'

import type { PluginInstance, PluginManifest } from '@pairlens/plugin-system'
import { clampTimeframeToVenue } from '@/lib/chart-timeframes'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const { getConnectorAdapterInfo, manifestWalletChains, sendsOrderUpdates } =
  await import('@/lib/market-data-provider')
const { BOOTSTRAP_PLUGINS } = await import('@/lib/plugins/bootstrap-bundle')

/** The struct is built from the manifest alone, so a stub instance suffices. */
function asPlugin(manifest: PluginManifest): PluginInstance {
  return { manifest } as PluginInstance
}

function infoFor(id: string) {
  const bundled = BOOTSTRAP_PLUGINS.find((p) => p.manifest.id === id)
  if (!bundled) throw new Error(`bootstrap plugin '${id}' is no longer bundled`)
  const info = getConnectorAdapterInfo(asPlugin(bundled.manifest))
  if (!info) throw new Error(`'${id}' no longer reads as a venue`)
  return info
}

describe('getConnectorAdapterInfo — timeframes', () => {
  test('a venue that declares its timeframes gets exactly those', () => {
    expect(infoFor('kalshi-market-connector').supportedTimeframes).toEqual([
      '1m',
      '1h',
      '1d',
    ])
    expect(infoFor('polymarket-market-connector').supportedTimeframes).toEqual([
      '1m',
      '5m',
      '1h',
      '1d',
    ])
  })

  test('a venue that declares nothing keeps the full default list', () => {
    // The FULL eleven, matching the chart toolbar: the toolbar filters its
    // chips by this list, so a shorter default would silently remove 3d/1M
    // from every CEX venue.
    expect(infoFor('binance-market-connector').supportedTimeframes).toEqual([
      '1m',
      '5m',
      '15m',
      '30m',
      '1h',
      '2h',
      '4h',
      '1d',
      '3d',
      '1w',
      '1M',
    ])
  })

  test('strings outside the shared union never reach the chart', () => {
    const info = getConnectorAdapterInfo(
      asPlugin({
        ...infoManifest(),
        metadata: { timeframes: ['1m', '7s', 'hourly', '1d'] },
      }),
    )
    expect(info?.supportedTimeframes).toEqual(['1m', '1d'])
  })

  test('an all-invalid list falls back rather than leaving none', () => {
    const info = getConnectorAdapterInfo(
      asPlugin({
        ...infoManifest(),
        metadata: { timeframes: ['fortnightly'] },
      }),
    )
    expect(info?.supportedTimeframes.length).toBeGreaterThan(0)
    expect(info?.supportedTimeframes).toContain('1h')
  })
})

describe('getConnectorAdapterInfo: orders that wait at the exchange', () => {
  const stopsAt = (id: string, isDesktop: boolean) => {
    const { manifest } = BOOTSTRAP_PLUGINS.find((p) => p.manifest.id === id)!
    return getConnectorAdapterInfo({ manifest }, isDesktop)?.triggerOrders
  }

  test('HTX takes them from the app and from no web page', () => {
    expect(stopsAt('htx-market-connector', true)).toBe(true)
    expect(stopsAt('htx-market-connector', false)).toBe(false)
  })

  test('elsewhere it does not matter who asks', () => {
    for (const isDesktop of [true, false]) {
      expect(stopsAt('okx-market-connector', isDesktop)).toBe(true)
      expect(stopsAt('mexc-market-connector', isDesktop)).toBe(false)
    }
  })
})

describe('getConnectorAdapterInfo — prediction venues', () => {
  test('the prediction asset class reaches assetClasses', () => {
    expect(infoFor('kalshi-market-connector').assetClasses).toEqual([
      'prediction',
    ])
    expect(infoFor('polymarket-market-connector').assetClasses).toEqual([
      'prediction',
    ])
  })

  test('the venue id and display name survive the -market-connector strip', () => {
    const kalshi = infoFor('kalshi-market-connector')
    expect(kalshi.marketId).toBe('kalshi')
    expect(kalshi.displayName).toBe('Kalshi')
    const polymarket = infoFor('polymarket-market-connector')
    expect(polymarket.marketId).toBe('polymarket')
    expect(polymarket.displayName).toBe('Polymarket')
  })

  test('limit-only is carried, and only by the venue that declares it', () => {
    expect(infoFor('kalshi-market-connector').limitOnly).toBe(true)
    expect(infoFor('polymarket-market-connector').limitOnly).toBe(false)
    expect(infoFor('binance-market-connector').limitOnly).toBe(false)
  })

  test('marketOrders is read when declared and dropped when nonsense', () => {
    expect(
      getConnectorAdapterInfo(
        asPlugin({ ...infoManifest(), metadata: { marketOrders: 'native' } }),
      )?.marketOrders,
    ).toBe('native')
    expect(
      getConnectorAdapterInfo(
        asPlugin({ ...infoManifest(), metadata: { marketOrders: 'none' } }),
      )?.marketOrders,
    ).toBe('none')
    // Anything outside the two-value union — a stale connector value, a typo —
    // is dropped rather than passed to a ticket that would switch on it.
    for (const bogus of ['sometimes', 'emulated', 'cost-buy-only', true, 3]) {
      expect(
        getConnectorAdapterInfo(
          asPlugin({ ...infoManifest(), metadata: { marketOrders: bogus } }),
        )?.marketOrders,
      ).toBeUndefined()
    }
  })

  test('limitOnly and marketOrders can never disagree', () => {
    // One fact, two fields: `marketOrders: 'none'` IS limit-only, whether or
    // not the venue also set the flag, so a surface reading either one gets
    // the same answer.
    expect(
      getConnectorAdapterInfo(
        asPlugin({ ...infoManifest(), metadata: { marketOrders: 'none' } }),
      )?.limitOnly,
    ).toBe(true)
    expect(
      getConnectorAdapterInfo(
        asPlugin({ ...infoManifest(), metadata: { marketOrders: 'native' } }),
      )?.limitOnly,
    ).toBe(false)
    // The flag alone still stands on its own for a venue that sets only it.
    expect(
      getConnectorAdapterInfo(
        asPlugin({ ...infoManifest(), metadata: { limitOnly: true } }),
      )?.limitOnly,
    ).toBe(true)
  })

  test('both venues trade, and Kalshi says it needs the desktop app', () => {
    expect(infoFor('kalshi-market-connector').capabilities).toContain('trade')
    expect(infoFor('kalshi-market-connector').requiresDesktop).toBe(true)
    expect(infoFor('polymarket-market-connector').capabilities).toContain(
      'trade',
    )
    expect(infoFor('polymarket-market-connector').requiresDesktop).toBe(false)
  })

  test('Polymarket routes trading through a wallet, Kalshi through keys', () => {
    // The wallet chain is what binds an existing EVM wallet to the venue, so
    // an unpinned one would leave a funded user unable to trade.
    expect(infoFor('polymarket-market-connector').walletChain).toBe('ethereum')
    expect(infoFor('kalshi-market-connector').walletChain).toBeUndefined()
  })
})

describe('getConnectorAdapterInfo — futures venues', () => {
  test('the perp asset class reaches assetClasses', () => {
    for (const id of [
      'binance-futures-market-connector',
      'bybit-futures-market-connector',
      'okx-futures-market-connector',
      'kucoin-futures-market-connector',
      'kraken-futures-market-connector',
    ]) {
      expect(infoFor(id).assetClasses).toEqual(['crypto-perp'])
    }
  })

  test('the venue id and display name survive the -market-connector strip', () => {
    // The marketId is what the pair key, the credential alias and the
    // positions fan-out all address the venue by, so a drift here is not
    // cosmetic — it silently unlists the venue from every one of them.
    expect(infoFor('binance-futures-market-connector').marketId).toBe(
      'binance-futures',
    )
    expect(infoFor('bybit-futures-market-connector').marketId).toBe(
      'bybit-futures',
    )
    expect(infoFor('okx-futures-market-connector').marketId).toBe('okx-futures')
    expect(infoFor('kucoin-futures-market-connector').marketId).toBe(
      'kucoin-futures',
    )
    expect(infoFor('kraken-futures-market-connector').marketId).toBe(
      'kraken-futures',
    )
    expect(infoFor('binance-futures-market-connector').displayName).toBe(
      'Binance Futures',
    )
  })

  test('every futures venue publishes a leverage ceiling the ticket can clamp to', () => {
    // Without it the leverage row would offer 1x only, which is not what any
    // of these venues allow — and with a bad one it would offer 0x or
    // Infinity, which is why the reader validates rather than trusts.
    for (const id of [
      'binance-futures-market-connector',
      'bybit-futures-market-connector',
      'okx-futures-market-connector',
      'kucoin-futures-market-connector',
      'kraken-futures-market-connector',
    ]) {
      const max = infoFor(id).maxLeverage
      expect(typeof max).toBe('number')
      expect(max).toBeGreaterThan(1)
    }
    expect(infoFor('binance-futures-market-connector').maxLeverage).toBe(125)
  })

  test('a spot venue declares none, so no ticket grows a leverage row', () => {
    expect(infoFor('binance-market-connector').maxLeverage).toBeUndefined()
  })

  test('only KuCoin reads the leverage off the order', () => {
    const onOrder = (id: string) => infoFor(id).leverageOnOrder
    expect(onOrder('kucoin-futures-market-connector')).toBe(true)
    expect(onOrder('binance-futures-market-connector')).toBeUndefined()
  })

  test('maxLeverage is dropped when it is nonsense', () => {
    // A stale connector value or a typo must not reach a control that builds
    // a preset row out of it: `leveragePresets(NaN)` would render nothing and
    // `leveragePresets(Infinity)` would never terminate its top entry.
    for (const bogus of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, '125']) {
      expect(
        getConnectorAdapterInfo(
          asPlugin({ ...infoManifest(), metadata: { maxLeverage: bogus } }),
        )?.maxLeverage,
      ).toBeUndefined()
    }
  })

  test('the two venues a browser cannot reach say so', () => {
    // fapi.binance.com serves a wildcard CORS header, api.bybit.com reflects
    // the request origin, and www.okx.com does too (with the regional-host
    // fallback the spot venue already runs); api-futures.kucoin.com sends
    // none, and futures.kraken.com omits the origin header on both the
    // preflight and the GET. Measured, not assumed.
    expect(infoFor('binance-futures-market-connector').requiresDesktop).toBe(
      false,
    )
    expect(infoFor('bybit-futures-market-connector').requiresDesktop).toBe(
      false,
    )
    expect(infoFor('okx-futures-market-connector').requiresDesktop).toBe(false)
    expect(infoFor('kucoin-futures-market-connector').requiresDesktop).toBe(
      true,
    )
    expect(infoFor('kraken-futures-market-connector').requiresDesktop).toBe(
      true,
    )
  })

  test('the credential alias binds a futures venue to the spot key, where one exists', () => {
    const alias = (id: string) =>
      BOOTSTRAP_PLUGINS.find((p) => p.manifest.id === id)!.manifest.metadata?.[
        'credentialAlias'
      ]
    expect(alias('binance-futures-market-connector')).toBe('binance')
    expect(alias('bybit-futures-market-connector')).toBe('bybit')
    expect(alias('okx-futures-market-connector')).toBe('okx')
    expect(alias('kucoin-futures-market-connector')).toBe('kucoin')
    expect(alias('kraken-futures-market-connector')).toBe('kraken')
  })
})

/** A minimal venue manifest to vary one metadata field at a time. */
function infoManifest(): PluginManifest {
  return {
    id: 'test-market-connector',
    name: 'Test Market Connector',
    version: '1.0.0',
    author: 'Test',
    description: 'Test',
    capabilities: [
      {
        id: 'market-data:candles',
        singleton: false,
        markets: ['test'],
        priority: 1,
        streaming: true,
      },
    ],
    config: {},
  }
}

/**
 * The provider's egress clamp, composed exactly as `clampForMarket` composes
 * it: look the venue up in the adapter table, clamp against its declared
 * intervals. Asserted over the REAL bundled manifests rather than a fixture,
 * because the value being protected is "what a connector actually publishes
 * reaches the wire intact" — every path out of the provider (`subscribe`,
 * `fetchHistory`, `probeVenueHistory`, `warmupMarket`) runs this, which is
 * what makes the keyboard shortcuts, the copilot's candle tools and the
 * Python indicators' `request.security` safe without each fixing it itself.
 */
describe('provider egress clamp over real manifests', () => {
  const clampForMarket = (market: string, timeframe: string) =>
    clampTimeframeToVenue(timeframe, infoFor(market).supportedTimeframes)

  test("a venue is never asked for an interval it doesn't publish", () => {
    for (const id of [
      'kalshi-market-connector',
      'polymarket-market-connector',
      'binance-market-connector',
      'alpaca-market-connector',
    ]) {
      const supported = infoFor(id).supportedTimeframes
      for (const requested of ['1m', '5m', '15m', '30m', '1h', '4h', '1d']) {
        expect(supported).toContain(clampForMarket(id, requested))
      }
    }
  })

  test('the copilot default set survives every venue', () => {
    // `get_candles` / `get_multi_timeframe` default to these four; three of
    // them 400 on Kalshi, and the copilot then answered "no data" about a
    // pair whose chart was drawing fine.
    for (const requested of ['15m', '1h', '4h', '1d']) {
      expect(infoFor('kalshi-market-connector').supportedTimeframes).toContain(
        clampForMarket('kalshi-market-connector', requested),
      )
    }
    expect(clampForMarket('kalshi-market-connector', '15m')).toBe('1m')
    expect(clampForMarket('kalshi-market-connector', '4h')).toBe('1h')
    expect(clampForMarket('polymarket-market-connector', '15m')).toBe('5m')
  })

  test('a CEX venue is untouched — no clamp where none is needed', () => {
    for (const requested of ['1m', '15m', '4h', '1d', '1w']) {
      expect(clampForMarket('binance-market-connector', requested)).toBe(
        requested,
      )
    }
  })
})

test('Polymarket is the one place a wallet hears about its orders', () => {
  const hears = BOOTSTRAP_PLUGINS.map(({ manifest }) => manifest)
    .filter(({ metadata }) => manifestWalletChains(metadata).length > 0)
    .filter(sendsOrderUpdates)
  expect(hears.map(({ id }) => id)).toEqual(['polymarket-market-connector'])
})
