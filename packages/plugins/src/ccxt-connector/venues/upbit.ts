// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit Global, backed by ccxt Pro.
 *
 * Drop-in for the native connector: same plugin id, same manifest, same
 * exported triple.
 *
 * - **`watchOHLCV` is a trap.** `has.watchOHLCV` is true, but the
 *   implementation throws `NotSupported` for every timeframe except `1s`, and
 *   even that resolves a single `[ts,o,h,l,c,v]` row instead of an array. So
 *   candles come off `watchTrades` through the shared aggregator, seeded and
 *   repaired from REST, exactly as on Coinbase.
 * - **Market ids are reversed** — `BTC/USDT` is `USDT-BTC`, quote first. ccxt
 *   handles the real table itself (`parseMarket` splits `quoteId-baseId`), but
 *   the stand-in market this file synthesises for a cold profile has to build
 *   the id the same way round or the first subscribe asks for a pair that does
 *   not exist.
 * - **Markets carry no precision and no limits.** `fetchMarkets` is one call to
 *   `market/all`, which returns `{market, korean_name, english_name}` and
 *   nothing else, so every market comes back with `precision 1e-8` and empty
 *   `limits`. Order-size validation cannot be delegated to ccxt on this venue
 *   — flagged for the trading phase.
 * - **No 2h.** The minutes endpoint takes units of 1/3/5/10/15/30/60/240, so
 *   the terminal's 2h is folded from 1h. Everything else the terminal offers
 *   maps to a real endpoint.
 * - **No trigger orders at all** — no stop, no stop-limit, no stop-market, no
 *   `createTriggerOrder`. The manifest omits `triggerOrders`, matching the
 *   native and the venue.
 * - **The 24 h change is Upbit's own number** (`signed_change_rate`, against
 *   the previous close), not the one ccxt 4.5.97 derives from `opening_price`.
 *   See `patchUpbit` below.
 * - **120 s idle disconnect** with no client ping and no heartbeat responder,
 *   which is precisely the case ccxt cannot see in a browser (its ping loop
 *   degrades to `lastPong = now`). The silence budget is set below the venue's
 *   own idle timeout so the bridge reconnects on its own terms.
 * - Regional host, both transports, via `hostname` — see `./upbit-regions`.
 */

import { pageEndMs } from '@pairlens/market-engine/candle-paging'
import { createCexConnectorManifest } from '../../cex-connector'
import { createCcxtConnectorPlugin } from '../index'
import { withDerivedCandles } from '../derived-candle-plugin'
import { resolveUpbitHost } from './upbit-regions'
import type { LiveCandleSource } from '../derived-candle-plugin'
import type {
  CcxtExchangeCtor,
  CcxtExchangeLike,
  CcxtVenueConfig,
} from '../types'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type { Timeframe } from '@pairlens/shared/types'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const ICON_URL = '/posters/upbit-market-connector.png'

export const UPBIT_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'upbit',
  displayName: 'Upbit',
  assetClasses: ['crypto-spot'],
  capabilities: ['read', 'trade'],
  credentialSchema: [
    { key: 'apiKey', label: 'API Key', type: 'text', required: true },
    {
      key: 'apiSecret',
      label: 'API Secret',
      type: 'secret',
      required: true,
    },
  ],
  // 2h is new: folded from 1h, the minutes endpoint has no 120-unit.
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

export const upbitMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'upbit-market-connector',
    name: 'Upbit Market Connector',
    displayName: 'Upbit Global',
    marketId: 'upbit',
    icon: ICON_URL,
    gradient: 'from-blue-500 to-blue-700',
    abbr: 'UPB',
    tickerSnapshot: true,
    headerImage:
      'https://images.unsplash.com/photo-1639762681485-074b7f938ba0?w=600&q=80',
    trades: true,
  })

/** Target timeframe → the venue timeframe its history is folded from. */
export const UPBIT_HISTORY_FOLD: Partial<Record<string, Timeframe>> = {
  '2h': '1h',
}

/**
 * Ambient class so the subclass below can `override` a method (see the same
 * note on `CryptocomPatchable` in `./cryptocom`). Type position only.
 */
declare class UpbitPatchable {
  parseTicker(ticker: unknown, market?: unknown): Record<string, unknown>
}

type UpbitPatchableCtor = new (
  config: Record<string, unknown>,
) => UpbitPatchable

/**
 * Put Upbit's own 24 h change back on a parsed ticker.
 *
 * Up to ccxt 4.5.71 `parseTicker` passed `signed_change_rate` through as
 * `percentage` (a fraction, so the connector scaled it by 100). 4.5.97 leaves
 * `percentage` and `change` undefined and lets `safeTicker` derive both from
 * `opening_price`. Correctly scaled now, but a different number: Upbit
 * measures the day's change against `prev_closing_price`, which is what its
 * own app shows and what this connector showed before the bump. On a thin
 * pair the two bases part. Measured on `sg-api.upbit.com`, 2026-12-16, BTC-SGD:
 * opening 58,052, previous close 58,175, last 56,941. ccxt said -1.91%, Upbit
 * said -2.12%.
 *
 * `toPrecision(12)` keeps `rate * 100` from shipping binary noise
 * (`-0.0212118608 * 100` is not `-2.12118608` in floating point). A row
 * without a finite `signed_change_rate` keeps ccxt's derived values.
 */
