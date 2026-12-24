// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every collection on the selected chain, as cards or as a table.
 *
 * Cards open the board: the most traded one on a block of its own, the rest as
 * a face, a floor and where that floor has been. The table answers the
 * question a wall of pictures cannot: is this floor real. Volume and sales say
 * whether anyone is trading there, and listed percent says how much supply is
 * queued to hit that floor. Two percent listed is a floor with conviction
 * behind it; thirty percent is an exit queue wearing a price tag.
 *
 * Sorting is split on purpose, and the split is the provider's. Five axes are
 * the RANKING the provider serves, so choosing one re-asks for a different set
 * of fifty collections; the rest are re-orderings of the fifty already on
 * screen and never leave the client. Silently sorting a page of the top fifty
 * by volume and calling the result "the collections with the highest floor"
 * would be a wrong answer stated confidently, so the header says which kind it
 * is by which state it drives.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Gem, LayoutGrid, Rows3, Search } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { Input } from '@pairlens/ui/components/ui/input'
import {
  NftCollectionCard,
  NftCollectionCardSkeleton,
} from './nft-collection-card'
import {
  NftCollectionHero,
  NftCollectionHeroSkeleton,
} from './nft-collection-hero'
import {
  NFT_NO_VALUE,
  NftChangeCell,
  NftErrorBanner,
  NftPaneFallback,
  NftSkeletonRows,
  NftThumbnail,
  NftVerified,
  formatNftShare,
  nftPanePhase,
} from './nft-pane-primitives'
import type {
  NftCollectionSort,
  NftCollectionSummary,
  NftItem,
} from '@pairlens/shared/nft-types'

import { PICK, PICK_ICON, PICK_ON } from '@/components/chrome/picks'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PANE_TABLE_BODY, Th } from '@/components/panes/pane-primitives'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useNftFloorMoves } from '@/hooks/use-nft-floor'
import { useNftCollections } from '@/hooks/use-nft-market'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useRoom } from '@/hooks/use-room'
import {
  useNftChainFilter,
  useNftFilterStore,
} from '@/lib/nft/discovery-filter-store'
import {
  formatNftChange,
  formatNftCount,
  formatNftPrice,
  formatNftUsd,
  listedRatio,
} from '@/lib/nft/format'
import { useNftSelect } from '@/lib/nft/navigate'

/** Columns the table re-orders itself, over the page the provider served. */
type ClientSort = 'floorPrice' | 'listed' | 'ownerCount'

const RANKINGS: ReadonlyArray<{
  id: NftCollectionSort | ClientSort
  labelKey: string
  /** Why the first one leads. */
  leadKey: string
}> = [
  {
    id: 'volume24h',
    labelKey: 'nftCollections.columns.volume',
    leadKey: 'nftCollections.lead.volume',
  },
  {
    id: 'sales24h',
    labelKey: 'nftCollections.columns.sales',
    leadKey: 'nftCollections.lead.sales',
  },
  {
    id: 'floorChange24h',
    labelKey: 'nftCollections.columns.change',
    leadKey: 'nftCollections.lead.change',
  },
  {
    id: 'floorPrice',
    labelKey: 'nftCollections.columns.floor',
    leadKey: 'nftCollections.lead.floor',
  },
  {
    id: 'ownerCount',
    labelKey: 'nftCollections.columns.holders',
    leadKey: 'nftCollections.lead.holders',
  },
  {
    id: 'listed',
    labelKey: 'nftCollections.columns.listed',
    leadKey: 'nftCollections.lead.listed',
  },
]

const CLIENT_SORTS: ReadonlySet<string> = new Set([
  'floorPrice',
  'listed',
  'ownerCount',
])

/** The rows a table asks a 24h move for. Each is one read, kept half an hour. */
const MOVES_IN_TABLE = 20

