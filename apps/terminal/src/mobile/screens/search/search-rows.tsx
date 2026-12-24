// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the phone's search is made of: a row per market, a row per place, and
 * the card the best match grows into.
 *
 * `data-glide*` are for `use-glide.ts`: a row and a card with the same id are
 * the same thing, so one turns into the other.
 */
import { memo } from 'react'
import { ArrowLeftRight, ArrowRight, Check, Plus, Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { useVenueTradePermission } from '../../lib/venue-permission'
import { PRESS } from '../../primitives/press'
import { ThingFace } from './search-things'
import type { MouseEvent, ReactNode } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { SearchThing } from './search-things'
import type { PairRouting } from './use-pair-routing'
import type {
  SearchPrice,
  SearchPrices,
} from '@/components/omni-search/use-search-prices'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import { DayLine } from '@/components/omni-search/result-block'
import { pairWords } from '@/components/omni-search/result-look'
import { Marked } from '@/components/omni-search/result-row'
import { useSourceNames } from '@/components/omni-search/search-sources'
import { usePairDay } from '@/components/omni-search/use-pair-day'
import {
  PairAvatar,
  PredictionAvatar,
} from '@/components/pair-picker/pair-avatar'
import { TokenIdentityBadge } from '@/components/pair-picker/token-identity-badge'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { formatMove, moveClass } from '@/lib/format-move'
import { formatBookPrice, formatPredictionPrice } from '@/lib/format-price'
import { entryToInstrumentRef } from '@/lib/market-ref/entry'
import { perpTicker } from '@/lib/pairs'

export type FoundPair = {
  /** The same market has the same id in every list of this screen. */
  id: string
  entry: PairEntry
  cls: InstrumentClass
  routing: PairRouting
}

export function foundPair(entry: PairEntry, routing: PairRouting): FoundPair {
  const { cls } = entryToInstrumentRef(entry)
  const name =
    entry.chain && entry.address
      ? `${entry.chain}:${entry.address}`
      : entry.predictionMarketId
        ? `${entry.predictionMarketId}:${entry.outcome ?? ''}`
        : entry.symbol
  return { id: `${cls}:${name}`, entry, cls, routing }
}

function wordsOf({ entry, cls }: FoundPair): { name: string; aside: string } {
  const words = pairWords(entry)
  return cls === 'perp' ? { ...words, name: perpTicker(words.name) } : words
}

function PairFace({ found, size }: { found: FoundPair; size: number }) {
  const { entry, cls, routing } = found
  const box = { width: size, height: size }
  return (
    <span className="flex shrink-0" data-glide-face style={box}>
      {cls === 'prediction' ? (
        <PredictionAvatar className="size-full" size="md" />
      ) : (
        <PairAvatar
          assetClass={entry.assetClass}
          base={entry.base}
          className={cn('size-full', size > 44 && 'text-base')}
          market={routing.market}
          size="md"
        />
      )}
    </span>
  )
}

const ROW =
  'pl-press-row -mx-2 flex h-[60px] w-[calc(100%+16px)] items-center gap-[13px] rounded-xl px-2 text-left'
const ROW_NAME =
  'truncate font-display text-[17px] leading-[1.2] font-semibold tracking-[-0.03em]'
const ROW_MATCH =
  'underline decoration-field-gold decoration-[3px] underline-offset-4'
const HIT_MATCH = 'underline decoration-[3px] underline-offset-4'

export const PairRow = memo(function PairRow({
  found,
  query,
  price,
  watched,
  current,
  onPick,
  late,
}: {
  found: FoundPair
  query: string
  price: SearchPrice
  watched: boolean
  current: boolean
  onPick: (found: FoundPair, from: HTMLElement) => void
  /** It came from a chain or a venue after the first answer. */
  late?: boolean
}) {
  const { t } = useTranslation()
  const { entry, cls, routing } = found
  const { name, aside } = wordsOf(found)
  const visual = assetClassVisual(cls)
  const trades = useVenueTradePermission(routing.market) === 'trade'
  return (
    <button
      aria-current={current || undefined}
      className={cn(ROW, current && 'bg-well')}
      data-glide={found.id}
      data-late={late || undefined}
      onClick={(event) => onPick(found, event.currentTarget)}
      type="button"
      {...PRESS}
    >
      <PairFace found={found} size={38} />
      <span className="min-w-0 flex-1" data-glide-words>
        <span className="flex items-center gap-1.5">
          <b className={ROW_NAME}>
            <Marked className={ROW_MATCH} query={query} text={name} />
          </b>
          {watched ? (
            <Star
              aria-label={t('search.watched')}
              className="size-3.5 shrink-0 fill-caution text-caution"
            />
          ) : null}
        </span>
        <span className="mt-0.5 flex gap-1.5 text-[13px] leading-[1.3] text-muted-foreground">
          <span className={cn('shrink-0 font-medium', visual.text)}>
            {t(visual.labelKey)}
          </span>
          {aside ? (
            <span className="min-w-0 truncate">
              <Marked className={ROW_MATCH} query={query} text={aside} />
            </span>
          ) : null}
          {routing.unlistedOn ? (
            <span className="shrink-0 text-caution">
              {t('mobile.pickers.notListed', { venue: routing.unlistedOn })}
            </span>
          ) : cls === 'prediction' || entry.chain ? null : (
            <span
              className={cn(
                'flex max-w-[45%] shrink-0 items-center gap-1',
                trades && 'text-foreground',
              )}
            >
              <span className="truncate">{routing.label}</span>
              {trades ? (
                <>
                  <ArrowLeftRight aria-hidden className="size-3 shrink-0" />
                  <span className="sr-only">{t('mobile.panels.trading')}</span>
                </>
              ) : null}
            </span>
          )}
        </span>
      </span>
      <span className="shrink-0 text-right" data-glide-words>
        <RowEnd entry={entry} price={price} />
      </span>
    </button>
  )
})

function RowEnd({ entry, price }: { entry: PairEntry; price: SearchPrice }) {
  // The chain and the contract tell eight rows with the same ticker apart,
  // and two sides of one question differ only in their answer.
  if (entry.chain && entry.address) return <TokenIdentityBadge entry={entry} />
  if (entry.predictionMarketId && entry.outcome) {
    return (
      <span className="block max-w-28 truncate text-[15px] font-medium">
        {entry.outcome}
      </span>
    )
  }
  if (price === 'waiting') {
    return (
      <span className="grid justify-items-end gap-[7px]">
        <i className="search-bar h-[11px] w-16 rounded-[3px] bg-raised" />
        <i className="search-bar h-[9px] w-10 rounded-[3px] bg-raised" />
      </span>
    )
  }
  if (!price) return null
  return (
    <span className="block font-mono text-[14.5px] leading-[1.3] font-medium tabular-nums">
      {formatBookPrice(price.price)}
      <span
        className={cn(
          'block text-[12.5px]',
          price.change24h === 0
            ? 'text-muted-foreground'
            : moveClass(price.change24h),
        )}
      >
        {formatMove(price.change24h)}
      </span>
    </span>
  )
}

/** The same place in the list for a market that is still being fetched. */
export function RowsWaiting({ count }: { count: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div className="flex h-[60px] items-center gap-[13px]" key={i}>
          <i className="search-bar size-[38px] shrink-0 rounded-full bg-raised" />
          <span className="grid flex-1 gap-[9px]">
            <i
              className="search-bar h-[13px] rounded bg-raised"
              style={{ width: 92 + ((i * 31) % 48) }}
            />
            <i className="search-bar h-[9px] w-[70px] rounded-[3px] bg-raised" />
          </span>
          <i className="search-bar h-[11px] w-16 rounded-[3px] bg-raised" />
        </div>
      ))}
    </div>
  )
}

