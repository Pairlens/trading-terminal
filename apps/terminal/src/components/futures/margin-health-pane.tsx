// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Margin Health — how much room the account has before the venue takes over.
 *
 * One section per connected futures account, because a margin ratio is an
 * ACCOUNT fact: cross margin pools every position against one balance, and a
 * single merged gauge across two exchanges would be a number neither of them
 * would liquidate on.
 *
 * The ratio is computed from maintenance over equity rather than read off the
 * venue's own `marginRatio` field, which the venues scale inconsistently (a
 * fraction on one, percent on another) with nothing in the payload to say
 * which. Where the venue's figure is the only one available it is normalised
 * and used, and the header says the source.
 */
import { useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { Gauge } from 'lucide-react'

import { cn } from '@pairlens/ui/lib/utils'
import type { NormalizedPosition } from '@pairlens/market-engine/types'

import type { FuturesAccountPositions } from '@/hooks/use-futures-positions'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { TrackBar } from '@/components/panes/figures'
import {
  PANE_TABLE_BODY,
  PaneEmpty,
  PaneErrorBanner,
} from '@/components/panes/pane-primitives'
import { useOptionalChartConfig } from '@/lib/chart-terminal-context'
import { formatCompactUsd } from '@/lib/format-price'
import {
  liquidationDistance,
  projectedMarginRatio,
} from '@/lib/futures/funding-math'
import {
  getBalances,
  subscribeBalances,
  venueBalanceCredentialKey,
} from '@/stores/balances-store'
import { useCredentialsStore } from '@/stores/credentials-store'
import {
  futuresAccountName,
  useFuturesAccounts,
  useFuturesPositions,
} from '@/hooks/use-futures-positions'
import { useFuturesFundingVenues } from '@/hooks/use-funding-rates'

/** Adverse moves the stress rows project. */
const STRESS_MOVES = [0.03, 0.06, 0.09] as const

/** Currencies that count as margin on a linear perp account. */
const SETTLE_CURRENCIES = new Set(['USDT', 'USDC', 'USD'])

/** Where the venue starts calling: the amber band on the gauge. */
const MARGIN_CALL_RATIO = 0.8

export function MarginHealthPane() {
  const { t } = useTranslation()
  const accounts = useFuturesAccounts()
  const { data: results, isPending } = useFuturesPositions(accounts)
  const status = useCredentialsStore((s) => s.status)
  const venues = useFuturesFundingVenues()
  const here = useOptionalChartConfig()?.market
  const balances = useSyncExternalStore(
    subscribeBalances,
    getBalances,
    getBalances,
  )

  if (accounts.length === 0) {
    // The exchange on screen, when it is one of them.
    const venue = venues.find((v) => v.market === here) ?? venues.at(0)
    if (!venue) {
      return (
        <PaneEmpty
          body={t('marginHealth.noVenueBody')}
          icon={Gauge}
          title={t('marginHealth.noVenueTitle')}
        />
      )
    }
    return (
      <PaneCredentialsRequired
        // Perp prices are public on every venue in the fleet; margin, leverage
        // and liquidation distance are not.
        kind="account"
        market={venue.market}
        state={status === 'sealed' ? 'sealed' : 'missing'}
        venueLabel={venue.label}
      />
    )
  }

  if (isPending) {
    return (
      <PaneEmpty
        body={t('funding.loading')}
        icon={Gauge}
        title={t('marginHealth.title')}
      />
    )
  }

  // Nothing open anywhere is one thing to say, not one for every account.
  if (results.every((r) => !r.error && r.positions.length === 0)) {
    return (
      <PaneEmpty
        body={t('marginHealth.flatAll')}
        icon={Gauge}
        title={t('futuresPositions.emptyTitle')}
      />
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto">
      {results.map((result) => (
        <AccountSection
          balances={balances}
          key={`${result.account.market}:${result.account.credentialId}`}
          multiple={results.length > 1}
          result={result}
        />
      ))}
    </div>
  )
}

// ── Pieces ────────────────────────────────────────────────────────────

type BalanceRow = ReturnType<typeof getBalances>[number]

function AccountSection({
  result,
  balances,
  multiple,
}: {
  result: FuturesAccountPositions
  balances: Array<BalanceRow>
  multiple: boolean
}) {
  const { t } = useTranslation()
  const health = useMemo(
    () => accountHealth(result, balances),
    [result, balances],
  )

  if (result.error) {
    return (
      <PaneErrorBanner
        message={result.error}
        venue={futuresAccountName(result.account)}
      />
    )
  }

  if (result.positions.length === 0) {
    return (
      <section className="flex flex-col gap-1">
        {multiple && <AccountLabel result={result} />}
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          {t('marginHealth.flatBody')}
        </p>
      </section>
    )
  }

  const ratio = health.ratio
  return (
    <section className="flex flex-col gap-3">
      {multiple && <AccountLabel result={result} />}

      <div>
        <p className={cn('flex items-baseline gap-2', ratioTone(ratio))}>
          <span className="font-display text-[42px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
            {ratio === null ? t('funding.na') : `${(ratio * 100).toFixed(1)}%`}
          </span>
          <span className="text-[12.5px] text-muted-foreground">
            {t('marginHealth.marginRatio')}
          </span>
        </p>
        {/* How much of the way to liquidation is gone, with the venue's own
            warning marked on it: a gauge shows the distance, not a mood. */}
        <div className="relative mt-3">
          <TrackBar fill={ratioFill(ratio)} percent={(ratio ?? 0) * 100} />
          <span
            aria-hidden
            className="absolute -inset-y-[3px] w-0.5 rounded-full bg-foreground/60"
            style={{ left: `${MARGIN_CALL_RATIO * 100}%` }}
          />
        </div>
        <div className="relative mt-1.5 flex justify-between text-xs text-muted-foreground">
          <span>{t('marginHealth.safe')}</span>
          <span
            className="absolute -translate-x-full pr-1.5 whitespace-nowrap"
            style={{ left: `${MARGIN_CALL_RATIO * 100}%` }}
          >
            {t('marginHealth.marginCall')}
          </span>
          <span>{t('marginHealth.liquidation')}</span>
        </div>
      </div>

      {/* Rows rather than tiles: three bordered boxes were a second card
          inside the column's own, and at pane width the labels wrapped. */}
      <div className="flex flex-col gap-1.5">
        <Stat
          label={t('marginHealth.equity')}
          value={
            health.equity === null ? null : formatCompactUsd(health.equity)
          }
        />
        <Stat
          label={t('marginHealth.maintenance')}
          value={
            health.maintenance === null
              ? null
              : formatCompactUsd(health.maintenance)
          }
        />
        <Stat
          label={t('marginHealth.liqDistance')}
          tone="caution"
          value={
            health.liqDistance === null
              ? null
              : `${(health.liqDistance * 100).toFixed(1)}%`
          }
        />
      </div>

      {health.equity !== null &&
        health.maintenance !== null &&
        health.notional > 0 && (
          <div className="flex flex-col gap-1.5">
            <p className="pt-1 text-[13px] font-medium">
              {t('marginHealth.stressLabel')}
            </p>
            {STRESS_MOVES.map((move) => {
              const projected = projectedMarginRatio({
                equity: health.equity!,
                maintenance: health.maintenance!,
                notional: health.notional,
                side: health.side,
                move,
              })
              const liquidated = projected !== null && projected >= 1
              return (
                <div className="flex h-6 items-center gap-2.5" key={move}>
                  <span className="w-10 shrink-0 font-mono text-xs tabular-nums">
                    -{(move * 100).toFixed(0)}%
                  </span>
                  <TrackBar
                    className="min-w-0 flex-1"
                    fill={ratioFill(projected)}
                    percent={(projected ?? 0) * 100}
                  />
                  <span
                    className={cn(
                      'w-20 shrink-0 text-right font-mono text-xs tabular-nums',
                      liquidated ? 'text-down' : 'text-muted-foreground',
                    )}
                  >
                    {projected === null
                      ? t('funding.na')
                      : liquidated
                        ? t('marginHealth.liquidated')
                        : t('marginHealth.ratioAfter', {
                            value: (projected * 100).toFixed(0),
                          })}
                  </span>
                </div>
              )
            })}
          </div>
        )}
    </section>
  )
}

function AccountLabel({ result }: { result: FuturesAccountPositions }) {
  return (
    <p className="truncate text-[13px] font-semibold">
      {result.account.venueLabel}{' '}
      <span className="font-normal text-muted-foreground">
        {result.account.accountLabel}
      </span>
    </p>
  )
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string
  value: string | null
  tone?: 'caution'
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="truncate text-[13px] text-muted-foreground">
        {label}
      </span>
      <span
        className={cn(
          'shrink-0 font-semibold',
          PANE_TABLE_BODY,
          tone === 'caution' && value !== null && 'text-caution',
          value === null && 'text-muted-foreground',
        )}
      >
        {value ?? t('funding.na')}
      </span>
    </div>
  )
}

// ── Health ────────────────────────────────────────────────────────────

type AccountHealth = {
  equity: number | null
  maintenance: number | null
  ratio: number | null
  liqDistance: number | null
  notional: number
  side: 'long' | 'short'
}

/**
 * The account's margin picture from whatever the venue actually filled in.
 *
 * Equity prefers the balance the connector streams for this credential, and
 * falls back to the collateral the venue stamped on the positions themselves —
 * on cross margin those are the same pool, and one of the two is always
 * present.
 */
export function accountHealth(
  result: FuturesAccountPositions,
  balances: Array<BalanceRow>,
): AccountHealth {
  const key = venueBalanceCredentialKey(
    result.account.credentialId,
    result.account.market,
  )
  let equity: number | null = null
  for (const balance of balances) {
    if (balance.credentialId !== key) continue
    if (!SETTLE_CURRENCIES.has(balance.currency.toUpperCase())) continue
    const total = Number(balance.total)
    if (!Number.isFinite(total)) continue
    equity = (equity ?? 0) + total
  }

  let maintenance: number | null = null
  let collateral: number | null = null
  let notional = 0
  let longNotional = 0
  let venueRatio: number | null = null
  let liqDistance: number | null = null

  for (const position of result.positions) {
    if (position.maintenanceMargin != null) {
      maintenance = (maintenance ?? 0) + position.maintenanceMargin
    }
    if (position.collateral != null) {
      collateral = (collateral ?? 0) + position.collateral
    }
    const size = positionNotional(position)
    notional += size
    if (position.side === 'long') longNotional += size
    if (position.marginRatio != null) {
      const normalized = normalizeRatio(position.marginRatio)
      if (
        normalized !== null &&
        (venueRatio === null || normalized > venueRatio)
      ) {
        venueRatio = normalized
      }
    }
    const distance = liquidationDistance(
      position.markPrice,
      position.liquidationPrice,
    )
    if (
      distance !== null &&
      (liqDistance === null || Math.abs(distance) < Math.abs(liqDistance))
    ) {
      liqDistance = distance
    }
  }

  const resolvedEquity = equity ?? collateral
  const ratio =
    resolvedEquity !== null && maintenance !== null && resolvedEquity > 0
      ? Math.min(maintenance / resolvedEquity, 1)
      : venueRatio

  return {
    equity: resolvedEquity,
    maintenance,
    ratio,
    liqDistance,
    notional,
    // The account's net lean, which is what a whole-account stress test moves
    // against. A hedged book nets out and the projection reads as gentle,
    // which is correct: it IS gentle.
    side: longNotional * 2 >= notional ? 'long' : 'short',
  }
}

/** ccxt venues disagree: some report a fraction, some a percentage. */
function normalizeRatio(value: number): number | null {
  if (!Number.isFinite(value) || value < 0) return null
  return value > 1 ? Math.min(value / 100, 1) : value
}

function positionNotional(position: NormalizedPosition): number {
  if (position.notionalUsd != null && Number.isFinite(position.notionalUsd)) {
    return Math.abs(position.notionalUsd)
  }
  if (position.markPrice == null) return 0
  return position.contracts * (position.contractSize ?? 1) * position.markPrice
}

function ratioTone(ratio: number | null): string {
  if (ratio === null) return 'text-muted-foreground'
  if (ratio >= MARGIN_CALL_RATIO) return 'text-down'
  if (ratio >= 0.5) return 'text-caution'
  return 'text-foreground'
}

function ratioFill(ratio: number | null): string {
  if (ratio === null || ratio < 0.5) return 'bg-foreground'
  return ratio >= MARGIN_CALL_RATIO ? 'bg-down' : 'bg-caution'
}
