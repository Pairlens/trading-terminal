// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The selected pool at a glance, one click from its chart.
 *
 * The stat list only shows what the provider published: turnover collapses
 * without a liquidity figure, the trade count collapses on a listing that
 * carries none, and the fee tier collapses on every venue that does not label
 * one. A grid of dashes would fill the same space and tell the reader nothing
 * about which gaps are the pool's and which are ours.
 *
 * Everything on it comes from three queries the board is already paying for.
 * The pool read fills the stats, and the same read carries the eight figures
 * that used to go unshown — the hour's move and volume, both reserves, FDV,
 * creation time, the 24h buy/sell split. The swap feed is the SAME
 * one the flow pane beside it draws, at the same react-query key: one poll,
 * three surfaces.
 *
 * Read from the top it answers in the order a trader asks: what is it, what
 * does it cost, which way is it going, how much trades here and how deep is it,
 * who is buying. The figures you check once, before a swap, close the list. The
 * way into the chart stays in place while all of that scrolls.
 *
 * Two numbers here are computed rather than read, and both are deliberate. The
 * $10k price impact is a real aggregator quote at that size, not a curve
 * modelled off reserves. The hour's buy/sell pressure is summed from the swap
 * feed rather than taken from the 24h counts, because two numbers for the same
 * hour that disagreed by a rounding would read as one of the panes being
 * broken.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import { ChartCandlestick, ExternalLink, Info } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { normalizeInstrumentId } from '@pairlens/shared/market-ref'
import type { PoolTrade } from '@pairlens/shared/instrument-types'

import { PICK, PICK_ON } from '@/components/chrome/picks'
import { PoolDetailSkeleton } from '@/components/dex/dex-skeletons'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { Caption, Figure } from '@/components/panes/figures'
import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import { PairLogo } from '@/components/pair-picker/pair-avatar'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import {
  DISCOVERY_POOL_LISTING,
  usePoolListing,
  usePoolStats,
  usePoolTrades,
} from '@/hooks/use-pool-stats'
import { useRoom } from '@/hooks/use-room'
import { usePriceImpactTiers } from '@/hooks/use-price-impact-tiers'
import { useDexDiscoveryStore } from '@/lib/dex/discovery-store'
import { dexChain, explorerAddressUrl } from '@/lib/dex/chain-catalog'
import {
  buyShare,
  flowScale,
  flowWindowMinutes,
  impactTier,
  measurableReserveUsd,
  sumFlowSince,
  titleCaseVenue,
  truncateAddress,
  volumeToTvl,
} from '@/lib/dex/pool-math'
import { clockTime } from '@/lib/dex/clock'
import { formatPoolAge } from '@/lib/dex/pool-age'
import { providerLabel } from '@/lib/dex/pool-stats-merge'
import { poolPairKey } from '@/lib/dex/pool-pair'
import { poolDetailView } from '@/lib/dex/pool-view'
import { formatMoneyPrecise } from '@/lib/equities/company-format'
import { chartLinkProps } from '@/lib/market-ref/link'
import {
  formatAmount,
  formatCompactUsd,
  formatPrice,
  formatTokenPrice,
} from '@/lib/format-price'

/** The one size this pane quotes. The three-size grid lives on the pool desk. */
const IMPACT_SIZES = [10_000] as const
/** A day in quarter hours: this chart is wide enough to show them. */
const DAY_IN_QUARTERS = { timeframe: '15m', limit: 96 }
const PRESSURE_WINDOW_MS = 60 * 60_000

/**
 * Swaps listed, in a column of ordinary height and in a tall one. The tape pane
 * on the pair board is where a reader goes to scroll two hundred of them.
 */
const SWAP_ROWS = 5
const SWAP_ROWS_TALL = 10
const TALL = { height: 940 }

/**
 * Dust floor for that list, in USD.
 *
 * Not a filter on the data, which is why it lives here and not in the query:
 * the pressure bar above still sums every swap, and the tape pane on the pair
 * board still lists every swap. It is a filter on A FEW ROWS. A busy Solana
 * pool takes hundreds of sub-cent arbitrage probes a minute, and a window this
 * short filled up with rows reading "$0" while the trades that moved the price
 * scrolled past behind them.
 */
const MIN_SWAP_USD = 1

