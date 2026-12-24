// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One token, or one offer, as a row: a picture, what it is, what it costs.
 *
 * Every list on a collection's board is this row, so a token reads the same
 * whether it is for sale, was sold or is yours, and opens the same page.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import type { NftChain, NftMarketplace } from '@pairlens/shared/nft-types'

import {
  NftThumbnail,
  nftMarketplaceLabelKey,
} from '@/components/nft/nft-pane-primitives'
import { useNftItems } from '@/hooks/use-nft-market'
import { useNftSelect } from '@/lib/nft/navigate'

/** How much of what is for sale one read brings. The board's lists, the shelf
 *  on a token's page and the pictures in the ladder all share it. */
export const NFT_LISTED_READ = 50

/** What is for sale, cheapest first, only what really has a price. */
export function useNftForSale(chain: NftChain, contract: string) {
  const query = useNftItems(chain, contract, NFT_LISTED_READ, true, {
    listed: true,
  })
  const { items } = query
  const forSale = useMemo(
    () =>
      items
        .filter((row) => row.listPrice != null)
        .sort((a, b) => (a.listPrice ?? 0) - (b.listPrice ?? 0)),
    [items],
  )
  return { ...query, items: forSale }
}

/** The pictures of what is for sale. A listing names its token and does not
 *  carry one. */
export function useNftPictures(chain: NftChain, contract: string) {
  const { items } = useNftForSale(chain, contract)
  return useMemo(
    () => new Map(items.map((item) => [item.tokenId, item.imageUrl])),
    [items],
  )
}

/** The one marketplace every row is on, or null when they differ. Said once
 *  under a list instead of on each row of it. */
export function soleVenue(
  rows: ReadonlyArray<{ marketplace: NftMarketplace }>,
): NftMarketplace | null {
  const first = rows[0]?.marketplace
  return first && rows.every((row) => row.marketplace === first) ? first : null
}

export function useVenueNote(venue: NftMarketplace | null): string | null {
  const { t } = useTranslation()
  return venue
    ? t('nft.allOn', { venue: t(nftMarketplaceLabelKey(venue)) })
    : null
}

const ROW =
  'flex h-[46px] w-full items-center gap-2.5 rounded-chip px-1 text-left'

export function NftTokenRow({
  chain,
  contract,
  tokenId,
  imageUrl,
  title,
  detail,
  middle,
  value,
  sub,
  hint,
}: {
  chain: NftChain
  contract: string
  tokenId: string
  imageUrl?: string
  title: React.ReactNode
  detail?: React.ReactNode
  /** Only where there is a column to spare. */
  middle?: React.ReactNode
  value: React.ReactNode
  sub?: React.ReactNode
  hint?: string
}) {
  const select = useNftSelect()
  return (
    <button
      className={cn(
        ROW,
        'cursor-pointer outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
      )}
      onClick={() => select({ chain, contract, tokenId })}
      title={hint}
      type="button"
    >
      <NftThumbnail className="size-[34px]" imageUrl={imageUrl} />
      <Words detail={detail} title={title} />
      {middle && (
        <span className="hidden shrink-0 font-mono text-xs text-muted-foreground @min-[480px]/pane:block">
          {middle}
        </span>
      )}
      <Worth sub={sub} value={value} />
    </button>
  )
}

/** The same row for something that is not a token: an offer for any of them. */
export function NftPlainRow({
  title,
  detail,
  value,
  sub,
}: {
  title: React.ReactNode
  detail?: React.ReactNode
  value: React.ReactNode
  sub?: React.ReactNode
}) {
  return (
    <div className={ROW}>
      <Words detail={detail} title={title} />
      <Worth sub={sub} value={value} />
    </div>
  )
}

function Words({
  title,
  detail,
}: {
  title: React.ReactNode
  detail?: React.ReactNode
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[13px] leading-tight font-medium">
        {title}
      </span>
      {detail && (
        <span className="mt-0.5 block truncate text-xs leading-tight text-muted-foreground">
          {detail}
        </span>
      )}
    </span>
  )
}

function Worth({
  value,
  sub,
}: {
  value: React.ReactNode
  sub?: React.ReactNode
}) {
  return (
    <span className="max-w-[60%] min-w-[72px] shrink-0 text-right font-mono text-xs leading-tight tabular-nums">
      <span className="block truncate font-medium">{value}</span>
      {sub && (
        <span className="mt-0.5 block truncate text-muted-foreground">
          {sub}
        </span>
      )}
    </span>
  )
}
