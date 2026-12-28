// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an order comes to in US dollars, for the limits on live orders.
 *
 * Never too low: a limit that an order slips under because its price could not
 * be read is no limit. So what cannot be worked out is refused, and where a
 * price is a guess it is the highest one the order can trade at.
 */
import {
  CCXT_FUTURES_VENUE_IDS,
  readCachedFuturesListings,
} from '@pairlens/plugins/ccxt-futures-connector/listings'
import { USD_PEGGED } from '@pairlens/shared/usd-pegged'
import { CliError } from './output'
import type { PluginManager } from '@pairlens/plugin-system/manager'
import type { Candle } from '@pairlens/shared/types'
import type { MarketFacts } from './connector'

export type OrderTerms = {
  pair: string
  side: 'buy' | 'sell'
  type: 'market' | 'limit'
  size: string
  price?: string
}

/**
 * The last price of a pair, off its newest candle, because that is the one
 * read every exchange answers over plain HTTP. Null when it has none.
 */
async function lastPrice(
  manager: PluginManager,
  market: string,
  pair: string,
): Promise<number | null> {
  // A pair nobody traded in the last minutes has no candle for them.
  for (const timeframe of ['1m', '1d']) {
    const candles = (await manager.execute(
      'market-data:history',
      { pair, timeframe, limit: 5 },
      { market, pair, timeframe },
    )) as Array<Candle> | null
    const close = candles?.at(-1)?.close
    if (close !== undefined && close > 0) return close
  }
  return null
}

/** Dollars for one unit of the money a pair is priced in, at this exchange. */
async function usdFor(
  manager: PluginManager,
  market: string,
  money: string,
): Promise<number | null> {
  if (USD_PEGGED.has(money)) return 1
  const dollars = ['USDT', 'USDC', 'USD']
  const asked = await Promise.all(
    dollars.flatMap((dollar) => [
      lastPrice(manager, market, `${money}-${dollar}`).catch(() => null),
      lastPrice(manager, market, `${dollar}-${money}`)
        .then((price) => (price === null ? null : 1 / price))
        .catch(() => null),
    ]),
  )
  return asked.find((price) => price !== null) ?? null
}

/** Coins in one contract. Read after a price, which loads the table. */
async function contractSize(
  market: string,
  pair: string,
): Promise<number | null> {
  const tables = await readCachedFuturesListings(
    CCXT_FUTURES_VENUE_IDS.filter(({ marketId }) => marketId === market),
  )
  const row = tables[0]?.listings.find(({ symbol }) => symbol === pair)
  return row?.contractSize ?? null
}

export async function orderWorthUsd(
  manager: PluginManager,
  { market, kind }: Pick<MarketFacts, 'market' | 'kind'>,
  order: OrderTerms,
): Promise<number> {
  const size = Number(order.size)
  const limit = order.type === 'limit' ? Number(order.price) : null
  const unknown = (what: string) =>
    new CliError(
      'error',
      `Cannot tell what this order is worth, because ${what}. Live orders have a limit in US dollars, so it was not sent.`,
    )

  // A contract pays one dollar at most, so nobody pays more for one.
  if (kind === 'predictions') {
    return size * (order.side === 'buy' && limit !== null ? limit : 1)
  }

  const pair = order.pair.toUpperCase().replaceAll('/', '-')
  const [, quote = 'USD', settle] = pair.split('-')
  // A buy never costs more than its limit price. Everything else trades at
  // whatever the market pays, and a sell limit far below it is a market sell.
  const last =
    order.side === 'buy' && limit !== null && kind !== 'futures'
      ? null
      : await lastPrice(manager, market, pair).catch(() => null)
  const isBuyLimit = order.side === 'buy' && limit !== null
  if (!isBuyLimit && last === null) {
    throw unknown(`${market} gave no price for ${pair}`)
  }
  const price = isBuyLimit ? limit : Math.max(limit ?? 0, last ?? 0)

  const coins = kind === 'futures' ? await contractSize(market, pair) : 1
  if (coins === null) {
    throw unknown(`${market} does not say how big a contract of ${pair} is`)
  }

  const money = settle ?? quote
  const dollars = await usdFor(manager, market, money)
  if (dollars === null)
    throw unknown(`${market} has no dollar price for ${money}`)
  return size * coins * price * dollars
}
