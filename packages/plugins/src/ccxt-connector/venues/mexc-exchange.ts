// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * MEXC's two ccxt-side hazards, fixed by subclassing.
 *
 * The whole spot socket is binary Protobuf. ccxt decodes it by itself since
 * 4.5.99. Before that it loaded `protobufjs` behind the first subscribe, which
 * is why every `watch*` here used to wait for a decoder.
 *
 * 1. **The spot ticker is top-of-book only.** ccxt subscribes `watchTicker` to
 *    `aggre.bookTicker`, so `last`, `high`, `low`, `volume` and `percentage` all
 *    come back 0 — a chart header pinned at zero. The 24 h channel
 *    (`public.miniTicker.v3.api.pb`, what the native uses) is subscribable but
 *    its protobuf frames have no branch in ccxt's `handleProtobufMessage`, so
 *    they decode and vanish. Both halves are fixed below.
 *
 * 2. **`fetchMarkets` always fetches swap too.** Unlike okx/binance/bybit,
 *    MEXC's `fetchMarkets` ignores `options.fetchMarkets.types` and
 *    unconditionally awaits `fetchSpotMarkets` *and* `fetchSwapMarkets`
 *    (measured: 3 205 markets instead of 2 119). Pairlens is spot-only and the
 *    markets cache drops every non-spot row anyway, so the contract call is pure
 *    cost on every cold load.
 *
 * The overrides are class FIELDS holding arrow functions rather than methods:
 * `CcxtExchangeLike` models ccxt's surface as properties, and TypeScript refuses
 * to let a method override a base member typed as a property.
 */

import type { CcxtExchangeCtor, CcxtExchangeLike } from '../types'

const MINI_TICKER_CHANNEL_ID = 'public.miniTicker.v3.api.pb'

/**
 * `UTC+0` matches the native connector's channel exactly.
 *
 * The zone is not cosmetic: the frame's `rate` is the change since that zone's
 * midnight, NOT a rolling 24 h (measured 00:37 UTC — `rate` -0.49 % against a
 * rolling -1.56 % on the same pair at KuCoin and Gate, while `high`/`low` in the
 * same frame ARE the rolling figures). The native has always reported the zoned
 * number, so the bridge does too rather than quietly changing what the Multi-
 * Price pane shows for MEXC.
 */
function miniTickerChannel(marketId: string): string {
  return `spot@${MINI_TICKER_CHANNEL_ID}@${marketId}@UTC+0`
}

/**
 * A decoded `publicMiniTicker` → the ccxt unified ticker fields the bridge's
 * parser reads. Exported for the unit test; the units are the whole point.
 *
 * - `price` is the last trade, `quantity` the 24 h BASE volume and `volume` the
 *   quote volume — MEXC's naming is the other way round from ccxt's.
 * - `rate` is a FRACTION (-0.0049), and the app's contract is a percent.
 * - `bid`/`ask` are absent from this channel; leaving them undefined makes the
 *   bridge emit 0, which the validator reads as "not provided". The native
 *   emits 0 here too.
 */
export function parseMexcMiniTicker(
  raw: Record<string, unknown>,
  symbol: string,
  sendTime: number,
): Record<string, unknown> {
  const timestamp =
    Number.isFinite(sendTime) && sendTime > 0 ? sendTime : undefined
  const rate = Number(raw['rate'])
  return {
    symbol,
    timestamp,
    last: raw['price'],
    close: raw['price'],
    high: raw['high'],
    low: raw['low'],
    baseVolume: raw['quantity'],
    quoteVolume: raw['volume'],
    percentage: Number.isFinite(rate) ? rate * 100 : undefined,
    info: raw,
  }
}

