// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * What is signed at Polymarket, and for which account.
 *
 * The private key somebody has is hardly ever the account. The account is a
 * contract that Polymarket put on the chain for it, of one of three kinds, and
 * where that is follows from the key. So we work out every place it can be, and
 * only have to ask which one is in use.
 */

import { readDecimal } from '../core/decimal'
import { digest } from '../core/hmac'
import {
  addressOf,
  checksummed,
  domainHash,
  fromHex,
  hash,
  join,
  numberBytes,
  recordHash,
  signHash,
  toHex,
  typeText,
  typedHash,
} from '../core/wallet'
import type { TypedDomain, TypedRecord } from '../core/wallet'
import type { Market, Side } from '../types'

/** Polygon. */
const CHAIN = 137n

/** How its orders say what kind of account they are for. */
export const PLAIN = 0
const PROXY = 1
const SAFE = 2
export const DEPOSIT = 3

export type Wallet = { address: string; kind: number }

// Where the accounts are

/** Where a contract ends up that this one makes, with this number and code. */
const madeBy = (maker: string, salt: Uint8Array, code: Uint8Array): string =>
  toHex(
    hash(join(new Uint8Array([0xff]), fromHex(maker), salt, code)).slice(-20),
  )

const padded = (address: string): Uint8Array =>
  join(new Uint8Array(12), fromHex(address))

const DEPOSITS = '0x00000000000fb5c9adea0298d729a0cb3823cc07'
const PROXIES = '0xab45c5a4b0c941a2f231c04c3f49182e1a254052'
const SAFES = '0xaacfeea03eb1561c4e67d661e40682bd20e3541b'

/** The code of the contract, around the address of what it stands for. */
const DEPOSIT_CODES = [
  // What it makes today asks another contract what to do.
  [
    '6100923d8160233d3973',
    '7a18edfe055488a3128f01f563e5b479d92ffc3a',
    '60195155f3363d3d373d3d363d602036600436635c60da1b60e01b36527fa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50545afa5036515af43d6000803e604d573d6000fd5b3d6000f3',
  ],
  // The first ones know by themselves.
  [
    '61007d3d8160233d3973',
    '58ca52ebe0dadfdf531cde7062e76746de4db1eb',
    '60095155f3363d3d373d3d363d7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc545af43d6000803e6038573d6000fd5b3d6000f3',
  ],
]
const PROXY_CODE = hash(
  fromHex(
    [
      '3d3d606380380380913d393d73',
      PROXIES.slice(2),
      '5af4602a57600080fd5b602d8060366000396000f3363d3d373d3d3d363d73',
      '44e999d5c2f66ef0861317f9a4805ac2e90aeb4f',
      '5af43d82803e903d91602b57fd5bf352e831dd',
      '20'.padStart(64, '0'),
      ''.padStart(64, '0'),
    ].join(''),
  ),
)
const SAFE_CODE = fromHex(
  '2bce2127ff07fb632d16c8347c4ebf501f4841168bed00d9e6ef715ddb6fcecf',
)

/** Every account that can belong to this address, the newest kind first. */
export function walletsOf(signer: string): Array<Wallet> {
  const args = join(padded(DEPOSITS), padded(signer))
  const deposit = (code: Array<string>): Wallet => ({
    kind: DEPOSIT,
    address: madeBy(
      DEPOSITS,
      hash(args),
      hash(join(fromHex(code.join('')), args)),
    ),
  })
  return [
    ...DEPOSIT_CODES.map(deposit),
    { kind: SAFE, address: madeBy(SAFES, hash(padded(signer)), SAFE_CODE) },
    {
      kind: PROXY,
      address: madeBy(PROXIES, hash(fromHex(signer)), PROXY_CODE),
    },
    { kind: PLAIN, address: signer },
  ]
}

// Signing in

const HELLO = 'This message attests that I control the given wallet'

/** What gets somebody the key for everything that is not an order. */
export function helloHeaders(
  privateKey: string,
  at: number,
): Record<string, string> {
  const address = addressOf(privateKey)
  const timestamp = String(Math.floor(at / 1_000))
  const message = typedHash(
    { name: 'ClobAuthDomain', version: '1', chainId: CHAIN },
    {
      type: 'ClobAuth',
      fields: [
        { name: 'address', type: 'address' },
        { name: 'timestamp', type: 'string' },
        { name: 'nonce', type: 'uint256' },
        { name: 'message', type: 'string' },
      ],
      values: { address, timestamp, nonce: 0n, message: HELLO },
    },
  )
  return {
    POLY_ADDRESS: checksummed(address),
    POLY_SIGNATURE: signatureOf(message, privateKey),
    POLY_TIMESTAMP: timestamp,
    POLY_NONCE: '0',
  }
}

