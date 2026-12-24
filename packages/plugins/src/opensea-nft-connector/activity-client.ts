// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The tape, the items grid, the trait table and a wallet's holdings.
 *
 * ## The market-wide tape
 *
 * `sales` is the one read that works unscoped: the Discovery board's whale feed
 * is the same action without a contract. OpenSea's market-wide `/events` takes
 * no chain parameter, so the chain filter is applied here, on `event.chain`,
 * after the page lands. That means a chain nobody is trading returns few rows
 * from a full page rather than a full page of rows, which is honest and cheap.
 *
 * ## The USD floor on the whale feed
 *
 * A "whale" filter is a USD number, and OpenSea prices everything in the
 * chain's own currency. The rate is learned from a collection detail's
 * `pricing_currencies` (see `collections-client`), and when the tape is
 * unscoped the rate is learned from the chain's busiest collection rather than
 * a hardcoded reference. A print whose USD value cannot be computed is
 * dropped from a filtered feed rather than passed through: a feed that says
 * "over $50k" must not include rows nobody checked.
 */
import { isProviderThrottledError } from '@pairlens/market-engine/errors'
import { openSeaFetch } from './http'
import {
  fetchBusiest,
  fetchCollectionDetail,
  usdRateFor,
} from './collections-client'
import {
  currencyForChain,
  mergeListingsIntoItems,
  parseHoldings,
  parseListings,
  parseNftDetail,
  parseNftRecords,
  parseSaleEvents,
  parseTraits,
} from './parsers'
import { looksLikeAddress, resolveSlug } from './slug-resolver'
import { OPENSEA_CHAIN } from './types'

import type {
  NftChain,
  NftHoldingsResult,
  NftItem,
  NftItemsResult,
  NftListing,
  NftSale,
  NftSalesResult,
  NftTraitFloor,
} from '@pairlens/shared/nft-types'
import type { ParseContext } from './parsers'

/** OpenSea's own ceiling on an events page. */
const MAX_EVENT_PAGE = 200

function clamp(limit: number | undefined, fallback: number, max: number) {
  const wanted = Math.trunc(limit ?? fallback)
  return Math.min(Math.max(wanted, 1), max)
}

export type SalesQuery = {
  chain: NftChain
  /** Absent means the market-wide tape. */
  contract?: string
  limit?: number
  /** Drop prints worth less than this in USD. */
  minPriceUsd?: number
}

export async function fetchSales(
  apiKey: string,
  query: SalesQuery,
): Promise<NftSalesResult> {
  const { chain, contract, minPriceUsd } = query
  const limit = clamp(query.limit, 50, MAX_EVENT_PAGE)

  if (contract) {
    const slug = await resolveSlug(apiKey, chain, contract)
    const detail = await fetchCollectionDetail(apiKey, chain, slug, contract)
    const ctx: ParseContext = {
      chain,
      contract,
      priceCurrency: detail.summary.priceCurrency,
      collectionName: detail.summary.name,
    }
    const rate = usdRateFor(ctx.priceCurrency)
    if (rate !== undefined) ctx.usdRate = rate
    const raw = await openSeaFetch<unknown>(
      apiKey,
      `/events/collection/${slug}?event_type=sale&limit=${limit}`,
    )
    const parsed = parseSaleEvents(raw, ctx)
    return applyUsdFloor(parsed, minPriceUsd)
  }

  if (minPriceUsd) return fetchBigSales(apiKey, chain, minPriceUsd, limit)

  // Ask for a full page even when the caller wants fewer rows: the chain filter
  // runs after the page lands, so a narrow request would return a handful.
  const raw = await openSeaFetch<unknown>(
    apiKey,
    `/events?event_type=sale&limit=${MAX_EVENT_PAGE}`,
  )
  const { sales } = parseSaleEvents(raw, marketContext(chain))
  return {
    sales: sales.filter((sale) => sale.chain === chain).slice(0, limit),
  }
}

function marketContext(chain: NftChain): ParseContext {
  const ctx: ParseContext = { chain, priceCurrency: currencyForChain(chain) }
  const rate = usdRateFor(ctx.priceCurrency)
  if (rate !== undefined) ctx.usdRate = rate
  return ctx
}

/** Collections whose own tapes are searched for big prints. */
const BIG_SALE_TAPES = 6
/** Prints read off each. */
const BIG_SALE_DEPTH = 50
/** Older than this and it is not something that is happening. */
const BIG_SALE_WINDOW_MS = 7 * 24 * 60 * 60_000

/**
 * The big prints on a chain, newest first.
 *
 * The market-wide page is two hundred prints of every chain, and that is a few
 * minutes of cheap ones: filtered by size it comes back empty on an ordinary
 * day. Big sales happen in the few collections that carry the volume, so their
 * own tapes are read beside it.
 */
