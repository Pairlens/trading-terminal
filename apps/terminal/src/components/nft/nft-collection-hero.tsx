// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The collection on top of the ranking, on a block of its own.
 *
 * The chart is an instrument, not a picture: point at a day (or walk to it
 * with the arrow keys) and the big number becomes that day's floor. Letting go
 * puts today back.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'

import { cn } from '@pairlens/ui'
import { NftThumbnail, NftVerified } from './nft-pane-primitives'
import type { NftCollectionSummary, NftItem } from '@pairlens/shared/nft-types'
import type { KeyboardEvent, PointerEvent } from 'react'
import type { FloorDay } from '@/lib/nft/floor'

import { Shimmer } from '@/components/panes/pane-skeletons'
import { useNftFloor } from '@/hooks/use-nft-floor'
import { useNftItems } from '@/hooks/use-nft-market'
import {
  formatNftChange,
  formatNftCount,
  formatNftPrice,
  formatNftUsd,
  formatTokenId,
} from '@/lib/nft/format'

/** Thumbnails on the shelf. */
const FOR_SALE = 7

export function NftCollectionHero({
  row,
  title,
  onSelect,
  onSelectItem,
}: {
  row: NftCollectionSummary
  /** Why this one: "Most traded today". */
  title: string
  onSelect: () => void
  onSelectItem: (item: NftItem) => void
}) {
  const { t, i18n } = useTranslation()
  const { days, price, today, quarter, basis } = useNftFloor(row)
  const [at, setAt] = useState<number | null>(null)
  const change = row.floorChange24h ?? today
  const day = at === null ? undefined : days[at]
  const dayName = (ms: number) =>
    new Date(ms).toLocaleDateString(i18n.language, {
      day: 'numeric',
      month: 'short',
    })

  return (
    <section
      aria-label={row.name}
      className="@container/hero shrink-0 text-solid-foreground"
    >
      {/* Its own layer, so the round corners cut the finished picture: cut
          one shape at a time, the ground shows as a hairline around the
          chart. */}
      <div className="relative flex h-[288px] overflow-hidden rounded-board will-change-transform @max-[620px]/hero:h-[232px]">
        <span aria-hidden className="absolute inset-0 bg-solid" />
        <button
          aria-label={row.name}
          className="relative h-full shrink-0 cursor-pointer overflow-hidden outline-hidden focus-visible:opacity-90 @max-[620px]/hero:hidden"
          onClick={onSelect}
          type="button"
        >
          <NftThumbnail
            className="size-[288px] rounded-none @max-[820px]/hero:w-[200px]"
            imageUrl={row.imageUrl}
          />
        </button>

        <div className="relative flex min-w-0 flex-1 flex-col px-[22px] pt-5 pb-5 @min-[900px]/hero:pr-[35%] @min-[1200px]/hero:pr-[39%] @min-[1500px]/hero:pr-[46%]">
          <button
            className="flex max-w-full cursor-pointer items-center gap-2 self-start rounded-pick text-left outline-hidden focus-visible:ring-2 focus-visible:ring-solid-foreground"
            onClick={onSelect}
            type="button"
          >
            <span className="truncate pb-1 font-display text-[clamp(28px,4.4cqw,46px)] leading-[0.96] font-semibold tracking-[-0.055em]">
              {row.name}
            </span>
            {row.verified && (
              <NftVerified className="size-5 text-solid-foreground/60" />
            )}
          </button>

          <ForSale onSelect={onSelect} onSelectItem={onSelectItem} row={row} />

          <p className="mt-auto flex items-baseline gap-2 font-display leading-[0.82] font-semibold tracking-[-0.065em] whitespace-nowrap tabular-nums">
            <span className="text-[clamp(52px,8.4cqw,88px)]">
              {formatNftPrice(day?.price ?? price)}
            </span>
            <span
              className={cn(
                'truncate pb-1 leading-none tracking-[-0.04em]',
                day ? 'text-[20px]' : 'text-[clamp(18px,2.9cqw,30px)]',
              )}
            >
              {day && at !== days.length - 1
                ? t(
                    basis === 'sales'
                      ? 'nftCollections.averageOn'
                      : 'nftCollections.floorOn',
                    {
                      currency: row.priceCurrency,
                      date: dayName(day.timestampMs),
                    },
                  )
                : t('nftCollections.floorIn', { currency: row.priceCurrency })}
            </span>
          </p>

          <dl className="mt-5 flex gap-x-[26px] overflow-hidden whitespace-nowrap">
            <Fact label={t('nftCollections.columns.change')}>
              {formatNftChange(change)}
            </Fact>
            <Fact label={t('nftCollections.columns.volume')}>
              {formatNftPrice(row.volume24h, row.priceCurrency)}
            </Fact>
            <Fact label={t('nftCollections.columns.sales')}>
              {row.sales24h == null ? null : formatNftCount(row.sales24h)}
            </Fact>
            <Fact label={t('nftCollections.columns.holders')}>
              {row.ownerCount == null ? null : formatNftCount(row.ownerCount)}
            </Fact>
            <Fact label={t('nftCollections.supply')}>
              {row.totalSupply == null ? null : formatNftCount(row.totalSupply)}
            </Fact>
          </dl>
        </div>

        <div className="absolute top-5 right-[22px] z-[2] flex flex-col items-end gap-2 text-[13px] leading-tight @max-[900px]/hero:hidden">
          <span className="font-semibold">{title}</span>
          {quarter !== undefined && (
            <span
              className="tabular-nums"
              title={
                basis === 'sales' ? t('nftCollections.salesBasis') : undefined
              }
            >
              {t('nftCollections.days', { count: days.length })}{' '}
              <b className="font-semibold">{formatNftChange(quarter)}</b>
            </span>
          )}
        </div>

        {days.length > 1 && (
          <FloorArea
            at={at}
            className="absolute top-[84px] z-[1] -right-px -bottom-px w-[34%] @min-[1200px]/hero:w-[38%] @min-[1500px]/hero:w-[45%] @max-[900px]/hero:hidden"
            days={days}
            describe={(index) =>
              `${formatNftPrice(days[index].price, row.priceCurrency)}, ${
                index === days.length - 1
                  ? t('nftCollections.today')
                  : dayName(days[index].timestampMs)
              }`
            }
            label={t('nftCollections.floorChart', { count: days.length })}
            onPoint={setAt}
          />
        )}
      </div>
    </section>
  )
}

