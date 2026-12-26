// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { barEnd, readLimit } from '../risk-limit'

describe('barEnd', () => {
  test('keeps its usual end while everything fits', () => {
    expect(barEnd(10, 0, 0)).toBe(10)
    expect(barEnd(10, 3, 0.8)).toBe(10)
    expect(barEnd(10, 10, 4)).toBe(10)
  })

  test('moves out for a limit past it, with room to drag further', () => {
    expect(barEnd(10, 25, 0)).toBe(40)
    expect(barEnd(30, 100, 0)).toBe(200)
    expect(barEnd(10, 25, 0)).toBeGreaterThan(25)
  })

  test('moves out for a day that went past every limit', () => {
    expect(barEnd(10, 3, 12)).toBe(20)
  })
})

describe('readLimit', () => {
  test('reads a number with or without its sign', () => {
    expect(readLimit('3', false)).toBe(3)
    expect(readLimit(' 2.5 % ', false)).toBe(2.5)
    expect(readLimit('2,5', false)).toBe(2.5)
  })

  test('counts trades whole', () => {
    expect(readLimit('10.9', true)).toBe(10)
  })

  test('nothing and 0 are no limit', () => {
    expect(readLimit('', false)).toBe(0)
    expect(readLimit('0', true)).toBe(0)
  })

  test('refuses what is not a limit, so the old one stays', () => {
    expect(readLimit('-3', false)).toBeNull()
    expect(readLimit('abc', false)).toBeNull()
    expect(readLimit('1e999', false)).toBeNull()
  })
})
