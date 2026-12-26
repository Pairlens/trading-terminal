// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The row of tools under the chart.
 *
 * Left to right: what you draw with (the cursor and the two tools you last
 * took), what you draw from (indicators, all the tools), and what you do to
 * the drawings (snap, undo, clear).
 *
 * Every tool goes through `chartActions.applyTool`, the one way the desktop
 * rail, the keyboard and the assistant use too, so recents and the
 * `drawing_tool_selected` event are recorded in one place. Undo is the
 * engine's own history through `runCommand`, not a second one.
 *
 * `memo`, and it reads only ChartConfig and ChartActions: a streaming ticker
 * must leave it at zero re-renders.
 */
import { memo, useCallback, useMemo } from 'react'
import {
  ChartSpline,
  Crosshair,
  EyeOff,
  Grid2x2,
  Magnet,
  MousePointer2,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Glyph } from '../primitives/glyphs'
import { PRESS } from '../primitives/press'
import { SELECT_SLOT, SLOT_GLYPHS, useDrawingSlots } from './use-drawing-slots'
import type { ChartToolSheetView } from './chart-tool-sheet'
import type { CrosshairMode } from '@pairlens/fast-financial-charts/types'
import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { toast } from '@/lib/messages'
import { findDrawingTool } from '@/components/terminal/drawing-tool-catalog'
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
  /** Which of the two sheets it opens is open. */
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
    crosshairMode,
    drawingHistory,
  } = useChartConfig()
  const { applyTool, setCrosshairMode, clearAllDrawings, runCommand } =
    useChartActions()
  const { slots } = useDrawingSlots()

  const activeKey = activeTool
    ? drawingToolKey(activeTool, activeToolMeta)
    : SELECT_SLOT

  const resolved = useMemo(
    () =>
      slots.map((key) => ({
        key,
        option: key === SELECT_SLOT ? null : findDrawingTool(key),
      })),
    [slots],
  )

  const pickSlot = useCallback(
    (key: string) => {
      const option = key === SELECT_SLOT ? null : findDrawingTool(key)
      // The tool in your hand, pressed again, is put down: a tool stays armed
      // after every drawing, so there has to be a way out under the thumb.
      if (!option || key === activeKey) applyTool(null)
      else applyTool(option.tool, option.meta)
    },
    [activeKey, applyTool],
  )

  const confirmClear = useCallback(() => {
    toast.warning(t('mobile.chart.clearConfirm'), {
      action: {
        label: t('chart.drawing.clearDrawings'),
        onClick: () => clearAllDrawings(),
      },
    })
  }, [clearAllDrawings, t])

  const undo = useCallback(() => {
    runCommand({ type: 'undo', payload: {} })
  }, [runCommand])

  const CrosshairIcon = CROSSHAIR_ICON[crosshairMode]
  const indicatorCount = activeIndicators.length
  const toggle = (view: ChartToolSheetView) =>
    onSheetChange(sheet === view ? null : view)

  return (
    <div className="pl-tools" inert={!usable || undefined}>
      {resolved.map(({ key, option }) => {
        const glyph = SLOT_GLYPHS[key]
        const Icon = option?.icon
        return (
          <Tool
            active={key === activeKey}
            key={key}
            label={
              key === SELECT_SLOT
                ? t('chart.drawing.selectPan')
                : option
                  ? t(option.labelKey)
                  : key
            }
            onPress={() => pickSlot(key)}
          >
            {key === SELECT_SLOT ? (
              <MousePointer2 {...ICON} />
            ) : glyph ? (
              <Glyph name={glyph} size={21} strokeWidth={1.9} />
            ) : Icon ? (
              <Icon className="size-[21px]" />
            ) : null}
          </Tool>
        )
      })}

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
        {indicatorCount > 0 ? (
          // Already in the button's name.
          <span aria-hidden className="pl-tool-count">
            {indicatorCount > 99 ? '99' : indicatorCount}
          </span>
        ) : null}
      </Tool>
      <Tool
        active={sheet === 'tools'}
        label={t('mobile.chart.drawingTools')}
        onPress={() => toggle('tools')}
      >
        <Grid2x2 {...ICON} />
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
        disabled={!drawingHistory.canUndo}
        label={t('chart.drawing.undo')}
        onPress={undo}
      >
        <Undo2 {...ICON} />
      </Tool>
      <Tool label={t('chart.drawing.clearDrawings')} onPress={confirmClear}>
        <Trash2 {...ICON} />
      </Tool>
    </div>
  )
})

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
