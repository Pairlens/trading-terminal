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

function oklab(value: string | undefined): [number, number, number] {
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

function distance(vars: ThemeVariableMap): number {
  const up = oklab(resolve(vars, '--up') ?? vars['--chart-2'])
  const down = oklab(resolve(vars, '--down') ?? vars['--destructive'])
  return Math.hypot(up[0] - down[0], up[1] - down[1], up[2] - down[2])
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
        expect(distance(theme[mode])).toBeGreaterThan(MIN_DISTANCE)
      })
    }
  }
})