export function NftCollectionsPane() {
  const { t } = useTranslation()
  const chain = useNftChainFilter()
  const sort = useNftFilterStore((s) => s.sort)
  const setSort = useNftFilterStore((s) => s.setSort)
  const query = useNftFilterStore((s) => s.query)
  const setQuery = useNftFilterStore((s) => s.setQuery)
  const select = useNftSelect()
  const [view, setView] = usePersistedState<'cards' | 'table'>(
    'nft.collections.view',
    'cards',
  )

  // Null means "the provider's ranking is the order". A client sort layers on
  // top of whichever page that ranking produced, and is dropped the moment the
  // reader picks a different ranking.
  const [clientSort, setClientSort] = useState<ClientSort | null>(null)

  const { collections, ...status } = useNftCollections({ chain, sort })

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = needle
      ? collections.filter(
          (c) =>
            c.name.toLowerCase().includes(needle) ||
            (c.slug?.toLowerCase().includes(needle) ?? false),
        )
      : collections
    if (!clientSort) return filtered
    // Descending on every axis: nobody opens a rankings table asking for the
    // emptiest collection, and a second click that inverts it would need a
    // second piece of state the header has no room to explain.
    return filtered
      .slice()
      .sort((a, b) => clientValue(b, clientSort) - clientValue(a, clientSort))
  }, [collections, query, clientSort])

  const phase = nftPanePhase(status, rows.length > 0)
  const searching = query.trim().length > 0
  const active = clientSort ?? sort
  // Not every provider counts what is for sale. A column of dashes, and a
  // ranking by it, would be offering an answer nobody has.
  const listedKnown = collections.some((row) => row.listedCount != null)
  const rankings = RANKINGS.filter(({ id }) => id !== 'listed' || listedKnown)

  const pick = (id: NftCollectionSort | ClientSort) => {
    if (CLIENT_SORTS.has(id)) {
      setClientSort(id as ClientSort)
      return
    }
    setClientSort(null)
    setSort(id as NftCollectionSort)
  }

  const open = (row: NftCollectionSummary) =>
    select({ chain: row.chain, contract: row.contract, summary: row })

  const quiet = phase !== 'ready' && phase !== 'loading'

  return (
    <div className="@container/list flex h-full flex-col">
      <PaneHeaderMetric>
        {t('nftCollections.countMetric', { count: rows.length })}
      </PaneHeaderMetric>

      <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 pt-0.5 pb-2.5">
        <div className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[17px] -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label={t('nftCollections.searchPlaceholder')}
            className="h-10 rounded-full pl-10 text-sm"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('nftCollections.searchPlaceholder')}
            value={query}
          />
        </div>
        <div className="flex flex-wrap gap-0.5">
          {rankings.map(({ id, labelKey }) => (
            <button
              aria-pressed={active === id}
              className={cn(PICK, active === id && PICK_ON)}
              key={id}
              onClick={() => pick(id)}
              type="button"
            >
              {t(labelKey)}
            </button>
          ))}
        </div>
        <div className="flex gap-0.5">
          <button
            aria-label={t('nftCollections.asCards')}
            aria-pressed={view === 'cards'}
            className={cn(PICK_ICON, view === 'cards' && PICK_ON)}
            onClick={() => setView('cards')}
            type="button"
          >
            <LayoutGrid />
          </button>
          <button
            aria-label={t('nftCollections.asTable')}
            aria-pressed={view === 'table'}
            className={cn(PICK_ICON, view === 'table' && PICK_ON)}
            onClick={() => setView('table')}
            type="button"
          >
            <Rows3 />
          </button>
        </div>
      </div>

      <NftErrorBanner phase={phase} status={status} />

      {quiet ? (
        <NftPaneFallback
          // A search that matched nothing is the reader's own filter, not the
          // chain being quiet, and telling them the chain is quiet would send
          // them looking for a provider problem that is not there.
          emptyBody={
            searching
              ? t('nftCollections.noMatchBody')
              : t('nftCollections.emptyBody')
          }
          emptyTitle={
            searching
              ? t('nftCollections.noMatchTitle')
              : t('nftCollections.emptyTitle')
          }
          icon={Gem}
          phase={phase}
          status={status}
        />
      ) : (
        <div
          aria-busy={phase === 'loading'}
          className="min-h-0 flex-1 overflow-auto"
        >
          {phase === 'loading' ? (
            <SkeletonStatus label={t('nftCollections.loadingLabel')} />
          ) : null}
          {view === 'cards' ? (
            <CollectionCards
              leadTitle={t(
                (RANKINGS.find(({ id }) => id === active) ?? RANKINGS[0])
                  .leadKey,
              )}
              loading={phase === 'loading'}
              onOpen={open}
              onOpenItem={(row, item) =>
                select({
                  chain: row.chain,
                  contract: row.contract,
                  summary: row,
                  tokenId: item.tokenId,
                })
              }
              rows={rows}
              // A match is what was asked for: no block of its own.
              withLead={!searching}
            />
          ) : (
            <CollectionTable
              listed={listedKnown}
              loading={phase === 'loading'}
              onOpen={open}
              rows={rows}
            />
          )}
        </div>
      )}
    </div>
  )
}

function CollectionCards({
  rows,
  loading,
  withLead,
  leadTitle,
  onOpen,
  onOpenItem,
}: {
  rows: Array<NftCollectionSummary>
  loading: boolean
  withLead: boolean
  leadTitle: string
  onOpen: (row: NftCollectionSummary) => void
  onOpenItem: (row: NftCollectionSummary, item: NftItem) => void
}) {
  // The two halves of a pane this wide and this short are a hero and nothing
  // else, so there it gives way to the cards.
  const [roomRef, roomy] = useRoom({ height: 440, width: 460 })
  const lead = withLead && roomy ? rows[0] : undefined
  const rest = lead ? rows.slice(1) : rows

  return (
    <div className="h-full" ref={roomRef}>
      {loading && roomy ? <NftCollectionHeroSkeleton /> : null}
      {lead && (
        <NftCollectionHero
          key={lead.contract}
          onSelect={() => onOpen(lead)}
          onSelectItem={(item) => onOpenItem(lead, item)}
          row={lead}
          title={leadTitle}
        />
      )}
      <div
        className={cn(
          'grid grid-cols-[repeat(auto-fill,minmax(min(100%,290px),1fr))] gap-2.5',
          roomy && (loading || lead) && 'pt-2.5',
        )}
      >
        {loading
          ? Array.from({ length: 9 }, (_, index) => (
              <NftCollectionCardSkeleton index={index} key={index} />
            ))
          : rest.map((row) => (
              <NftCollectionCard
                key={`${row.chain}:${row.contract}`}
                onSelect={() => onOpen(row)}
                row={row}
              />
            ))}
      </div>
    </div>
  )
}

