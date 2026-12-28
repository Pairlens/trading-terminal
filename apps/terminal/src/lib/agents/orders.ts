// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order an outside agent wants to place, and the person who decides.
 *
 * The agent never places one. It asks, a card says which agent wants what, and
 * the order leaves when the person holds the button. "Don't ask again" was
 * given to the assistant in here and covers nobody else, so there is no switch
 * that lets an agent trade by itself.
 *
 * A person takes longer than a program likes to wait. So the call stays open
 * for a while, and an agent whose question is still on the screen by then gets
 * its number and asks again with `check_order`.
 */
import type { ConnectedAgent } from './connected'
import type {
  AgentOrder,
  AgentOrderAsk,
  AgentOrderReport,
} from '@/stores/agent-orders-store'
import type { OrderOutcome } from '@/lib/copilot/order-actions'
import { track } from '@/lib/analytics-events'
import i18n from '@/lib/i18n'
import { refusalReason } from '@/lib/messages/refusal-reason'
import { isOpen, useAgentOrdersStore } from '@/stores/agent-orders-store'

/** Codex gives a tool sixty seconds, and it is the strictest we know. */
const WAIT_MS = 40_000
/** A price asked for this long ago is a price nobody looked at. */
const ASK_LASTS_MS = 5 * 60_000
/** Cards an agent may have on the screen. */
const MOST_OPEN = 3

const CHANNEL = 'pairlens:agent-orders'
/**
 * How orders asked in other windows stand. An agent talks to the window used
 * last, which need not be the one its card is in.
 */
const elsewhere = new Map<string, AgentOrderReport>()
const MOST_ELSEWHERE = 50

let channel: BroadcastChannel | null = null

/** Told by the host once, so a test and a browser never open a channel. */
export function shareAgentOrders(): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined
  const opened = new BroadcastChannel(CHANNEL)
  channel = opened
  opened.onmessage = (event: MessageEvent<AgentOrderReport>) => {
    elsewhere.set(event.data.id, event.data)
    const oldest = elsewhere.keys().next().value
    if (elsewhere.size > MOST_ELSEWHERE && oldest) elsewhere.delete(oldest)
  }
  return () => {
    opened.close()
    if (channel === opened) channel = null
  }
}

const find = (id: string): AgentOrder | undefined =>
  useAgentOrdersStore.getState().orders.find((order) => order.id === id)

function reportOf(order: AgentOrder): AgentOrderReport {
  const { id, agentId, kind, state, until, mode, orderId, reason } = order
  return { id, agentId, kind, state, until, mode, orderId, reason }
}

function update(id: string, patch: Partial<AgentOrder>): void {
  useAgentOrdersStore.getState().update(id, patch)
  const order = find(id)
  if (order) channel?.postMessage(reportOf(order))
}

/** How it ended. Says it once: what is over stays the way it ended. */
function end(
  id: string,
  state: 'done' | 'refused' | 'dismissed' | 'expired' | 'withdrawn',
  said: { orderId?: string; reason?: string } = {},
): void {
  const order = find(id)
  if (!order || !isOpen(order.state)) return
  update(id, {
    ...said,
    state,
    // A receipt is read, and closed by the card. The others have none.
    shown: state === 'done' || state === 'refused',
  })
  track('agent_order_decided', {
    app: order.app,
    kind: order.kind,
    outcome: state,
    mode: order.mode ?? null,
  })
}

/** Null when the agent has too many on the screen already. */
export function askForOrder(
  agent: Pick<ConnectedAgent, 'id' | 'name' | 'app'>,
  ask: AgentOrderAsk,
): AgentOrderReport | null {
  const { orders, add } = useAgentOrdersStore.getState()
  const open = orders.filter(
    (order) => order.agentId === agent.id && isOpen(order.state),
  )
  if (open.length >= MOST_OPEN) return null
  const order: AgentOrder = {
    id: crypto.randomUUID(),
    agentId: agent.id,
    agentName: agent.name,
    app: agent.app,
    kind: ask.kind,
    ask,
    state: 'waiting',
    until: Date.now() + ASK_LASTS_MS,
    shown: true,
  }
  add(order)
  channel?.postMessage(reportOf(order))
  setTimeout(() => {
    if (find(order.id)?.state === 'waiting') end(order.id, 'expired')
  }, ASK_LASTS_MS)
  return reportOf(order)
}

