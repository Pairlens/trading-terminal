// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A perpetual: is it new money or people leaving, and who pays for it. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import type {
  BulkTickerEntry,
  LiquidationBucket,
  OpenInterestEntry,
} from '@pairlens/shared/instrument-types'

import type { FuturesVenue } from '@/hooks/use-funding-rates'
import type { PerpFlow } from '@/lib/movers-preview/perp'
import {
  Ends,
  Facts,
  Foot,
  Head,
  Moves,
  PriceLine,
  Verdict,
  Well,
  moveText,
  moveTone,
} from '@/components/movers-preview/kit'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useFundingRates, useOpenInterest } from '@/hooks/use-funding-rates'
import { useLiquidationClusters } from '@/hooks/use-liquidation-clusters'
import { HOUR_MS, useRested, useWeekOfHours } from '@/hooks/use-mover-preview'
import { useTick } from '@/hooks/use-tick'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'
import { formatLife } from '@/lib/format-time'
import { openInterestValue } from '@/lib/futures/funding-math'
import {
  changeSince,
  flowOf,
  fundingPerDay,
  isDear,
  leanOf,
  whoPays,
} from '@/lib/movers-preview/perp'
import { stockBehind } from '@/lib/research/kinds'

const DAY_HOURS = 24
/** Under this it is one unlucky account. */
const WORTH_DRAWING = 1000

