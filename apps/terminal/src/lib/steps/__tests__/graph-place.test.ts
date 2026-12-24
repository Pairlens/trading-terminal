// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { STEP_GAP, STEP_WIDTH, placeBelow, unreachable } from '../graph-place'
import type { Box } from '../graph-place'

const box = (id: string, x: number, y: number, height = 178): Box => ({
  id,
  x,
  y,
  width: STEP_WIDTH,
  height,
})
const apart = (a: { x: number }, b: { x: number }) => Math.abs(a.x - b.x)

describe('placeBelow', () => {
  const source = box('trigger', 264, 0, 84)

  test('the first step goes straight under its source', () => {
    const { spot, moved } = placeBelow({ source, children: [], others: [] })
    expect(spot.x).toBe(264)
    expect(spot.y).toBeGreaterThan(source.height)
    expect(moved.size).toBe(0)
  })

  test('an even row makes room and stays centred', () => {
    const children = [box('b', 396, 154), box('a', 132, 154)]
    const { spot, moved } = placeBelow({ source, children, others: [] })
    expect([moved.get('a')!.x, moved.get('b')!.x, spot.x]).toEqual([
      0, 264, 528,
    ])
    expect(spot.y).toBe(154)
  })

  test('a row somebody arranged by hand is left alone', () => {
    const children = [box('a', 0, 154), box('b', 330, 190)]
    const { spot, moved } = placeBelow({ source, children, others: [] })
    expect(moved.size).toBe(0)
    for (const child of children)
      expect(apart(spot, child)).toBeGreaterThanOrEqual(
        STEP_WIDTH + STEP_GAP / 2,
      )
  })

  test('never on top of something else', () => {
    const others = [box('x', 264, 154), box('y', 528, 154)]
    const { spot } = placeBelow({ source, children: [], others })
    for (const other of others)
      expect(apart(spot, other)).toBeGreaterThanOrEqual(STEP_WIDTH)
  })
})

describe('unreachable', () => {
  const steps = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]

  test('names the steps nothing leads to', () => {
    const edges = [{ source: 'a', target: 'b' }]
    expect([...unreachable(steps, edges, ['a'])]).toEqual(['c'])
  })

  test('says nothing about a flow without a start', () => {
    expect(unreachable(steps, [], []).size).toBe(0)
  })
})
