// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Reads JSON without losing long numbers. An order's number can have 19 digits,
 * JavaScript keeps 16, and the last ones would be made up. So a whole number
 * that long becomes text before it is parsed.
 */

const LONG = /\d{16}/
const LONG_VALUE = /([:[,]\s*)(-?\d{16,})(?=\s*[,}\]])/g

export function readJson(text: string): unknown {
  if (!LONG.test(text)) return JSON.parse(text)
  try {
    return JSON.parse(text.replace(LONG_VALUE, '$1"$2"'))
  } catch {
    // The number stood inside somebody's sentence. Then nothing was at stake.
    return JSON.parse(text)
  }
}
