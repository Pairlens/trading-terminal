// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react'

import type { OrderTicket } from '@/lib/orders/order-keys'
import {
  addOrderTicket,
  hasTheKeys,
  orderKeys,
  watchKeyOwner,
} from '@/lib/orders/order-keys'

export function useOrderKeysOn(): boolean {
  return useSyncExternalStore(orderKeys.subscribe, orderKeys.get, () => false)
}

/**
 * Lets the order keys reach this ticket. Answers whether they do right now:
 * the keys are on, and of several tickets this is the one they go to.
 */
export function useOrderTicket(
  ticket: OrderTicket,
  { off = false }: { off?: boolean } = {},
): boolean {
  // The ticket rebuilds its handlers on every keystroke in the amount.
  const latest = useRef(ticket)
  useEffect(() => {
    latest.current = ticket
  })
  const entry = useMemo<OrderTicket>(
    () => ({
      root: () => latest.current.root(),
      ready: () => latest.current.ready(),
      send: (side) => latest.current.send(side),
      cancelWaiting: () => latest.current.cancelWaiting(),
      pickAmount: (place) => latest.current.pickAmount(place),
    }),
    [],
  )
  useEffect(() => (off ? undefined : addOrderTicket(entry)), [entry, off])
  const mine = useSyncExternalStore(
    watchKeyOwner,
    () => hasTheKeys(entry),
    () => false,
  )
  return useOrderKeysOn() && mine
}
