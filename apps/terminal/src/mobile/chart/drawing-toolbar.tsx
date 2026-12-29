// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The row of tools under the chart.
 *
 * Left to right: what you draw with (the pointer and the two tools you took
 * last), what you take from (indicators, all the tools), and what goes for all
 * the drawings (snap, the list of them, undo).
 *
 * Every tool goes through `chartActions.applyTool`, the one way the toolbar of
 * the computer, the keyboard and the assistant use too, so recents and the
 * `drawing_tool_selected` event are recorded in one place. Undo is the
 * engine's own history through `runCommand`, not a second one.
 *
 * `memo`, and it reads only ChartConfig and ChartActions: a streaming ticker
 * must leave it at zero re-renders.
 */
import { memo, useCallback } from 'react'
import {
  ChartSpline,
  Crosshair,
  EyeOff,
  Layers,
  Magnet,
  MousePointer2,
  Shapes,
  Undo2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PRESS } from '../primitives/press'
import { useLiveEvents } from './use-live-events'
import { IN_THE_ROW, useRecentTools } from './use-recent-tools'
import type { ChartToolSheetView } from './chart-tool-sheet'
import type { CrosshairMode } from '@pairlens/fast-financial-charts/types'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DrawingTool } from '@/lib/drawings/tools'
import { ToolGlyph } from '@/components/terminal/drawings/tool-glyph'
import { useDrawingCount } from '@/components/terminal/drawings/use-drawings'
import { drawingToolKey } from '@/lib/chart-drawing-tools'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

/**
 * What the button moves on to: snapping, free, gone. Free sits between the
 * other two so nobody loses the crosshair by pressing once too often.
 */
const NEXT_CROSSHAIR_MODE: Record<CrosshairMode, CrosshairMode> = {
  magnet: 'normal',
  normal: 'hidden',
  hidden: 'magnet',
}

const CROSSHAIR_ICON: Record<CrosshairMode, LucideIcon> = {
  magnet: Magnet,
  normal: Crosshair,
  hidden: EyeOff,
}

const ICON = { size: 21, strokeWidth: 1.9 }

export default memo(function MobileDrawingToolbar({
  sheet,
  onSheetChange,
  usable,
}: {
  /** Which of the sheets it opens is open. */
  sheet: ChartToolSheetView | null
  onSheetChange: (view: ChartToolSheetView | null) => void
  /** Out of reach while something covers it. */
  usable: boolean
}) {
  const { t } = useTranslation()
  const {
    activeIndicators,
    activeTool,
    activeToolMeta,
    chartRef,
    crosshairMode,
    drawingHistory,
  } = useChartConfig()
  const { applyTool, setCrosshairMode, runCommand } = useChartActions()
  const { tools } = useRecentTools()
  const drawingCount = useDrawingCount(chartRef, useLiveEvents())

  const activeKey = activeTool
    ? drawingToolKey(activeTool, activeToolMeta)
    : null
  const pick = ({ key, tool, meta }: DrawingTool) => {
    // The tool in your hand, pressed again, is put down.
    if (key === activeKey) applyTool(null)
    else applyTool(tool, meta)
  }

  const undo = useCallback(() => {
    runCommand({ type: 'undo', payload: {} })
  }, [runCommand])

  const CrosshairIcon = CROSSHAIR_ICON[crosshairMode]
  const indicatorCount = activeIndicators.length
  const toggle = (view: ChartToolSheetView) =>
    onSheetChange(sheet === view ? null : view)

  return (
    <div className="pl-tools" inert={!usable || undefined}>
      <Tool
        active={activeKey === null}
        label={t('chart.drawing.selectPan')}
        onPress={() => applyTool(null)}
      >
        <MousePointer2 {...ICON} />
      </Tool>
      {tools.slice(0, IN_THE_ROW).map((tool) => (
        <Tool
          active={tool.key === activeKey}
          key={tool.key}
          label={t(tool.labelKey)}
          onPress={() => pick(tool)}
        >
          <ToolGlyph name={tool.key} size={23} />
        </Tool>
      ))}

      <Tool
        active={sheet === 'indicators'}
        label={
          indicatorCount > 0
            ? t('mobile.chart.indicatorsActive', { count: indicatorCount })
            : t('chart.toolbar.indicators')
        }
        onPress={() => toggle('indicators')}
      >
        <ChartSpline {...ICON} />
        <Count of={indicatorCount} />
      </Tool>
      <Tool
        active={sheet === 'tools'}
        label={t('mobile.chart.drawingTools')}
        onPress={() => toggle('tools')}
      >
        <Shapes {...ICON} />
      </Tool>

      <Tool
        active={crosshairMode === 'magnet'}
        label={t('mobile.chart.crosshairMode', {
          mode: t(`chart.crosshairModes.${crosshairMode}`),
        })}
        onPress={() => setCrosshairMode(NEXT_CROSSHAIR_MODE[crosshairMode])}
      >
        <CrosshairIcon {...ICON} />
      </Tool>
      <Tool
        active={sheet === 'drawings'}
        label={
          drawingCount > 0
            ? t('mobile.chart.drawingsOnChart', { count: drawingCount })
            : t('chart.drawing.list.open')
        }
        onPress={() => toggle('drawings')}
      >
        <Layers {...ICON} />
        <Count of={drawingCount} />
      </Tool>
      <Tool
        disabled={!drawingHistory.canUndo}
        label={t('chart.drawing.undo')}
        onPress={undo}
      >
        <Undo2 {...ICON} />
      </Tool>
    </div>
  )
})

/** On the corner of a button whose name says it already. */
const Count = ({ of }: { of: number }) =>
  of > 0 ? (
    <span aria-hidden className="pl-tool-count">
      {of > 99 ? '99' : of}
    </span>
  ) : null

const Tool = memo(function Tool({
  active,
  disabled = false,
  label,
  onPress,
  children,
}: {
  /** Undefined on a button that is not a switch. */
  active?: boolean
  disabled?: boolean
  label: string
  onPress: () => void
  children: ReactNode
}) {
  return (
    <button
      aria-label={label}
      aria-pressed={active}
      className="pl-tool pl-press"
      data-on={active ? '' : undefined}
      disabled={disabled}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      {children}
    </button>
  )
})
