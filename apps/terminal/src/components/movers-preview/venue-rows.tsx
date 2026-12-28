// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where a coin trades: a row for each exchange, the one in use first. */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import type { ReactNode } from 'react'

import type { CoinVenue } from '@/lib/movers-preview/coin'
import {
  VenueMark,
  moveText,
  moveTone,
  useVenueName,
} from '@/components/movers-preview/kit'
import { formatCompactUsd, formatPrice } from '@/lib/format-price'

const GRID =
  'grid grid-cols-[18px_72px_minmax(0,1fr)_auto_52px] gap-x-2 gap-y-[3px] @max-[250px]:grid-cols-[18px_minmax(0,1fr)_auto_46px]'
/** The columns are the list's, or a longer price would shorten its own bar. */
const ROW = 'col-span-full grid h-[21px] grid-cols-subgrid items-center'
/** A bar needs room to say something. In a narrow column the figures do. */
const BAR = '@max-[250px]:hidden'
const FIGURE =
  'text-right font-mono text-[0.96em] leading-none font-medium tracking-[-0.02em] tabular-nums'

export function VenueRows({
  absent,
  between,
  chosen,
  venues,
}: {
  /** Why the exchange in use has no row of its own. */
  absent?: string | null
  /** The lowest and the highest price, when they disagree on it. */
  between?: { low: number; high: number }
  /** The exchange in use. */
  chosen: string
  venues: ReadonlyArray<CoinVenue>
}) {
  const nameOf = useVenueName()
  const most = Math.max(...venues.map((venue) => venue.volume ?? 0))
  return (
    <div className="@container">
      <ul className={GRID}>
        {absent && (
          <li className={cn(ROW, 'text-quiet')}>
            <VenueMark className="opacity-45 grayscale" market={chosen} />
            <span className="truncate">{nameOf(chosen)}</span>
            <span className="col-start-3 -col-end-1 truncate text-right">
              {absent}
            </span>
          </li>
        )}
        {venues.map(({ change, market, price, volume }) => (
          <li className={ROW} key={market}>
            <VenueMark market={market} />
            <span
              className={cn('truncate', market === chosen && 'font-semibold')}
            >
              {nameOf(market)}
            </span>
            {between ? (
              <PriceTrack {...between} price={price} />
            ) : (
              <i
                aria-hidden
                className={cn('peek-slide h-1.5 rounded-[3px] bg-key', BAR)}
                style={{ width: `${reach(volume, most)}%` }}
              />
            )}
            <b className={FIGURE}>
              {between
                ? formatPrice(price)
                : volume === null
                  ? '--'
                  : formatCompactUsd(volume)}
            </b>
            <b className={cn(FIGURE, moveTone(change))}>{moveText(change)}</b>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** A square root, or everything beside the busiest one would be a dot. */
const reach = (volume: number | null, most: number): number =>
  most > 0 ? Math.max(3, Math.sqrt((volume ?? 0) / most) * 100) : 3

function PriceTrack({
  high,
  low,
  price,
}: {
  high: number
  low: number
  price: number
}): ReactNode {
  const at = Math.min(1, Math.max(0, (price - low) / (high - low)))
  return (
    <i
      aria-hidden
      className={cn('relative mx-[5px] h-0.5 rounded-[1px] bg-key', BAR)}
    >
      <i
        className="absolute -top-1 -ml-[5px] size-2.5 rounded-full bg-field-gold"
        style={{ left: `${at * 100}%` }}
      />
    </i>
  )
}

/** Why the exchange in use is not among the ones that list it. */
export function useAbsence(
  chosen: string,
  venues: ReadonlyArray<CoinVenue>,
  /** It sent its prices, so what is not among them is not listed there. */
  answered: boolean,
): string | null {
  const { t } = useTranslation()
  if (venues.some((venue) => venue.market === chosen)) return null
  return t(
    answered ? 'movers.preview.coin.notListed' : 'movers.preview.coin.noAnswer',
  )
}