function signatureOf(message: Uint8Array, privateKey: string): string {
  const { r, s, v } = signHash(message, privateKey)
  return toHex(join(fromHex(r), fromHex(s), numberBytes(v, 1)))
}

// Orders

/** One order as it is signed. Amounts are in millionths. */
export type SignedOrder = {
  salt: bigint
  maker: string
  signer: string
  token: string
  makerAmount: bigint
  takerAmount: bigint
  side: Side
  kind: number
  at: number
}

/** Which of its contracts settles the trades of this question. */
export function domainOf({ own }: Pick<Market, 'own'>): TypedDomain {
  const name = 'Polymarket CTF Exchange'
  if (own?.isNewer) {
    return {
      name,
      version: '3',
      chainId: CHAIN,
      verifyingContract: '0xe3333700ca9d93003f00f0f71f8515005f6c00aa',
    }
  }
  return {
    name,
    version: '2',
    chainId: CHAIN,
    verifyingContract: own?.oneWinner
      ? '0xe2222d279d744050d28e00520010520000310f59'
      : '0xe111180000d2663c0091e4f400237545b87b996b',
  }
}

/** Nobody earns with our orders, and there is nothing to say about them. */
const NOTHING = new Uint8Array(32)

const recordOf = (order: SignedOrder): TypedRecord => ({
  type: 'Order',
  fields: [
    { name: 'salt', type: 'uint256' },
    { name: 'maker', type: 'address' },
    { name: 'signer', type: 'address' },
    { name: 'tokenId', type: 'uint256' },
    { name: 'makerAmount', type: 'uint256' },
    { name: 'takerAmount', type: 'uint256' },
    { name: 'side', type: 'uint8' },
    { name: 'signatureType', type: 'uint8' },
    { name: 'timestamp', type: 'uint256' },
    { name: 'metadata', type: 'bytes32' },
    { name: 'builder', type: 'bytes32' },
  ],
  values: {
    salt: order.salt,
    maker: order.maker,
    signer: order.signer,
    tokenId: BigInt(order.token),
    makerAmount: order.makerAmount,
    takerAmount: order.takerAmount,
    side: order.side === 'buy' ? 0n : 1n,
    signatureType: BigInt(order.kind),
    timestamp: BigInt(order.at),
    metadata: NOTHING,
    builder: NOTHING,
  },
})

/** The number an order has at Polymarket, and on the chain. */
export const numberOf = (order: SignedOrder, domain: TypedDomain): string =>
  toHex(typedHash(domain, recordOf(order)))

/**
 * What the key signs. An account of the newest kind only takes an order that
 * names it as well, so that nobody can use the signature with another one of
 * the same key (https://eips.ethereum.org/EIPS/eip-7739).
 */
export function messageOf(order: SignedOrder, domain: TypedDomain): Uint8Array {
  const contents = recordOf(order)
  if (order.kind !== DEPOSIT) return typedHash(domain, contents)
  return typedHash(domain, {
    type: 'TypedDataSign',
    fields: [
      { name: 'contents', type: 'Order' },
      { name: 'name', type: 'string' },
      { name: 'version', type: 'string' },
      { name: 'chainId', type: 'uint256' },
      { name: 'verifyingContract', type: 'address' },
      { name: 'salt', type: 'bytes32' },
    ],
    values: {
      contents,
      name: 'DepositWallet',
      version: '1',
      chainId: CHAIN,
      verifyingContract: order.maker,
      salt: NOTHING,
    },
  })
}

/** What such an account needs next to the signature to make sense of it. */
export function afterSignature(
  order: SignedOrder,
  domain: TypedDomain,
): Uint8Array {
  if (order.kind !== DEPOSIT) return new Uint8Array()
  const contents = recordOf(order)
  const text = new TextEncoder().encode(typeText(contents))
  return join(
    domainHash(domain),
    recordHash(contents),
    text,
    numberBytes(text.length, 2),
  )
}

export const signOrder = (
  order: SignedOrder,
  domain: TypedDomain,
  privateKey: string,
): string =>
  signatureOf(messageOf(order, domain), privateKey) +
  toHex(afterSignature(order, domain)).slice(2)

/**
 * A number that no other order has. It travels as a number in JSON, so it has
 * to be one that every program reads the same.
 */
export const saltOf = (id: string): bigint =>
  BigInt(toHex(digest(id).slice(0, 6)))

/** So many millionths. Throws when that is not a whole number of them. */
export function millionths(amount: string): bigint {
  const read = readDecimal(amount)
  if (!read || read.places > 6) throw new Error(`Not an amount: ${amount}`)
  return read.digits * 10n ** BigInt(6 - read.places)
}
