// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What `@pairlens/fast-financial-charts/react` had in it before the library
 * became a package per framework (3.0), for plugins that were built against it.
 * New ones import `@pairlens/fast-financial-charts-react`.
 */
import { useMemo, useRef } from 'react'
import { resolveTheme } from '@pairlens/fast-financial-charts/theme'
import type {
  Chart,
  ChartTheme,
  ChartThemeInput,
  DrawingToolType,
} from '@pairlens/fast-financial-charts/types'

export {
  DepthChart,
  FastFinancialChart,
  FastFinancialChart as FastFinancialChartCanvas,
} from '@pairlens/fast-financial-charts-react'

export const useFastChartController = () => useRef<Chart | null>(null)

export const useFastChartTheme = (theme?: ChartThemeInput): ChartTheme =>
  useMemo(() => resolveTheme(theme), [theme])

export const useFastChartDrawings = (chart: Chart | null) => ({
  setTool: (tool: DrawingToolType | null) => {
    chart?.executeCommand({ type: 'setActiveTool', payload: { tool } })
  },
  clear: () => {
    chart?.executeCommand({ type: 'clearDrawings', payload: {} })
  },
  removeSelected: (id: string) => {
    chart?.executeCommand({ type: 'removeDrawing', payload: { id } })
  },
})

/** The terminal has no use for the tools itself, so a plugin brings them. */
export const useFastChartMcp = (): never => {
  throw new Error(
    'useFastChartMcp is gone. Bundle createChartMcpAdapter from @pairlens/fast-financial-charts/mcp into the plugin and give it the chart.',
  )
}