export function PerpCard({
  base,
  entry,
  venue,
}: {
  base: string
  entry: BulkTickerEntry
  venue: FuturesVenue
}) {
  const { t } = useTranslation()
  const now = useTick()
  const { market, label: venueName } = venue
  const { symbol: pair, price, change24h: change } = entry
  const rested = useRested(pair)
  const venues = useMemo(() => [venue], [venue])
  const candles = useWeekOfHours(market, pair, rested)
  const interest = useOpenInterest(
    venues,
    rested ? { [market]: [pair] } : {},
    true,
  )
  const funding = useFundingRates(venues, { pairs: [pair], enabled: rested })
  const { data: liquidations } = useLiquidationClusters(
    market,
    pair,
    DAY_HOURS,
    rested,
  )
  const coin = useTopCoinsSnapshot().get(base)
  const share = stockBehind(base, 'perp')

  // The answers before it stay on screen until the next ones are in, so each
  // is looked up by the contract it is about.
  const open = interest.data?.[0]?.entries.find((row) => row.pair === pair)
  const rate = funding.data[0]?.entries.find((row) => row.pair === pair)
  const interestChange =
    open?.change24h === undefined ? null : open.change24h * 100
  const flow = flowOf(change, interestChange)
  const perDay = rate ? fundingPerDay(rate.fundingRate, rate.intervalHours) : 0
  const dear = isDear(perDay)
  const asking = !rested || interest.isPending || interest.isPlaceholderData
  const value =
    open && openInterestValue({ ...open, markPrice: rate?.markPrice ?? price })

  const line = useMemo(
    () =>
      candles && [
        ...candles.slice(-DAY_HOURS).map(({ open: opened }) => opened),
        price,
      ],
    [candles, price],
  )

  const since = (hours: number): number | null =>
    candles ? changeSince(candles, HOUR_MS, now - hours * HOUR_MS, price) : null

  const [title, detail] = flow
    ? [
        t(`movers.preview.perp.flow.${flow}`),
        dear && rate
          ? t(
              rate.fundingRate > 0
                ? 'movers.preview.perp.longsPayDaily'
                : 'movers.preview.perp.shortsPayDaily',
              { percent: percentText(perDay) },
            )
          : t(`movers.preview.perp.why.${flow}`),
      ]
    : asking
      ? [
          t('movers.preview.wait'),
          t('movers.preview.perp.asking', { venue: venueName }),
        ]
      : [
          t('movers.preview.unknown'),
          t('movers.preview.perp.noInterest', { venue: venueName }),
        ]

  return (
    <>
      <Head
        name={share ?? coin?.name ?? base}
        picture={
          <PairAvatar
            assetClass={share ? 'stocks' : 'perp'}
            base={share ?? base}
            className="size-16 text-base"
            logoUrl={share ? null : coin?.logoUrl}
          />
        }
        sub={
          entry.maxLeverage
            ? t('movers.preview.perp.onVenueUpTo', {
                leverage: entry.maxLeverage,
                venue: venueName,
              })
            : t('movers.preview.perp.onVenue', { venue: venueName })
        }
        value={formatPrice(price)}
      />
      <PriceLine
        height={open?.hourly ? 62 : 80}
        label={t('movers.preview.lastDay')}
        none={t('movers.preview.noChart')}
        values={line}
      />
      {open?.hourly && <InterestBars hourly={open.hourly} />}
      <Moves
        moves={[
          { label: '1h', value: since(1) },
          { label: '24h', value: change },
          { label: '7d', value: since(7 * DAY_HOURS) },
        ]}
        note={open?.hourly && t('movers.preview.perp.bars')}
      />
      <Verdict
        detail={detail}
        title={title}
        tone={flow ? (dear ? 'bad' : 'none') : asking ? 'none' : 'unknown'}
      >
        <Squares flow={flow} rising={change >= 0} />
        <Facts
          facts={[
            value != null && {
              label: t('movers.preview.perp.interest'),
              value: (
                <>
                  {formatCompactUsd(value)}
                  {interestChange !== null && (
                    <>
                      {', '}
                      <span className={moveTone(interestChange)}>
                        {moveText(interestChange)}
                      </span>
                    </>
                  )}
                </>
              ),
            },
            entry.volume24h !== undefined && {
              label: t('movers.preview.tradedDay'),
              value: formatCompactUsd(entry.volume24h),
            },
          ]}
        />
      </Verdict>
      {rate && (
        <Well
          note={
            rate.nextFundingMs && rate.nextFundingMs > now
              ? t('movers.preview.perp.next', {
                  time: formatLife(rate.nextFundingMs - now),
                })
              : undefined
          }
          title={t(`movers.preview.perp.pays.${whoPays(rate.fundingRate)}`)}
        >
          <FundingBar perDay={perDay} />
          <Facts
            facts={[
              {
                label: t('movers.preview.perp.every', {
                  count: rate.intervalHours,
                }),
                look: dear,
                value: percentText(rate.fundingRate),
              },
              {
                label: t(
                  rate.fundingRate < 0
                    ? 'movers.preview.perp.heldShort'
                    : 'movers.preview.perp.heldLong',
                ),
                look: dear,
                value: t('movers.preview.perp.costs', {
                  amount: `$${(Math.abs(perDay) * 1000).toFixed(dear ? 0 : 2)}`,
                }),
              },
            ]}
          />
          {liquidations && <Liquidated buckets={liquidations.buckets} />}
        </Well>
      )}
      <Foot
        market={market}
        name={venueName}
        watch={{ cls: 'perp', id: pair }}
      />
    </>
  )
}

/** `0.01%`, `0.0037%`: a rate is small, and its zeros at the end say nothing. */
const percentText = (rate: number): string => {
  const percent = Math.abs(rate) * 100
  return `${Number(percent.toFixed(percent >= 1 ? 1 : percent >= 0.01 ? 3 : 4))}%`
}

/** How the open positions went, an hour a bar, on the same day as the price. */
function InterestBars({
  hourly,
}: {
  hourly: NonNullable<OpenInterestEntry['hourly']>
}) {
  const { t } = useTranslation()
  const most = Math.max(...hourly)
  // Standing on most of the lowest one: nothing ever goes to nought, and from
  // there every day would look like the same wall.
  const floor = Math.min(...hourly) * 0.9
  return (
    <div
      aria-label={t('movers.preview.perp.interestDay')}
      className="mt-1.5 flex h-6 items-end gap-0.5"
      role="img"
    >
      {hourly.map((value, i) => (
        <i
          className={cn(
            'flex-1 rounded-t-[2px]',
            i === hourly.length - 1 ? 'bg-foreground' : 'bg-key',
          )}
          key={i}
          style={{
            height: `${12 + ((value - floor) / (most - floor || 1)) * 88}%`,
          }}
        />
      ))}
    </div>
  )
}

