// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `memecoin-data-provider` — the four launchpad columns, from keyless public
 * sources, with no backend of ours in the path.
 *
 * The whole point of routing this through a capability rather than fetching it
 * from a pane is that the source becomes replaceable. `market-data:launchpad`
 * is an open contract: a SolanaTracker or Birdeye provider with a
 * bring-your-own key can declare the same capability at a lower priority
 * number, win resolution, and serve the identical rows without a single pane
 * changing. That is the upgrade path if the keyless feeds ever stop being
 * enough — and it is why the terminal never learns which host answered.
 *
 * ## Sources, and why each one
 *
 * - **New / Graduating / Graduated** — `datapi.jup.ag/v1/pools/gems` primary
 *   (`gems-client.ts`), because it publishes bonding-curve completion computed
 *   by the venue running the curve. Undocumented, so `lite-api.jup.ag`
 *   (`jupiter-client.ts`) is the fallback, with curve progress reconstructed
 *   from a SOL-denominated threshold in `graduation.ts`.
 * - **Legendary** — CoinGecko's `meme-token` category (`coingecko-client.ts`),
 *   because the column is cross-chain and its ranking is market cap, and
 *   DEX-derived market cap is unreliable enough to have reported BONK at over
 *   a trillion dollars.
 * - **One token**, for the trade board's three panes — Jupiter on Solana,
 *   DexScreener (`dexscreener-token.ts`) on every other chain and as Solana's
 *   backstop. The board opens rows on six chains, so a Solana-only lookup left
 *   every EVM row with three panes saying the feed had nothing.
 *
 * ## Why it throws instead of answering null
 *
 * Same reason the DEX providers do, and the DEX Discovery board is the scar:
 * a `null` from a fallback becomes THE ANSWER, and an empty Graduating column
 * reads as "nothing is graduating right now", which is a sentence a trader
 * will act on. A throw is a failure the plugin manager walks past, and if this
 * provider is the last candidate the message names the read that is missing.
 */
