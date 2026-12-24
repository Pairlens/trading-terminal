// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, test } from 'bun:test'
import { drawnWith, firstDrawings } from '../bench'
import { HOUSE, OUTFITS, contrast, onGround } from '../look'
import { history, makeBars } from '../market'
import { ALL_DRAWINGS, TOOL_COUNT } from '../play/drawings'
import {
  ALL,
  add,
  find,
  indicatorOf,
  inkOf,
  instanceOf,
  paramsOf,
  without,
} from '../play/indicators'
import { codeOf } from '../play/recipe'
import { SETS, isOurs, surprise, turns } from '../play/sets'
import { UNDER, boxAt, folded, follow, wayAt } from '../play/stage'
import type {
  ChartBar,
  DrawingShapeDefinition,
  IndicatorPane,
  SyncIndicatorComputeFn,
} from '@pairlens/fast-financial-charts'
import type { Room } from '../play/stage'

const LIBRARY = dirname(
  fileURLToPath(import.meta.resolve('@pairlens/fast-financial-charts')),
)
const { createDefaultIndicatorRegistry } = (await import(
  join(LIBRARY, 'core/indicators/registry.js')
)) as {
  createDefaultIndicatorRegistry: () => {
    get: (type: string) => {
      pane: IndicatorPane
      compute: SyncIndicatorComputeFn
    }
  }
}
const { createDefaultDrawingRegistry } = (await import(
  join(LIBRARY, 'core/drawings/registry.js')
)) as {
  createDefaultDrawingRegistry: () => {
    get: (type: string) => DrawingShapeDefinition | undefined
  }
}

const LOOKS = [HOUSE, ...OUTFITS]

describe('the indicators to pick from', () => {
  const registry = createDefaultIndicatorRegistry()
  const bars = makeBars(500)
  /** A short word for everything it draws. */
  const drawn = (type: string, params: Record<string, number>) =>
    Bun.hash(
      JSON.stringify(
        registry.get(type).compute({ bars, params, timeframeMs: 60_000 }),
      ),
    )

  test('are the 90 the library talks about, each of them once', () => {
    expect(ALL).toHaveLength(90)
    expect(new Set(ALL.map(({ type }) => type)).size).toBe(90)
    expect(new Set(ALL.map(({ name }) => name)).size).toBe(90)
  })

  for (const { type, name, pane, dials } of ALL)
    test(`${name}: every number does something`, () => {
      expect(pane).toBe(registry.get(type).pane)
      const start = paramsOf({ type, ink: 0 })
      const before = drawn(type, start)
      for (const { key, start: from, min, max } of dials) {
        expect(from).toBeGreaterThanOrEqual(min)
        expect(from).toBeLessThanOrEqual(max)
        const other = from + 3 <= max ? from + 3 : min
        expect(drawn(type, { ...start, [key]: other }), key).not.toBe(before)
      }
    })

  test('are found by what they are called and by what they are', () => {
    const names = (words: string) =>
      find(words).flatMap(({ indicators }) =>
        indicators.map(({ type }) => type),
      )
    expect(names('rsi')).toContain('RSI')
    expect(names(' Band ')).toContain('BollingerBands')
    expect(names('no such thing')).toEqual([])
    expect(names('')).toHaveLength(90)
  })

  test('come in an ink nobody else on the chart wears', () => {
    const worn = add([], 'SMA', 'EMA', 'HMA', 'RSI', 'WMA')
    expect(new Set(worn.map(({ ink }) => ink)).size).toBe(5)
    // The buttons over the chart have a colour of their own.
    expect(inkOf(HOUSE, worn[1].ink)).toBe('#ddb049')
    expect(add(worn, 'EMA')).toEqual(worn)
    expect(without(worn, 'EMA')).toHaveLength(4)
  })
})

describe('the drawing tools to pick from', () => {
  const registry = createDefaultDrawingRegistry()

  test('are all the library has', () => {
    expect(TOOL_COUNT).toBe(42)
    expect(new Set(ALL_DRAWINGS.map(({ name }) => name)).size).toBe(
      ALL_DRAWINGS.length,
    )
  })

  test('say how many points they take', () => {
    const NUMBERS: Record<number, string> = {
      0: 'as many points as you like',
      3: 'three',
      4: 'four',
      5: 'five',
      7: 'seven',
    }
    for (const { tool, hint } of ALL_DRAWINGS) {
      const points = registry.get(tool)?.pointCount
      if (points !== undefined && points in NUMBERS)
        expect(`${tool}: ${hint}`).toContain(NUMBERS[points])
      else expect(hint).not.toMatch(/three|four|five|seven|as many/)
    }
  })
})

