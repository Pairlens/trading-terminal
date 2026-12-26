// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a bot would have done over candles that already closed.
 *
 * The Strategy Tester answers "is this strategy any good". This answers the
 * question asked while a bot is being written: "what would THIS deployment
 * have done", with its own size and its own guards. So it does not go through
 * `runBacktest`, which knows neither. It walks the bars the way `bot-runtime`
 * does, calling the very same engine functions in the very same order: exits
 * the risk settings ask for, then the strategy's target, then the size, then
 * the guards, and a fill at the next bar's open.
 *
 * Pure, so dragging a guard can replay it on every step.
 */
import { decideTransition } from '@pairlens/bot-engine/decide'
import { applyFill, checkGuards } from '@pairlens/bot-engine/guards'
import { evaluateRisk, updateExtreme } from '@pairlens/bot-engine/risk'
import { resolveQuantity } from '@pairlens/bot-engine/sizing'
import { realizedPnl, simulatePaperFill } from './bot-executor'

import type {
  BotGuardConfig,
  BotGuardState,
  BotPosition,
  BotSide,
  BotSizing,
  GuardVerdict,
} from '@pairlens/bot-engine/types'
import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { CustomIndicatorStrategySpec } from '@pairlens/shared/plugin-types'

/** How many closed candles a rehearsal covers. */
export const REHEARSAL_BARS = 300

export type GuardCode = Extract<GuardVerdict, { allowed: false }>['code']

export type RehearsalTrade = {
  side: BotSide
  /** Bars, counted in the array that was handed in. */
  from: number
  /** The last bar for a trade still open. */
  to: number
  entry: number
  /** The last close for a trade still open. */
  exit: number
  quantity: number
  /** Net of fees. Marked to the last close while it is open. */
  pnl: number
  open: boolean
}

export type Rehearsal = {
  /** Closed ones first to last, then the open one if there is one. */
  trades: Array<RehearsalTrade>
  /** Trades the guards kept from happening. */
  prevented: Array<RehearsalTrade>
  /** The guard that stopped the bot for good, and when. */
  halt: { at: number; code: GuardCode } | null
  /** Closed trades only. */
  net: number
  /** `net` as a share of the starting capital. */
  netShare: number
  won: number
  lost: number
}

type Run = {
  trades: Array<RehearsalTrade>
  halt: { at: number; code: GuardCode } | null
}

const DAY_MS = 24 * 60 * 60 * 1000

