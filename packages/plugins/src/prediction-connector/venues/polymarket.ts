// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Polymarket's CLOB, backed by ccxt's prediction class.
 *
 * **Nothing loads this any more but the nightly comparison.** Polymarket runs on
 * our own library (`exchange-connector/polymarket.ts`), and this file goes
 * together with ccxt. It is a way back for prices only: an account at Polymarket
 * is a contract of its own since 2026, and ccxt signs orders and asks for
 * positions as if it were the wallet itself.
 *
 * The opposite venue to Kalshi on almost every axis:
 *
 * - **`pro: true`, but no `watchOHLCV`.** Ticker, book and trades stream over
 *   `wss://ws-subscriptions-clob.polymarket.com/ws/market`; candles do not
 *   exist as a channel at all. So candles are seeded from `fetchOHLCV` (which
 *   ccxt buckets client-side out of the price-history tape) and carried forward
 *   by aggregating the trade stream, with a periodic REST reconcile.
 * - **Price history lives on the data host, not the CLOB.** Polymarket retired
 *   the CLOB route on 2026-12-11 and ccxt still calls it, so the class is
 *   patched on load. See `patchPolymarket` below.
 * - **Browser-capable.** gamma, clob and data all answer
 *   `access-control-allow-origin: *` (measured 2026-08-15), and a WS handshake
 *   is CORS-exempt, so nothing here is desktop-gated.
 * - **The socket has no protocol ping.** It needs a text `"PING"` every 10 s
 *   and replies `"PONG"`; ccxt's class already declares that as
 *   `streaming.keepAlive`, and the host's `routeMessage` wrap counts the PONG
 *   as inbound, so the silence watchdog sees a healthy socket rather than a
 *   stalled one.
 * - **Orders are signed by an EOA, not by an API key.** ccxt can authenticate
 *   REST with the L2 triple, but `createOrder` signs an EIP-712 CTF order and
 *   throws without a `privateKey` — so trading here genuinely requires a
 *   wallet, and credentials arrive the way the EVM DEX connectors' do: a
 *   `walletId`, an `address`, and a `getPrivateKey` accessor that reaches the
 *   vault per use. ccxt derives the L2 credentials from the key itself.
 * - **US persons may not trade.** Market data is open worldwide;
 *   `polymarketTradeGeoCheck` refuses order placement from the US with the same
 *   typed error the CEX venues raise, so the region dialog recognises it.
 *
 * Pair keys here are MAPPED, not passthrough: ccxt's handle is
 * `EVENTSLUG_MARKETSLUG:LABEL` and its id form is a 77-digit CLOB token id, so
 * the sanitized key is remembered against the token id rather than recomputed.
 */

import { GeoRestrictedError } from '@pairlens/market-engine/errors'
import { createPredictionConnectorManifest } from '../../exchange-connector/prediction-manifest'
import { createPredictionConnectorPlugin } from '../index'
import { patchPolymarketPositions } from './polymarket-positions'
import type {
  PredictionExchangeCtor,
  PredictionExchangeLike,
  PredictionSlot,
  PredictionVenueConfig,
} from '../types'
import type { UpDownSeriesSpec } from '../crypto-updown'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

// Bundled rather than hotlinked, same as Kalshi: polymarket.com's bot
// protection refuses the image request, so the mark never loaded.
// `bun scripts/fetch-plugin-posters.ts polymarket-market-connector` refreshes.
const ICON_URL = '/posters/polymarket-market-connector.png'

/**
 * ccxt publishes `1m, 5m, 1h, 6h, 1d`. `6h` is not in the app's `Timeframe`
 * union, and widening a shared union for one venue would ripple through every
 * chart control, so it is left out of v1 rather than half-supported.
 */
export const POLYMARKET_TIMEFRAMES = ['1m', '5m', '1h', '1d'] as const

/**
 * Polymarket does not serve US persons for TRADING; its own terms and its geo
 * block say so. Market data stays open — a US user can watch the book and the
 * tape, they just cannot place an order — so this is a trade-time gate and not
 * a `geoCheck`.
 */
export function polymarketTradeGeoCheck(slot: PredictionSlot): void {
  if (slot.country.toUpperCase() === 'US') {
    throw new GeoRestrictedError('Polymarket', slot.country)
  }
}

export const POLYMARKET_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'polymarket',
  displayName: 'Polymarket',
  assetClasses: ['prediction'],
  capabilities: ['read', 'trade'],
  // Wallet-backed: the connect flow provisions a wallet rather than a key
  // pair, so there is no credential form to describe here.
  credentialSchema: [],
  supportedTimeframes: [...POLYMARKET_TIMEFRAMES],
  iconUrl: ICON_URL,
  // The funder is a Polygon address, but the key format, the derivation and
  // the wallet store entry are all plain EVM — which is what this field names.
  walletChain: 'ethereum',
  triggerOrders: false,
}

