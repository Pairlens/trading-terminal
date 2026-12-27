// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useMemo, useRef, useState } from 'react'

import { venueAccess } from '@pairlens/plugins/venue-access'
import type { TradesUpdate } from '@pairlens/market-engine/types'
import type { BigTrade } from '@/lib/market-read/big-trades'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  EMPTY_SNAPSHOTS,
  useBulkTickerSnapshots,
} from '@/hooks/use-bulk-ticker-quotes'
import { usePoolStats, usePoolTrades } from '@/hooks/use-pool-stats'
import { readContractSize } from '@/lib/futures/contract-size'
import { useMarketData } from '@/lib/market-data-provider'
import {
  BIG_TRADE_WINDOW_MS,
  BigTradeTape,
  sizeFor,
} from '@/lib/market-read/big-trades'
import { dollarsIn, pickTradeSources } from '@/lib/market-read/big-trade-venues'
import { isPerpPairKey, normalizePairKey, splitPairAssets } from '@/lib/pairs'
import { getCountrySetting } from '@/lib/region-settings'

/** How often what arrived is put on screen. */
const PUBLISH_MS = 500
/** With nothing new, how often old trades are let go. */
const TIDY_MS = 15_000
const DAY_MS = 86_400_000

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export type BigTrades = {
  /** Newest first, from every venue. */
  trades: Array<BigTrade>
  /** What counts as big: what was asked for, else what suits the pair. */
  atLeast: number
  /** When this was read, and since when it has been listening. */
  now: number
  since: number
  /** How far back a trade may be before it is let go. */
  windowMs: number
  venues: number
  state: 'loading' | 'ready' | 'unsupported'
}

/** Every big trade from now on, on the busiest exchanges at once. */
export function useExchangeBigTrades(
  market: string,
  pairKey: string,
  asked: number | null,
): BigTrades {
  const {
    subscribeTrades,
    hasCapability,
    pluginsReady,
    status,
    streamVersion,
  } = useMarketData()
  const { markets } = useAvailableMarkets()
  const snapshots = useBulkTickerSnapshots()
  const pair = useMemo(() => normalizePairKey(pairKey), [pairKey])
  const known = pluginsReady && snapshots !== EMPTY_SNAPSHOTS

  const sources = useMemo(() => {
    if (!known) return []
    const current = markets.find((option) => option.value === market)
    const country = getCountrySetting()
    const venues = markets
      .filter(
        (option) =>
          !option.desktopOnly &&
          !option.credentialedMarketData &&
          option.assetClasses.some((cls) =>
            current?.assetClasses.includes(cls),
          ) &&
          venueAccess(option.value, country).kind !== 'refused',
      )
      .map((option) => option.value)
    return pickTradeSources({ market, pair, venues, snapshots }).filter(
      (source) => hasCapability('market-data:trades', source.market),
    )
  }, [hasCapability, known, market, markets, pair, snapshots])

  // Without a rate the amounts stay in what the pair is priced in.
  const rate = useMemo(
    () => dollarsIn(splitPairAssets(pair).quote, snapshots) ?? 1,
    [pair, snapshots],
  )
  const latestRate = useRef(rate)
  latestRate.current = rate

  // The volumes move every minute. The streams only care who is asked for what.
  const sourcesKey = sources
    .map((source) => `${source.market} ${source.pair}`)
    .sort()
    .join(',')

  const tape = useRef(new BigTradeTape())
  const news = useRef(false)
  const [since, setSince] = useState(() => Date.now())
  const [read, setRead] = useState<Pick<BigTrades, 'trades' | 'now'>>(() => ({
    trades: [],
    now: Date.now(),
  }))

  useEffect(() => {
    tape.current = new BigTradeTape()
    setSince(Date.now())
    setRead({ trades: [], now: Date.now() })
  }, [market, pair])

  useEffect(() => {
    if (status !== 'connected' || sourcesKey === '') return
    let left = false
    const stops: Array<() => void> = []
    for (const entry of sourcesKey.split(',')) {
      const [venue, name] = entry.split(' ')
      // Perps are counted in contracts, and nobody can say what those are
      // worth until the venue has said how large one is. Listening is what
      // makes it say so, so that comes first.
      let contractSize = isPerpPairKey(name) ? null : 1
      const measure = async () => {
        for (
          let tries = 0;
          tries < 6 && !left && contractSize === null;
          tries++
        ) {
          contractSize = await readContractSize(venue, name)
          if (contractSize === null) await wait(2_000)
        }
      }
      stops.push(
        subscribeTrades(venue, name, (data) => {
          const { trades } = data as TradesUpdate
          if (!trades?.length || contractSize === null) return
          tape.current.add(venue, trades, {
            contractSize,
            rate: latestRate.current,
          })
          news.current = true
        }),
      )
      void measure()
    }
    return () => {
      left = true
      for (const stop of stops) stop()
    }
  }, [sourcesKey, status, streamVersion, subscribeTrades])

  const dayVolume = sources.reduce((sum, one) => sum + (one.dayVolume ?? 0), 0)
  const atLeast = asked ?? sizeFor(dayVolume * rate)

  useEffect(() => {
    let last = 0
    const publish = () => {
      const now = Date.now()
      if (!news.current && now - last < TIDY_MS) return
      news.current = false
      last = now
      setRead({ trades: tape.current.read(atLeast, now), now })
    }
    publish()
    const timer = setInterval(publish, PUBLISH_MS)
    return () => clearInterval(timer)
  }, [atLeast, market, pair])

  return {
    ...read,
    atLeast,
    since: Math.max(since, read.now - BIG_TRADE_WINDOW_MS),
    windowMs: BIG_TRADE_WINDOW_MS,
    venues: sources.length,
    state: !known ? 'loading' : sources.length > 0 ? 'ready' : 'unsupported',
  }
}

/**
 * The same for a token on a chain. A chain keeps what happened, so this one
 * starts with the whole day instead of with an empty list.
 */
export function useChainBigTrades(
  market: string,
  pairKey: string,
  asked: number | null,
): BigTrades {
  const { stats, isLoading: sizing } = usePoolStats(market, pairKey)
  const atLeast = asked ?? sizeFor(stats?.volume24hUsd)
  const { trades, isLoading, noPool } = usePoolTrades(market, pairKey, {
    enabled: !sizing,
    minVolumeUsd: atLeast,
  })
  return useMemo(() => {
    const now = Date.now()
    return {
      trades: trades.flatMap((trade): Array<BigTrade> =>
        trade.priceUsd === null || trade.amountUsd < atLeast
          ? []
          : [
              {
                id: trade.id,
                market,
                side: trade.side,
                price: trade.priceUsd,
                notional: trade.amountUsd,
                ts: trade.ts,
              },
            ],
      ),
      atLeast,
      now,
      since: now - DAY_MS,
      windowMs: DAY_MS,
      venues: 1,
      state: noPool
        ? 'unsupported'
        : sizing || (isLoading && trades.length === 0)
          ? 'loading'
          : 'ready',
    }
  }, [atLeast, isLoading, market, noPool, sizing, trades])
}
