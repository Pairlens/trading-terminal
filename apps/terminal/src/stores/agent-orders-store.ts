// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What an outside agent wants to do: an order, or taking one back. Most wait
 * for the user, and some go because the user allowed it. Memory only. A question that outlived the window it was asked in would
 * come back as an order nobody is waiting for.
 */
import { create } from 'zustand'

import type { AgentApp } from '@/lib/agents/connected'
import type {
  AssistantCancel,
  AssistantOrder,
} from '@/lib/copilot/order-actions'
import type { Lasts, OrderMode } from '@/lib/orders/standing-ok'

export type AgentOrderAsk =
  | {
      kind: 'place'
      order: AssistantOrder
      /** The account it said the order is for. */
      account?: OrderMode
    }
  | { kind: 'cancel'; cancel: AssistantCancel }

/** `waiting` and `sending` are open. The rest is how it ended. */
export type AgentOrderState =
  | 'waiting'
  | 'sending'
  | 'done'
  | 'refused'
  | 'dismissed'
  | 'expired'
  | 'withdrawn'

/** How it stands, without what was ordered. */
export type AgentOrderReport = {
  id: string
  agentId: string
  kind: 'place' | 'cancel'
  state: AgentOrderState
  until: number
  mode?: OrderMode
  /** It went without a tap, because the user had allowed that for so long. */
  allowed?: Lasts
  orderId?: string
  reason?: string
}

export type AgentOrder = AgentOrderReport & {
  agentName: string
  app: AgentApp
  ask: AgentOrderAsk
  /** False once there is nothing left to look at. */
  shown: boolean
}

type AgentOrdersStore = {
  /** Oldest first, which is the order they are answered in. */
  orders: Array<AgentOrder>
  add: (order: AgentOrder) => void
  update: (id: string, patch: Partial<AgentOrder>) => void
}

/** How many that are over are kept for `check_order`. */
const KEEP = 50

export const isOpen = (state: AgentOrderState): boolean =>
  state === 'waiting' || state === 'sending'

/** One that was refused stays to be read, but not in front of one that waits. */
export function nextUp(shown: Array<AgentOrder>): AgentOrder | undefined {
  return (
    shown.find(({ state }) => isOpen(state) || state === 'done') ?? shown.at(0)
  )
}

export const useAgentOrdersStore = create<AgentOrdersStore>((set) => ({
  orders: [],
  add: (order) =>
    set(({ orders }) => {
      const over = orders.filter((it) => !it.shown && !isOpen(it.state))
      const dropped = new Set(over.slice(0, Math.max(0, over.length - KEEP)))
      return { orders: [...orders.filter((it) => !dropped.has(it)), order] }
    }),
  update: (id, patch) =>
    set(({ orders }) => ({
      orders: orders.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    })),
}))
