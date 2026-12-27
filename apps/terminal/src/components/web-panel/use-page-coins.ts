// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The instruments a page is talking about right now, each with its price and
 * the chart it opens. A word that no market lists is no instrument, and there
 * is no chip for it.
 */
import { useMemo, useRef } from 'react'
import { isSolanaAddress } from '@pairlens/shared/market-ref'
import type { InstrumentRef, MarketRef } from '@pairlens/shared/market-ref'

import type { PageReading } from '@/lib/web-panel/reading'
import type { Mention } from '@/lib/web-panel/coins'
import type { Subject } from '@/lib/web-panel/subject'
import { knownNames, mentionKey, mentionsIn } from '@/lib/web-panel/coins'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useMarketRefOrNull } from '@/lib/market-ref/use-market-ref'
import { useTokenDirectoryStore } from '@/stores/token-directory-store'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'

export type PageCoin = {
  key: string
  name: string
  /** What its logo is found by. */
  base: string
  assetClass: 'spot' | 'stocks' | 'dex' | 'memecoin'
  market?: string
  change24h: number | null
  ref: MarketRef
  /** It is what the chart shows. */
  now: boolean
}

/** The money a coin is most likely quoted in, best first. */
const QUOTES = ['USDT', 'USDC', 'USD', 'EUR', 'BTC']
const MOST = 14

export function usePageCoins(
  reading: PageReading | null,
  subject: Subject | null,
): Array<PageCoin> {
  const coins = useTopCoinsSnapshot()
  const quotes = useBulkTickerQuotes()
  const toRef = useMarketRefOrNull()
  const tokens = useTokenDirectoryStore((state) => state.entries)
  const known = useMemo(
    () =>
      knownNames([
        // What is on the chart, whatever the list of coins says.
        { symbol: subject?.ticker ?? '', name: subject?.name ?? '' },
        ...coins.values(),
      ]),
    [coins, subject],
  )

  const text = reading ? `${reading.title}\n${reading.text}` : ''
  const mentions = useMemo(() => mentionsIn(text, known), [text, known])

  // In the order they first came by. Sorting by count would shuffle the row
  // under the pointer with every post that scrolls in.
  const seen = useRef(new Map<string, number>())
  const where = useRef('')
  const place = reading ? new URL(reading.url).pathname : ''
  if (where.current !== place) {
    where.current = place
    seen.current = new Map()
  }
  for (const mention of mentions) {
    const key = mentionKey(mention)
    if (!seen.current.has(key)) seen.current.set(key, seen.current.size)
  }

  return useMemo(() => {
    const found: Array<PageCoin> = []
    const resolve = (mention: Mention): PageCoin | null => {
      if (mention.kind === 'contract') {
        const { address } = mention
        const token = Object.values(tokens).find(
          (entry) => entry.address.toLowerCase() === address.toLowerCase(),
        )
        const solana = isSolanaAddress(address)
        // An address that exists on five chains is not one instrument.
        if (!token && !solana) return null
        const cls = subject?.cls === 'memecoin' ? 'memecoin' : 'dex'
        const market = solana ? 'jupiter' : token?.chain
        const ref = toRef({ cls, market, id: `${address}-USDC` })
        if (!ref) return null
        return {
          key: address,
          name: token?.symbol ?? `${address.slice(0, 4)}…${address.slice(-4)}`,
          base: address,
          assetClass: cls,
          market: ref.market,
          change24h: null,
          ref,
          now: subject?.address?.toLowerCase() === address.toLowerCase(),
        }
      }
      const { ticker } = mention
      const now = subject?.ticker === ticker && !subject.address
      const stock = quotes.get(ticker)
      const quote = QUOTES.find((q) => quotes.has(`${ticker}-${q}`))
      // "$AAPL" next to a stock is the stock; next to a coin it may be both.
      const asStock =
        stock !== undefined &&
        (quote === undefined || subject?.cls === 'stocks')
      const inst: InstrumentRef | null = asStock
        ? { cls: 'stocks', id: ticker }
        : quote
          ? { cls: 'spot', id: `${ticker}-${quote}` }
          : null
      const ref = inst && toRef(inst)
      if (!ref) return null
      const price = asStock ? stock : quotes.get(`${ticker}-${quote}`)
      return {
        key: mentionKey(mention),
        name: ticker,
        base: ticker,
        assetClass: asStock ? 'stocks' : 'spot',
        change24h: price?.change24h ?? null,
        ref,
        now,
      }
    }
    for (const mention of mentions) {
      const coin = resolve(mention)
      if (coin) found.push(coin)
      if (found.length >= MOST) break
    }
    const order = seen.current
    return found.sort(
      (a, b) =>
        Number(b.now) - Number(a.now) ||
        (order.get(a.key) ?? 0) - (order.get(b.key) ?? 0),
    )
  }, [mentions, quotes, subject, toRef, tokens])
}
