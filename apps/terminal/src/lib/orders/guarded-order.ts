// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The guarded order path: everything that stands between a caller and
 * `trading:orders`, for every order the terminal sends.
 *
 * Outside the market data provider so a test can send an order through the
 * same guards and read the request a connector makes of it.
 */
import type { OrderResult } from '@pairlens/market-engine/types'
import type { CallScope } from '@pairlens/plugin-system'

import type { TerminalOrder } from './terminal-order'
import type { TradeEventProps, TradeFailReason } from '@/lib/analytics-events'
import type { CachedStreams } from '@/lib/cached-prices'
import { track } from '@/lib/analytics-events'
import { cachedLastPrice, collectPricesUsd } from '@/lib/cached-prices'
import { contractSizeFor } from '@/lib/futures/contract-size'
import i18n from '@/lib/i18n'
import { sayExitsMissing, sayOnlyLookedAt } from '@/lib/messages/order-messages'
import { aboutPair } from '@/lib/pairs'
import {
  evaluatePositionSize,
  orderNotionalUsd,
  priceUsdFor,
} from '@/lib/risk/position-size'
import {
  VaultSealedError,
  isVaultSealed,
} from '@/lib/security/vault/vault-errors'
import {
  isVaultEnrolled,
  isVaultUnlocked,
} from '@/lib/security/vault/vault-session'
import {
  assertTradingReady,
  isTradingSetupRequired,
} from '@/lib/trading-readiness'
import { assertMayOrder, isVenueClosed } from '@/lib/venues/closed-here'
import { balanceScopeFor } from '@/lib/venues/credential-alias'
import { dexBalanceCredentialKey, getBalances } from '@/stores/balances-store'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'
import { cancelParams } from '@/stores/order-events-store'
import { useRiskConfigStore } from '@/stores/risk-config-store'

/** What the path needs of the plugin manager. */
type OrderRouter = {
  execute: (
    capability: 'trading:orders',
    params: Record<string, unknown>,
    scope: CallScope,
  ) => Promise<unknown>
}

// ── Trade analytics (opt-in, privacy-bounded) ──
// Orders are described by venue/side/type/mode only, never by pair, size, or
// price. See the taxonomy in lib/analytics-events.ts.

function orderAnalyticsProps(order: TerminalOrder): TradeEventProps {
  const isDex = order.walletId !== undefined
  const mev = order.swap?.mev
  return {
    venue: order.market,
    venue_kind: isDex
      ? 'dex'
      : CREDENTIAL_SCHEMAS[order.market]?.kind === 'broker'
        ? 'broker'
        : 'cex',
    side: order.side,
    order_type: order.bracket
      ? 'bracket'
      : order.trigger
        ? `trigger_${order.type}`
        : order.type,
    mode: order.mode,
    source: order.analyticsSource ?? 'trade_panel',
    ...(mev ? { mev } : {}),
  }
}

/**
 * The one function every order goes through, attended or not.
 *
 * `streams` is read at the moment of the order, for the prices already cached.
 * `lossesCounted` resolves once every trade that closed so far has reached the
 * daily loss limit.
 */
export function createGuardedOrder(
  router: OrderRouter,
  streams: () => CachedStreams,
  lossesCounted: () => Promise<void>,
): (order: TerminalOrder) => Promise<OrderResult> {
  return async (order) => {
    const analytics = orderAnalyticsProps(order)
    track('trade_submitted', analytics)
    try {
      // ── Readiness guard ──
      // First of all: a profile that has not declared a country and accepted
      // the acknowledgments sends nothing, attended or not (the bot runtime
      // and deferred orders come through here too). A reduce-only order is a
      // close, and closes are never gated: a Terms bump must not freeze anyone
      // inside a position.
      if (order.reduceOnly !== true) {
        assertTradingReady(i18n.t('tradingGate.required'))
      }

      // ── Country guard ──
      // Some venues may not be used where this person says they live. Only what
      // buys or opens is refused, for the same reason as above.
      assertMayOrder(order)

      // ── Vault guard ──
      // Before the risk guards, because this is not a policy decision — the
      // credential that signs this order is ciphertext we cannot open. It has
      // to fail loud and typed: a connector handed no credential would
      // otherwise report an authentication error from the venue, and the user
      // would go looking at their API key instead of their lock screen.
      if (isVaultEnrolled() && !isVaultUnlocked()) {
        throw new VaultSealedError(
          i18n.t('security.vault.orderBlocked', {
            defaultValue:
              'Your credential vault is locked — unlock Pairlens to place live orders.',
          }),
        )
      }

      // ── Risk guard ──
      // A loss that is still being measured comes first, or the order right
      // after it would go out before the limit had seen it. Not for a close:
      // getting out never waits.
      if (order.reduceOnly !== true) await lossesCounted()
      useRiskConfigStore.getState().catchUp()
      const riskStore = useRiskConfigStore.getState()

      if (riskStore.ordersLocked) {
        throw new Error(i18n.t('common.ordersLockedRiskLimit'))
      }
      if (riskStore.buyOrdersLocked && order.side === 'buy') {
        throw new Error(i18n.t('common.buyOrdersLockedRiskLimit'))
      }
      assertPositionSize(order, streams())

      // `analyticsSource` is client-side telemetry routing and `contractSize`
      // is the risk guard's own hint — neither is an order parameter, so
      // neither is forwarded to connector plugins.
      const { analyticsSource: _source, contractSize: _hint, ...sent } = order
      const result = (await router.execute(
        'trading:orders',
        {
          ...sent,
          // Idempotency key — generated once per logical order so a retried or
          // double-clicked submit can't execute twice at the exchange. A venue
          // that wants it shorter or with dashes has its connector rewrite it.
          clientOrderId:
            order.clientOrderId ?? crypto.randomUUID().replace(/-/g, ''),
          action: 'place',
        },
        { ...aboutPair(order.market, order.pair), mode: order.mode },
      )) as OrderResult

      // ── Post-order: increment trade count and evaluate breaches ──
      useRiskConfigStore.getState().incrementTradeCount()
      useRiskConfigStore.getState().checkAndLock()

      if (result?.success && result.without) {
        sayExitsMissing(order, result.without)
      }
      if (result?.success && result.onlyLookedAt) sayOnlyLookedAt(order.market)
      if (result?.success) track('trade_executed', analytics)
      else track('trade_failed', { ...analytics, reason: 'rejected' })
      return result
    } catch (err) {
      track('trade_failed', { ...analytics, reason: orderFailReason(err) })
      throw err
    }
  }
}

