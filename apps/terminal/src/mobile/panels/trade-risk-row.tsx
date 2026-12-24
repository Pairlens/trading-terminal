// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Risk used 1.6% of 2.0% cap", one line of the ticket's figures, and the card
 * that takes the button's place when that is more than the user allows.
 *
 * The line is first-class: the desk carries a persistent risk bar, and a phone
 * that quietly drops it would be the one surface where a user cannot see how
 * big the order they are about to place actually is.
 *
 * The numbers are the real ones. `orderNotionalUsd` + `evaluatePositionSize`
 * are the same pure functions the guarded order path enforces with
 * (`market-data-provider`), and the cap is the user's own `maxPositionSize`.
 * This row is therefore a preview of a decision that is made elsewhere — it can
 * never be the thing that permits an order, only the thing that explains one.
 *
 * When no cap is configured the row still renders: the share of the portfolio
 * an order represents is worth knowing whether or not a limit is set on it.
 *
 * The row calls `useTradeRisk` ITSELF rather than taking a computed verdict.
 * `usePortfolioValue` opens one ticker subscription per held asset and bumps
 * state on every tick of every one of them; owned by the ticket, that woke the
 * whole 900-line form — and the fields the user is typing into — at socket
 * rate, which is exactly what the ticket's `LivePriceProbe` exists to prevent.
 * Owned here, the ticks re-render one 12px line. The props are all scalars, so
 * `memo` actually compares them (a verdict object never matched), and the one
 * fact the ticket needs back — whether risk BLOCKS the order — is reported
 * through `onBlocksChange`, which only fires when the answer changes.
 */
