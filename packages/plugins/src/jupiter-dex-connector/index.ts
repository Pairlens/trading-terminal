// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { notSent } from '../lib/fetch-answer'
import { refusePaperOnLive } from '../lib/order-mode'
import {
  clearTokenCache,
  getTopTokens,
  resolvePairMints,
  resolveToken,
  searchTokens,
} from './token-registry'
import { executeSwap, getQuote } from './swap-executor'
import { fetchSolanaLpPositions, isSolanaLpAddress } from './lp-client'
import {
  executeSolanaLpWrite,
  isLpWriteAction,
  lpWriteFailure,
} from './lp-writer'
import { quoteSwapRoute } from './route-preview'
import {
  cancelTriggerOrder,
  createTriggerOrder,
  listTriggerOrders,
} from './trigger-client'
import { fetchBalances } from './balance-client'
import { fetchJupiterCandles, supportsTimeframe } from './chart-client'
import type {
  CandleUpdate,
  Instrument,
  SwapExecution,
  SwapMevProtection,
  SwapPriorityLevel,
} from '@pairlens/market-engine/types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'
import type { JupiterToken, WalletSlot } from './types'

const MEV_LANES: ReadonlySet<string> = new Set(['off', 'reduced', 'secure'])
const PRIORITY_LEVELS: ReadonlySet<string> = new Set([
  'medium',
  'high',
  'veryHigh',
])

/**
 * The `swap` field of an order, narrowed to the shape the executor takes.
 * Unknown lanes and levels are dropped rather than passed through: the
 * executor validates numbers, but a string it has never heard of would reach
 * Jupiter's builder as a request it cannot honour.
 */
export function swapExecutionOf(raw: unknown): SwapExecution | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const out: SwapExecution = {}
  if (typeof r['mev'] === 'string' && MEV_LANES.has(r['mev'])) {
    out.mev = r['mev'] as SwapMevProtection
  }
  if (
    typeof r['priorityLevel'] === 'string' &&
    PRIORITY_LEVELS.has(r['priorityLevel'])
  ) {
    out.priorityLevel = r['priorityLevel'] as SwapPriorityLevel
  }
  if (typeof r['maxPriorityFeeLamports'] === 'number') {
    out.maxPriorityFeeLamports = r['maxPriorityFeeLamports']
  }
  if (typeof r['tipLamports'] === 'number') out.tipLamports = r['tipLamports']
  return out
}

/**
 * Token-arm identity: every discovery row carries the exact mint it
 * displayed, so selection can pin `(solana, address)` and never re-resolve
 * by symbol (see-what-you-trade).
 */
function toInstrument(t: JupiterToken): Instrument {
  return {
    id: `${t.symbol}-USDC`,
    kind: 'token',
    chain: 'solana',
    address: t.address,
    decimals: t.decimals,
    market: 'jupiter',
    symbol: `${t.symbol}/USDC`,
    name: `${t.name} / USD Coin`,
    base: t.symbol,
    quote: 'USDC',
    assetClass: 'dex',
    categories: [],
    rank: 100_000,
    featured: false,
  }
}

/**
 * Actions `trading:orders` answers on this connector.
 *
 * `place` is the default and the only one that spends anything, which is
 * exactly why the set is closed: an action string this connector does not know
 * is a caller bug, and the honest answer to a caller bug is a refusal.
 */
export const JUPITER_ORDER_ACTIONS: ReadonlySet<string> = new Set([
  'place',
  'quote',
  'list',
  'cancel',
  'lp-positions',
  'lp-collect',
  'lp-decrease',
  'lp-increase',
])

export const jupiterDexConnectorManifest: PluginManifest = {
  id: 'jupiter-dex-connector',
  name: 'Jupiter DEX Connector',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'Solana DEX aggregator: best price routing across all Solana DEXs',
  homepage: 'https://jup.ag',
  icon: '/posters/jupiter-dex-connector.png',
  metadata: {
    family: 'dex',
    assetClass: 'dex',
    walletChain: 'solana',
    dexLimitOrders: true,
    gradient: 'from-emerald-400 to-teal-500',
    abbr: 'JUP',
    logoUrl: '/posters/jupiter-dex-connector.png',
  },
  capabilities: [
    // Candles for the `jupiter` venue only, at priority 4 so it outranks
    // GeckoTerminal's wildcard 5 HERE and nowhere else. The scope is the
    // point: a Solana token charts from its mint in one request and carries
    // its bonding curve, while an Ethereum memecoin keeps resolving a pool
    // through GeckoTerminal exactly as before. A failure throws, and the
    // wildcard provider behind it is what answers.
    {
      id: 'market-data:candles',
      singleton: false,
      markets: ['jupiter'],
      priority: 4,
      streaming: true,
    },
    {
      id: 'market-data:discovery',
      singleton: false,
      markets: ['jupiter'],
      priority: 1,
      streaming: false,
    },
    {
      id: 'market-data:discovery:search',
      singleton: false,
      markets: ['jupiter'],
      priority: 1,
      streaming: false,
    },
    {
      id: 'trading:orders',
      singleton: false,
      markets: ['jupiter'],
      priority: 1,
      streaming: false,
    },
    {
      id: 'trading:balances',
      singleton: false,
      markets: ['jupiter'],
      priority: 1,
      streaming: false,
    },
  ],
  config: {
    rpcUrl: {
      type: 'string',
      label: 'Solana RPC URL',
      required: false,
      default: 'https://api.mainnet-beta.solana.com',
    },
    slippageBps: {
      type: 'number',
      label: 'Default Slippage (bps)',
      required: false,
      default: 50,
    },
  },
}

