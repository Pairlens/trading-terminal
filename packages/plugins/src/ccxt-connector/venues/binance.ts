// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Binance, backed by ccxt Pro.
 *
 * Drop-in for the native connector: same plugin id, same manifest, same
 * exported triple. What changes is only what is under the spec hooks.
 *
 * Venue specifics the bridge has to encode:
 *
 * - **Port 443 on binance.com, 9443 on binance.us.** ccxt hardcodes
 *   `wss://stream.binance.com:9443/ws` for spot and margin. Binance serves the
 *   identical combined-stream endpoint on 443, and 9443 is a non-standard port
 *   that corporate firewalls, ISPs and VPNs routinely block outbound — which is
 *   exactly why Pairlens moved off it. `stream.binance.us` gives no such
 *   choice: 443 is not listening at all (immediate TCP refusal, not a geo
 *   block — measured 2026-08-11; `:9443` accepts the handshake and answers a
 *   SUBSCRIBE). The native carried the 443 rule across to `.us` unconditionally
 *   and so left US users with a socket that could never open, which is the one
 *   place this bridge does not reproduce it.
 *   `getWsUrl` reads `urls.api.ws[type]` unmodified for spot, so both are a
 *   post-construction assignment.
 * - **US routes to binance.us**, REST and WS, for the market-data instance and
 *   every credential slot alike — `applyUrls` runs on each instance the
 *   exchange host builds. Matches the native's region split. No dev proxy
 *   exists (and none is needed): both hosts send `Access-Control-Allow-Origin`,
 *   so the browser build goes direct.
 * - **Paper is region-free.** `setSandboxMode` replaces `urls.api` wholesale
 *   with the testnet table (`testnet.binance.vision`), which carries no
 *   `{hostname}` template and so cannot inherit the US split — matching the
 *   native's `resolveBinanceTradingUrls(country, paper)`, which ignores the
 *   country entirely when `paper`.
 * - **Synthetic markets must carry `info.orderTypes`.** Binance is the only
 *   venue of the fourteen whose `createOrder` reads `market.info`
 *   (`binance.js:5600`) and it throws `InvalidOrder` when the field is absent.
 *   The stand-in market below carries the spot default set so a cold profile is
 *   not one order away from an unexplained rejection once trading lands.
 * - **No app-level ping** (`streaming.keepAlive: 180 000`, no `handlePong`), so
 *   ccxt offers no liveness signal at all in a browser and the only inbound
 *   traffic is market data. The silence budget is therefore generous — a
 *   subscribed ticker/book/candle on any listed pair ticks far inside it, and a
 *   false positive costs one reconnect.
 */

import { pageEndMs } from '@pairlens/market-engine/candle-paging'
import { createCexConnectorManifest } from '../../cex-connector'
import { createCcxtConnectorPlugin } from '../index'
import { binanceOrderStands } from '../order-stands'
import { newClientOrderId } from '../../exchange-connector/own-id'
import type {
  CcxtBracket,
  CcxtExchangeCtor,
  CcxtExchangeLike,
  CcxtRounding,
  CcxtVenueConfig,
} from '../types'
import type { MarketAdapterInfo } from '@pairlens/market-engine/adapter'
import type {
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

const ICON_URL = '/posters/binance-market-connector.png'

export const BINANCE_ADAPTER_INFO: MarketAdapterInfo = {
  marketId: 'binance',
  displayName: 'Binance',
  assetClasses: ['crypto-spot'],
  capabilities: ['read', 'trade'],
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
    '3d',
    '1w',
    '1M',
  ],
  iconUrl: ICON_URL,
  triggerOrders: true,
  brackets: true,
}

