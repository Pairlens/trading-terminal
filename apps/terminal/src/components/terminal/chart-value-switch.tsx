// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type { ChartValue } from '@/lib/market-cap/cap-scale'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { ToolbarTooltip } from '@/components/terminal/toolbar-tooltip'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

/**
 * Price or market cap, for a chart whose supply somebody knows.
 *
 * Both of them where the row has room, and one that is on or off where it has
 * not. Where nobody knows the supply there is nothing to switch to, so there is
 * no switch.
 */
export function ChartValueSwitch() {
  const { t } = useTranslation()
  const { chartValue, capScale } = useChartConfig()
  const { setChartValue } = useChartActions()
  if (!capScale) return null

  const inCap = chartValue === 'marketCap'
  const pick = (value: ChartValue) => {
    if (value !== chartValue) setChartValue(value)
  }
  const cap = (
    <>
      <b className="font-semibold">{t('chart.value.marketCap')}.</b>{' '}
      {t('chart.value.hint')}
    </>
  )

  return (
    <>
      <div
        role="group"
        aria-label={t('chart.value.label')}
        className="mr-1 flex shrink-0 gap-0.5 @max-[1000px]/pane:hidden"
      >
        <button
          type="button"
          aria-pressed={!inCap}
          className={cn(PICK, !inCap && PICK_ON)}
          onClick={() => pick('price')}
        >
          {t('chart.value.price')}
        </button>
        <ToolbarTooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={t('chart.value.marketCap')}
                aria-pressed={inCap}
                className={cn(PICK, inCap && PICK_ON)}
                onClick={() => pick('marketCap')}
              />
            }
          >
            <span className="@max-[1180px]/pane:hidden">
              {t('chart.value.marketCap')}
            </span>
            <span className="@min-[1180px]/pane:hidden">
              {t('chart.value.short')}
            </span>
          </TooltipTrigger>
          <TooltipContent className="max-w-64">{cap}</TooltipContent>
        </ToolbarTooltip>
      </div>
      <ToolbarTooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={t('chart.value.marketCap')}
              aria-pressed={inCap}
              className={cn(
                PICK,
                'px-2 @min-[1000px]/pane:hidden',
                inCap && PICK_ON,
              )}
              onClick={() => pick(inCap ? 'price' : 'marketCap')}
            />
          }
        >
          {t('chart.value.short')}
        </TooltipTrigger>
        <TooltipContent className="max-w-64">{cap}</TooltipContent>
      </ToolbarTooltip>
    </>
  )
}