/** A figure under its name. One nobody published is left out, not dashed. */
function Fact({ label, children }: { label: string; children: string | null }) {
  if (children === null) return null
  return (
    <div>
      <dt className="text-xs text-solid-foreground/65">{label}</dt>
      <dd className="mt-0.5 font-display text-[17px] leading-[1.1] font-semibold tracking-[-0.03em] tabular-nums">
        {children}
      </dd>
    </div>
  )
}

/** The cheapest ones up for sale, as themselves. */
function ForSale({
  row,
  onSelect,
  onSelectItem,
}: {
  row: NftCollectionSummary
  onSelect: () => void
  onSelectItem: (item: NftItem) => void
}) {
  const { t } = useTranslation()
  const { items, isLoading } = useNftItems(
    row.chain,
    row.contract,
    FOR_SALE,
    true,
    LISTED,
  )
  if (!isLoading && items.length === 0) return null

  return (
    <div className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold">
      <span className="mr-1.5 shrink-0">{t('nftCollections.forSale')}</span>
      {/* One line of them: what does not fit wraps out of sight. */}
      <span className="flex h-[42px] min-w-0 flex-wrap gap-1.5 overflow-hidden">
        {items.length === 0
          ? Array.from({ length: FOR_SALE }, (_, index) => (
              <span
                className="size-[42px] rounded-[9px] bg-solid-foreground/10"
                key={index}
              />
            ))
          : items.map((item) => {
              const name = `${item.name ?? formatTokenId(item.tokenId)}, ${formatNftPrice(item.listPrice, item.priceCurrency)}`
              return (
                <button
                  aria-label={name}
                  className="cursor-pointer rounded-[9px] outline-hidden transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-solid-foreground focus-visible:ring-inset"
                  key={item.tokenId}
                  onClick={() => onSelectItem(item)}
                  title={
                    item.listPriceUsd == null
                      ? name
                      : `${name} (${formatNftUsd(item.listPriceUsd)})`
                  }
                  type="button"
                >
                  <NftThumbnail
                    className="size-[42px] rounded-[9px]"
                    imageUrl={item.imageUrl}
                  />
                </button>
              )
            })}
      </span>
      <button
        className="flex h-[42px] shrink-0 cursor-pointer items-center gap-1.5 rounded-[9px] bg-solid-foreground px-3 text-solid outline-hidden transition-opacity hover:opacity-85 focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onSelect}
        type="button"
      >
        {row.listedCount
          ? formatNftCount(row.listedCount)
          : t('nftCollections.allForSale')}
        <ArrowRight aria-hidden className="size-3.5" strokeWidth={2.5} />
      </button>
    </div>
  )
}

