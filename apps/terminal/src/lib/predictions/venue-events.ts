// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type {
  PredictionEventSummary,
  PredictionEventsResponse,
} from '@pairlens/shared/instrument-types'

/**
 * The events in a venue's answer, each one once.
 *
 * Every list of events is drawn with the event's id as its key. React loses
 * track of a card whose key it has seen twice: the copy stays on screen for as
 * long as the list does, whatever is picked after it. Kalshi's board held seven
 * copies, and every category picked left a few more cards behind until there
 * was little else to see. Any connector can answer like that, so it is settled
 * here for all of them.
 */
export function eventsIn(
  response: PredictionEventsResponse | null | undefined,
): Array<PredictionEventSummary> {
  if (!Array.isArray(response?.events)) return []
  const byId = new Map<string, PredictionEventSummary>()
  for (const event of response.events) {
    if (!byId.has(event.id)) byId.set(event.id, event)
  }
  return [...byId.values()]
}
