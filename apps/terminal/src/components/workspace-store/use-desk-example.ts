// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the panels of a desk are looked at with: what a copy of it opens on, on
 * an exchange that answers here. A desk for predictions opens on nothing,
 * because a contract ends, so it gets the event most people trade right now.
 */
import { useMemo } from 'react'

import type { Place } from '@/lib/workspace-store/desk-picture'
import type { TerminalLayout } from '@/lib/layout/types'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { usePairlens } from '@/lib/pairlens-provider'
import { useCountrySetting } from '@/lib/region-settings'
import {
  answers,
  busiestOf,
  pictureOf,
  reachable,
  shareElsewhere,
  startOf,
} from '@/lib/workspace-store/desk-picture'
import { useCredentialsStore } from '@/stores/credentials-store'

export type DeskExample = {
  layout: TerminalLayout
  place: Place | null
  /** A question with its answers, for a desk about predictions. */
  event: Place | null
}

/** Null until it is known what to show. */
export function useDeskExample(
  template: WorkspaceTemplate,
): DeskExample | null {
  const { pluginsReady } = usePairlens()
  const { markets } = useAvailableMarkets()
  const country = useCountrySetting()
  const credentials = useCredentialsStore((s) => s.credentials)

  const asksForEvent =
    template.facets.assetClasses[0] === 'predictions' &&
    template.variables.some((variable) => variable.type === 'pair') &&
    !startOf(template.variables)
  const venues = usePredictionVenues()
  const events = usePredictionEvents({
    venues: useMemo(() => (asksForEvent ? venues : []), [asksForEvent, venues]),
    query: '',
    category: null,
  })
  const busiest = useMemo(
    () => (asksForEvent ? busiestOf(events.data ?? []) : null),
    [asksForEvent, events.data],
  )
  // By name: the list is asked for again, and is mostly the same question.
  const { pairKey: eventKey, market: eventVenue } = busiest ?? {}

  const waiting = !pluginsReady || (asksForEvent && events.isLoading)
  return useMemo(() => {
    if (waiting) return null
    const open = markets.filter((market) =>
      answers(market, country, (id) =>
        credentials.some((credential) => credential.market === id),
      ),
    )
    const reach = (place: Place) => reachable(place, open)
    const start = startOf(template.variables)
    return {
      layout: pictureOf(
        template.layout,
        template.variables,
        reach,
        start && shareElsewhere(start, open),
      ),
      // Where nobody answers it is still what the desk is about: the company
      // behind a stock is there without a broker.
      place: start && (reach(start) ?? start),
      event:
        eventKey && eventVenue
          ? { pairKey: eventKey, market: eventVenue }
          : null,
    }
  }, [waiting, markets, country, credentials, template, eventKey, eventVenue])
}
