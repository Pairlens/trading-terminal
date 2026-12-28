// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { roughPrice } from '../company'

test('a share costs about its part of the whole', () => {
  const carnival = {
    marketCap: 40_730_853_000,
    sharesOutstanding: 1_335_000_000,
    week52High: 33.32,
    week52Low: 21.34,
  }
  expect(roughPrice(carnival)).toBeCloseTo(30.51)
  // One of two kinds of shares: the division says nothing about its price.
  expect(roughPrice({ ...carnival, sharesOutstanding: 13_000_000 })).toBeNull()
  expect(roughPrice({ ...carnival, sharesOutstanding: null })).toBeNull()
})