export const polymarketMarketConnectorManifest: PluginManifest =
  createPredictionConnectorManifest({
    id: 'polymarket-market-connector',
    name: 'Polymarket Market Connector',
    displayName: 'Polymarket',
    description: 'Event contracts on the Polymarket CLOB, settled in USDC',
    marketId: 'polymarket',
    icon: ICON_URL,
    abbr: 'PM',
    timeframes: [...POLYMARKET_TIMEFRAMES],
    walletChain: 'ethereum',
    marketOrders: 'native',
  })

/** Longest the page is held before the parse lets a frame through. */
const PARSE_SLICE_MS = 8

/**
 * Gamma events through ccxt's own parsers, registered as they go.
 *
 * In slices, because the board repeats this every minute beside a live chart.
 * A hundred events carry two thousand markets, which took ccxt 400 ms in one
 * piece: long enough for a price to visibly stop moving.
 */
async function parseRawEvents(
  exchange: PredictionExchangeLike,
  raw: Array<Record<string, unknown>>,
): Promise<Array<Record<string, unknown>>> {
  exchange.markets ??= exchange.createSafeDictionary?.() ?? {}
  const events: Array<Record<string, unknown>> = []
  let sliceStart = performance.now()
  for (const rawEvent of raw) {
    if (performance.now() - sliceStart > PARSE_SLICE_MS) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      sliceStart = performance.now()
    }
    for (const market of exchange.parseEventToMarkets!(rawEvent)) {
      const handle = market['market']
      if (typeof handle === 'string') exchange.markets[handle] = market
    }
    events.push(exchange.parseEvent!(rawEvent))
  }
  exchange.populateOutcomes?.()
  return events
}

/**
 * The events browser's cold open.
 *
 * ccxt's `requireEventQuery` accepts only query/queries/tags/eventId/slug plus
 * whatever a venue declares in `options.eventScopeParams` — and Polymarket
 * declares NONE. So `status`, `sort` and `limit` are not scopes, and an
 * unqueried `fetchEvents` throws `ArgumentsRequired` no matter how it is
 * dressed. There is also no tag that means "everything busy", so a tag-scoped
 * call would be a different browse, not this one.
 *
 * `fetchRawEventsList` IS the venue's trending listing — gamma `/events`
 * ordered by 24 h volume, the same call `fetchMarkets` makes for its own cold
 * start — so the browse goes straight to it and then through ccxt's OWN
 * parsers. Reusing `parseEventToMarkets` / `parseEvent` rather than reading
 * gamma JSON here keeps one definition of the event shape, and registering the
 * parsed markets before `populateOutcomes` leaves ccxt's outcome cache in
 * exactly the state `fetchEvents` would have left it — so the first chart
 * opened from a browse row is a cache hit rather than another round trip.
 */
export async function browsePolymarketEvents(
  exchange: PredictionExchangeLike,
  limit: number,
): Promise<Array<Record<string, unknown>>> {
  const list = exchange.fetchRawEventsList
  if (
    typeof list !== 'function' ||
    typeof exchange.parseEventToMarkets !== 'function' ||
    typeof exchange.parseEvent !== 'function'
  ) {
    throw new Error('Polymarket does not publish a browsable event listing')
  }

  const raw = await list.call(exchange, {
    limit,
    status: 'active',
    sort: 'volume',
  })
  return parseRawEvents(exchange, raw)
}

/**
 * Polymarket's recurring crypto up/down conveyor.
 *
 * Eight series, four assets × two horizons. The slugs are gamma's own and are
 * not derivable from the asset — 'btc' and 'eth' are abbreviated, 'solana' and
 * 'xrp' are not — which is the whole reason the slate is declared.
 *
 * Both horizons settle on Chainlink's 60-second average of the asset in US
 * dollars: Up when the average at the close is at or above the one at the open
 * (confirmed on all eight series, 2026-12-23). They used to settle on Binance
 * candles, so the source written here is only the fallback for a market that
 * does not state its own.
 *
 * The opening average is published as `priceToBeat` about two minutes into an
 * hourly window, and that number is exact. The candle declared below covers the
 * time before it: spot at the open, close to the average and not it, which is
 * why it is never marked exact.
 *
 * `spotPair` is quoted in USD because the contract is. Over sixty windows that
 * day Binance's BTC/USDT ran 12 basis points above the published reference and
 * Kraken's BTC/USD 0.1, so a USDT price beside it would have shown every flat
 * window as Up.
 */