/** The extra ccxt surface these overrides reach for. */
type MexcBase = CcxtExchangeLike & {
  tickers?: Record<string, unknown>
  safeMarket: (marketId?: string) => Record<string, unknown>
  safeTicker: (
    ticker: Record<string, unknown>,
    market?: Record<string, unknown>,
  ) => Record<string, unknown>
  watchSpotPublic: (
    channel: string,
    messageHash: string,
    params?: Record<string, unknown>,
  ) => Promise<Record<string, unknown>>
  sendSpotUnsubscription: (
    channels: Array<string>,
    messageHashes: Array<string>,
    params: Record<string, unknown>,
  ) => Promise<void>
  handleProtobufMessage: (client: unknown, message: unknown) => boolean
  fetchSwapMarkets: (params?: Record<string, unknown>) => Promise<unknown>
}

type MexcBaseCtor = new (config: Record<string, unknown>) => MexcBase

export function withMexcQuirks(Base: CcxtExchangeCtor): CcxtExchangeCtor {
  class MexcBridge extends (Base as MexcBaseCtor) {
    /** Spot only — see the header. */
    override fetchSwapMarkets = async (): Promise<unknown> => []

    /**
     * ccxt's spot `watchTicker` subscribes to `aggre.bookTicker`, which carries
     * ONLY the top of book — every other field of the unified ticker comes back
     * 0 (measured: `last=0 high=0 low=0 volume=0 change=0`, bid/ask live). The
     * terminal's price readout reads `last`, so that is a chart header pinned
     * at zero.
     */
    override watchTicker = async (
      symbol: string,
      params: Record<string, unknown> = {},
    ): ReturnType<CcxtExchangeLike['watchTicker']> => {
      const market = await this.#spotMarket(symbol)
      if (!market) return await super.watchTicker(symbol, params)
      return await this.watchSpotPublic(
        miniTickerChannel(market['id'] as string),
        `ticker:${market['symbol'] as string}`,
        params,
      )
    }

    override unWatchTicker = async (
      symbol: string,
      params: Record<string, unknown> = {},
    ): Promise<unknown> => {
      const market = await this.#spotMarket(symbol)
      if (!market) return await super.unWatchTicker?.(symbol)
      // The channel has to match the one we subscribed with, or the venue is
      // asked to drop a topic nobody opened.
      await this.sendSpotUnsubscription(
        [miniTickerChannel(market['id'] as string)],
        [`unsubscribe:ticker:${market['symbol'] as string}`],
        params,
      )
      return undefined
    }

    /**
     * The 24 h ticker channel is subscribable but its protobuf frames have no
     * branch in ccxt's dispatcher, so they decode and vanish (verified: the
     * watch never resolves). Route them; leave every other channel to ccxt.
     */
    override handleProtobufMessage = (
      client: unknown,
      message: unknown,
    ): boolean => {
      const frame = (message ?? {}) as Record<string, unknown>
      const channel = String(frame['channel'] ?? '')
      if (channel.split('@')[1] === MINI_TICKER_CHANNEL_ID) {
        this.#resolveMiniTicker(client, frame)
        return true
      }
      return super.handleProtobufMessage(client, message)
    }

    #resolveMiniTicker(client: unknown, frame: Record<string, unknown>): void {
      const raw = frame['publicMiniTicker']
      if (!raw || typeof raw !== 'object') return
      const market = this.safeMarket(String(frame['symbol'] ?? ''))
      const symbol = market['symbol']
      if (typeof symbol !== 'string') return
      const ticker = this.safeTicker(
        parseMexcMiniTicker(
          raw as Record<string, unknown>,
          symbol,
          Number(frame['sendTime'] ?? 0),
        ),
        market,
      )
      if (this.tickers) this.tickers[symbol] = ticker
      ;(client as { resolve: (value: unknown, hash: string) => void }).resolve(
        ticker,
        `ticker:${symbol}`,
      )
    }

    /** The spot market for `symbol`, or null when it is not a spot market. */
    async #spotMarket(symbol: string): Promise<Record<string, unknown> | null> {
      if (this.markets === undefined) await this.loadMarkets()
      const market = this.market(symbol)
      return market['spot'] === true ? market : null
    }
  }

  return MexcBridge
}
