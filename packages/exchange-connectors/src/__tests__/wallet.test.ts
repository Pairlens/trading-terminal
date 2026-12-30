// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/** Typed data, held next to the example of the standard itself. */
import { describe, expect, it } from 'bun:test'
import {
  domainHash,
  recordHash,
  toHex,
  typeText,
  typedHash,
} from '../core/wallet'
import type { TypedDomain, TypedRecord } from '../core/wallet'

// https://eips.ethereum.org/assets/eip-712/Example.js
const person = (name: string, wallet: string): TypedRecord => ({
  type: 'Person',
  fields: [
    { name: 'name', type: 'string' },
    { name: 'wallet', type: 'address' },
  ],
  values: { name, wallet },
})
const mail: TypedRecord = {
  type: 'Mail',
  fields: [
    { name: 'from', type: 'Person' },
    { name: 'to', type: 'Person' },
    { name: 'contents', type: 'string' },
  ],
  values: {
    from: person('Cow', '0xCD2a3d9F938E13CD947Ec05AbC7FE734Df8DD826'),
    to: person('Bob', '0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB'),
    contents: 'Hello, Bob!',
  },
}
const domain: TypedDomain = {
  name: 'Ether Mail',
  version: '1',
  chainId: 1n,
  verifyingContract: '0xCcCCccccCCCCcCCCCCCcCcCccCcCCCcCcccccccC',
}

describe('typed data', () => {
  it('spells a record and those inside of it', () => {
    expect(typeText(mail)).toBe(
      'Mail(Person from,Person to,string contents)Person(string name,address wallet)',
    )
  })

  it('hashes them as the standard does', () => {
    expect(toHex(recordHash(mail))).toBe(
      '0xc52c0ee5d84264471806290a3f2c4cecfc5490626bf912d01f240d7a274b371e',
    )
    expect(toHex(domainHash(domain))).toBe(
      '0xf2cee375fa42b42143804025fc449deafd50cc031ca257e0b194a650a912090f',
    )
    expect(toHex(typedHash(domain, mail))).toBe(
      '0xbe609aee343fb3c4b28e1df9e632fca64fcfaede20f02e86244efddf30957bd2',
    )
  })

  it('leaves the contract out of a domain that has none', () => {
    const { verifyingContract: _, ...without } = domain
    expect(toHex(domainHash(without))).not.toBe(toHex(domainHash(domain)))
  })
})