const CARD =
  'pl-press relative z-[1] grid w-full grid-cols-[52px_1fr_auto] items-center gap-x-[13px] rounded-[20px] p-4 text-left text-ink'
const CARD_NAME =
  'block font-display font-bold tracking-[-0.055em] [overflow-wrap:anywhere]'

/** Long questions get two lines, a ticker gets the room it needs on one. */
const nameSize = (name: string) =>
  name.length > 24 ? 21 : name.length > 16 ? 25 : name.length > 12 ? 29 : 34

export function PairCard({
  found,
  query,
  prices,
  adding,
  watched,
  onPick,
}: {
  found: FoundPair
  query: string
  prices: SearchPrices
  /** Picking puts it on the watchlist and keeps the search open. */
  adding: boolean
  watched: boolean
  onPick: (found: FoundPair, from: HTMLElement) => void
}) {
  const { t } = useTranslation()
  const nameOf = useSourceNames()
  const { entry, cls, routing } = found
  const { name, aside } = wordsOf(found)
  const visual = assetClassVisual(cls)
  const { price, change, waiting, closes } = usePairDay(entry, prices)
  const size = nameSize(name)
  const venue = nameOf(routing.market)
  const format = cls === 'prediction' ? formatPredictionPrice : formatBookPrice

  let line: string
  if (entry.chain || cls === 'prediction') {
    line = aside
      ? t('mobile.search.on', { name: aside, venue })
      : t('mobile.search.on', { name: t(visual.nameKey), venue })
  } else {
    line = aside
      ? t('mobile.search.nameOn', {
          name: aside,
          cls: t(visual.labelKey),
          venue,
        })
      : t('mobile.search.on', { name: t(visual.labelKey), venue })
  }

  const End = adding ? (watched ? Check : Plus) : ArrowRight
  return (
    <button
      className={cn(CARD, visual.fill)}
      data-glide={found.id}
      data-glide-big
      onClick={(event) => onPick(found, event.currentTarget)}
      type="button"
      {...PRESS}
    >
      <PairFace found={found} size={52} />
      <span className="min-w-0" data-glide-words>
        <b
          className={cn(CARD_NAME, size < 25 ? 'line-clamp-3' : 'line-clamp-1')}
          style={{ fontSize: size, lineHeight: 1.04 }}
        >
          <Marked className={HIT_MATCH} query={query} text={name} />
        </b>
        <span className="mt-1 line-clamp-2 text-sm leading-tight font-medium">
          {line}
          {entry.outcome ? <b className="ml-1.5">{entry.outcome}</b> : null}
        </span>
        <span className="mt-1.5 block empty:hidden [&>*]:bg-ink/12 [&>*]:text-ink">
          <TokenIdentityBadge entry={entry} />
        </span>
      </span>
      <End aria-hidden className="size-6" strokeWidth={2.25} />
      <span
        className="col-span-full mt-3.5 flex h-[46px] items-end gap-[9px] empty:hidden"
        data-glide-words
      >
        {price !== null ? (
          <>
            <b className="font-display text-[27px] leading-none font-semibold tracking-[-0.05em] whitespace-nowrap tabular-nums">
              {format(price)}
            </b>
            {change !== null ? (
              <span className="font-display text-[15px] leading-[1.3] font-semibold tracking-[-0.02em]">
                {formatMove(change)}
              </span>
            ) : null}
          </>
        ) : waiting ? (
          <>
            <i className="search-bar h-6 w-[104px] rounded-[7px] bg-ink/26" />
            <i className="search-bar mb-1 h-[11px] w-[46px] rounded-[3px] bg-ink/26" />
          </>
        ) : prices.online ? null : (
          <span className="self-center text-sm leading-[1.35] font-medium">
            {t('search.noPriceOffline')}
          </span>
        )}
        {closes.length > 1 ? (
          <span className="mb-1 ml-auto h-9 w-full max-w-[150px] min-w-0">
            <DayLine closes={closes} />
          </span>
        ) : null}
      </span>
    </button>
  )
}

