// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One collection: its face, its floor and where the floor has been.
 *
 * Volume, holders and the share for sale are the table's, one press away. A
 * card answers the question somebody has while browsing: what is this, what
 * does the cheapest one cost, and is that more or less than it used to be.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { NftChangeCell, NftThumbnail, NftVerified } from './nft-pane-primitives'
import type { NftCollectionSummary } from '@pairlens/shared/nft-types'

import { MiniPriceChartView } from '@/components/discovery/mini-price-chart'
import { Shimmer } from '@/components/panes/pane-skeletons'
import { useNftFloor } from '@/hooks/use-nft-floor'
import {
  formatNftChange,
  formatNftCount,
  formatNftPrice,
} from '@/lib/nft/format'

export const CARD =
  'relative grid h-[174px] grid-cols-[84px_minmax(0,1fr)] content-start gap-3.5 overflow-hidden rounded-board bg-well p-3.5 text-left'

export function NftCollectionCard({
  row,
  onSelect,
}: {
  row: NftCollectionSummary
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const [ref, seen] = useSeen()
  const { days, price, today, quarter, basis, isLoading } = useNftFloor(
    row,
    seen,
  )
  const change = row.floorChange24h ?? today

  return (
    <button
      className={cn(
        CARD,
        'cursor-pointer transition-colors outline-hidden hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
      )}
      onClick={onSelect}
      ref={ref}
      type="button"
    >
      <MiniPriceChartView
        animate={seen}
        area
        className="absolute inset-x-0 bottom-0 h-14 w-full"
        seed={row.contract}
        state={
          days.length > 1 ? 'ready' : isLoading ? 'loading' : 'unavailable'
        }
        values={days.map((day) => day.price)}
      />
      <NftThumbnail
        className="size-[84px] rounded-xl"
        imageUrl={row.imageUrl}
      />
      <span className="relative min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-display text-[17.5px] leading-[1.1] font-semibold tracking-[-0.03em]">
            {row.name}
          </span>
          {row.verified && <NftVerified />}
        </span>
        <span className="mt-[3px] block truncate text-xs leading-[1.2] text-muted-foreground">
          {row.sales24h == null
            ? ' '
            : t('nftCollections.salesToday', {
                count: row.sales24h,
                value: formatNftCount(row.sales24h),
              })}
        </span>
        <span className="mt-1.5 block truncate font-display text-[31px] leading-none font-semibold tracking-[-0.045em] tabular-nums">
          {price === undefined && isLoading ? (
            <Shimmer className="h-[31px] w-24 rounded-pick" />
          ) : (
            formatNftPrice(price)
          )}
          {price !== undefined && (
            <span className="ml-1 text-[13px] tracking-[-0.01em] text-muted-foreground">
              {row.priceCurrency}
            </span>
          )}
        </span>
        <span className="mt-[5px] flex gap-3 font-mono text-xs leading-none font-medium whitespace-nowrap">
          {change === undefined && isLoading && (
            <Shimmer className="h-3 w-28" />
          )}
          {change !== undefined && (
            <span>
              <NftChangeCell fraction={change} text={formatNftChange(change)} />
              <span className="ml-[5px] text-muted-foreground">
                {t('nftCollections.day')}
              </span>
            </span>
          )}
          {quarter !== undefined && (
            <span
              title={
                basis === 'sales' ? t('nftCollections.salesBasis') : undefined
              }
            >
              <NftChangeCell
                fraction={quarter}
                text={formatNftChange(quarter)}
              />
              <span className="ml-[5px] text-muted-foreground">
                {t('nftCollections.quarter')}
              </span>
            </span>
          )}
        </span>
      </span>
    </button>
  )
}

export function NftCollectionCardSkeleton({ index }: { index: number }) {
  return (
    <div className={CARD}>
      <Shimmer className="size-[84px] rounded-xl" delayIndex={index} />
      <span>
        <Shimmer className="h-4 w-3/4" delayIndex={index} />
        <Shimmer className="mt-2 h-2.5 w-1/3" delayIndex={index} />
        <Shimmer className="mt-2.5 h-6 w-1/2" delayIndex={index} />
      </span>
    </div>
  )
}

/**
 * True from the moment an element was first on screen.
 *
 * A history costs one read out of an hourly allowance, so the forty cards
 * below the fold wait until somebody scrolls to them.
 */
export function useSeen(): [ref: (el: Element | null) => void, seen: boolean] {
  const [seen, setSeen] = useState(false)
  const observer = useRef<IntersectionObserver | null>(null)
  const ref = useCallback((el: Element | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!el) return
    observer.current = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      setSeen(true)
      observer.current?.disconnect()
    })
    observer.current.observe(el)
  }, [])
  useEffect(() => () => observer.current?.disconnect(), [])
  return [ref, seen]
}
