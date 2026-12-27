// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Average-cost position ledger ──
//
// Spot exchanges do not report realized PnL (a futures concept), so to enforce
// a daily-loss limit we derive it ourselves from order fills using the
// average-cost method. The ledger is SESSION-SCOPED: it starts empty and only
// realizes PnL for round-trips it actually observed. A window that opens later
// takes over what the others have seen, see `shared-ledger.ts`. A sell against a position
// with no known cost basis (e.g. coins bought before this session) realizes
// nothing rather than fabricating profit against a zero cost basis.

export type OrderSide = 'buy' | 'sell'

type Position = { qty: number; avgCost: number }

/** What closing a position made or lost, and what the closed part had cost. */
export type Closed = { realized: number; cost: number }

const NOTHING: Closed = { realized: 0, cost: 0 }

/** Everything a ledger has seen, as it goes from one window to another. */
export type LedgerNotes = {
  /** When the one that saw the most began to look. */
  since: number
  positions: Array<[pair: string, position: Position]>
  seenFill: Array<[orderId: string, filled: number]>
}

export class PositionLedger {
  private since: number
  private positions: Map<string, Position>
  // Cumulative filled qty already accounted per order, so repeated order
  // updates (which carry CUMULATIVE fill size) only count the new increment.
  private seenFill: Map<string, number>

  constructor(notes?: LedgerNotes) {
    this.since = notes?.since ?? Date.now()
    this.positions = new Map(notes?.positions)
    this.seenFill = new Map(notes?.seenFill)
  }

  notes(): LedgerNotes {
    return {
      since: this.since,
      positions: [...this.positions],
      seenFill: [...this.seenFill],
    }
  }

  /**
   * Account for an order update carrying a cumulative fill size. `pair` is
   * the position it belongs to: the same pair in two accounts is two.
   * Returns the realized PnL from the newly-filled increment:
   *   - buys always return 0 (they build cost basis, not PnL)
   *   - sells return (fillPrice - avgCost) * soldQty for the known position
   *   - sells beyond / without a known basis return 0
   * Fees are not subtracted — this is a guardrail estimate, not accounting.
   */
  applyFill(
    orderId: string,
    pair: string,
    side: OrderSide,
    cumulativeFillSize: number,
    avgPrice: number,
  ): Closed {
    if (!(cumulativeFillSize > 0) || !(avgPrice > 0)) return NOTHING

    const prevFill = this.seenFill.get(orderId) ?? 0
    const increment = cumulativeFillSize - prevFill
    if (increment <= 0) return NOTHING // no new fill, or an out-of-order update
    this.seenFill.set(orderId, cumulativeFillSize)

    const pos = this.positions.get(pair) ?? { qty: 0, avgCost: 0 }

    if (side === 'buy') {
      const newQty = pos.qty + increment
      pos.avgCost =
        newQty > 0 ? (pos.qty * pos.avgCost + increment * avgPrice) / newQty : 0
      pos.qty = newQty
      this.positions.set(pair, pos)
      return NOTHING
    }

    // sell — realize PnL only against quantity we have a cost basis for
    if (pos.qty <= 0) return NOTHING
    const soldQty = Math.min(increment, pos.qty)
    const cost = pos.avgCost * soldQty
    const realized = (avgPrice - pos.avgCost) * soldQty
    pos.qty -= soldQty
    if (pos.qty <= 1e-12) {
      pos.qty = 0
      pos.avgCost = 0
    }
    this.positions.set(pair, pos)
    return { realized, cost }
  }

  /** Current tracked position for a pair (for inspection/tests). */
  position(pair: string): Readonly<Position> {
    return this.positions.get(pair) ?? { qty: 0, avgCost: 0 }
  }
}
