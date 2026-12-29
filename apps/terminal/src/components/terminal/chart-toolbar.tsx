// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  ArrowDownUp,
  Camera,
  ChevronDown,
  Copy,
  Crosshair,
  Download,
  Equal,
  EyeOff,
  FileSpreadsheet,
  GitCompareArrows,
  Hash,
  History,
  Magnet,
  Maximize2,
  Minimize2,
  Percent,
  Scaling,
  SquareFunction,
  TrendingUp,
  X,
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
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'
import type {
  CrosshairMode,
  PriceScaleMode,
} from '@pairlens/fast-financial-charts/types'
import { toast } from '@/lib/messages'
import { PICK, PICK_ICON, PICK_ON } from '@/components/chrome/picks'
import {
  TIMEFRAME_OPTIONS,
  supportedTimeframeOptions,
} from '@/lib/chart-timeframes'
import { ChartSymbolChip } from '@/components/terminal/chart-symbol-chip'
import { ChartTypeMenu } from '@/components/terminal/chart-type-menu'
import { ChartValueSwitch } from '@/components/terminal/chart-value-switch'
import { ToolbarTooltip } from '@/components/terminal/toolbar-tooltip'
import { useClearCompare } from '@/components/terminal/compare/use-clear-compare'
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

/** The six worth a click of their own. The rest are one menu away. */
const QUICK_TIMEFRAMES = new Set(['1m', '5m', '15m', '1h', '4h', '1d'])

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
    crosshairMode,
    priceScaleMode,
    showBidAsk,
    invertedScale,
    replayActive,
    isFullscreen,
    indicatorPaletteOpen,
    comparePanelOpen,
    compareSymbols,
    chartRef,
    chartSeries,
  } = useChartConfig()
  const {
    setTimeframe,
    setCrosshairMode,
    setPriceScaleMode,
    setShowBidAsk,
    setInvertedScale,
    setIndicatorPaletteOpen,
    setComparePanelOpen,
    setIsFullscreen,
    startReplay,
    exitReplay,
  } = useChartActions()

  const clearCompare = useClearCompare('toolbar')
  const comparing = compareSymbols.length > 0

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

  // Re-render on rebind so every shortcut label below stays truthful.
  useKeybindingsVersion()
  const indicatorsShortcut = useKeybindingLabel('chart.indicators')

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
      <Menubar className="flex h-auto min-w-0 gap-0.5 rounded-none border-0 bg-transparent p-0">
        {/* Timeframe */}
        <MenubarMenu>
          <ToolbarTooltip>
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
          </ToolbarTooltip>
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

        <ChartTypeMenu />
      </Menubar>

      <ToolbarTooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={t('chart.toolbar.indicators')}
              aria-expanded={indicatorPaletteOpen}
              className={PICK}
              onClick={() => setIndicatorPaletteOpen((open) => !open)}
            />
          }
        >
          <SquareFunction className="size-4" />
          <span className="@max-[560px]/pane:hidden @min-[640px]/pane:@max-[740px]/pane:hidden">
            {t('chart.toolbar.indicators')}
          </span>
          <ShortcutHint keys={indicatorsShortcut} />
        </TooltipTrigger>
        <TooltipContent>
          {t('chart.toolbar.addIndicator')}{' '}
          {indicatorsShortcut ? <Kbd>{indicatorsShortcut}</Kbd> : null}
        </TooltipContent>
      </ToolbarTooltip>

      {/* With pairs on the chart it is one block with a way to empty it. */}
      <span
        className={cn(
          'flex shrink-0 items-center rounded-pick',
          comparing && 'bg-raised',
        )}
      >
        <ToolbarTooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label={t('chart.compare.short')}
                aria-expanded={comparePanelOpen}
                className={cn(PICK, comparing && 'pr-1 text-foreground')}
                onClick={() => setComparePanelOpen((open) => !open)}
              />
            }
          >
            <GitCompareArrows className="size-4" />
            <span className="@max-[900px]/pane:hidden">
              {t('chart.compare.short')}
            </span>
            {comparing ? compareSymbols.length : null}
          </TooltipTrigger>
          <TooltipContent>{t('chart.compare.tooltip')}</TooltipContent>
        </ToolbarTooltip>
        {comparing ? (
          <ToolbarTooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  className={cn(
                    PICK_ICON,
                    'px-[5px] hover:bg-key [&_svg]:size-3.5',
                  )}
                  aria-label={t('chart.compare.clear')}
                  onClick={clearCompare}
                />
              }
            >
              <X />
            </TooltipTrigger>
            <TooltipContent>{t('chart.compare.clear')}</TooltipContent>
          </ToolbarTooltip>
        ) : null}
      </span>

      <ToolbarTooltip>
        <TooltipTrigger
          render={
            <button
              type="button"
              aria-label={t('chart.replay.title')}
              className={cn(PICK, replayActive && PICK_ON)}
              aria-pressed={replayActive}
              onClick={() => (replayActive ? exitReplay() : startReplay())}
            />
          }
        >
          <History className="size-4" />
          <span className="@max-[900px]/pane:hidden">
            {t('chart.replay.title')}
          </span>
        </TooltipTrigger>
        <TooltipContent>{t('chart.replay.tooltip')}</TooltipContent>
      </ToolbarTooltip>

      <span className="flex-1" />

      <ChartValueSwitch />

      {/* How the chart is drawn, and ways to take it with you. Icons only:
          each is set once and left alone. */}
      <ToolbarTooltip>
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
      </ToolbarTooltip>
      <Menubar className="flex h-auto gap-0.5 rounded-none border-0 bg-transparent p-0">
        {/* Crosshair */}
        <MenubarMenu>
          <ToolbarTooltip>
            <TooltipTrigger
              aria-label={t('chart.toolbar.crosshairMode')}
              render={<MenubarTrigger className={PICK_ICON} />}
            >
              <activeCrosshairOption.icon />
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.crosshairMode')}</TooltipContent>
          </ToolbarTooltip>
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
          <ToolbarTooltip>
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
          </ToolbarTooltip>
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
          <ToolbarTooltip>
            <TooltipTrigger
              aria-label={t('chart.toolbar.screenshot')}
              render={<MenubarTrigger className={PICK_ICON} />}
            >
              <Camera />
            </TooltipTrigger>
            <TooltipContent>{t('chart.toolbar.screenshot')}</TooltipContent>
          </ToolbarTooltip>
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
      <ToolbarTooltip>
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
      </ToolbarTooltip>
      <ToolbarTooltip>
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
      </ToolbarTooltip>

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
