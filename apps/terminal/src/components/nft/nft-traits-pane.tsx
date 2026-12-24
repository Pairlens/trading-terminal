// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The alpha surface: a collection floor is a headline, a trait floor is the
 * market.
 *
 * On any collection past its first month the single floor number stops being
 * informative. What a token is worth is decided by what it carries, and the
 * spread between the cheapest Gold Fur and the cheapest anything is where the
 * actual pricing happens. This pane is that spread, laid out so it can be read
 * down a column rather than clicked through a filter panel.
 *
 * Grouped by trait key, and within a key sorted by floor, high to low. Rarity
 * is shown next to the floor on purpose: the pair is the whole point. A trait
 * on 0.4% of supply with a floor at the collection floor is a mispricing; a
 * trait on 18% of supply with a floor at three times it is a story the market
 * already believes.
 *
 * Listed count is the third column because a trait floor set by one listing is
 * a quote, not a market, and there is no way to tell those apart from the price.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Tags } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { NftChain, NftTraitFloor } from '@pairlens/shared/nft-types'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import { Shimmer } from '@/components/panes/pane-skeletons'
import { TrackBar } from '@/components/panes/figures'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import {
  NFT_NO_VALUE,
  NftErrorBanner,
  NftPaneFallback,
  NftThumbnail,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import { NftLoadingRows } from '@/components/nft/nft-board-skeletons'
import { useNftPaneTarget } from '@/components/nft/nft-board-target'
import {
  useNftCollection,
  useNftItems,
  useNftTraits,
} from '@/hooks/use-nft-market'
import { formatNftCount, formatNftPrice, formatTokenId } from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'

export function NftTraitsPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftTraits.noPairBody')}
        icon={Tags}
        title={t('nftTraits.noPairTitle')}
      />
    )
  }

  return <NftTraitsInner chain={target.chain} contract={target.contract} />
}

type TraitGroup = {
  key: string
  values: Array<NftTraitFloor>
}