function walk(
  bars: Array<ChartBar>,
  targets: ArrayLike<number>,
  start: number,
  spec: CustomIndicatorStrategySpec,
  sizing: BotSizing,
  guards: BotGuardConfig,
): Run {
  const trades: Array<RehearsalTrade> = []
  const last = bars.length - 1
  let position = null as BotPosition | null
  let entryFee = 0
  let from = 0
  let realized = 0
  let day = -1
  let state: BotGuardState = {
    realizedToday: 0,
    dayStartEquity: 0,
    tradesToday: 0,
    consecutiveLosses: 0,
    lastLossBarIndex: null,
  }

  const close = (held: BotPosition, price: number, fee: number, at: number) => {
    const pnl = realizedPnl({
      direction: held.side === 'long' ? 1 : -1,
      entryPrice: held.entryPrice,
      exitPrice: price,
      quantity: held.quantity,
      entryFee,
      exitFee: fee,
    })
    realized += pnl
    state = applyFill(state, { realizedPnl: pnl, barIndex: at })
    trades.push({
      side: held.side,
      from,
      to: at,
      entry: held.entryPrice,
      exit: price,
      quantity: held.quantity,
      pnl,
      open: false,
    })
    position = null
    entryFee = 0
  }

  for (let i = start; i <= last; i += 1) {
    const bar = bars[i]
    const today = Math.floor(bar.ts / DAY_MS)
    if (today !== day) {
      day = today
      state = {
        ...state,
        realizedToday: 0,
        tradesToday: 0,
        dayStartEquity: 0,
      }
    }
    const equity = Math.max(spec.initialCapital + realized, 0)
    if (state.dayStartEquity <= 0) state = { ...state, dayStartEquity: equity }

    let held: BotPosition | null = position
    if (held) {
      held = { ...held, barsHeld: held.barsHeld + 1 }
      const exit = spec.risk ? evaluateRisk(held, bar, spec.risk) : null
      if (exit) {
        const side = held.side === 'long' ? 'sell' : 'buy'
        const fill = simulatePaperFill(exit.price, side, held.quantity, spec)
        close(held, fill.price, fill.fee, i)
        continue
      }
      held = { ...held, extremePrice: updateExtreme(held, bar) }
      position = held
    }

    // The order goes out once this bar has closed and fills at the next open.
    // There is no next open after the last bar.
    if (i === last) break
    const intent = decideTransition({
      position: held,
      target: targets[i] ?? 0,
      allowShort: spec.allowShort,
      barIndex: i,
    })
    if (!intent) continue
    const price = bars[i + 1].open

    let quantity = 0
    let blocked = false
    if (intent.kind !== 'exit') {
      const sized = resolveQuantity(sizing, equity, price)
      if ('reason' in sized) continue
      quantity = sized.quantity
      const verdict = checkGuards(state, guards, {
        intendedNotional: quantity * price,
        barIndex: i,
        equity,
      })
      if (!verdict.allowed) {
        // A halted bot stops where it stands: whatever it holds stays open.
        if (verdict.halts) {
          markOpen(trades, position, from, entryFee, bars)
          return { trades, halt: { at: i, code: verdict.code } }
        }
        blocked = true
      }
    }

    // A flip that is not allowed in still gets out of what it holds.
    const opens = intent.targetSide !== null && quantity > 0 && !blocked
    if (!opens && !held) continue
    const total = (held ? held.quantity : 0) + (opens ? quantity : 0)
    const fill = simulatePaperFill(price, intent.side, total, spec)
    const rate = total > 0 ? fill.fee / total : 0
    if (held) close(held, fill.price, rate * held.quantity, i + 1)
    if (opens && intent.targetSide) {
      entryFee = rate * quantity
      from = i + 1
      position = {
        side: intent.targetSide,
        quantity,
        entryPrice: fill.price,
        entryTs: bars[i + 1].ts,
        barsHeld: 0,
        extremePrice: fill.price,
      }
    }
  }

  markOpen(trades, position, from, entryFee, bars)
  return { trades, halt: null }
}

/** A position nobody closed, at what it is worth now. */
function markOpen(
  trades: Array<RehearsalTrade>,
  position: BotPosition | null,
  from: number,
  entryFee: number,
  bars: Array<ChartBar>,
): void {
  if (!position) return
  const mark = bars[bars.length - 1].close
  trades.push({
    side: position.side,
    from,
    to: bars.length - 1,
    entry: position.entryPrice,
    exit: mark,
    quantity: position.quantity,
    pnl:
      (position.side === 'long' ? 1 : -1) *
        (mark - position.entryPrice) *
        position.quantity -
      entryFee,
    open: true,
  })
}

export function rehearse(input: {
  /** Closed candles, oldest first. */
  bars: Array<ChartBar>
  /** What the strategy wants to hold after each of them: 1, -1 or 0. */
  targets: ArrayLike<number>
  /** The first bar it may act on. What comes before is only for the averages. */
  start: number
  spec: CustomIndicatorStrategySpec
  sizing: BotSizing
  guards: BotGuardConfig
}): Rehearsal {
  const { bars, targets, start, spec, sizing, guards } = input
  if (bars.length === 0) {
    return {
      trades: [],
      prevented: [],
      halt: null,
      net: 0,
      netShare: 0,
      won: 0,
      lost: 0,
    }
  }
  const run = walk(bars, targets, start, spec, sizing, guards)
  const guarded = Object.values(guards).some((limit) => limit !== undefined)
  // The same bot with nothing to hold it back, to show what was prevented.
  const free = guarded ? walk(bars, targets, start, spec, sizing, {}) : run
  const happened = new Set(run.trades.map((trade) => trade.from))
  const closed = run.trades.filter((trade) => !trade.open)
  const net = closed.reduce((sum, trade) => sum + trade.pnl, 0)
  return {
    trades: run.trades,
    prevented: free.trades.filter((trade) => !happened.has(trade.from)),
    halt: run.halt,
    net,
    netShare: spec.initialCapital > 0 ? net / spec.initialCapital : 0,
    won: closed.filter((trade) => trade.pnl > 0).length,
    lost: closed.filter((trade) => trade.pnl < 0).length,
  }
}
