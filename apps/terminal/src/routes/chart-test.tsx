// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createFileRoute, notFound } from '@tanstack/react-router'
import { useRef, useState } from 'react'

import { FastFinancialChart } from '@pairlens/fast-financial-charts/react'
import { Button } from '@pairlens/ui/components/ui/button'
import type {
  BuiltInIndicatorType,
  ChartBar,
  ChartType,
  DrawingToolType,
  FastFinancialChartRef,
  IndicatorInstanceInput,
  Timeframe,
} from '@pairlens/fast-financial-charts/types'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { MAIN_SERIES_HUE, drawingStyles } from '@/lib/drawing-look'

const DRAWING_STYLES = drawingStyles({})

// Generate realistic-looking mock OHLCV data
function generateMockBars(count: number): Array<ChartBar> {
  const bars: Array<ChartBar> = []
  const now = Date.now()
  const intervalMs = 5 * 60 * 1000 // 5m candles
  let price = 42000 + Math.random() * 3000

  for (let i = 0; i < count; i++) {
    const volatility = 50 + Math.random() * 150
    const direction = Math.random() > 0.48 ? 1 : -1
    const move = direction * volatility

    const open = price
    const close = open + move
    const high = Math.max(open, close) + Math.random() * volatility * 0.5
    const low = Math.min(open, close) - Math.random() * volatility * 0.5
    const volume = 10 + Math.random() * 200

    bars.push({
      ts: now - (count - i) * intervalMs,
      open: Math.round(open * 100) / 100,
      high: Math.round(high * 100) / 100,
      low: Math.round(low * 100) / 100,
      close: Math.round(close * 100) / 100,
      volume: Math.round(volume * 100) / 100,
    })

    price = close
  }

  return bars
}

const CHART_TYPES: Array<ChartType> = [
  'candles',
  'heikinAshi',
  'line',
  'area',
  'bar',
  'baseline',
  'histogram',
]
const DRAWING_TOOLS: Array<DrawingToolType> = [
  'select',
  'line',
  'rectangle',
  'circle',
  'hline',
  'vline',
  'text',
]

export const Route = createFileRoute('/chart-test')({
  // Mock-data chart playground — dev-only, hidden from production builds.
  beforeLoad: () => {
    if (import.meta.env.PROD) throw notFound()
  },
  component: ChartTestPage,
})

function ChartTestPage() {
  const chartRef = useRef<FastFinancialChartRef>(null)
  const [bars] = useState(() => generateMockBars(300))
  const [chartType, setChartType] = useState<ChartType>('candles')
  const [activeTool, setActiveTool] = useState<DrawingToolType | null>(null)
  const [indicators, setIndicators] = useState<Array<IndicatorInstanceInput>>(
    [],
  )
  const timeframe: Timeframe = '5m'
  const theme = usePairlensChartTheme('background')

  const toggleIndicator = (type: BuiltInIndicatorType) => {
    setIndicators((prev) => {
      const exists = prev.find((i) => i.type === type)
      if (exists) {
        return prev.filter((i) => i.type !== type)
      }
      const input: IndicatorInstanceInput = {
        type,
        seriesId: 'BTC-MOCK',
        params:
          type === 'RSI' ? { period: 14 } : { fast: 12, slow: 26, signal: 9 },
      }
      return [...prev, input]
    })
  }

  return (
    <div className="flex h-screen w-screen flex-col bg-background">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 bg-card p-2 text-xs">
        <span className="text-muted-foreground">Chart type</span>
        {CHART_TYPES.map((type) => (
          <Button
            key={type}
            size="xs"
            variant={chartType === type ? 'solid' : 'outline'}
            onClick={() => setChartType(type)}
          >
            {type}
          </Button>
        ))}

        <span className="ml-3 text-muted-foreground">Tools</span>
        {DRAWING_TOOLS.map((tool) => (
          <Button
            key={tool}
            size="xs"
            variant={activeTool === tool ? 'solid' : 'outline'}
            onClick={() => setActiveTool(activeTool === tool ? null : tool)}
          >
            {tool}
          </Button>
        ))}

        <span className="ml-3 text-muted-foreground">Indicators</span>
        {(['RSI', 'MACD'] as const).map((type) => (
          <Button
            key={type}
            size="xs"
            variant={
              indicators.some((i) => i.type === type) ? 'solid' : 'outline'
            }
            onClick={() => toggleIndicator(type)}
          >
            {type}
          </Button>
        ))}

        <Button
          size="xs"
          variant="ghost"
          className="ml-3"
          onClick={() => chartRef.current?.executeCommand({ type: 'undo' })}
        >
          Undo
        </Button>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => chartRef.current?.executeCommand({ type: 'redo' })}
        >
          Redo
        </Button>
      </div>

      {/* Chart */}
      <div className="min-h-0 flex-1">
        <FastFinancialChart
          ref={chartRef}
          compareMode="indexed"
          chartType={chartType}
          activeTool={activeTool}
          indicators={indicators}
          controlled={{ indicators: true }}
          timeScale={{ rightOffset: 10 }}
          baselineConfig={{ baseValue: bars[0]?.close ?? 42000 }}
          series={[
            {
              id: 'BTC-MOCK',
              label: 'BTC/USD',
              bars,
              color: MAIN_SERIES_HUE,
              pricePrecision: 2,
            },
          ]}
          style={{ width: '100%', height: '100%' }}
          theme={theme}
          drawingStyleDefaults={DRAWING_STYLES}
          timeframe={timeframe}
        />
      </div>
    </div>
  )
}
