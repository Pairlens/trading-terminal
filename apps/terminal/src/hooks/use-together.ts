// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The coins somebody has or watches, with a month of days each.
 *
 * What you own comes first: "are my eight coins eight bets" is a question
 * about money. Without an account it is asked about the open watchlist.
 */
import { useMemo, useSyncExternalStore } from 'react'

import { venueAccess } from '@pairlens/plugins/venue-access'
import { marketServesClass } from '@pairlens/shared/market-ref'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { DayClose } from '@/lib/market-read/correlation'
import type { CandleRequest } from '@/hooks/use-market-candles'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useBulkTickerQuotes } from '@/hooks/use-bulk-ticker-quotes'
import { useMarketCandleSets } from '@/hooks/use-market-candles'
import { pricingVenue } from '@/hooks/use-portfolio-value'
import { tokenTicker } from '@/lib/dex/token-label'
import { useMarketData } from '@/lib/market-data-provider'
import { useMarketRefOrNull } from '@/lib/market-ref/use-market-ref'
import { splitPairAssets } from '@/lib/pairs'
import { useCountrySetting } from '@/lib/region-settings'
import { priceUsdFor } from '@/lib/risk/position-size'
import {
  getBalances,
  ownedBalances,
  subscribeBalances,
} from '@/stores/balances-store'
import { lookupDisplayToken } from '@/stores/token-directory-store'
import {
  readWatchlistEntry,
  useWatchlistsStore,
} from '@/stores/watchlists-store'

/** More than this is a wall of numbers, and one more request each. */
const MOST = 8
/** 30 moves take 31 closes, and today's is still open. */
const BARS = 32
/** Less than this is what a trade left behind, not a position. */
const DUST_USD = 5
const NO_PRICES = new Map<string, number>()
const CASH = new Set(['EUR', 'GBP'])
/** Who most likely lists what the chosen exchange does not. */
const SECOND_ASKED = ['binance', 'gate', 'kucoin', 'okx', 'coinbase']

export type TogetherSource = 'holdings' | 'watchlist'

export type TogetherCoin = {
  /** What identifies it: the pair it is read from. */
  id: string
  base: string
  /** What people call it: BTC, or a token's ticker rather than its address. */
  name: string
  market: string
  cls: InstrumentClass
  closes: Array<DayClose>
}

type Wanted = Omit<TogetherCoin, 'closes' | 'name'>

const LEFT_OUT: ReadonlySet<InstrumentClass> = new Set(['prediction', 'nft'])

export function useTogether(asked: TogetherSource): {
  coins: Array<TogetherCoin>
  source: TogetherSource
  /** Both are there to choose from. */
  both: boolean
  listName: string
  state: 'loading' | 'ready'
} {
  const { availableMarkets, pluginsReady } = useMarketData()
  const { markets } = useAvailableMarkets()
  const country = useCountrySetting()
  const quotes = useBulkTickerQuotes()
  const balances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )
  const lists = useWatchlistsStore((s) => s.state)
  const resolve = useMarketRefOrNull()

  const held = useMemo((): Array<Wanted> => {
    const owned = ownedBalances(balances)
    const amounts = new Map<string, number>()
    for (const { currency, total } of owned) {
      if (CASH.has(currency) || priceUsdFor(currency, NO_PRICES) !== null) {
        continue
      }
      amounts.set(currency, (amounts.get(currency) ?? 0) + Number(total))
    }
    const market = pricingVenue(owned, availableMarkets)
    return [...amounts]
      .map(([base, amount]) => ({
        base,
        worth: amount * (quotes.get(`${base}-USDT`)?.price ?? 0),
      }))
      .filter(({ worth }) => worth >= DUST_USD)
      .sort((a, b) => b.worth - a.worth)
      .slice(0, MOST)
      .map(({ base }) => ({ id: `${base}-USDT`, base, market, cls: 'spot' }))
  }, [availableMarkets, balances, quotes])

  const list =
    lists.lists.find(({ id }) => id === lists.activeListId) ?? lists.lists.at(0)
  const watched = useMemo((): Array<Wanted> => {
    const seen = new Set<string>()
    return (list?.symbols ?? [])
      .map(readWatchlistEntry)
      .flatMap((entry) => {
        const { base } = splitPairAssets(entry.id)
        const ref = LEFT_OUT.has(entry.cls) ? null : resolve(entry)
        // BTC in dollars and BTC in euros are one coin.
        if (!ref || seen.has(base)) return []
        seen.add(base)
        return [{ id: ref.id, base, market: ref.market, cls: ref.cls }]
      })
      .slice(0, MOST)
  }, [list, resolve])

  const both = held.length > 1 && watched.length > 1
  const source: TogetherSource =
    held.length < 2 ? 'watchlist' : watched.length < 2 ? 'holdings' : asked
  const wanted = source === 'holdings' ? held : watched

  // Prices move every minute; the requests only change with the coins.
  const key = wanted.map(({ market, id }) => `${market} ${id}`).join(',')
  const requests = useMemo(
    () =>
      key === ''
        ? []
        : key.split(',').map((entry) => {
            const [market, pair] = entry.split(' ')
            return daily(market, pair)
          }),
    [key],
  )
  const sets = useMarketCandleSets(requests)

  // Not listed there: the next exchange that has it answers for the coin.
  const missing = sets
    .map((set, i) => (set.state === 'unavailable' ? i : -1))
    .filter((i) => i >= 0 && wanted[i]?.cls === 'spot')
    .join(',')
  const second = useMemo(() => {
    if (missing === '') return []
    return missing.split(',').flatMap((index) => {
      const { market, pair } = requests[Number(index)]
      const other = SECOND_ASKED.find((venue) =>
        markets.some(
          (option) =>
            option.value === venue &&
            venue !== market &&
            !option.desktopOnly &&
            marketServesClass(option.assetClasses, 'spot') &&
            venueAccess(venue, country).kind !== 'refused',
        ),
      )
      return other ? [{ index: Number(index), ...daily(other, pair) }] : []
    })
  }, [country, markets, missing, requests])
  const secondSets = useMarketCandleSets(second)

  return useMemo(() => {
    const coins = wanted.flatMap((coin, i): Array<TogetherCoin> => {
      const spare = second.findIndex(({ index }) => index === i)
      const candles =
        sets[i]?.state === 'ready'
          ? sets[i].candles
          : (secondSets[spare]?.candles ?? [])
      if (candles.length === 0) return []
      const token = lookupDisplayToken(coin.market, coin.base)
      const name = tokenTicker(coin.base, token).label
      return [{ ...coin, name, closes: candles }]
    })
    const loading =
      !pluginsReady ||
      [...sets, ...secondSets].some((set) => set.state === 'loading')
    return {
      coins,
      source,
      both,
      listName: list?.name ?? '',
      state: loading ? 'loading' : 'ready',
    }
  }, [both, list, pluginsReady, second, secondSets, sets, source, wanted])
}

const daily = (market: string, pair: string): CandleRequest => ({
  market,
  pair,
  timeframe: '1d',
  bars: BARS,
})