import { chainIdForMarket } from '../dexscreener-data-provider/chains'
import { fetchHolders, fetchPreviewChart } from './coin-preview'
import { fetchLegendary } from './coingecko-client'
import {
  fetchDexscreenerToken,
  searchDexscreenerTokens,
} from './dexscreener-token'
import { fetchGems } from './gems-client'
import {
  GRADUATED_MAX_AGE_MS,
  LEGENDARY_MCAP_FLOOR_USD,
  NEW_MAX_AGE_MS,
  ageMsOf,
  curveProgressOf,
  isGraduating,
} from './graduation'
import {
  clearRankedCache,
  clearSolPriceCache,
  fetchRanked,
  fetchRecent,
  fetchSolPriceUsd,
  fetchTokens,
  parseJupiterToken,
} from './jupiter-client'
import type {
  LaunchpadAction,
  LaunchpadListing,
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

export const memecoinDataProviderManifest: PluginManifest = {
  id: 'memecoin-data-provider',
  name: 'Memecoin Feed',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'Launchpad tokens from keyless public sources: new mints and bonding-curve progress from Jupiter, large-cap memecoins from CoinGecko. No API key and no server of ours: every request is metered against the browser that made it.',
  homepage: 'https://jup.ag',
  icon: '/logo512.png',
  // No `assetClass` stamp, deliberately, and this cost the board its three
  // trade panes for a release. The stamp exists to break a TIE: 'ethereum' is
  // a DEX venue and an NFT venue, both declare `trading:orders` on it, and the
  // resolver needed a second dimension to tell them apart. `market-data:launchpad`
  // has no tie to break — one capability, one declarer, every market. What the
  // stamp did instead was narrow it: the terminal derives the class from the
  // PAIR KEY, a memecoin key is `{address}-{QUOTE}` and therefore indistinguishable
  // from a DEX one, so every memecoin board resolved with `assetClass: 'dex'`
  // and filtered this plugin out of its own capability. The chart painted, from
  // the DEX connector, and the three panes beside it said no plugin was found.
  metadata: { family: 'memes' },
  // Priority 5 — the only launchpad provider that ships, and deliberately not
  // priority 0: a bring-your-own-key provider with a paid feed should be able
  // to outrank it by declaring a lower number, without this manifest changing.
  capabilities: [
    {
      id: 'market-data:launchpad',
      singleton: false,
      markets: ['*'],
      priority: 5,
      streaming: false,
    },
  ],
  config: {},
}

/** How many rows a column returns. The gems endpoint caps its buckets at 30. */
const COLUMN_LIMIT = 30

/**
 * A token with real buyers, for the New column.
 *
 * The raw feed is seconds old and full of mints with a single holder that will
 * never trade again. Two holders is a very low bar and it is meant to be: the
 * column's job is to be early, so the filter removes only what is provably
 * dead on arrival rather than deciding what is interesting.
 */
const NEW_MIN_HOLDERS = 2

/** Liquidity floor for the Graduating column, in dollars. */
const GRADUATING_MIN_LIQUIDITY = 3_000

/**
 * Graduating is for coins that people trade right now.
 *
 * One wallet can buy a new coin to 99% of its curve and leave. That coin never
 * graduates and nobody trades it again, but the feed keeps it for a day, and
 * the column ranks by progress. So they pile up on top: on 30 December 2026
 * the first 14 rows were such coins, none of them ever moved, and the column
 * looked as if it had stopped.
 *
 * Both bars are low. A coin that people are buying passes them in a minute.
 */
const GRADUATING_MIN_HOLDERS = 10
const GRADUATING_MIN_VOLUME_1H_USD = 100

function isTradedNow(token: LaunchpadToken): boolean {
  return (
    (token.holders ?? 0) >= GRADUATING_MIN_HOLDERS &&
    // The feed leaves an hour without trades out instead of sending a zero.
    (token.flow.h1?.volumeUsd ?? 0) >= GRADUATING_MIN_VOLUME_1H_USD
  )
}

/**
 * A graduated token has to still be worth something.
 *
 * The bucket includes migrations whose pool was drained within the minute, and
 * a live read caught one sitting at a market cap of exactly zero. That is a
 * real event and it is not a row: the column is what to look at next, and a
 * token with no market cap and no liquidity is neither.
 */
function hasSubstance(token: LaunchpadToken): boolean {
  return (token.marketCapUsd ?? 0) > 0 || (token.liquidityUsd ?? 0) > 0
}

function byMarketCapDesc(a: LaunchpadToken, b: LaunchpadToken): number {
  return (b.marketCapUsd ?? 0) - (a.marketCapUsd ?? 0)
}

function byCurveProgressDesc(a: LaunchpadToken, b: LaunchpadToken): number {
  return (b.curveProgress ?? 0) - (a.curveProgress ?? 0)
}

function byNewestFirst(a: LaunchpadToken, b: LaunchpadToken): number {
  return Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? '')
}

function byGraduatedNewestFirst(a: LaunchpadToken, b: LaunchpadToken): number {
  return Date.parse(b.graduatedAt ?? '') - Date.parse(a.graduatedAt ?? '')
}

// ── The fallback path ────────────────────────────────────────────────
//
// Everything below reconstructs the three launchpad columns from the
// PUBLISHED token API, for the day the gems endpoint stops answering. It is
// deliberately a separate code path rather than a flag on the primary one:
// the two sources agree on the row shape and on nothing else, and folding
// them together is how a fallback quietly stops being tested.

