// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import {
  HEADING_HEIGHT,
  ROW_HEIGHT,
  joinCorner,
  lateBelow,
  placeResults,
} from '../search-layout'
import type { SearchGroup } from '../search-layout'
import type { SearchResult } from '../result-look'

const page = (id: string): SearchResult => ({
  type: 'page',
  id,
  name: id,
  description: '',
  icon: 'Home',
  path: `/${id}`,
})

const group = (
  label: string,
  ids: Array<string>,
  source?: string,
): SearchGroup => ({
  category: 'pages',
  label,
  results: ids.map(page),
  source,
})

describe('placeResults', () => {
  test('stacks headings and rows with nothing between them but the gap', () => {
    const { headings, rows, height } = placeResults([
      group('A', ['a1', 'a2']),
      group('B', ['b1']),
    ])
    expect(headings[0].y).toBe(0)
    expect(rows.map((row) => row.y)).toEqual([
      HEADING_HEIGHT,
      HEADING_HEIGHT + ROW_HEIGHT,
      headings[1].y + HEADING_HEIGHT,
    ])
    expect(rows.map((row) => row.first)).toEqual([true, false, true])
    expect(height).toBeGreaterThan(rows[2].y + ROW_HEIGHT)
  })

  test('a row that was already placed is not placed twice', () => {
    const { rows } = placeResults([
      group('A', ['a1']),
      group('On Solana', ['a1', 's1'], 'jupiter'),
    ])
    expect(rows.map((row) => row.key)).toEqual(['page:a1', 'page:s1'])
  })

  test('an answer that comes in later moves nothing above it', () => {
    const before = placeResults([group('A', ['a1', 'a2'])])
    const after = placeResults([
      group('A', ['a1', 'a2']),
      group('On Solana', ['s1'], 'jupiter'),
    ])
    expect(after.rows.slice(0, 2)).toEqual(before.rows)
    expect(after.rows[2].late).toBe(true)
  })
})

describe('joinCorner', () => {
  test('a row at the very edge makes one straight line with the block', () => {
    expect(joinCorner(0)).toEqual({ block: 0, notch: 0 })
  })

  test('with room to spare both corners are whole', () => {
    expect(joinCorner(200)).toEqual({ block: 22, notch: 16 })
  })

  test('the two never ask for more than there is', () => {
    for (let room = 0; room < 60; room++) {
      const { block, notch } = joinCorner(room)
      expect(block + notch).toBeLessThanOrEqual(room)
    }
  })

  test('scrolled out of sight, the block is on its own', () => {
    expect(joinCorner(-ROW_HEIGHT - 1)).toEqual({ block: 22, notch: 0 })
  })
})

describe('lateBelow', () => {
  const layout = placeResults([
    group('A', ['a1', 'a2']),
    group('On Solana', ['s1', 's2'], 'jupiter'),
  ])

  test('counts only what others found and the fold hides', () => {
    const { ids, count, next } = lateBelow(layout, layout.rows[3].y)
    expect(ids).toEqual(['jupiter'])
    expect(count).toBe(1)
    expect(next?.key).toBe('page:s2')
  })

  test('is quiet once everything is in view', () => {
    expect(lateBelow(layout, layout.height).count).toBe(0)
    expect(lateBelow(layout, layout.height).ids).toEqual([])
  })
})
