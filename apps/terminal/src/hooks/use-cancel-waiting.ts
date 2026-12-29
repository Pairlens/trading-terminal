// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { On } from '@/lib/orders/waiting-orders'
import { useMarketData } from '@/lib/market-data-provider'
import { toast } from '@/lib/messages'
import { clearOrderTrouble, orderTrouble } from '@/lib/messages/order-messages'
import { justSent, waitingOrders } from '@/lib/orders/waiting-orders'
import { getOrderEvents } from '@/stores/order-events-store'

const MESSAGE = 'order-keys'

/** Cancels what waits on a pair, all at once, and says what became of it. */
export function useCancelWaiting(): (on: On) => Promise<void> {
  const { t } = useTranslation()
  const { cancelOrder } = useMarketData()
  const leaving = useRef(new Set<string>())
  /** Cancelled, though the exchange may not have told everybody yet. */
  const gone = useRef(new Set<string>())

  return async (on) => {
    const { toCancel, staying } = waitingOrders(getOrderEvents(), on)
    const stay = staying > 0 ? t('orderKeys.stopsStay') : undefined
    const errors: Array<string | undefined> = []
    let count = 0

    const cancel = async (orderId: string) => {
      if (leaving.current.has(orderId)) return
      leaving.current.add(orderId)
      try {
        const result = await cancelOrder(on.market, orderId, on.pair)
        if (result.success) {
          gone.current.add(orderId)
          count += 1
        } else errors.push(result.error)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
      } finally {
        leaving.current.delete(orderId)
      }
    }
    const waits = (orderId: string) => !gone.current.has(orderId)

    // What we know of leaves now. It does not wait to hear about the rest.
    const known = toCancel.map(({ orderId }) => orderId).filter(waits)
    if (known.length > 0) clearOrderTrouble()
    const cancelling = known.map(cancel)
    const late = ((await justSent(on, getOrderEvents)) ?? []).filter(
      (orderId) => waits(orderId) && !known.includes(orderId),
    )
    if (known.length + late.length === 0) {
      toast(t('orderKeys.noneWaiting'), { id: MESSAGE, description: stay })
      return
    }
    await Promise.all([...cancelling, ...late.map(cancel)])

    if (count > 0) {
      toast.success(t('orderKeys.cancelled', { count }), {
        id: MESSAGE,
        description: stay,
      })
    }
    if (errors.length > 0) orderTrouble(t('copilot.cancelFailed'), errors[0])
  }
}