const POLYMARKET_UPDOWN_SERIES: Array<UpDownSeriesSpec> = (
  [
    ['BTC', 'btc'],
    ['ETH', 'eth'],
    ['SOL', 'solana'],
    ['XRP', 'xrp'],
  ] as const
).flatMap(([asset, slug]) =>
  (
    [
      ['hourly', 60 * 60_000],
      ['daily', 24 * 60 * 60_000],
    ] as const
  ).map(([horizon, windowMs]) => ({
    asset,
    spotPair: `${asset}-USD`,
    horizon,
    settlementSource: `Chainlink ${asset}/USD 60s TWAP`,
    scope: { series_slug: `${slug}-up-or-down-${horizon}` },
    windowMs,
    referenceBasis: 'candle-open' as const,
    referenceTimeframe: '1h',
    referenceExact: false,
  })),
)

/**
 * One up/down series, through the venue's own listing endpoint.
 *
 * Same route as the unscoped browse and for the same reason — gamma declares
 * no `eventScopeParams`, so a series is not something `fetchEvents` can be
 * asked for — with `series_slug` riding along in the params gamma forwards
 * verbatim.
 *
 * Ordered by end date from now on, so the first row is the window that is
 * trading. The listing default is volume, which finds the busy window except
 * just after the hour, when the new one has none yet: on 2026-12-23 XRP's sat
 * behind tomorrow's placeholders until six minutes past, and the board showed
 * one of those.
 */
export async function fetchPolymarketUpDownSeries(
  exchange: PredictionExchangeLike,
  spec: UpDownSeriesSpec,
  limit: number,
): Promise<Array<Record<string, unknown>>> {
  const list = exchange.fetchRawEventsList
  if (
    typeof list !== 'function' ||
    typeof exchange.parseEventToMarkets !== 'function' ||
    typeof exchange.parseEvent !== 'function'
  ) {
    return []
  }

  const raw = await list.call(exchange, {
    ...spec.scope,
    limit,
    status: 'active',
    order: 'endDate',
    ascending: true,
    end_date_min: new Date().toISOString(),
  })
  return parseRawEvents(exchange, raw)
}

/**
 * Ambient class so the subclass below can `override` a method (same shape as
 * `UpbitPatchable` in the spot bridge). Type position only.
 */
declare class PolymarketPatchable {
  constructor(config: Record<string, unknown>)
  options: Record<string, unknown>
  clobPublicGetPricesHistory(params?: Record<string, unknown>): Promise<unknown>
  parseEventToMarkets(
    event: Record<string, unknown>,
  ): Array<Record<string, unknown>>
  request(
    path: string,
    api: Array<string>,
    method: string,
    params: Record<string, unknown>,
    config: Record<string, unknown>,
  ): Promise<unknown>
}

type PolymarketPatchableCtor = new (
  config: Record<string, unknown>,
) => PolymarketPatchable

/** ccxt's CLOB price-history request, as the data host's v2 route spells it. */
export function toDataApiHistoryQuery(
  params: Record<string, unknown>,
): Record<string, unknown> {
  const { market, fidelity, startTs, endTs, ...rest } = params
  return {
    token_id: market,
    start: startTs,
    end: endTs,
    // `fidelity` is minutes, `bucket_seconds` is seconds.
    bucket_seconds: Number(fidelity) * 60,
    ...rest,
  }
}

const DAY_S = 86_400

/** The widest `start` to `end` the venue answers; wider is a 400. */
const HISTORY_WINDOW_S = 15 * DAY_S

/**
 * The requests that cover a window wider than the venue allows in one.
 *
 * Daily bars go out as one: `interval=max` returns a market's whole life at a
 * point a day (509 points on a market from July 2025), where 200 days in
 * windows would be fourteen requests. Everything finer is cut into 15-day
 * windows, newest last, so the points stay in order.
 */
export function historyRequests(
  params: Record<string, unknown>,
): Array<Record<string, unknown>> {
  const query = toDataApiHistoryQuery(params)
  const start = Number(query['start'])
  const end = Number(query['end'])
  if (!(end - start > HISTORY_WINDOW_S)) return [query]
  if (Number(query['bucket_seconds']) >= DAY_S) {
    const { start: _start, end: _end, ...rest } = query
    return [{ ...rest, interval: 'max' }]
  }
  const pages: Array<Record<string, unknown>> = []
  for (let to = end; to > start; to -= HISTORY_WINDOW_S) {
    pages.unshift({
      ...query,
      start: Math.max(start, to - HISTORY_WINDOW_S),
      end: to,
    })
  }
  return pages
}

