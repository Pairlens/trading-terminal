// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What turns the price of a chart into a market cap, where somebody knows it.
 *
 * Three sources, one per kind of thing: the list of the biggest coins for spot
 * and perps, the token itself on a chain, and the company for a stock. All
 * three are reads the terminal makes anyway, under the same keys. Event
 * contracts and NFT collections have no supply to speak of.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import type { AssetClass } from '@pairlens/market-engine'
import type {
  LaunchpadListing,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'
import type { CapScale, SizeReading } from '@/lib/market-cap/cap-scale'
import { useCompanyOverview } from '@/hooks/use-equity-fundamentals'
import { equityTickerOf } from '@/hooks/use-equity-positions'
import { useLaunchpadToken } from '@/hooks/use-launchpad'
import { useSettled } from '@/hooks/use-settled'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { capScale, sizeOfCoin, steadyScale } from '@/lib/market-cap/cap-scale'
import { quoteSign } from '@/lib/pair-dossier-stats'
import { isDexPairKey, isNftPairKey, splitPairAssets } from '@/lib/pairs'

/**
 * How far the price of the source may be from the chart's. An address is one
 * token and nothing else, and it can triple between two reads. A ticker can be
 * two coins. A company with two kinds of shares is out by as little as a tenth.
 */
const WITHIN = { token: 50, coin: 3, company: 1.1 } as const

type Kind = keyof typeof WITHIN

function kindOf(pairKey: string, assetClass: AssetClass): Kind | null {
  if (assetClass === 'prediction' || isNftPairKey(pairKey)) return null
  if (isDexPairKey(pairKey)) return 'token'
  if (assetClass === 'stocks') return 'company'
  return assetClass === 'nft' || assetClass === 'dex' ? null : 'coin'
}

/** One the lists of launches have read already, so its size is there at once. */
function useTokenFromLists(address: string | null) {
  const client = useQueryClient()
  return useCallback((): LaunchpadToken | undefined => {
    const lists = client.getQueriesData<LaunchpadListing | null>({
      queryKey: ['launchpad'],
    })
    for (const [, list] of lists) {
      const token = list?.tokens.find((one) => one.address === address)
      if (token?.priceUsd && token.marketCapUsd) return token
    }
    return undefined
  }, [client, address])
}

export function useCapScale({
  market,
  pairKey,
  assetClass,
  chartPrice,
  wanted,
}: {
  market: string
  pairKey: string
  assetClass: AssetClass
  /** A recent price from the chart, not every tick of it. */
  chartPrice: number | null
  /** The chart is read in market cap, so nobody should have to wait. */
  wanted: boolean
}): CapScale | null {
  // Only to say whether the switch is there, so it stays out of the start.
  const settled = useSettled()
  const kind = kindOf(pairKey, assetClass)
  const asks = (one: Kind) => kind === one && (wanted || settled)
  const { base, quote } = splitPairAssets(pairKey, {
    equity: kind === 'company',
  })

  const coins = useTopCoinsSnapshot(asks('coin'))
  const address =
    kind === 'token' ? pairKey.slice(0, pairKey.lastIndexOf('-')) : null
  const { token } = useLaunchpadToken(address, market, {
    enabled: asks('token'),
    live: false,
    known: useTokenFromLists(address),
  })
  const { data: company } = useCompanyOverview(
    kind === 'company' ? equityTickerOf(pairKey) : '',
    asks('company'),
  )

  const { reading, units, sign } = useMemo((): {
    reading: SizeReading | null
    units: number
    sign: string | null
  } => {
    if (kind === 'token') {
      return {
        reading: token && {
          price: token.priceUsd,
          // Nobody knows what is locked or burned on some of them.
          marketCap: token.marketCapUsd ?? token.fdvUsd,
        },
        units: 1,
        // On a chain the candles are in dollars, whatever it is swapped for.
        sign: '$',
      }
    }
    const money = quoteSign(quote)
    if (kind === 'company') {
      const { marketCap, sharesOutstanding } = company?.fundamentals ?? {}
      return {
        reading: {
          marketCap,
          price:
            marketCap && sharesOutstanding
              ? marketCap / sharesOutstanding
              : null,
        },
        units: 1,
        sign: money,
      }
    }
    if (kind === 'coin') return { ...sizeOfCoin(base, coins), sign: money }
    return { reading: null, units: 1, sign: null }
  }, [kind, token, company, coins, base, quote])

  const found = useMemo(
    () =>
      kind &&
      capScale({ reading, chartPrice, units, sign, within: WITHIN[kind] }),
    [kind, reading, chartPrice, units, sign],
  )

  // Once it is known it stays known. The price it was checked against gets
  // older with every tick, and a coin that doubles is still the same coin.
  const key = `${market}:${pairKey}`
  const [kept, setKept] = useState<{ key: string; scale: CapScale | null }>({
    key,
    scale: null,
  })
  const inUse = kept.key === key ? kept.scale : null
  const scale = steadyScale(inUse, found)
  useEffect(() => {
    if (scale !== inUse) setKept({ key, scale })
  }, [key, scale, inUse])
  return scale
}