async function fetchBigSales(
  apiKey: string,
  chain: NftChain,
  minPriceUsd: number,
  limit: number,
): Promise<NftSalesResult> {
  const busiest = (await fetchBusiest(apiKey, chain, BIG_SALE_TAPES)).filter(
    (row) => row.slug,
  )
  if (usdRateFor(currencyForChain(chain)) === undefined && busiest[0]?.slug) {
    // Learn the rate from a collection that actually trades, rather than from
    // a slug baked into this file that could be delisted tomorrow. Without one
    // the floor below drops every row, rather than letting unpriced ones
    // through a filter that claims to have checked them.
    await fetchCollectionDetail(apiKey, chain, busiest[0].slug).catch(
      () => null,
    )
  }
  const ctx = marketContext(chain)

  const tapes = await Promise.allSettled([
    openSeaFetch<unknown>(
      apiKey,
      `/events?event_type=sale&limit=${MAX_EVENT_PAGE}`,
    ).then((raw) => parseSaleEvents(raw, ctx).sales),
    ...busiest.map((row) =>
      openSeaFetch<unknown>(
        apiKey,
        `/events/collection/${row.slug}?event_type=sale&limit=${BIG_SALE_DEPTH}`,
      ).then(
        (raw) =>
          parseSaleEvents(raw, { ...ctx, collectionName: row.name }).sales,
      ),
    ),
  ])
  // One tape missing is a shorter list. All of them missing is an outage, and
  // an empty list would call it a quiet day.
  const answered = tapes.filter((tape) => tape.status === 'fulfilled')
  if (answered.length === 0) {
    throw (tapes[0] as PromiseRejectedResult).reason
  }

  const since = Date.now() - BIG_SALE_WINDOW_MS
  const prints = new Map<string, NftSale>()
  for (const sale of answered.flatMap((tape) => tape.value)) {
    if (sale.chain !== chain || sale.timestampMs < since) continue
    // The named copy of a print both tapes carry wins by coming later.
    prints.set(`${sale.txHash ?? sale.timestampMs}:${sale.tokenId}`, sale)
  }
  const sales = [...prints.values()].sort(
    (a, b) => b.timestampMs - a.timestampMs,
  )
  return {
    sales: applyUsdFloor({ sales }, minPriceUsd).sales.slice(0, limit),
  }
}

function applyUsdFloor(
  result: NftSalesResult,
  minPriceUsd: number | undefined,
): NftSalesResult {
  if (!minPriceUsd) return result
  const sales = result.sales.filter(
    (sale) => sale.priceUsd !== undefined && sale.priceUsd >= minPriceUsd,
  )
  return result.cursor ? { sales, cursor: result.cursor } : { sales }
}

export type ItemsFilter = {
  /** Only what is for sale, cheapest first. */
  listed?: boolean
  /** Only what carries this trait. */
  trait?: { key: string; value: string }
}

function itemsFilterQuery(only: ItemsFilter): string {
  const listed = only.listed ? '&is_listed=true&sort_by=price' : ''
  const trait = only.trait
    ? `&traits=${encodeURIComponent(
        JSON.stringify([
          { traitType: only.trait.key, value: only.trait.value },
        ]),
      )}`
    : ''
  return `${listed}${trait}`
}

/** What one token is asked for right now, or null when nobody is selling it. */
async function fetchBestListing(
  apiKey: string,
  slug: string,
  tokenId: string,
  ctx: ParseContext,
): Promise<NftListing | null> {
  const raw = await openSeaFetch<unknown>(
    apiKey,
    `/listings/collection/${slug}/nfts/${encodeURIComponent(tokenId)}/best`,
  ).catch((error: unknown) => {
    // Nobody selling is an answer, and OpenSea says it with an error status.
    // A rate limit is not: it has to reach the page as one.
    if (isProviderThrottledError(error)) throw error
    return null
  })
  if (!raw) return null
  return parseListings({ listings: [raw] }, ctx).listings[0] ?? null
}

/** Items a trait filter may return: each one costs a read for its price. */
const MAX_TRAIT_ITEMS = 3

/**
 * The items grid, with each card's own ask merged in.
 *
 * Two reads rather than one because OpenSea's NFT records carry no price: the
 * grid would be a wall of pictures, which is exactly the shopping surface this
 * asset class exists to replace. The listings half is allowed to fail on its
 * own and the grid still renders, priceless.
 *
 * With `trait` the prices are read one token at a time, because the ladder of
 * the whole collection says nothing about its rare corner. So that page is
 * short.
 */
