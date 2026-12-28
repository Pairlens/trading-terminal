// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { priceText } from '../price-text'
import { firstAnswer, untilStopped } from '../read-stream'
import type { PluginManager } from '@pairlens/plugin-system/manager'
import type {
  TickerSnapshot,
  TickerUpdate,
} from '@pairlens/market-engine/types'

type Where = { market: string; pair: string }

/** What a price reads as. Null is "the exchange does not say", never zero. */
export type Quote = Where & {
  last: number
  bid: number | null
  ask: number | null
  high24h: number | null
  low24h: number | null
  volume24h: number | null
  /** Percent. */
  change24h: number | null
  ts: number
}

/** Connectors fill a gap with 0, and no price is 0 for real. */
const orNull = (value: number) => (value > 0 ? value : null)

export function toQuote(where: Where, t: TickerSnapshot): Quote {
  // A day without trades or without a move is a 0 that says something, and it
  // comes with a high and a low.
  const hasDay = t.high24h > 0 || t.low24h > 0
  return {
    market: where.market,
    pair: where.pair,
    last: t.last,
    bid: orNull(t.bid),
    ask: orNull(t.ask),
    high24h: orNull(t.high24h),
    low24h: orNull(t.low24h),
    volume24h: hasDay ? t.volume24h : orNull(t.volume24h),
    change24h: hasDay || t.change24h !== 0 ? t.change24h : null,
    ts: t.ts,
  }
}

/**
 * The newer frame, with what it leaves out taken from the one before: several
 * exchanges send the price first and the day after it.
 */
export function addQuote(before: Quote | null, now: Quote): Quote {
  if (before === null) return now
  return {
    ...now,
    bid: now.bid ?? before.bid,
    ask: now.ask ?? before.ask,
    high24h: now.high24h ?? before.high24h,
    low24h: now.low24h ?? before.low24h,
    volume24h: now.volume24h ?? before.volume24h,
    change24h: now.change24h ?? before.change24h,
  }
}

const isWhole = (quote: Quote) =>
  Object.values(quote).every((value) => value !== null)

function readFrame(where: Where, data: unknown): Quote | null {
  const ticker = (data as Partial<TickerUpdate> | null)?.ticker
  return ticker && ticker.last > 0 ? toQuote(where, ticker) : null
}

const listen =
  (manager: PluginManager, { market, pair }: Where) =>
  (tell: (data: unknown) => void) =>
    manager.subscribe('market-data:ticker', { pair }, tell, { market, pair })

export function ticker(manager: PluginManager, where: Where): Promise<Quote> {
  return firstAnswer<Quote>(listen(manager, where), {
    what: `price for ${where.pair} on ${where.market}`,
    add: (soFar, frame) => {
      const quote = readFrame(where, frame)
      return quote === null ? soFar : addQuote(soFar, quote)
    },
    complete: isWhole,
  })
}

/** Every change until Ctrl+C: one line that moves, or one JSON a line. */
export async function watchTicker(
  manager: PluginManager,
  where: Where,
): Promise<never> {
  // The first one alone, so that a wrong pair ends here and does not wait.
  let quote = await ticker(manager, where)
  const show = () => {
    if (process.stdout.isTTY !== true) {
      console.log(JSON.stringify(quote))
      return
    }
    const of = (price: number | null) =>
      price === null ? 'n/a' : priceText(price)
    const day =
      quote.change24h === null
        ? 'n/a'
        : `${quote.change24h >= 0 ? '+' : ''}${quote.change24h.toFixed(2)}%`
    process.stdout.write(
      `\r\x1b[K${where.pair} ${of(quote.last)} | bid ${of(quote.bid)} ask ${of(quote.ask)} | 24h ${day}`,
    )
  }
  show()
  return untilStopped(() =>
    listen(
      manager,
      where,
    )((frame) => {
      const next = readFrame(where, frame)
      if (next === null) return
      quote = addQuote(quote, next)
      show()
    }),
  )
}
