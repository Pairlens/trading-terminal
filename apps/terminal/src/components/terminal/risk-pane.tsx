// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'
import { Ban, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui/lib/utils'

import { useRiskConfigStore } from '@/stores/risk-config-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { usePortfolioValue } from '@/hooks/use-portfolio-value'

// ---------------------------------------------------------------------------
// Risk metrics
// ---------------------------------------------------------------------------

type RiskMetric = {
  labelKey: string
  current: number
  max: number
  format: 'percent' | 'count'
}

/** The bar's fill: plain until it is close, then the warning, then the stop. */
function barColor(ratio: number) {
  if (ratio >= 1) return 'bg-down'
  if (ratio >= 0.75) return 'bg-caution'
  return 'bg-foreground'
}

function overallStatus(metrics: Array<RiskMetric>) {
  const worst = Math.max(
    0,
    ...metrics.map((m) => (m.max > 0 ? m.current / m.max : 0)),
  )
  if (worst >= 1) return { labelKey: 'risk.limitHit', color: 'text-down' }
  if (worst >= 0.75) return { labelKey: 'risk.caution', color: 'text-caution' }
  return { labelKey: 'risk.allClear', color: 'text-muted-foreground' }
}

// ---------------------------------------------------------------------------
// Risk pane
// ---------------------------------------------------------------------------

export function RiskPane() {
  const { t } = useTranslation()
  const store = useRiskConfigStore()
  const { holdings, totalValue } = usePortfolioValue()

  // Current exposure = the largest single holding as a % of total portfolio,
  // which is exactly what maxPositionSize caps.
  const largestExposurePct =
    totalValue > 0
      ? (Math.max(0, ...holdings.map((h) => h.value ?? 0)) / totalValue) * 100
      : 0

  // Check for window reset on mount
  useEffect(() => {
    store.checkWindowReset()
  }, []) // mount-only: window-reset check must not re-run on store updates

  const isLocked = store.ordersLocked || store.buyOrdersLocked

  // Build metrics from live config — only include limits that are configured
  const metrics: Array<RiskMetric> = []
  if (store.maxDailyLoss > 0) {
    metrics.push({
      labelKey: 'risk.risk',
      current: Math.max(0, -store.dailyPnl),
      max: store.maxDailyLoss,
      format: 'percent',
    })
  }
  if (store.maxDailyTrades > 0) {
    metrics.push({
      labelKey: 'risk.trades',
      current: store.dailyTradeCount,
      max: store.maxDailyTrades,
      format: 'count',
    })
  }
  if (store.maxPositionSize > 0) {
    metrics.push({
      labelKey: 'risk.exposure',
      current: largestExposurePct,
      max: store.maxPositionSize,
      format: 'percent',
    })
  }

  const riskStatus = isLocked
    ? { labelKey: 'risk.limitHit', color: 'text-down' }
    : overallStatus(metrics)

  const openSettings = () => useSettingsDialogStore.getState().open('risk')

  return (
    <div className="flex h-full items-center gap-[18px] overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
      <button
        className="flex shrink-0 cursor-pointer items-center gap-2 rounded-sm font-medium text-foreground transition-opacity hover:opacity-70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        onClick={openSettings}
        title={t('risk.configurePrompt')}
        type="button"
      >
        <ShieldCheck className="size-4" />
        {t('risk.title')}
      </button>

      {/* The caps themselves. A row of numbers at rest, so the bar only takes
          a colour once it has something to say. */}
      {metrics.length > 0 ? (
        <div className="hidden min-w-0 items-center gap-[18px] overflow-hidden @3xs/pane:flex">
          {metrics.map((metric) => {
            const ratio = metric.max > 0 ? metric.current / metric.max : 0
            return (
              <span
                className="flex shrink-0 items-center gap-2"
                key={metric.labelKey}
              >
                <span className="hidden @xs/pane:inline">
                  {t(metric.labelKey)}
                </span>
                <span className="hidden h-1 w-[72px] overflow-hidden rounded-full bg-raised @sm/pane:block">
                  <span
                    className={cn(
                      'block h-full rounded-full transition-[width] duration-700 ease-out',
                      barColor(ratio),
                    )}
                    style={{ width: `${Math.min(ratio * 100, 100)}%` }}
                  />
                </span>
                <span className="font-medium text-foreground tabular-nums">
                  {metric.format === 'count'
                    ? t('risk.countOf', {
                        current: metric.current,
                        max: metric.max,
                      })
                    : t('risk.percentOf', {
                        current: metric.current.toFixed(1),
                        max: metric.max,
                      })}
                </span>
              </span>
            )
          })}
        </div>
      ) : (
        <button
          className="hidden cursor-pointer truncate rounded-sm hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none @3xs/pane:inline"
          onClick={openSettings}
          type="button"
        >
          {t('risk.configurePrompt')}
        </button>
      )}

      <span
        className={cn(
          'ml-auto flex shrink-0 items-center gap-1.5',
          riskStatus.color,
        )}
      >
        {isLocked && <Ban className="size-3.5" />}
        {isLocked
          ? store.ordersLocked
            ? t('risk.ordersLocked')
            : t('risk.buysLocked')
          : t(riskStatus.labelKey)}
      </span>
    </div>
  )
}
