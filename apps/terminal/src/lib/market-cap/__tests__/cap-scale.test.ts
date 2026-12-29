// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { capScale, coinOf, sizeOfCoin, steadyScale } from '../cap-scale'

describe('coinOf', () => {
  test('a coin that futures count by the thousand', () => {
    expect(coinOf('1000PEPE')).toEqual({ coin: 'PEPE', units: 1_000 })
    expect(coinOf('10000SATS')).toEqual({ coin: 'SATS', units: 10_000 })
    expect(coinOf('1MBABYDOGE')).toEqual({ coin: 'BABYDOGE', units: 1e6 })
    expect(coinOf('kBONK')).toEqual({ coin: 'BONK', units: 1_000 })
  })

  test('a name that only begins like one', () => {
    for (const base of ['BTC', '1INCH', 'KAS', '100X', 'MNT']) {
      expect(coinOf(base)).toEqual({ coin: base, units: 1 })
    }
  })
})

describe('sizeOfCoin', () => {
  const pepe = { price: 0.000004, marketCap: 1_680_000_000 }
  const sats = { price: 0.0002, marketCap: 400_000_000 }
  const coins = new Map([
    ['PEPE', pepe],
    ['1000SATS', sats],
  ])

  test('finds the coin behind a contract of a thousand', () => {
    expect(sizeOfCoin('PEPE', coins)).toEqual({ reading: pepe, units: 1 })
    expect(sizeOfCoin('1000PEPE', coins)).toEqual({
      reading: pepe,
      units: 1_000,
    })
  })

  test('a coin that is really called that is itself', () => {
    expect(sizeOfCoin('1000SATS', coins)).toEqual({ reading: sats, units: 1 })
  })

  test('nothing for one that is not on the list', () => {
    expect(sizeOfCoin('NOPE', coins).reading).toBeNull()
  })
})

describe('capScale', () => {
  const pepe = { price: 0.000004, marketCap: 1_680_000_000 }

  test('is what the source says divided by its own price', () => {
    expect(
      capScale({ reading: pepe, chartPrice: 0.0000041, sign: '$', within: 3 }),
    ).toEqual({ supply: 420e12, sign: '$' })
  })

  test('a contract of a thousand coins says the same size', () => {
    const scale = capScale({
      reading: pepe,
      chartPrice: 0.004,
      sign: '$',
      units: 1_000,
      within: 3,
    })
    expect(0.004 * scale!.supply).toBeCloseTo(pepe.marketCap, 0)
  })

  test('nothing where the two prices are about different things', () => {
    // Another coin with the same ticker.
    expect(
      capScale({ reading: pepe, chartPrice: 1.2, sign: '$', within: 3 }),
    ).toBeNull()
    // Google counts one of its three kinds of shares.
    expect(
      capScale({
        reading: { price: 3_555e9 / 5.579e9, marketCap: 3_555e9 },
        chartPrice: 340,
        sign: '$',
        within: 1.1,
      }),
    ).toBeNull()
  })

  test('nothing where a number or the money is missing', () => {
    const asked = { reading: pepe, chartPrice: 0.000004, within: 3 }
    expect(capScale({ ...asked, sign: null })).toBeNull()
    expect(capScale({ ...asked, sign: '$', chartPrice: null })).toBeNull()
    expect(capScale({ ...asked, sign: '$', reading: null })).toBeNull()
    for (const reading of [
      { price: 0, marketCap: 5 },
      { price: 5, marketCap: 0 },
      { price: null, marketCap: 5 },
      { price: 5, marketCap: undefined },
    ]) {
      expect(capScale({ ...asked, sign: '$', reading })).toBeNull()
    }
  })
})

describe('steadyScale', () => {
  const one = { supply: 1_000_000, sign: '$' }

  test('a source that rounds does not move the axis', () => {
    expect(steadyScale(one, { supply: 1_004_000, sign: '$' })).toBe(one)
    expect(steadyScale(one, null)).toBe(one)
  })

  test('a supply that did change does', () => {
    const burned = { supply: 700_000, sign: '$' }
    expect(steadyScale(one, burned)).toBe(burned)
    expect(steadyScale(null, one)).toBe(one)
  })
})
