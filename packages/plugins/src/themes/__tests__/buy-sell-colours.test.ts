// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A buy must never look like a sell.
 *
 * The order book, the trades tape and the order ticket paint with `--up` and
 * `--down`, which the base stylesheet points at the theme's `--chart-2` and
 * `--destructive` unless the theme sets its own. Nothing in the type system
 * says so, and three themes used `--chart-2` for a red or a brown: Night City
 * painted both sides of the book in the same crimson, on the ticket's Buy
 * button too.
 *
 * The second rule is that the book and the chart agree. Burnt Orange drew
 * falling candles in the blue it used for buys.
 */
import { describe, expect, test } from 'bun:test'

import * as themeExports from '../index.ts'
import type { PluginInstance, PluginManifest } from '@pairlens/plugin-system'
import type { ThemeDefinition, ThemeVariableMap } from '../types.ts'

/**
 * Distance in OKLab, where equal steps look about equally different. The three
 * broken themes measured between 0 and 0.07. 0.1 is the floor for "two
 * colours", not a target: most themes sit above 0.25.
 */
const MIN_DISTANCE = 0.1

type Oklab = [number, number, number]

function oklab(value: string | undefined): Oklab {
  const match = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value ?? '')
  if (!match) throw new Error(`not a plain oklch() colour: ${value}`)
  const [l, c, h] = match.slice(1).map(Number)
  const hue = (h * Math.PI) / 180
  return [l, c * Math.cos(hue), c * Math.sin(hue)]
}

/** Follows the one level of `var(--x)` a theme may use to point at itself. */
function resolve(vars: ThemeVariableMap, name: string): string | undefined {
  const value = vars[name]
  const alias = /^var\((--[\w-]+)\)$/.exec(value ?? '')
  return alias ? vars[alias[1]] : value
}

function buyColour(vars: ThemeVariableMap): Oklab {
  return oklab(resolve(vars, '--up') ?? vars['--chart-2'])
}

function sellColour(vars: ThemeVariableMap): Oklab {
  return oklab(resolve(vars, '--down') ?? vars['--destructive'])
}

/** The chart palettes are hex, because the WebGL engine reads no CSS. */
function hexToOklab(hex: string): Oklab {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function distance(a: Oklab, b: Oklab): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

const factories = Object.entries(themeExports).filter(([name]) =>
  name.startsWith('create'),
) as Array<[string, (manifest: PluginManifest) => PluginInstance]>

const themes = await Promise.all(
  factories.map(async ([, create]) => {
    const plugin = create({} as PluginManifest)
    return (await plugin.execute({
      capability: 'theme:override',
      params: {},
      context: {
        pair: '',
        market: '',
        timeframe: '',
        mode: 'paper',
        country: '',
      },
    })) as ThemeDefinition
  }),
)

describe('buy and sell colours', () => {
  test('covers every bundled theme', () => {
    expect(themes).toHaveLength(18)
  })

  for (const theme of themes) {
    for (const mode of ['light', 'dark'] as const) {
      test(`${theme.id} tells them apart in ${mode} mode`, () => {
        const vars = theme[mode]
        expect(distance(buyColour(vars), sellColour(vars))).toBeGreaterThan(
          MIN_DISTANCE,
        )
      })

      const palette = mode === 'dark' ? theme.chart : theme.chartLight
      const { upCandle, downCandle } = palette ?? {}
      if (!upCandle || !downCandle) continue
      test(`${theme.id} buys in its rising candle's colour in ${mode} mode`, () => {
        const buy = buyColour(theme[mode])
        expect(distance(buy, hexToOklab(upCandle))).toBeLessThan(
          distance(buy, hexToOklab(downCandle)),
        )
      })
    }
  }
})
