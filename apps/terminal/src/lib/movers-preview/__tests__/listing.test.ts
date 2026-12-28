// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { againstShare, costToLeave, readListing, readPool } from '../listing'

describe('readListing', () => {
  test('hardly any trading comes before who else has it', () => {
    expect(readListing(900, 7)).toEqual({ kind: 'nobody', tone: 'bad' })
    expect(readListing(900_000, 7).kind).toBe('elsewhere')
    expect(readListing(900_000, 0).kind).toBe('onlyHere')
  })
  test('an exchange that has not said is not an empty one', () => {
    expect(readListing(null, 0).kind).toBe('unknown')
  })
})

describe('readPool', () => {
  const pool = { buys: 40, reserveUsd: 1_000_000, sells: 30 }

  test('what it costs to leave follows from what is in it', () => {
    expect(costToLeave(2_000)).toBe(0.5)
    expect(costToLeave(1_000_000)).toBeLessThan(0.003)
    expect(readPool(pool)).toEqual({ kind: 'open', tone: 'none' })
    expect(readPool({ ...pool, reserveUsd: 60_000 })).toEqual({
      kind: 'hardToLeave',
      tone: 'one',
    })
    expect(readPool({ ...pool, reserveUsd: 5_000 }).tone).toBe('bad')
  })

  test('many bought and nobody sold', () => {
    expect(readPool({ ...pool, sells: 0 }).kind).toBe('noSales')
    // Two buyers in its first minute prove nothing.
    expect(readPool({ ...pool, buys: 2, sells: 0 }).kind).toBe('open')
    expect(readPool({ ...pool, buys: null, sells: null }).kind).toBe('open')
  })
})

test('a share sold as a coin, next to the share', () => {
  expect(againstShare(103, 100)).toBeCloseTo(0.03)
  expect(againstShare(98, 100)).toBeCloseTo(-0.02)
})
