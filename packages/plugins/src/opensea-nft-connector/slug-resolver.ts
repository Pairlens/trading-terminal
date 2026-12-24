// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Contract address to OpenSea slug, once per session.
 *
 * Our identity is `chain + contract`, because that is the only thing two
 * marketplaces agree on. Almost every OpenSea read below the collection level
 * is addressed by the venue's own slug instead, so something has to translate,
 * and the translation is worth caching hard: a slug never changes, and a board
 * with eight panes open on one collection would otherwise spend eight requests
 * out of a 600-an-hour budget learning the same string.
 *
 * The lookup is `GET /chain/{chain}/contract/{address}`, which names the
 * collection on every chain. Asking for one NFT of the contract instead does
 * not work on Solana, where each NFT is its own mint.
 */
import { openSeaFetch } from './http'
import { OPENSEA_CHAIN, slugCacheKey } from './types'

import type { NftChain } from '@pairlens/shared/nft-types'
import type { SlugCache } from './types'

const slugs: SlugCache = new Map()

/** An EVM contract address. */
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/
/** A base58 account, which is what a Solana collection is addressed by. */
const BASE58_ACCOUNT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/

/**
 * Whether a caller's `contract` is an on-chain address or already a slug.
 *
 * Slugs travel through the same field as addresses because a Discovery row for
 * a chain we cannot resolve an address on still has to open. Anything that is
 * not shaped like an address is taken at face value and never looked up, which
 * also means a slug costs zero requests.
 */
export function looksLikeAddress(chain: NftChain, value: string): boolean {
  if (EVM_ADDRESS.test(value)) return true
  return chain === 'solana' && BASE58_ACCOUNT.test(value)
}

/**
 * Teach the cache a slug learned somewhere else.
 *
 * The collection detail and every ranked row already carry both halves, so a
 * board that opened from Discovery has usually paid for this lookup before it
 * is asked for.
 */
export function primeSlug(
  chain: NftChain,
  contract: string,
  slug: string,
): void {
  if (!slug) return
  slugs.set(slugCacheKey(chain, contract), slug)
}

export function cachedSlug(
  chain: NftChain,
  contract: string,
): string | undefined {
  return slugs.get(slugCacheKey(chain, contract))
}

export function clearSlugCache(): void {
  slugs.clear()
}

/**
 * Contracts that hold more than one collection.
 *
 * Art Blocks mints hundreds of artists' collections into a handful of
 * contracts, and OpenSea's old shared storefronts hold thousands. Their address
 * names none of them: asked about it, OpenSea answers with whichever collection
 * it likes, so Meridian opened as Memories of Qilin and an order placed there
 * would have bought from the wrong one. A collection in one of these keeps its
 * slug as its identity, and the bare address is refused.
 *
 * The well-known ones are written down. The rest are learned: two slugs ranked
 * on one contract, or a slug whose own contract answers with another slug.
 */
const SHARED_CONTRACTS: ReadonlyArray<[NftChain, string]> = [
  ['ethereum', '0x059edd72cd353df5106d2b9cc5ab83a52287ac3a'],
  ['ethereum', '0xa7d8d9ef8d8ce8992df33d8b8cf4aebabd5bd270'],
  ['ethereum', '0x99a9b7c1116f9ceeb1652de04d5969cce509b069'],
  ['ethereum', '0x495f947276749ce646f68ac8c248420045cb7b5e'],
  ['polygon', '0x2953399124f0cbb46d2cbacd8a89cf0599974963'],
]

const shared = new Set(
  SHARED_CONTRACTS.map(([chain, contract]) => slugCacheKey(chain, contract)),
)

export function noteSharedContract(chain: NftChain, contract: string): void {
  shared.add(slugCacheKey(chain, contract))
}

export function isSharedContract(chain: NftChain, contract: string): boolean {
  return shared.has(slugCacheKey(chain, contract))
}

/**
 * What a ranked row is addressed by: its contract, or its slug where the
 * contract holds other collections too. Rows without a slug are left alone.
 */
export function withOwnIdentity<
  T extends { chain: NftChain; contract: string; slug?: string },
>(rows: Array<T>): Array<T> {
  const first = new Map<string, string>()
  for (const { chain, contract, slug } of rows) {
    if (!slug || contract === slug) continue
    const key = slugCacheKey(chain, contract)
    const seen = first.get(key)
    if (seen === undefined) first.set(key, slug)
    else if (seen !== slug) shared.add(key)
  }
  return rows.map((row) =>
    row.slug && isSharedContract(row.chain, row.contract)
      ? { ...row, contract: row.slug }
      : row,
  )
}

type ContractResponse = { collection?: string }

/** The collection OpenSea answers with for a contract. Null when it has none. */
async function lookupSlug(
  apiKey: string,
  chain: NftChain,
  contract: string,
): Promise<string | null> {
  // Base58 is case-sensitive, so only an EVM address may be folded.
  const address = EVM_ADDRESS.test(contract) ? contract.toLowerCase() : contract
  const body = await openSeaFetch<ContractResponse>(
    apiKey,
    `/chain/${OPENSEA_CHAIN[chain]}/contract/${address}`,
  )
  return body.collection ? body.collection : null
}

/**
 * The slug for a collection, resolved once and remembered.
 *
 * Throws rather than returning null when the contract is not indexed. A null
 * here would travel up as "this collection has no listings", which is a claim
 * about the market rather than about our lookup.
 */
export async function resolveSlug(
  apiKey: string,
  chain: NftChain,
  contract: string,
): Promise<string> {
  const trimmed = contract.trim()
  if (!trimmed) throw new Error('OpenSea: no collection was addressed.')

  // A slug is lower-case at OpenSea, and one that came through a pair key
  // arrives shouted.
  if (!looksLikeAddress(chain, trimmed)) return trimmed.toLowerCase()

  if (isSharedContract(chain, trimmed)) {
    throw new Error(
      `${trimmed} holds several collections, so its address does not say which one. Open the collection by name instead.`,
    )
  }

  const cached = slugs.get(slugCacheKey(chain, trimmed))
  if (cached) return cached

  const slug = await lookupSlug(apiKey, chain, trimmed)
  if (!slug) {
    throw new Error(
      `OpenSea does not index ${trimmed} on ${chain}. It may be a contract OpenSea has not crawled, or the wrong chain for this address.`,
    )
  }
  slugs.set(slugCacheKey(chain, trimmed), slug)
  return slug
}

/**
 * The address a collection known by its slug can be opened at, or null when
 * the contract is shared with others.
 *
 * OpenSea's search publishes no contract, so a collection found by name arrives
 * here as a slug. One lookup the other way round is what proves the address
 * leads back to it.
 */
export async function addressOf(
  apiKey: string,
  chain: NftChain,
  slug: string,
  contract: string,
): Promise<string | null> {
  if (!looksLikeAddress(chain, contract)) return null
  if (isSharedContract(chain, contract)) return null
  if ((await lookupSlug(apiKey, chain, contract)) === slug) return contract
  noteSharedContract(chain, contract)
  return null
}
