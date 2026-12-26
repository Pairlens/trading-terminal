// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Seven asset classes, one colour each, told apart at a glance. */
import { describe, expect, test } from 'bun:test'

import { INSTRUMENT_CLASSES } from '@pairlens/shared/market-ref'
import { ASSET_ORDER } from '../classes.ts'
import { colour, distance, read, varsOn } from './css.ts'

const root = varsOn('tokens.css', ':root')
const modes = {
  light: root,
  dark: { ...root, ...varsOn('tokens.css', '.dark') },
}

test('every instrument class has its place, its colours and its class', () => {
  expect([...ASSET_ORDER].sort()).toEqual([...INSTRUMENT_CLASSES].sort())
  for (const asset of INSTRUMENT_CLASSES) {
    for (const vars of Object.values(modes)) {
      expect(vars[`--asset-${asset}`]).toBeDefined()
      expect(vars[`--asset-${asset}-text`]).toBeDefined()
    }
    expect(read('components/ground.css')).toContain(`.pds-asset-${asset} {`)
  }
})

describe.each(Object.keys(modes) as Array<keyof typeof modes>)('%s', (mode) => {
  const fill = (asset: string) => colour(`var(--asset-${asset})`, modes[mode])

  test('no two fills are close', () => {
    for (const [index, a] of ASSET_ORDER.entries()) {
      for (const b of ASSET_ORDER.slice(index + 1)) {
        expect(distance(fill(a), fill(b)), `${a} and ${b}`).toBeGreaterThan(9)
      }
    }
  })

  test('two tabs that touch are further apart', () => {
    for (const [index, asset] of ASSET_ORDER.slice(1).entries()) {
      const before = ASSET_ORDER[index]
      expect(
        distance(fill(before), fill(asset)),
        `${before} and ${asset}`,
      ).toBeGreaterThan(11)
    }
  })
})