function CollectionTable({
  rows,
  loading,
  listed,
  onOpen,
}: {
  rows: Array<NftCollectionSummary>
  loading: boolean
  /** Somebody counts what is for sale. */
  listed: boolean
  onOpen: (row: NftCollectionSummary) => void
}) {
  const { t } = useTranslation()
  const head = useMemo(() => rows.slice(0, MOVES_IN_TABLE), [rows])
  const { rows: moved } = useNftFloorMoves(head)

  return (
    <table className={cn('w-full border-collapse', PANE_TABLE_BODY)}>
      {/* `bg-card`, not `bg-background`: the pane sits on the column's card,
          and a ground-coloured band scrolling under the rows is the wrong
          surface. */}
      <thead className="sticky top-0 z-10 bg-card">
        <tr>
          <Th className="w-[38%]">{t('nftCollections.columns.collection')}</Th>
          <Th align="right">{t('nftCollections.columns.floor')}</Th>
          <Th align="right">{t('nftCollections.columns.change')}</Th>
          <Th align="right">{t('nftCollections.columns.volume')}</Th>
          <Th align="right" className={WIDE}>
            {t('nftCollections.columns.sales')}
          </Th>
          {listed && (
            <Th align="right" className={WIDE}>
              {t('nftCollections.columns.listed')}
            </Th>
          )}
          <Th align="right" className={WIDE}>
            {t('nftCollections.columns.holders')}
          </Th>
        </tr>
      </thead>
      <tbody className="[&_tr]:h-9!">
        {loading ? (
          <NftSkeletonRows columns={listed ? 7 : 6} thumb />
        ) : (
          rows.map((row, index) => (
            <CollectionRow
              key={`${row.chain}:${row.contract}`}
              listed={listed}
              onSelect={() => onOpen(row)}
              row={moved[index] ?? row}
            />
          ))
        )}
      </tbody>
    </table>
  )
}

/** The columns a narrow panel does without. */
const WIDE = 'hidden @min-[520px]/list:table-cell'

function CollectionRow({
  row,
  listed: withListed,
  onSelect,
}: {
  row: NftCollectionSummary
  listed: boolean
  onSelect: () => void
}) {
  const listed = listedRatio(row.listedCount, row.totalSupply)

  return (
    <tr
      className="cursor-pointer transition-colors hover:bg-well [&>td:first-child]:rounded-l-chip [&>td:last-child]:rounded-r-chip"
      onClick={onSelect}
    >
      <td className="max-w-0 pr-3">
        <button
          className="flex w-full cursor-pointer items-center gap-2.5 rounded-pick text-left outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          type="button"
        >
          <NftThumbnail imageUrl={row.imageUrl} />
          <span className="min-w-0 truncate font-sans text-[13px] font-medium">
            {row.name}
          </span>
          {row.verified ? <NftVerified /> : null}
        </button>
      </td>
      <td className="pr-3 text-right">
        {formatNftPrice(row.floorPrice, row.priceCurrency)}
      </td>
      <td className="pr-3 text-right">
        <NftChangeCell
          fraction={row.floorChange24h}
          text={formatNftChange(row.floorChange24h)}
        />
      </td>
      <td className="pr-3 text-right">
        {/* USD where the provider converted it, native otherwise: volumes are
            read across collections, and a column that silently mixed the two
            would compare an ETH figure with a SOL one. */}
        {row.volume24hUsd != null
          ? formatNftUsd(row.volume24hUsd)
          : formatNftPrice(row.volume24h, row.priceCurrency)}
      </td>
      <td className={cn('pr-3 text-right', WIDE)}>
        {formatNftCount(row.sales24h)}
      </td>
      {withListed && (
        <td className={cn('pr-3 text-right', WIDE)}>
          {listed === null ? NFT_NO_VALUE : formatNftShare(listed)}
        </td>
      )}
      <td className={cn('text-right', WIDE)}>
        {formatNftCount(row.ownerCount)}
      </td>
    </tr>
  )
}

function clientValue(row: NftCollectionSummary, axis: ClientSort): number {
  if (axis === 'floorPrice') return row.floorPrice ?? -1
  if (axis === 'ownerCount') return row.ownerCount ?? -1
  return listedRatio(row.listedCount, row.totalSupply) ?? -1
}