export function ThingRow({
  thing,
  query,
  end,
  onPick,
}: {
  thing: SearchThing
  query: string
  end?: string
  onPick: (thing: SearchThing, from: HTMLElement) => void
}) {
  return (
    <button
      className={ROW}
      data-glide={thing.id}
      onClick={(event) => onPick(thing, event.currentTarget)}
      type="button"
      {...PRESS}
    >
      <span className="flex shrink-0" data-glide-face>
        <ThingFace {...thing} size={38} />
      </span>
      <span className="min-w-0 flex-1" data-glide-words>
        <b className={cn(ROW_NAME, 'block')}>
          <Marked className={ROW_MATCH} query={query} text={thing.label} />
        </b>
        <span className="mt-0.5 block truncate text-[13px] leading-[1.3] text-muted-foreground">
          {thing.hint}
        </span>
      </span>
      {end ? (
        <span className="shrink-0 text-[13.5px] text-muted-foreground">
          {end}
        </span>
      ) : null}
    </button>
  )
}

export function ThingCard({
  thing,
  query,
  line,
  note,
  onPick,
}: {
  thing: SearchThing
  query: string
  /** What pressing it does, or what the place is for. */
  line: string
  note?: ReactNode
  onPick: (thing: SearchThing, from: HTMLElement) => void
}) {
  return (
    <button
      className={cn(CARD, thing.quiet && 'text-foreground')}
      data-glide={thing.id}
      data-glide-big
      onClick={(event: MouseEvent<HTMLButtonElement>) =>
        onPick(thing, event.currentTarget)
      }
      style={{ background: thing.fill }}
      type="button"
      {...PRESS}
    >
      <span className="flex shrink-0" data-glide-face>
        <ThingFace
          face={thing.face}
          // On a block of its own colour the tile is a step darker.
          fill={
            thing.quiet
              ? 'var(--raised)'
              : 'color-mix(in srgb, var(--ink) 12%, transparent)'
          }
          quiet={thing.quiet}
          size={52}
        />
      </span>
      <span className="min-w-0" data-glide-words>
        <b
          className={cn(CARD_NAME, 'line-clamp-2')}
          style={{ fontSize: nameSize(thing.label), lineHeight: 1.04 }}
        >
          <Marked className={HIT_MATCH} query={query} text={thing.label} />
        </b>
        <span className="mt-1 block text-sm leading-tight font-medium">
          {line}
        </span>
        {note}
      </span>
      <ArrowRight aria-hidden className="size-6" strokeWidth={2.25} />
    </button>
  )
}