export async function fallbackColumn(
  stage: Exclude<LaunchpadStage, 'legendary'>,
  now: number,
): Promise<Array<LaunchpadToken>> {
  // The SOL price funds every threshold, and losing it is not fatal: without
  // it curve progress is null, which the panes already render as unknown.
  const [solPriceUsd, raws] = await Promise.all([
    fetchSolPriceUsd().catch(() => null),
    stage === 'new'
      ? fetchRecent()
      : fetchRanked().then((m) => [...m.values()]),
  ])

  const rows: Array<LaunchpadToken> = []
  for (const raw of raws) {
    const graduatedAt =
      typeof raw.graduatedAt === 'string' ? raw.graduatedAt : null
    const progress = curveProgressOf({
      launchpad: typeof raw.launchpad === 'string' ? raw.launchpad : null,
      marketCapUsd: typeof raw.mcap === 'number' ? raw.mcap : null,
      solPriceUsd,
      graduatedAt,
    })
    const token = parseJupiterToken(raw, stage, progress)
    if (!token) continue

    if (stage === 'new') {
      const age = ageMsOf(token.createdAt, now)
      if (token.graduatedAt) continue
      if (age === null || age > NEW_MAX_AGE_MS) continue
      if ((token.holders ?? 0) < NEW_MIN_HOLDERS) continue
      rows.push(token)
      continue
    }

    if (stage === 'graduating') {
      if (token.graduatedAt) continue
      if (!isGraduating(token.curveProgress)) continue
      if ((token.liquidityUsd ?? 0) < GRADUATING_MIN_LIQUIDITY) continue
      if (!isTradedNow(token)) continue
      rows.push(token)
      continue
    }

    // graduated
    const since = ageMsOf(token.graduatedAt, now)
    if (since === null || since > GRADUATED_MAX_AGE_MS) continue
    if (!hasSubstance(token)) continue
    rows.push(token)
  }

  const sorted =
    stage === 'new'
      ? rows.sort(byNewestFirst)
      : stage === 'graduating'
        ? rows.sort(byCurveProgressDesc)
        : rows.sort(byGraduatedNewestFirst)
  return sorted.slice(0, COLUMN_LIMIT)
}

// ── The primary path ─────────────────────────────────────────────────

/**
 * The three buckets, in ONE body, always.
 *
 * The endpoint takes all three in a single POST and it always did; this
 * provider was asking for them one at a time, so a board that mounts three
 * columns opened with three round trips to the same host and then paid for
 * three again on every twenty-second cycle. Batched, the board costs three
 * requests a minute instead of nine, which is the difference that shows up on
 * the Jupiter budget the swap ticket shares.
 *
 * The queries are pinned here rather than passed in because they have to be:
 * one body means one set of filters, and a per-column query would fork the
 * cache key and quietly undo the batching.
 */
const ALL_BUCKETS = {
  recent: { timeframe: '1h', minHolderCount: NEW_MIN_HOLDERS },
  aboutToGraduate: {
    timeframe: '24h',
    minLiquidity: GRADUATING_MIN_LIQUIDITY,
    // Asked of the feed too, because it sends 30 rows: what is left out here
    // only would leave gaps instead of making room for the next ones.
    minHolderCount: GRADUATING_MIN_HOLDERS,
    minVolume1h: GRADUATING_MIN_VOLUME_1H_USD,
  },
  graduated: { timeframe: '24h' },
} as const

/**
 * Shorter than the fastest column's refresh, same contract as the fallback's
 * ranked cache: a hit collapses the three columns of ONE cycle and never
 * serves a cycle's answer into the next.
 */
const GEMS_TTL_MS = 10_000

let gemsCache: {
  at: number
  value: Partial<
    Record<'recent' | 'aboutToGraduate' | 'graduated', Array<LaunchpadToken>>
  >
} | null = null
let gemsInFlight: Promise<
  Partial<
    Record<'recent' | 'aboutToGraduate' | 'graduated', Array<LaunchpadToken>>
  >
> | null = null

/** Test seam: a module-level cache would otherwise leak between cases. */
export function clearGemsCache(): void {
  gemsCache = null
  gemsInFlight = null
}

function fetchGemsShared(): Promise<
  Partial<
    Record<'recent' | 'aboutToGraduate' | 'graduated', Array<LaunchpadToken>>
  >