describe('the ready-made sets', () => {
  test('have only things that are there, and each has a name', () => {
    expect(new Set(SETS.map(({ id }) => id)).size).toBe(SETS.length)
    for (const { worn } of SETS) {
      expect(worn.length).toBeGreaterThan(0)
      for (const one of worn) {
        const known = indicatorOf(one.type).dials.map(({ key }) => key)
        for (const key of Object.keys(one.params ?? {}))
          expect(known).toContain(key)
      }
    }
  })

  test('"Everything at once" says how much that is', () => {
    const { worn, of } = SETS.find(({ id }) => id === 'everything')!
    const over = worn.filter(
      ({ type }) => indicatorOf(type).pane === 'overlay',
    ).length
    expect([over, worn.length - over]).toEqual([11, 3])
    expect(of).toBe('Eleven on it, three under it')
  })

  test('draw on the market as it is, and take their drawings away again', () => {
    for (const { drawings } of SETS)
      for (const one of drawings?.(history()) ?? []) {
        expect(isOurs(one)).toBe(true)
        const points = 'points' in one ? one.points : []
        for (const { ts, price } of points as Array<{
          ts: number
          price: number
        }>) {
          expect(Number.isFinite(price)).toBe(true)
          expect(ts % 60_000).toBe(0)
        }
      }
    expect(firstDrawings(history()).every(isOurs)).toBe(true)
    expect(isOurs({ ...firstDrawings(history())[0], id: 'mine' })).toBe(false)
  })

  test('a surprise is never empty', () => {
    for (let i = 0; i < 50; i++)
      expect(surprise().worn.length).toBeGreaterThan(1)
  })
})

test('the turns of a price are its highs and lows, one after the other', () => {
  const prices = [100, 104, 110, 107, 101, 95, 99, 108, 120, 119]
  const bars = prices.map((price, at): ChartBar => ({
    ts: at,
    open: price,
    high: price,
    low: price,
    close: price,
    volume: 1,
  }))
  expect(turns(bars, 0.05).map(({ price }) => price)).toEqual([110, 95, 120])
})

describe('a look', () => {
  test('can be read', () => {
    for (const look of LOOKS) {
      expect(contrast(look.text, look.ground)).toBeGreaterThan(4.5)
      expect(contrast(look.axis, look.ground)).toBeGreaterThan(4.5)
    }
  })

  test('can be read on any ground somebody picks', () => {
    // Nothing reads really well on a middle grey, so that is the lowest there is.
    for (const picked of [
      '#000000',
      '#ffffff',
      '#777777',
      '#ff0000',
      '#ffe600',
    ])
      expect(contrast(onGround(HOUSE, picked).text, picked)).toBeGreaterThan(4)
  })

  test('has inks that show on its ground', () => {
    for (const look of LOOKS)
      for (const ink of look.inks)
        expect(contrast(ink, look.ground)).toBeGreaterThan(2)
  })

  test('gives every drawing one of its own inks', () => {
    for (const look of LOOKS)
      for (const { tool } of ALL_DRAWINGS)
        expect(look.inks).toContain(drawnWith(tool, look))
  })
})

test('the code to copy is code, with what is on the chart in it', () => {
  const { type, worn } = SETS.find(({ id }) => id === 'everything')!
  for (const look of LOOKS) {
    const code = codeOf({ type, worn, look })
    const plain = new Bun.Transpiler({ loader: 'jsx' }).transformSync(code)
    expect(plain).toContain('FastFinancialChart')
    // The indicators in it are the ones on the chart, number by number.
    const list = /const indicators = (\[[\s\S]*?\n\])/.exec(code)![1]
    const read = new Function(`return ${list}`)() as Array<object>
    expect(read).toEqual(
      worn.map((one) => {
        const { id: _, ...asked } = instanceOf(one, look)
        if (Object.keys(asked.params ?? {}).length === 0) delete asked.params
        return asked
      }),
    )
  }
})

describe('the way the demo grows', () => {
  const room: Room = {
    view: 900,
    gutter: 32,
    rest: 740,
    before: 540,
    run: 1440,
  }
  const at = (past: number) => boxAt(wayAt(past, room), room)

  test('is a card, then the whole window, then a card', () => {
    expect(at(-540)).toEqual({ open: 0, top: 0, height: 740, side: 32 })
    expect(at(0)).toEqual({ open: 1, top: 0, height: 900, side: 0 })
    expect(at(room.run / 2)).toEqual({ open: 1, top: 0, height: 900, side: 0 })
    expect(at(room.run)).toEqual({ open: 0, top: 128, height: 740, side: 32 })
  })

  test('has no jump in it, and never leaves the window', () => {
    let last = at(-700)
    for (let past = -700; past <= 1600; past += 4) {
      const now = at(past)
      expect(Math.abs(now.height - last.height)).toBeLessThan(6)
      expect(Math.abs(now.top - last.top)).toBeLessThan(6)
      expect(Math.abs(now.side - last.side)).toBeLessThan(1)
      expect(now.top + now.height).toBeLessThanOrEqual(room.view + 0.001)
      last = now
    }
  })

  test('folds into a window that is lower than the card', () => {
    const low = { ...room, view: 600 }
    expect(folded(low)).toBe(600 - UNDER - 16)
    const end = boxAt(wayAt(low.run, low), low)
    expect(end.top).toBe(16)
    expect(end.top + end.height + UNDER).toBe(600)
  })

  test('works on a page with no room above it', () => {
    const { grown } = wayAt(0, { ...room, before: 0 })
    expect(grown).toBe(1)
  })

  test('follows as fast on a slow screen as on a fast one', () => {
    let fast = 0
    for (let i = 0; i < 8; i++) fast = follow(fast, 1, 8)
    expect(fast).toBeCloseTo(follow(0, 1, 64), 5)
    expect(follow(0.9999, 1, 8)).toBe(1)
  })
})
