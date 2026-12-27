// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { usePersistedState } from './use-persisted-state'
import type { DisplayCurrency } from '@/lib/settings/display-currencies'
import {
  DISPLAY_CURRENCIES,
  DISPLAY_CURRENCY_DEFAULT,
  DISPLAY_CURRENCY_KEY,
} from '@/lib/settings/display-currencies'

export function useDisplayCurrency() {
  const [currency, setCurrency] = usePersistedState<DisplayCurrency>(
    DISPLAY_CURRENCY_KEY,
    DISPLAY_CURRENCY_DEFAULT,
  )

  const option =
    DISPLAY_CURRENCIES.find((c) => c.code === currency) ?? DISPLAY_CURRENCIES[0]

  return { currency, setCurrency, symbol: option.symbol, option }
}