export function createJupiterDexConnectorPlugin(
  manifest: PluginManifest,
): PluginInstance {
  const walletSlots = new Map<string, WalletSlot>()

  // Default config
  let rpcUrl = 'https://api.mainnet-beta.solana.com'
  let defaultSlippageBps = 50

  function getSlot(params: PluginExecuteParams): WalletSlot | null {
    const walletId = params.params['walletId'] as string | undefined
    // Fail closed: a provided-but-unknown walletId must never fall
    // back to another slot — an order could hit the wrong account/mode.
    if (walletId) return walletSlots.get(walletId) ?? null
    const first = walletSlots.values().next()
    return first.done ? null : first.value
  }

  async function execute(params: PluginExecuteParams): Promise<unknown> {
    const { capability, params: p } = params

    if (capability === 'market-data:discovery') {
      const offset = typeof p['offset'] === 'number' ? p['offset'] : 0
      const limit = typeof p['limit'] === 'number' ? p['limit'] : 50
      const tokens = await getTopTokens(200)
      const instruments: Array<Instrument> = []
      // Generate {token}/USDC pairs for discovery (USDC is the canonical quote).
      // If the token fetch failed this list is empty and discovery returns an
      // empty page rather than throwing.
      for (const t of tokens) {
        if (t.symbol.toUpperCase() === 'USDC') continue
        instruments.push(toInstrument(t))
      }
      const page = instruments.slice(offset, offset + limit)
      return {
        items: page,
        total: instruments.length,
        hasMore: offset + limit < instruments.length,
      }
    }

    if (capability === 'market-data:discovery:search') {
      const query = String(p['q'] ?? p['query'] ?? '')
      if (!query) return { items: [], total: 0, hasMore: false }

      const tokens = await searchTokens(query, 50)
      const items = tokens.map((t) => toInstrument(t))
      return { items, total: items.length, hasMore: false }
    }

    if (capability === 'trading:orders') {
      const action = String(p['action'] ?? 'place')

      // Every action this connector serves, listed so that an unrecognised one
      // can be REFUSED. It used to fall through to order placement: a typo, a
      // renamed action, or a read a future pane invents (`gas`, `lp-positions`
      // — both real cases) arrived at the swap path with `pair`, `side` and
      // `size` defaulted, and the only thing standing between that and a market
      // buy was whether a wallet happened to be provisioned. A read must never
      // be one string away from spending money.
      if (!JUPITER_ORDER_ACTIONS.has(action)) {
        throw new Error(`jupiter-dex-connector: unknown action '${action}'`)
      }

      // Read-only, and deliberately ahead of the wallet lookup: the route pane
      // and the price-impact tiers quote sizes nobody has agreed to trade, so
      // requiring an account would gate a preview behind a key. Ends at data —
      // no `/swap` call, no transaction, no signature.
      if (action === 'quote') {
        return quoteSwapRoute({
          market: 'jupiter',
          pair: String(p['pair'] ?? ''),
          side: String(p['side'] ?? 'buy') === 'sell' ? 'sell' : 'buy',
          size: String(p['size'] ?? '0'),
        })
      }

      // Concentrated-liquidity positions for an address, from Orca and
      // Raydium. An action rather than the `trading:positions` capability for
      // the reason the EVM connectors state: every consumer of that id reads a
      // `NormalizedPosition` (entry price, leverage, liquidation), and an LP
      // position has none of those.
      //
      // The owner is a parameter and falls back to the wallet slot. Only the
      // ADDRESS is involved either way: public chain state, no key, and the
      // panes have to work while the vault is still sealed.
      if (action === 'lp-positions') {
        const requested = p['owner']
        const slot = getSlot(params)
        const owner = isSolanaLpAddress(requested)
          ? requested
          : (slot?.address ?? '')
        return fetchSolanaLpPositions({
          owner,
          rpcUrl: slot?.rpcUrl ?? rpcUrl,
          pair: typeof p['pair'] === 'string' ? p['pair'] : null,
          cap: typeof p['cap'] === 'number' ? p['cap'] : undefined,
        })
      }

      // The three signed liquidity writes. Transactions against a CLMM program,
      // not orders: none of them has a side, a pair or a price, so each is its
      // own action rather than a shape `OrderParams` would grow a branch for.
      //
      // Self-contained and placed before the swap fall-through, exactly like
      // `cancel`: the position is named by (program, position mint), and both
      // are validated inside the writer against the two pinned program ids
      // before anything reaches a key. See `lp-writer.ts` for the refusal order.
      if (isLpWriteAction(action)) {
        const lpSlot = getSlot(params)
        if (!lpSlot) {
          return lpWriteFailure(
            action,
            String(p['tokenId'] ?? ''),
            p['walletId']
              ? `Unknown wallet '${String(p['walletId'])}'`
              : 'No wallet configured',
          )
        }
        const lpKey = lpSlot.getPrivateKey
        if (!lpKey) {
          return lpWriteFailure(
            action,
            String(p['tokenId'] ?? ''),
            'Wallet key retriever not configured',
          )
        }
        return executeSolanaLpWrite({
          action,
          manager: p['manager'],
          tokenId: p['tokenId'],
          walletAddress: lpSlot.address,
          getPrivateKey: lpKey,
          rpcUrl: lpSlot.rpcUrl,
          slippageBps: p['slippageBps'],
          liquidityPct: p['liquidityPct'],
          amount0Desired: p['amount0Desired'],
          amount1Desired: p['amount1Desired'],
        })
      }

      if (action === 'list') {
        // Market swaps are atomic, but resting Trigger (limit) orders
        // persist on-chain — surface them in the orders pane.
        const slot = getSlot(params)
        if (!slot) return { open: [], history: [] }
        return listTriggerOrders(slot.address)
      }

      if (action === 'cancel') {
        const slot = getSlot(params)
        if (!slot) {
          return {
            success: false,
            error: p['walletId']
              ? `Unknown wallet '${String(p['walletId'])}'`
              : 'No wallet configured',
          }
        }
        const cancelKey = slot.getPrivateKey
        if (!cancelKey) {
          return {
            success: false,
            error: 'Wallet key retriever not configured',
          }
        }
        const orderId = String(p['orderId'] ?? '')
        if (!orderId) return { success: false, error: 'Missing orderId' }
        return cancelTriggerOrder({
          order: orderId,
          walletAddress: slot.address,
          getPrivateKey: cancelKey,
        })
      }

      // Place order (market swap or resting limit order)
      const refused = refusePaperOnLive(p['mode'], 'live')
      if (refused) return refused

      const slot = getSlot(params)
      if (!slot) {
        return {
          success: false,
          error: p['walletId']
            ? `Unknown wallet '${String(p['walletId'])}'`
            : 'No wallet configured',
        }
      }

      const pair = String(p['pair'] ?? '')
      const side = String(p['side'] ?? 'buy') as 'buy' | 'sell'
      const size = String(p['size'] ?? '0')
      const slippageBps =
        typeof p['slippageBps'] === 'number'
          ? p['slippageBps']
          : slot.slippageBps

      const getKey = slot.getPrivateKey
      if (!getKey) {
        return {
          success: false,
          error: 'Wallet key retriever not configured',
        }
      }

      if (String(p['type'] ?? 'market') === 'limit') {
        const price = String(p['price'] ?? '')
        if (!(Number(price) > 0)) {
          return { success: false, error: 'Limit orders require a price' }
        }
        return createTriggerOrder({
          pair,
          side,
          size,
          price,
          walletAddress: slot.address,
          getPrivateKey: getKey,
        })
      }

      try {
        // Resolve tokens for mint addresses + decimal scaling
        const mints = await resolvePairMints(pair)
        if (!mints) {
          return { success: false, error: `Cannot resolve pair: ${pair}` }
        }

        // Scale amount to token's smallest unit (e.g. SOL → lamports)
        const [base, quote_] = pair.split('-')
        const inputSymbol = side === 'buy' ? quote_ : base
        const inputToken = await resolveToken(inputSymbol)
        if (!inputToken) {
          return {
            success: false,
            error: `Cannot resolve token: ${inputSymbol}`,
          }
        }
        const scaledAmount = String(
          Math.round(parseFloat(size) * 10 ** inputToken.decimals),
        )

        // Get quote (getQuote validates the response against the request)
        const quote = await getQuote(pair, side, scaledAmount, slippageBps)
        if (!quote) {
          return { success: false, error: 'Failed to get Jupiter quote' }
        }

        // Execute swap. The execution options ride on the order verbatim from
        // the ticket; anything malformed is refused inside `executeSwap`
        // before a key is read, so a bad preset costs a toast and not a swap.
        return executeSwap(
          quote,
          slot.address,
          getKey,
          slot.rpcUrl,
          swapExecutionOf(p['swap']),
        )
      } catch (error) {
        // Only the questions above throw. `executeSwap` reports for itself.
        return notSent(error)
      }
    }

    if (capability === 'trading:balances') {
      const slot = getSlot(params)
      if (!slot) return []
      return fetchBalances(slot.address, slot.rpcUrl)
    }

    return null
  }

  /**
   * Candle pollers, keyed by pair and timeframe.
   *
   * Kept in a map and cleared on re-subscribe for the same key, which is the
   * leak GeckoTerminal's own poller learned to close: a chart pane that
   * re-subscribes without the previous unsubscribe landing would otherwise
   * leave a timer spending budget on a chart nobody is looking at.
   */
  const candlePollers = new Map<string, ReturnType<typeof setInterval>>()

  function subscribe(
    params: PluginExecuteParams,
    callback: (data: unknown) => void,
  ): () => void {
    const { capability, params: p, context } = params
    if (capability !== 'market-data:candles') return () => {}

    const pair = String(p['pair'] ?? context.pair ?? '')
    const timeframe = String(p['timeframe'] ?? context.timeframe ?? '')
    // Refusing here rather than answering empty is what makes the fallthrough
    // work: an unmapped timeframe or a symbol pair is GeckoTerminal's to serve,
    // and a subscription that returns nothing forever would strand the pane.
    if (!supportsTimeframe(timeframe)) return () => {}

    const key = `${pair}:${timeframe}`
    let snapshotDelivered = false
    // One request on the wire at a time. The interval is shorter than a slow
    // answer, and a second request behind the first spends a budget re-asking
    // a question already asked.
    let inFlight = false
    let active = true

    const poll = async () => {
      if (!active || inFlight) return
      inFlight = true
      try {
        if (!snapshotDelivered) {
          const candles = await fetchJupiterCandles(pair, timeframe, 500)
          if (candles.length > 0 && active) {
            snapshotDelivered = true
            callback({ type: 'snapshot', candles } satisfies CandleUpdate)
          }
          return
        }
        // Two bars: the forming one and the one that just closed, which is
        // what an incremental update has to carry so a late trade on the
        // previous bar is not lost.
        const candles = await fetchJupiterCandles(pair, timeframe, 2)
        if (candles.length > 0 && active) {
          callback({ type: 'update', candles } satisfies CandleUpdate)
        }
      } catch {
        // Transient, or the undocumented endpoint changed shape. The next tick
        // retries; publishing a no-data verdict here is what would tell the
        // pane this token does not trade.
      } finally {
        inFlight = false
      }
    }

    void poll()

    const existing = candlePollers.get(key)
    if (existing) clearInterval(existing)
    const timer = setInterval(() => void poll(), 15_000)
    candlePollers.set(key, timer)

    return () => {
      active = false
      clearInterval(timer)
      candlePollers.delete(key)
    }
  }

  return {
    manifest,
    status: 'installed',
    config: {},
    execute,
    subscribe,

    async initialize(config: Record<string, unknown>) {
      // Update config
      if (typeof config['rpcUrl'] === 'string' && config['rpcUrl'] !== rpcUrl) {
        rpcUrl = config['rpcUrl']
        // Slots carry the endpoint they were provisioned with, and re-pointing
        // them here is the whole reason the RPC can be swapped at runtime: a
        // user who enrols a Helius key mid-session must not keep sending swaps
        // through the public node until the next reload. Only the ENDPOINT is
        // re-pointed; the key accessor bound at provisioning is untouched.
        for (const slot of walletSlots.values()) slot.rpcUrl = rpcUrl
      }
      if (typeof config['slippageBps'] === 'number')
        defaultSlippageBps = config['slippageBps']
      const getKey =
        typeof config['getPrivateKey'] === 'function'
          ? (config['getPrivateKey'] as (id: string) => Promise<string | null>)
          : null

      // Wallet provisioning — create slot. The key accessor from THIS
      // initialize call is bound to THIS wallet id only; later
      // provisioning calls never re-point existing slots.
      const walletId = config['walletId'] as string | undefined
      const address = config['address'] as string | undefined
      if (walletId && address) {
        walletSlots.set(walletId, {
          walletId,
          address,
          rpcUrl,
          slippageBps: defaultSlippageBps,
          getPrivateKey: getKey ? () => getKey(walletId) : null,
        })
      }
    },

    async destroy() {
      walletSlots.clear()
      clearTokenCache()
    },
  }
}
