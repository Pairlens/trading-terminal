// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The price of one bitcoin at every exchange at once, one connection each.
import { useEffect, useState } from 'react'
import { EXCHANGES } from './exchanges'
import { FILES } from './files'
import type { Told } from './useBook'
import type {
  Exchange,
  ExchangeError,
} from '@pairlens/fast-exchange-connectors'

export interface Quote {
  price: number | null
  told: Told | null
}

/** Those where bitcoin is a coin and not a question. */
export const WITH_BITCOIN = EXCHANGES.filter(({ quote }) => quote)

/** Where the same bitcoin costs the most and the least right now. Only those
 * that sell it for the same money can be compared. */
export function apart(
  quotes: Readonly<Record<string, Quote>>,
): { dearest: string; cheapest: string; by: number } | null {
  const there = WITH_BITCOIN.flatMap(({ id, name, quote }) => {
    const price = quotes[id]?.price
    return quote === 'USDT' && price ? [{ name, price }] : []
  }).toSorted((a, b) => b.price - a.price)
  if (there.length < 3) return null
  const [dearest] = there
  const cheapest = there[there.length - 1]
  return {
    dearest: dearest.name,
    cheapest: cheapest.name,
    by: dearest.price - cheapest.price,
  }
}

export function useEverywhere(running: boolean): Record<string, Quote> {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({})
  useEffect(() => {
    if (!running) return
    let over = false
    const open: Array<Exchange> = []
    const latest: Record<string, Quote> = {}
    let changed = false
    const draw = setInterval(() => {
      if (changed) setQuotes({ ...latest })
      changed = false
    }, 250)
    const put = (id: string, quote: Quote) => {
      latest[id] = quote
      changed = true
    }
    const refuse = (id: string, error: unknown) => {
      const { kind, message } = error as ExchangeError
      put(id, { price: null, told: { kind: kind ?? null, says: message } })
    }

    const start = async (id: string, quote: 'USDT' | 'USDC') => {
      const [{ createExchange }, file] = await Promise.all([
        import('@pairlens/fast-exchange-connectors'),
        FILES[id](),
      ])
      if (over) return
      const exchange = createExchange(file)
      open.push(exchange)
      exchange.watchTicker(
        { base: 'BTC', quote },
        ({ last }) => put(id, { price: last, told: null }),
        (state) => {
          if (state.is === 'refused') refuse(id, state.error)
          if (state.is === 'waiting' && state.error && !latest[id]?.price)
            refuse(id, state.error)
        },
      )
    }
    for (const { id, quote } of WITH_BITCOIN)
      start(id, quote!).catch((error) => refuse(id, error))

    return () => {
      over = true
      clearInterval(draw)
      for (const exchange of open) exchange.close()
    }
  }, [running])
  return quotes
}
