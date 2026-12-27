// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The code of the chart somebody made in the demo, ready to paste.
import { SERIES } from '../market'
import { themeOf } from '../look'
import { instanceOf } from './indicators'
import type { ChartType } from '@pairlens/fast-financial-charts'
import type { Look } from '../look'
import type { Worn } from './indicators'

/** What the demo shows: everything it can be asked for again. */
export interface Recipe {
  type: ChartType
  worn: ReadonlyArray<Worn>
  look: Look
}

const quoted = (value: unknown): string =>
  JSON.stringify(value)
    .replace(/'/g, "\\'")
    .replace(/"([a-zA-Z_$][\w$]*)":/g, '$1:')
    .replace(/"/g, "'")
    .replace(/([:,{])(?=\S)/g, '$1 ')
    .replace(/([^{\s])}/g, '$1 }')

export function codeOf({ type, worn, look }: Recipe): string {
  const { background, axisBackground, grid, axisText, upCandle, downCandle } =
    themeOf(look)
  const theme = {
    background,
    axisBackground,
    grid,
    axisText,
    upCandle,
    downCandle,
  }
  const indicators = worn.map((one) => {
    const { type: kind, params = {}, pane, color } = instanceOf(one, look)
    return `  ${quoted({
      type: kind,
      seriesId: SERIES,
      ...(Object.keys(params).length > 0 && { params }),
      pane,
      color,
    })},`
  })
  return `import { FastFinancialChart } from '@pairlens/fast-financial-charts-react'

// Everything but the component at the end is the same for Svelte, Solid, Vue,
// Angular and plain TypeScript: pairlens.finance/charts#start
const theme = {
${Object.entries(theme)
  .map(([key, value]) => `  ${key}: '${value}',`)
  .join('\n')}
}

const indicators = [
${indicators.join('\n')}
]

export function Chart({ bars }) {
  return (
    <FastFinancialChart
      series={[{ id: '${SERIES}', bars, color: '${look.line}' }]}
      timeframe="1m"
      chartType="${type}"
      theme={theme}
      indicators={indicators}
      style={{ height: 480 }}
    />
  )
}
`
}
