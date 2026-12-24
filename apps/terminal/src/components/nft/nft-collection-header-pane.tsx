// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The board's identity line: what this collection is, and what it costs.
 *
 * A contract address is not a name, and the route carries nothing else, so a
 * cold link opens on `0xbd35…2cf8` until the first provider read lands. The
 * directory fixes that: whatever row sent the reader here pinned the name and
 * the artwork on the way out, and this header reads the pin first and lets the
 * live answer overwrite it. A header that blanks for two seconds on every open
 * is a header nobody trusts to be current.
 *
 * The floor is the one large number, because it is the only price on the board
 * that a buyer can act on without reading anything else. Everything after it is
 * a plain list of facts, in the order they change a decision: beside the floor
 * where the pane is wide, in two columns under it where it is not. Listed share sits in there deliberately: 2% listed is a
 * floor with conviction behind it, 30% listed is an exit queue, and the floor
 * alone cannot tell those apart.
 */
import { useTranslation } from 'react-i18next'
import { Gem } from 'lucide-react'

import { cn } from '@pairlens/ui'

import type { NftChain } from '@pairlens/shared/nft-types'
import { PaneEmpty } from '@/components/panes/pane-primitives'
import {
  NFT_NO_VALUE,
  NftChangeCell,
  NftErrorBanner,
  NftPaneFallback,
  NftThumbnail,
  NftVerified,
  nftChainLabelKey,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import { NftLoadingHeader } from '@/components/nft/nft-board-skeletons'
import { useNftPaneTarget } from '@/components/nft/nft-board-target'
import { useNftFloor } from '@/hooks/use-nft-floor'
import { useNftCollection } from '@/hooks/use-nft-market'
import { useNftDirectoryEntry } from '@/stores/nft-directory-store'
import {
  formatNftChange,
  formatNftCount,
  formatNftPrice,
  formatNftUsd,
  formatNftUsdFull,
  listedRatio,
  shortenAddress,
} from '@/lib/nft/format'

export function NftCollectionHeaderPane() {
  const { t } = useTranslation()
  const target = useNftPaneTarget()

  if (!target) {
    return (
      <PaneEmpty
        body={t('nftCollectionHeader.noPairBody')}
        icon={Gem}
        title={t('nftCollectionHeader.noPairTitle')}
      />
    )
  }

  return (
    <NftCollectionHeaderInner chain={target.chain} contract={target.contract} />
  )
}

function NftCollectionHeaderInner({
  chain,
  contract,
}: {
  chain: NftChain
  contract: string
}) {
  const { t } = useTranslation()
  const pinned = useNftDirectoryEntry(chain, contract)
  const { collection, ...status } = useNftCollection(chain, contract)
  const floor = useNftFloor(collection)

  // The pin counts as something to draw. A header with the right name and no
  // numbers yet is the honest intermediate state; an empty pane is not.
  const phase = nftPanePhase(status, Boolean(collection ?? pinned))

  if (phase === 'loading') {
    return <NftLoadingHeader label={t('nftCollectionHeader.loadingLabel')} />
  }

  if (phase !== 'ready') {
    return (
      <NftPaneFallback
        emptyBody={t('nftCollectionHeader.emptyBody')}
        emptyTitle={t('nftCollectionHeader.emptyTitle')}
        icon={Gem}
        phase={phase}
        status={status}
      />
    )
  }

  const name = collection?.name ?? pinned?.name ?? shortenAddress(contract)
  const imageUrl = collection?.imageUrl ?? pinned?.imageUrl
  const currency = collection?.priceCurrency ?? pinned?.priceCurrency
  const verified = collection?.verified ?? pinned?.verified ?? false
  const listed = listedRatio(collection?.listedCount, collection?.totalSupply)
  const change = collection?.floorChange24h ?? floor.today
  const changeText = formatNftChange(change)
  // A rate, like `listed` right above it: both are fractions, so both reach a
  // percentage the same way.
  const royalty =
    collection?.royaltyRate != null ? collection.royaltyRate * 100 : null

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto py-0.5">
      <div className="flex items-center gap-3">
        <NftThumbnail className="size-12 rounded-chip" imageUrl={imageUrl} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5" title={name}>
            <span className="truncate font-display text-[21px] leading-tight font-semibold tracking-[-0.035em]">
              {name}
            </span>
            {verified && <NftVerified className="size-4 shrink-0" />}
          </h2>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {t(nftChainLabelKey(chain))},{' '}
            <span className="font-mono" title={contract}>
              {shortenAddress(contract)}
            </span>
          </p>
        </div>
        <Floor
          change={change}
          changeText={changeText}
          className="hidden text-right @min-[520px]/pane:block"
          currency={currency}
          price={collection?.floorPrice}
          usd={collection?.floorPriceUsd}
        />
      </div>

      <Floor
        change={change}
        changeText={changeText}
        className="@min-[520px]/pane:hidden"
        currency={currency}
        price={collection?.floorPrice}
        usd={collection?.floorPriceUsd}
      />

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 @min-[520px]/pane:flex @min-[520px]/pane:flex-wrap @min-[520px]/pane:gap-x-7">
        <Stat label={t('nftCollectionHeader.topOffer')}>
          {formatNftPrice(collection?.topOffer, currency)}
        </Stat>
        <Stat label={t('nftCollectionHeader.volume24h')}>
          {formatNftPrice(collection?.volume24h, currency)}
        </Stat>
        <Stat label={t('nftCollectionHeader.marketCap')}>
          {collection?.marketCapUsd != null
            ? formatNftUsd(collection.marketCapUsd)
            : formatNftPrice(collection?.marketCap, currency)}
        </Stat>
        <Stat label={t('nftCollectionHeader.supply')}>
          {formatNftCount(collection?.totalSupply)}
        </Stat>
        <Stat label={t('nftCollectionHeader.holders')}>
          {formatNftCount(collection?.ownerCount)}
        </Stat>
        {/* Not every provider counts what is for sale, and a dash under
            "Listed" reads as nobody selling. */}
        {listed !== null && (
          <Stat label={t('nftCollectionHeader.listed')}>
            {t('nftCollectionHeader.listedValue', {
              percent: (listed * 100).toFixed(1),
              listed: formatNftCount(collection?.listedCount),
            })}
          </Stat>
        )}
        <Stat label={t('nftCollectionHeader.royalty')}>
          {royalty === null ? NFT_NO_VALUE : `${royalty.toFixed(2)}%`}
        </Stat>
      </dl>

      <NftErrorBanner phase={phase} status={status} />
    </div>
  )
}

/** What the cheapest one costs, and how far that moved in a day. */
function Floor({
  price,
  currency,
  usd,
  change,
  changeText,
  className,
}: {
  price?: number
  currency?: string
  usd?: number
  change?: number
  changeText: string | null
  className?: string
}) {
  const { t } = useTranslation()
  return (
    <div className={cn('shrink-0', className)}>
      <p className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
        {formatNftPrice(price)}{' '}
        <span className="text-[17px] tracking-[-0.03em]">
          {t('nftCollections.floorIn', { currency: currency ?? '' })}
        </span>
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground tabular-nums">
        {formatNftUsdFull(usd)}
        {changeText !== null && (
          <>
            {', '}
            <NftChangeCell fraction={change} text={changeText} />{' '}
            {t('nftCollectionHeader.inADay')}
          </>
        )}
      </p>
    </div>
  )
}

function Stat({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate font-mono text-[13px] font-medium tabular-nums">
        {children}
      </dd>
    </div>
  )
}
