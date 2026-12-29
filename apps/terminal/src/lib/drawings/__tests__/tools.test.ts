// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Every tool has to be in the toolbar, with a picture, and ask for its points. */
import { describe, expect, test } from 'bun:test'
import { createDefaultDrawingRegistry } from '@pairlens/fast-financial-charts/drawings'

import {
  BY_HAND,
  DRAWING_FAMILIES,
  familyOfTool,
  findDrawingTool,
  toolOfDrawing,
} from '../tools'
import { ghostOf } from '../ghost'
import { pointsOf } from '../points'
import { DRAWN_TOOLS } from '@/components/terminal/drawings/tool-glyph'
import en from '@/locales/en/translation.json'

const TOOLS = DRAWING_FAMILIES.flatMap(({ tools }) => tools)
const registry = createDefaultDrawingRegistry()

const say = (key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (at, part) => (at as Record<string, unknown> | undefined)?.[part],
      en,
    )

describe('the families', () => {
  test('have every tool of the chart once', () => {
    const keys = TOOLS.map(({ key }) => key)
    expect(keys).toHaveLength(45)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test('have a picture for each of them, and no picture too many', () => {
    expect([...DRAWN_TOOLS].sort()).toEqual(TOOLS.map(({ key }) => key).sort())
  })

  test.each(TOOLS.map((tool) => [tool.key, tool] as const))(
    '%s asks for as many points as the chart',
    (key, tool) => {
      expect(tool.points).toBe(registry.get(tool.tool)?.pointCount as number)
      expect(findDrawingTool(key)).toBe(tool)
      expect(familyOfTool(key)?.tools).toContain(tool)
      expect(say(tool.labelKey)).toBeString()
      if (tool.shortKey) expect(say(tool.shortKey)).toBeString()
    },
  )
})

/** A day of candles that go up in waves. */
const bars = Array.from({ length: 96 }, (_, index) => {
  const price = 100 + index * 0.2 + Math.sin(index / 5) * 4
  return {
    ts: 1_700_000_000_000 + index * 900_000,
    open: price,
    high: price + 1,
    low: price - 1,
    close: price,
  }
})
const window = { startIndex: 0, endIndex: 95 }

describe('what a tool shows of itself', () => {
  test.each(TOOLS.map((tool) => [tool.key, tool] as const))(
    '%s: a drawing of its own kind, on the candles',
    (key, tool) => {
      const ghost = ghostOf(tool, bars, window)
      if (!ghost) throw new Error('nothing to show')
      expect(toolOfDrawing(ghost)?.key).toBe(key)
      const points = pointsOf(ghost)
      if (tool.points > 1) expect(points).toHaveLength(tool.points)
      if (tool.points === BY_HAND) expect(points.length).toBeGreaterThan(9)
      const seen = bars.slice(20)
      for (const { ts, price } of points) {
        expect(ts).toBeGreaterThanOrEqual(seen[0].ts)
        expect(price).toBeWithin(90, 130)
      }
    },
  )

  test('a long goes up and a short goes down', () => {
    const [long, short] = ['long-position', 'short-position'].map((key) => {
      const [entry, target] = pointsOf(
        ghostOf(findDrawingTool(key)!, bars, window)!,
      )
      return target.price - entry.price
    })
    expect(long).toBeGreaterThan(0)
    expect(short).toBeLessThan(0)
  })

  test('nothing on a chart with hardly any candles', () => {
    const few = { startIndex: 40, endIndex: 50 }
    expect(ghostOf(findDrawingTool('line')!, bars, few)).toBeNull()
    expect(ghostOf(findDrawingTool('line')!, [], window)).toBeNull()
  })
})
