// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One NFT, opened.
 *
 * Three questions, one column each: what does it look like (and what else is
 * for sale next to it), what is it (its price, how rare it is, what makes it
 * so), and how do I get it. The collection stays the instrument behind the
 * page: its tab, its star and its chart are one click back.
 *
 * Every trait shows the cheapest token that also has it, because that is the
 * question a trait raises: is this one dear for having it, or cheap?
 */
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronLeft, Gem, SearchX } from 'lucide-react'

import { cn } from '@pairlens/ui'
import type {
  NftChain,
  NftCollectionSummary,
  NftItem,
  NftTraitFloor,
} from '@pairlens/shared/nft-types'
import type { CSSProperties } from 'react'

import { PAGE_COLUMN, PAGE_RULE } from '@/components/chrome/page-chrome'
import {
  NftPaneFallback,
  NftThumbnail,
  nftChainLabelKey,
  nftPanePhase,
} from '@/components/nft/nft-pane-primitives'
import { useNftForSale } from '@/components/nft/nft-rows'
import { NftTicket } from '@/components/nft/nft-ticket-pane'
import { TrackBar } from '@/components/panes/figures'
import { Shimmer } from '@/components/panes/pane-skeletons'
import { useActiveWallet } from '@/lib/active-wallet-context'
import { useNftBoardWallet } from '@/components/nft/nft-board-target'
import {
  useNftCollection,
  useNftItem,
  useNftItems,
  useNftTraits,
} from '@/hooks/use-nft-market'
import { track } from '@/lib/analytics-events'
import {
  formatNftCount,
  formatNftPrice,
  formatNftUsdFull,
  formatTokenId,
  shortenAddress,
} from '@/lib/nft/format'
import { traitRows } from '@/lib/nft/traits'
import { useNftSelect } from '@/lib/nft/navigate'

/** The shelf under the picture: two rows of eight. */
const SHELF = 16
/** Traits that also look up the cheapest token with them. Each costs two
 *  requests out of a budget the whole board shares. */
const PRICED_TRAITS = 8

export function NftItemPage({
  chain,
  contract,
  tokenId,
}: {
  chain: NftChain
  contract: string
  tokenId: string
}) {
  const { t } = useTranslation()
  const select = useNftSelect()
  const { collection } = useNftCollection(chain, contract)
  const { item, ...status } = useNftItem(chain, contract, tokenId)
  const { items: forSale, isLoading: shelfLoading } = useNftForSale(
    chain,
    contract,
  )
  // The page can open from a picture on the shelf, and that record is already
  // here: show it while the token's own (owner, rarity, traits) is on its way.
  const known = item ?? forSale.find((row) => row.tokenId === tokenId) ?? null

  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    track('nft_item_opened', { chain })
  }, [chain])
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [tokenId])

  const open = (next: string) =>
    select({ chain, contract, tokenId: next, replace: true })
  const back = () => select({ chain, contract })

  const phase = nftPanePhase(status, Boolean(known))
  if (phase !== 'ready' && phase !== 'loading') {
    return (
      <Ground>
        <div className={cn(PAGE_COLUMN, 'flex-1')}>
          <BackLink chain={chain} collection={collection} onClick={back} />
          <div className="min-h-0 flex-1">
            <NftPaneFallback
              emptyBody={t('nftItem.missingBody')}
              emptyTitle={t('nftItem.missingTitle', {
                id: formatTokenId(tokenId),
              })}
              icon={SearchX}
              phase={phase}
              status={status}
            />
          </div>
        </div>
      </Ground>
    )
  }

  return (
    <Ground>
      <div
        className="grid h-full min-h-0 w-full grid-cols-1 content-start gap-2.5 overflow-y-auto @min-[780px]/item:grid-cols-[minmax(0,1fr)_304px] @min-[780px]/item:items-start @min-[1180px]/item:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)_326px] @min-[1180px]/item:grid-rows-[minmax(0,1fr)] @min-[1180px]/item:items-stretch @min-[1180px]/item:overflow-hidden"
        ref={scroller}
      >
        <div className="flex min-w-0 flex-col gap-2.5 @min-[1180px]/item:min-h-0">
          <Stage
            label={t('nftItem.pictureLabel', {
              name: known?.name ?? formatTokenId(tokenId),
            })}
            url={known?.imageUrl}
          />
          <Shelf
            collection={collection}
            items={forSale}
            loading={shelfLoading}
            onOpen={open}
            tokenId={tokenId}
          />
        </div>

        <section
          aria-label={known?.name ?? formatTokenId(tokenId)}
          className="flex min-w-0 flex-col rounded-board bg-card p-4 @min-[1180px]/item:min-h-0 @min-[780px]/item:col-start-1 @min-[1180px]/item:col-start-2 @min-[1180px]/item:overflow-y-auto"
        >
          <BackLink chain={chain} collection={collection} onClick={back} />
          <Facts
            chain={chain}
            collection={collection}
            contract={contract}
            forSale={forSale}
            item={known}
            loading={!item && status.isLoading}
            onOpen={open}
            tokenId={tokenId}
          />
        </section>

        <aside className="flex min-w-0 flex-col @min-[1180px]/item:min-h-0 gap-2.5 rounded-board bg-card p-3 @min-[780px]/item:sticky @min-[780px]/item:top-0 @min-[780px]/item:col-start-2 @min-[780px]/item:row-span-2 @min-[780px]/item:row-start-1 @min-[1180px]/item:static @min-[1180px]/item:col-start-3 @min-[1180px]/item:row-span-1 @min-[1180px]/item:overflow-y-auto">
          <h2 className="flex min-h-5 shrink-0 items-center justify-between text-[12.5px] leading-none font-medium">
            {t('panes.nftTicket')}
            <span className="font-normal text-muted-foreground">
              {t(nftChainLabelKey(chain))}
            </span>
          </h2>
          {known ? (
            <>
              <NftTicket
                chain={chain}
                contract={contract}
                key={tokenId}
                token={known}
              />
              <p className="shrink-0 text-xs leading-[1.4] text-muted-foreground">
                {known.listPrice != null && `${t('nftItem.offerAny')} `}
                <button
                  className="cursor-pointer font-semibold text-foreground underline-offset-2 outline-hidden hover:underline focus-visible:underline"
                  onClick={back}
                  type="button"
                >
                  {t('nftItem.offerAnyLink')}
                </button>
              </p>
            </>
          ) : (
            <TicketSkeleton />
          )}
          <Glossary />
        </aside>
      </div>
    </Ground>
  )
}

