// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The snippets under "Copy a working example", for everything there is a package
// for. Each one was run against version 3.0.0 of the library before it went on
// the page.
import type { Way } from './frameworks'

/** What the chart next to a snippet does. */
export type Runs = 'minimal' | 'indicators' | 'ticks' | 'agent'

export interface Example {
  file: string
  code: string
  note: string
  runs: Runs
}

const NOTES: Record<Runs, string> = {
  minimal:
    'One component, your bars and a height. That is a working chart, with zoom, crosshair and axes.',
  indicators:
    'Two of the 91 indicators. The average sits on the price, RSI gets a pane of its own.',
  ticks:
    'Trades go straight to the chart, and nothing else on the page renders for a price. listenToTrades is your own feed, and returns how to stop it. This chart just took 300 trades.',
  agent:
    'An agent gets 53 tools like this one. The call ran on this chart, and the reply is below.',
}

const example = (
  runs: Runs,
  file: string,
  code: string,
  note = NOTES[runs],
): Example => ({ runs, file, code, note })

/** The same for everybody: it only wants the chart. */
const AGENT = example(
  'agent',
  'ai-tools.ts',
  `import { createChartMcpAdapter }
  from '@pairlens/fast-financial-charts/mcp'

const mcp = createChartMcpAdapter(chart)

await mcp.execute('addIndicator', {
  type: 'BollingerBands',
  seriesId: 'BTC-USD',
  params: { period: 20, stdDev: 2 },
})`,
)

const REACT = [
  example(
    'minimal',
    'minimal.tsx',
    `import { FastFinancialChart }
  from '@pairlens/fast-financial-charts-react'

export function Minimal({ bars }) {
  return (
    <FastFinancialChart
      series={[{ id: 'BTC-USD', bars }]}
      timeframe="1m"
      style={{ height: 420 }}
    />
  )
}`,
  ),
  example(
    'indicators',
    'indicators.tsx',
    `// 91 built in. Each one names the
// series it reads, and its pane.
<FastFinancialChart
  series={[{ id: 'BTC-USD', bars }]}
  timeframe="1m"
  indicators={[
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ]}
  style={{ height: 420 }}
/>`,
  ),
  example(
    'ticks',
    'live-ticks.tsx',
    `export function Live(options) {
  const [chart, setChart] = useState(null)

  // Stops with the component.
  useEffect(() => {
    if (chart) return listenToTrades(
      'BTC-USD',
      chart.applyTick,
    )
  }, [chart])

  return (
    <FastFinancialChart
      ref={setChart}
      {...options}
    />
  )
}`,
  ),
  AGENT,
]

const SVELTE = [
  example(
    'minimal',
    'Minimal.svelte',
    `<script>
  import { FastFinancialChart }
    from '@pairlens/fast-financial-charts-svelte'

  let { bars } = $props()
</script>

<FastFinancialChart
  series={[{ id: 'BTC-USD', bars }]}
  timeframe="1m"
  style="height: 420px"
/>`,
  ),
  example(
    'indicators',
    'Indicators.svelte',
    `<!-- 91 built in. Each one names the
     series it reads, and its pane. -->
<FastFinancialChart
  series={[{ id: 'BTC-USD', bars }]}
  timeframe="1m"
  indicators={[
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ]}
  style="height: 420px"
/>`,
  ),
  example(
    'ticks',
    'LiveTicks.svelte',
    `<script>
  import { FastFinancialChart }
    from '@pairlens/fast-financial-charts-svelte'

  let options = $props()
  let chart = $state.raw(null)

  // Stops with the component.
  $effect(() => {
    if (chart) return listenToTrades(
      'BTC-USD',
      chart.applyTick,
    )
  })
</script>

<FastFinancialChart bind:chart {...options} />`,
  ),
  AGENT,
]

const SOLID = [
  example(
    'minimal',
    'minimal.tsx',
    `import { FastFinancialChart }
  from '@pairlens/fast-financial-charts-solid'

export const Minimal = (props) => (
  <FastFinancialChart
    series={[{ id: 'BTC-USD', bars: props.bars }]}
    timeframe="1m"
    style={{ height: '420px' }}
  />
)`,
  ),
  example(
    'indicators',
    'indicators.tsx',
    `// 91 built in. Each one names the
// series it reads, and its pane.
<FastFinancialChart
  series={[{ id: 'BTC-USD', bars: props.bars }]}
  timeframe="1m"
  indicators={[
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ]}
  style={{ height: '420px' }}
/>`,
  ),
  example(
    'ticks',
    'live-ticks.tsx',
    `// What onReady returns is run when the
// chart goes, so the feed stops with it.
export const Live = (props) => (
  <FastFinancialChart
    {...props}
    onReady={(chart) =>
      listenToTrades(
        'BTC-USD',
        chart.applyTick,
      )
    }
  />
)`,
  ),
  AGENT,
]

