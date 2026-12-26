// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which collection an address means.
 *
 * Art Blocks keeps hundreds of collections in one contract. Its address opened
 * whichever one OpenSea answered with, and the ticket beside it would have
 * bought from that one.
 */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import {
  addressOf,
  clearSlugCache,
  isSharedContract,
  resolveSlug,
  withOwnIdentity,
} from '../slug-resolver'

const realFetch = globalThis.fetch
const ART_BLOCKS = '0xa7d8d9ef8d8ce8992df33d8b8cf4aebabd5bd270'
const AZUKI = '0xED5AF388653567Af2F388E6224dC7C4b3241C544'
const CLAYNOSAURZ = '6mszaj17KSfVqADrQj3o4W3zoLMTykgmV37W4QadCczK'

let asked: Array<string> = []
let collectionAt: Record<string, string> = {}

beforeEach(() => {
  clearSlugCache()
  asked = []
  collectionAt = {}
  globalThis.fetch = ((input: string | URL | Request) => {
    const path = new URL(String(input)).pathname.replace('/api/v2', '')
    asked.push(path)
    const address = path.split('/').pop() ?? ''
    return Promise.resolve(
      Response.json({ collection: collectionAt[address] ?? '' }),
    )
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

describe('resolveSlug', () => {
  test('asks for an Ethereum contract in lower case', async () => {
    collectionAt[AZUKI.toLowerCase()] = 'azuki'
    expect(await resolveSlug('key', 'ethereum', AZUKI)).toBe('azuki')
    expect(asked).toEqual([`/chain/ethereum/contract/${AZUKI.toLowerCase()}`])
  })

  test('asks for a Solana collection exactly as written', async () => {
    collectionAt[CLAYNOSAURZ] = 'claynosaurz'
    expect(await resolveSlug('key', 'solana', CLAYNOSAURZ)).toBe('claynosaurz')
    expect(asked).toEqual([`/chain/solana/contract/${CLAYNOSAURZ}`])
  })

  test('takes a name as it is, however loud it arrived', async () => {
    expect(await resolveSlug('key', 'ethereum', 'AZUKI')).toBe('azuki')
    expect(asked).toEqual([])
  })

  test('refuses an address that holds several collections', async () => {
    await expect(resolveSlug('key', 'ethereum', ART_BLOCKS)).rejects.toThrow(
      'several collections',
    )
    expect(asked).toEqual([])
  })
})

describe('withOwnIdentity', () => {
  test('two names on one contract are told apart by name', () => {
    const contract = '0x1111111111111111111111111111111111111111'
    const rows = withOwnIdentity([
      { chain: 'ethereum' as const, contract, slug: 'first' },
      { chain: 'ethereum' as const, contract: AZUKI, slug: 'azuki' },
      { chain: 'ethereum' as const, contract, slug: 'second' },
    ])
    expect(rows.map((row) => row.contract)).toEqual(['first', AZUKI, 'second'])
    expect(isSharedContract('ethereum', contract)).toBe(true)
  })

  test('the same address on another chain is left alone', () => {
    const contract = '0x2222222222222222222222222222222222222222'
    const rows = withOwnIdentity([
      { chain: 'ethereum' as const, contract, slug: 'here' },
      { chain: 'base' as const, contract, slug: 'there' },
    ])
    expect(rows.map((row) => row.contract)).toEqual([contract, contract])
  })
})

describe('addressOf', () => {
  test('is the contract when it leads back to the name', async () => {
    collectionAt[AZUKI.toLowerCase()] = 'azuki'
    expect(await addressOf('key', 'ethereum', 'azuki', AZUKI)).toBe(AZUKI)
  })

  test('is nothing when the contract answers with another collection', async () => {
    const contract = '0x3333333333333333333333333333333333333333'
    collectionAt[contract] = 'somebody-else'
    expect(await addressOf('key', 'ethereum', 'mine', contract)).toBeNull()
    expect(isSharedContract('ethereum', contract)).toBe(true)
  })
})
