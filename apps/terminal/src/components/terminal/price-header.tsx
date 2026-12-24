// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What you are trading and what it costs, said once and said loudly.
 *
 * This is the loudest thing on a board, on purpose: every other number on it
 * is 11 or 12px, and a trader looking back at the screen needs one of them
 * without reading. It takes the place of the chart pane's title, because "BTC-
 * USDT" is what that pane is about and "Chart" never was.
 *
 * On the page's own instrument it also carries the controls that belong to it
 * (venue, account, star, alerts). A chart pinned to another pair on a multi-
 * chart board gets the name and the price only: those controls would be
 * talking about a different market.
 */
import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { InstrumentControls } from './instrument-controls'
import { LatencyIndicator } from './latency-indicator'
import {
  CollectionAvatar,
  PairAvatar,
  PairSymbol,
} from '@/components/pair-picker/pair-avatar'
import {
  PaneTitleSlot,
  usePaneGrab,
} from '@/components/layout/pane-header-slot'
import { useDayStats } from '@/hooks/use-day-stats'
import { useOptionalCandleData } from '@/lib/chart-terminal-context'
import { useNftDayMove } from '@/hooks/use-nft-floor'
import { useInstrumentsBySymbols } from '@/hooks/use-market-instruments'
import { usePredictionDesk } from '@/lib/predictions/desk-context'
import { useTickerStream } from '@/hooks/use-ticker-stream'
import {
  formatAmount,
  formatBookPrice,
  formatPredictionPrice,
} from '@/lib/format-price'
import { formatNftPrice } from '@/lib/nft/format'
import { isPerpPairKey } from '@/lib/pairs'
import { useNftDirectoryEntry } from '@/stores/nft-directory-store'
import { useClaimedDesk, useDeskMatches } from '@/lib/instrument-desk-context'
import { formatMove, moveClass } from '@/lib/format-move'

export const PriceHeader = memo(function PriceHeader({
  pairKey,
  market,
  isPrediction,
}: {
  pairKey: string
  market: string
  isPrediction: boolean
}) {
  const isDeskPair = useDeskMatches(pairKey, market)
  const desk = useClaimedDesk(isDeskPair)
  const grab = usePaneGrab()

  return (
    <PaneTitleSlot className="@container/price">
      {/* In a narrow column the controls take a row of their own, under the
          name and the price. On one row there is no room for either. */}
      <div
        className={cn(
          'flex h-12 min-w-0 items-center gap-3',
          desk &&
            '@max-[520px]/price:h-auto @max-[520px]/price:flex-wrap @max-[520px]/price:gap-y-1.5',
        )}
      >
        {/* Inert, so it doubles as a wide handle for moving the pane. */}
        <div
          className={cn(
            'flex min-w-0 cursor-grab items-center gap-3 select-none active:cursor-grabbing',
            desk && '@max-[520px]/price:h-11 @max-[520px]/price:w-full',
          )}
          {...grab}
        >
          <InstrumentName
            pairKey={pairKey}
            market={market}
            isPrediction={isPrediction}
            crowded={desk !== null}
          />
          <Price
            pairKey={pairKey}
            market={market}
            isPrediction={isPrediction}
            crowded={desk !== null}
          />
        </div>
        <span className={cn('flex-1', desk && '@max-[520px]/price:hidden')} />
        {desk && (
          <>
            <span className="hidden @min-[1180px]/price:block">
              <LatencyIndicator
                market={market}
                pairKey={pairKey}
                venueLabel={
                  desk.marketOptions.find((m) => m.value === market)?.label
                }
              />
            </span>
            <InstrumentControls desk={desk} onCard />
          </>
        )}
      </div>
    </PaneTitleSlot>
  )
})

function InstrumentName({
  pairKey,
  market,
  isPrediction,
  crowded,
}: {
  pairKey: string
  market: string
  isPrediction: boolean
  /** The exchange and account buttons share the row. */
  crowded: boolean
}) {
  const { t } = useTranslation()
  const event = usePredictionDesk()?.event ?? null
  const collection = useNftDirectoryEntry(market, pairKey)
  const symbols = useMemo(() => [pairKey], [pairKey])
  const { items } = useInstrumentsBySymbols(symbols)
  const known = items.find((item) => item.symbol === pairKey)
  const [base = ''] = pairKey.split('-')
  const isPerp = isPerpPairKey(pairKey)

  // A question is a sentence and its answer is what the price belongs to.
  if (isPrediction) {
    return (
      <div className="min-w-0 leading-tight">
        <p className="line-clamp-2 max-w-[22rem] font-display text-[15px] leading-[1.15] font-semibold tracking-[-0.03em]">
          {event?.title ?? known?.name ?? pairKey}
        </p>
        <PairSymbol
          symbol={pairKey}
          assetClass="prediction"
          market={market}
          className="block max-w-[22rem] text-xs text-muted-foreground"
        />
      </div>
    )
  }

  // The number beside it is a floor, not a trade, so the line under the name
  // says so.
  if (collection) {
    return (
      <>
        <CollectionAvatar
          className="size-[38px] rounded-chip @max-[420px]/price:hidden"
          contract={pairKey}
          market={market}
        />
        <NameOrNothing crowded={crowded}>
          <p className="truncate font-display text-[19px] leading-[1.1] font-semibold tracking-[-0.035em]">
            {collection.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {t('nftCollections.floorIn', {
              currency: collection.priceCurrency ?? '',
            })}
          </p>
        </NameOrNothing>
      </>
    )
  }

  const name = known?.name && known.name !== pairKey ? known.name : null
  return (
    <>
      <PairAvatar
        // A company's mark is asked for as a company's; a coin's is the default.
        assetClass={known?.assetClass === 'stocks' ? 'stocks' : undefined}
        base={base}
        market={market}
        className="size-[38px] @max-[420px]/price:hidden"
      />
      <NameOrNothing crowded={crowded}>
        {name && (
          <p className="truncate font-display text-[19px] leading-[1.1] font-semibold tracking-[-0.035em]">
            {name}
          </p>
        )}
        <PairSymbol
          symbol={pairKey}
          assetClass={isPerp ? 'perp' : undefined}
          market={market}
          className={cn(
            'block',
            name
              ? 'text-xs font-normal text-muted-foreground'
              : 'max-w-56 font-display text-[19px] tracking-[-0.035em]',
          )}
        />
      </NameOrNothing>
    </>
  )
}

/**
 * Two letters and an ellipsis name nothing, and the tab above says what this
 * is. So the name shortens down to a width that still reads, and below it wraps
 * onto a second row that is not shown. A row it shares with the controls has no
 * room for it at all, and drops it whole rather than leave the hole it stood
 * in. Narrower still, the controls stand on their own row and it is back.
 */
function NameOrNothing({
  crowded,
  children,
}: {
  crowded: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'flex h-[38px] min-w-0 flex-wrap overflow-hidden',
        crowded && '@min-[520px]/price:@max-[740px]/price:hidden',
      )}
    >
      <span aria-hidden className="h-full w-px" />
      <div className="min-w-[68px] max-w-[calc(100%-1px)] flex-1 self-center leading-tight">
        {children}
      </div>
    </div>
  )
}