/** Price up or down against positions opened or closed. */
const SQUARES: ReadonlyArray<ReadonlyArray<PerpFlow>> = [
  ['shortsClose', 'newLongs'],
  ['longsClose', 'newShorts'],
]
const CORNERS = [
  'rounded-tl-[9px]',
  'rounded-tr-[9px]',
  'rounded-bl-[9px]',
  'rounded-br-[9px]',
]

function Squares({ flow, rising }: { flow: PerpFlow | null; rising: boolean }) {
  const { t } = useTranslation()
  return (
    <ul className="grid grid-cols-2 gap-[3px]">
      {SQUARES.flat().map((id, i) => {
        // Without open interest it is still one of the two on its row.
        const maybe = !flow && SQUARES[rising ? 0 : 1].includes(id)
        return (
          <li
            className={cn(
              'flex h-[27px] items-center justify-center gap-1 rounded-[6px] px-1 text-[0.96em]',
              CORNERS[i],
              flow === id
                ? 'bg-asset-perp font-semibold text-ink'
                : maybe
                  ? 'bg-key'
                  : 'bg-raised text-quiet',
            )}
            key={id}
          >
            <span className="truncate">
              {t(`movers.preview.perp.square.${id}`)}
            </span>
            {maybe && <b className="font-semibold">?</b>}
          </li>
        )
      })}
    </ul>
  )
}

/** Which side pays, and how hard it leans. */
function FundingBar({ perDay }: { perDay: number }) {
  const { t } = useTranslation()
  const longs = perDay >= 0
  return (
    <div>
      <div aria-hidden className="relative h-3 rounded-[4px] bg-raised">
        <i
          className={cn(
            'peek-slide absolute inset-y-0 rounded-[4px]',
            longs ? 'left-1/2 bg-asset-perp' : 'right-1/2 bg-foreground/60',
          )}
          style={{ width: `${leanOf(perDay) / 2}%` }}
        />
        <i className="absolute -inset-y-[3px] left-1/2 -ml-px w-0.5 bg-foreground" />
      </div>
      <Ends
        left={t('movers.preview.perp.shortsPay')}
        right={t('movers.preview.perp.longsPay')}
      />
    </div>
  )
}

/** Who was forced out in a day. */
function Liquidated({
  buckets,
}: {
  buckets: ReadonlyArray<LiquidationBucket>
}) {
  const { t } = useTranslation()
  const [longs, shorts] = useMemo(() => {
    const since = Date.now() - DAY_HOURS * HOUR_MS
    const of = (side: LiquidationBucket['side']) =>
      buckets.reduce(
        (sum, bucket) =>
          bucket.side === side && bucket.ts >= since
            ? sum + bucket.notionalUsd
            : sum,
        0,
      )
    return [of('long'), of('short')]
  }, [buckets])
  const all = longs + shorts
  if (all < WORTH_DRAWING) {
    return (
      <p className="text-quiet">{t('movers.preview.perp.noLiquidations')}</p>
    )
  }
  return (
    <div className="border-t border-border pt-2.5 text-quiet">
      {t('movers.preview.perp.liquidated')}
      <div aria-hidden className="mt-[7px] flex h-2 gap-0.5">
        <i
          className="min-w-1.5 rounded-[3px] bg-asset-perp"
          style={{ width: `${(longs / all) * 100}%` }}
        />
        <i className="min-w-1.5 flex-1 rounded-[3px] bg-foreground/60" />
      </div>
      <Ends
        left={t('movers.preview.perp.longs', {
          value: formatCompactUsd(longs),
        })}
        right={t('movers.preview.perp.shorts', {
          value: formatCompactUsd(shorts),
        })}
      />
    </div>
  )
}