export function withUpbitDayChange(
  parsed: Record<string, unknown>,
  raw: unknown,
): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return parsed
  const row = raw as Record<string, unknown>
  const rate = finiteField(row['signed_change_rate'])
  if (rate === null) return parsed
  const change = finiteField(row['signed_change_price'])
  return {
    ...parsed,
    percentage: Number.parseFloat((rate * 100).toPrecision(12)),
    ...(change === null ? {} : { change }),
  }
}

function finiteField(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/**
 * The Upbit Pro class with `withUpbitDayChange` applied. One override covers
 * every ticker surface: REST `fetchTicker`/`fetchTickers` and the WS
 * `handleTicker` (`pro/upbit.js`) all go through `parseTicker`.
 */
export function patchUpbit(Base: UpbitPatchableCtor): UpbitPatchableCtor {
  return class PatchedUpbit extends Base {
    override parseTicker(
      ticker: unknown,
      market?: unknown,
    ): Record<string, unknown> {
      return withUpbitDayChange(super.parseTicker(ticker, market), ticker)
    }
  }
}

/** Every timeframe comes off the trade tape — `watchOHLCV` only does `1s`. */
export function upbitLiveSource(): LiveCandleSource {
  return { kind: 'trades' }
}

export const upbitCcxtVenue: CcxtVenueConfig = {
  exchangeId: 'upbit',
  marketId: 'upbit',
  displayName: 'Upbit',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  defaultMode: 'live',
  // ccxt gates a base-denominated market buy on a price here (`createMarket-
  // BuyOrderRequiresPrice`) so it can compute the cost to spend; the trading
  // runtime fetches a reference price and passes it through.
  marketBuyRequiresPrice: true,
  loadExchangeClass: async () => {
    const module = await import('ccxt/js/src/pro/upbit.js')
    const Base = (module.default ?? module) as unknown as UpbitPatchableCtor
    return patchUpbit(Base) as unknown as CcxtExchangeCtor
  },
  options: {
    // No app-level ping and no pong handler, so ccxt's keepalive degrades to
    // the runtime's protocol PING: under bun it kills a healthy socket every
    // keepAlive × maxPingPongMisses; in a browser it cannot fire at all. Off,
    // as on Gate and Bitfinex — liveness lives with the hub's inbound-silence
    // watchdog.
    streaming: { keepAlive: 0 },
  },
  onOrphanedWatchRelease: (exchange, channel, symbol) => {
    if (channel !== 'ticker' && channel !== 'orderbook') return
    const { clients } = exchange as CcxtExchangeLike & {
      clients?: Record<string, { subscriptions?: Record<string, unknown> }>
    }
    for (const { subscriptions } of Object.values(clients ?? {})) {
      if (!subscriptions?.['upbitPublicSubscriptions']) continue
      // CCXT will resend its cumulative public subscription list when the
      // alias is missing. Keep that list intact: Upbit replaces subscriptions
      // on each request. Clear only the released channel's deduplication
      // marker so its next local listener can get a fresh snapshot.
      delete subscriptions[`${channel}:${symbol}`]
    }
  },
  // Upbit pushes a full ~15-level book on every tick and ignores the depth
  // argument entirely.
  orderbookDepth: undefined,
  maxHistoryLimit: 200,
  // `to` is the newest candle to return and it is INCLUSIVE, so the cursor is
  // nudged; `olderThan` filters the page regardless. ISO-8601, not epoch.
  historyPageParams: (endTs) => ({
    to: new Date(pageEndMs(endTs)).toISOString(),
  }),
  // Upbit drops a socket that has been idle for 120 s and neither side pings,
  // so the watchdog has to fire first or the reconnect is the venue's choice.
  livenessTimeoutMs: 90_000,
  applyUrls: (exchange, country) => {
    // Covers REST and WS at once: both URL templates carry `{hostname}` and
    // are imploded per request. ccxt's default is the Korean exchange.
    exchange.hostname = resolveUpbitHost(country)
  },
  synthesizeMarket: (pair) => {
    const [base, quote] = pair.split('-')
    if (!base || !quote) return null
    // QUOTE-BASE. 'BTC-USDT' (Pairlens) is 'USDT-BTC' (Upbit).
    const id = `${quote}-${base}`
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

export function createUpbitMarketConnectorPlugin(
  manifest: PluginManifest,
): PluginInstance {
  const base = createCcxtConnectorPlugin(upbitCcxtVenue, manifest)
  return withDerivedCandles(base, {
    historyFold: UPBIT_HISTORY_FOLD,
    liveSource: upbitLiveSource,
  })
}
