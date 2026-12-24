// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  ArrowDownUp,
  BarChart3,
  Camera,
  CandlestickChart,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  Equal,
  EyeOff,
  FileSpreadsheet,
  Hash,
  History,
  LineChart,
  Magnet,
  Maximize2,
  Minimize2,
  Percent,
  Scaling,
  SquareFunction,
  TrendingUp,
} from 'lucide-react'

import { useCallback, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Kbd } from '@pairlens/ui/components/ui/kbd'
import {
  Menubar,
  MenubarCheckboxItem,
  MenubarContent,
  MenubarGroup,
  MenubarItem,
  MenubarLabel,
  MenubarMenu,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarTrigger,
} from '@pairlens/ui/components/ui/menubar'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type {
  ChartType,
  CrosshairMode,
  PriceScaleMode,
} from '@pairlens/fast-financial-charts/types'
import { toast } from '@/lib/messages'
import { PICK, PICK_ICON, PICK_ON } from '@/components/chrome/picks'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { ChartSymbolChip } from '@/components/terminal/chart-symbol-chip'
import { CompareMenu } from '@/components/terminal/compare-symbol-menu'
import { ChartExportDataDialog } from '@/components/terminal/chart-export-data-dialog'
import { ShortcutHint } from '@/components/shortcut-hints'
import {
  useKeybindingLabel,
  useKeybindingsVersion,
} from '@/hooks/use-keybindings'
import { getCommandLabel } from '@/lib/keybindings/store'
import { timeframeCommandId } from '@/lib/keybindings/commands'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import {
  canRevealSavedFiles,
  revealSavedFile,
  saveDataUrlToDownloads,
  savedFileFolder,
} from '@/lib/save-file'

export type TimeframeOption = {
  value: string
  /** Chip label — `1D`, not `1d`. The stored value stays lowercase. */
  short: string
  longKey: string
}

/**
 * The intervals this build offers, in order. Exported because the mobile
 * timeframe popover (`mobile/chart/timeframe-popover.tsx`) presents the same
 * list in a different shape — one source of truth, so a new interval reaches
 * both surfaces.
 */
export const TIMEFRAME_OPTIONS: Array<TimeframeOption> = [
  {
    value: '1m',
    short: '1m',
    longKey: 'chart.timeframes.1m',
  },
  {
    value: '5m',
    short: '5m',
    longKey: 'chart.timeframes.5m',
  },
  {
    value: '15m',
    short: '15m',
    longKey: 'chart.timeframes.15m',
  },
  {
    value: '30m',
    short: '30m',
    longKey: 'chart.timeframes.30m',
  },
  {
    value: '1h',
    short: '1h',
    longKey: 'chart.timeframes.1h',
  },
  {
    value: '2h',
    short: '2h',
    longKey: 'chart.timeframes.2h',
  },
  {
    value: '4h',
    short: '4h',
    longKey: 'chart.timeframes.4h',
  },
  {
    value: '1d',
    short: '1D',
    longKey: 'chart.timeframes.1d',
  },
  {
    value: '3d',
    short: '3D',
    longKey: 'chart.timeframes.3d',
  },
  {
    value: '1w',
    short: '1W',
    longKey: 'chart.timeframes.1w',
  },
  {
    value: '1M',
    short: '1M',
    longKey: 'chart.timeframes.1M',
  },
]

/** The six worth a click of their own. The rest are one menu away. */
const QUICK_TIMEFRAMES = new Set(['1m', '5m', '15m', '1h', '4h', '1d'])

/**
 * The subset of the list a venue can actually draw.
 *
 * A venue that declares nothing keeps all eleven — that is every CEX, and
 * assuming capability is what the terminal's other unknown-venue checks do.
 * An intersection that comes back empty also falls back to the full list
 * rather than rendering a picker with no rows: a connector spelling its
 * intervals in a way this build does not recognise is a reason to offer the
 * usual chips, not to offer none.
 *
 * Exported for the mobile popover, which presents the same subset in a
 * different shape.
 */
