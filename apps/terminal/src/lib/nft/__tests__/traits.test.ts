// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { traitRows } from '../traits'

describe('traitRows', () => {
  const table = [
    { key: 'Head', value: 'Crown', count: 30 },
    { key: 'Body', value: 'Hoodie', count: 400 },
    { key: 'Skin', value: 'Crown', count: 1 },
  ]

  test('rarest first, matched by key and value', () => {
    const rows = traitRows(
      {
        traits: [
          { key: 'body', value: 'hoodie' },
          { key: 'Head', value: 'Crown' },
        ],
      },
      table,
    )
    expect(rows.map((row) => [row.value, row.count])).toEqual([
      ['Crown', 30],
      ['Hoodie', 400],
    ])
  })

  test('a trait the table does not know goes last, never first', () => {
    const rows = traitRows(
      {
        traits: [
          { key: 'Aura', value: 'Gold' },
          { key: 'Body', value: 'Hoodie' },
        ],
      },
      table,
    )
    expect(rows.map((row) => row.value)).toEqual(['Hoodie', 'Gold'])
  })

  test('nothing yet is an empty list', () => {
    expect(traitRows(null, table)).toEqual([])
    expect(traitRows({}, table)).toEqual([])
  })
})
