// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CHART_MCP_TOOLS } from '@pairlens/fast-financial-charts/mcp'
import { describe, expect, test } from 'bun:test'
import { BOX } from '../box'
import { TYPES } from '../bench'

const LIBRARY = dirname(
  fileURLToPath(import.meta.resolve('@pairlens/fast-financial-charts')),
)
const typings = (file: string) =>
  readFileSync(join(LIBRARY, 'types', file), 'utf8')

/** The members of a union of words in the library's own typings. */
function words(file: string, name: string): Array<string> {
  const union = typings(file).match(new RegExp(`type ${name} = ([^;]*);`))
  return Array.from(union?.[1].matchAll(/'([^']+)'/g) ?? [], ([, word]) => word)
}
const count = (of: string) => BOX.find((one) => one.of === of)?.count

describe('what comes in the box, on /charts', () => {
  test('is what the installed library has', () => {
    // The number the library gives itself. Its code has one more, the Chaikin
    // Oscillator, which its own list leaves out.
    const documented = readFileSync(
      join(LIBRARY, '../../INDICATORS.md'),
      'utf8',
    )
    expect(documented).toContain(
      `Supported (${count('indicators built in')} / `,
    )
    expect(
      words('indicators.d.ts', 'BuiltInIndicatorType').length,
    ).toBeGreaterThanOrEqual(count('indicators built in') ?? Infinity)
    // The cursor is a tool to the library, and draws nothing.
    expect(count('drawing tools')).toBe(
      words('drawings.d.ts', 'BuiltInDrawingToolType').filter(
        (tool) => tool !== 'select',
      ).length,
    )
    expect(count('tools for an AI agent')).toBe(CHART_MCP_TOOLS.length)
    expect(count('price scale modes')).toBe(
      words('viewport.d.ts', 'PriceScaleMode').length,
    )
  })

  test('has every chart type as a button', () => {
    const types = words('data.d.ts', 'ChartType')
    expect(count('chart types')).toBe(types.length)
    expect(TYPES.map(({ value }) => value).sort()).toEqual(types.sort())
  })

  test('has no style sheet', () => {
    const files = readdirSync(LIBRARY, { recursive: true }) as Array<string>
    expect(files.filter((file) => file.endsWith('.css'))).toEqual([])
  })
})
