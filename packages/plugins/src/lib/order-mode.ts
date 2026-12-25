// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { OrderResult } from '@pairlens/market-engine'

/**
 * Refuse an order the user was told is paper when the account behind it would
 * trade real money.
 *
 * A connector signs with the account's own mode, never with the mode on the
 * order: the endpoint and the key belong together. That alone turns a paper
 * order into a real one, silently, whenever the two disagree. So the last stop
 * before signing compares them. A wallet has no demo environment, so it is
 * always `live`.
 *
 * Only this direction is refused. A live order on a paper account moves no
 * money, and an order that names no mode takes the account's.
 */
export function refusePaperOnLive(
  asked: unknown,
  account: 'paper' | 'live',
): OrderResult | null {
  if (asked !== 'paper' || account !== 'live') return null
  return {
    success: false,
    error:
      'This is a paper order, but the connected account trades live. Nothing was sent.',
  }
}
