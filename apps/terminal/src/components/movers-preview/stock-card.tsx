// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A stock: is it the company or the whole market, and what comes next. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { stockName, stockSector } from '@pairlens/plugins/catalog'
import type {
  BulkTickerEntry,
  CompanyFundamentals,
  EarningsCalendarEntry,
  NewsArticle,
} from '@pairlens/shared/instrument-types'

import type { MoverRow } from '@/lib/spot-movers'
import {
  CompareBars,
  Ends,
  Facts,
  Foot,
  Head,
  Moves,
  PriceLine,
  Verdict,
  Well,
  sizeText,
  wayOf,
} from '@/components/movers-preview/kit'
import { PairAvatar } from '@/components/pair-picker/pair-avatar'
import { useCompanyOverview } from '@/hooks/use-equity-fundamentals'
import {
  STAYING_MS,
  useKnownStory,
  useRested,
  useStockHistory,
} from '@/hooks/use-mover-preview'
import {
  daysUntilDate,
  formatCompactMoney,
  formatMoneyPrecise,
} from '@/lib/equities/company-format'
import { formatCompactUsd } from '@/lib/format-price'
import { formatRelativeTime, shortDay } from '@/lib/format-time'
import {
  average,
  earlierDay,
  followsOf,
  isOver,
  judgeStock,
  lastSession,
  shortCompanyName,
  stockDays,
} from '@/lib/movers-preview/stock'
import { isFund } from '@/lib/research/kinds'

/** What stands for the S&P 500: the fund that follows it. */
const MARKET = 'SPY'

export function StockCard({
  entries,
  market,
  row,
}: {
  /** Every price the broker sent, to hold this one against. */
  entries: ReadonlyArray<BulkTickerEntry>
  market: string
  row: MoverRow
}) {
  const { t, i18n } = useTranslation()
  const { symbol } = row
  const { session, days } = useStockHistory(market, symbol, useRested(symbol))
  const {
    data: company,
    isLoading,
    unavailable,
  } = useCompanyOverview(symbol, useRested(symbol, STAYING_MS))
  const facts = company?.fundamentals ?? null
  const name =
    stockName(symbol) ?? shortCompanyName(row.name ?? facts?.name ?? symbol)
  const story = useKnownStory(symbol, name)
  const around = useAround(symbol, entries)

  const now = Date.now()
  const fund = isFund(symbol, row.name ?? facts?.name ?? '')
  const follows = followsOf(symbol)
  const report = company?.nextEarnings ?? null
  const reportsIn = report ? daysUntilDate(report.reportDate) : null
  const verdict = judgeStock({
    change: row.changePct,
    follows,
    marketChange: around.market,
    reportsIn,
  })
  const line = useMemo(
    () => (session ? lastSession(session) : session),
    [session],
  )
  const last = days?.at(-1)
  const past = days ? stockDays(days, row.price) : null
  const sector = stockSector(symbol)
  const kind = sector
    ? t(`markets.sector.${sector}`)
    : fund
      ? t('movers.preview.stock.fund')
      : null
  const size = formatCompactMoney(facts?.marketCap ?? null, facts?.currency)

  const [title, detail] =
    verdict === 'reports' && report && reportsIn !== null
      ? [
          reportTitle(t, report, reportsIn),
          report.reportTime
            ? t(`movers.preview.stock.reports.${report.reportTime}`)
            : t('movers.preview.stock.reports.someTime'),
        ]
      : verdict === 'follows'
        ? [
            t(`movers.preview.stock.follows.${follows!}`),
            t(`movers.preview.stock.holds.${follows!}`),
          ]
        : around.market === null
          ? [t('movers.preview.unknown'), t('movers.preview.stock.noMarket')]
          : [
              verdict === 'against'
                ? t(
                    row.changePct < 0
                      ? 'movers.preview.stock.downAlone'
                      : 'movers.preview.stock.upAlone',
                  )
                : verdict === 'with'
                  ? t('movers.preview.withMarket')
                  : t(
                      verdict === 'more'
                        ? 'movers.preview.stock.more'
                        : 'movers.preview.stock.less',
                    ),
              t(`movers.preview.stock.market.${wayOf(around.market)}`, {
                percent: sizeText(around.market),
              }),
            ]

  return (
    <>
      <Head
        name={name}
        picture={
          <PairAvatar
            assetClass="stocks"
            base={symbol}
            className="size-16 rounded-[16px] text-base"
            logoUrl={row.logoUrl}
          />
        }
        sub={
          size && !fund
            ? kind
              ? t('movers.preview.stock.company', { sector: kind, size })
              : t('movers.preview.stock.companyOnly', { size })
            : kind
        }
        value={formatMoneyPrecise(row.price, 'USD')}
      />
      <PriceLine
        base={past?.before ?? undefined}
        label={t('movers.preview.stock.lastSession')}
        none={t('movers.preview.noChart')}
        room={0.008}
        values={line}
      />
      <Moves
        moves={[
          { label: t('movers.preview.stock.day'), value: row.changePct },
          {
            label: t('movers.preview.stock.week'),
            value: past?.week ?? null,
          },
          {
            label: t('movers.preview.stock.month'),
            value: past?.month ?? null,
          },
        ]}
        note={last && earlierDay(last, now, i18n.language)}
      />
      <Verdict
        detail={detail}
        title={title}
        tone={
          verdict === 'reports' && !hasReported(report, reportsIn)
            ? 'bad'
            : verdict === 'alone'
              ? 'unknown'
              : 'none'
        }
      >
        <CompareBars
          rows={[
            { label: symbol, value: row.changePct },
            ...(sector && around.sector !== null
              ? [{ label: kind!, value: around.sector }]
              : []),
            ...(around.market !== null && follows !== 'sp500'
              ? [{ label: 'S&P 500', value: around.market }]
              : []),
          ]}
        />
        <Facts
          facts={[
            row.volume24h !== null && {
              label: t('movers.preview.stock.traded'),
              value:
                last && past?.times && isOver(last, now)
                  ? t('movers.preview.stock.usual', {
                      times: past.times.toFixed(1),
                      value: formatCompactUsd(row.volume24h),
                    })
                  : formatCompactUsd(row.volume24h),
            },
          ]}
        />
      </Verdict>
      {fund ? (
        <Well title={t('movers.preview.stock.year')}>
          <p className="text-quiet">{t('movers.preview.stock.fundFacts')}</p>
        </Well>
      ) : (
        (isLoading || facts || report || story) && (
          <Well
            note={
              facts?.week52Low && facts.week52High
                ? t('movers.preview.stock.lowAndHigh')
                : undefined
            }
            title={t('movers.preview.stock.year')}
          >
            {isLoading && !unavailable && (
              <i className="peek-waiting my-3 h-0.5 rounded-[1px]" />
            )}
            {facts && <YearRange facts={facts} price={row.price} />}
            <Facts
              facts={[
                company && {
                  label: t('movers.preview.stock.nextReport'),
                  look: verdict === 'reports',
                  value:
                    report && reportsIn !== null
                      ? reportsIn > 1
                        ? t('movers.preview.stock.reportOn', {
                            count: reportsIn,
                            date: shortDay(
                              Date.parse(report.reportDate),
                              i18n.language,
                            ),
                          })
                        : t(
                            reportsIn === 1
                              ? 'movers.preview.stock.tomorrow'
                              : 'movers.preview.stock.today',
                          )
                      : t('movers.preview.stock.noDate'),
                },
                facts && profitOf(t, facts),
              ]}
            />
            {story && <Headline story={story} />}
          </Well>
        )
      )}
      <Foot market={market} watch={{ cls: 'stocks', id: symbol }} />
    </>
  )
}