export async function fetchItems(
  apiKey: string,
  chain: NftChain,
  contract: string,
  limit?: number,
  only: ItemsFilter = {},
): Promise<NftItemsResult> {
  const slug = await resolveSlug(apiKey, chain, contract)
  const detail = await fetchCollectionDetail(apiKey, chain, slug, contract)
  const ctx: ParseContext = {
    chain,
    contract,
    priceCurrency: detail.summary.priceCurrency,
  }
  const rate = usdRateFor(ctx.priceCurrency)
  if (rate !== undefined) ctx.usdRate = rate

  if (only.trait) {
    const raw = await openSeaFetch<unknown>(
      apiKey,
      `/collection/${slug}/nfts?limit=${clamp(limit, 1, MAX_TRAIT_ITEMS)}${itemsFilterQuery(only)}`,
    )
    const { items } = parseNftRecords(raw, ctx)
    const listings = await Promise.all(
      items.map((item) => fetchBestListing(apiKey, slug, item.tokenId, ctx)),
    )
    return {
      items: mergeListingsIntoItems(
        items,
        listings.filter((listing) => listing !== null),
      ),
    }
  }

  const page = clamp(limit, 60, MAX_EVENT_PAGE)

  const [itemsRaw, listingsRaw] = await Promise.all([
    openSeaFetch<unknown>(
      apiKey,
      `/collection/${slug}/nfts?limit=${page}${itemsFilterQuery(only)}`,
    ),
    openSeaFetch<unknown>(
      apiKey,
      `/listings/collection/${slug}/best?limit=${Math.min(page, 100)}`,
    ).catch(() => null),
  ])

  const parsed = parseNftRecords(itemsRaw, ctx)
  const listings = listingsRaw ? parseListings(listingsRaw, ctx).listings : []
  const items = mergeListingsIntoItems(parsed.items, listings)
  return parsed.cursor ? { items, cursor: parsed.cursor } : { items }
}

/** One token: its picture, its traits, its rank, who has it, what it costs. */
export async function fetchItem(
  apiKey: string,
  chain: NftChain,
  contract: string,
  tokenId: string,
): Promise<NftItem | null> {
  const slug = await resolveSlug(apiKey, chain, contract)
  const detail = await fetchCollectionDetail(apiKey, chain, slug, contract)
  const ctx: ParseContext = {
    chain,
    contract,
    priceCurrency: detail.summary.priceCurrency,
  }
  const rate = usdRateFor(ctx.priceCurrency)
  if (rate !== undefined) ctx.usdRate = rate

  const [raw, listing] = await Promise.all([
    openSeaFetch<unknown>(
      apiKey,
      `/chain/${OPENSEA_CHAIN[chain]}/contract/${contract}/nfts/${encodeURIComponent(tokenId)}`,
    ),
    fetchBestListing(apiKey, slug, tokenId, ctx),
  ])
  const item = parseNftDetail(raw, ctx)
  if (!item) return null
  return listing ? (mergeListingsIntoItems([item], [listing])[0] ?? item) : item
}

/**
 * The trait table.
 *
 * The supply comes from the collection detail because the trait payload has no
 * denominator, and a rarity share is the only real number on this table:
 * OpenSea publishes no trait floors, and deriving them would be a filtered
 * listings read per trait value.
 */
export async function fetchTraits(
  apiKey: string,
  chain: NftChain,
  contract: string,
): Promise<Array<NftTraitFloor>> {
  const slug = await resolveSlug(apiKey, chain, contract)
  const [detail, raw] = await Promise.all([
    fetchCollectionDetail(apiKey, chain, slug, contract).catch(() => null),
    openSeaFetch<unknown>(apiKey, `/traits/${slug}`),
  ])
  return parseTraits(raw, detail?.summary.totalSupply)
}

export async function fetchHoldings(
  apiKey: string,
  chain: NftChain,
  owner: string,
  contract?: string,
  limit?: number,
): Promise<NftHoldingsResult> {
  const venueChain = OPENSEA_CHAIN[chain]
  const page = clamp(limit, 50, MAX_EVENT_PAGE)
  // Scope server-side when we can: an account endpoint filtered by slug is one
  // page of the right tokens instead of pages of the wrong ones.
  const slug = contract
    ? await resolveSlug(apiKey, chain, contract).catch(() => undefined)
    : undefined
  const scope = slug ? `&collection=${encodeURIComponent(slug)}` : ''
  const raw = await openSeaFetch<unknown>(
    apiKey,
    `/chain/${venueChain}/account/${owner}/nfts?limit=${page}${scope}`,
  )
  // The client-side filter stays even when the server scoped the read: a slug
  // spanning two chains would otherwise hand a Base board Ethereum tokens. It
  // only applies to an address, because a slug never matches a token's own
  // `contract` field and would filter the whole page away.
  const addressFilter =
    contract && looksLikeAddress(chain, contract) ? contract : undefined
  return parseHoldings(raw, chain, addressFilter)
}
