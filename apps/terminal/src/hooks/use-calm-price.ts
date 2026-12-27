// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react'

import type { TickerUpdate } from '@pairlens/market-engine/types'
import { useMarketData } from '@/lib/market-data-provider'
import { normalizePairKey } from '@/lib/pairs'

/**
 * The live price, once a second at most.
 *
 * For a panel that works something out from the price and would otherwise do
 * it again on every trade. Shares the ticker stream everybody else has open.
 */
export function useCalmPrice(
  market: string,
  pairKey: string,
  every = 1000,
): number | null {
  const { subscribeTicker, status, streamVersion } = useMarketData()
  const pair = useMemo(() => normalizePairKey(pairKey), [pairKey])
  const latest = useRef<number | null>(null)
  const [seen, setSeen] = useState<{ of: string; price: number } | null>(null)
  const of = `${market} ${pair}`

  useEffect(() => {
    latest.current = null
    if (status !== 'connected' || pair === '') return
    let quiet = false
    const publish = () => {
      const price = latest.current
      if (price === null) return
      setSeen((was) =>
        was?.of === of && was.price === price ? was : { of, price },
      )
    }
    const stop = subscribeTicker(market, pair, (data) => {
      const last = (data as TickerUpdate).ticker?.last
      if (!(typeof last === 'number' && last > 0)) return
      latest.current = last
      // The first one is shown at once; the rest wait for the beat.
      if (quiet) return
      quiet = true
      publish()
    })
    const timer = setInterval(publish, every)
    return () => {
      stop()
      clearInterval(timer)
    }
  }, [every, market, of, pair, status, streamVersion, subscribeTicker])

  // Another pair's price is worse than none.
  return seen?.of === of ? seen.price : null
}
