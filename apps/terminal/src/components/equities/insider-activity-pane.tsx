// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who inside the company has been buying or selling it.
 *
 * The direction is stated in trader language, Buy and Sell, rather than in the
 * filing's own acquisition/disposal. That is not dumbing it down: the whole
 * reason to open this pane is to compare it against your own position, and
 * 'disposal' is a word nobody puts next to a short.
 *
 * The summary line leads with counts and SINCE WHEN they count, because the
 * counts alone lie. A company files nothing for two years and then eleven sales
 * in a week; '2 buys, 40 sells' with no date reads like this month either way.
 * It is the oldest filing actually loaded (the server keeps the newest 200),
 * never a window we claim to have asked for.
 *
 * A grant is not a buy. It is filed as an acquisition like one, so whatever
 * moved without a price gets a quiet word of its own, no value, and no place
 * among the buys and sells.
 *
 * Filings come from the App Server (`/api/insider-transactions`), not from a
 * connector: a broker fills orders, it does not publish Form 4s. The venue is
 * still what decides whether this symbol is a company at all, the same guard
 * the Company pane carries and for the same reason ('BTC' is a real NYSE Arca
 * ticker).
 */
import { UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { usePanePair } from '@pairlens/plugin-sdk'
import { cn } from '@pairlens/ui'
import type { InsiderTransaction } from '@pairlens/shared/instrument-types'

import type { FundamentalsUnavailable } from '@/hooks/use-equity-fundamentals'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import {
  PANE_TABLE_BODY,
  PaneEmpty,
  Th,
} from '@/components/panes/pane-primitives'
import { Shimmer, SkeletonStatus } from '@/components/panes/pane-skeletons'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { equityTickerOf } from '@/hooks/use-equity-positions'
import { useInsiderTransactions } from '@/hooks/use-equity-fundamentals'
import { useOptionalChartConfig } from '@/lib/chart-terminal-context'
import {
  formatCompactCount,
  formatCompactMoney,
  formatMoneyPrecise,
} from '@/lib/equities/company-format'
import {
  insiderName,
  insiderValue,
  isPriced,
  summarizeInsiderActivity,
} from '@/lib/equities/insider-activity'
import { formatResolutionDate } from '@/lib/format-time'

export function InsiderActivityPane() {
  const activePair = usePanePair()
  if (!activePair) return <PanePairPicker />
  return <InsiderActivityPaneInner pairKey={activePair.pairKey} />
}

function InsiderActivityPaneInner({ pairKey }: { pairKey: string }) {
  const { t } = useTranslation()
  const ticker = equityTickerOf(pairKey)
  const market = useOptionalChartConfig()?.market ?? ''

  // Same guard as the Company pane: the VENUE decides whether this is a stock,
  // never the symbol. A venue we cannot identify is allowed through, because
  // nothing says it is crypto and the pane was placed by hand.
  const { markets } = useAvailableMarkets()
  const venueInfo = markets.find((m) => m.value === market)
  const servesStocks = venueInfo
    ? venueInfo.assetClasses.includes('stocks')
    : true

  const { data, isLoading, unavailable } = useInsiderTransactions(
    servesStocks ? ticker : '',
  )
  const transactions = data?.transactions ?? []
  const summary = summarizeInsiderActivity(transactions)

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* The counts ride in the shell's own header row: the pane is named
          'Insider Activity' up there already, and a second title under it was
          the pane's only piece of chrome. */}
      {transactions.length > 0 && (
        <PaneHeaderMetric>
          {[
            summary.buys + summary.sells > 0 &&
              t('insiderActivity.summary', {
                buys: summary.buys,
                sells: summary.sells,
              }),
            summary.unpriced > 0 &&
              t('insiderActivity.unpriced', { count: summary.unpriced }),
            summary.since &&
              t('insiderActivity.since', { date: filedOn(summary.since) }),
          ]
            .filter(Boolean)
            .join(' · ')}
        </PaneHeaderMetric>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {!servesStocks ? (
          <PaneEmpty
            body={t('insiderActivity.notEquityBody', {
              venue: venueInfo?.label ?? market,
            })}
            icon={UserRound}
            title={t('insiderActivity.notEquityTitle')}
          />
        ) : unavailable ? (
          <UnavailableState reason={unavailable} />
        ) : isLoading ? (
          <LoadingRows />
        ) : transactions.length === 0 ? (
          // Data, not a seam: plenty of companies go a quarter with nobody
          // inside filing anything.
          <PaneEmpty
            body={t('insiderActivity.noFilingsBody')}
            icon={UserRound}
            title={t('insiderActivity.noFilingsTitle', { symbol: ticker })}
          />
        ) : (
          <table className={cn('w-full', PANE_TABLE_BODY)}>
            <thead className="sticky top-0 z-10 bg-card">
              <tr>
                <Th>{t('insiderActivity.columns.insider')}</Th>
                <Th
                  align="right"
                  className="hidden @min-[400px]/pane:table-cell"
                >
                  {t('insiderActivity.columns.shares')}
                </Th>
                <Th
                  align="right"
                  className="hidden @min-[480px]/pane:table-cell"
                >
                  {t('insiderActivity.columns.price')}
                </Th>
                <Th align="right">{t('insiderActivity.columns.value')}</Th>
                <Th align="right">{t('insiderActivity.columns.date')}</Th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx, i) => (
                <InsiderRow
                  key={`${tx.date}:${tx.name}:${tx.security ?? ''}:${i}`}
                  transaction={tx}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

const filedOn = (day: string) => formatResolutionDate(`${day}T00:00:00Z`)

/**
 * One filing.
 *
 * The name carries the role underneath it, small: a CEO selling and a director
 * selling are different facts, and a title column would take the width the
 * numbers need.
 */
function InsiderRow({ transaction }: { transaction: InsiderTransaction }) {
  const { t } = useTranslation()
  const isBuy = transaction.type === 'acquisition'
  const priced = isPriced(transaction)
  const value = priced
    ? insiderValue(transaction.shares, transaction.sharePrice)
    : null

  return (
    <tr className="h-10! hover:bg-well">
      <td className="w-full max-w-0 pr-3 font-sans">
        <p className="flex items-center gap-1.5">
          <span
            className={cn(
              'shrink-0 text-[13px] font-semibold',
              !priced
                ? 'text-muted-foreground'
                : isBuy
                  ? 'text-up'
                  : 'text-down',
            )}
          >
            {priced
              ? t(isBuy ? 'insiderActivity.buy' : 'insiderActivity.sell')
              : t(isBuy ? 'insiderActivity.received' : 'insiderActivity.gave')}
          </span>
          <span className="truncate text-[13px]">
            {insiderName(transaction.name)}
          </span>
        </p>
        {transaction.title && (
          <p className="truncate text-xs text-muted-foreground">
            {transaction.title}
          </p>
        )}
      </td>
      <td className="hidden pr-3 text-right whitespace-nowrap @min-[400px]/pane:table-cell">
        {formatCompactCount(transaction.shares) ?? ''}
      </td>
      <td className="hidden pr-3 text-right whitespace-nowrap text-muted-foreground @min-[480px]/pane:table-cell">
        {/* A grant has no price. Blank, never zero. */}
        {priced ? formatMoneyPrecise(transaction.sharePrice, null) : null}
      </td>
      <td
        className={cn(
          'pr-3 text-right whitespace-nowrap',
          value === null && 'text-muted-foreground',
        )}
      >
        {value === null ? (
          <span title={t('insiderActivity.noValue')}>--</span>
        ) : (
          // USD is not a guess: these are SEC Form 4 filings, and the wire
          // carries no currency because there is only one.
          formatCompactMoney(value, 'USD')
        )}
      </td>
      <td className="text-right whitespace-nowrap text-muted-foreground">
        {filedOn(transaction.date)}
      </td>
    </tr>
  )
}

/** The three ways there are no filings that are not about the company. */
function UnavailableState({ reason }: { reason: FundamentalsUnavailable }) {
  const { t } = useTranslation()

  if (reason === 'rate_limited') {
    return (
      <PaneEmpty
        body={t('insiderActivity.providerBusyBody')}
        icon={UserRound}
        title={t('insiderActivity.providerBusyTitle')}
      />
    )
  }
  if (reason === 'upstream_error') {
    return (
      <PaneEmpty
        body={t('insiderActivity.providerErrorBody')}
        icon={UserRound}
        title={t('insiderActivity.providerErrorTitle')}
      />
    )
  }
  return (
    <PaneEmpty
      body={t('insiderActivity.needsProviderBody')}
      icon={UserRound}
      title={t('insiderActivity.needsProviderTitle')}
    />
  )
}

function LoadingRows() {
  const { t } = useTranslation()
  return (
    <div className="space-y-2 py-2">
      <SkeletonStatus label={t('common.loading')} />
      {Array.from({ length: 6 }).map((_, i) => (
        <Shimmer className="h-8" key={i} />
      ))}
    </div>
  )
}
