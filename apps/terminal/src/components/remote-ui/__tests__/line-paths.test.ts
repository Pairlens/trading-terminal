// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { linePaths } from '../line-paths'

const paths = (values: Array<number | null>) =>
  linePaths(
    values,
    (i) => i * 10,
    (v) => v,
    64,
  )

describe('linePaths', () => {
  test('joins consecutive values into one path', () => {
    expect(paths([1, 2, 3])).toEqual({
      line: 'M0.00,1.00L10.00,2.00L20.00,3.00',
      fill: 'M0.00,1.00L10.00,2.00L20.00,3.00L20.00,64L0.00,64Z',
    })
  })

  test('breaks the line and the fill at a missing value', () => {
    const { line, fill } = paths([1, 2, null, 4, 5])
    expect(line).toBe('M0.00,1.00L10.00,2.00M30.00,4.00L40.00,5.00')
    expect(fill.match(/Z/g)).toHaveLength(2)
  })

  test('draws a value between two gaps as a dot', () => {
    expect(paths([null, 5, null])).toEqual({ line: 'M10.00,5.00h0', fill: '' })
  })

  test('draws nothing without values', () => {
    expect(paths([null, null])).toEqual({ line: '', fill: '' })
    expect(paths([])).toEqual({ line: '', fill: '' })
  })
})
