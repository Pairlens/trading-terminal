// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Workflow DSL ──────────────────────────────────────────────────────

export type WorkflowDSL = {
  version: 1
  id: string
  name: string
  description?: string
  steps: Array<WorkflowStepDSL>
  edges: Array<WorkflowEdgeDSL>
  createdAt: number
  updatedAt: number
}

export type WorkflowStepDSL = {
  id: string
  type: string
  position: { x: number; y: number }
  data: Record<string, unknown>
}

export type WorkflowEdgeDSL = {
  id: string
  source: string
  sourceHandle?: string
  target: string
}

// ── Step Data Shapes ─────────────────────────────────────────────────

export type TriggerStepData = {
  // Receives side, amount, pair, market from trade panel submission.
  // No user-configurable fields — it's the entry point.
}

export type MarketOrderStepData = {
  side: 'buy' | 'sell' | 'inherit' | 'opposite'
  sizeMode: 'absolute' | 'percent'
  size: number
}

export type LimitOrderStepData = {
  side: 'buy' | 'sell' | 'inherit' | 'opposite'
  sizeMode: 'absolute' | 'percent'
  size: number
  priceMode: 'absolute' | 'offset-percent' | 'offset-absolute'
  priceValue: number
}

export type TakeProfitStepData = {
  triggerMode: 'percent' | 'absolute'
  triggerValue: number
  sizePercent: number
  orderType: 'market' | 'limit'
  limitPrice?: number
}

export type StopLossStepData = {
  triggerMode: 'percent' | 'absolute'
  triggerValue: number
  sizePercent: number
  orderType: 'market' | 'limit'
  limitPrice?: number
}

export type WaitStepData = {
  duration: number
  unit: 'seconds' | 'minutes' | 'hours'
}

export type ConditionStepData = {
  conditionType: 'price-above' | 'price-below' | 'percent-change'
  /**
   * price-above / price-below: the price level to compare against.
   * percent-change: signed % move from the entry price (trigger or parent
   * fill) — +5 passes when price is up ≥5%, -3 passes when down ≥3%.
   */
  value: number
}

export type SplitStepData = {
  branches: number
}

// ── Execution Types ──────────────────────────────────────────────────

export type OrderSide = 'buy' | 'sell'

export type ConditionalOrderParams = {
  market: string
  pair: string
  side: OrderSide
  size: string
  triggerPrice: string
  triggerType: 'tp' | 'sl'
  orderType: 'market' | 'limit'
  limitPrice?: string
  reduceOnly?: boolean
}

export type OrderResult = {
  success: boolean
  orderId?: string
  fillPrice?: number
  fillSize?: string
  error?: string
}

/**
 * `reduceOnly` marks an order that closes: every take profit and stop loss,
 * and an order against the one that opened. Spot has no such thing. On a venue
 * with positions it must reach the exchange, because the exit left behind by
 * the one that filled would open the opposite position instead.
 */
export type OrderExecutor = {
  placeMarketOrder: (params: {
    market: string
    pair: string
    side: OrderSide
    size: string
    tgtCcy?: 'base_ccy' | 'quote_ccy'
    reduceOnly?: boolean
  }) => Promise<OrderResult>
  placeLimitOrder: (params: {
    market: string
    pair: string
    side: OrderSide
    size: string
    price: string
    reduceOnly?: boolean
  }) => Promise<OrderResult>
  placeConditionalOrder: (
    params: ConditionalOrderParams,
  ) => Promise<OrderResult>
  /**
   * All the exits of one trade at once, for a venue that sets the coins aside
   * for the first of them and would refuse the next. `bought` is how many
   * coins they close between them. Answers one result per exit, in the order
   * they came. Left out, each goes on its own to `placeConditionalOrder`.
   */
  placeExits?: (
    exits: Array<ConditionalOrderParams>,
    bought: string,
  ) => Promise<Array<OrderResult>>
  getCurrentPrice: (market: string, pair: string) => Promise<number>
}

export type WorkflowExecutionContext = {
  workflowId: string
  market: string
  pair: string
  side: OrderSide
  amount: string
  tgtCcy: 'base_ccy' | 'quote_ccy'
  mode: 'paper' | 'live'
}

export type StepExecutionResult = {
  stepId: string
  stepType: string
  stepLabel: string
  status: 'executed' | 'skipped' | 'failed'
  orderId?: string
  fillPrice?: number
  fillSize?: string
  error?: string
  /**
   * What an order that opens hands to the steps after it: a stop loss at 100%
   * closes what was sent, not what was typed in the ticket, and measures from
   * the price at that moment, which after a wait is not the one the run
   * started at.
   */
  opened?: {
    side: OrderSide
    size: string
    tgtCcy: 'base_ccy' | 'quote_ccy'
    price: number
  }
}

export type WorkflowExecutionResult = {
  workflowId: string
  workflowName: string
  status: 'completed' | 'partial' | 'failed' | 'cancelled'
  results: Array<StepExecutionResult>
}