export type PricePoint = { t: number; p: number }

/** The v2 answer, as the `{history: [{t, p}]}` ccxt's bucketing reads. */
export function fromDataApiHistory(response: unknown): {
  history: Array<PricePoint>
} {
  const data = (response as { data?: unknown } | null | undefined)?.data
  const points = Array.isArray(data)
    ? (data as Array<{ timestamp?: unknown; price?: unknown }>)
    : []
  return {
    history: points
      .map((point) => ({ t: Number(point.timestamp), p: Number(point.price) }))
      .filter((point) => Number.isFinite(point.t) && Number.isFinite(point.p)),
  }
}

/**
 * One point for every bar of the window, the last price standing in for the
 * bars that have none.
 *
 * The venue records a price only when it CHANGES. Measured 2026-12-24: an
 * outcome of a 2028 nominee market had not moved for 182 hours, its last point
 * was exactly the middle of its live book, and any window since then came back
 * empty. An empty answer reads as "this venue does not list it", so the
 * terminal hid a book of 240 levels and the ticket behind that. Quiet is a
 * flat line, not a missing market.
 *
 * `before` is the price that stood when the window opened, for a window with no
 * point of its own. Without one, the bars ahead of the first point stay empty:
 * that is either a market that did not exist yet or a page the chart asks for
 * next.
 */
export function holdLastPrice(
  points: ReadonlyArray<PricePoint>,
  before: number | undefined,
  { from, to, step }: { from: number; to: number; step: number },
): Array<PricePoint> {
  if (!(step > 0) || !(to >= from)) return [...points]
  const held: Array<PricePoint> = []
  let price = before
  let next = 0
  for (let bar = Math.floor(from / step) * step; bar <= to; bar += step) {
    const first = next
    while (next < points.length && points[next].t < bar + step) {
      held.push(points[next])
      price = points[next].p
      next += 1
    }
    if (next === first && price !== undefined) {
      held.push({ t: Math.max(bar, from), p: price })
    }
  }
  return [...held, ...points.slice(next)]
}

/** The oldest a gamma answer may be when it reaches a trader. */
const GAMMA_MAX_AGE_MS = 30_000

/**
 * Two transport repairs, a price-history route that still answers and listings
 * that are not five minutes old, and one name per outcome.
 *
 * **Names.** ccxt builds an outcome's name out of its event's slug and its
 * market's. Asked for one by token id it parses the market without its event,
 * so the same outcome is called `JON_OSSOFF...:YES` until the event is loaded
 * and `DEMOCRATIC_PRESIDENTIAL_NOMINEE_2028_JON_OSSOFF...:YES` from then on.
 * Streams wait under the name of the moment they started, so a page opened a
 * second time (its token id is remembered, the event is still on its way)
 * waited for a book that was delivered under the other one, for good. Gamma
 * puts the event on the market, and it is read from there.
 *
 * **Listings.** Gamma marks its answers cacheable for five minutes, and both the
 * browser and the CDN in front of gamma hold it to that. Repeating an address
 * returned odds up to 280 seconds old on a first request (2026-12-23), and
 * nothing in the answer says so. The clock goes into the address instead, which
 * gamma ignores and both caches key on. In steps rather than to the
 * millisecond, so everyone asking within the same step still shares one answer.
 *
 * **Price history.** Point ccxt's call at the route that still answers.
 *
 * Polymarket removed `clob.polymarket.com/prices-history` on 2026-12-11: it
 * answers 410 with no CORS header, which a browser reports as a network
 * failure. ccxt's `fetchOHLCV` still calls it (4.5.99, checked 2026-12-27),
 * and it is the first call behind every Polymarket candle, so every chart on
 * the venue came up empty.
 *
 * The new route has the same 15-day cap on an explicit window. ccxt answers it
 * by shrinking the window, which left a daily chart with 15 bars and, while
 * scrolling back, a hole between the oldest 15 days of a page and the bars
 * already drawn. So its cap is lifted here and {@link historyRequests} covers
 * the window it asked for. ccxt's client-side bucketing stays: the series ends
 * on the latest tick rather than on a bucket boundary, which is what fills the
 * forming bar. One page per request is always enough, since a page holds
 * 10,000 points and we ask for one point per bar. It answers with changes only,
 * so {@link holdLastPrice} draws the quiet bars.
 *
 * Harmless once ccxt moves to the new route itself: the method overridden here
 * is then never called, and this can be deleted.
 */