export function PoolDetailPane() {
  const { t } = useTranslation()
  const pool = useDexDiscoveryStore((s) => s.selectedPool)
  const chain = useDexDiscoveryStore((s) => s.chain)
  const pairKey = pool ? poolPairKey(pool) : undefined

  // The map's own listing, read at the identical key so this costs no request:
  // it is what decides whether "no pool selected" means "pick one" or "the map
  // beside you has not answered yet". Inviting a pick from a pane that is
  // still loading, or that the provider refused, is the board telling the
  // reader to do something it has made impossible.
  const listing = usePoolListing(chain, !pool, DISCOVERY_POOL_LISTING)

  // Pinned to the selected pool's own address, not re-resolved from the pair:
  // the map row already identified it, and the resolver would spend a request
  // to maybe pick a different pool for the same two tokens.
  const { stats, isLoading, error, throttled, retrying, filledBy } =
    usePoolStats(pool?.market, pairKey, true, pool?.address)

  // Identical arguments to the flow pane's call, which is the whole point: the
  // two panes share one react-query entry and this one costs no request.
  const {
    trades,
    isLoading: swapsLoading,
    error: swapsError,
  } = usePoolTrades(pool?.market, pairKey, {
    enabled: Boolean(pool),
    poolAddress: pool?.address,
  })

  const [impact] = usePriceImpactTiers(
    pool?.market,
    pairKey,
    stats,
    Boolean(pool),
    IMPACT_SIZES,
  )

  const pressure = useMemo(() => {
    const now = Date.now()
    const { buyUsd, sellUsd } = sumFlowSince(trades, now - PRESSURE_WINDOW_MS)
    if (buyShare(buyUsd, sellUsd) === null) return null
    return {
      buyUsd,
      sellUsd,
      minutes: flowWindowMinutes(flowScale(trades, now)),
    }
  }, [trades])

  const [order, setOrder] = useState<'biggest' | 'latest'>('biggest')
  const [roomRef, tall] = useRoom(TALL)
  const swaps = useMemo(() => {
    const real = trades.filter((trade) => trade.amountUsd >= MIN_SWAP_USD)
    if (order === 'biggest') real.sort((a, b) => b.amountUsd - a.amountUsd)
    return real.slice(0, tall ? SWAP_ROWS_TALL : SWAP_ROWS)
  }, [trades, order, tall])

  if (!pool) {
    if (listing.isLoading || listing.retrying) {
      return <PoolDetailSkeleton />
    }
    return (
      <PaneEmpty
        icon={Info}
        title={
          listing.error
            ? t('poolDetail.unavailableTitle')
            : t('poolDetail.emptyTitle')
        }
        body={
          listing.error
            ? // Deliberately the pool map's sentence: the two panes are
              // describing the same refusal, and two wordings for it read as
              // two different problems.
              listing.throttled
              ? listing.error
              : t('poolMap.unavailableBody')
            : t('poolDetail.emptyBody')
        }
      />
    )
  }

  // Live pool state where we have it, the map row's own figures until then.
  // `live` is what the footer reads: the same six numbers mean different things
  // depending on whether a provider just measured the pool or the map listed it
  // five minutes ago, and only one of those is worth holding a spinner over.
  const view = poolDetailView(stats, pool.listed)

  const turnover = volumeToTvl(view.volume24hUsd, view.reserveUsd)
  const reserveUsd = measurableReserveUsd(view.reserveUsd)
  const change = view.change24hPct
  const change1h = view.change1hPct
  const venue = titleCaseVenue(pool.dexName)
  const chainName = dexChain(pool.market)?.displayName ?? null
  const impactPct = impact?.impact ?? null
  const tier = impactTier(impactPct)
  const age = formatPoolAge(view.createdAt, t)
  const price =
    view.priceUsd === null
      ? '—'
      : // Cents are enough from ten dollars up; under it a pool's price is told
        // apart in the decimals.
        view.priceUsd >= 10
        ? (formatMoneyPrecise(view.priceUsd, 'USD') ?? '—')
        : formatPrice(view.priceUsd)
  const sides = view.trades24h
  const tradeCount = sides ? sides.buys + sides.sells : 0
  // Once a read has failed, say so and keep saying so: the retry that is
  // already scheduled does not make "loading" the truer of the two.
  const loading = !view.live && !error && (isLoading || retrying)
  const baseSymbol = stats?.baseSymbol ?? pool.baseSymbol ?? ''
  const quoteSymbol = stats?.quoteSymbol ?? pool.quoteSymbol ?? ''
  const hasReserves = view.baseReserve !== null || view.quoteReserve !== null
  // Only where the quote is not a dollar. On a USDC pool the two prices are the
  // same number twice; on the SOL-quoted pools that fill a Solana map it is the
  // denominator every quote, chart and swap on that chain is actually in.
  const quotePrice =
    view.priceInQuote !== null &&
    quoteSymbol &&
    (view.quotePriceUsd === null || Math.abs(view.quotePriceUsd - 1) > 0.02)
      ? view.priceInQuote
      : null
  const poolUrl = explorerAddressUrl(pool.market, pool.address)

  return (
    <div className="flex h-full min-h-0 flex-col" ref={roomRef}>
      <PaneHeaderMetric>
        {loading ? t('poolDetail.loading') : chainName}
      </PaneHeaderMetric>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex shrink-0 items-start justify-between gap-3 pt-1">
          <div className="min-w-0">
            <p className="truncate font-display text-2xl leading-[1.1] font-semibold tracking-[-0.04em]">
              {pool.name}
            </p>
            <p className="mt-1 flex items-center gap-2 text-[12.5px] text-muted-foreground">
              <span className="truncate">
                {venue && chainName
                  ? t('poolDetail.venueChain', { venue, chain: chainName })
                  : (venue ?? chainName ?? '')}
              </span>
              {/* The pool's own page on the chain explorer: who holds it, what
                  else it has done, and whether the contract is what it claims.
                  An address rather than a word, because that is what a reader
                  compares against a scanner tab they already have open. */}
              {poolUrl ? (
                <a
                  className="inline-flex shrink-0 items-center gap-1 font-mono text-[11.5px] transition-colors hover:text-foreground"
                  href={poolUrl}
                  rel="noreferrer noopener"
                  target="_blank"
                  title={t('poolDetail.openPool')}
                >
                  {truncateAddress(pool.address, 4, 4)}
                  <ExternalLink aria-hidden className="size-3 shrink-0" />
                </a>
              ) : null}
            </p>
          </div>
          {/* The map row that selected this pool teaches the token directory
              what its base is called, so the address resolves to a ticker and
              the ticker to a logo. */}
          <PairLogo
            assetClass="dex"
            base={pool.baseAddress ?? pool.baseSymbol ?? pool.name}
            market={pool.market}
            quote={quoteSymbol}
            size="sm"
          />
        </div>

        {/* As large as its digits allow: a memecoin priced in ten-thousandths
            of a cent has twice the characters of SOL and the same column. */}
        <p
          className="-ml-[0.045em] mt-3 shrink-0 truncate font-display leading-none font-semibold tracking-[-0.05em] tabular-nums"
          style={{
            fontSize: `clamp(24px, ${(165 / Math.max(price.length, 5)).toFixed(1)}cqi, 58px)`,
          }}
        >
          {price}
        </p>
        {change !== null || change1h !== null ? (
          <div className="mt-2 flex shrink-0 flex-wrap items-baseline gap-x-4 gap-y-1">
            {change !== null ? (
              <Move label={t('poolDetail.day')} value={change} />
            ) : null}
            {/* Only from the live read: a listing row publishes no 1h move, so
                this is absent rather than zero until the pool read lands. */}
            {change1h !== null ? (
              <Move label={t('poolDetail.hour')} value={change1h} />
            ) : null}
          </div>
        ) : null}

        {/* `allowWildcardProvider` is what makes it draw at all: no connector
            declares history for a chain, so the strict venue probe resolves
            nothing for a pool. */}
        <MiniPriceChart
          allowWildcardProvider
          area
          className="mt-4 h-[84px] w-full"
          historyWindow={DAY_IN_QUARTERS}
          market={pool.market}
          pair={pairKey}
          poolAddress={pool.address}
        />

        {/* What the figures below are, when they are not the live pool read.
            Saying nothing would present a listing snapshot as pool state. */}
        {!view.live && error ? (
          <p className={cn(PANE_FOOTNOTE, 'mt-3 shrink-0 leading-relaxed')}>
            {throttled ? error : t('poolDetail.stateUnavailable')}
          </p>
        ) : null}

        <dl className="mt-[18px] grid shrink-0 grid-cols-2 gap-x-3.5 gap-y-4 @min-[460px]/pane:grid-cols-3">
          <Stat
            label={t('poolDetail.volume24h')}
            value={
              view.volume24hUsd != null
                ? formatCompactUsd(view.volume24hUsd)
                : null
            }
          />
          <Stat
            label={t('poolDetail.liquidity')}
            value={reserveUsd !== null ? formatCompactUsd(reserveUsd) : null}
          />
          {sides ? (
            <Stat
              label={t('poolDetail.trades24h')}
              value={tradeCount.toLocaleString()}
            />
          ) : null}
          <Stat
            label={t('poolDetail.turnover')}
            value={
              turnover !== null
                ? t('poolDetail.turnoverValue', { value: turnover.toFixed(1) })
                : null
            }
          />
          {age ? <Stat label={t('poolDetail.poolAge')} value={age} /> : null}
          {view.fdvUsd != null ? (
            <Stat
              label={t('poolDetail.fdv')}
              value={formatCompactUsd(view.fdvUsd)}
            />
          ) : null}
        </dl>

        {sides && tradeCount > 0 ? (
          <div className="mt-[18px] shrink-0">
            <Caption>{t('poolDetail.tradesSides')}</Caption>
            <div aria-hidden className="mt-2 flex h-3 gap-[3px]">
              <span
                className="fill-grow rounded bg-up"
                style={{
                  width: `${((sides.buys / tradeCount) * 100).toFixed(1)}%`,
                }}
              />
              <span className="flex-1 rounded bg-down" />
            </div>
            <div className="mt-[7px] flex justify-between gap-2 font-mono text-[12.5px] leading-none font-medium tabular-nums">
              <span className="truncate text-up">
                {t('poolDetail.buysCount', {
                  value: sides.buys.toLocaleString(),
                })}
              </span>
              <span className="truncate text-down">
                {t('poolDetail.sellsCount', {
                  value: sides.sells.toLocaleString(),
                })}
              </span>
            </div>
          </div>
        ) : null}

        <Rule />
        <div className="flex shrink-0 items-center gap-0.5">
          <h3 className="mr-auto text-[13px] font-medium">
            {t('poolDetail.swaps')}
          </h3>
          {(['biggest', 'latest'] as const).map((key) => (
            <button
              aria-pressed={order === key}
              className={cn(PICK, 'h-6 px-2 text-xs', order === key && PICK_ON)}
              key={key}
              onClick={() => setOrder(key)}
              type="button"
            >
              {key === 'biggest'
                ? t('poolDetail.swapsBiggest')
                : t('poolDetail.swapsLatest')}
            </button>
          ))}
        </div>
        {swaps.length > 0 ? (
          <div className="mt-1 shrink-0">
            {swaps.map((trade) => (
              <SwapRow key={trade.id} market={pool.market} trade={trade} />
            ))}
          </div>
        ) : (
          // The flow pane's own sentences, because it is the same read: two
          // wordings for one outage read as two separate problems.
          <p className={cn(PANE_FOOTNOTE, 'mt-1.5 shrink-0')}>
            {swapsError
              ? t('liquidityFlow.swapsUnavailableTitle')
              : swapsLoading
                ? t('liquidityFlow.loadingLabel')
                : t('liquidityFlow.emptyTitle')}
          </p>
        )}

        <Rule />
        <dl className="flex shrink-0 flex-col gap-2 pb-3 text-[12.5px]">
          <StatLine
            label={t('poolDetail.priceImpact10k')}
            tone={
              tier === 'low'
                ? 'up'
                : tier === 'moderate'
                  ? 'caution'
                  : tier === 'high'
                    ? 'down'
                    : 'plain'
            }
            value={
              impactPct !== null ? `${(impactPct * 100).toFixed(2)}%` : null
            }
          />
          {view.feeTier != null ? (
            <StatLine
              label={t('poolDetail.feeTier')}
              value={`${(view.feeTier * 100).toFixed(2)}%`}
            />
          ) : null}
          {quotePrice !== null ? (
            <StatLine
              label={t('poolDetail.priceInQuote', { symbol: quoteSymbol })}
              value={formatTokenPrice(quotePrice)}
            />
          ) : null}
          {view.volume1hUsd != null ? (
            <StatLine
              label={t('poolDetail.volume1h')}
              value={formatCompactUsd(view.volume1hUsd)}
            />
          ) : null}
          {pressure ? (
            <StatLine
              label={
                pressure.minutes === 60
                  ? t('poolDetail.pressure1h')
                  : t('poolDetail.pressureMinutes', {
                      count: pressure.minutes,
                    })
              }
              value={
                <Sides buyUsd={pressure.buyUsd} sellUsd={pressure.sellUsd} />
              }
            />
          ) : null}
          {/* Not derived from the swap feed like the line above: that window
              is an hour, and a 24h figure summed from a tape the provider
              truncates would be a smaller number wearing a bigger label. */}
          {view.buyVolume24hUsd != null && view.sellVolume24hUsd != null ? (
            <StatLine
              label={t('poolDetail.flow24h')}
              value={
                <Sides
                  buyUsd={view.buyVolume24hUsd}
                  sellUsd={view.sellVolume24hUsd}
                />
              }
            />
          ) : null}
          {/* Both sides in token units, which is the figure an LP and a large
              taker actually size against. Only DexScreener publishes them in a
              browser, filled in behind the primary answer, so the line is
              absent rather than dashed wherever nobody measured it. */}
          {hasReserves ? (
            <StatLine
              label={t('poolDetail.reserves')}
              value={[
                view.baseReserve !== null &&
                  `${formatAmount(view.baseReserve)} ${baseSymbol}`.trim(),
                view.quoteReserve !== null &&
                  `${formatAmount(view.quoteReserve)} ${quoteSymbol}`.trim(),
              ]
                .filter(Boolean)
                .join(' / ')}
            />
          ) : null}
          {filledBy ? (
            <p className="text-xs text-muted-foreground">
              {t('poolDetail.filledBy', { provider: providerLabel(filledBy) })}
            </p>
          ) : null}
        </dl>
      </div>

      {pairKey ? (
        <Link
          {...chartLinkProps({
            cls: 'dex',
            market: pool.market,
            id: normalizeInstrumentId('dex', pairKey),
          })}
          className="mt-2.5 flex h-12 shrink-0 items-center justify-center gap-2.5 rounded-xl bg-field-iris px-3 font-display text-[17px] font-semibold tracking-[-0.02em] text-ink transition-[scale,filter] outline-hidden hover:brightness-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-[0.98]"
        >
          <ChartCandlestick
            aria-hidden
            className="size-[18px] shrink-0"
            strokeWidth={2.25}
          />
          <span className="truncate">{t('poolDetail.openChart')}</span>
        </Link>
      ) : null}
    </div>
  )
}

