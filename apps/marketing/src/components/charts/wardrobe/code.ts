// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The code of the chart somebody dressed, ready to paste: what the library is
// told, the brush that paints the candles, and the layers behind them. The brush
// is the file this page runs, without its types.
import { SERIES } from '../market'
import { backdropOf } from './backdrops'
import { isStock, styleOf, themeOf, tintsOf } from './costumes'
import { lettersOf } from './letters'
import type { Costume } from './costumes'

const written = (value: unknown) =>
  JSON.stringify(value, null, 2)
    .replace(/"([a-zA-Z_$][\w$]*)":/g, '$1:')
    .replace(/"((?:[^"\\]|\\.)*)"/g, (whole, inside: string) =>
      inside.includes("'") || inside.includes('\\') ? whole : `'${inside}'`,
    )

/** A file of this folder as plain JavaScript. */
export const untyped = (source: string) =>
  source
    .replace(/^(\/\/.*\n)+/, '')
    .replace(/^import [^']*'.*\n/gm, '')
    .replace(/^export (const brush)/m, '$1')
    .replace(/^export /gm, '')
    .replace(
      /: (number|string|Brush|Style|Plot|PrimitivePaneRenderContext|SeriesPrimitiveInput)\b/g,
      '',
    )
    .trim()

export function codeOf(
  wears: Costume,
  files: { paint: string; brush: string },
): string {
  const stock = isStock(wears)
  const { family, from } = lettersOf(wears.letters)
  const layers = backdropOf(wears.backdrop).layers(tintsOf(wears))
  const own = `
// Your own candles. The library calls this with every frame.
${untyped(files.paint)}

${untyped(files.brush)}

const plugins = {
  primitives: [
    paintWith(brush, ${written(styleOf(wears, SERIES)).replace(/\n/g, '\n    ')}),
  ],
}

`
  const behind = `
const behind = ${written(layers.map(({ style }) => style))}
`
  return `${from ? `import { useEffect, useState } from 'react'\n` : ''}import { FastFinancialChart } from '@pairlens/fast-financial-charts/react'
${from ? `// npm install ${from}\nimport '${from}'\n` : ''}
const theme = ${written(themeOf(wears))}
${stock ? '' : own}${layers.length ? behind : ''}
export function Chart({ bars }) {
  // Leave the volume in to see it at the bottom.
  const quiet = bars.map((bar) => ({ ...bar, volume: 0 }))
${
  from
    ? `  // A canvas does not wait for its letters.
  const [ready, setReady] = useState(false)
  useEffect(() => {
    document.fonts.load(${JSON.stringify(`16px ${family}`)}).then(() => setReady(true))
  }, [])
  if (!ready) return null
`
    : ''
}  return (
    <div
      style={{
        position: 'relative',
        height: 420,
        overflow: 'hidden',
        background: '${wears.ground}',
        fontFamily: ${JSON.stringify(family)},
      }}
    >${
      layers.length
        ? `
      {behind.map((style, at) => (
        <div key={at} style={{ position: 'absolute', inset: 0, ...style }} />
      ))}`
        : ''
    }
      <FastFinancialChart
        series={[{ id: '${SERIES}', bars: quiet, pricePrecision: 0 }]}
        timeframe="1m"
        defaultViewport={{ type: 'last-bars', bars: 40 }}
        chartType="${stock ? 'candles' : 'baseline'}"
        theme={theme}
        style={{ height: '100%' }}${
          stock
            ? ''
            : `
        // Without a base it draws nothing, and still follows the prices.
        baselineConfig={{ baseValue: NaN }}
        plugins={plugins}`
        }
      />
    </div>
  )
}
`
}
