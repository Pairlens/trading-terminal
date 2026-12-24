// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Net taker flow through the selected pool, a few minutes at a time.
 *
 * Named carefully, because the obvious reading is wrong. Neither data provider
 * has a liquidity-flow endpoint, so nothing here measures LP deposits or
 * withdrawals — what it measures is the money that CROSSED the pool: buy
 * notional minus sell notional per bucket, derived from the same swap feed the
 * tape shows. That is a real, checkable number, and it is the one that moves
 * price. A reserve delta would need a source that does not exist, and
 * inventing one is how a pane starts lying about a pool draining.
 *
 * The design's version of this pane charts net liquidity added per CHAIN and
 * lists the biggest moves across all of them. Neither figure has a source: no
 * provider sells a signed liquidity delta at any grain. So the pane draws the
 * signed number that IS real, scoped to the pool the board has selected, and
 * nothing on it claims to know about liquidity being added or pulled.
 *
 * The biggest single swaps are the evidence behind the bars. They sit beside
 * the chart in a wide pane and under it in a tall one; on the Discovery board
 * it is neither, and the pool detail next to it lists the same swaps.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Waves } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type { PoolTrade } from '@pairlens/shared/instrument-types'

import { PANE_FOOTNOTE, PaneEmpty } from '@/components/panes/pane-primitives'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { LiquidityFlowSkeleton } from '@/components/dex/dex-skeletons'
import {
  DISCOVERY_POOL_LISTING,
  usePoolListing,
  usePoolTrades,
} from '@/hooks/use-pool-stats'
import { useRoom } from '@/hooks/use-room'
import { useDexDiscoveryStore } from '@/lib/dex/discovery-store'
import { clockTime } from '@/lib/dex/clock'
import {
  bucketNetFlow,
  flowScale,
  flowWindowMinutes,
  peakAbsNet,
  sumFlowSince,
  truncateAddress,
} from '@/lib/dex/pool-math'
import { formatCompactUsd } from '@/lib/format-price'
import { poolPairKey } from '@/lib/dex/pool-pair'

/** Largest swaps listed beside or under the bars. */
const TOP_SWAPS = 6
/** Every fourth bar gets a clock label. One under each would be a smear. */
const AXIS_LABEL_EVERY = 4
const HOUR_MS = 60 * 60_000
/** The chart keeps this much for itself before anything else gets a place. */
const ROOM_FOR_SWAPS = { height: 340 }
const ROOM_FOR_NOTE = { height: 170 }

/** Wallets are truncated hard here: the column is a quarter of a docked pane. */
const WALLET_LEAD = 4
const WALLET_TAIL = 4

