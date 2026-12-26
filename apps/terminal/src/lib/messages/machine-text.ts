// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether an error is a request line or a payload rather than a sentence:
 * "bybit GET https://… fetch failed", `okx {"code":"50011"}`, "Failed to
 * fetch". Nobody can act on those, so a panel says its own words instead.
 */
const MACHINE = [
  /https?:\/\//i,
  /\{\s*"/,
  /<!doctype|<html/i,
  /\b(?:GET|POST|PUT|DELETE)\b/,
  /\bfetch\b|\bNetworkError\b|\bload failed\b/i,
  /\bE(?:CONN|NOTFOUND|TIMEDOUT|AI_)\w*/,
  /^\s*(?:\w*Error:?\s*)?$/,
]

export function isMachineText(message: string): boolean {
  return MACHINE.some((pattern) => pattern.test(message))
}
