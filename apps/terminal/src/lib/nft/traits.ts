// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What one token has, with how many others have it too.
 */
import type { NftItem, NftTraitFloor } from '@pairlens/shared/nft-types'

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * The token's traits, rarest first, each with its count from the collection's
 * own table. A trait the table does not know keeps a count of 0 and goes last:
 * unknown is not the same as unique.
 */
export function traitRows(
  item: Pick<NftItem, 'traits'> | null,
  collection: ReadonlyArray<NftTraitFloor>,
): Array<NftTraitFloor> {
  return (item?.traits ?? [])
    .map(
      (trait) =>
        collection.find(
          (row) => same(row.key, trait.key) && same(row.value, trait.value),
        ) ?? { ...trait, count: 0 },
    )
    .sort((a, b) => (a.count || Infinity) - (b.count || Infinity))
}
