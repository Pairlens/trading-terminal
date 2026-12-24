// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Fear and Greed index as the two panels that show it read it.
 *
 * The word comes from the index itself, not from bands of our own: two panels
 * on one board must never disagree about whether 45 is fear.
 */
import type { FearGreedResponse } from '@pairlens/shared/instrument-types'

export type FearGreedDay = {
  value: number
  classification: string
  /** Start of the day, epoch milliseconds. */
  at: number
}

/** How many days the panel draws. */
export const FEAR_GREED_DAYS = 90

/** "Extreme Fear" to the catalog's key for it. */
export function classificationKey(classification: string): string {
  const slug = classification
    .trim()
    .split(/\s+/)
    .map((word, i) =>
      i === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join('')
  return `fearGreed.classification.${slug}`
}

/** The answer as days, oldest first, today last. */
export function fearGreedDays(
  data: FearGreedResponse | undefined,
): Array<FearGreedDay> {
  if (!data?.latest) return []
  const points = data.historical?.length ? data.historical : [data.latest]
  const days = points
    .map((point) => ({
      value: point.value,
      classification: point.valueClassification,
      at: toMillis(point.timestamp),
    }))
    .filter((day) => Number.isFinite(day.at) && Number.isFinite(day.value))
  days.sort((a, b) => a.at - b.at)
  return days.slice(-FEAR_GREED_DAYS)
}

/** The provider writes seconds as a string; the App Server may pass an ISO date. */
function toMillis(timestamp: string): number {
  const seconds = Number(timestamp)
  return Number.isFinite(seconds) ? seconds * 1000 : Date.parse(timestamp)
}