const LISTED = { listed: true }

/**
 * The history as a solid shape, read by pointing at it.
 *
 * A slider to a keyboard and to a screen reader: ninety stops, each one a day
 * and what the floor was.
 */
export function FloorArea({
  days,
  at,
  onPoint,
  describe,
  label,
  className,
}: {
  days: Array<FloorDay>
  at: number | null
  onPoint: (index: number | null) => void
  describe: (index: number) => string
  label: string
  className?: string
}) {
  const last = days.length - 1
  const shape = useMemo(() => areaOf(days), [days])
  const index = Math.min(at ?? last, last)
  const x = (index / last) * 100

  const point = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const share = (event.clientX - box.left) / box.width
    onPoint(Math.round(Math.min(1, Math.max(0, share)) * last))
  }
  const walk = (event: KeyboardEvent) => {
    const to = {
      ArrowLeft: index - 1,
      ArrowDown: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index + 1,
      Home: 0,
      End: last,
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    onPoint(Math.min(last, Math.max(0, to)))
  }

  return (
    <div
      aria-label={label}
      aria-valuemax={last}
      aria-valuemin={0}
      aria-valuenow={index}
      aria-valuetext={describe(index)}
      className={cn(
        'cursor-crosshair touch-none outline-hidden focus-visible:ring-2 focus-visible:ring-current focus-visible:ring-inset',
        className,
      )}
      onBlur={() => onPoint(null)}
      onKeyDown={walk}
      onPointerLeave={() => onPoint(null)}
      onPointerMove={point}
      role="slider"
      tabIndex={0}
    >
      <svg
        aria-hidden
        className="absolute inset-0 size-full"
        preserveAspectRatio="none"
        viewBox="0 0 1000 100"
      >
        <path d={shape.path} fill="currentColor" />
      </svg>
      {at !== null && (
        <>
          <span
            aria-hidden
            className="absolute inset-y-0 -ml-px w-0.5 bg-current"
            style={{ left: `${x}%` }}
          />
          <span
            aria-hidden
            className="absolute -mt-[7px] -ml-[7px] size-3.5 rounded-full border-[3px] border-solid bg-solid-foreground"
            style={{ left: `${x}%`, top: `${shape.tops[index]}%` }}
          />
        </>
      )}
    </div>
  )
}

/** The lowest day keeps a third of the height: a floor that fell did not end. */
function areaOf(days: Array<FloorDay>): { path: string; tops: Array<number> } {
  const prices = days.map((day) => day.price)
  const high = Math.max(...prices)
  const spread = high - Math.min(...prices)
  const low = Math.min(...prices) - (spread || high) * 0.35
  const tops = prices.map((price) => 100 - ((price - low) / (high - low)) * 96)
  const line = tops
    .map(
      (top, index) =>
        `${((index / (days.length - 1)) * 1000).toFixed(1)} ${top.toFixed(1)}`,
    )
    .join('L')
  return { path: `M${line}L1000 100L0 100Z`, tops }
}

export function NftCollectionHeroSkeleton() {
  return (
    <div className="flex h-[288px] shrink-0 gap-[22px] overflow-hidden rounded-board bg-well">
      <Shimmer className="h-full w-[288px] shrink-0 rounded-none" />
      <div className="flex flex-1 flex-col py-6">
        <Shimmer className="h-9 w-1/3" delayIndex={1} />
        <Shimmer className="mt-auto h-16 w-1/4" delayIndex={2} />
        <Shimmer className="mt-6 h-6 w-1/2" delayIndex={3} />
      </div>
    </div>
  )
}