/** The only part of the header that hears a tick. */
function Price({
  pairKey,
  market,
  isPrediction,
  crowded,
}: {
  pairKey: string
  market: string
  isPrediction: boolean
  crowded: boolean
}) {
  const { t } = useTranslation()
  const { ticker } = useTickerStream({ market, pairKey })
  const day = useDayStats(market, pairKey, !isPrediction)
  const candles = useOptionalCandleData()
  // An on-chain pool is asked for its price every ten seconds, so the first
  // answer can take a while. Until it lands the chart's own last candle stands
  // in, then the newest hourly one, drawn quiet because it can be minutes old.
  const last =
    ticker?.last ??
    (isPrediction ? null : candles?.latestCandle?.close) ??
    day?.close ??
    null
  const isCollection = useNftDirectoryEntry(market, pairKey) !== null
  const format = isPrediction
    ? formatPredictionPrice
    : isCollection
      ? formatNftPrice
      : formatBookPrice

  // The venue's own figure first. Where it publishes none, the day's open is
  // the same arithmetic it would have done.
  const floorMove = useNftDayMove(market, pairKey, isCollection)
  const change = isCollection
    ? floorMove === null
      ? null
      : floorMove * 100
    : (ticker?.change24h ??
      (day && last != null && day.open > 0
        ? (last / day.open - 1) * 100
        : null))
  const quote = pairKey.split('-')[1] ?? ''

  return (
    <>
      <span
        className={cn(
          'font-display text-[42px] leading-none font-semibold tracking-[-0.045em] tabular-nums @min-[520px]/price:ml-2 @max-[900px]/price:text-[34px] @max-[620px]/price:text-[26px]',
          !ticker && 'text-muted-foreground',
        )}
        aria-live="off"
      >
        {last == null ? (
          <>
            <span
              className={cn(
                'text-muted-foreground/40',
                crowded && '@min-[520px]/price:@max-[740px]/price:hidden',
              )}
            >
              --
            </span>
            {/* The width that drops the name for the price. With no price to
                give it up for, the name is what there is to say. */}
            {crowded && !isPrediction && (
              <PairSymbol
                symbol={pairKey}
                assetClass={isPerpPairKey(pairKey) ? 'perp' : undefined}
                market={market}
                className="hidden text-[22px] text-foreground @min-[520px]/price:@max-[740px]/price:block"
              />
            )}
          </>
        ) : (
          format(last)
        )}
      </span>
      {change != null && !isPrediction && (
        <span
          className={cn(
            'font-display text-[17px] leading-none font-semibold tracking-[-0.02em] tabular-nums @max-[330px]/price:hidden',
            moveClass(change),
          )}
        >
          {formatMove(change)}
        </span>
      )}
      {/* These give way before the name does: what does not fit wraps onto a
          second row that is not shown. High and low go together. */}
      {day && !isPrediction && (
        <div className="-ml-1.5 hidden h-[38px] min-w-0 shrink-[99999] flex-wrap items-center gap-x-[18px] overflow-hidden text-xs before:h-full before:w-px @min-[930px]/price:flex">
          <dl className="flex gap-[18px]">
            <Stat label={t('terminal.dayHigh')}>
              {format(Math.max(day.high, last ?? 0))}
            </Stat>
            <Stat label={t('terminal.dayLow')}>
              {format(Math.min(day.low, last ?? Infinity))}
            </Stat>
          </dl>
          {/* Contracts and on-chain providers count volume in units of their
              own, so only a plain pair gets a figure in its quote. */}
          {day.quoteVolume > 0 && isPlainPair(pairKey) && (
            <dl className="hidden @min-[1100px]/price:block">
              <Stat label={t('terminal.dayVolume')}>
                {formatAmount(day.quoteVolume)} {quote}
              </Stat>
            </dl>
          )}
        </div>
      )}
    </>
  )
}

/** `BTC-USDT`: two legs, neither of them a contract address. */
function isPlainPair(pairKey: string): boolean {
  const legs = pairKey.split('-')
  return legs.length === 2 && legs.every((leg) => leg.length <= 12)
}

function Stat({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="leading-[1.35] whitespace-nowrap">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-mono font-medium tabular-nums">{children}</dd>
    </div>
  )
}
