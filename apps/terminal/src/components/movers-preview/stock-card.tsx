// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A stock: is it the company or the whole market, and what comes next. */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { stockName, stockSector } from '@pairlens/plugins/catalog'
import type {
  BulkTickerEntry,
  EarningsCalendarEntry,
  NewsArticle,
} from '@pairlens/shared/instrument-types'

import type { MoverRow } from '@/lib/spot-movers'
import {
  CompareBars,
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
import {
  Business,
  CompanyWaiting,
} from '@/components/movers-preview/company-business'
import {
  YearRange,
  profitOf,
  reportOf,
} from '@/components/movers-preview/company-year'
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
import { formatRelativeTime } from '@/lib/format-time'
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
  who = false,
}: {
  /** Every price the broker sent, to hold this one against. */
  entries: ReadonlyArray<BulkTickerEntry>
  market: string
  row: MoverRow
  /** Somebody asks what it does, not why it moved today. */
  who?: boolean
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
  const waiting = who && !company && (isLoading || !unavailable)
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
      {who && !fund ? (
        facts ? (
          <Business facts={facts} />
        ) : (
          waiting && <CompanyWaiting />
        )
      ) : who && verdict === 'alone' ? null : (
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
      )}
      {fund ? (
        <Well title={t('movers.preview.stock.year')}>
          <p className="text-quiet">{t('movers.preview.stock.fundFacts')}</p>
        </Well>
      ) : (
        !waiting &&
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
                  ...reportOf(t, report, i18n.language),
                  look: verdict === 'reports',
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
