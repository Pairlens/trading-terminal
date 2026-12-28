// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a year did to a company: where its price stood, and what it reports. */
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type {
  CompanyFundamentals,
  EarningsCalendarEntry,
} from '@pairlens/shared/instrument-types'

import type { Fact } from '@/components/movers-preview/kit'
import { Ends } from '@/components/movers-preview/kit'
import {
  daysUntilDate,
  formatMoneyPrecise,
} from '@/lib/equities/company-format'
import { shortDay } from '@/lib/format-time'

export function reportOf(
  t: TFunction,
  report: EarningsCalendarEntry | null,
  language: string,
): Fact {
  const label = t('movers.preview.stock.nextReport')
  if (!report) return { label, value: t('movers.preview.stock.noDate') }
  const count = daysUntilDate(report.reportDate)
  return {
    label,
    value:
      count > 1
        ? t('movers.preview.stock.reportOn', {
            count,
            date: shortDay(Date.parse(report.reportDate), language),
          })
        : t(
            count === 1
              ? 'movers.preview.stock.tomorrow'
              : 'movers.preview.stock.today',
          ),
  }
}

export function profitOf(
  t: TFunction,
  { epsTtm, peRatio }: CompanyFundamentals,
): Fact | null {
  if (epsTtm !== null && epsTtm < 0) {
    return {
      label: t('movers.preview.stock.profit'),
      look: true,
      value: t('movers.preview.stock.loss'),
    }
  }
  return peRatio !== null && peRatio > 0
    ? {
        label: t('movers.preview.stock.pricedAt'),
        value: t('movers.preview.stock.yearlyProfit', {
          times: Math.round(peRatio),
        }),
      }
    : null
}

/** Where it stands between its lowest and its highest, and where analysts see it. */
export function YearRange({
  facts: {
    analystTargetPrice: target,
    currency,
    week52High: high,
    week52Low: low,
  },
  price,
}: {
  facts: CompanyFundamentals
  /** Null where nobody quotes it: then it is only the range. */
  price: number | null
}) {
  const { t } = useTranslation()
  if (!low || !high || high <= low) return null
  const at = (value: number) =>
    Math.min(100, Math.max(0, ((value - low) / (high - low)) * 100))
  const expected = target && at(target)
  return (
    <div className={target ? 'relative pt-[19px]' : 'relative pt-1'}>
      {expected !== null && (
        <span
          className="absolute top-0 -ml-px h-[29px] border-l-2 border-quiet"
          style={{ left: `${expected}%` }}
        >
          <span
            className="absolute -top-0.5 left-0 bg-well px-[5px] text-[0.92em] leading-[15px] whitespace-nowrap text-quiet"
            // It never leaves the block it stands in.
            style={{ transform: `translateX(-${Math.max(12, expected)}%)` }}
          >
            {t('movers.preview.stock.expected')}{' '}
            <b className="font-semibold text-foreground">
              {formatMoneyPrecise(target, currency ?? 'USD')}
            </b>
          </span>
        </span>
      )}
      <i aria-hidden className="relative block h-1.5 rounded-[3px] bg-key">
        {price !== null && (
          <i
            className="peek-slide absolute -top-1 -ml-[7px] size-3.5 rounded-full bg-foreground ring-3 ring-well"
            style={{ left: `${Math.min(98, Math.max(2, at(price)))}%` }}
          />
        )}
      </i>
      <Ends
        left={formatMoneyPrecise(low, currency ?? 'USD')}
        right={formatMoneyPrecise(high, currency ?? 'USD')}
      />
    </div>
  )
}