/** The board's own hairline, between two kinds of figures. */
function Rule() {
  return <div aria-hidden className="my-3 h-px shrink-0 bg-(--pane-rule)" />
}

/** A move and the window it covers. The sign is always drawn. */
function Move({ value, label }: { value: number; label: string }) {
  return (
    <span className="flex items-baseline gap-1.5">
      <Figure
        className={cn(
          'text-[19px]',
          value > 0 ? 'text-up' : value < 0 ? 'text-down' : undefined,
        )}
      >
        {signedPct(value)}
      </Figure>
      <Caption>{label}</Caption>
    </span>
  )
}

/** One of the six figures under the chart. */
function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate">
        <Figure
          className={cn(
            'text-[19px]',
            value === null && 'text-muted-foreground',
          )}
        >
          {value ?? '—'}
        </Figure>
      </dd>
    </div>
  )
}

/** Dollars bought against dollars sold. */
function Sides({ buyUsd, sellUsd }: { buyUsd: number; sellUsd: number }) {
  return (
    <>
      <span className="text-up">{formatCompactUsd(buyUsd)}</span>
      <span className="text-muted-foreground"> / </span>
      <span className="text-down">{formatCompactUsd(sellUsd)}</span>
    </>
  )
}

/** `+7.03%` / `-1.20%`, the sign always drawn so the two moves line up. */
function signedPct(value: number): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(2)}%`
}

/** A label/value row that renders a dash only for a value we asked for. */
function StatLine({
  label,
  value,
  tone = 'plain',
}: {
  label: string
  value: React.ReactNode
  tone?: 'plain' | 'up' | 'down' | 'caution'
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="truncate text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'shrink-0 text-right font-mono tabular-nums',
          value === null && 'text-muted-foreground',
          value !== null && tone === 'up' && 'text-up',
          value !== null && tone === 'down' && 'text-down',
          value !== null && tone === 'caution' && 'text-caution',
        )}
      >
        {value ?? '—'}
      </dd>
    </div>
  )
}

/** One swap: which way, how much, who, when. */
function SwapRow({ trade, market }: { trade: PoolTrade; market: string }) {
  const { t } = useTranslation()
  const buy = trade.side === 'buy'
  const url = explorerAddressUrl(market, trade.wallet)

  return (
    <div className="grid h-[27px] grid-cols-[2.75rem_1fr_auto_auto] items-center gap-3 font-mono text-[12.5px] tabular-nums">
      <span className={cn('font-semibold', buy ? 'text-up' : 'text-down')}>
        {buy ? t('onchainTrades.buy') : t('onchainTrades.sell')}
      </span>
      <span className="truncate">{formatCompactUsd(trade.amountUsd)}</span>
      {url ? (
        <a
          className="text-muted-foreground transition-colors hover:text-foreground"
          href={url}
          rel="noreferrer noopener"
          target="_blank"
          title={t('poolDetail.openWallet')}
        >
          {truncateAddress(trade.wallet, 3, 3)}
        </a>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground">{clockTime(trade.ts)}</span>
    </div>
  )
}