/** The person held the button. `send` is what the card would have done. */
export async function sendAgentOrder(
  id: string,
  mode: 'paper' | 'live' | undefined,
  send: () => Promise<OrderOutcome>,
): Promise<OrderOutcome> {
  if (find(id)?.state !== 'waiting') {
    return { success: false, error: i18n.t('agents.order.tooLate') }
  }
  update(id, { state: 'sending', ...(mode ? { mode } : {}) })
  const outcome = await send().catch((err: unknown) => ({
    success: false,
    error: err instanceof Error ? err.message : String(err),
  }))
  end(id, outcome.success ? 'done' : 'refused', {
    orderId: 'orderId' in outcome ? outcome.orderId : undefined,
    reason: outcome.error,
  })
  return outcome
}

/** One that is on its way out goes on: hiding it would hide an open order. */
function callOff(id: string, how: 'dismissed' | 'withdrawn'): void {
  if (find(id)?.state === 'waiting') end(id, how)
}

export const dismissAgentOrder = (id: string): void => callOff(id, 'dismissed')

/** Nobody waits for the answer any more. */
export const withdrawAgentOrder = (id: string): void => callOff(id, 'withdrawn')

export const closeAgentOrder = (id: string): void =>
  useAgentOrdersStore.getState().update(id, { shown: false })

/** Another agent's order is none of its business. */
export function agentOrder(
  agentId: string,
  id: string,
): AgentOrderReport | null {
  const here = find(id)
  const report = here ? reportOf(here) : elsewhere.get(id)
  return report?.agentId === agentId ? report : null
}

/** Until the person decided, for as long as an agent waits. */
export function decided(
  agentId: string,
  id: string,
  signal?: AbortSignal,
  patience = WAIT_MS,
): Promise<AgentOrderReport | null> {
  return new Promise((resolve) => {
    const over = () => {
      clearTimeout(timer)
      stop()
      signal?.removeEventListener('abort', over)
      resolve(agentOrder(agentId, id))
    }
    const timer = setTimeout(over, patience)
    const stop = useAgentOrdersStore.subscribe(() => {
      const order = find(id)
      if (order && !isOpen(order.state)) over()
    })
    signal?.addEventListener('abort', over)
    const now = agentOrder(agentId, id)
    // One in another window is read once: nothing here says when it moves.
    if (!now || !isOpen(now.state) || !find(id) || signal?.aborted) over()
  })
}

/** What an agent reads about its order. */
export function orderWords(report: AgentOrderReport): Record<string, unknown> {
  const { id, kind, state, mode, orderId, reason, until } = report
  const placing = kind === 'place'
  switch (state) {
    case 'waiting':
      return {
        status: 'waiting_for_the_user',
        requestId: id,
        openUntil: new Date(until).toISOString(),
        message: `Nothing was sent. The user has to approve this in Pairlens, by holding a button. Tell them it is on their screen, then call check_order with this requestId to read what they decided. Do not call ${placing ? 'place_order' : 'cancel_order'} again for the same thing.`,
      }
    case 'sending':
      return {
        status: 'sending',
        requestId: id,
        message:
          'The user approved it and it is on its way to the exchange. Call check_order in a few seconds.',
      }
    case 'done':
      return placing
        ? {
            status: 'placed',
            mode,
            orderId: orderId ?? null,
            message:
              mode === 'paper'
                ? 'The user approved it on a paper account. No real money moved. The exchange took the order; read get_open_orders to see whether it filled.'
                : 'The user approved it and the exchange took the order. Read get_open_orders to see whether it filled.',
          }
        : {
            status: 'cancelled',
            message: 'The user approved it and the order is cancelled.',
          }
    case 'refused':
      return {
        status: 'refused',
        mode,
        reason: reason ? refusalReason(reason) : 'No reason was given.',
        // An exchange that did not answer in time may have taken it.
        message:
          'The user approved it, and the exchange or one of their own limits refused it. When the reason is a timeout or the connection, it may have arrived all the same: read get_open_orders first. Tell the user the reason before you ask again.',
      }
    case 'dismissed':
      return {
        status: 'declined',
        message:
          'The user said no. Do not ask for the same thing again unless they tell you to.',
      }
    case 'expired':
      return {
        status: 'expired',
        message:
          'Nobody answered in five minutes, so the question was taken off the screen. Nothing was sent.',
      }
    case 'withdrawn':
      return {
        status: 'withdrawn',
        message: 'The request was called off. Nothing was sent.',
      }
  }
}
