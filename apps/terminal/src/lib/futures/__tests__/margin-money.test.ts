// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { marginMoney } from '../margin-money'

const usd = { currency: 'USD', total: '5000' }
const usdc = { currency: 'USDC', total: '999.57' }

describe('what a perpetual is paid with', () => {
  it('is the currency it is settled in', () => {
    expect(marginMoney('USD', [usdc, usd])).toEqual(usd)
  })

  it('is what the account chose for it, whatever else is there', () => {
    const chosen = { ...usdc, settles: 'USD' }
    expect(marginMoney('USD', [usd, chosen])).toMatchObject(usdc)
    expect(marginMoney('USDC', [usd, chosen])).toMatchObject(usdc)
  })

  it('is nothing when only something else is there', () => {
    expect(marginMoney('USDT', [usd, usdc])).toEqual({
      currency: 'USDT',
      total: '0',
    })
  })
})
