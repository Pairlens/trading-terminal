// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { EXAMPLES } from '../examples'
import { FRAMEWORKS, PACKAGE, logoOf, startOf } from '../frameworks'

const PUBLIC = join(import.meta.dir, '../../../../public')

describe('the first chart, on /charts', () => {
  for (const { value: way, label, packages } of FRAMEWORKS) {
    const shown = EXAMPLES[way]

    test(`${label} has the same four examples as the others`, () => {
      expect(shown.map(({ runs }) => runs)).toEqual([
        'minimal',
        'indicators',
        'ticks',
        'agent',
      ])
      expect(new Set(shown.map(({ file }) => file)).size).toBe(4)
    })

    test(`${label} only imports what it has installed`, () => {
      const first = shown[0].code
      expect(first).toContain(`'${packages.at(-1)}'`)
      for (const { code } of shown) {
        const names = code.matchAll(/'(@pairlens\/[^'/]+)[^']*'/g)
        for (const [, name] of names) expect(packages).toContain(name)
      }
    })

    test(`${label} fits next to its chart`, () => {
      for (const { code } of shown) {
        const lines = code.split('\n')
        expect(lines.length).toBeLessThanOrEqual(24)
        expect(Math.max(...lines.map((line) => line.length))).toBeLessThan(54)
      }
    })
  }

  test('every framework is a package of its own, next to the chart', () => {
    for (const { value, packages } of FRAMEWORKS) {
      expect(packages[0]).toBe(PACKAGE)
      expect(packages).toHaveLength(value === 'plain' ? 1 : 2)
    }
  })

  test('every framework has a logo at the top of the page, and an address', () => {
    for (const { value } of FRAMEWORKS)
      expect(existsSync(join(PUBLIC, logoOf(value)))).toBe(true)
    // People share these.
    expect(FRAMEWORKS.map(({ value }) => startOf(value))).toEqual([
      'start-react',
      'start-svelte',
      'start-solid',
      'start-vue',
      'start-angular',
      'start-typescript',
    ])
  })
})
