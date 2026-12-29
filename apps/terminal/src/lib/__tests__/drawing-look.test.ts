// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  DRAWING_HUE,
  DRAWING_HUES,
  MAIN_SERIES_HUE,
  drawingStyles,
  nextCompareHue,
  withCompareHues,
} from '../drawing-look'
import { DRAWING_FAMILIES } from '../drawings/tools'

describe('drawings', () => {
  test('every tool in the toolbar has a colour, or it gets the engine’s own', () => {
    const tools = DRAWING_FAMILIES.flatMap((family) =>
      family.tools.map(({ tool }) => tool),
    )
    const styles = drawingStyles({})
    expect(tools.filter((tool) => !styles[tool]?.color)).toEqual([])
  })

  test('a colour somebody picked wins, one tool at a time', () => {
    const styles = drawingStyles({ line: { color: '#123456' } })
    expect(styles.line?.color).toBe('#123456')
    expect(styles.ray?.color).toBe(DRAWING_HUE)
  })

  test('the colour a line starts in is one of the swatches', () => {
    expect(DRAWING_HUES as ReadonlyArray<string>).toContain(DRAWING_HUE)
    expect(new Set(DRAWING_HUES).size).toBe(DRAWING_HUES.length)
  })
})

describe('compared pairs', () => {
  test('never share a colour with the main line or with each other', () => {
    const taken: Array<string> = []
    for (let i = 0; i < 6; i++) taken.push(nextCompareHue(taken))
    expect(new Set(taken).size).toBe(6)
    expect(taken).not.toContain(MAIN_SERIES_HUE)
  })

  test('a colour an older version handed out is replaced, a current one stays', () => {
    const current = nextCompareHue([])
    const [first, second] = withCompareHues([
      { pair: 'ETH-USDT', color: '#4aa8ff' },
      { pair: 'SOL-USDT', color: current },
    ])
    expect(second.color).toBe(current)
    expect(first.color).not.toBe('#4aa8ff')
    expect(first.color).not.toBe(current)
  })
})
