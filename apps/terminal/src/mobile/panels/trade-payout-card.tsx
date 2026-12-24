// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a prediction order costs against what it wins, as one bar cut in two.
 *
 * The phone's counterpart to the desk's `PredictionOrderSummary`, and only the
 * DRAWING of it: every number arrives from `predictionPayout` in
 * `lib/predictions/ticket-math`, so the two shells can never disagree about
 * what an order stakes or returns.
 *
 * Both sides are stated the same way, because one contract settles at one unit
 * of collateral whichever way it is held: a sell posts the rest of the dollar
 * and keeps the premium, so quoting its premium as the payout would understate
 * a 212% return as 68%.
 *
 * Rendered only for a payout that exists, a size AND a usable price. A figure
 * that survived an unusable price would be the previous order's, sitting
 * directly above a live button.
 */
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import type { PredictionPayout } from '@/lib/predictions/ticket-math'
import { formatCollateral } from '@/lib/predictions/ticket-math'

export type TradePayoutCardProps = {
  payout: PredictionPayout
  /** The outcome as the venue names it, already defaulted by the caller. */
  outcome: string
  side: 'buy' | 'sell'
}

const FIGURE =
  'mt-0.5 block font-display text-[30px] leading-none font-semibold tracking-[-0.055em] tabular-nums'

export const TradePayoutCard = memo(function TradePayoutCard({
  payout,
  outcome,
  side,
}: TradePayoutCardProps) {
  const { t } = useTranslation()
  const cost = Math.min(100, (payout.stake / payout.payout) * 100)
  const buying = side === 'buy'

  return (
    <section>
      <div aria-hidden className="mb-2.5 flex h-[22px] gap-1">
        <span
          className="min-w-1 rounded-[7px] bg-foreground transition-[flex-basis] duration-300 ease-settle motion-reduce:transition-none"
          style={{ flexBasis: `${cost}%` }}
        />
        <span className="min-w-1 flex-1 rounded-[7px] bg-up-fill" />
      </div>
      <div className="flex justify-between gap-4 text-sm text-quiet">
        <p className="shrink-0">
          {t('mobile.trade.stake')}
          <b className={`${FIGURE} text-foreground`}>
            {formatCollateral(payout.stake)}
          </b>
        </p>
        <p className="min-w-0 text-right">
          <span className="line-clamp-2">
            {t(
              buying
                ? 'mobile.trade.profitIfWins'
                : 'mobile.trade.profitIfDoesNotWin',
              { outcome },
            )}
          </span>
          <b className={`${FIGURE} text-up`}>
            +{formatCollateral(payout.profit)}
          </b>
        </p>
      </div>
      <p className="mt-2.5 text-[13px] leading-snug text-quiet">
        {t(
          buying ? 'mobile.trade.stakeAtRisk' : 'mobile.trade.stakeAtRiskSell',
          { outcome },
        )}{' '}
        {t('mobile.trade.paysBack', {
          amount: formatCollateral(payout.payout),
          roi: `${(payout.roi * 100).toFixed(0)}%`,
        })}
      </p>
    </section>
  )
})
