// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The stats that decide a size, in the space the order book gave up.
 *
 * The research board drops the book and the depth pane, which is what makes it
 * viable to leave open all day. This is what fills that column, and it holds
 * to the same bargain: the chart's own candle buffer, the top-coins snapshot
 * discovery already fetched, and per-venue tickers that ride the provider's
 * `ticker:<venue>:<pair>` multiplex alongside the ladder and the multi-price
 * pane. No book, no depth, no second history fetch.
 *
 * Two consequences of that bargain are visible in what is NOT here. Distance
 * from the all-time high and correlation to BTC would each need a second
 * history fetch, so they are absent rather than approximated. And the venue
 * bars measure SPREAD, not depth: a ticker carries a price and no size, so the
 * dollars resting within one percent of the mid are not knowable from it and
 * are not invented — what the bars show is how tightly each venue quotes,
 * which is the part that actually decides where a modest order goes.
 *
 * A figure with no data is omitted, never rendered as a dash. A grid of dashes
 * reads as a broken pane; six figures that all say something reads as a pane
 * that knows what it knows.
 *
 * Three parts: the day, the figures, and what the spread costs. How they stand
 * is `pair-dossier.css`, which measures the panel both ways.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import { usePanePair } from '@pairlens/plugin-sdk'
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import type { VenueSpread } from '@/lib/pair-dossier-stats'

import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useVenueQuotes } from '@/hooks/use-venue-quotes'
import { useSectorMembership } from '@/hooks/use-sector-membership'
import { useTopCoinsSnapshot } from '@/hooks/use-top-coins-snapshot'
import {
  useOptionalCandleData,
  useOptionalChartConfig,
} from '@/lib/chart-terminal-context'
import {
  SPREAD_NOTIONAL,
  candlesSince,
  formatBps,
  formatSpreadCost,
  quoteSign,
  summarizeRange,
  summarizeVolatility,
  venueSpreads,
  volumeByPrice,
} from '@/lib/pair-dossier-stats'
import { summarizeSectors } from '@/lib/sector-stats'
import { formatBookPrice, formatCompactUsd } from '@/lib/format-price'
import { splitPairAssets } from '@/lib/pairs'
import { Caption, Figure, LeadNumber } from '@/components/panes/figures'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import './pair-dossier.css'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** How many steps the day's volume is drawn in. */
const PROFILE_BINS = 48

export function PairDossierPane() {
  const activePair = usePanePair()

  if (!activePair) return <PanePairPicker />

  return (
    <PairDossierPaneInner
      market={activePair.market}
      pairKey={activePair.pairKey}
    />
  )
}