/** The page's own ground, the same inset a board has. */
function Ground({ children }: { children: React.ReactNode }) {
  return (
    <div className="@container/item flex min-h-0 flex-1 overflow-hidden pr-2.5 pb-2.5">
      {children}
    </div>
  )
}

function BackLink({
  chain,
  collection,
  onClick,
}: {
  chain: NftChain
  collection: NftCollectionSummary | null
  onClick: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      className="-ml-1 flex max-w-full shrink-0 cursor-pointer items-center gap-2 self-start rounded-pick py-0.5 pr-2 pl-0.5 text-[13px] font-medium text-muted-foreground outline-hidden transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      onClick={onClick}
      type="button"
    >
      <ChevronLeft aria-hidden className="size-4 shrink-0" />
      {collection?.imageUrl && (
        <NftThumbnail className="size-6" imageUrl={collection.imageUrl} />
      )}
      <span className="truncate">
        {collection?.name ?? t(nftChainLabelKey(chain))}
      </span>
    </button>
  )
}

/**
 * The picture, whole. Most art is square and the column is not, so what is
 * left over is filled with the picture's own outermost row of pixels: a flat
 * background carries on to the edges as if the art had been drawn that wide.
 * It stands on the bottom edge, because so do most of the characters in it.
 */
function Stage({ url, label }: { url?: string; label: string }) {
  return (
    <div
      aria-label={label}
      className="relative h-[clamp(240px,36cqw,560px)] shrink-0 overflow-hidden rounded-board bg-raised @min-[1180px]/item:h-auto @min-[1180px]/item:min-h-[260px] @min-[1180px]/item:flex-1"
      role="img"
    >
      {url ? (
        <div
          className="nft-stage absolute inset-0 animate-in duration-300 fade-in"
          key={url}
          style={{ '--art': `url(${JSON.stringify(url)})` } as CSSProperties}
        >
          <span data-edge="top" />
          <span data-edge="left" />
          <span data-edge="right" />
          <img alt="" src={url} />
        </div>
      ) : (
        <Gem
          aria-hidden
          className="absolute top-1/2 left-1/2 size-16 -translate-1/2 text-muted-foreground"
        />
      )}
    </div>
  )
}