> {
  const now = Date.now()
  if (gemsCache && now - gemsCache.at < GEMS_TTL_MS) {
    return Promise.resolve(gemsCache.value)
  }
  if (gemsInFlight) return gemsInFlight
  gemsInFlight = fetchGems({ ...ALL_BUCKETS })
    .then((value) => {
      gemsCache = { at: Date.now(), value }
      return value
    })
    .finally(() => {
      gemsInFlight = null
    })
  return gemsInFlight
}

async function primaryColumn(
  stage: Exclude<LaunchpadStage, 'legendary'>,
  now: number,
): Promise<Array<LaunchpadToken>> {
  const out = await fetchGemsShared()

  if (stage === 'new') {
    const rows = out.recent ?? []
    return rows
      .filter((t) => !t.graduatedAt)
      .filter((t) => {
        const age = ageMsOf(t.createdAt, now)
        return age === null || age <= NEW_MAX_AGE_MS
      })
      .sort(byNewestFirst)
      .slice(0, COLUMN_LIMIT)
  }

  if (stage === 'graduating') {
    return (out.aboutToGraduate ?? [])
      .filter((t) => !t.graduatedAt && isTradedNow(t))
      .sort(byCurveProgressDesc)
      .slice(0, COLUMN_LIMIT)
  }

  return (out.graduated ?? [])
    .filter(hasSubstance)
    .filter((t) => {
      const since = ageMsOf(t.graduatedAt, now)
      return since === null || since <= GRADUATED_MAX_AGE_MS
    })
    .sort(byGraduatedNewestFirst)
    .slice(0, COLUMN_LIMIT)
}

/**
 * A launchpad column, primary source first.
 *
 * The fallback runs on ANY primary failure, throttles included: a cool-off on
 * `datapi.jup.ag` does not imply one on `lite-api.jup.ag`, they are separate
 * budgets. If both fail the primary error is what surfaces, because that is
 * the one a maintainer needs to see when the undocumented endpoint changes.
 */
async function launchpadColumn(
  stage: Exclude<LaunchpadStage, 'legendary'>,
  now: number,
): Promise<Array<LaunchpadToken>> {
  try {
    const rows = await primaryColumn(stage, now)
    // An empty primary answer is believed for New and Graduated (quiet hours
    // are real) but not for Graduating: that bucket is server-filtered and
    // never legitimately empty, so an empty one means the shape changed.
    if (rows.length > 0 || stage !== 'graduating') return rows
    throw new Error('Jupiter gems returned no graduating pools')
  } catch (primaryError) {
    try {
      return await fallbackColumn(stage, now)
    } catch {
      throw primaryError
    }
  }
}

// ── One token, for the trade board's panes ───────────────────────────

/**
 * The Solana lookup: the PUBLISHED token API, never the gems endpoint.
 *
 * Gems answers in POOLS and a token that has left every ranked bucket is
 * simply absent from it, while `search` answers for any mint that exists.
 */
async function jupiterToken(mint: string): Promise<LaunchpadToken | null> {
  // In parallel, and this is the whole latency of the trade board's three
  // panes: the two reads have nothing to say to each other, and awaiting them
  // in sequence doubled the time before a market cap appeared. The SOL price
  // is also cached upstream, so on a warm board this is one request.
  const [solPriceUsd, rows] = await Promise.all([
    fetchSolPriceUsd().catch(() => null),
    fetchTokens([mint]),
  ])
  const raw = rows[0]
  if (!raw) return null
  const graduatedAt =
    typeof raw.graduatedAt === 'string' ? raw.graduatedAt : null
  return parseJupiterToken(
    raw,
    graduatedAt ? 'graduated' : 'new',
    curveProgressOf({
      launchpad: typeof raw.launchpad === 'string' ? raw.launchpad : null,
      marketCapUsd: typeof raw.mcap === 'number' ? raw.mcap : null,
      solPriceUsd,
      graduatedAt,
    }),
  )
}