function PairDossierPaneInner({
  market,
  pairKey,
}: {
  market: string
  pairKey: string
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const coins = useTopCoinsSnapshot()
  const membership = useSectorMembership()

  const { base, quote } = useMemo(() => splitPairAssets(pairKey), [pairKey])
  const coin = coins.get(base.toUpperCase()) ?? null

  // Same comparable-venue rule as the ladder: quoting a Solana pool against a
  // Kraken book would put two different instruments on one bar chart.
  const comparable = useMemo(() => {
    const current = markets.find((m) => m.value === market)
    const classes = new Set(current?.assetClasses ?? [])
    if (classes.size === 0) return markets
    return markets.filter((m) =>
      m.assetClasses.some((assetClass) => classes.has(assetClass)),
    )
  }, [markets, market])

  const quotes = useVenueQuotes({ pairKey, markets: comparable })
  const labelFor = useMemo(() => {
    const labels = new Map(comparable.map((m) => [m.value, m.label]))
    return (venue: string) => labels.get(venue) ?? venue
  }, [comparable])

  const spreads = useMemo(() => venueSpreads(quotes), [quotes])
  const quoting = useMemo(
    () => quotes.filter((q) => q.last !== null && q.status === 'live').length,
    [quotes],
  )

  const category = membership.categoriesOf.get(base.toUpperCase())?.[0] ?? null
  const sectorChange = useMemo(() => {
    if (!category) return null
    const found = summarizeSectors(membership.membersOf, coins, '24h').find(
      (s) => s.category === category,
    )
    return found?.changePct ?? null
  }, [category, membership.membersOf, coins])

  return (
    <div className="dossier">
      <div className="dossier-page no-scrollbar">
        <Day />

        <div className="dossier-figures">
          {coin && (
            <Fact label={t('pairDossier.marketCap')}>
              <Value>{formatCompactUsd(coin.marketCap)}</Value>
              <Sub>{t('pairDossier.rank', { rank: coin.rank })}</Sub>
            </Fact>
          )}

          {coin && coin.volume24h > 0 && (
            <Fact label={t('pairDossier.volume24h')}>
              <Value>{formatCompactUsd(coin.volume24h)}</Value>
              {coin.marketCap > 0 && (
                <Sub>
                  {t('pairDossier.turnover', {
                    pct: ((coin.volume24h / coin.marketCap) * 100).toFixed(1),
                  })}
                </Sub>
              )}
            </Fact>
          )}

          {coin && (
            <Fact label={t('pairDossier.change7d')}>
              <Value
                className={coin.percentChange7d >= 0 ? 'text-up' : 'text-down'}
              >
                {coin.percentChange7d >= 0 ? '+' : ''}
                {coin.percentChange7d.toFixed(1)}%
              </Value>
              <Sub>{t('pairDossier.change7dSub')}</Sub>
            </Fact>
          )}

          <Volatility />

          {category && (
            <Fact label={t('pairDossier.sector')}>
              <Value>{t(`markets.category.${category}`)}</Value>
              {sectorChange !== null && (
                <Sub className={sectorChange >= 0 ? 'text-up' : 'text-down'}>
                  {t('pairDossier.sectorMove', {
                    change: `${sectorChange >= 0 ? '+' : ''}${sectorChange.toFixed(1)}%`,
                  })}
                </Sub>
              )}
            </Fact>
          )}

          {quotes.length > 0 && (
            <Fact label={t('pairDossier.quotedOn')}>
              <Value>{quoting}</Value>
              <Sub>{t('pairDossier.ofVenues', { total: quotes.length })}</Sub>
            </Fact>
          )}
        </div>

        <Spreads
          spreads={spreads}
          sign={quoteSign(quote.toUpperCase())}
          current={market}
          labelFor={labelFor}
        />
      </div>
    </div>
  )
}

/**
 * What crossing the book costs on every exchange, cheapest first.
 *
 * In money where the quote is money: "0.0 bps" down a whole column was true
 * and said nothing, "<$0.01 on $10,000" is the same figure and answers the
 * question the column is there for. A longer bar costs more.
 */
function Spreads({
  spreads,
  sign,
  current,
  labelFor,
}: {
  spreads: ReadonlyArray<VenueSpread>
  sign: string | null
  current: string
  labelFor: (venue: string) => string
}) {
  const { t } = useTranslation()
  const amount = `${sign ?? ''}${SPREAD_NOTIONAL.toLocaleString()}`
  const tightest = spreads[0]
  const widest = spreads[spreads.length - 1]

  return (
    <section
      className="dossier-spread"
      data-many={spreads.length > 8 || undefined}
    >
      <Tooltip>
        <TooltipTrigger
          render={<p className="flex w-fit max-w-full cursor-default" />}
        >
          <Caption>
            {sign
              ? t('pairDossier.spreadCost', { amount })
              : t('pairDossier.spreadByVenue')}
          </Caption>
        </TooltipTrigger>
        <TooltipContent className="max-w-64">
          {sign
            ? t('pairDossier.spreadCostTooltip', { amount })
            : t('pairDossier.spreadByVenueTooltip')}
        </TooltipContent>
      </Tooltip>

      {!tightest || !widest ? (
        <Caption>{t('pairDossier.noBooks')}</Caption>
      ) : (
        <>
          <ul className="dossier-venues">
            {spreads.map((spread) => (
              <li
                key={spread.market}
                className="dossier-venue"
                data-current={spread.market === current || undefined}
              >
                <span className="truncate">{labelFor(spread.market)}</span>
                <span className="dossier-track" aria-hidden>
                  <span
                    className="dossier-cost"
                    style={{ width: `${(spread.share * 100).toFixed(1)}%` }}
                  />
                </span>
                {sign && (
                  <span className="text-right font-medium tabular-nums">
                    {formatSpreadCost(spread.bps, sign)}
                  </span>
                )}
                <span
                  className={cn(
                    'text-right tabular-nums',
                    sign ? 'text-muted-foreground' : 'font-medium',
                  )}
                >
                  {t('pairDossier.bps', { bps: formatBps(spread.bps) })}
                </span>
              </li>
            ))}
          </ul>

          <p className="dossier-note flex">
            <Caption>
              {spreads.length > 1
                ? t('pairDossier.sizingNote', {
                    tight: labelFor(tightest.market),
                    tightBps: formatBps(tightest.bps),
                    wide: labelFor(widest.market),
                    wideBps: formatBps(widest.bps),
                  })
                : t('pairDossier.sizingNoteSingle', {
                    venue: labelFor(tightest.market),
                    bps: formatBps(tightest.bps),
                  })}
            </Caption>
          </p>
        </>
      )}
    </section>
  )
}

/** The chart's candles, and the parts of the forming bar anything here reads. */
function useDossierCandles() {
  const candleData = useOptionalCandleData()
  const config = useOptionalChartConfig()

  const candles = candleData?.candles ?? []
  const timeframe = config?.timeframe ?? '1h'
  const barMs = TIMEFRAME_TO_MS[timeframe as keyof typeof TIMEFRAME_TO_MS] ?? 0

  return { candles, timeframe, barMs, latest: candles[candles.length - 1] }
}

/**
 * The day: how far it ran, where the volume traded, and where the price is in
 * it now.
 *
 * This and `Volatility` are their own components because the candle buffer
 * publishes on every tick, so anything subscribed to it re-renders a few times
 * a second. The arithmetic is memoized on the bar count and the forming bar's
 * extremes, so a tick that neither closes a bar nor sets a new high moves one
 * marker and costs nothing else.
 */
function Day() {
  const { t } = useTranslation()
  const { candles, barMs, latest } = useDossierCandles()

  const latestTs = latest?.ts ?? 0
  const latestHigh = latest?.high ?? 0
  const latestLow = latest?.low ?? 0
  const latestClose = latest?.close ?? null

  // Deliberately not keyed on `candles`, whose identity changes on every
  // publish: only a new bar or a new extreme changes what this measures.
  const day = useMemo(() => {
    const window = candlesSince(candles, Date.now() - DAY_MS)
    const range = summarizeRange(window, null)
    if (!range) return null
    const spanMs = Math.min(
      DAY_MS,
      (window[window.length - 1]?.ts ?? 0) - (window[0]?.ts ?? 0) + barMs,
    )
    return {
      range,
      // Fast charts keep fewer than 24 hours of bars, and then it is not a
      // 24 hour range and does not get to say so.
      spanMs: spanMs > 0.9 * DAY_MS || barMs >= DAY_MS ? null : spanMs,
      profile: volumeByPrice(window, range, PROFILE_BINS),
    }
  }, [candles.length, latestTs, latestHigh, latestLow, barMs])

  if (!day) return null

  const { range, profile, spanMs } = day
  const position =
    latestClose === null || range.high <= range.low
      ? null
      : Math.min(
          1,
          Math.max(0, (latestClose - range.low) / (range.high - range.low)),
        )
  const busiest = profile ? profile.indexOf(1) : -1
  const busiestPrice =
    range.low + ((busiest + 0.5) / PROFILE_BINS) * (range.high - range.low)

  return (
    <section className="dossier-day">
      <div className="dossier-day-head">
        <LeadNumber className="dossier-lead">
          {range.rangePct.toFixed(1)}%
        </LeadNumber>
        <p className="flex min-w-0 flex-col pb-0.5">
          <Caption className="font-medium text-foreground">
            {spanMs === null
              ? t('pairDossier.range24h')
              : t('pairDossier.rangeOver', { span: formatSpan(spanMs) })}
          </Caption>
          {busiest >= 0 && (
            <Caption>
              {t('pairDossier.busiest', {
                price: formatBookPrice(busiestPrice),
              })}
            </Caption>
          )}
        </p>
      </div>

      <div
        className="dossier-plot"
        role="img"
        aria-label={t('pairDossier.rangeLowHigh', {
          low: formatBookPrice(range.low),
          high: formatBookPrice(range.high),
        })}
      >
        {profile && (
          <div className="dossier-bins">
            {profile.map((share, bin) => (
              <span
                key={bin}
                data-busiest={bin === busiest || undefined}
                style={{ height: `${(share * 100).toFixed(1)}%` }}
              />
            ))}
          </div>
        )}
        {position !== null && latestClose !== null && (
          <>
            <span
              className="dossier-now"
              style={{ left: `${(position * 100).toFixed(1)}%` }}
            />
            {/* Pulled back by its own place in the range, so it never hangs
                over either end. */}
            <span
              className="dossier-price"
              style={{
                left: `${(position * 100).toFixed(1)}%`,
                transform: `translateX(-${(position * 100).toFixed(1)}%)`,
              }}
            >
              {formatBookPrice(latestClose)}
            </span>
          </>
        )}
      </div>

      <div className="flex justify-between gap-3 tabular-nums">
        <Caption>{formatBookPrice(range.low)}</Caption>
        <Caption>{formatBookPrice(range.high)}</Caption>
      </div>
    </section>
  )
}

function Volatility() {
  const { t } = useTranslation()
  const { candles, timeframe, barMs, latest } = useDossierCandles()
  const latestTs = latest?.ts ?? 0

  const volatility = useMemo(
    () => summarizeVolatility(candles, barMs),

    [candles.length, latestTs, barMs],
  )
  if (!volatility) return null

  return (
    <Fact label={t('pairDossier.volatility')}>
      <Value>{volatility.annualizedPct.toFixed(0)}%</Value>
      <Sub>
        {t('pairDossier.volatilityWindow', {
          span: formatSpan(volatility.spanMs),
          timeframe,
        })}
      </Sub>
    </Fact>
  )
}

/** A window length a trader reads at a glance: `21d`, `9h`. */
function formatSpan(ms: number): string {
  const days = Math.round(ms / DAY_MS)
  if (days >= 1 && ms >= 0.9 * DAY_MS) return `${days}d`
  return `${Math.max(1, Math.round(ms / HOUR_MS))}h`
}

function Fact({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Caption className="truncate">{label}</Caption>
      {children}
    </div>
  )
}

function Value({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <p className="truncate py-px">
      <Figure className={cn('dossier-figure', className)}>{children}</Figure>
    </p>
  )
}

function Sub({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <Caption className={cn('line-clamp-2 text-xs', className)}>
      {children}
    </Caption>
  )
}