export const binanceMarketConnectorManifest: PluginManifest =
  createCexConnectorManifest({
    id: 'binance-market-connector',
    name: 'Binance Market Connector',
    displayName: 'Binance',
    marketId: 'binance',
    icon: ICON_URL,
    abbr: 'BN',
    tickerSnapshot: true,
    triggerOrders: true,
    brackets: true,
    trades: true,
    headerImage:
      'https://public.bnbstatic.com/image/cms/blog/20240531/6422bedf-f72e-44e8-be9e-bf77d329bdbd.png',
  })

/** Spot order types Binance advertises for a standard USDT pair. */
const SPOT_ORDER_TYPES = [
  'LIMIT',
  'LIMIT_MAKER',
  'MARKET',
  'STOP_LOSS',
  'STOP_LOSS_LIMIT',
  'TAKE_PROFIT',
  'TAKE_PROFIT_LIMIT',
]

export const binanceCcxtVenue: CcxtVenueConfig = {
  exchangeId: 'binance',
  marketId: 'binance',
  displayName: 'Binance',
  credentialKeys: [
    { key: 'apiKey', required: true },
    { key: 'apiSecret', required: true },
  ],
  defaultMode: 'paper',
  loadExchangeClass: async () => {
    // Deep subpath, dynamically: the barrel would pull ~130 exchange classes
    // into the graph and a static import would put this one in the entry chunk.
    const module = await import('ccxt/pro/binance.js')
    return (module.default ?? module) as unknown as CcxtExchangeCtor
  },
  options: {
    // ccxt paces REST at `rateLimit` ms per weight unit and ships 50 for
    // Binance — a 1200-weight/min budget, when the venue's actual IP budget
    // is 6000/min (10 ms per unit, exactly this value). The 5× conservative
    // default is what made a fresh reload's order book take seconds to seed:
    // the bulk 24h-ticker snapshot (weight 40) plus the depth-500 book
    // snapshot (weight 25) queue on the shared throttler, 65 weight × 50 ms
    // = 3.25 s of self-inflicted delay for calls the venue would happily
    // serve back to back. A whole reload spends well under 100 weight, so
    // even at the true rate the budget is never approached.
    rateLimit: 10,
    // …and pace with the SAME semantics the venue uses. ccxt's default
    // leaky bucket banks at most ONE token of idle credit (`capacity: 1`),
    // so even a long-idle instance serializes a burst at cost × rateLimit
    // per call. Binance's actual limit is a 6000-weight ROLLING MINUTE —
    // bursts are free until the window fills — and ccxt ships exactly that
    // as `rollingWindow`: with rateLimit 10 the window's maxWeight computes
    // to 60000/10 = 6000, the venue's real number. Requests dispatch
    // immediately unless the last minute's spend would actually exceed the
    // budget, which normal terminal use never approaches.
    rateLimiterAlgorithm: 'rollingWindow',
    // No app-level ping and no pong handler, so ccxt's keepalive degrades to
    // the runtime's protocol PING: under bun the pong listener is never
    // attached (`isNode && !isBun`), `lastPong` never advances, and ccxt kills
    // a healthy socket every keepAlive × maxPingPongMisses; in a browser the
    // same path pretends a pong arrived and detects nothing. Off, as on Gate
    // and Bitfinex — liveness lives with the hub's inbound-silence watchdog.
    streaming: { keepAlive: 0 },
    // `streamLimits` stays at ccxt's DEFAULT (spot: 50 — roughly one socket
    // per subscription hash). This venue briefly shipped `spot: 1` to
    // multiplex everything on one socket like the native did, and it broke
    // live data on every pair switch: Binance enforces ~5 inbound messages
    // per second PER CONNECTION, ccxt sends one SUBSCRIBE frame per watch
    // call (it cannot batch streams into one message the way the native
    // did), and a switch's unsubscribe+subscribe burst on the shared socket
    // tripped the limit — Binance closed the socket with code 1008, killing
    // every channel at once, and the reconnect's resubscribe burst could
    // trip it again (measured 2026-08-14: repeated 1008s, live data stalled
    // for up to tens of seconds). With ccxt's default sharding each hash
    // opens with its own connection carrying exactly one SUBSCRIBE, the
    // burst limit is unreachable, and revisited pairs still reuse their
    // memoized stream. Measured clean: book live in 1-2.5 s across
    // switches, no 1008s. The per-switch TLS handshakes this costs are the
    // lesser evil; do not re-add a low streamLimits cap.
    //
    // The batched ticker rides `<id>@ticker`, NOT ccxt's default
    // `<id>@miniTicker`. miniTicker carries close/open/high/low/volume and no
    // top of book, so with `batchTickers` on, Binance quoted a bid and ask
    // exactly ONCE — on the REST seed — and every socket frame after it came
    // back 0. That is invisible on the chart header (which reads the depth
    // stream) and fatal to anything ranking venues on their spread. Same
    // 1000 ms cadence, a slightly larger frame, and `b`/`a` in it, which
    // ccxt's `parseWsTicker` already reads. It also settles an upstream
    // inconsistency: ccxt's own `unWatchTickers` defaults to 'ticker' while
    // `watchTickers` defaults to 'miniTicker', so the unsubscribe named a
    // stream the subscribe never opened.
    //
    // Nested under `options`, like every other ccxt option: the outer bag is
    // spread onto the CONSTRUCTOR, where a `watchTickers` key would replace
    // the method of that name rather than configure it.
    options: { watchTickers: { name: 'ticker' } },
  },
  // Default sharding has one visible cost: a 15-pair watchlist is 15 ticker
  // hashes, so a fresh page load dials 15 sockets and the chips fill in one
  // by one as each handshake completes. `batchTickers` multiplexes every
  // ticker through ONE `watchTickers(symbols)` call instead — a single
  // socket whose single SUBSCRIBE frame lists all the streams, which is one
  // inbound message and therefore CANNOT trip the 5 msg/s limit above no
  // matter how long the list grows. This is the native connector's batching,
  // recovered through the one ccxt entry point that offers it.
  batchTickers: true,
  // ccxt caps the book it maintains at exactly this depth (`pro/binance.js`
  // seeds `this.orderBook({}, limit)` from a REST snapshot of the same size),
  // and Binance quotes BTC/USDT to the cent. At the 20 this shipped with, the
  // whole book was a ~$2 band whose best level carried ~80% of the visible
  // size, so the pane's cumulative bars pinned near full width and the ladder
  // read as flat rather than the usual pyramid — measured live 2026-08-13,
  // together with the depth pane and the liquidity heatmap, which bin the same
  // levels and were seeing $4 of price. 500 reproduces OKX's 400-level `books`
  // (the reference the pane's Auto grouping was tuned against) across the
  // liquidity range: BTC 0.19% of price vs OKX's 0.36%, ETH/SOL/DOGE within
  // 0.01% of it. 1000 overshoots — SOL and DOGE past a 15% band. The cost is
  // one REST snapshot per subscribe (`/api/v3/depth` weight 25 at this limit,
  // against a 6000/min budget); the WS side is the same `@depth@100ms` diff
  // stream at any depth.
  orderbookDepth: 500,
  // ccxt's Binance book is diff-stream + REST snapshot: nothing can render
  // until the socket dials, the SUBSCRIBE is acked, the snapshot downloads
  // and the buffered diffs replay — 1.5-2.5 s, against venues that push the
  // book in their first socket frame. The seed fires the same REST snapshot
  // at subscribe time, in parallel with the dial, so the pane paints at
  // plain REST latency and the stream's synced book takes over on its first
  // frame.
  seedOrderBook: true,
  // The trade stream sends only NEW prints — the tape opens empty and waits
  // for the market. A REST page of recent trades fills it immediately; safe
  // here because Binance's candles come from watchOHLCV, never folded from
  // the tape.
  seedTrades: true,
  // Binance spot answers trigger/stop probes from the SAME open-orders
  // endpoint (the conditional branch is futures-only), so the second
  // fetchOpenOrders pass would be a duplicate signed request.
  separateTriggerOrderBook: false,
  // Spot cap is 1000/call; ccxt clamps anyway, but the bridge should not ask
  // for a page the venue will silently truncate.
  maxHistoryLimit: 1000,
  // `endTime` is INCLUSIVE — the boundary bar comes back unless nudged, and a
  // page that filters to nothing latches `exhausted` for the session.
  historyPageParams: (endTs) => ({ until: pageEndMs(endTs) }),
  livenessTimeoutMs: 120_000,
  placeBracket: placeOco,
  orderStands: binanceOrderStands,
  applyUrls: (exchange, country) => {
    const us = country.toUpperCase() === 'US'
    const restHost = us ? 'https://api.binance.us' : 'https://api.binance.com'
    // 443 on `.com`, 9443 on `.us` — see the header. Not symmetric because the
    // hosts are not: `stream.binance.us` has nothing listening on 443.
    const wsHost = us
      ? 'wss://stream.binance.us:9443/ws'
      : 'wss://stream.binance.com/ws'
    const api = exchange.urls['api'] as Record<string, unknown>
    api['public'] = `${restHost}/api/v3`
    api['private'] = `${restHost}/api/v3`
    api['v1'] = `${restHost}/api/v1`
    api['sapi'] = `${restHost}/sapi/v1`
    const ws = api['ws'] as Record<string, unknown>
    ws['spot'] = wsHost
    ws['margin'] = wsHost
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
      info: { orderTypes: SPOT_ORDER_TYPES },
    }
  },
}

