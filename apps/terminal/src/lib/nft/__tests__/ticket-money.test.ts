// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'bun:test'
import { pricedInOtherMoney } from '../ticket-money'

describe('the money of an NFT ticket', () => {
  test('ether, wrapped or not, is what an order is paid in', () => {
    expect(pricedInOtherMoney('ETH')).toBe(false)
    expect(pricedInOtherMoney('WETH')).toBe(false)
    expect(pricedInOtherMoney('eth')).toBe(false)
  })

  test('a collection priced in anything else is not one to type "5" for', () => {
    expect(pricedInOtherMoney('USDC')).toBe(true)
    expect(pricedInOtherMoney('USDC.e')).toBe(true)
    expect(pricedInOtherMoney('SOL')).toBe(true)
    expect(pricedInOtherMoney('BETH')).toBe(true)
  })

  test('a price still loading refuses nothing', () => {
    expect(pricedInOtherMoney(undefined)).toBe(false)
  })

  test('the ticket stands down before it draws a field for a price', () => {
    const ticket = readFileSync(
      join(import.meta.dir, '../../../components/nft/nft-ticket-pane.tsx'),
      'utf8',
    )
    const asked = ticket.indexOf('pricedInOtherMoney(pricedIn)')
    const guard = ticket.indexOf('if (readOnly || otherMoney)')
    expect(asked).toBeGreaterThan(-1)
    expect(guard).toBeGreaterThan(asked)
    expect(guard).toBeLessThan(ticket.indexOf('const submit = async'))
  })
})
