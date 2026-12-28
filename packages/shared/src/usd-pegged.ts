// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** Money that is worth one US dollar, for a limit that is set in dollars. */
export const USD_PEGGED: ReadonlySet<string> = new Set([
  'USDT',
  'USDC',
  'USD',
  'DAI',
  'BUSD',
  'TUSD',
  'USDD',
  'USDP',
  'FDUSD',
  'PYUSD',
])
