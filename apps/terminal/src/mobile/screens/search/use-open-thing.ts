// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What pressing a place, a venue or an indicator does, and the words that say
 * so before it is pressed.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { useMobileActions, useMobileFocus } from '../../mobile-focus-context'
import { flyToChip } from './fly-to-chip'
import type { IndicatorInstanceInput } from '@pairlens/fast-financial-charts'
import type { MobileOverlay } from '../../mobile-focus-context'
import type { PickerMotion } from '../../primitives/picker-sheet'
import type { SearchThing } from './search-things'
import type { MarketOption } from '@/hooks/use-available-markets'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useChartService } from '@/hooks/use-chart-service'
import { track } from '@/lib/analytics-events'
import { hasMatchingIndicator } from '@/lib/assistant-core/client-tools'
import { haptic } from '@/lib/haptics'
import { resolveIndicatorRequest } from '@/lib/indicators/resolve-indicator-request'
import {
  crossClassVenuesFor,
  venueClassOf,
  venuesForClass,
} from '@/lib/market-ref/resolve'

type VenueReach = 'here' | 'switch' | 'other-class' | 'desktop' | 'its-markets'

export function useOpenThing(motion: PickerMotion, search: MobileOverlay) {
  const { t } = useTranslation()
  const { focusedClass, focusedInstrument, focusedVenue } = useMobileFocus()
  const { pushOverlay, setActiveTab, setFocusedPair, setFocusedVenue } =
    useMobileActions()
  const { markets } = useAvailableMarkets()
  const chart = useChartService()
  const { close, handOver, isClosing } = motion

  const other = useMemo(
    () =>
      crossClassVenuesFor(
        { cls: focusedClass, id: focusedInstrument },
        markets,
      ),
    [focusedClass, focusedInstrument, markets],
  )
  const reach = useCallback(
    (venue: MarketOption): VenueReach => {
      if (venue.value === focusedVenue) return 'here'
      if (venue.desktopOnly) return 'desktop'
      if (venuesForClass(focusedClass, focusedVenue, markets).includes(venue)) {
        return 'switch'
      }
      return other?.options.includes(venue) ? 'other-class' : 'its-markets'
    },
    [focusedClass, focusedVenue, markets, other],
  )

  /** The end of its row, when there is something the row has not said. */
  const endOf = useCallback(
    ({ does }: SearchThing): string | undefined => {
      if ('indicator' in does) return t('search.addIndicator')
      if (!('venue' in does)) return undefined
      switch (reach(does.venue)) {
        case 'here':
          return t('search.youAreHere')
        case 'desktop':
          return t('search.desktopApp')
        case 'switch':
        case 'other-class':
          return t('search.switchMarket')
        case 'its-markets':
          return undefined
      }
    },
    [reach, t],
  )

  /** The sentence under its name on the big card. */
  const lineOf = useCallback(
    ({ does, hint }: SearchThing): string => {
      if ('indicator' in does) return t('search.do.addToChart')
      if (!('venue' in does)) return hint
      switch (reach(does.venue)) {
        case 'here':
          return t('search.tradingHere')
        case 'desktop':
          return t('search.browserCannotReach', { name: does.venue.label })
        case 'switch':
        case 'other-class':
          return t('search.switchMarket')
        case 'its-markets':
          return hint
      }
    },
    [reach, t],
  )

  const open = useCallback(
    (thing: SearchThing, from: HTMLElement) => {
      if (isClosing()) return
      haptic('selection')
      const { does } = thing
      /** A screen grows out of the picture that was pressed. */
      const grow = (overlay: MobileOverlay) => {
        const picture =
          from.dataset.glideBig === undefined
            ? from.querySelector<HTMLElement>('[data-glide-face] > *')
            : null
        handOver(picture ?? from)
        pushOverlay(overlay, search)
      }

      if ('place' in does) {
        const { to } = does.place
        if ('overlay' in to) {
          grow(to.overlay)
          return
        }
        setActiveTab(to.tab)
        close('down')
        return
      }

      if ('indicator' in does) {
        const wanted = resolveIndicatorRequest(does.indicator)
        // Adding what is already drawn would only stack a second copy.
        if (chart && !hasMatchingIndicator(chart, wanted)) {
          chart.addIndicator(wanted as IndicatorInstanceInput)
        }
        setActiveTab('chart')
        close('down')
        return
      }

      const { venue } = does
      switch (reach(venue)) {
        case 'here':
          close('down')
          return
        case 'desktop':
          grow({ kind: 'settings', section: 'desktop' })
          return
        case 'its-markets': {
          const cls = venueClassOf(venue)
          grow(
            cls === 'prediction'
              ? { kind: 'events' }
              : { kind: 'markets', cls },
          )
          return
        }
        case 'other-class':
        case 'switch':
          if (other?.options.includes(venue)) {
            track('venue_class_switched', {
              venue: venue.value,
              asset_class: other.cls,
              outcome: 'moved',
              source: 'mobile-pair-picker',
            })
            setFocusedPair(other.id, other.cls)
          }
          setFocusedVenue(venue.value)
          flyToChip(from, 'var(--cream)', 'venue')
          close('down')
      }
    },
    [
      chart,
      close,
      handOver,
      isClosing,
      other,
      pushOverlay,
      reach,
      search,
      setActiveTab,
      setFocusedPair,
      setFocusedVenue,
    ],
  )

  return { endOf, lineOf, open }
}