function Shelf({
  items,
  loading,
  tokenId,
  collection,
  onOpen,
}: {
  items: Array<NftItem>
  loading: boolean
  tokenId: string
  collection: NftCollectionSummary | null
  onOpen: (tokenId: string) => void
}) {
  const { t } = useTranslation()
  if (!loading && items.length === 0) return null
  const grid = 'mt-2.5 grid grid-cols-8 gap-x-2 gap-y-2.5'
  return (
    <section
      aria-label={t('nftItem.forSale')}
      className="shrink-0 rounded-board bg-card p-3"
    >
      <h2 className="flex min-h-5 items-center justify-between gap-2 text-[12.5px] leading-none font-medium">
        <span className="truncate">{t('nftItem.forSale')}</span>
        {collection?.listedCount != null && collection.totalSupply != null && (
          <span className="shrink-0 font-normal text-muted-foreground tabular-nums">
            {t('nftItem.countOf', {
              count: formatNftCount(collection.listedCount),
              total: formatNftCount(collection.totalSupply),
            })}
          </span>
        )}
      </h2>
      {loading && items.length === 0 ? (
        <div className={grid}>
          {Array.from({ length: SHELF }, (_row, index) => (
            <div key={index}>
              <Shimmer className="aspect-square w-full rounded-chip" />
              <Shimmer className="mx-auto mt-1.5 h-3 w-8" />
            </div>
          ))}
        </div>
      ) : (
        <ul className={grid}>
          {items.slice(0, SHELF).map((item) => {
            const current = item.tokenId === tokenId
            return (
              <li key={item.tokenId}>
                <button
                  aria-current={current || undefined}
                  aria-label={t('nftItem.openPriced', {
                    name: item.name ?? formatTokenId(item.tokenId),
                    price: formatNftPrice(item.listPrice, item.priceCurrency),
                  })}
                  className="group block w-full cursor-pointer rounded-chip outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => onOpen(item.tokenId)}
                  type="button"
                >
                  <NftThumbnail
                    className={cn(
                      'aspect-square size-auto w-full rounded-chip transition-transform duration-200 ease-[cubic-bezier(.3,1.35,.5,1)] group-hover:-translate-y-[3px] motion-reduce:transform-none',
                      current &&
                        'shadow-[0_0_0_2px_var(--card),0_0_0_4.5px_var(--foreground)]',
                    )}
                    imageUrl={item.imageUrl}
                  />
                  <span
                    className={cn(
                      'mt-1.5 block truncate text-center font-mono text-xs leading-none tabular-nums',
                      current
                        ? 'font-semibold text-foreground'
                        : 'text-muted-foreground',
                    )}
                  >
                    {formatNftPrice(item.listPrice)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

function Facts({
  chain,
  contract,
  tokenId,
  item,
  loading,
  forSale,
  collection,
  onOpen,
}: {
  chain: NftChain
  contract: string
  tokenId: string
  item: NftItem | null
  /** The token's own record (owner, rarity, traits) is still on its way. */
  loading: boolean
  forSale: Array<NftItem>
  collection: NftCollectionSummary | null
  onOpen: (tokenId: string) => void
}) {
  const { t } = useTranslation()
  const { traits } = useNftTraits(chain, contract)
  const { wallet } = useNftBoardWallet(chain)
  const { activeWallet } = useActiveWallet()
  const supply = collection?.totalSupply
  const usd =
    item?.listPriceUsd ??
    (item?.listPrice && collection?.floorPrice && collection.floorPriceUsd
      ? (item.listPrice * collection.floorPriceUsd) / collection.floorPrice
      : undefined)
  const rows = useMemo(() => traitRows(item, traits), [item, traits])
  const mine =
    Boolean(activeWallet ?? wallet) &&
    item?.owner !== undefined &&
    item.owner.toLowerCase() === wallet?.address.toLowerCase()

  return (
    <>
      <h1
        aria-label={item?.name ?? formatTokenId(tokenId)}
        className="mt-6 -ml-[0.05em] shrink-0 truncate pb-1 font-display text-[clamp(56px,11cqw,122px)] leading-[0.82] font-semibold tracking-[-0.07em]"
      >
        {formatTokenId(tokenId)}
      </h1>

      <p className="mt-7 flex shrink-0 flex-wrap items-baseline gap-x-3 font-display text-[44px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
        {item?.listPrice != null
          ? formatNftPrice(item.listPrice, item.priceCurrency)
          : loading
            ? null
            : t('nftItem.notForSale')}
        {usd !== undefined && item?.listPrice != null && (
          <small className="font-sans text-sm font-normal tracking-normal text-muted-foreground">
            {formatNftUsdFull(usd)}
          </small>
        )}
        {loading && item?.listPrice == null && (
          <Shimmer className="h-10 w-40 rounded-chip" />
        )}
      </p>
      <p className="mt-2 min-h-5 shrink-0 text-sm leading-5 text-muted-foreground">
        <Place forSale={forSale} item={item} loading={loading} />
      </p>

      {(loading || item?.rarityRank != null) && (
        <Rarity rank={item?.rarityRank} supply={supply} />
      )}

      {(loading || rows.length > 0) && (
        <>
          <div className={cn(PAGE_RULE, 'my-3.5')} />
          <h2 className="flex min-h-5 shrink-0 items-center justify-between gap-2 text-[12.5px] leading-none font-medium">
            {t('nftItem.traits')}
            <span className="truncate font-normal text-muted-foreground">
              {t('nftItem.cheapestWith', {
                currency: collection?.priceCurrency ?? '',
              })}
            </span>
          </h2>
          <ul className="mt-1 shrink-0">
            {rows.length > 0
              ? rows.map((row, index) => (
                  <TraitRow
                    chain={chain}
                    contract={contract}
                    key={`${row.key}:${row.value}`}
                    onOpen={onOpen}
                    priced={index < PRICED_TRAITS}
                    supply={supply}
                    tokenId={tokenId}
                    trait={row}
                  />
                ))
              : Array.from({ length: 5 }, (_row, index) => (
                  <li className="flex h-[60px] items-center" key={index}>
                    <span className="flex-1">
                      <Shimmer className="h-5 w-32" />
                      <Shimmer className="mt-1.5 h-3 w-24" />
                    </span>
                    <Shimmer className="size-9 rounded-pick" />
                  </li>
                ))}
          </ul>
        </>
      )}

      <div className="mt-auto shrink-0">
        <div className={cn(PAGE_RULE, 'mt-3.5 mb-1.5')} />
        <dl>
          {item?.lastSalePrice != null && (
            <Line label={t('nftItem.lastSale')}>
              {formatNftPrice(item.lastSalePrice, item.priceCurrency)}
            </Line>
          )}
          <Line label={t('nftItem.owner')}>
            {mine ? t('nftItem.you') : shortenAddress(item?.owner)}
          </Line>
        </dl>
      </div>
    </>
  )
}

function Line({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5 text-[13.5px]">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate font-mono font-medium tabular-nums">
        {children}
      </dd>
    </div>
  )
}

/** Where its price sits among the ones for sale, in words. */
function Place({
  item,
  forSale,
  loading,
}: {
  item: NftItem | null
  forSale: Array<NftItem>
  loading: boolean
}) {
  const { t } = useTranslation()
  if (!item || loading) return null
  if (item.listPrice == null) return t('nftItem.place.none')
  const price = item.listPrice
  const others = forSale.filter(
    (row) => row.tokenId !== item.tokenId && row.listPrice != null,
  )
  if (others.length === 0) return null
  const cheaper = others.filter((row) => (row.listPrice ?? 0) < price).length
  if (cheaper === 0) return t('nftItem.place.floor')
  // The shelf only knows its own length: past its end there may be many more.
  return cheaper === others.length
    ? t('nftItem.place.after', { count: cheaper })
    : t('nftItem.place.cheaper', { count: cheaper })
}

/** Its place between the rarest and the most common, as a place on a line. */
function Rarity({ rank, supply }: { rank?: number; supply?: number }) {
  const { t } = useTranslation()
  const share =
    rank != null && supply && supply > 1
      ? Math.min(1, Math.max(0, (rank - 1) / (supply - 1)))
      : null
  return (
    <>
      <div className={cn(PAGE_RULE, 'my-3.5')} />
      <h2 className="flex min-h-5 shrink-0 items-center justify-between gap-2 text-[12.5px] leading-none font-medium">
        {t('nftItem.rarity')}
        {rank != null && (
          <span className="font-normal text-muted-foreground tabular-nums">
            {supply
              ? t('nftItem.countOf', {
                  count: formatNftCount(rank),
                  total: formatNftCount(supply),
                })
              : formatNftCount(rank)}
          </span>
        )}
      </h2>
      {share !== null && supply ? (
        <>
          <div aria-hidden className="relative mt-3 h-[34px] shrink-0">
            <span className="absolute inset-x-0 top-[13px] h-2 rounded bg-raised" />
            <span
              className="absolute top-0 flex size-[34px] -translate-x-1/2 items-center justify-center rounded-chip bg-asset-nft text-asset-nft-foreground transition-[left] duration-500 ease-[cubic-bezier(.3,1.35,.5,1)] motion-reduce:transition-none"
              style={{
                left: `calc(17px + (100% - 34px) * ${share.toFixed(4)})`,
              }}
            >
              <Gem className="size-[17px]" strokeWidth={2.25} />
            </span>
          </div>
          <p className="mt-1.5 flex shrink-0 justify-between gap-3 text-[12.5px] text-muted-foreground">
            <span>{t('nftItem.rarest')}</span>
            <span className="text-right">
              {t('nftItem.commonest', { total: formatNftCount(supply) })}
            </span>
          </p>
        </>
      ) : rank == null ? (
        <Shimmer className="mt-3 h-[34px] w-full shrink-0 rounded-chip" />
      ) : null}
    </>
  )
}

function TraitRow({
  chain,
  contract,
  trait,
  supply,
  tokenId,
  priced,
  onOpen,
}: {
  chain: NftChain
  contract: string
  trait: NftTraitFloor
  supply?: number
  tokenId: string
  priced: boolean
  onOpen: (tokenId: string) => void
}) {
  const { t } = useTranslation()
  const { items, isLoading } = useNftItems(chain, contract, 1, priced, {
    listed: true,
    trait: { key: trait.key, value: trait.value },
  })
  const cheapest = items.find((row) => row.listPrice != null)
  const share = trait.rarity ?? (supply ? trait.count / supply : 0)
  const own = cheapest?.tokenId === tokenId

  const inside = (
    <>
      <span className="min-w-0">
        <span className="block truncate font-display text-xl leading-[1.05] font-semibold tracking-[-0.035em]">
          {trait.value}
        </span>
        <span className="mt-[3px] block truncate text-[12.5px] leading-tight text-muted-foreground">
          {trait.key}
          {trait.count > 0 && supply
            ? `, ${t('nftItem.haveIt', {
                count: trait.count,
                shown: formatNftCount(trait.count),
                total: formatNftCount(supply),
              })}`
            : null}
        </span>
      </span>
      {share > 0 ? (
        <TrackBar
          className="h-[7px]"
          fill="bg-asset-nft"
          percent={Math.max(1.2, share * 100)}
        />
      ) : (
        <span />
      )}
      <span className="flex items-center justify-end gap-2.5 font-mono text-sm font-semibold tabular-nums">
        {cheapest ? (
          <>
            {formatNftPrice(cheapest.listPrice)}
            <NftThumbnail className="size-9" imageUrl={cheapest.imageUrl} />
          </>
        ) : isLoading ? (
          <Shimmer className="size-9 rounded-pick" />
        ) : priced ? (
          <span className="font-sans text-[12.5px] font-normal text-muted-foreground">
            {t('nftItem.noneForSale')}
          </span>
        ) : null}
      </span>
    </>
  )
  const box =
    'grid h-[60px] w-[calc(100%+16px)] -mx-2 grid-cols-[minmax(0,1fr)_clamp(48px,9cqw,116px)_minmax(96px,auto)] items-center gap-3.5 rounded-xl px-2 text-left'

  return (
    <li>
      {cheapest && !own ? (
        <button
          aria-label={t('nftItem.openTrait', {
            trait: trait.value,
            name: cheapest.name ?? formatTokenId(cheapest.tokenId),
            price: formatNftPrice(cheapest.listPrice, cheapest.priceCurrency),
          })}
          className={cn(
            box,
            'cursor-pointer outline-hidden transition-colors hover:bg-well focus-visible:bg-well focus-visible:ring-2 focus-visible:ring-ring',
          )}
          onClick={() => onOpen(cheapest.tokenId)}
          type="button"
        >
          {inside}
        </button>
      ) : (
        <div className={box}>{inside}</div>
      )}
    </li>
  )
}

/** The three words this page cannot do without, for whoever meets them here. */
function Glossary() {
  const { t } = useTranslation()
  const words = [
    [t('nftItem.words.floor'), t('nftItem.words.floorBody')],
    [t('nftItem.words.trait'), t('nftItem.words.traitBody')],
    [t('nftItem.words.rarity'), t('nftItem.words.rarityBody')],
  ] as const
  return (
    <dl className="mt-auto flex shrink-0 flex-col gap-2.5 pt-4">
      {words.map(([word, body]) => (
        <div key={word}>
          <dt className="font-display text-[15px] leading-tight font-semibold tracking-[-0.025em]">
            {word}
          </dt>
          <dd className="mt-0.5 text-[13px] leading-[1.35] text-muted-foreground">
            {body}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function TicketSkeleton() {
  return (
    <div aria-hidden className="flex flex-col gap-2.5">
      <Shimmer className="h-[88px] w-full rounded-xl" />
      <Shimmer className="h-4 w-full" />
      <Shimmer className="h-4 w-2/3" />
      <Shimmer className="h-[52px] w-full rounded-xl" />
    </div>
  )
}
