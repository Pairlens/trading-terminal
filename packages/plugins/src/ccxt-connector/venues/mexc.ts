// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * MEXC, backed by ccxt Pro.
 *
 * Drop-in for the native connector: same plugin id, same manifest, same
 * exported triple.
 *
 * Venue specifics the bridge has to encode:
 *
 * - **Desktop-only, in both halves.** `api.mexc.com` sends no
 *   `Access-Control-Allow-Origin` and there is no sibling host that does.
 * - **Region-blocked in seven jurisdictions.** `geoCheck` refuses every
 *   `market-data:*` capability on the app-level country and `tradeGeoCheck`
 *   refuses `trading:orders` on the slot's, exactly as the native does. The URL
 *   resolver refuses as well, but that throw lands inside the trading runtime's
 *   catch-all and would surface as an ordinary order rejection — the typed
 *   error the region dialog needs only survives from the shell-level hook.
 * - **No `market-data:trades`.** The native does not declare it and neither does
 *   this: the aggressor-side semantics of MEXC's protobuf deals frames have
 *   never been measured against live top-of-book, and a tape with the side
 *   inverted is worse than no tape. ccxt *has* `watchTrades` here; declaring it
 *   is a separate decision with a measurement attached.
 * - **The protobuf decoder and the swap market fan-out** are handled in
 *   `mexc-exchange.ts`; that file is where the interesting failure modes are.
 * - **`watchOrderBook` ignores `limit`.** It is fixed to
 *   `spot@public.aggre.depth.v3.api.pb@100ms`, an incremental channel seeded
 *   from a REST `fetchOrderBook` after 25 buffered deltas. That is a deviation
 *   from the native, which subscribes to the snapshot-only
 *   `limit.depth…@20` channel and never calls REST — but the REST seed rides
 *   `fetchImplementation = restFetch`, and MEXC is desktop-only anyway, so it
 *   resolves through the Rust HTTP client. Passing a depth would be noise.
 * - App-level ping every 8 s with a real `handlePong`, so the pong is guaranteed
 *   inbound traffic. 3 × 8 s is under the session's 45 s floor, so 45 s it is.
 * - **`2h` and `3d` are not MEXC timeframes** — the venue has none, ccxt has
 *   none, and the native's `supportedTimeframes` omits both.
 */

import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { pageEndMs } from '@pairlens/market-engine/candle-paging'
import { createCexConnectorManifest } from '../../cex-connector'
import { createCcxtConnectorPlugin } from '../index'
import { withDerivedCandles } from '../derived-candle-plugin'
import { withMexcQuirks } from './mexc-exchange'
import { isMexcBlocked, resolveMexcCcxtUrls } from './mexc-regions'
import type { LiveCandleSource } from '../derived-candle-plugin'
import type { CcxtExchangeCtor, CcxtVenueConfig } from '../types'
import type { Timeframe } from '@pairlens/shared/types'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const ICON_URL = '/posters/mexc-market-connector.png'

export const MEXC_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'mexc',
  displayName: 'MEXC',
  assetClasses: ['crypto-spot'],
  capabilities: ['read', 'trade'],
  requiresDesktop: true,
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    { key: 'apiSecret', label: 'API Secret', type: 'secret', required: true },
  ],
  supportedTimeframes: [
    '1m',
    '5m',
    '15m',
    '30m',
    '1h',
    '2h',
    '4h',
    '1d',
    '1w',
    '1M',
  ],
  iconUrl: ICON_URL,
}

export const mexcMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'mexc-market-connector',
    name: 'MEXC Market Connector',
    displayName: 'MEXC',
    marketId: 'mexc',
    icon: ICON_URL,
    gradient: 'from-blue-600 to-blue-800',
    abbr: 'MX',
    requiresDesktop: true,
    tickerSnapshot: true,
    headerImage:
      'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
  })

