// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { expect, test } from 'bun:test'

import { hasOwnMarket } from '../own-market'

test('CryptoPunks trade on their own contract, however the address is written', () => {
  expect(hasOwnMarket('0xb47e3cd837dDF8e4c57F05d70Ab865de6e193BBB')).toBe(true)
  // Pudgy Penguins are an ordinary collection, with a book on OpenSea.
  expect(hasOwnMarket('0xbd3531da5cf5857e7cfaa92426877b022e612cf8')).toBe(false)
})
