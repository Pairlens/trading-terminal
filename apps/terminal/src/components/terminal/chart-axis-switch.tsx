// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { ChevronDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Menubar,
  MenubarContent,
  MenubarMenu,
  MenubarTrigger,
} from '@pairlens/ui/components/ui/menubar'
import {
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type { ReactNode } from 'react'
import type { AxisReading } from '@/lib/price-axis/price-axis'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { ChartAxisMenu } from '@/components/terminal/chart-axis-menu'
import { ToolbarTooltip } from '@/components/terminal/toolbar-tooltip'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

/**
 * What the price axis shows, and whether it is logarithmic.
 *
 * One of them is always lit, and it is the one that is on the axis: nobody
 * should have to ask why there are percentages where the prices were. Like the
 * timeframes: the ones people want have a button of their own where the row has
 * room, the rest are in the menu beside them. A narrow chart has the menu only,
 * and it says which one is on.
 */
export function ChartAxisSwitch({ isPrediction }: { isPrediction: boolean }) {
  const { t } = useTranslation()
  const { axisReading, capScale, invertedScale, isLogScale } = useChartConfig()
  const { setAxisReading, setLogScale } = useChartActions()
  const isQuick = axisReading !== 'index'
  const short: Record<AxisReading, string> = {
    price: t('chart.value.price'),
    marketCap: t('chart.value.short'),
    percent: '%',
    index: '100',
  }

  return (
    <div className="mr-1 flex shrink-0 gap-0.5">
      <div
        role="group"
        aria-label={t('chart.value.label')}
        className="flex gap-0.5 @max-[1008px]/pane:hidden"
      >
        <button
          type="button"
          aria-pressed={axisReading === 'price'}
          className={cn(PICK, 'px-2', axisReading === 'price' && PICK_ON)}
          onClick={() => setAxisReading('price')}
        >
          {short.price}
        </button>
        {capScale ? (
          <AxisButton
            name={t('chart.value.marketCap')}
            hint={t('chart.value.hint')}
            on={axisReading === 'marketCap'}
            onClick={() => setAxisReading('marketCap')}
          >
            <span className="@max-[1260px]/pane:hidden">
              {t('chart.value.marketCap')}
            </span>
            <span className="@min-[1260px]/pane:hidden">{short.marketCap}</span>
          </AxisButton>
        ) : null}
        <AxisButton
          name={t('chart.priceScaleModes.percentage')}
          hint={t('chart.value.percentHint')}
          on={axisReading === 'percent'}
          onClick={() => setAxisReading('percent')}
        >
          {short.percent}
        </AxisButton>
      </div>
      <Menubar className="flex h-auto rounded-none border-0 bg-transparent p-0">
        <MenubarMenu>
          <ToolbarTooltip>
            <TooltipTrigger
              aria-label={`${t('chart.toolbar.priceScale')}: ${short[axisReading]}`}
              render={
                <MenubarTrigger
                  className={cn(
                    PICK,
                    'gap-1 px-1.5 @max-[1008px]/pane:pl-2.5',
                    // On a wide chart its own button is lit already.
                    axisReading !== 'price' && '@max-[1008px]/pane:bg-raised',
                    axisReading !== 'price' &&
                      '@max-[1008px]/pane:text-foreground',
                    (!isQuick || invertedScale) && PICK_ON,
                    !isQuick && 'pl-2.5',
                  )}
                />
              }
            >
              <span className={cn(isQuick && '@min-[1008px]/pane:hidden')}>
                {short[axisReading]}
              </span>
              <ChevronDown className="size-[13px]" />
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.priceScale')}</TooltipContent>
          </ToolbarTooltip>
          <MenubarContent className="w-auto min-w-56">
            <ChartAxisMenu isPrediction={isPrediction} />
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <AxisButton
        name={t('chart.priceScaleModes.logarithmic')}
        hint={t('chart.value.logHint')}
        on={isLogScale}
        onClick={() => setLogScale(!isLogScale)}
      >
        {t('chart.value.log')}
      </AxisButton>
    </div>
  )
}

function AxisButton({
  name,
  hint,
  on,
  onClick,
  children,
}: {
  name: string
  hint: string
  on: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <ToolbarTooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            aria-label={name}
            aria-pressed={on}
            className={cn(PICK, 'px-2', on && PICK_ON)}
            onClick={onClick}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent className="max-w-64">
        <b className="font-semibold">{name}.</b> {hint}
      </TooltipContent>
    </ToolbarTooltip>
  )
}
