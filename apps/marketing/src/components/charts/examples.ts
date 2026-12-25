// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The snippets under "Paste one of these", with and without React. Each one was
// run against version 2.2.0 of the library before it went on the page.

/** What the chart next to a snippet does. */
export type Runs = 'minimal' | 'indicators' | 'ticks' | 'agent'

export interface Example {
  file: string
  code: string
  note: string
  runs: Runs
}

const WITH_REACT: ReadonlyArray<Example> = [
  {
    file: 'minimal.tsx',
    runs: 'minimal',
    note: 'One component, your bars and a height. That is a working chart, with zoom, crosshair and axes.',
    code: `import { FastFinancialChart }
  from '@pairlens/fast-financial-charts/react'

export function Minimal({ bars }) {
  return (
    <FastFinancialChart
      series={[{ id: 'BTC-USD', bars }]}
      timeframe="1m"
      style={{ height: 420 }}
    />
  )
}`,
  },
  {
    file: 'indicators.tsx',
    runs: 'indicators',
    note: 'Two of the 91 indicators. The average sits on the price, RSI gets a pane of its own.',
    code: `// 91 built in. Each one names the
// series it reads, and its pane.
<FastFinancialChart
  series={[{ id: 'BTC-USD', bars }]}
  indicators={[
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ]}
/>`,
  },
  {
    file: 'live-ticks.ts',
    runs: 'ticks',
    note: 'Ticks go straight to the engine, and React never renders. This chart just took 300 of them.',
    code: `// Same-bucket ticks change the last
// bar in place. A tick past the
// boundary rolls a new bar.
chartRef.current?.applyTick({
  seriesId: 'BTC-USD',
  ts: Date.now(),
  price: 64020.5,
  volume: 0.12,
})

// Bursts, for batched feeds
chartRef.current?.applyTicks(batch)`,
  },
  {
    file: 'ai-tools.ts',
    runs: 'agent',
    note: 'An agent gets 52 tools like this one. The call ran on this chart, and the reply is below.',
    code: `import { createChartMcpAdapter }
  from '@pairlens/fast-financial-charts/mcp'

const mcp = createChartMcpAdapter(
  chartRef.current,
)

await mcp.execute('addIndicator', {
  type: 'BollingerBands',
  seriesId: 'BTC-USD',
  params: { period: 20, stdDev: 2 },
})`,
  },
]

const WITHOUT_REACT: ReadonlyArray<Example> = [
  {
    file: 'chart.js',
    runs: 'minimal',
    note: 'The same engine, with no React anywhere. It needs a box on your page, your bars, and the canvases from layers.js.',
    code: `import { ChartEngine }
  from '@pairlens/fast-financial-charts'
import { layers } from './layers.js'

const box = document.querySelector('#chart')

const chart = new ChartEngine({
  elements: layers(box),
  props: {
    series: [{ id: 'BTC-USD', bars }],
    timeframe: '1m',
  },
})`,
  },
  {
    file: 'layers.js',
    runs: 'minimal',
    note: 'The React component makes these canvases for you. Without it you add them once, to any box with a size and position: relative.',
    code: `export function layers(box) {
  const add = (z, tag = 'canvas', to = box) => {
    const el = document.createElement(tag)
    el.style.cssText = \`position:absolute;z-index:\${z}\`
    return to.appendChild(el)
  }
  const panes = add(15, 'div')
  panes.style.inset = 'auto 0 0'
  return {
    container: box, gridCanvas: add(5),
    mainCanvas: add(10), overlayCanvas: add(20),
    uiCanvas: add(30), indicatorContainer: panes,
    indicatorCanvas: add(0, 'canvas', panes),
    indicatorUiCanvas: add(1, 'canvas', panes),
  }
}`,
  },
  {
    file: 'indicators.js',
    runs: 'indicators',
    note: 'Two of the 91 indicators. The average sits on the price, RSI gets a pane of its own.',
    code: `// 91 built in. Each one names the
// series it reads, and its pane.
chart.setIndicators([
  { type: 'EMA', seriesId: 'BTC-USD',
    params: { period: 21 } },
  { type: 'RSI', seriesId: 'BTC-USD',
    pane: 'separate' },
])`,
  },
  {
    file: 'live-ticks.js',
    runs: 'ticks',
    note: 'Ticks go straight to the engine. This chart just took 300 of them.',
    code: `// Same-bucket ticks change the last
// bar in place. A tick past the
// boundary rolls a new bar.
chart.applyTick({
  seriesId: 'BTC-USD',
  ts: Date.now(),
  price: 64020.5,
  volume: 0.12,
})

// Bursts, for batched feeds
chart.applyTicks(batch)`,
  },
  {
    file: 'ai-tools.js',
    runs: 'agent',
    note: 'An agent gets 52 tools like this one. The call ran on this chart, and the reply is below.',
    code: `import { createChartMcpAdapter }
  from '@pairlens/fast-financial-charts/mcp'

const mcp = createChartMcpAdapter(chart)

await mcp.execute('addIndicator', {
  type: 'BollingerBands',
  seriesId: 'BTC-USD',
  params: { period: 20, stdDev: 2 },
})`,
  },
]

export const EXAMPLES = { react: WITH_REACT, plain: WITHOUT_REACT } as const
export type Way = keyof typeof EXAMPLES

export const PACKAGE = '@pairlens/fast-financial-charts'
export const MANAGERS = [
  { value: 'npm', label: 'npm', command: 'npm install' },
  { value: 'pnpm', label: 'pnpm', command: 'pnpm add' },
  { value: 'yarn', label: 'yarn', command: 'yarn add' },
  { value: 'bun', label: 'bun', command: 'bun add' },
] as const
