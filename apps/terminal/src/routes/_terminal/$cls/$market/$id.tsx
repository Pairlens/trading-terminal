// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart route: `/{class}/{venue}/{id}`.
 *
 * Three segments because each one answers a question the old `/pair/$pair`
 * could not:
 *
 * - **class** is the only thing separating spot from a perp with the same
 *   ticker on the same venue, and it lets this route branch on the page shape
 *   a prediction market will need.
 * - **venue** is the tape. Without it a shared link showed the recipient
 *   whichever venue they happened to prefer, and switching venue swapped the
 *   drawing set (keyed `market:pair`) with no history entry to undo.
 * - **id** carries its arm's own grammar: `BTC-USDT`, a contract address, a
 *   ticker, `marketId~outcome`. Symbol parsing decides nothing here.
 *
 * One dynamic route rather than five static ones. TanStack ranks static
 * segments above dynamic, so no existing route is shadowed, and an unknown
 * class is refused below rather than being allowed to render a chart of
 * nothing.
 */
import { createFileRoute } from '@tanstack/react-router'

import { desktopPage } from '@/lib/desktop-page'

/**
 * `?o=` — which answer of a prediction event the book, the tape and the ticket
 * are pointed at.
 *
 * A search param rather than a fourth path segment, because it is a selection
 * inside the instrument rather than part of its identity: the event is what is
 * watched, linked and charted, and the leg is which side of it you are looking
 * at right now. Every other class ignores it.
 *
 * `?item=` is the same idea for a collection: the one token of it whose page
 * is open. The collection stays the instrument, with its floor and its chart.
 */
export const Route = createFileRoute('/_terminal/$cls/$market/$id')({
  component: desktopPage(() =>
    import('@/components/terminal/chart-terminal-page').then((m) => ({
      default: m.ChartTerminalPage,
    })),
  ),
  validateSearch: (
    search: Record<string, unknown>,
  ): { o?: string; item?: string } => {
    const outcome = search['o']
    // The router reads `?item=8191` as a number.
    const item = String(search['item'] ?? '').trim()
    return {
      ...(typeof outcome === 'string' && outcome.trim() !== ''
        ? { o: outcome }
        : {}),
      ...(item ? { item } : {}),
    }
  },
})
