// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every tool a finger can draw with, as a picture of what it leaves behind.
 *
 * Grouped the way a hand reaches for them and not by the nine categories of
 * the desktop's rail. Each entry is still a key of `TOOL_CATEGORIES`: name,
 * engine tool and preset come from there, so a tool that changes there changes
 * here. Picking one closes the sheet and puts it in the row under the chart.
 */
import { memo, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { PRESS } from '../primitives/press'
import { MOBILE_DRAWING_SECTIONS } from './drawing-sections'
import { ToolPicture } from './tool-pictures'
import type { DrawingToolOption } from '@/components/terminal/drawing-tool-catalog'
import { findDrawingTool } from '@/components/terminal/drawing-tool-catalog'
import { drawingToolKey } from '@/lib/chart-drawing-tools'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

export default memo(function DrawingToolsPanel({
  onClose,
  onPick,
}: {
  /** Puts the sheet away once a tool is in hand. */
  onClose: () => void
  /** Moves the tool into the row under the chart. */
  onPick: (key: string) => void
}) {
  const { t } = useTranslation()
  const { activeTool, activeToolMeta } = useChartConfig()
  const { applyTool } = useChartActions()

  const activeKey = activeTool
    ? drawingToolKey(activeTool, activeToolMeta)
    : null

  // A key the catalog no longer has is dropped, not drawn as an empty tile.
  const sections = useMemo(
    () =>
      MOBILE_DRAWING_SECTIONS.map((section) => ({
        labelKey: section.labelKey,
        tools: section.keys.flatMap((key) => {
          const option = findDrawingTool(key)
          return option ? [{ key, option }] : []
        }),
      })).filter((section) => section.tools.length > 0),
    [],
  )

  const pick = useCallback(
    (key: string, option: DrawingToolOption) => {
      applyTool(option.tool, option.meta)
      onPick(key)
      onClose()
    },
    [applyTool, onClose, onPick],
  )

  return sections.map((section) => (
    <section className="mt-3 first:mt-1" key={section.labelKey}>
      <h2 className="mb-1.5 text-[13px] font-medium text-muted-foreground">
        {t(section.labelKey)}
      </h2>
      <div className="grid grid-cols-4 gap-[7px]">
        {section.tools.map(({ key, option }) => (
          <button
            aria-pressed={key === activeKey}
            className="pl-draw-tile pl-press"
            key={key}
            onClick={() => pick(key, option)}
            type="button"
            {...PRESS}
          >
            <ToolPicture icon={option.icon} name={key} />
            <span>{t(option.labelKey)}</span>
          </button>
        ))}
      </div>
    </section>
  ))
})