export const mexcCcxtVenue: CcxtVenueConfig = {
  exchangeId: 'mexc',
  marketId: 'mexc',
  displayName: 'MEXC',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  defaultMode: 'live',
  requiresDesktop: true,
  // `/__mexc` and `/__mexc-ws` exist in apps/terminal/vite.config.ts, so
  // browser dev reaches this venue and must not be refused.
  devProxy: true,
  loadExchangeClass: async () => {
    const module = await import('ccxt/js/src/pro/mexc.js')
    const Base = (module.default ?? module) as unknown as CcxtExchangeCtor
    return withMexcQuirks(Base)
  },
  // MEXC's spot API has no trigger orders. ccxt's `has` is about its futures,
  // and on spot the trigger is passed along unread: a plain order that fills
  // at once. The manifest never offered them.
  supportsTriggerOrders: false,
  // Market data is gated on the app-level country, before slot resolution.
  geoCheck: (country, capability) => {
    if (!capability.startsWith('market-data:')) return
    if (isMexcBlocked(country)) throw new GeoRestrictedError('MEXC', country)
  },
  // Trading is gated on the SLOT's country, after slot resolution — so a user
  // with no credentials in a blocked region still reads 'No credentials
  // configured', which is their actual problem.
  //
  // `applyUrls` also refuses a blocked region, but that throw happens inside
  // the trading runtime, whose contract is that nothing escapes: it comes back
  // as `{success:false, error}` and the terminal's region dialog never sees a
  // GeoRestrictedError. This hook runs in the shell, where the throw survives.
  tradeGeoCheck: (slot) => {
    if (isMexcBlocked(slot.country)) {
      throw new GeoRestrictedError('MEXC', slot.country)
    }
  },
  options: {
    options: {
      // ccxt buffers this many depth FRAMES before requesting the REST
      // snapshot the book syncs against — at the 100 ms stream cadence the
      // shipped 25 is 2.5 s of deliberate waiting (measured 5.3 s to first
      // book on a cold start), and frames only arrive when the book moves,
      // so a quiet pair waits unboundedly. Five frames is still plenty of
      // overlap for the version handshake (KuCoin ships 5), and a snapshot
      // that misses the window just retries — invisible behind the seed.
      watchOrderBook: { snapshotDelay: 5 },
    },
  },
  // Buffered-delta book (see above): nothing paints until the delta window
  // fills and the REST snapshot lands. The seed paints at REST latency.
  seedOrderBook: true,
  // The miniTicker stream emits on change only — a quiet pair measured 2 s+
  // to its first price after a switch (2026-08-14).
  seedTicker: true,
  // NOT the unified fetchTicker: MEXC's ticker/24hr costs throttle weight 25
  // (1.25 s of budget at the 50 ms rateLimit) and the seed queueing ahead of
  // the chart backfill pushed the chart from 0.56 s to 1.8 s, measured. The
  // avgPrice endpoint answers a current price at weight 1; the WS frame that
  // follows carries the full 24 h fields.
  seedTickerFetch: async (exchange, symbol) => {
    const host = exchange as unknown as {
      spotPublicGetAvgPrice: (
        params: Record<string, string>,
      ) => Promise<{ price?: string }>
    }
    const raw = await host.spotPublicGetAvgPrice({
      symbol: symbol.replace('/', ''),
    })
    const last = Number(raw.price)
    if (!Number.isFinite(last) || last <= 0) {
      throw new Error(`mexc avgPrice: unusable price '${String(raw.price)}'`)
    }
    return { symbol, last, timestamp: Date.now() }
  },
  maxHistoryLimit: 500,
  // ccxt reads `until` and sends `endTime = until + 1`; MEXC's `endTime` is
  // exclusive, so the nudged cursor lands exactly on "strictly older".
  historyPageParams: (endTs) => ({ until: pageEndMs(endTs) }),
  livenessTimeoutMs: 45_000,
  applyUrls: (exchange, country) => {
    const urls = resolveMexcCcxtUrls(country)
    if (!urls) throw new GeoRestrictedError('MEXC', country)
    const api = exchange.urls['api'] as Record<string, unknown>
    const spot = api['spot'] as Record<string, unknown>
    spot['public'] = urls.rest
    spot['private'] = urls.rest
    const ws = api['ws'] as Record<string, unknown>
    ws['spot'] = urls.ws
  },
  synthesizeMarket: (pair) => {
    const [base, quote] = pair.split('-')
    if (!base || !quote) return null
    const id = `${base}${quote}`
    return {
      id,
      lowercaseId: id.toLowerCase(),
      symbol: `${base}/${quote}`,
      base,
      quote,
      baseId: base,
      quoteId: quote,
      type: 'spot',
      spot: true,
      active: true,
      info: {},
    }
  },
}

/**
 * The venue serves no 2h interval anywhere — REST or WS — while the chart
 * toolbar offers 2h on every venue. Folded from 1h instead, the same
 * machinery Upbit and Coinbase already ship: history pages read 1h and fold,
 * live bars fold off the venue's own 1h candle stream. The native connector
 * did not have 2h either (its supportedTimeframes omitted it); this closes
 * the toolbar gap rather than reproducing it.
 */
const MEXC_HISTORY_FOLD: Partial<Record<string, Timeframe>> = {
  '2h': '1h',
}

function mexcLiveSource(timeframe: string): LiveCandleSource {
  return timeframe === '2h'
    ? { kind: 'fold', source: '1h' }
    : { kind: 'passthrough' }
}

export function createMexcMarketConnectorPlugin(
  manifest: PluginManifest,
): PluginInstance {
  const base = createCcxtConnectorPlugin(mexcCcxtVenue, manifest)
  return withDerivedCandles(base, {
    historyFold: MEXC_HISTORY_FOLD,
    liveSource: mexcLiveSource,
  })
}