/**
 * One token, on whichever chain the board opened it on.
 *
 * The board is cross-chain and the lookup was not, which is the whole bug this
 * split fixes: every Legendary row that resolves to an EVM chain (PEPE and
 * SPX6900 are Ethereum-native, and half that column is) opened a board whose
 * chart painted while all three panes beside it reported that the feed had
 * nothing. Jupiter is a Solana token API and always was.
 *
 * So the chain decides the source, and Solana keeps a second one behind it:
 * Jupiter knows launchpads, curve progress, holders and the mint authority,
 * and none of that has an equivalent anywhere else — but a Solana token it has
 * never indexed still trades in a pool DexScreener can see. An unknown market
 * tries Jupiter alone, because a mint with no chain beside it is a Solana mint
 * by every convention this board uses.
 */
async function tokenLookup(
  address: string,
  market: string,
): Promise<LaunchpadToken | null> {
  const chainId = chainIdForMarket(market)

  if (chainId !== null && chainId !== 'solana') {
    return fetchDexscreenerToken(chainId, address)
  }

  let jupiterError: unknown
  try {
    const token = await jupiterToken(address)
    if (token) return token
  } catch (err) {
    jupiterError = err
  }

  try {
    return await fetchDexscreenerToken('solana', address)
  } catch (err) {
    // The primary's failure is the one a maintainer needs, and a token
    // Jupiter answered nothing for is a token, not a failure.
    throw jupiterError ?? err
  }
}

function listing(
  stage: LaunchpadStage,
  tokens: Array<LaunchpadToken>,
): LaunchpadListing {
  return {
    stage,
    tokens,
    fetchedAt: new Date().toISOString(),
    source: tokens[0]?.source ?? 'none',
  }
}

export function createMemecoinDataProviderPlugin(
  manifest: PluginManifest,
): PluginInstance {
  async function execute(params: PluginExecuteParams): Promise<unknown> {
    const { capability, params: p, context } = params
    if (capability !== 'market-data:launchpad') return null

    const action = String(p['action'] ?? 'new') as LaunchpadAction
    const now = Date.now()

    switch (action) {
      case 'new':
      case 'graduating':
      case 'graduated':
        return listing(action, await launchpadColumn(action, now))
      case 'token': {
        const address = String(p['address'] ?? p['pair'] ?? '').trim()
        if (!address) {
          throw new Error('Memecoin Feed needs an address to look up')
        }
        const market = String(p['market'] ?? p['chain'] ?? context.market ?? '')
        return tokenLookup(address, market)
      }
      // What the coin preview asks for and the lists do not carry.
      case 'chart': {
        const createdAt = Date.parse(String(p['createdAt'] ?? ''))
        return fetchPreviewChart(
          String(p['address'] ?? '').trim(),
          Number.isFinite(createdAt) ? createdAt : null,
          now,
        )
      }
      case 'audits': {
        const addresses = Array.isArray(p['addresses']) ? p['addresses'] : []
        return fetchHolders(addresses.map(String))
      }
      // By name, on every chain. For research, which asks what exists.
      case 'search':
        return searchDexscreenerTokens(String(p['query'] ?? '').trim())
      case 'legendary': {
        const tokens = (await fetchLegendary())
          .filter((t) => (t.marketCapUsd ?? 0) >= LEGENDARY_MCAP_FLOOR_USD)
          .sort(byMarketCapDesc)
        return listing('legendary', tokens)
      }
      default:
        throw new Error(
          `Memecoin Feed does not publish '${action}'. It serves the four launchpad columns.`,
        )
    }
  }

  return {
    manifest,
    status: 'installed',
    config: {},
    execute,
    // Nothing streams: the columns are polled by the caller's own query, and
    // this provider owns no socket and no poller of its own.
    subscribe: () => () => {},
    async destroy() {
      clearRankedCache()
      clearSolPriceCache()
      clearGemsCache()
    },
  }
}
