// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Polymarket positions, read from Data API v2.
 *
 * Polymarket retired Data API v1 on 2026-11-02 and `/positions` now answers
 * 410. ccxt's `fetchPositions` still calls it (4.5.97 and 4.5.98 as of
 * 2026-12-23), even though its own redemption code already reads
 * `/v2/positions`. So the class is patched on load, in two places:
 *
 * - **The request** goes to the v2 route, and each row is handed back under
 *   the v1 field names ccxt's parser reads. This half stops being used by
 *   itself once ccxt calls the new route.
 * - **The parsed row** takes its question, outcome and end date from the row.
 *   ccxt names a position out of its outcome cache alone, which is empty on
 *   the instance that reads an account after a restart, so a holding would be
 *   named by its 77-digit token id.
 *
 * Open orders and balances are unaffected: both read the CLOB's signed routes,
 * not the Data API.
 */

/**
 * Rows asked for, the venue's own order being most valuable first.
 *
 * A losing contract stays in the wallet at a value of zero, so an account with
 * some history holds far more dead rows than live ones, and they sort last. A
 * page therefore only drops a live position past the 500th.
 */
const POSITIONS_PAGE_SIZE = 500

type PositionRow = Record<string, unknown>

/**
 * Ambient class so the subclass below can `override` a method (same shape as
 * `UpbitPatchable` in the spot bridge). Type position only.
 */
declare class PositionsPatchable {
  dataPublicGetPositions(params?: Record<string, unknown>): Promise<unknown>
  dataPublicGetV2Positions(params?: Record<string, unknown>): Promise<unknown>
  parsePredictionPosition(position: PositionRow, market?: unknown): PositionRow
  slugToOutcomeSymbol(
    eventSlug: string | undefined,
    marketSlug: string,
    outcome: string,
  ): string
}

type PositionsPatchableCtor = new (
  config: Record<string, unknown>,
) => PositionsPatchable

/** A v2 row that also answers to the v1 field names ccxt reads. */
function withV1Names(row: PositionRow): PositionRow {
  return {
    ...row,
    asset: row['token_id'],
    size: row['current_size'],
    avgPrice: row['avg_price'],
    currentPrice: row['current_price'],
    realizedPnl: row['realized_pnl'],
  }
}

/**
 * The end of the day a market is due, in epoch ms.
 *
 * The row carries a date and no time. Midnight at the start of that day would
 * read as already closed all through the day the market is decided.
 */
function endOfDayMs(date: unknown): number | undefined {
  const ms = Date.parse(`${String(date)}T23:59:59Z`)
  return Number.isNaN(ms) ? undefined : ms
}

export function patchPolymarketPositions<TCtor>(Base: TCtor): TCtor {
  const Patchable = Base as unknown as PositionsPatchableCtor

  return class PolymarketWithPositions extends Patchable {
    override async dataPublicGetPositions(
      params: Record<string, unknown> = {},
    ): Promise<unknown> {
      const response = await this.dataPublicGetV2Positions({
        // Everything still held, settled markets included.
        status: 'OPEN',
        limit: POSITIONS_PAGE_SIZE,
        ...params,
      })
      const rows = (response as { data?: Array<PositionRow> | null }).data ?? []
      return { data: rows.map(withV1Names) }
    }

    override parsePredictionPosition(
      row: PositionRow,
      market?: unknown,
    ): PositionRow {
      const parsed = super.parsePredictionPosition(row, market)
      const { slug, outcome, event_slug: eventSlug } = row
      if (typeof slug !== 'string' || !slug) return parsed
      if (typeof outcome !== 'string' || !outcome) return parsed

      const settled = row['redeemable'] === true
      return {
        ...parsed,
        // Built from the slugs even when ccxt knows the outcome: resolving a
        // token id on its own yields a handle without the event in it, which
        // is not the key the events browser and the chart use.
        outcome: this.slugToOutcomeSymbol(
          typeof eventSlug === 'string' ? eventSlug : undefined,
          slug,
          outcome,
        ),
        outcomeId: row['token_id'],
        label: outcome,
        market: row['title'],
        end: endOfDayMs(row['end_date']),
        ...(settled ? { resolved: true, payout: row['current_value'] } : {}),
      }
    }
  } as unknown as TCtor
}
