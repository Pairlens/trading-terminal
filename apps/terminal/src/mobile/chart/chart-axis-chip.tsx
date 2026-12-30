// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the price axis shows, at the end of the timeframes.
 *
 * It names what is there now and opens the rest. The scale comes along from the
 * computer, so a phone has to be able to say "percent" and to leave it again.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { PRESS } from '../primitives/press'
import type { AxisReading } from '@/lib/price-axis/price-axis'
import { haptic } from '@/lib/haptics'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { axisExamples, pricesOnScreen } from '@/lib/price-axis/axis-examples'

function useShortNames(): Record<AxisReading, string> {
  const { t } = useTranslation()
  return {
    price: t('chart.value.price'),
    marketCap: t('chart.value.short'),
    percent: '%',
    index: '100',
  }
}

/** Whether the axis is anything else than plain prices. */
export function useUnusualAxis(): boolean {
  const { axisReading, isLogScale } = useChartConfig()
  return axisReading !== 'price' || isLogScale
}

export function ChartAxisChip({
  open,
  onPress,
}: {
  open: boolean
  onPress: () => void
}) {
  const { t } = useTranslation()
  const { axisReading, isLogScale } = useChartConfig()
  const names = useShortNames()
  const unusual = useUnusualAxis()
  const label =
    axisReading === 'price' && isLogScale
      ? t('chart.value.log')
      : names[axisReading]
  return (
    <button
      aria-expanded={open}
      aria-label={`${t('chart.toolbar.priceScale')}: ${label}`}
      className={cn(
        'pl-press ml-1 h-11 flex-none rounded-[12px] px-3 text-[15px] font-medium',
        unusual ? 'bg-raised' : 'bg-card text-muted-foreground',
      )}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      {label}
    </button>
  )
}

export function ChartAxisPanel({
  isPrediction,
  onClose,
}: {
  isPrediction: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { axisReading, capScale, chartRef, chartSeries, isLogScale } =
    useChartConfig()
  const { setAxisReading, setLogScale } = useChartActions()
  const names = useShortNames()
  // Read once, when it opens: numbers that run would only be in the way.
  const [examples] = useState(() =>
    axisExamples({
      ...pricesOnScreen(chartRef.current),
      prediction: isPrediction,
      cap: capScale,
    }),
  )
  const readings: Array<{ reading: AxisReading; name: string }> = [
    { reading: 'price', name: t('chart.value.price') },
    ...(capScale
      ? [
          {
            reading: 'marketCap' as const,
            name: t('chart.value.marketCap'),
          },
        ]
      : []),
    { reading: 'percent', name: t('chart.priceScaleModes.percentage') },
    // Compared lines are counted in percent, and that is the same thing.
    ...(chartSeries.length < 2
      ? [
          {
            reading: 'index' as const,
            name: t('chart.priceScaleModes.indexedTo100'),
          },
        ]
      : []),
  ]
  const choose = (change: (() => void) | null) => {
    if (change) {
      haptic('selection')
      change()
    }
    onClose()
  }

  return (
    <>
      <button
        aria-label={t('mobile.shell.dismiss')}
        className="pl-times-away"
        onClick={onClose}
        type="button"
      />
      <div
        aria-label={t('chart.toolbar.priceScale')}
        className="pl-times-panel pl-axis-panel"
        role="dialog"
      >
        <section>
          <p>{t('chart.value.label')}</p>
          <div>
            {readings.map(({ reading, name }) => {
              const on = reading === axisReading
              return (
                <button
                  aria-label={name}
                  aria-pressed={on}
                  className="pl-press"
                  key={reading}
                  onClick={() =>
                    choose(on ? null : () => setAxisReading(reading))
                  }
                  type="button"
                  {...PRESS}
                >
                  {names[reading]}
                  <small>{examples[reading]}</small>
                </button>
              )
            })}
          </div>
        </section>
        <section>
          <p>{t('chart.value.scale')}</p>
          <div>
            {[false, true].map((log) => (
              <button
                aria-pressed={log === isLogScale}
                className="pl-press"
                key={String(log)}
                onClick={() =>
                  choose(log === isLogScale ? null : () => setLogScale(log))
                }
                type="button"
                {...PRESS}
              >
                {t(
                  log
                    ? 'chart.priceScaleModes.logarithmic'
                    : 'chart.priceScaleModes.normal',
                )}
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
