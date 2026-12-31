// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  MenubarCheckboxItem,
  MenubarGroup,
  MenubarLabel,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
} from '@pairlens/ui/components/ui/menubar'
import type { AxisReading } from '@/lib/price-axis/price-axis'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { axisExamples, pricesOnScreen } from '@/lib/price-axis/axis-examples'

const ROWS: Array<{ reading: AxisReading; labelKey: string }> = [
  { reading: 'price', labelKey: 'chart.value.price' },
  { reading: 'marketCap', labelKey: 'chart.value.marketCap' },
  { reading: 'percent', labelKey: 'chart.priceScaleModes.percentage' },
  { reading: 'index', labelKey: 'chart.priceScaleModes.indexedTo100' },
]

/**
 * Everything about the price axis: what it shows, and how it is spaced. The
 * inside of a menu, for the toolbar and for a right click on the axis itself.
 */
export function ChartAxisMenu({ isPrediction }: { isPrediction: boolean }) {
  const { t } = useTranslation()
  const {
    axisReading,
    capScale,
    chartRef,
    chartSeries,
    invertedScale,
    isLogScale,
  } = useChartConfig()
  const { setAxisReading, setInvertedScale, setLogScale } = useChartActions()
  // Read once, when the menu opens. Numbers that run would be a distraction.
  const [examples] = useState(() =>
    axisExamples({
      ...pricesOnScreen(chartRef.current),
      prediction: isPrediction,
      cap: capScale,
    }),
  )
  const rows = ROWS.filter(({ reading }) => {
    if (reading === 'marketCap') return capScale !== null
    // Compared lines are counted in percent, and that is the same thing.
    return reading !== 'index' || chartSeries.length < 2
  })

  return (
    <>
      <MenubarGroup>
        <MenubarLabel className="text-xs text-muted-foreground">
          {t('chart.value.label')}
        </MenubarLabel>
        <MenubarRadioGroup
          value={axisReading}
          onValueChange={(value) => setAxisReading(value as AxisReading)}
        >
          {rows.map(({ reading, labelKey }) => (
            <MenubarRadioItem key={reading} value={reading} closeOnClick>
              <span className="flex-1">{t(labelKey)}</span>
              <span className="pl-6 font-mono text-xs text-muted-foreground tabular-nums">
                {examples[reading]}
              </span>
            </MenubarRadioItem>
          ))}
        </MenubarRadioGroup>
      </MenubarGroup>
      <MenubarSeparator />
      <MenubarCheckboxItem checked={isLogScale} onCheckedChange={setLogScale}>
        {t('chart.priceScaleModes.logarithmic')}
      </MenubarCheckboxItem>
      <MenubarCheckboxItem
        checked={invertedScale}
        onCheckedChange={setInvertedScale}
      >
        {t('chart.toolbar.invertScale')}
      </MenubarCheckboxItem>
    </>
  )
}
