// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The floors that moved: what is being bid up, and what is being sold into.
 *
 * Derived from the rankings the board already fetched, and deliberately from
 * the DEFAULT ranking rather than whichever axis the reader last clicked. Two
 * reasons. React Query keys on the ranking axis, so following the table would
 * open a second rankings query and spend the shared provider budget twice on
 * the same fifty collections. And ranking the whole market by floor change
 * surfaces whatever untraded thing repriced by 400% on a single sale, which is
 * noise wearing a headline: the movers worth reading are the movers among
 * collections that actually trade.
 *
 * OpenSea ranks without saying how far a floor moved, so for the busiest
 * collections the move is read off the history their card draws anyway.
 *
 * One list, up above down, rather than two sides behind a toggle: "who fell"
 * is half of the question, and it should not cost a press to see it. Where the
 * pane is too short for everything, both sides give way.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Gem } from 'lucide-react'

import { cn } from '@pairlens/ui'
import {
  NftChangeCell,
  NftErrorBanner,
  NftPaneFallback,
  NftSkeletonList,
  NftThumbnail,
  nftPanePhase,
} from './nft-pane-primitives'
import type { NftCollectionSummary } from '@pairlens/shared/nft-types'

import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { MoverHover } from '@/components/movers-preview/mover-hover'
import { NftCard } from '@/components/movers-preview/nft-card'
import { PANE_ROW_BUTTON } from '@/components/panes/pane-primitives'
import { SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useNftFloorMoves } from '@/hooks/use-nft-floor'
import { useNftCollections } from '@/hooks/use-nft-market'
import { useFittingRows } from '@/hooks/use-room'
import { useNftChainFilter } from '@/lib/nft/discovery-filter-store'
import { formatNftChange, formatNftPrice, nftRowKey } from '@/lib/nft/format'
import { bothSides, floorMovers } from '@/lib/nft/movers'
import { useNftSelect } from '@/lib/nft/navigate'

/** The busiest collections, which are the ones whose floor means something. */
const RANKED = 20

const ROW_HEIGHT = 40

export function NftMoversPane() {
  const { t } = useTranslation()
  const chain = useNftChainFilter()

  const { collections, ...status } = useNftCollections({ chain })
  const busiest = useMemo(() => collections.slice(0, RANKED), [collections])
  const { rows, isLoading } = useNftFloorMoves(busiest)
  const moved = useMemo(() => floorMovers(rows), [rows])
  const count = moved.gainers.length + moved.losers.length
  const [fitting, fits] = useFittingRows(ROW_HEIGHT)
  const list = useRef<HTMLDivElement>(null)
  const listRef = useCallback(
    (element: HTMLDivElement | null) => {
      list.current = element
      fitting(element)
    },
    [fitting],
  )
  const [all, setAll] = useState(false)
  const shown = all ? moved : bothSides(moved, fits)
  const phase = nftPanePhase(
    { ...status, isLoading: status.isLoading || isLoading },
    count > 0,
  )

  return (
    <div className="flex h-full flex-col">
      <PaneHeaderMetric>{t('nftMovers.subtitle')}</PaneHeaderMetric>
      <NftErrorBanner phase={phase} status={status} />

      {phase === 'loading' ? (
        <div aria-busy className="min-h-0 flex-1 overflow-hidden">
          <SkeletonStatus label={t('nftMovers.loadingLabel')} />
          <NftSkeletonList rows={8} />
        </div>
      ) : phase !== 'ready' ? (
        <NftPaneFallback
          emptyBody={t('nftMovers.emptyBody')}
          emptyTitle={t('nftMovers.emptyTitle')}
          icon={Gem}
          phase={phase}
          status={status}
        />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto" ref={listRef}>
          <MoverHover kind="nft" list={list}>
            {(key) => {
              const row = rows.find((one) => nftRowKey(one) === key)
              return row && <NftCard row={row} />
            }}
          </MoverHover>
          {shown.gainers.map((row) => (
            <MoverRow key={nftRowKey(row)} row={row} />
          ))}
          {shown.gainers.length > 0 && shown.losers.length > 0 && (
            <div className="h-1.5" />
          )}
          {shown.losers.map((row) => (
            <MoverRow key={nftRowKey(row)} row={row} />
          ))}
          {shown.gainers.length + shown.losers.length < count && (
            <button
              className={cn(PANE_ROW_BUTTON, 'mt-1 ml-1')}
              onClick={() => setAll(true)}
              type="button"
            >
              {t('nftMovers.showAll', { count })}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function MoverRow({ row }: { row: NftCollectionSummary }) {
  const select = useNftSelect()
  return (
    <button
      className="flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-chip px-1 text-left text-[13px] font-medium outline-hidden transition-colors hover:bg-well focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      data-peek={nftRowKey(row)}
      data-peek-link
      onClick={() =>
        select({ chain: row.chain, contract: row.contract, summary: row })
      }
      type="button"
    >
      <NftThumbnail className="size-[30px]" imageUrl={row.imageUrl} />
      <span className="min-w-0 flex-1 leading-tight @min-[380px]/pane:flex @min-[380px]/pane:items-baseline @min-[380px]/pane:justify-between @min-[380px]/pane:gap-3">
        <span className="block truncate">{row.name}</span>
        <span className="block shrink-0 font-mono text-xs font-normal text-muted-foreground tabular-nums">
          {formatNftPrice(row.floorPrice, row.priceCurrency)}
        </span>
      </span>
      <NftChangeCell
        className="min-w-[58px] shrink-0 text-right font-mono text-[13px] font-semibold"
        fraction={row.floorChange24h}
        text={formatNftChange(row.floorChange24h)}
      />
    </button>
  )
}
