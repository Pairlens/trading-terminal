// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Signing with the key of a wallet, for exchanges that live on a chain. The
 * curve and the hash are the audited `@noble` ones, everything else is here.
 *
 * What is signed is "typed data" (https://eips.ethereum.org/EIPS/eip-712): the
 * hash of a record, under the hash of who it is meant for.
 */

import { secp256k1 } from '@noble/curves/secp256k1.js'
import { keccak_256 } from '@noble/hashes/sha3.js'

export type TypedField = {
  name: string
  type: 'string' | 'uint256' | 'address' | 'bytes32'
}
export type TypedRecord = {
  type: string
  fields: Array<TypedField>
  values: Record<string, string | bigint | Uint8Array>
}
export type WalletSignature = { r: string; s: string; v: number }

export const hash = (bytes: Uint8Array): Uint8Array => keccak_256(bytes)

export function toHex(bytes: Uint8Array): string {
  let text = '0x'
  for (const byte of bytes) text += byte.toString(16).padStart(2, '0')
  return text
}

export function fromHex(text: string): Uint8Array {
  const digits = text.replace(/^0x/i, '')
  if (digits.length % 2 !== 0 || /[^0-9a-f]/i.test(digits)) {
    throw new Error('Not written in hex')
  }
  const bytes = new Uint8Array(digits.length / 2)
  for (let at = 0; at < bytes.length; at++) {
    bytes[at] = parseInt(digits.slice(at * 2, at * 2 + 2), 16)
  }
  return bytes
}

export function join(...parts: Array<Uint8Array>): Uint8Array {
  const whole = new Uint8Array(
    parts.reduce((sum, { length }) => sum + length, 0),
  )
  let at = 0
  for (const part of parts) {
    whole.set(part, at)
    at += part.length
  }
  return whole
}

/** A whole number in so many bytes, the big end first. */
export function numberBytes(value: number | bigint, size: number): Uint8Array {
  return fromHex(
    BigInt(value)
      .toString(16)
      .padStart(size * 2, '0'),
  )
}

const text = (value: string): Uint8Array => new TextEncoder().encode(value)

function fieldBytes(
  { name, type }: TypedField,
  values: TypedRecord['values'],
): Uint8Array {
  const value = values[name]
  if (type === 'string') return hash(text(value as string))
  if (type === 'uint256') return numberBytes(value as bigint, 32)
  if (type === 'bytes32') return value as Uint8Array
  return join(new Uint8Array(12), fromHex(value as string))
}

function recordHash({ type, fields, values }: TypedRecord): Uint8Array {
  const spelled = fields.map((field) => `${field.type} ${field.name}`).join(',')
  return hash(
    join(
      hash(text(`${type}(${spelled})`)),
      ...fields.map((field) => fieldBytes(field, values)),
    ),
  )
}

export function typedHash(
  domain: {
    name: string
    version: string
    chainId: bigint
    verifyingContract: string
  },
  record: TypedRecord,
): Uint8Array {
  return hash(
    join(
      new Uint8Array([0x19, 0x01]),
      recordHash({
        type: 'EIP712Domain',
        fields: [
          { name: 'name', type: 'string' },
          { name: 'version', type: 'string' },
          { name: 'chainId', type: 'uint256' },
          { name: 'verifyingContract', type: 'address' },
        ],
        values: domain,
      }),
      recordHash(record),
    ),
  )
}

/** The address that belongs to a private key, in small letters. */
export function addressOf(privateKey: string): string {
  const point = secp256k1.getPublicKey(fromHex(privateKey), false)
  return toHex(hash(point.slice(1)).slice(-20))
}

/** The same key and hash always give the same signature. */
export function signHash(
  message: Uint8Array,
  privateKey: string,
): WalletSignature {
  const signed = secp256k1.sign(message, fromHex(privateKey), {
    prehash: false,
    format: 'recovered',
  })
  return {
    r: toHex(signed.slice(1, 33)),
    s: toHex(signed.slice(33, 65)),
    v: 27 + signed[0],
  }
}
