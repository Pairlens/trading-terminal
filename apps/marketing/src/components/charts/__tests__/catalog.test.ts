// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  CHART_MCP_TOOLS,
  createChartMcpAdapter,
} from '@pairlens/fast-financial-charts/mcp'
import { describe, expect, test } from 'bun:test'
import { BOX } from '../box'
import { makeBars } from '../market'
import { ALL_DRAWINGS } from '../play/drawings'
import { ALL as ALL_INDICATORS } from '../play/indicators'
import { brief, pictureIn } from '../catalog/brief'
import { DRAWING_TOOLS } from '../catalog/drawings'
import { finds, plain } from '../catalog/find'
import { growth } from '../catalog/growth'
import { INDICATORS } from '../catalog/indicators'
import { bigTrades, flag, middleOf } from '../catalog/yours'
import { CATALOG } from '../catalog/pages'
import { allOf, cellsOf, shelfId } from '../catalog/shelves'
import { AI_TOOLS } from '../catalog/tools'
import { CHART_TYPES, SCALES } from '../catalog/types'
import type { Agent, Answer } from '../catalog/tools'
import type { Item, Shelf } from '../catalog/shelves'

const TOOLS = AI_TOOLS.flatMap(({ tools }) => tools)
const PAGES: Record<
  keyof typeof CATALOG,
  { shelves: ReadonlyArray<Pick<Shelf, 'name' | 'on'>>; ids: Array<string> }
> = {
  indicators: of(INDICATORS),
  drawings: of(DRAWING_TOOLS),
  types: of([...CHART_TYPES, SCALES]),
  tools: { shelves: AI_TOOLS, ids: TOOLS.map(({ name }) => name) },
}
function of(shelves: ReadonlyArray<Shelf<Item<any>>>) {
  return { shelves, ids: allOf(shelves).map(({ slug }) => slug) }
}

describe('the pages that show everything in the box', () => {
  for (const [name, { shelves, ids }] of Object.entries(PAGES)) {
    const { path, on, count } = CATALOG[name as keyof typeof CATALOG]
    const scales = name === 'types' ? SCALES.items.length : 0

    test(`${path} has as many as the box says`, () => {
      expect(ids).toHaveLength(count + scales)
      expect(BOX.some((one) => one.href === path && one.count === count)).toBe(
        true,
      )
    })

    test(`${path} has an address for each of them`, () => {
      const all = [...ids, ...shelves.map(shelfId), 'own', 'none', 'else']
      expect(new Set(all).size).toBe(all.length)
      for (const id of all) expect(id).toMatch(/^[a-zA-Z0-9-]+$/)
    })

    test(`${path} never puts two grounds of one colour together`, () => {
      const grounds = shelves.map((shelf) => shelf.on)
      grounds.forEach((ground, at) => expect(ground).not.toBe(grounds[at + 1]))
      expect(grounds[0]).not.toBe(on)
    })

    test(`${path} has a picture to share`, () => {
      const file = join(import.meta.dir, '../../../../public/og', `${path}.png`)
      expect(existsSync(file)).toBe(true)
    })
  }

  test('fills every row of cards', () => {
    for (let count = 1; count < 40; count += 1) {
      const cells = cellsOf(count)
      expect(cells).toHaveLength(count)
      if (count > 3)
        expect(cells.reduce<number>((sum, one) => sum + one, 0) % 4).toBe(0)
    }
  })
})

describe('what is on the shelves', () => {
  const types = (shelves: ReadonlyArray<Shelf<Item<any>>>) =>
    allOf(shelves)
      .map(({ type }) => type)
      .sort()

  test('is what the library has', () => {
    expect(types(INDICATORS)).toEqual(ALL_INDICATORS.map((i) => i.type).sort())
    // The ready-made shapes are one tool, and three buttons in the demo.
    const drawn = new Set(ALL_DRAWINGS.map(({ tool }) => tool))
    expect(types(DRAWING_TOOLS)).toEqual([...drawn].sort())
    expect(TOOLS.map(({ name }) => name).sort()).toEqual(
      CHART_MCP_TOOLS.map(({ name }) => name).sort(),
    )
  })

  test('has a name and a sentence of its own', () => {
    const items = [
      ...allOf<Item<any>>(INDICATORS),
      ...allOf<Item<any>>(DRAWING_TOOLS),
      ...allOf<Item<any>>([...CHART_TYPES, SCALES]),
    ]
    for (const { name, says } of [...items, ...TOOLS]) {
      expect(says, name).toMatch(/^[A-Z0-9].*\.$/)
      expect(says, name).not.toMatch(/[\u2013\u2014]/)
    }
    expect(new Set(items.map(({ says }) => says)).size).toBe(items.length)
  })
})

