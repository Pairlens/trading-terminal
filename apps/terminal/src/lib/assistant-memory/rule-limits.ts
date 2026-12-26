// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A rule that says the same as one of the terminal's own limits.
 *
 * One way only: a tap can turn the words into a limit. Nothing that checks an
 * order looks at the rule, and forgetting it leaves the limit where it is.
 */
import type { RuleLimit } from './memory'
import type { RiskConfig } from '@/stores/risk-config-store'

type DayLimits = Pick<
  RiskConfig,
  | 'maxDailyLoss'
  | 'dailyLossAction'
  | 'maxDailyTrades'
  | 'dailyTradesAction'
  | 'resetInterval'
>

/** The number at which orders stop today, or null when none does. */
export function limitInForce(
  config: DayLimits,
  kind: RuleLimit['kind'],
): number | null {
  if (config.resetInterval !== 'daily') return null
  const [value, action] =
    kind === 'daily_loss_percent'
      ? [config.maxDailyLoss, config.dailyLossAction]
      : [config.maxDailyTrades, config.dailyTradesAction]
  return value > 0 && action === 'block_all' ? value : null
}

/**
 * Whether setting it would do what the rule says. Not when orders stop there
 * or sooner already, and not when another limit counts by the week: they share
 * one window, and it would change that one too.
 */
export function canSetLimit(config: DayLimits, limit: RuleLimit): boolean {
  const now = limitInForce(config, limit.kind)
  if (now !== null) return limit.value < now
  const { maxDailyLoss, dailyLossAction, maxDailyTrades, dailyTradesAction } =
    config
  const counts =
    (maxDailyLoss > 0 && dailyLossAction !== 'off') ||
    (maxDailyTrades > 0 && dailyTradesAction !== 'off')
  return config.resetInterval === 'daily' || !counts
}

export function limitPatch({ kind, value }: RuleLimit): Partial<DayLimits> {
  const resetInterval = 'daily'
  return kind === 'daily_loss_percent'
    ? { maxDailyLoss: value, dailyLossAction: 'block_all', resetInterval }
    : {
        maxDailyTrades: Math.floor(value),
        dailyTradesAction: 'block_all',
        resetInterval,
      }
}