/**
 * A stop loss and a take profit as a one-cancels-the-other pair.
 *
 * Spot sets the coins aside for the first exit, so a second one on the same
 * coins is refused for want of a balance. ccxt has the address and no method.
 *
 * The target is a LIMIT_MAKER and not a TAKE_PROFIT because an account may
 * have five waiting orders per pair (MAX_NUM_ALGO_ORDERS), and only a
 * LIMIT_MAKER does not count: three targets with their stops would be six.
 */
async function placeOco(
  exchange: CcxtExchangeLike,
  { symbol, amount, stopPrice, targetPrice, params }: CcxtBracket,
): Promise<Record<string, unknown>> {
  const { clientOrderId, ...rest } = params
  // Both legs need an id as well. Binance allows 36 characters.
  const leg = String(clientOrderId ?? newClientOrderId()).slice(0, 34)
  const binance = exchange as CcxtExchangeLike &
    CcxtRounding & {
      privatePostOrderListOco: (
        request: Record<string, unknown>,
      ) => Promise<Record<string, unknown>>
    }
  const response = await binance.privatePostOrderListOco({
    symbol: binance.market(symbol)['id'],
    side: 'SELL',
    quantity: binance.amountToPrecision(symbol, amount),
    aboveType: 'LIMIT_MAKER',
    abovePrice: binance.priceToPrecision(symbol, targetPrice),
    belowType: 'STOP_LOSS',
    belowStopPrice: binance.priceToPrecision(symbol, stopPrice),
    listClientOrderId: leg,
    aboveClientOrderId: `${leg}-t`,
    belowClientOrderId: `${leg}-s`,
    // The shortest answer does not say which of the two orders is the stop.
    newOrderRespType: 'RESULT',
    ...rest,
  })
  // Two orders come back. The stop is the one to go by, and cancelling either
  // takes both.
  const reports = Array.isArray(response['orderReports'])
    ? (response['orderReports'] as Array<Record<string, unknown>>)
    : []
  const stop = reports.find((order) => order['type'] === 'STOP_LOSS')
  return { id: stop?.['orderId'] }
}

export function createBinanceMarketConnectorPlugin(
  manifest: PluginManifest,
): PluginInstance {
  return createCcxtConnectorPlugin(binanceCcxtVenue, manifest)
}