const VUE = [
  example(
    'minimal',
    'Minimal.vue',
    `<script setup>
import { FastFinancialChart }
  from '@pairlens/fast-financial-charts-vue'

defineProps(['bars'])
</script>

<template>
  <FastFinancialChart
    :series="[{ id: 'BTC-USD', bars }]"
    timeframe="1m"
    style="height: 420px"
  />
</template>`,
  ),
  example(
    'indicators',
    'Indicators.vue',
    `<!-- 91 built in. Each one names the
     series it reads, and its pane. -->
<FastFinancialChart
  :series="[{ id: 'BTC-USD', bars }]"
  timeframe="1m"
  :indicators="[
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ]"
  style="height: 420px"
/>`,
  ),
  example(
    'ticks',
    'LiveTicks.vue',
    `<script setup>
import { FastFinancialChart }
  from '@pairlens/fast-financial-charts-vue'

// Stops with the component.
const listen = (chart, onCleanup) =>
  onCleanup(listenToTrades(
    'BTC-USD',
    chart.applyTick,
  ))
</script>

<template>
  <!-- Its options come as attributes. -->
  <FastFinancialChart @ready="listen" />
</template>`,
  ),
  AGENT,
]

const ANGULAR = [
  example(
    'minimal',
    'minimal.ts',
    `import { Component, input } from '@angular/core'
import { FastFinancialChart }
  from '@pairlens/fast-financial-charts-angular'
import type { ChartBar }
  from '@pairlens/fast-financial-charts'

@Component({
  selector: 'app-minimal',
  imports: [FastFinancialChart],
  template: \`
    <fast-financial-chart
      [series]="[{ id: 'BTC-USD', bars: bars() }]"
      timeframe="1m"
      style="height: 420px"
    />
  \`,
})
export class Minimal {
  readonly bars = input.required<ChartBar[]>()
}`,
  ),
  example(
    'indicators',
    'indicators.html',
    `<!-- 91 built in. Each one names the
     series it reads, and its pane. -->
<fast-financial-chart
  [series]="[{ id: 'BTC-USD', bars: bars() }]"
  timeframe="1m"
  [indicators]="[
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ]"
  style="height: 420px"
/>`,
    `${NOTES.indicators} A worker computes them, if you give the Angular CLI the one-line file from the README.`,
  ),
  example(
    'ticks',
    'live-ticks.ts',
    `// In the class of the component that
// has the chart in its template.
readonly view = viewChild(FastFinancialChart)

constructor() {
  // Starts and stops with the chart.
  effect((onCleanup) => {
    const chart = this.view()?.chart()
    if (chart) onCleanup(listenToTrades(
      'BTC-USD',
      chart.applyTick,
    ))
  })
}`,
  ),
  AGENT,
]

const PLAIN = [
  example(
    'minimal',
    'chart.ts',
    `import { createChart }
  from '@pairlens/fast-financial-charts'

// Any element with a height.
const box = document.getElementById('chart')!

const chart = createChart(box, {
  series: [{ id: 'BTC-USD', bars }],
  timeframe: '1m',
})`,
    'One call, an element with a height and your bars. That is a working chart, with zoom, crosshair and axes.',
  ),
  example(
    'indicators',
    'indicators.ts',
    `// 91 built in. Each one names the
// series it reads, and its pane.
chart.setOptions({
  indicators: [
    { type: 'EMA', seriesId: 'BTC-USD',
      params: { period: 21 } },
    { type: 'RSI', seriesId: 'BTC-USD',
      pane: 'separate' },
  ],
})`,
    'Two of the 91 indicators. The average sits on the price, RSI gets a pane of its own. Every other option is set the same way, at any time.',
  ),
  example(
    'ticks',
    'live-ticks.ts',
    `// A trade within the last candle moves
// it. One past its end starts the next.
chart.applyTick({
  seriesId: 'BTC-USD',
  ts: Date.now(),
  price: 64020.5,
  volume: 0.12,
})

// Many at once, for busy feeds.
chart.applyTicks(trades)`,
    'Trades go straight to the chart. This one just took 300 of them.',
  ),
  AGENT,
]

export const EXAMPLES: Record<Way, ReadonlyArray<Example>> = {
  react: REACT,
  svelte: SVELTE,
  solid: SOLID,
  vue: VUE,
  angular: ANGULAR,
  plain: PLAIN,
}