export function LiquidityFlowPane() {
  const { t, i18n } = useTranslation()
  const pool = useDexDiscoveryStore((s) => s.selectedPool)
  const chain = useDexDiscoveryStore((s) => s.chain)

  // Same listing the map reads, same query key, no extra request. See the pool
  // detail pane: "pick a pool" is only honest once there are pools to pick.
  const listing = usePoolListing(chain, !pool, DISCOVERY_POOL_LISTING)

  const pairKey = pool ? poolPairKey(pool) : undefined
  // Pinned to the selected pool's address. A tape is evidence about ONE pool,
  // and re-resolving the pair can hand back the deepest pool for the same two
  // tokens — bars that disagree with the tile the reader clicked.
  const { trades, isLoading, error, throttled, retrying } = usePoolTrades(
    pool?.market,
    pairKey,
    { enabled: Boolean(pool), poolAddress: pool?.address },
  )

  const { buckets, scale, minutes, netTotal } = useMemo(() => {
    const now = Date.now()
    const fit = flowScale(trades, now)
    const { buyUsd, sellUsd } = sumFlowSince(trades, now - HOUR_MS)
    return {
      scale: fit,
      buckets: bucketNetFlow(trades, fit.bucketMs, fit.bucketCount, now),
      minutes: flowWindowMinutes(fit),
      netTotal: buyUsd - sellUsd,
    }
  }, [trades])
  const peak = peakAbsNet(buckets)
  const step = new Intl.NumberFormat(i18n.language, {
    style: 'unit',
    unit: scale.bucketMs < 60_000 ? 'second' : 'minute',
    unitDisplay: 'long',
  }).format(scale.bucketMs / (scale.bucketMs < 60_000 ? 1000 : 60_000))

  const biggest = useMemo(
    () =>
      trades
        .slice()
        .sort((a, b) => b.amountUsd - a.amountUsd)
        .slice(0, TOP_SWAPS),
    [trades],
  )

  const [tallRef, tall] = useRoom(ROOM_FOR_SWAPS)
  const [noteRef, note] = useRoom(ROOM_FOR_NOTE)
  const measure = useCallback(
    (el: HTMLElement | null) => {
      tallRef(el)
      noteRef(el)
    },
    [tallRef, noteRef],
  )

  if (!pool) {
    // A chart-shaped placeholder rather than a sentence about the pane beside
    // this one. The map now seeds a selection off its FIRST page instead of
    // waiting for the whole depth walk, so this state lasts a beat rather than
    // the ten seconds it used to — and what follows it is this exact layout
    // with real bars in it, so nothing moves when the tape lands.
    if (listing.isLoading || listing.retrying) {
      return <LiquidityFlowSkeleton />
    }
    return (
      <PaneEmpty
        icon={Waves}
        title={
          listing.error
            ? t('liquidityFlow.unavailableTitle')
            : t('liquidityFlow.noPoolTitle')
        }
        body={
          listing.error
            ? // The pool map's sentence, for the same refusal. See pool-detail.
              listing.throttled
              ? listing.error
              : t('poolMap.unavailableBody')
            : t('liquidityFlow.noPoolBody')
        }
      />
    )
  }

  return (
    <div className="flex h-full flex-col" ref={measure}>
      {/* Which pool, and the hour's signed total. Both belong beside the pane's
          name rather than in a strip of their own. */}
      <PaneHeaderMetric>
        {pool.name}
        {trades.length > 0 ? (
          <>
            <b
              className={cn(
                'mr-1.5 ml-3 font-display text-[15px] font-semibold tracking-[-0.02em]',
                netTotal >= 0 ? 'text-up' : 'text-down',
              )}
            >
              {netTotal >= 0 ? '+' : '-'}
              {formatCompactUsd(Math.abs(netTotal))}
            </b>
            {minutes === 60
              ? t('liquidityFlow.lastHour')
              : t('liquidityFlow.lastMinutes', { count: minutes })}
          </>
        ) : null}
      </PaneHeaderMetric>

      {trades.length === 0 && !error && (isLoading || retrying) ? (
        <LiquidityFlowSkeleton poolName={pool.name} />
      ) : trades.length === 0 ? (
        // Two outcomes, two sentences, and the loading one has already been
        // taken by the skeleton above. "No swaps yet" used to be shown for all
        // three, which on a rate-limited provider told the reader a pool doing
        // eight figures a day had gone quiet — the one reading of an empty flow
        // chart that is never recoverable by waiting.
        //
        // The failure OUTRANKS the retry, and that ordering is the whole
        // point. This tape polls every fifteen seconds and a refused cycle
        // takes longer than that to give up, so a pane that drew a skeleton
        // whenever an attempt was in flight would spend its whole life
        // claiming to load and never once say what was wrong. The skeleton is
        // only honest before the first failure, which is what the `!error`
        // guard on it says.
        <PaneEmpty
          icon={Waves}
          title={
            error
              ? t('liquidityFlow.swapsUnavailableTitle')
              : t('liquidityFlow.emptyTitle')
          }
          body={
            error
              ? throttled
                ? error
                : t('liquidityFlow.swapsUnavailableBody')
              : t('liquidityFlow.emptyBody')
          }
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-x-5 gap-y-3 @min-[900px]/pane:flex-row">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Bars grow from a shared midline so a sell-heavy bucket reads as
                below zero rather than as a shorter buy. */}
            <div
              aria-label={t('liquidityFlow.chartLabel', {
                from: clockTime(buckets[0].ts),
                to: clockTime(buckets[buckets.length - 1].ts + scale.bucketMs),
              })}
              className="relative flex min-h-0 flex-1 items-stretch gap-[0.8%] before:absolute before:inset-x-0 before:top-1/2 before:h-px before:bg-border"
              role="img"
            >
              {buckets.map((bucket) => (
                <FlowBar
                  fraction={peak > 0 ? Math.abs(bucket.netUsd) / peak : 0}
                  key={bucket.ts}
                  title={t('liquidityFlow.bucketTooltip', {
                    buy: formatCompactUsd(bucket.buyUsd),
                    sell: formatCompactUsd(bucket.sellUsd),
                  })}
                  up={bucket.netUsd >= 0}
                />
              ))}
            </div>

            {/* A bucket chart with no clock under it reads as "recently" and
                nothing more. */}
            <div className="mt-1.5 flex h-3 gap-[0.8%]">
              {buckets.map((bucket, index) => (
                <span
                  className="flex min-w-0 flex-1 justify-center font-mono text-[11px] leading-3 whitespace-nowrap text-muted-foreground"
                  key={bucket.ts}
                >
                  {index % AXIS_LABEL_EVERY === 1
                    ? clockTime(bucket.ts, scale.bucketMs < 60_000)
                    : ''}
                </span>
              ))}
            </div>

            {note ? (
              <p className={cn(PANE_FOOTNOTE, 'mt-2 truncate')}>
                {t('liquidityFlow.axisNote', { step })}
              </p>
            ) : null}
          </div>

          <div
            className={cn(
              'min-w-0 shrink-0 @min-[900px]/pane:block @min-[900px]/pane:w-[280px]',
              !tall && 'hidden',
            )}
          >
            <p className="mb-1 text-[12.5px] font-medium">
              {t('liquidityFlow.biggestLabel')}
            </p>
            <div className="grid gap-x-6 @min-[520px]/pane:grid-cols-2 @min-[900px]/pane:grid-cols-1">
              {biggest.map((trade) => (
                <BiggestSwapRow key={trade.id} trade={trade} />
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** One five-minute bucket, above the line or under it. */
function FlowBar({
  fraction,
  up,
  title,
}: {
  fraction: number
  up: boolean
  title: string
}) {
  return (
    <span className="group/bar relative min-w-0 flex-1" title={title}>
      {fraction > 0 ? (
        <span
          className={cn(
            'absolute inset-x-0 rounded-[3px] transition-[height] duration-500 ease-out group-hover/bar:brightness-110 motion-reduce:transition-none',
            up ? 'bottom-1/2 bg-up' : 'top-1/2 bg-down',
          )}
          style={{ height: `max(2px, ${(fraction * 50).toFixed(1)}%)` }}
        />
      ) : null}
    </span>
  )
}

function BiggestSwapRow({ trade }: { trade: PoolTrade }) {
  const { t } = useTranslation()
  const buy = trade.side === 'buy'
  // Truncated at both ends, and only ever a raw address: a swap feed publishes
  // a signer, not a name.
  const wallet = truncateAddress(trade.wallet, WALLET_LEAD, WALLET_TAIL)

  return (
    <div className="grid h-[27px] grid-cols-[2.75rem_1fr_auto] items-center gap-2 font-mono text-[12.5px] tabular-nums">
      <span className={cn('font-semibold', buy ? 'text-up' : 'text-down')}>
        {buy ? t('onchainTrades.buy') : t('onchainTrades.sell')}
      </span>
      <span className="truncate">{formatCompactUsd(trade.amountUsd)}</span>
      <span className="text-muted-foreground">{wallet || '--'}</span>
    </div>
  )
}