describe('the tools of an agent', () => {
  const bars = makeBars(900)

  /** The engine needs a screen. Everything before it is the real thing. */
  const chart = () => {
    const asked: Array<string> = []
    let made = 0
    const answer = (type: string) => {
      asked.push(type)
      made += 1
      return { ok: true, result: { id: `made-${made}`, x: 10, y: 10 } }
    }
    const adapter = createChartMcpAdapter({
      executeCommand: ({ type }: { type: string }) => answer(type),
      applyTick: () => answer('applyTick'),
      applyTicks: () => answer('applyTicks'),
      appendBar: () => answer('appendBar'),
      setSeries: () => answer('replaceSeries'),
    } as unknown as Parameters<typeof createChartMcpAdapter>[0])
    return { adapter, asked }
  }

  for (const { name, run } of TOOLS)
    test(`${name} runs`, async () => {
      const { adapter, asked } = chart()
      const shown: Array<string> = []
      const call = async (tool: string, params?: object) =>
        (await adapter.execute(tool, params)) as Answer
      const agent: Agent = {
        bars,
        call: (tool, params) => {
          shown.push(tool)
          return call(tool, params)
        },
        before: call,
        look: () => Promise.resolve(),
        point: () => {},
      }
      await run(agent)
      // The row says one name, and that is the one that is called.
      expect(shown).toEqual([name])
      expect(asked).toContain(name)
    })
})

describe('one that is not in the library', () => {
  const source = readFileSync(
    join(import.meta.dir, '../catalog/yours.ts'),
    'utf8',
  )

  test('has the numbers of the code next to it', () => {
    const bars = makeBars(60)
    const middle = middleOf(bars)
    expect(middle).toHaveLength(60)
    const last = bars.slice(-20)
    const high = Math.max(...last.map((bar) => bar.high))
    const low = Math.min(...last.map((bar) => bar.low))
    expect(middle[59].middle).toBe((high + low) / 2)
    // Once in the code to copy, once in the code that runs.
    for (const line of [
      'bars.slice(Math.max(0, ',
      "type: 'custom:flag'",
      'ctx.fillRect(toX(ts), toY(price) - 64, 44, 28)',
      "type: 'custom:bubbles'",
    ])
      expect(source.split(line).length, line).toBeGreaterThan(2)
  })

  test('stands where somebody clicked', () => {
    const point = { ts: 1, price: 2 }
    expect(flag.createDefault({ id: 'a', point })).toMatchObject({
      points: [point],
    })
    expect(
      bigTrades(makeBars(12), 6, 20).bars.filter((b) => b.size),
    ).toHaveLength(2)
  })

  test('the price that goes up 500 times', () => {
    const bars = growth()
    expect(bars[bars.length - 1].close / bars[0].close).toBeCloseTo(500, 0)
  })
})

describe('the search', () => {
  test('finds a thing by any of its names', () => {
    const bands = plain('BollingerBands Bollinger Bands')
    for (const typed of ['bollinger', 'Bollinger Bands', 'band', 'bollingerb'])
      expect(finds(typed, bands)).toBe(true)
    expect(finds('indicator', plain('getIndicatorValue'))).toBe(true)
    expect(finds('rsi', plain('Relative Strength Index (RSI)'))).toBe(true)
    // "version" has an RSI in it.
    expect(finds('rsi', plain('Another version'))).toBe(false)
  })
})

describe('what an agent sends and gets', () => {
  test('is short enough to read', () => {
    expect(brief({ type: 'RSI', period: 14 })).toBe(
      "{ type: 'RSI', period: 14 }",
    )
    expect(brief([1, 2.345, 3])).toBe('[1, 2.35, 3]')
    expect(brief({})).toBe('{}')
    expect(brief(makeBars(900)).length).toBeLessThan(260)
    expect(
      brief({ dataUrl: `data:image/png;base64,${'A'.repeat(4000)}` }),
    ).toBe('{ dataUrl: a 3 KB picture }')
  })

  test('can have a picture in it', () => {
    const picture = 'data:image/png;base64,AAAA'
    expect(pictureIn(picture)).toBe(picture)
    expect(pictureIn({ dataUrl: picture })).toBe(picture)
    expect(pictureIn({ id: 'x' })).toBeUndefined()
    expect(pictureIn(undefined)).toBeUndefined()
  })
})
