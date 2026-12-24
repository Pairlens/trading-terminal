// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A collection's floor, read off its history: a value per day and two moves.
 *
 * OpenSea ranks collections without saying how far any floor moved, so the 24h
 * figure every NFT pane shows comes from here unless a provider sent its own.
 */
import { useMemo } from 'react'

import { isNftChain } from '@pairlens/shared/nft-types'
import type {
  NftCollectionSummary,
  NftPriceSeries,
  NftSeriesBasis,
} from '@pairlens/shared/nft-types'
import type { FloorDay } from '@/lib/nft/floor'

import {
  useNftCollection,
  useNftSeries,
  useNftSeriesList,
} from '@/hooks/use-nft-market'
import { floorByDay, moveOver, moveToday } from '@/lib/nft/floor'

export type NftFloor = {
  days: Array<FloorDay>
  /** Over 24 hours, as a fraction. */
  today?: number
  /** Over the whole history drawn, as a fraction. */
  quarter?: number
  basis?: NftSeriesBasis
  /**
   * What the cheapest one costs now. The ranking's own figure, or the end of
   * the history for the rows a provider ranks without one.
   */
  price?: number
}

function floorOf(
  row: NftCollectionSummary | null,
  series: NftPriceSeries | null,
): NftFloor {
  const now = Date.now()
  const days = floorByDay(series, now, row?.floorPrice)
  const today = moveToday(series, now, row?.floorPrice)
  const quarter = moveOver(days)
  const tracked = series?.basis === 'floor' ? days.at(-1)?.price : undefined
  const price = row?.floorPrice ?? tracked
  return {
    days,
    ...(price === undefined ? {} : { price }),
    ...(today === undefined ? {} : { today }),
    ...(quarter === undefined ? {} : { quarter }),
    ...(series ? { basis: series.basis } : {}),
  }
}

export function useNftFloor(
  row: NftCollectionSummary | null,
  enabled = true,
): NftFloor & { isLoading: boolean } {
  const { series, isLoading } = useNftSeries(row, undefined, enabled)
  const floor = useMemo(() => floorOf(row, series), [row, series])
  return { ...floor, isLoading: isLoading || !enabled }
}

/**
 * How far a collection's floor moved in a day, by its address alone. The price
 * header, the collection panel and the ranking all have to say the same move.
 */
export function useNftDayMove(
  chain: string,
  contract: string,
  enabled: boolean,
): number | null {
  const known = isNftChain(chain) ? chain : undefined
  const { collection } = useNftCollection(known, contract, enabled)
  const { today } = useNftFloor(collection, enabled)
  return collection?.floorChange24h ?? today ?? null
}

/**
 * The list with every floor and 24h move that can be known filled in.
 *
 * A row whose move the provider sent itself is left alone.
 */
export function useNftFloorMoves(rows: Array<NftCollectionSummary>): {
  rows: Array<NftCollectionSummary>
  isLoading: boolean
} {
  const missing = useMemo(
    () => rows.filter((row) => row.floorChange24h == null),
    [rows],
  )
  const answers = useNftSeriesList(missing)
  return useMemo(() => {
    const floors = new Map(
      missing.map((row, index) => [
        row.contract,
        floorOf(row, answers[index]?.series ?? null),
      ]),
    )
    return {
      rows: rows.map((row) => {
        const floor = floors.get(row.contract)
        if (!floor) return row
        return {
          ...row,
          ...(floor.price === undefined ? {} : { floorPrice: floor.price }),
          ...(floor.today === undefined ? {} : { floorChange24h: floor.today }),
        }
      }),
      isLoading: answers.some((answer) => answer.isLoading),
    }
  }, [rows, missing, answers])
}
