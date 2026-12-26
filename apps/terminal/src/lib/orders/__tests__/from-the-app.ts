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
import {
  checkWorkflowMarketCompat,
  findExitsWithoutLimitPrice,
} from '@pairlens/workflow-engine/market-compat'
import {
  clearRegistry,
  registerStepTypes,
} from '@pairlens/workflow-engine/step-registry'
import { READ_NOT_SENT } from '@pairlens/plugins/test-utils/order-wire'
import type { OrderResult } from '@pairlens/market-engine/types'
import type { PluginManager } from '@pairlens/plugin-system'
import type { PluginManifest } from '@pairlens/plugin-system/types'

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

const { createGuardedOrder } = await import('../guarded-order')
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
 * as placed, so a plan carries on to its next one.
 */
export function placeWith(manager: PluginManager): Place {
  return createGuardedOrder(
    {
      setContext: (context) => manager.setContext(context),
      execute: async (capability, params) => {
        const result = (await manager.execute(
          capability,
          params,
        )) as OrderResult
        return result.error?.includes(READ_NOT_SENT)
          ? { success: true, orderId: 'read' }
          : result
      },
    },
    () => new Map(),
    () => Promise.resolve(),
  )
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

/** A ready-made plan, started from the ticket. */
export async function planBuys(
  place: Place,
  { market, pair, price, manifest }: Where & { manifest: PluginManifest },
  {
    templateId,
    amount,
    ...ticket
  }: Pick<TicketExecutorOptions, 'account' | 'perp'> & {
    templateId: string
    amount: { amount: string; tgtCcy: 'base_ccy' | 'quote_ccy' }
  },
): Promise<string | undefined> {
  const template = WORKFLOW_TEMPLATES.find(({ id }) => id === templateId)!
  const workflow = {
    version: 1 as const,
    id: templateId,
    name: templateId,
    createdAt: 0,
    updatedAt: 0,
    ...workflowTemplateGraph(template),
  }
  // The ticket asks these two before it starts one.
  const info = {
    marketId: market,
    triggerOrders: manifest.metadata?.['triggerOrders'] === true,
    triggerNeedsLimitPrice:
      manifest.metadata?.['triggerNeedsLimitPrice'] === true,
  }
  const [issue] = checkWorkflowMarketCompat(workflow, info)
  if (issue) return issue.reason
  if (findExitsWithoutLimitPrice(workflow, info).length > 0) {
    return 'limit price'
  }
  const mode = 'mode' in ticket.account ? ticket.account.mode : 'live'
  const { results } = await executeWorkflow(
    workflow,
    { workflowId: 'plan', market, pair, side: 'buy', ...amount, mode },
    createTicketExecutor({
      placeOrder: place,
      latestPrice: () => price,
      triggerOrders: info.triggerOrders,
      settleMs: 0,
      ...ticket,
    }),
  )
  return results.find(({ error }) => error)?.error
}
