// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { ResetInterval } from '@/stores/risk-config-store'
import { INTERVAL_MS } from '@/stores/risk-config-store'

/** How long until the limits start counting from zero again: "7h 40m". */
export function windowLeft(windowStart: number, interval: ResetInterval) {
  const total = INTERVAL_MS[interval] ?? INTERVAL_MS.daily
  const left = Math.max(0, total - (Date.now() - windowStart))
  const hours = Math.floor(left / 3_600_000)
  const minutes = Math.floor((left % 3_600_000) / 60_000)
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`
}
