// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
const SHORT = new Set(
  'adx atr bb cci dmi ema hma kc macd mfi obv rsi sl sma tf tp vwap wma'.split(
    ' ',
  ),
)

/**
 * What to call a script's input. Its author's label when there is one, else
 * the Python name made readable: `atr_stop` is "ATR stop".
 */
export function inputLabel(input: { key: string; label?: string }): string {
  if (input.label) return input.label
  const words = input.key
    .split('_')
    .filter(Boolean)
    .map((word) => (SHORT.has(word) ? word.toUpperCase() : word))
    .join(' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}
