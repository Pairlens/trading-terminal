// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
import { describe, expect, test } from 'bun:test'
import { secp256k1 } from '@noble/curves/secp256k1.js'

import { addressOf, fromHex, hash, join, toHex } from '../core/wallet'
import {
  afterSignature,
  domainOf,
  helloHeaders,
  messageOf,
  millionths,
  numberOf,
  saltOf,
  signOrder,
  walletsOf,
} from '../exchanges/polymarket-wallet'
import { SETTLED } from './polymarket-settled'

const PRIVATE = `0x${'11'.repeat(32)}`

const domains = [
  domainOf({ own: { isNewer: true } }),
  domainOf({ own: { isNewer: false, oneWinner: true } }),
  domainOf({ own: { isNewer: false, oneWinner: false } }),
]
const domainAt = (contract: string) => {
  const found = domains.find((each) => each.verifyingContract === contract)
  if (!found) throw new Error(`No such contract: ${contract}`)
  return found
}

/** Whose key made the first 65 bytes of a signature. */
function whoSigned(message: Uint8Array, signature: string): string {
  const bytes = fromHex(signature)
  const recovered = secp256k1.recoverPublicKey(
    join(new Uint8Array([bytes[64] - 27]), bytes.slice(0, 64)),
    message,
    { prehash: false },
  )
  const point = secp256k1.Point.fromBytes(recovered).toBytes(false)
  return toHex(hash(point.slice(1)).slice(-20))
}

describe('orders the chain has taken', () => {
  for (const each of SETTLED) {
    const domain = domainAt(each.contract)
    const what = `version ${domain.version}, kind ${each.order.kind}`

    test(`have the number we work out (${what})`, () => {
      expect(numberOf(each.order, domain)).toBe(each.number)
    })

    test(`were signed the way we sign (${what})`, () => {
      const message = messageOf(each.order, domain)
      expect(whoSigned(message, each.signature)).toBe(each.owner)
      expect(`0x${each.signature.slice(132)}`).toBe(
        toHex(afterSignature(each.order, domain)),
      )
    })

    test(`are for an account we find from the key (${what})`, () => {
      expect(walletsOf(each.owner)).toContainEqual({
        address: each.order.maker,
        kind: each.order.kind,
      })
    })
  }

  test('are of every kind there is', () => {
    expect([...new Set(SETTLED.map(({ order }) => order.kind))].sort()).toEqual(
      [0, 1, 2, 3],
    )
    expect(new Set(SETTLED.map(({ contract }) => contract)).size).toBe(3)
  })
})

describe('our own signature', () => {
  const ours = { ...SETTLED[0].order, at: 1_798_600_000_000, salt: 7n }

  test('is that of our key', () => {
    for (const domain of domains) {
      const signature = signOrder(ours, domain, PRIVATE)
      expect(whoSigned(messageOf(ours, domain), signature)).toBe(
        addressOf(PRIVATE),
      )
    }
  })

  test('has what an account of the newest kind asks for behind it', () => {
    const [domain] = domains
    expect(fromHex(signOrder(ours, domain, PRIVATE)).length).toBe(317)
    const plain = { ...ours, kind: 0 }
    expect(fromHex(signOrder(plain, domain, PRIVATE)).length).toBe(65)
  })
})

describe('signing in', () => {
  test('says whose wallet it is, and when', () => {
    const headers = helloHeaders(PRIVATE, 1_798_600_000_999)
    expect(headers).toMatchObject({
      POLY_ADDRESS: '0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A',
      POLY_TIMESTAMP: '1798600000',
      POLY_NONCE: '0',
    })
    expect(headers.POLY_SIGNATURE).toMatch(/^0x[0-9a-f]{130}$/)
  })
})

describe('numbers on an order', () => {
  test('are the same every time, and safe in JSON', () => {
    const salt = saltOf('an id of ours')
    expect(saltOf('an id of ours')).toBe(salt)
    expect(saltOf('another one')).not.toBe(salt)
    expect(salt).toBeLessThan(BigInt(Number.MAX_SAFE_INTEGER))
  })

  test('are counted in millionths', () => {
    expect(millionths('21.27')).toBe(21_270_000n)
    expect(millionths('0.000001')).toBe(1n)
    expect(() => millionths('0.0000001')).toThrow()
  })
})
