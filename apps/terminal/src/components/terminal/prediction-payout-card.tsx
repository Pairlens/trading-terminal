// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a prediction order pays, above the button that places it.
 *
 * The ticket sizes in dollars and settles in contracts, and the number a
 * trader is actually deciding on sits between the two: a hundred dollars at
 * 68¢ returns $147 if the outcome happens. Until this card existed the ticket
 * showed the stake and the max loss and left the upside to be worked out in
 * the user's head, which on a probability book is the one arithmetic step
 * nobody should be doing under a live quote.
 *
 * Both sides are stated the same way, because one contract settles at one unit
 * of collateral whichever way you hold it. A sell posts the rest of the dollar
 * and keeps the premium; quoting its premium as the payout would understate a
 * 212% return as 68%. `predictionPayout` owns that rule and the max-loss row
 * below reads the same figure, so the card and the risk line can never
 * disagree about what is committed.
 *
 * Rendered only with a size AND a usable price. A payout figure that survived
 * an unusable price would be the previous order's, sitting under a confirm
 * button for this one.
 */
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { predictionPayout } from '@/lib/predictions/ticket-math'

export type PredictionOrderSummaryProps = {
  /** Contract count the order would send, derived from the amount field. */
  contracts: number
  /** Dollar probability price the order is sized against (0..1), or null. */
  price: number | null
  side: 'buy' | 'sell'
  /** The outcome as the venue names it; blank on an unpinned cold link. */
  outcomeLabel: string
  /** What the venue settles in: "USDC". */
  collateral: string
}

export function PredictionOrderSummary({
  contracts,
  price,
  side,
  outcomeLabel,
  collateral,
}: PredictionOrderSummaryProps) {
  const { t } = useTranslation()
  const payout = predictionPayout({ contracts, price, side })
  const outcome = outcomeLabel || t('terminal.trade.thisOutcome')
  if (!payout) return null
  const wins = t('terminal.trade.ifWins', { outcome })
  const loses = t('terminal.trade.ifDoesNotWin', { outcome })

  return (
    <div className="grid grid-cols-2 gap-1.5">
      <Outcome
        label={side === 'buy' ? wins : loses}
        amount={`+${payout.profit.toFixed(2)}`}
        note={t('terminal.trade.amountBack', {
          amount: `${payout.payout.toFixed(2)} ${collateral}`,
        })}
        tone="up"
      />
      <Outcome
        label={side === 'buy' ? loses : wins}
        amount={`-${payout.stake.toFixed(2)}`}
        note={t('terminal.trade.thatIsMaxLoss')}
        tone="down"
      />
    </div>
  )
}

function Outcome({
  label,
  amount,
  note,
  tone,
}: {
  label: string
  amount: string
  note: string
  tone: 'up' | 'down'
}) {
  return (
    <div className="min-w-0 rounded-[12px] bg-well px-3 py-2.5 text-xs text-muted-foreground">
      <span className="line-clamp-2 leading-snug">{label}</span>
      <b
        className={cn(
          'block truncate font-display text-2xl leading-[1.15] font-semibold tracking-[-0.035em] tabular-nums',
          tone === 'up' ? 'text-up' : 'text-down',
        )}
      >
        {amount}
      </b>
      <span className="block leading-snug">{note}</span>
    </div>
  )
}
