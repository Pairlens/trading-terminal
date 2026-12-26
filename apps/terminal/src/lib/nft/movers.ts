// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Which floors rose and fell, and which of them a short list shows. */
import type { NftCollectionSummary } from '@pairlens/shared/nft-types'

import { nftDirection } from '@/lib/nft/format'

export type FloorMovers = {
  gainers: Array<NftCollectionSummary>
  losers: Array<NftCollectionSummary>
}

/** Biggest rise first, then biggest fall first. A floor that held is neither. */
export function floorMovers(
  rows: ReadonlyArray<NftCollectionSummary>,
): FloorMovers {
  const move = (row: NftCollectionSummary) => row.floorChange24h ?? 0
  return {
    gainers: rows
      .filter((row) => nftDirection(move(row)) > 0)
      .sort((a, b) => move(b) - move(a)),
    losers: rows
      .filter((row) => nftDirection(move(row)) < 0)
      .sort((a, b) => move(a) - move(b)),
  }
}

/**
 * The top of both lists, in `rows` rows.
 *
 * Half each, and a side with less to show leaves its places to the other. One
 * row is kept back for the button that brings the rest. Never fewer than one of
 * each: a list of rises alone reads as a day when nothing fell.
 */
export function bothSides(
  { gainers, losers }: FloorMovers,
  rows: number,
): FloorMovers {
  if (gainers.length + losers.length <= rows) return { gainers, losers }
  const room = Math.max(2, rows - 1)
  const up = Math.min(
    gainers.length,
    Math.max(Math.ceil(room / 2), room - losers.length),
  )
  return {
    gainers: gainers.slice(0, up),
    losers: losers.slice(0, room - up),
  }
}
