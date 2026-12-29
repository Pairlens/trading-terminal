// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useState } from 'react'

import { OrderKeysQuestion } from './order-keys-question'
import { onOrderKey } from '@/lib/orders/order-keys'

/** Listens for the order keys. Only on a computer: a phone has none. */
export function OrderKeysHost() {
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) =>
      onOrderKey(event, () => setAsking(true))
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  if (!asking) return null
  return <OrderKeysQuestion from="key" onClose={() => setAsking(false)} />
}