function NftTraitsInner({
  chain,
  contract,
}: {
  chain: NftChain
  contract: string
}) {
  const { t } = useTranslation()
  const { traits, ...status } = useNftTraits(chain, contract)
  // A trait's floor carries no ticker, and one labelled ETH on a Solana
  // collection is wrong by two orders of magnitude. The collection read owns
  // the settlement currency, and shares its cache entry with the header pane.
  const { collection } = useNftCollection(chain, contract)
  const phase = nftPanePhase(status, traits.length > 0)
  const groups = useMemo(() => groupTraits(traits), [traits])
  const [picked, setPicked] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  if (phase === 'loading') {
    return (
      <NftLoadingRows
        cells={['w-24', 'w-20']}
        label={t('nftTraits.loadingLabel')}
        template="grid-cols-[1fr_auto]"
      />
    )
  }

  if (phase !== 'ready') {
    return (
      <NftPaneFallback
        emptyBody={t('nftTraits.emptyBody')}
        emptyTitle={t('nftTraits.emptyTitle')}
        icon={Tags}
        phase={phase}
        status={status}
      />
    )
  }

  const group = groups.find((entry) => entry.key === picked) ?? groups[0]
  const priced = traits.filter((trait) => trait.floorPrice != null).length

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('nftTraits.valueCount', { count: group.values.length })}
      </PaneHeaderMetric>

      <div className="mb-1.5 flex shrink-0 flex-wrap gap-0.5">
        {groups.map((entry) => (
          <button
            aria-pressed={entry === group}
            className={cn(PICK, entry === group && PICK_ON)}
            key={entry.key}
            onClick={() => setPicked(entry.key)}
            type="button"
          >
            {entry.key}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {group.values.map((trait) => {
          const id = `${trait.key}:${trait.value}`
          return (
            <TraitValue
              chain={chain}
              contract={contract}
              currency={collection?.priceCurrency}
              key={id}
              onToggle={() => setOpen(open === id ? null : id)}
              open={open === id}
              trait={trait}
            />
          )
        })}
      </div>

      <p className={cn('shrink-0 truncate pt-1.5', PANE_FOOTNOTE)}>
        {priced > 0
          ? t('nftTraits.footnote', { priced, total: traits.length })
          : t('nftTraits.pickOne')}
      </p>

      <NftErrorBanner phase={phase} status={status} />
    </div>
  )
}

/** One in thousands is not "0.0%". */
function shareText(share: number): string {
  return share > 0 && share < 0.001 ? '<0.1%' : `${(share * 100).toFixed(1)}%`
}

/** How many a pressed trait shows. Each one's price is a request of its own. */
const CHEAPEST = 3

/**
 * One value: how many have it, and once pressed, the cheapest ones that do.
 */
function TraitValue({
  chain,
  contract,
  trait,
  currency,
  open,
  onToggle,
}: {
  chain: NftChain
  contract: string
  trait: NftTraitFloor
  currency?: string
  open: boolean
  onToggle: () => void
}) {
  const { t } = useTranslation()
  const select = useNftSelect()
  const { items, isLoading } = useNftItems(chain, contract, CHEAPEST, open, {
    listed: true,
    trait: { key: trait.key, value: trait.value },
  })
  const forSale = items.filter((item) => item.listPrice != null)

  return (
    <div>
      <button
        aria-expanded={open}
        className="grid h-10 w-full cursor-pointer grid-cols-[minmax(0,1fr)_minmax(40px,0.5fr)_auto_16px] items-center gap-3 rounded-chip px-1 text-left outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        onClick={onToggle}
        type="button"
      >
        <span className="truncate text-[13px] font-medium" title={trait.value}>
          {trait.value}
        </span>
        <TrackBar
          className="h-1.5"
          fill="bg-asset-nft"
          percent={Math.max(1.2, (trait.rarity ?? 0) * 100)}
        />
        <span className="text-right font-mono text-xs leading-tight tabular-nums">
          <span className="block">
            {trait.floorPrice != null
              ? formatNftPrice(
                  trait.floorPrice,
                  trait.priceCurrency ?? currency,
                )
              : formatNftCount(trait.count)}
          </span>
          <span className="mt-0.5 block text-muted-foreground">
            {[
              trait.floorPrice != null && formatNftCount(trait.count),
              trait.rarity != null && shareText(trait.rarity),
              trait.listedCount != null &&
                t('nftListings.count', { count: trait.listedCount }),
            ]
              .filter(Boolean)
              .join(', ') || NFT_NO_VALUE}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            'size-4 text-muted-foreground transition-transform duration-200',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div className="mb-2 px-1 pt-1">
          <p className="text-xs text-muted-foreground">
            {isLoading || forSale.length > 0
              ? t('nftTraits.cheapest')
              : t('nftTraits.noneForSale')}
          </p>
          {(isLoading || forSale.length > 0) && (
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {isLoading
                ? Array.from({ length: CHEAPEST }, (_row, index) => (
                    <Shimmer
                      className="aspect-square w-full rounded-chip"
                      key={index}
                    />
                  ))
                : forSale.map((item) => (
                    <button
                      className="min-w-0 max-w-28 cursor-pointer rounded-chip text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                      key={item.tokenId}
                      onClick={() =>
                        select({ chain, contract, tokenId: item.tokenId })
                      }
                      type="button"
                    >
                      <NftThumbnail
                        className="aspect-square size-auto w-full rounded-chip"
                        imageUrl={item.imageUrl}
                      />
                      <span className="mt-1 block truncate text-xs font-medium">
                        {formatTokenId(item.tokenId)}
                      </span>
                      <span className="block truncate font-mono text-xs tabular-nums">
                        {formatNftPrice(item.listPrice, item.priceCurrency)}
                      </span>
                    </button>
                  ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * One group per trait key. Dearest value first where the provider prices them,
 * rarest first where it does not.
 *
 * Unpriced values sink to the bottom of their group rather than being dropped:
 * "this trait exists and nothing carrying it is listed" is a fact about the
 * market, and hiding it would make a group look smaller than the collection is.
 */
function groupTraits(traits: Array<NftTraitFloor>): Array<TraitGroup> {
  const byKey = new Map<string, Array<NftTraitFloor>>()
  for (const trait of traits) {
    const bucket = byKey.get(trait.key)
    if (bucket) bucket.push(trait)
    else byKey.set(trait.key, [trait])
  }

  return [...byKey.entries()]
    .map(([key, values]) => ({
      key,
      values: [...values].sort(
        (a, b) =>
          (b.floorPrice ?? -1) - (a.floorPrice ?? -1) || a.count - b.count,
      ),
    }))
    .sort((a, b) => a.key.localeCompare(b.key))
}