import { memo, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { PRESS } from '../primitives/press'
import {
  evaluatePositionSize,
  lowerToLimit,
  orderNotionalUsd,
} from '@/lib/risk/position-size'
import { haptic } from '@/lib/haptics'
import { usePortfolioValue } from '@/hooks/use-portfolio-value'
import { useRiskConfigStore } from '@/stores/risk-config-store'

export type TradeRiskVerdict = {
  /** Order notional as a percent of portfolio, or null when unpriceable. */
  ratioPct: number | null
  /** The user's maxPositionSize, in percent. 0 when no cap is configured. */
  capPct: number
  /** Over the cap. */
  exceeds: boolean
  /** Over the cap AND the configured action refuses the order. */
  blocks: boolean
}

export type TradeRiskInput = {
  pairKey: string
  side: 'buy' | 'sell'
  /** The amount as typed. */
  size: number
  /** True when the amount is denominated in the quote currency. */
  quoteDenominated: boolean
  /** Limit/stop price, or the live price for a market order. */
  price: number | null
  /** Scopes the portfolio to the account this ticket would trade from. */
  credentialId?: string
  /**
   * Base units per contract, on a perp ticket. Absent for spot, and absent
   * means the caller does not know — which is also right for every venue whose
   * contract IS one unit of the base. Without it a KuCoin count of 0.001 BTC
   * contracts is priced as if each were a whole BTC, and this row reports a
   * thousand times the real exposure.
   */
  contractSize?: number
}

export function useTradeRisk(input: TradeRiskInput): TradeRiskVerdict {
  const { totalValueUsd, priceUsd } = usePortfolioValue(input.credentialId)
  const capPct = useRiskConfigStore((s) => s.maxPositionSize)
  const action = useRiskConfigStore((s) => s.positionSizeAction)

  const notionalUsd = orderNotionalUsd(
    {
      pair: input.pairKey,
      size: input.size,
      quoteDenominated: input.quoteDenominated,
      price: input.price,
      ...(input.contractSize != null
        ? { contractSize: input.contractSize }
        : {}),
    },
    priceUsd,
  )

  // evaluatePositionSize fails open (an unknown price never blocks a real
  // order), so the display ratio is computed separately — "we could not price
  // this" and "this is 0% of your portfolio" are different statements.
  const { exceeds } = evaluatePositionSize(notionalUsd, totalValueUsd, capPct)
  const ratioPct =
    notionalUsd != null && totalValueUsd > 0
      ? (notionalUsd / totalValueUsd) * 100
      : null

  const blocks =
    exceeds &&
    (action === 'block_all' ||
      (action === 'block_buys' && input.side === 'buy'))

  return { ratioPct, capPct, exceeds, blocks }
}

export type TradeRiskRowProps = TradeRiskInput & {
  /**
   * Fired when the verdict's `blocks` flips. The ticket disables its confirm
   * on it; passing a `useState` setter keeps the identity stable and makes a
   * repeat of the same answer a no-op render.
   */
  onBlocksChange: (blocks: boolean) => void
}

export const TradeRiskRow = memo(function TradeRiskRow({
  onBlocksChange,
  ...input
}: TradeRiskRowProps) {
  const { t } = useTranslation()
  const { ratioPct, capPct, exceeds, blocks } = useTradeRisk(input)

  useEffect(() => {
    onBlocksChange(blocks)
  }, [blocks, onBlocksChange])

  // Unmounting the row must not leave the ticket permanently blocked: the
  // verdict it reported dies with it.
  useEffect(() => {
    return () => onBlocksChange(false)
  }, [onBlocksChange])

  const used = ratioPct == null ? '--' : `${ratioPct.toFixed(1)}%`
  const value =
    ratioPct == null
      ? used
      : capPct > 0
        ? t('mobile.trade.riskUsedValue', {
            used,
            cap: `${capPct}%`,
          })
        : t('mobile.trade.riskUsedNoCap', { used })

  return (
    <>
      <dt className="text-quiet">{t('mobile.trade.riskUsed')}</dt>
      <dd
        className={cn(
          'text-right font-mono font-medium tabular-nums',
          exceeds && 'text-caution',
        )}
      >
        {value}
      </dd>
    </>
  )
})

/**
 * The order the user's own limit stopped, where the button would be.
 *
 * Cream, because no money moves. Its button puts the most the limit allows in
 * the amount and says how much that is. It never places the order.
 *
 * A leaf for the same reason the line above is one: it reads the portfolio.
 */
export const TradeRiskStop = memo(function TradeRiskStop({
  amount,
  decimals,
  unit,
  onLower,
  onSettings,
  ...input
}: TradeRiskInput & {
  /** What the amount field holds, in whatever it counts. */
  amount: number
  /** Decimals that amount may carry. */
  decimals: number
  unit: string
  onLower: (amount: string) => void
  onSettings: () => void
}) {
  const { t, i18n } = useTranslation()
  const { ratioPct, capPct } = useTradeRisk(input)
  const most =
    ratioPct === null
      ? null
      : lowerToLimit({ amount, ratioPct, limitPct: capPct, decimals })

  return (
    <div
      className="rounded-[18px] bg-solid p-[18px] text-solid-foreground"
      role="alert"
    >
      <h3 className="font-display text-[28px] leading-[1.02] font-semibold tracking-[-0.045em] text-balance">
        {t('terminal.trade.stoppedTitle')}
      </h3>
      <p className="mt-2.5 mb-3.5 text-sm leading-[1.4]">
        {t('common.positionSizeExceeded', {
          ratioPct: ratioPct?.toFixed(1) ?? '--',
          maxPositionSize: capPct,
        })}
      </p>
      <div className="grid gap-2">
        {most !== null ? (
          <button
            className="pl-press flex h-[50px] items-center justify-center rounded-board bg-solid-foreground px-4 font-display text-lg leading-none font-semibold tracking-[-0.02em] text-solid"
            onClick={() => {
              haptic('impact')
              onLower(String(most))
            }}
            type="button"
            {...PRESS}
          >
            <span className="truncate">
              {t('terminal.trade.lowerTo', {
                amount: `${most.toLocaleString(i18n.language, { maximumFractionDigits: 8 })} ${unit}`,
              })}
            </span>
          </button>
        ) : null}
        <button
          className="pl-press flex h-11 items-center justify-center rounded-board bg-solid-foreground/12 px-4 text-[15px] font-semibold"
          onClick={onSettings}
          type="button"
          {...PRESS}
        >
          {t('terminal.trade.riskSettings')}
        </button>
      </div>
    </div>
  )
})