export function supportedTimeframeOptions(
  supported: Array<string>,
): Array<TimeframeOption> {
  if (supported.length === 0) return TIMEFRAME_OPTIONS
  const allowed = new Set(supported)
  const filtered = TIMEFRAME_OPTIONS.filter((option) =>
    allowed.has(option.value),
  )
  return filtered.length > 0 ? filtered : TIMEFRAME_OPTIONS
}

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

const CROSSHAIR_MODE_OPTIONS: Array<{
  value: CrosshairMode
  labelKey: string
  icon: typeof Crosshair
}> = [
  { value: 'normal', labelKey: 'chart.crosshairModes.normal', icon: Crosshair },
  { value: 'magnet', labelKey: 'chart.crosshairModes.magnet', icon: Magnet },
  { value: 'hidden', labelKey: 'chart.crosshairModes.hidden', icon: EyeOff },
]

const PRICE_SCALE_MODE_OPTIONS: Array<{
  value: PriceScaleMode
  labelKey: string
  shortLabel: string
  icon: typeof TrendingUp
}> = [
  {
    value: 'normal',
    labelKey: 'chart.priceScaleModes.normal',
    shortLabel: 'Lin',
    icon: TrendingUp,
  },
  {
    value: 'logarithmic',
    labelKey: 'chart.priceScaleModes.logarithmic',
    shortLabel: 'Log',
    icon: Scaling,
  },
  {
    value: 'percentage',
    labelKey: 'chart.priceScaleModes.percentage',
    shortLabel: '%',
    icon: Percent,
  },
  {
    value: 'indexedTo100',
    labelKey: 'chart.priceScaleModes.indexedTo100',
    shortLabel: '100',
    icon: Hash,
  },
]

