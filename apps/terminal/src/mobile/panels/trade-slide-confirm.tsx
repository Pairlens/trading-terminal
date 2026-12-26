// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Slide to buy on OKX": the button that spends the money.
 *
 * The desk's own `OrderButton`, sliding instead of being held. The gesture is
 * still the user's to choose: someone who asked for a single click in Settings
 * gets one here too, which is why the words come in both forms.
 */
import { memo, useCallback } from 'react'

import type { OrderButtonTone } from '@/components/terminal/order-button/order-button'
import { OrderButton } from '@/components/terminal/order-button/order-button'
import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { haptic } from '@/lib/haptics'

export type TradeSlideConfirmProps = {
  tone: OrderButtonTone
  /** "Slide to buy on OKX" */
  label: string
  /** "Buy BTC", where one press is enough. */
  pressLabel: string
  /** What is at stake, under the button. */
  hint: string
  sentLabel: string
  disabled: boolean
  holdMs: number
  /** Resolves true only when the venue took the order. */
  onConfirm: () => Promise<boolean>
  /** The finish has played. */
  onDone: () => void
}

export const TradeSlideConfirm = memo(function TradeSlideConfirm({
  disabled,
  label,
  onConfirm,
  pressLabel,
  ...props
}: TradeSlideConfirmProps) {
  const [confirmMode] = useTradeConfirmMode()

  // The finger is still down when the order leaves, so it is told there.
  const confirm = useCallback(() => {
    haptic('impact')
    return onConfirm()
  }, [onConfirm])

  return (
    <OrderButton
      {...props}
      className="pl-order"
      disabled={disabled}
      label={confirmMode === 'click' ? pressLabel : label}
      onConfirm={confirm}
      slide
    />
  )
})
