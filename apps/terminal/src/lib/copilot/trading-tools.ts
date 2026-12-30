// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { tool } from 'ai'
import { z } from 'zod'
import { sayWhyNot } from '@pairlens/plugins/venue-countries'
import { useLookingAtStore } from '../../stores/looking-at-store'
import { useTradeConsentStore } from '../../stores/trade-consent-store'
import { tradesFromWallet } from './order-account'
import { AUTO_APPROVAL_PAUSED } from './outside-text'
import { resolveTarget } from './tool-deps'
import type { CopilotToolDeps } from './tool-deps'
import { closedToOrder } from '@/lib/venues/closed-here'

// ---------------------------------------------------------------------------
// Phase 5 — gated execution.
//
// place_order / cancel_order NEVER execute directly. They return a structured
// proposal (status: 'awaiting_confirmation'); the panel renders a confirmation
// card and only calls the risk-guarded MarketDataProvider.placeOrder /
// cancelOrder when the user explicitly confirms. Paper is the default; live
// requires an explicit choice on the card. The AI proposes; the human commits.
//
// The user can allow orders without the tap (trade-consent-store): on paper, or
// live on one exchange, for this session, for today or for good. When that
// covers a fresh proposal, the card auto-executes it and says so. It never
// bypasses the risk guardrails; it only skips the confirm click. It is paused
// for the rest of a conversation that has read the web (outside-text.ts).
// ---------------------------------------------------------------------------

export const TRADING_TOOL_NAMES = ['place_order', 'cancel_order'] as const

/**
 * With several charts on a board, the one in use is the one the pointer was on
 * last. That is good enough for a drawing and not for an order: what is bought
 * may not depend on where somebody clicked while the model was writing.
 */
function severalOpen({
  pair,
  market,
}: {
  pair?: string
  market?: string
}): string | null {
  const charts = useLookingAtStore.getState().charts.map(({ chart }) => chart)
  const many = (key: 'pair' | 'market') =>
    new Set(charts.map((chart) => chart[key].toLowerCase())).size > 1
  if ((pair || !many('pair')) && (market || !many('market'))) return null
  const open = charts.map((chart) => `${chart.pair} on ${chart.market}`)
  return `Several charts are open (${open.join('; ')}), so the order has to say which market it is for. Give both pair and market.`
}

export function buildTradingTools(deps: CopilotToolDeps) {
  return {
    place_order: tool({
      description:
        'Prepare an order for the user to confirm, on whichever exchange or broker is active. Venues traded from a wallet (on-chain swaps, Polymarket, NFTs) are not supported: point the user to the trade ticket. This does NOT place the order — it returns a proposal that the user must explicitly approve (paper or live) in the chat. Every order is enforced against the user’s risk guardrails. Use get_risk_limits / get_portfolio first when sizing.',
      inputSchema: z.object({
        pair: z.string().optional(),
        market: z.string().optional(),
        side: z.enum(['buy', 'sell']),
        type: z.enum(['market', 'limit']).default('market'),
        size: z
          .number()
          .positive()
          .describe(
            'Order size: base asset amount (on a perpetual too: 0.05 means 0.05 BTC, never a contract count), or contract count on prediction venues',
          ),
        price: z
          .number()
          .positive()
          .optional()
          .describe(
            'Limit price in quote currency (required for limit orders). On a prediction venue this is the probability price in collateral units, 0 to 1.',
          ),
        reason: z
          .string()
          .optional()
          .describe(
            'Short rationale shown to the user on the confirmation card',
          ),
      }),
      execute: async (args) => {
        const several = severalOpen(args)
        if (several) return { status: 'invalid', error: several }
        const target = resolveTarget(deps, {
          market: args.market,
          pair: args.pair,
        })
        // Nothing named the instrument and nothing on screen claims one, so
        // this target is the resolver's own fallback. Everywhere else that
        // costs a wrong read; here it would put an order for a market nobody
        // mentioned on a confirmation card, one click from live.
        if (target.assumed) {
          return {
            status: 'invalid',
            error:
              'No pair was given and nothing on screen names one, so there is no instrument to prepare an order for. Name the pair explicitly.',
          }
        }
        const markets = deps.getMarketData()?.availableMarkets ?? []
        if (tradesFromWallet(markets, target.market)) {
          return {
            status: 'invalid',
            error: `${target.market} is traded from the user's wallet, and the assistant cannot place wallet orders. Nothing was prepared or sent. Tell the user to use the trade ticket for ${target.pair}.`,
          }
        }
        if (args.type === 'limit' && !args.price) {
          return {
            status: 'invalid',
            error: 'A limit order requires a price.',
          }
        }
        // Asked as paper: where only futures are closed, that is still open.
        const closed = closedToOrder({
          market: target.market,
          pair: target.pair,
          side: args.side,
          mode: 'paper',
        })
        if (closed) {
          return {
            status: 'invalid',
            error: `${sayWhyNot(closed)} Nothing was prepared or sent. Selling, closing and cancelling still work there.`,
          }
        }
        // Allowed beforehand? The card auto-executes fresh proposals; stale
        // or replayed ones still require a click.
        const readOutside = deps.readOutside?.() ?? true
        const { covers } = useTradeConsentStore.getState()
        const allowed = [
          covers('paper', target.market),
          covers('live', target.market),
        ]
        const [paperAuto, liveAuto] = allowed.map(
          (ok) => ok !== undefined && (!readOutside || ok.evenAfterWeb),
        )
        return {
          status: 'awaiting_confirmation',
          proposalId: crypto.randomUUID(),
          proposedAt: Date.now(),
          autoApproval: {
            paper: paperAuto,
            live: liveAuto,
          },
          readOutside,
          order: {
            market: target.market,
            pair: target.pair,
            side: args.side,
            type: args.type,
            size: args.size,
            price: args.price ?? null,
            reason: args.reason ?? null,
          },
          message:
            paperAuto || liveAuto
              ? `Order prepared. The user has standing auto-approval (paper: ${paperAuto}, live on ${target.market}: ${liveAuto}) — the card executes automatically when the user's default trading mode is covered and an account of that mode is connected; otherwise it waits for their confirmation. Verify the outcome with get_open_orders before claiming the order was placed.`
              : `Order prepared. It will NOT be placed until the user confirms it (paper or live) on the confirmation card. Tell the user to review and confirm.${allowed.some(Boolean) ? ` ${AUTO_APPROVAL_PAUSED}` : ''}`,
        }
      },
    }),

    cancel_order: tool({
      description:
        'Prepare a cancellation of an open order for the user to confirm. Does NOT cancel directly — the user must approve it. Use get_open_orders to find the order id.',
      inputSchema: z.object({
        orderId: z.string(),
        pair: z.string().optional(),
        market: z.string().optional(),
      }),
      execute: async (args) => {
        const several = severalOpen(args)
        if (several) return { status: 'invalid', error: several }
        const target = resolveTarget(deps, {
          market: args.market,
          pair: args.pair,
        })
        if (target.assumed) {
          return {
            status: 'invalid',
            error:
              'No pair was given and nothing on screen names one. Read get_open_orders and cancel by its pair.',
          }
        }
        return {
          status: 'awaiting_confirmation',
          cancel: {
            orderId: args.orderId,
            market: target.market,
            pair: target.pair,
          },
          message:
            'Cancellation prepared. It will NOT run until the user confirms on the card.',
        }
      },
    }),
  }
}
