// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { seenShare } from '../behaviors'

/** The height of a phone's screen, with the bars of its browser. */
const SCREEN = 660

describe('how much of something can be seen', () => {
  test('something small counts by its own height', () => {
    expect(seenShare(0, 200, SCREEN)).toBe(0)
    expect(seenShare(100, 200, SCREEN)).toBe(0.5)
    expect(seenShare(200, 200, SCREEN)).toBe(1)
  })

  test('something taller than the screen counts by the screen', () => {
    // A third of a long section is not enough of it, and it never gets to 60%.
    expect(seenShare(330, 2000, SCREEN)).toBe(0.5)
    expect(seenShare(660, 2000, SCREEN)).toBe(1)
  })

  test('something without a height is never seen', () => {
    expect(seenShare(0, 0, SCREEN)).toBe(0)
  })
})
