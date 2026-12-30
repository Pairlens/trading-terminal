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

/** `type` is one of `PLAIN`, or the name of a record that is inside this one. */
export type TypedField = { name: string; type: string }
export type TypedRecord = {
  type: string
  fields: Array<TypedField>
  values: Record<string, string | bigint | Uint8Array | TypedRecord>
}
/** Who something is signed for. Not everybody has a contract. */
export type TypedDomain = {
  name: string
  version: string
  chainId: bigint
  verifyingContract?: string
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

/** Each in 32 bytes, whatever it is. */
const PLAIN: Record<string, (value: any) => Uint8Array> = {
  string: (value: string) => hash(text(value)),
  uint256: (value: bigint) => numberBytes(value, 32),
  uint8: (value: bigint) => numberBytes(value, 32),
  bytes32: (value: Uint8Array) => value,
  address: (value: string) => join(new Uint8Array(12), fromHex(value)),
}

const inside = ({ fields, values }: TypedRecord): Array<TypedRecord> =>
  fields
    .filter(({ type }) => !(type in PLAIN))
    .map(({ name }) => values[name] as TypedRecord)

/** What a record looks like, and after it what those inside of it look like. */
export function typeText(record: TypedRecord): string {
  const seen = new Map<string, string>()
  const spell = (each: TypedRecord): string => {
    const fields = each.fields.map(({ type, name }) => `${type} ${name}`)
    for (const other of inside(each)) seen.set(other.type, spell(other))
    return `${each.type}(${fields.join(',')})`
  }
  const own = spell(record)
  return (
    own +
    [...seen.keys()]
      .sort()
      .map((type) => seen.get(type))
      .join('')
  )
}

export function recordHash(record: TypedRecord): Uint8Array {
  return hash(
    join(
      hash(text(typeText(record))),
      ...record.fields.map(({ name, type }) => {
        const value = record.values[name]
        return type in PLAIN
          ? PLAIN[type](value)
          : recordHash(value as TypedRecord)
      }),
    ),
  )
}

export function domainHash(domain: TypedDomain): Uint8Array {
  const { verifyingContract, ...rest } = domain
  return recordHash({
    type: 'EIP712Domain',
    fields: [
      { name: 'name', type: 'string' },
      { name: 'version', type: 'string' },
      { name: 'chainId', type: 'uint256' },
      ...(verifyingContract === undefined
        ? []
        : [{ name: 'verifyingContract', type: 'address' }]),
    ],
    values:
      verifyingContract === undefined ? rest : { ...rest, verifyingContract },
  })
}

export function typedHash(
  domain: TypedDomain,
  record: TypedRecord,
): Uint8Array {
  return hash(
    join(new Uint8Array([0x19, 0x01]), domainHash(domain), recordHash(record)),
  )
}

/** The address that belongs to a private key, in small letters. */
export function addressOf(privateKey: string): string {
  const point = secp256k1.getPublicKey(fromHex(privateKey), false)
  return toHex(hash(point.slice(1)).slice(-20))
}

/**
 * An address the way people write it: which letters are big says whether
 * somebody made a mistake in it (https://eips.ethereum.org/EIPS/eip-55).
 */
export function checksummed(address: string): string {
  const letters = address.toLowerCase().replace(/^0x/, '')
  const says = toHex(hash(text(letters))).slice(2)
  return `0x${[...letters]
    .map((letter, at) => (says[at] >= '8' ? letter.toUpperCase() : letter))
    .join('')}`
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
