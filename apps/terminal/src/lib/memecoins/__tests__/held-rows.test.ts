// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { holdRows } from '../held-rows'
import { coin } from './coin'

const at = (address: string, holders = 1) => coin({ address, holders })

test('order and coins stay, figures do not', () => {
  const { rows, waiting } = holdRows(
    [at('a'), at('b'), at('c')],
    [at('new'), at('c', 30), at('a', 10), at('newer')],
  )
  // `b` left the feed: it stays, with the last we knew of it.
  expect(rows.map((token) => token.address)).toEqual(['a', 'b', 'c'])
  expect(rows.map((token) => token.holders)).toEqual([10, 1, 30])
  expect(waiting).toBe(2)
})

test('the same address on another chain is another coin', () => {
  const { waiting } = holdRows([at('a')], [{ ...at('a'), chain: 'base' }])
  expect(waiting).toBe(1)
})
