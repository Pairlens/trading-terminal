// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An order an outside agent wants to place, and the person who decides.
 *
 * The agent asks, a card says which agent wants what, and the order leaves when
 * the person holds the button. On that card, or in Settings, they can also say
 * that this agent need not ask: for this session, for today or for good, on
 * paper or on one exchange (`lib/orders/standing-ok.ts`). Only a person can say
 * so. No tool gives an agent that, and what the assistant in here was allowed
 * covers nobody else.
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
import type { Lasts, OrderMode } from '@/lib/orders/standing-ok'
import { track } from '@/lib/analytics-events'
import i18n from '@/lib/i18n'
import { refusalReason } from '@/lib/messages/refusal-reason'
import { standingOk } from '@/lib/orders/standing-ok'
import { isOpen, useAgentOrdersStore } from '@/stores/agent-orders-store'
import { getOrderEvents } from '@/stores/order-events-store'

/** Codex gives a tool sixty seconds, and it is the strictest we know. */
const WAIT_MS = 40_000
/** A price asked for this long ago is a price nobody looked at. */
const ASK_LASTS_MS = 5 * 60_000
/** Orders an agent may have open: cards on the screen, or on their way out. */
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
  const { id, agentId, kind, state, until, mode, allowed, orderId, reason } =
    order
  return { id, agentId, kind, state, until, mode, allowed, orderId, reason }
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
    // A receipt is read, and closed by the card. The others have none, and one
    // that nobody was asked about is told as a message.
    shown: !order.allowed && (state === 'done' || state === 'refused'),
  })
  track('agent_order_decided', {
    app: order.app,
    kind: order.kind,
    outcome: state,
    mode: order.mode ?? null,
    allowed: order.allowed ?? null,
  })
}

/**
 * What lets this agent do it without a tap, or nothing. An order has to say
 * which account it is for: with one allowed and one not, a guess would be the
 * terminal's. Taking an order back counts like the order did.
 */
export function allowedAlone(
  { alone }: Pick<ConnectedAgent, 'alone'>,
  ask: AgentOrderAsk,
): { mode: OrderMode; lasts: Lasts } | null {
  const mode =
    ask.kind === 'place'
      ? ask.account
      : getOrderEvents().find(({ orderId }) => orderId === ask.cancel.orderId)
          ?.mode
  if (!mode) return null
  const { market } = ask.kind === 'place' ? ask.order : ask.cancel
  const ok = standingOk(alone, mode, market)
  return ok ? { mode, lasts: ok.lasts } : null
}

type Asking = Pick<ConnectedAgent, 'id' | 'name' | 'app'>

/**
 * A question for the person, or with `allowed` one they have answered already.
 * Null when the agent has too many open.
 */
export function askForOrder(
  agent: Asking,
  ask: AgentOrderAsk,
  allowed?: Lasts,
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
    allowed,
    shown: !allowed,
  }
  add(order)
  channel?.postMessage(reportOf(order))
  setTimeout(() => {
    if (find(order.id)?.state === 'waiting') end(order.id, 'expired')
  }, ASK_LASTS_MS)
  return reportOf(order)
}

/** The person held the button, or need not. `send` is what a card would do. */
export async function sendAgentOrder(
  id: string,
  mode: OrderMode | undefined,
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
  const { id, kind, state, mode, allowed, orderId, reason, until } = report
  const placing = kind === 'place'
  const who = allowed
    ? 'It went without a tap, as the user allowed.'
    : 'The user approved it.'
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
        message: `${who} It is on its way to the exchange. Call check_order in a few seconds.`,
      }
    case 'done':
      return placing
        ? {
            status: 'placed',
            mode,
            orderId: orderId ?? null,
            message: `${who} The exchange took the order${mode === 'paper' ? ', on a paper account: no real money moved' : ''}. Read get_open_orders to see whether it filled.`,
          }
        : { status: 'cancelled', message: `${who} The order is cancelled.` }
    case 'refused':
      return {
        status: 'refused',
        mode,
        reason: reason ? refusalReason(reason) : 'No reason was given.',
        // An exchange that did not answer in time may have taken it.
        message: `${who} The exchange or one of their own limits refused it. When the reason is a timeout or the connection, it may have arrived all the same: read get_open_orders first. Tell the user the reason before you try again.`,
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
