// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One key, two connectors.
 *
 * An OKX or ByBit key works for spot and for perpetuals, so the spot connector
 * and the futures one each open an order feed with it, and the exchange tells
 * both about every order of the account. Each has to pick out its own:
 *
 * - **ByBit** calls the spot pair and the perpetual by the same id, `BTCUSDT`.
 *   ccxt reads it with the markets it has, so the spot connector took a
 *   perpetual trade for a trade in the coin itself, and the other way round:
 *   one loss, counted twice.
 * - **OKX** has different ids, and ccxt throws on one it does not know. That
 *   rejects everything waiting on the socket, the sign-in included, so one
 *   perpetual trade silenced the feed of the spot orders until a restart.
 */

/**
 * Whether a ccxt order is of one of these kinds, by the exchange's own word for
 * it. A row without that word came from a request that asked for the kind.
 */
export function ordersOfKind(
  field: string,
  ...kinds: Array<string>
): (raw: Record<string, unknown>) => boolean {
  return (raw) => {
    const info = raw['info'] as Record<string, unknown> | null | undefined
    const kind = info?.[field]
    return typeof kind !== 'string' || kind === '' || kinds.includes(kind)
  }
}

/** A class and not a type, so that the one below can override its method. */
declare class OrdersPatchable {
  markets_by_id?: Record<string, unknown>
  handleOrders(client: unknown, message: Record<string, unknown>): void
}

type OrdersPatchableCtor = new (
  config: Record<string, unknown>,
) => OrdersPatchable

/**
 * Keeps orders in instruments this instance has no market for away from ccxt:
 * those of the other connector, and dated or inverse contracts somebody trades
 * on the exchange's own site.
 */
export function patchOkxOrders(Base: OrdersPatchableCtor): OrdersPatchableCtor {
  return class PatchedOkx extends Base {
    override handleOrders(
      client: unknown,
      message: Record<string, unknown>,
    ): void {
      const rows = Array.isArray(message['data'])
        ? (message['data'] as Array<Record<string, unknown>>)
        : []
      const known = rows.filter(
        (row) => this.markets_by_id?.[String(row['instId'])] !== undefined,
      )
      if (known.length > 0) {
        super.handleOrders(client, { ...message, data: known })
      }
    }
  }
}