export function ChartToolbar() {
  const { t } = useTranslation()
  const [exportDataOpen, setExportDataOpen] = useState(false)
  const {
    market,
    timeframe,
    supportedTimeframes,
    chartType,
    crosshairMode,
    priceScaleMode,
    showBidAsk,
    invertedScale,
    replayActive,
    isFullscreen,
    indicatorPaletteOpen,
    chartRef,
    chartSeries,
  } = useChartConfig()
  const {
    setTimeframe,
    setChartType,
    setCrosshairMode,
    setPriceScaleMode,
    setShowBidAsk,
    setInvertedScale,
    setIndicatorPaletteOpen,
    setIsFullscreen,
    startReplay,
    exitReplay,
  } = useChartActions()

  // The picture you took is the message's own picture. A chart's newest bars
  // are on the right, so that is the part a small tile keeps.
  const shotOf = (dataUrl: string) => ({
    picture: <img src={dataUrl} alt="" style={{ objectPosition: '82% 40%' }} />,
    pictureShape: 'wide' as const,
  })

  const handleScreenshot = useCallback(
    async (mode: 'copy' | 'download') => {
      const shot = chartRef.current?.takeScreenshot()
      if (!shot?.dataUrl) {
        toast.error(t('chart.toolbar.screenshotFailed'))
        return
      }
      const pairKey = chartSeries[0]?.id ?? 'chart'
      if (mode === 'download') {
        const fileName = `${pairKey.replace(/[^\w-]+/g, '_')}-${timeframe}.png`
        try {
          const saved = await saveDataUrlToDownloads(shot.dataUrl, fileName)
          const folder = savedFileFolder(saved.path)
          toast.success(
            t('chart.toolbar.screenshotSaved', { file: fileName }),
            {
              ...shotOf(shot.dataUrl),
              description: folder
                ? t('chart.toolbar.screenshotSavedTo', { folder })
                : t('chart.toolbar.screenshotSavedToDownloads'),
              action:
                canRevealSavedFiles && saved.path
                  ? {
                      label: t('common.showInFolder'),
                      onClick: () => void revealSavedFile(saved.path as string),
                    }
                  : undefined,
            },
          )
        } catch {
          toast.error(t('chart.toolbar.screenshotFailed'))
        }
        return
      }
      try {
        const blob = await (await fetch(shot.dataUrl)).blob()
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': blob }),
        ])
        toast.success(t('chart.toolbar.screenshotCopied'), shotOf(shot.dataUrl))
      } catch {
        toast.error(t('chart.toolbar.screenshotFailed'))
      }
    },
    [chartRef, chartSeries, t, timeframe],
  )

  // Offer only what the venue being charted can actually draw. A prediction
  // venue publishes three or four intervals, and one it does not have fails
  // the history probe — which is also the availability probe, so the whole
  // pair would then read as unlisted. A venue that declares nothing keeps the
  // full list, which is every CEX.
  const timeframeOptions = useMemo(
    () => supportedTimeframeOptions(supportedTimeframes),
    [supportedTimeframes],
  )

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

  // Re-render on rebind so every shortcut label below stays truthful.
  useKeybindingsVersion()
  const indicatorsShortcut = useKeybindingLabel('chart.indicators')

  const activeChartOption =
    CHART_TYPE_OPTIONS.find((o) => o.value === chartType) ??
    CHART_TYPE_OPTIONS[0]
  const activeCrosshairOption =
    CROSSHAIR_MODE_OPTIONS.find((o) => o.value === crosshairMode) ??
    CROSSHAIR_MODE_OPTIONS[1]
  const activePriceScaleOption =
    PRICE_SCALE_MODE_OPTIONS.find((o) => o.value === priceScaleMode) ??
    PRICE_SCALE_MODE_OPTIONS[0]

  const active = TIMEFRAME_OPTIONS.find((o) => o.value === timeframe)
  const quick = timeframeOptions.filter((o) => QUICK_TIMEFRAMES.has(o.value))
  const isQuick = quick.some((o) => o.value === timeframe)

  return (
    // Never wraps and never scrolls the page: on a quarter-width chart the
    // labels go first, then the row itself scrolls.
    <div className="no-scrollbar mb-1.5 flex h-8 shrink-0 items-center gap-0.5 overflow-x-auto">
      {/* What this chart is of, when it is not what the page is of: on a
          multi-chart board this is the only place a pane's own symbol can be
          set. */}
      <ChartSymbolChip />
      <div className="flex gap-0.5 @max-[640px]/pane:hidden">
        {quick.map((option) => (
          <button
            key={option.value}
            type="button"
            className={cn(PICK, option.value === timeframe && PICK_ON)}
            aria-pressed={option.value === timeframe}
            title={t(option.longKey)}
            onClick={() => setTimeframe(option.value)}
          >
            {option.short}
          </button>
        ))}
      </div>
      <Menubar className="flex h-auto gap-0.5 rounded-none border-0 bg-transparent p-0">
        {/* Timeframe */}
        <MenubarMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <MenubarTrigger
                  className={cn(PICK, 'px-2', !isQuick && PICK_ON)}
                />
              }
            >
              {/* On a wide pane the row already names the interval, so the
                  menu is only the way to the other five. */}
              <span className={cn(isQuick && '@min-[640px]/pane:hidden')}>
                {active?.short ?? timeframe}
              </span>
              <ChevronDown className="size-[13px]" />
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.timeframe')}</TooltipContent>
          </Tooltip>
          <MenubarContent className="w-44">
            <MenubarGroup>
              <MenubarLabel>{t('chart.toolbar.timeframe')}</MenubarLabel>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarRadioGroup value={timeframe} onValueChange={setTimeframe}>
              {timeframeOptions.map((option) => (
                <MenubarRadioItem key={option.value} value={option.value}>
                  <span className="w-7 font-mono font-medium">
                    {option.short}
                  </span>
                  <span className="flex-1 text-muted-foreground">
                    {t(option.longKey)}
                  </span>
                  {getCommandLabel(timeframeCommandId(option.value)) ? (
                    <MenubarShortcut>
                      {getCommandLabel(timeframeCommandId(option.value))}
                    </MenubarShortcut>
                  ) : null}
                </MenubarRadioItem>
              ))}
            </MenubarRadioGroup>
          </MenubarContent>
        </MenubarMenu>

        {/* Chart type */}
        <MenubarMenu>
          <Tooltip>
            <TooltipTrigger render={<MenubarTrigger className={PICK} />}>
              <activeChartOption.icon className="size-4" />
              <span className="max-w-32 truncate @max-[560px]/pane:hidden">
                {t(activeChartOption.labelKey)}
              </span>
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.chartType')}</TooltipContent>
          </Tooltip>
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
                <MenubarRadioGroup
                  value={chartType}
                  onValueChange={(v) => setChartType(v as ChartType)}
                >
                  {probabilityTypes.map((option) => (
                    <MenubarRadioItem key={option.value} value={option.value}>
                      <option.icon className="size-4" />
                      {t(option.labelKey)}
                    </MenubarRadioItem>
                  ))}
                </MenubarRadioGroup>
                <MenubarSeparator />
                <MenubarGroup>
                  <MenubarLabel>
                    {t('chart.toolbar.chartTypesAll')}
                  </MenubarLabel>
                </MenubarGroup>
              </>
            ) : null}
            <MenubarRadioGroup
              value={chartType}
              onValueChange={(v) => setChartType(v as ChartType)}
            >
              {otherTypes.map((option) => (
                <MenubarRadioItem key={option.value} value={option.value}>
                  <option.icon className="size-4" />
                  {t(option.labelKey)}
                </MenubarRadioItem>
              ))}
            </MenubarRadioGroup>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>

      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-expanded={indicatorPaletteOpen}
              className={PICK}
              onClick={() => setIndicatorPaletteOpen((open) => !open)}
            />
          }
        >
          <SquareFunction className="size-4" />
          <span className="@max-[560px]/pane:hidden">
            {t('chart.toolbar.indicators')}
          </span>
          <ShortcutHint keys={indicatorsShortcut} />
        </TooltipTrigger>
        <TooltipContent>
          {t('chart.toolbar.addIndicator')}{' '}
          {indicatorsShortcut ? <Kbd>{indicatorsShortcut}</Kbd> : null}
        </TooltipContent>
      </Tooltip>

      <Menubar className="flex h-auto gap-0.5 rounded-none border-0 bg-transparent p-0">
        <CompareMenu />
      </Menubar>

      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className={cn(PICK, replayActive && PICK_ON)}
              aria-pressed={replayActive}
              onClick={() => (replayActive ? exitReplay() : startReplay())}
            />
          }
        >
          <History className="size-4" />
          <span className="@max-[760px]/pane:hidden">
            {t('chart.replay.title')}
          </span>
        </TooltipTrigger>
        <TooltipContent>{t('chart.replay.tooltip')}</TooltipContent>
      </Tooltip>

      <span className="flex-1" />

      {/* How the chart is drawn, and ways to take it with you. Icons only:
          each is set once and left alone. */}
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className={cn(PICK_ICON, showBidAsk && PICK_ON)}
              aria-label={t('chart.toolbar.bidAsk')}
              aria-pressed={showBidAsk}
              onClick={() => setShowBidAsk(!showBidAsk)}
            />
          }
        >
          <Equal />
        </TooltipTrigger>
        <TooltipContent>{t('chart.toolbar.bidAskTooltip')}</TooltipContent>
      </Tooltip>
      <Menubar className="flex h-auto gap-0.5 rounded-none border-0 bg-transparent p-0">
        {/* Crosshair */}
        <MenubarMenu>
          <Tooltip>
            <TooltipTrigger
              aria-label={t('chart.toolbar.crosshairMode')}
              render={<MenubarTrigger className={PICK_ICON} />}
            >
              <activeCrosshairOption.icon />
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.crosshairMode')}</TooltipContent>
          </Tooltip>
          <MenubarContent className="w-40">
            <MenubarGroup>
              <MenubarLabel>{t('chart.toolbar.crosshair')}</MenubarLabel>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarRadioGroup
              value={crosshairMode}
              onValueChange={(v) => setCrosshairMode(v as CrosshairMode)}
            >
              {CROSSHAIR_MODE_OPTIONS.map((option) => (
                <MenubarRadioItem key={option.value} value={option.value}>
                  <option.icon className="size-4" />
                  {t(option.labelKey)}
                </MenubarRadioItem>
              ))}
            </MenubarRadioGroup>
          </MenubarContent>
        </MenubarMenu>

        {/* Price scale */}
        <MenubarMenu>
          <Tooltip>
            <TooltipTrigger
              render={
                <MenubarTrigger
                  className={cn(PICK, 'px-2 font-mono text-xs')}
                />
              }
            >
              {activePriceScaleOption.shortLabel}
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.priceScale')}</TooltipContent>
          </Tooltip>
          <MenubarContent className="w-44">
            <MenubarGroup>
              <MenubarLabel>{t('chart.toolbar.priceScale')}</MenubarLabel>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarRadioGroup
              value={priceScaleMode}
              onValueChange={(v) => setPriceScaleMode(v as PriceScaleMode)}
            >
              {PRICE_SCALE_MODE_OPTIONS.map((option) => (
                <MenubarRadioItem key={option.value} value={option.value}>
                  <option.icon className="size-4" />
                  {t(option.labelKey)}
                </MenubarRadioItem>
              ))}
            </MenubarRadioGroup>
            <MenubarSeparator />
            <MenubarCheckboxItem
              checked={invertedScale}
              onCheckedChange={setInvertedScale}
            >
              <ArrowDownUp className="size-4" />
              {t('chart.toolbar.invertScale')}
            </MenubarCheckboxItem>
          </MenubarContent>
        </MenubarMenu>

        {/* Screenshot */}
        <MenubarMenu>
          <Tooltip>
            <TooltipTrigger
              aria-label={t('chart.toolbar.screenshot')}
              render={<MenubarTrigger className={PICK_ICON} />}
            >
              <Camera />
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.screenshot')}</TooltipContent>
          </Tooltip>
          <MenubarContent className="w-48">
            <MenubarGroup>
              <MenubarLabel>{t('chart.toolbar.screenshot')}</MenubarLabel>
            </MenubarGroup>
            <MenubarSeparator />
            <MenubarItem onClick={() => void handleScreenshot('copy')}>
              <Copy className="size-4" />
              {t('chart.toolbar.copyImage')}
            </MenubarItem>
            <MenubarItem onClick={() => void handleScreenshot('download')}>
              <Download className="size-4" />
              {t('chart.toolbar.downloadImage')}
            </MenubarItem>
          </MenubarContent>
        </MenubarMenu>
      </Menubar>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className={PICK_ICON}
              aria-label={t('chart.toolbar.exportData')}
              onClick={() => setExportDataOpen(true)}
            />
          }
        >
          <FileSpreadsheet />
        </TooltipTrigger>
        <TooltipContent>{t('chart.toolbar.exportData')}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              className={PICK_ICON}
              aria-label={
                isFullscreen
                  ? t('chart.toolbar.exitFullscreen')
                  : t('chart.toolbar.fullscreen')
              }
              onClick={() => setIsFullscreen(!isFullscreen)}
            />
          }
        >
          {isFullscreen ? <Minimize2 /> : <Maximize2 />}
        </TooltipTrigger>
        <TooltipContent>
          {isFullscreen
            ? t('chart.toolbar.exitFullscreen')
            : t('chart.toolbar.fullscreen')}
        </TooltipContent>
      </Tooltip>

      <ChartExportDataDialog
        open={exportDataOpen}
        onOpenChange={setExportDataOpen}
        chartRef={chartRef}
        pairKey={chartSeries[0]?.id ?? ''}
        market={market}
        timeframe={timeframe}
      />
    </div>
  )
}
