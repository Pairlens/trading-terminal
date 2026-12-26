// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'

import { CHART_TIME_AXIS_HEIGHT } from '../lib/mobile-geometry'

const CHART_DIR = join(import.meta.dir, '..', 'chart')

/**
 * The gutter under the plot is one number. A finger mark or a limit line that
 * assumes another one lands a few pixels off the price it claims to be on.
 */
describe('the time axis gutter', () => {
  test('the chart is given the shared height', () => {
    const chart = readFileSync(join(CHART_DIR, 'mobile-chart.tsx'), 'utf8')
    expect(chart).toContain('timeAxisHeight: CHART_TIME_AXIS_HEIGHT')
  })

  test('nothing over the chart writes the number down again', () => {
    const literal = new RegExp(
      `timeAxisHeight: ${CHART_TIME_AXIS_HEIGHT}\\b|plotHeight \\+ ${CHART_TIME_AXIS_HEIGHT}\\b`,
    )
    const offenders = readdirSync(CHART_DIR)
      .filter((name) => /\.tsx?$/.test(name))
      .filter((name) =>
        literal.test(readFileSync(join(CHART_DIR, name), 'utf8')),
      )
    expect(offenders).toEqual([])
  })
})
