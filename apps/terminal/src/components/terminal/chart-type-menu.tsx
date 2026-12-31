// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { BarChart3, CandlestickChart, Hash, LineChart } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  MenubarContent,
  MenubarGroup,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarTrigger,
} from '@pairlens/ui/components/ui/menubar'
import {
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type { ChartType } from '@pairlens/fast-financial-charts/types'
import { PICK } from '@/components/chrome/picks'
import { ToolbarTooltip } from '@/components/terminal/toolbar-tooltip'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

const CHART_TYPE_OPTIONS: Array<{
  value: ChartType
  labelKey: string
  icon: typeof CandlestickChart
}> = [
  {
    value: 'candles',
    labelKey: 'chart.chartTypes.candles',
    icon: CandlestickChart,
  },
  {
    value: 'heikinAshi',
    labelKey: 'chart.chartTypes.heikinAshi',
    icon: CandlestickChart,
  },
  {
    value: 'hollowCandles',
    labelKey: 'chart.chartTypes.hollowCandles',
    icon: CandlestickChart,
  },
  { value: 'bar', labelKey: 'chart.chartTypes.bar', icon: BarChart3 },
  { value: 'highLow', labelKey: 'chart.chartTypes.highLow', icon: BarChart3 },
  { value: 'line', labelKey: 'chart.chartTypes.line', icon: LineChart },
  {
    value: 'stepLine',
    labelKey: 'chart.chartTypes.stepLine',
    icon: LineChart,
  },
  { value: 'area', labelKey: 'chart.chartTypes.area', icon: LineChart },
  { value: 'hlcArea', labelKey: 'chart.chartTypes.hlcArea', icon: LineChart },
  { value: 'baseline', labelKey: 'chart.chartTypes.baseline', icon: LineChart },
  {
    value: 'histogram',
    labelKey: 'chart.chartTypes.histogram',
    icon: BarChart3,
  },
  { value: 'column', labelKey: 'chart.chartTypes.column', icon: BarChart3 },
  { value: 'renko', labelKey: 'chart.chartTypes.renko', icon: BarChart3 },
  {
    value: 'lineBreak',
    labelKey: 'chart.chartTypes.lineBreak',
    icon: BarChart3,
  },
  { value: 'kagi', labelKey: 'chart.chartTypes.kagi', icon: LineChart },
  {
    value: 'pointFigure',
    labelKey: 'chart.chartTypes.pointFigure',
    icon: Hash,
  },
]

/**
 * What a probability wants to be drawn as, best first.
 *
 * Outcomes trade sparsely, so candles come out as a row of doji ticks with
 * nothing between them. A step line of close says the same thing honestly: the
 * price was 34¢ until it was 41¢. All sixteen types stay one scroll away — a
 * user who wants Renko on an election market gets Renko.
 */
const PROBABILITY_CHART_TYPES: ReadonlyArray<ChartType> = ['stepLine', 'line']

/**
 * How the price is drawn, tried on before it is chosen.
 *
 * The type you are on, with the pointer or the arrow keys, is drawn on the
 * chart behind the menu. Press it and it stays; leave the list or press Escape
 * and yours is back. The button keeps the name of the chosen one all along.
 */
export function ChartTypeMenu() {
  const { t } = useTranslation()
  const { market, chartType, chartSeries } = useChartConfig()
  const { setChartType, previewChartType } = useChartActions()
  const chosenRef = useRef<HTMLDivElement>(null)

  // The main series id IS the pair key (see the chartSeries memo). Resolved
  // here rather than threaded through the config context: both signals this
  // reads (the prediction directory, the venue's declared classes) are user
  // actions, never ticks.
  const isPrediction = useIsPredictionPair(chartSeries[0]?.id ?? '', market)

  // Two lists on a prediction, one everywhere else. Nothing is removed in
  // either case — the split only decides what the user reads first.
  const { probabilityTypes, otherTypes } = useMemo(() => {
    if (!isPrediction) {
      return {
        probabilityTypes: [] as typeof CHART_TYPE_OPTIONS,
        otherTypes: CHART_TYPE_OPTIONS,
      }
    }
    const preferred = new Set<ChartType>(PROBABILITY_CHART_TYPES)
    return {
      probabilityTypes: PROBABILITY_CHART_TYPES.flatMap((value) =>
        CHART_TYPE_OPTIONS.filter((option) => option.value === value),
      ),
      otherTypes: CHART_TYPE_OPTIONS.filter(
        (option) => !preferred.has(option.value),
      ),
    }
  }, [isPrediction])

  const activeChartOption =
    CHART_TYPE_OPTIONS.find((o) => o.value === chartType) ??
    CHART_TYPE_OPTIONS[0]

  // The panel can go while the menu is open.
  useEffect(() => () => previewChartType(null), [previewChartType])

  const pick = (type: ChartType) => {
    if (type !== chartType) setChartType(type)
  }

  const row = (option: (typeof CHART_TYPE_OPTIONS)[number]) => (
    <MenubarRadioItem
      key={option.value}
      ref={option.value === chartType ? chosenRef : undefined}
      value={option.value}
      data-chart-type={option.value}
      closeOnClick
    >
      <option.icon className="size-4" />
      {t(option.labelKey)}
    </MenubarRadioItem>
  )

  return (
    <MenubarMenu
      onItemHighlighted={(item, { reason }) => {
        // Opened from the keyboard, the menu goes to its first row by itself.
        // Going to the chosen one instead leaves the chart as it was.
        if (item && reason === 'none') chosenRef.current?.focus()
        else previewChartType((item?.dataset.chartType as ChartType) ?? null)
      }}
    >
      <ToolbarTooltip>
        <TooltipTrigger
          aria-label={t(activeChartOption.labelKey)}
          render={<MenubarTrigger className={cn(PICK, 'min-w-0 shrink')} />}
        >
          <activeChartOption.icon className="size-4" />
          <span className="max-w-32 truncate @max-[1120px]/pane:hidden">
            {t(activeChartOption.labelKey)}
          </span>
        </TooltipTrigger>
        <TooltipContent>{t('chart.toolbar.chartType')}</TooltipContent>
      </ToolbarTooltip>
      <MenubarContent className="w-48">
        <MenubarGroup>
          <MenubarLabel>
            {isPrediction
              ? t('chart.toolbar.chartTypesForProbabilities')
              : t('chart.toolbar.chartType')}
          </MenubarLabel>
        </MenubarGroup>
        <MenubarSeparator />
        {probabilityTypes.length > 0 ? (
          <>
            <MenubarRadioGroup value={chartType} onValueChange={pick}>
              {probabilityTypes.map(row)}
            </MenubarRadioGroup>
            <MenubarSeparator />
            <MenubarGroup>
              <MenubarLabel>{t('chart.toolbar.chartTypesAll')}</MenubarLabel>
            </MenubarGroup>
          </>
        ) : null}
        <MenubarRadioGroup value={chartType} onValueChange={pick}>
          {otherTypes.map(row)}
        </MenubarRadioGroup>
      </MenubarContent>
    </MenubarMenu>
  )
}
