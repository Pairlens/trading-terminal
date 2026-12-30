// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The app, as far as an order is concerned: a profile that may trade, the
 * guarded order path over a real plugin manager, and the two things that place
 * orders on their own. The exit tests start every order from here.
 */
import { afterAll } from 'bun:test'
import { getCoreStepTypes } from '@pairlens/workflow-engine/core-steps'
import { executeWorkflow } from '@pairlens/workflow-engine/executor'
import { checkWorkflowMarketCompat } from '@pairlens/workflow-engine/market-compat'
import {
  clearRegistry,
  registerStepTypes,
} from '@pairlens/workflow-engine/step-registry'
import { openCountryFor } from '@pairlens/plugins/test-utils/open-country'
import { READ_NOT_SENT } from '@pairlens/plugins/test-utils/order-wire'
import type { OrderResult } from '@pairlens/market-engine/types'
import type { PluginManager } from '@pairlens/plugin-system'
import type { PluginManifest } from '@pairlens/plugin-system/types'
import type { WorkflowDSL } from '@pairlens/workflow-engine/types'

import type { TerminalOrder } from '../terminal-order'
import type { TicketExecutorOptions } from '@/lib/workflows/ticket-executor'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

/**
 * The window of the desktop app, because some exchanges only trade there. Every
 * test file asks for its own: it is taken away again when the file is done.
 *
 * Only the connectors are to believe it. The app decides once, on its first
 * import, whether it is the desktop app, for every test file in the run, and
 * the others stand in for the browser. So it gets to decide before.
 */
installBrowserGlobals()
await import('@/lib/platform')

export function openAWindow() {
  installBrowserGlobals()
  const { window } = globalThis
  Object.assign(window, { __TAURI_INTERNALS__: {} })
  afterAll(() => {
    Reflect.deleteProperty(window, '__TAURI_INTERNALS__')
  })
}
openAWindow()

const { cancelAtVenue, createGuardedOrder } = await import('../guarded-order')
const { swapOrder } = await import('../terminal-order')
const { executeBotOrder } = await import('@/lib/bots/bot-executor')
const { setBotOrderSource } = await import('@/lib/bots/bot-order-source')
const { createTicketExecutor } = await import('@/lib/workflows/ticket-executor')
const { WORKFLOW_TEMPLATES, workflowTemplateGraph } =
  await import('@/components/workflows/workflow-templates')
const { COUNTRY_KEY } = await import('@/lib/region-settings')
const { LEGAL_ACK_KEY, LEGAL_VERSION } = await import('@/lib/onboarding-state')
const { __resetVaultSessionForTests: forgetTheVault } =
  await import('@/lib/security/vault/vault-session')

export type Mode = 'paper' | 'live'

export const account = (mode: Mode) => ({ id: `${mode}-account`, mode })

/** "Before you trade" is done, and plans know their steps. */
export function openTheApp() {
  localStorage.setItem(COUNTRY_KEY, 'ES')
  localStorage.setItem(
    LEGAL_ACK_KEY,
    JSON.stringify({ version: LEGAL_VERSION, at: '2026-12-25T00:00:00.000Z' }),
  )
  // Another test file may have left it locked, and a locked vault sends nothing.
  forgetTheVault()
  clearRegistry()
  registerStepTypes(getCoreStepTypes())
}

export const closeTheApp = () => clearRegistry()

export type Place = (order: TerminalOrder) => Promise<OrderResult>

/**
 * The app's own order path. An order that got as far as the network comes back
 * as placed, so a plan carries on to its next one. Whoever sends it lives where
 * that venue takes orders: `closed-here.test.ts` is about the others.
 */
export function placeWith(manager: PluginManager): Place {
  const place = createGuardedOrder(
    {
      execute: async (capability, params, scope) => {
        const result = (await manager.execute(
          capability,
          params,
          scope,
        )) as OrderResult
        return result.error?.includes(READ_NOT_SENT)
          ? { success: true, orderId: 'read' }
          : result
      },
    },
    () => new Map(),
    () => Promise.resolve(),
  )
  return (order) => {
    localStorage.setItem(COUNTRY_KEY, openCountryFor(order.market))
    return place(order)
  }
}

/**
 * The app's own way to take an order back, right after an order for a token on
 * a chain. For a while that one left its kind of market behind, and every
 * exchange was invisible to the next request.
 */
export async function cancelAfterASwap(
  manager: PluginManager,
  order: { market: string; pair: string; orderId: string },
): Promise<string | undefined> {
  const swap = swapOrder({
    market: 'jupiter',
    pair: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN-USDC',
    side: 'buy',
    type: 'market',
    amount: '1',
    amountIn: 'quote',
    slippageBps: 50,
    walletId: 'wallet',
  })
  // Whether it went anywhere does not matter here.
  await placeWith(manager)(swap).catch(() => {})
  const error = refusal(await cancelAtVenue(manager, order))
  return error?.includes(READ_NOT_SENT) ? undefined : error
}

export const refusal = ({ success, error }: OrderResult) =>
  success ? undefined : (error ?? 'refused without a reason')

type Where = { market: string; pair: string; price: number }

/** A bot that trades for real. On paper it fills its own orders. */
export async function botBuys(
  place: Place,
  { market, pair, price }: Where,
  quantity: number,
  credentialId: string,
): Promise<string | undefined> {
  setBotOrderSource({
    placeOrder: place,
    fetchHistory: async () => [],
    getLastPrice: () => price,
  })
  const result = await executeBotOrder({
    botId: 'bot',
    mode: 'live',
    market,
    pair,
    intent: { side: 'buy', reason: 'entry' } as never,
    quantity,
    referencePrice: price,
    spec: { fee: 0, slippage: 0 },
    credentialId,
  })
  setBotOrderSource(null)
  return result.ok ? undefined : result.error
}

/** One of the plans that come with the app. */
export const readyPlan = (id: string): WorkflowDSL => ({
  version: 1,
  id,
  name: id,
  createdAt: 0,
  updatedAt: 0,
  ...workflowTemplateGraph(WORKFLOW_TEMPLATES.find((one) => one.id === id)!),
})

/** A plan, started from the ticket. */
export async function planBuys(
  place: Place,
  { market, pair, price, manifest }: Where & { manifest: PluginManifest },
  {
    workflow,
    amount,
    ...ticket
  }: Pick<TicketExecutorOptions, 'account' | 'perp'> & {
    workflow: WorkflowDSL
    amount: { amount: string; tgtCcy: 'base_ccy' | 'quote_ccy' }
  },
): Promise<string | undefined> {
  // The ticket asks this before it starts one.
  const { metadata } = manifest
  const triggerOrders = metadata?.['triggerOrders'] === true
  const [issue] = checkWorkflowMarketCompat(workflow, {
    marketId: market,
    triggerOrders,
  })
  if (issue) return issue.reason
  const mode = 'mode' in ticket.account ? ticket.account.mode : 'live'
  const { results } = await executeWorkflow(
    workflow,
    { workflowId: 'plan', market, pair, side: 'buy', ...amount, mode },
    createTicketExecutor({
      placeOrder: place,
      latestPrice: () => price,
      triggerOrders,
      needsLimit: metadata?.['triggerNeedsLimitPrice'] as boolean | 'buy',
      brackets: metadata?.['brackets'] === true,
      settleMs: 0,
      ...ticket,
    }),
  )
  return results.find(({ error }) => error)?.error
}
