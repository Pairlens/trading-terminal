// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { spreadTags } from '../spread-tags'

describe('spreadTags', () => {
  test('leaves labels with room where they are', () => {
    expect(spreadTags([300, 100, 200], 32, 400)).toEqual([300, 100, 200])
  })

  test('moves two apart around their middle, in their order', () => {
    expect(spreadTags([110, 100], 32, 400)).toEqual([121, 89])
  })

  test('a block that grows into its neighbour takes it in', () => {
    const spots = spreadTags([100, 105, 130, 300], 32, 400)
    expect(spots[1] - spots[0]).toBeCloseTo(32)
    expect(spots[2] - spots[1]).toBeCloseTo(32)
    expect(spots[3]).toBe(300)
  })

  test('keeps them inside', () => {
    expect(spreadTags([-50, 0], 32, 400)).toEqual([16, 48])
    expect(spreadTags([500], 32, 400)).toEqual([384])
  })

  test('with less room than labels, every one keeps its distance', () => {
    const spots = spreadTags([10, 20, 30], 32, 40)
    expect(spots[2] - spots[0]).toBe(64)
  })
})
