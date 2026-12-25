// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { TFunction } from 'i18next'

/**
 * The leverage a perp order will have, for the ticket to say. Null is nobody
 * having picked one, which leaves the account's own setting in place.
 */
export function leverageLabel(
  t: TFunction,
  leverage: number | null,
  venue: string,
  leverageOnOrder = false,
): string {
  if (leverage !== null) return `${leverage}x`
  return leverageOnOrder
    ? t('terminal.trade.leverageOnOrder')
    : t('terminal.trade.leverageAsSet', { venue })
}