/**
 * Takes an order back where it waits, whatever is on screen. Never gated:
 * getting out always works.
 */
export async function cancelAtVenue(
  router: OrderRouter,
  { market, orderId, pair }: { market: string; orderId: string; pair: string },
): Promise<OrderResult> {
  return (await router.execute(
    'trading:orders',
    cancelParams(orderId, pair),
    aboutPair(market, pair),
  )) as OrderResult
}

/**
 * ── maxPositionSize guard (single order as a % of portfolio) ──
 *
 * Enforced here so EVERY order path — trade panel, workflow executor, DEX swap
 * — is covered; the panel's pre-check is UX only. Prices come from cached
 * ticker snapshots (no new subscriptions), and like the panel check it fails
 * open when a notional can't be priced, so missing price data never blocks a
 * legitimate order.
 */
function assertPositionSize(
  order: TerminalOrder,
  streams: CachedStreams,
): void {
  const { maxPositionSize, positionSizeAction } = useRiskConfigStore.getState()
  const applies =
    positionSizeAction === 'block_all' ||
    (positionSizeAction === 'block_buys' && order.side === 'buy')
  if (!(maxPositionSize > 0) || !applies) return

  const { market, pair } = order
  const priceUsd = collectPricesUsd(streams)
  const named = Number(order.price) > 0 ? Number(order.price) : null
  // Base units per contract, for a perp venue whose contract is not one unit
  // of the base (KuCoin's XBTUSDTM is 0.001 BTC). An order priced as if a
  // 0.001 BTC contract were a whole one overstates its notional a
  // thousandfold, which turns the position cap into a refusal of every
  // legitimate KuCoin order. The caller's hint is preferred and the terminal's
  // own lookup fills the gap.
  const contractSize = order.contractSize ?? contractSizeFor(market, pair)
  const notionalUsd = orderNotionalUsd(
    {
      pair,
      size: Number(order.size),
      quoteDenominated: order.tgtCcy === 'quote_ccy',
      price:
        order.type === 'limit' && named !== null
          ? named
          : (cachedLastPrice(streams, market, pair) ?? named),
      ...(contractSize > 0 ? { contractSize } : {}),
    },
    priceUsd,
  )
  // Venue-scoped, because a futures connector records its margin balances
  // under `${credentialId}@${venue}`. Measured against the bare id, a
  // futures-only account's portfolio reads as zero, and a zero denominator
  // disables the cap entirely — the guard fails open exactly where leverage
  // makes it matter most.
  const balanceScope =
    order.credentialId !== undefined
      ? balanceScopeFor(order.credentialId, market)
      : dexBalanceCredentialKey(order.walletId, market)
  const { exceeds, ratioPct } = evaluatePositionSize(
    notionalUsd,
    portfolioValueUsdFor(balanceScope, priceUsd),
    maxPositionSize,
  )
  if (exceeds) {
    throw new Error(
      i18n.t('common.positionSizeExceeded', {
        ratioPct: ratioPct.toFixed(1),
        maxPositionSize,
      }),
    )
  }
}

/** USD portfolio value of the balances held under one credential scope. */
function portfolioValueUsdFor(
  scope: string,
  prices: Map<string, number>,
): number {
  let total = 0
  for (const b of getBalances()) {
    if (b.credentialId !== scope) continue
    total += Number(b.total) * (priceUsdFor(b.currency, prices) ?? 0)
  }
  return total
}

export function orderFailReason(err: unknown): TradeFailReason {
  // Typed before textual: a sealed vault is its own bucket, not an `auth`
  // failure. Filing it under `auth` would read in the funnel as "the venue
  // rejected their key", which is a completely different product problem.
  if (isVaultSealed(err)) return 'vault-sealed'
  if (isTradingSetupRequired(err)) return 'setup-required'
  if (isVenueClosed(err)) return 'venue-closed'
  const message = err instanceof Error ? err.message : String(err)
  const m = message.toLowerCase()
  if (m.includes('risk limit') || m.includes('locked')) return 'guardrail'
  if (
    m.includes('credential') ||
    m.includes('api key') ||
    m.includes('auth') ||
    m.includes('signature')
  ) {
    return 'auth'
  }
  if (m.includes('network') || m.includes('timeout') || m.includes('fetch')) {
    return 'network'
  }
  return 'unknown'
}
