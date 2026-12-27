// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

import { beat } from '@pairlens/market-engine/beat'

/** Which way the last change went; null once the flash has faded. */
export type TickDirection = 'up' | 'down' | null

/**
 * Long enough to catch the eye, short enough that a fast tape does not
 * strobe. Pairs with the `.tick-up` / `.tick-down` background flash in
 * `packages/ui/src/styles.css`, which fades over the same window.
 */
const FLASH_MS = 700

/**
 * Flags a price change for a moment so a row can flash it.
 *
 * Works off the value alone, not off a stream, so it serves both kinds of
 * price a pane can have: a per-trade ticker subscription, and a bulk snapshot
 * that refreshes on an interval. In the second case the flash marks the
 * refresh rather than a trade — still the honest signal, since that is when
 * the number on screen actually changed.
 */
export function usePriceTick(price: number | null | undefined): TickDirection {
  const [seen, setSeen] = useState<{
    price: number | null
    direction: TickDirection
  }>({ price: price ?? null, direction: null })

  // Told in the render that brings the price, not in an effect after it: a
  // second render for every tick of every row is half of what a list costs.
  // The first price a row ever sees is not a change: flashing it would make
  // every scroll look like a market-wide move.
  if (price != null && !Object.is(price, seen.price)) {
    setSeen({
      price,
      direction: seen.price == null ? null : price > seen.price ? 'up' : 'down',
    })
  }

  // Ends on the beat, so that the rows that moved together also go quiet
  // together, in the render that brings the next prices.
  useEffect(() => {
    if (seen.direction === null) return
    return beat.at(performance.now() + FLASH_MS, () =>
      setSeen((now) => ({ ...now, direction: null })),
    )
  }, [seen])

  return seen.direction
}
