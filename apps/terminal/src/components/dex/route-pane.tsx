// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How the aggregator would split the swap, so the slippage on the ticket has
 * a stated cause.
 *
 * The size is a PROBE, not the ticket's. The ticket owns its own amount and
 * this pane deliberately does not reach into it: `trade-entry-pane` publishes
 * no intent, and coupling a pane to another pane's internals is the kind of
 * seam that breaks the first time the ticket is refactored. So the pane quotes
 * a stated notional, says which one, and lets the reader change it. Wiring the
 * live ticket amount in is an integration follow-up (see the report), and when
 * it lands the only change here is where `sizeUsd` comes from.
 *
 * Everything shown is a real quote through the same `getRoute`/`quote`
 * endpoint an order would take. Nothing on this path signs.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Waypoints } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import { usePanePair } from '@pairlens/plugin-sdk'
import type { SwapRouteLeg } from '@pairlens/market-engine/types'

import { PaneEmpty, PaneErrorBanner } from '@/components/panes/pane-primitives'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { Caption, Figure, StatRow } from '@/components/panes/figures'
import { ShareBar } from '@/components/dex/dex-pane-primitives'
import { usePoolStats } from '@/hooks/use-pool-stats'
import { useSwapRoute } from '@/hooks/use-swap-route'
import { dexChain } from '@/lib/dex/chain-catalog'
import {
  impactTier,
  titleCaseVenue,
  usdToQuoteUnits,
} from '@/lib/dex/pool-math'
import { formatMoneyPrecise } from '@/lib/equities/company-format'
import { formatAmount, formatCompactUsd } from '@/lib/format-price'

/** Probe sizes the pane offers. The first is the default. */
const PROBE_USD = [1_000, 10_000, 100_000] as const

export function RoutePane() {
  const activePair = usePanePair()
  if (!activePair) return <PanePairPicker />
  return (
    <RoutePaneInner market={activePair.market} pairKey={activePair.pairKey} />
  )
}

function RoutePaneInner({
  market,
  pairKey,
}: {
  market: string
  pairKey: string
}) {
  const { t } = useTranslation()
  const chain = dexChain(market)
  const [sizeUsd, setSizeUsd] = useState<number>(PROBE_USD[0])

  // The pool's own quote-leg price is what turns a dollar probe into units of
  // the token being spent. Without it there is no honest size to quote.
  const {
    stats,
    isLoading: isPriceLoading,
    error: priceError,
  } = usePoolStats(market, pairKey, Boolean(chain))
  const size = usdToQuoteUnits(sizeUsd, stats?.quotePriceUsd ?? null)

  const {
    quote,
    isLoading: isQuoteLoading,
    noRoute,
    error,
  } = useSwapRoute({ market, pairKey, side: 'buy', size }, Boolean(chain))
  const isLoading = isQuoteLoading || (size === null && isPriceLoading)
  // Nobody said the token has no price. The provider did not answer.
  const priceUnanswered = size === null && priceError !== null

  const legs = useMemo(() => quote?.legs ?? [], [quote])
  const level = impactTier(quote?.priceImpact ?? null)

  if (!chain) {
    return (
      <PaneEmpty
        icon={Waypoints}
        title={t('swapRoute.notOnChainTitle')}
        body={t('swapRoute.notOnChainBody')}
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 pb-1.5">
        <span className="truncate text-xs text-muted-foreground">
          {t('swapRoute.probeLabel')}
        </span>
        <div className="flex shrink-0 gap-1">
          {PROBE_USD.map((usd) => (
            <button
              key={usd}
              type="button"
              onClick={() => setSizeUsd(usd)}
              aria-pressed={usd === sizeUsd}
              className={cn(PICK, usd === sizeUsd && PICK_ON)}
            >
              {formatCompactUsd(usd)}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="pt-2">
          <PaneErrorBanner venue={chain.displayName} message={error} />
        </div>
      ) : null}

      {quote ? (
        <div className="shrink-0 pt-1 pb-2">
          <Figure className="block truncate text-[28px] tracking-[-0.045em]">
            {formatAmount(quote.amountOut)} {quote.outputSymbol}
          </Figure>
          <Caption>{t('swapRoute.youReceive')}</Caption>
          <StatRow className="mt-1.5" label={t('swapRoute.priceImpact')}>
            <span
              className={cn(
                level === 'high' && 'text-down',
                level === 'moderate' && 'text-caution',
              )}
            >
              {quote.priceImpact === null
                ? '--'
                : `${(quote.priceImpact * 100).toFixed(2)}%`}
            </span>
          </StatRow>
          {quote.gasUsd !== null ? (
            <StatRow label={t('swapRoute.networkFee')}>
              {formatMoneyPrecise(quote.gasUsd, 'USD')}
            </StatRow>
          ) : null}
        </div>
      ) : null}

      {legs.length === 0 ? (
        <PaneEmpty
          icon={Waypoints}
          title={
            isLoading
              ? t('swapRoute.loadingTitle')
              : !priceUnanswered && (noRoute || size === null)
                ? t('swapRoute.noRouteTitle')
                : t('swapRoute.emptyTitle')
          }
          body={
            isLoading
              ? t('swapRoute.loadingBody')
              : priceUnanswered
                ? t('poolStats.emptyBody')
                : size === null
                  ? t('swapRoute.noQuotePriceBody')
                  : t('swapRoute.noRouteBody')
          }
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto py-1.5">
          {legs.map((leg, index) => (
            <RouteLegRow
              key={`${leg.venue}-${index}`}
              leg={leg}
              outputSymbol={quote?.outputSymbol ?? ''}
              tone={index === 0 ? 'accent' : 'muted'}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function RouteLegRow({
  leg,
  outputSymbol,
  tone,
}: {
  leg: SwapRouteLeg
  outputSymbol: string
  tone: 'accent' | 'muted'
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="truncate text-[13px] font-medium">
          {titleCaseVenue(leg.venue)}
        </span>
        <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
          {leg.amountOut === null
            ? ''
            : `${formatAmount(leg.amountOut)} ${outputSymbol}`}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <ShareBar fraction={leg.share} tone={tone} />
        </div>
        <span className="w-9 shrink-0 text-right font-mono text-xs text-muted-foreground tabular-nums">
          {`${Math.round(leg.share * 100)}%`}
        </span>
      </div>
    </div>
  )
}
