// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'

import { coinsHeld, tokensHeld } from '../held-coins'

const row = (currency: string, available: string) => ({
  currency,
  available,
  frozen: '0',
  total: available,
})
const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

describe('what an exit has to sell', () => {
  it('reads the coin on an exchange', () => {
    const rows = [row('USDT', '5'), row('SOL', '0.4995')]
    expect(coinsHeld(rows, 'SOL')).toBe(0.4995)
    expect(coinsHeld(rows, 'BTC')).toBe(0)
    expect(coinsHeld([], 'SOL')).toBeNull()
  })

  it('finds a token the pair names by its address', () => {
    expect(tokensHeld([row('SOL', '1'), row('Bonk', '99')], MINT, 'Bonk')).toBe(
      99,
    )
    // One the connector has no symbol for.
    expect(tokensHeld([row('DezXAZ8z', '7')], MINT, 'DezX…B263')).toBe(7)
  })

  it('does not guess between two tokens with one symbol, or none', () => {
    const twins = [row('Bonk', '99'), row('Bonk', '3')]
    expect(tokensHeld(twins, MINT, 'Bonk')).toBeNull()
    expect(tokensHeld([row('SOL', '1')], MINT, 'Bonk')).toBeNull()
  })
})