export function patchPolymarket(
  Base: PolymarketPatchableCtor,
): PolymarketPatchableCtor {
  return class PatchedPolymarket extends Base {
    constructor(config: Record<string, unknown>) {
      super(config)
      this.options['maxPricesHistoryWindow'] = Number.MAX_SAFE_INTEGER
    }

    override parseEventToMarkets(
      event: Record<string, unknown>,
    ): Array<Record<string, unknown>> {
      if (event['slug'] ?? event['id']) return super.parseEventToMarkets(event)
      const markets = (event['markets'] ?? []) as Array<Record<string, unknown>>
      return markets.flatMap((market) => {
        const [own] = (market['events'] ?? []) as Array<Record<string, unknown>>
        return super.parseEventToMarkets({ ...own, markets: [market] })
      })
    }

    override request(
      path: string,
      api: Array<string>,
      method: string,
      params: Record<string, unknown>,
      config: Record<string, unknown>,
    ): Promise<unknown> {
      const fresh =
        api[0] === 'gamma' && method === 'GET'
          ? { ...params, _: Math.floor(Date.now() / GAMMA_MAX_AGE_MS) }
          : params
      return super.request(path, api, method, fresh, config)
    }

    override async clobPublicGetPricesHistory(
      params: Record<string, unknown> = {},
    ): Promise<unknown> {
      const ask = async (query: Record<string, unknown>) =>
        fromDataApiHistory(
          await this.request(
            'v2/prices-history',
            ['data', 'public'],
            'GET',
            query,
            { cost: 1 },
          ),
        ).history
      const pages = await Promise.all(historyRequests(params).map(ask))
      // `interval=max` ignores the window, so the window is applied here. The
      // end is left open: the latest tick can be a second past the ask.
      const from = Number(params['startTs'] ?? 0)
      const to = Number(params['endTs'] ?? 0)
      const step = Number(params['fidelity']) * 60
      const points = pages
        .flat()
        .filter((point) => point.t >= from && point.t < to + DAY_S)
      let before: number | undefined
      if (points.length === 0) {
        const life = await ask({
          token_id: params['market'],
          bucket_seconds: DAY_S,
          interval: 'max',
        })
        before = life.filter((point) => point.t < from).at(-1)?.p
      }
      return { history: holdLastPrice(points, before, { from, to, step }) }
    }
  }
}

export const polymarketPredictionVenue: PredictionVenueConfig = {
  exchangeId: 'polymarket',
  marketId: 'polymarket',
  displayName: 'Polymarket',
  loadExchangeClass: async () => {
    const module = await import('ccxt/prediction/polymarket.js')
    const Base = (module.default ??
      module) as unknown as PolymarketPatchableCtor
    return patchPolymarketPositions(
      patchPolymarket(Base),
    ) as unknown as PredictionExchangeCtor
  },
  timeframes: [...POLYMARKET_TIMEFRAMES],
  collateral: 'USDC',
  // No key pair to declare: the slot is built from the wallet provisioning
  // path instead, and a bare `initialize` must therefore create nothing.
  credentialKeys: [],
  walletCredentials: true,
  // No testnet: the CTF contracts ccxt signs against are mainnet Polygon, and
  // there is no `urls.test` on the class to switch to.
  defaultMode: 'live',
  outcomeAddressing: 'mapped',
  streaming: 'watch',
  // A priceless market order takes the outcome's current price as its
  // marketable reference and rides FOK, on both sides.
  marketOrders: 'native',
  tradeGeoCheck: polymarketTradeGeoCheck,
  toCcxtCredentials: (fields) => {
    const privateKey = fields['privateKey'] ?? ''
    const walletAddress = fields['walletAddress'] ?? ''
    // The EOA key is what signs; ccxt derives the L2 API credentials from it
    // on the first authed call (`loadApiCredentials`).
    if (privateKey) {
      return {
        privateKey,
        ...(walletAddress ? { walletAddress } : {}),
      }
    }
    return null
  },
  // No scope selector can express an unqueried browse here, so it goes to the
  // venue's own trending listing instead — see browsePolymarketEvents.
  browseEvents: browsePolymarketEvents,
  cryptoUpDown: {
    series: POLYMARKET_UPDOWN_SERIES,
    fetchSeries: fetchPolymarketUpDownSeries,
  },
  // The book carries hundreds of levels on a liquid outcome; the depth pane
  // renders a fraction of that and the copy cost is per frame.
  orderbookDepth: 50,
  // The class pings every 10 s and the venue answers, so a genuinely silent
  // minute is a stalled socket rather than a quiet market.
  livenessTimeoutMs: 60_000,
}

export function createPolymarketMarketConnectorPlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createPredictionConnectorPlugin(polymarketPredictionVenue, manifest)
}