type Translate = ReturnType<typeof useTranslation>['t']

/** Before the bell on the day itself: it is out. */
const hasReported = (
  report: EarningsCalendarEntry | null,
  days: number | null,
): boolean => days === 0 && report?.reportTime === 'bmo'

function reportTitle(
  t: Translate,
  report: EarningsCalendarEntry,
  days: number,
): string {
  if (days > 0) {
    return t(
      days === 1
        ? 'movers.preview.stock.reports.tomorrow'
        : 'movers.preview.stock.reports.twoDays',
    )
  }
  return t(
    report.reportTime === 'bmo'
      ? 'movers.reason.reportedThisMorning'
      : report.reportTime === 'amc'
        ? 'movers.reason.reportsTonight'
        : 'movers.reason.reportsToday',
  )
}

function profitOf(t: Translate, { epsTtm, peRatio }: CompanyFundamentals) {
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

/** What its sector and the whole market did, from the same list of prices. */
function useAround(
  symbol: string,
  entries: ReadonlyArray<BulkTickerEntry>,
): { sector: number | null; market: number | null } {
  return useMemo(() => {
    const sector = stockSector(symbol)
    return {
      market:
        entries.find((entry) => entry.symbol === MARKET)?.change24h ?? null,
      sector: sector
        ? average(
            entries.flatMap((entry) =>
              entry.symbol !== symbol && stockSector(entry.symbol) === sector
                ? [entry.change24h]
                : [],
            ),
          )
        : null,
    }
  }, [entries, symbol])
}

/** Where it stands between its lowest and its highest, and where analysts see it. */
function YearRange({
  facts: {
    analystTargetPrice: target,
    currency,
    week52High: high,
    week52Low: low,
  },
  price,
}: {
  facts: CompanyFundamentals
  price: number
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
        <i
          className="peek-slide absolute -top-1 -ml-[7px] size-3.5 rounded-full bg-foreground ring-3 ring-well"
          style={{ left: `${Math.min(98, Math.max(2, at(price)))}%` }}
        />
      </i>
      <Ends
        left={formatMoneyPrecise(low, currency ?? 'USD')}
        right={formatMoneyPrecise(high, currency ?? 'USD')}
      />
    </div>
  )
}

function Headline({ story }: { story: NewsArticle }) {
  return (
    <p className="border-t border-border pt-2.5 leading-[1.3] font-medium">
      <span className="block text-[0.92em] font-normal text-quiet">
        {story.source}, {formatRelativeTime(story.timePublished)}
      </span>
      <span className="line-clamp-2">{story.title}</span>
    </p>
  )
}
