// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { DAYS, PEAK, inWords, times } from '../days'
import { contrast } from '../look'
import { BACKDROPS } from '../wardrobe/backdrops'
import { BRUSHES } from '../wardrobe/brushes'
import { codeOf } from '../wardrobe/code'
import {
  COSTUMES,
  apart,
  isStock,
  madeUp,
  nameOf,
  quietOf,
  themeOf,
  turned,
} from '../wardrobe/costumes'
import { LETTERS } from '../wardrobe/letters'
import type { Costume } from '../wardrobe/costumes'

/** The same numbers on every run. */
const dice = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647
  return seed / 2147483647
}
const MADE_UP = Array.from({ length: 300 }, (_, i) => madeUp(dice(i + 1)))

const readable = (wears: Costume) => {
  expect(contrast(wears.ink, wears.ground)).toBeGreaterThan(4.5)
  expect(contrast(quietOf(wears), wears.ground)).toBeGreaterThan(4.5)
  expect(contrast(wears.up, wears.ground)).toBeGreaterThan(1.9)
  expect(contrast(wears.down, wears.ground)).toBeGreaterThan(1.9)
  expect(apart(wears.up, wears.down)).toBeGreaterThan(60)
}

describe('the looks on the rack', () => {
  test('36 of them, each with a name of its own', () => {
    expect(COSTUMES).toHaveLength(36)
    expect(new Set(COSTUMES.map(({ name }) => name)).size).toBe(36)
  })

  test('as many as the demo above promises', async () => {
    const sign = Bun.file(join(import.meta.dir, '../play/Onward.tsx'))
    expect(await sign.text()).toContain(`${COSTUMES.length} looks`)
  })

  for (const wears of COSTUMES)
    test(`${wears.name} can be read`, () => readable(wears))

  test('between them they show every brush, backdrop and kind of letters', () => {
    const worn = (key: 'brush' | 'backdrop' | 'letters') =>
      [...new Set(COSTUMES.map((wears) => wears[key]))].sort()
    expect(worn('brush')).toEqual(Object.keys(BRUSHES).sort())
    expect(worn('backdrop')).toEqual(Object.keys(BACKDROPS).sort())
    expect(worn('letters')).toEqual(Object.keys(LETTERS).sort())
  })
})

describe('a look nobody drew', () => {
  test('can always be read', () => MADE_UP.forEach(readable))

  test('has a name that is a phrase', () => {
    for (const wears of MADE_UP)
      expect(nameOf(wears)).toMatch(/^[A-Z\p{Extended_Pictographic}].+[^ .]$/u)
  })

  test('can be read however far its colors are turned', () => {
    for (const wears of COSTUMES) {
      expect(turned(wears, 0)).toBe(wears)
      for (let by = 10; by < 360; by += 10) {
        const { ink, ground, up, down } = turned(wears, by)
        expect(contrast(ink, ground)).toBeGreaterThan(4.5)
        expect(contrast(up, ground)).toBeGreaterThan(1.9)
        expect(contrast(down, ground)).toBeGreaterThan(1.9)
      }
    }
  })
})

describe('the code that is copied', async () => {
  const folder = join(import.meta.dir, '../wardrobe')
  const text = (file: string) => Bun.file(join(folder, file)).text()
  const paint = await text('paint.ts')
  const files = Object.fromEntries(
    await Promise.all(
      Object.keys(BRUSHES).map(async (name) => [
        name,
        await text(`brushes/${name}.ts`),
      ]),
    ),
  ) as Record<string, string>

  for (const wears of [...COSTUMES, ...MADE_UP.slice(0, 40)])
    test(`is JavaScript that runs, for ${nameOf(wears)}`, () => {
      const code = codeOf(wears, { paint, brush: files[wears.brush] })
      // Not one type left: this reads JavaScript, and not TypeScript.
      const made = new Bun.Transpiler({ loader: 'jsx' })
      expect(() => made.transformSync(code)).not.toThrow()
      expect(code).toContain(wears.ground)
      expect(code.includes('paintWith(brush')).toBe(!isStock(wears))
      const { from } = LETTERS[wears.letters] as { from?: string }
      if (from) expect(code).toContain(`import '${from}'`)
      const { background } = themeOf(wears) as { background: string }
      expect(code).toContain(`background: '${background}'`)
    })
})

describe('how much a rate is in real days', () => {
  const [london, us] = DAYS
  test('in words', () => {
    expect(inWords(2_300_000, london)).toBe('0.3 seconds')
    expect(inWords(2_300_000, us)).toBe('59 seconds')
    expect(inWords(720_504, london)).toBe('1 second')
    expect(inWords(765_000, us)).toBe('2 min 57 s')
    expect(inWords(us.trades / 120, us)).toBe('2 min')
  })
  test('never more often than it is', () => {
    expect(times(2_300_000)).toBe(9)
    expect(times(PEAK - 1)).toBe(0)
  })
})
