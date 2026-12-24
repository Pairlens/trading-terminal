// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { MapPin, RotateCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { venueAccess } from '@pairlens/plugins/venue-access'

import {
  NoticePair,
  PaneNotice,
  PaneNoticeButton,
} from '@/components/panes/pane-notice'
import { useHushed } from '@/components/panes/notice-voice'
import { PaneDesktopOnly } from '@/components/layout/pane-desktop-only'
import { VenueAlternatives } from '@/components/layout/venue-alternatives'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePairDisplayLabel } from '@/hooks/use-prediction-pair'
import { useSwitchVenue } from '@/hooks/use-switch-venue'
import { MAX_CHECKED_ALTERNATIVES } from '@/hooks/use-venue-listings'
import { alternativeVenuesFor } from '@/lib/market-ref/resolve'
import { useCountrySetting } from '@/lib/region-settings'
import { useGeoRestrictionStore } from '@/stores/geo-restriction-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { usePredictionOutcome } from '@/stores/prediction-directory-store'
import { usePairAvailabilityStore } from '@/stores/pair-availability-store'
import { predictionQuestionOf } from '@/components/pair-picker/pair-picker-data'
import { isOpaqueTitle, shortenId } from '@/lib/predictions/event-labels'
import { isNftPairKey } from '@/lib/pairs'

/**
 * Graceful empty state shown when a connector carries no data for the active
 * pair — typically because the pair isn't listed on that exchange (BTC-USDT on
 * Bitvavo, which quotes in EUR). Replaces the indefinite spinner every
 * market-data pane used to sit on.
 *
 * Every pane bound to the pair shows it, so the terminal says one thing rather
 * than the chart giving up while the book keeps rendering the last venue's
 * depth. `compact` is the version for the narrow panes: same sentence, and the
 * recovery buttons only when no neighbour has them, because four copies of
 * them would be noise (`useHushed`).
 *
 * The CTA offers to switch to another connector, which is the common recovery
 * path (e.g. BTC-USDT not on Coinbase → try OKX). It used to offer four venues
 * of the right asset class and no more than that, so on anything but a major
 * the recovery was a coin flip that cost a venue switch to lose. Now every
 * candidate is asked, live, before it is offered: `VenueAlternatives` probes
 * each one for this pair and marks it. The message itself stays "no data",
 * which is still the honest reading of the venue in front of you — connectors
 * publish no authoritative instrument list, only an answer per question.
 *
 * That recovery is WRONG for a prediction outcome and is suppressed for one.
 * `BTC-USDT` is the same asset on fifteen venues; `KXBTCD-26AUG15-T53` is one
 * contract on one venue, so offering "try OKX / Binance" is not a lesser
 * suggestion, it is a nonsensical one — no other venue has ever heard of that
 * key. What replaces it is what the user can actually act on: the question
 * they picked, the venue it lives on, and a retry, since a single refused
 * request is the likeliest reason an outcome that exists reported no data.
 */
export function PaneDataUnavailable({
  pairKey,
  market,
  compact = false,
  onSelectMarket,
}: {
  pairKey: string
  market: string
  /** Leaves the venue-switch buttons to a neighbour, when there is one. */
  compact?: boolean
  /** Who takes the switch. Without one it goes to whoever owns the venue. */
  onSelectMarket?: (market: string) => void
}) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const switchVenue = useSwitchVenue()
  const hushed = useHushed(`unlisted:${market}:${pairKey}`, compact)
  const clearVerdict = usePairAvailabilityStore((s) => s.clear)
  const current = markets.find((m) => m.value === market)

  // The venue may list the pair and still not answer here. Known from the
  // venue's own rule, or found out when it refused a request.
  const country = useCountrySetting()
  const refusedHere = useGeoRestrictionStore(
    (s) => s.restriction?.market === market,
  )
  const blocked = venueAccess(market, country).kind === 'refused' || refusedHere

  // The pin, then the venue's own asset class: a shared link arrives with no
  // pin, and the venue still knows what it trades.
  const pinned = usePredictionOutcome(pairKey)
  const pairLabel = usePairDisplayLabel(pairKey)
  const isPrediction =
    pinned !== null || (current?.assetClasses.includes('prediction') ?? false)

  // An NFT collection with no candles is almost never an unlisted collection.
  // It is the OpenSea key not being configured, and "try another connector
  // that lists it" sends someone hunting for a venue when the fix is a field
  // in the Plugin Store.
  //
  // Read off the KEY, not the venue's declared classes: an NFT chain is also a
  // DEX chain, so the venue entry for 'ethereum' carries both and could never
  // separate a collection from a token.
  const isNft = isNftPairKey(pairKey)

  // Same class only, and skip venues this build cannot reach, or the recovery
  // just moves the wall: "AAPL is not on Alpaca, try Binance" was offered, and
  // it is another dead pane one click away. An outcome has no alternatives at
  // all — see the header, and `alternativeVenuesFor` says so for every
  // venue-bound class rather than only for the pinned ones.
  const alternatives =
    !hushed && !isPrediction && !isNft
      ? alternativeVenuesFor(current, markets)
          .filter((m) => venueAccess(m.value, country).kind !== 'refused')
          .slice(0, MAX_CHECKED_ALTERNATIVES)
      : []

  // A venue this build cannot reach is a platform statement, not a listing
  // one, and it has its own card. A hushed panel keeps the sentence instead:
  // a neighbour is already carrying the download CTA.
  if (isPrediction && current?.desktopOnly && !hushed) {
    return (
      <PaneDesktopOnly
        descriptionKey="layout.paneUnavailable.desktopOnlyDescription"
        logo={current.iconUrl}
        titleKey="layout.paneUnavailable.desktopOnlyTitle"
      />
    )
  }

  // What the user picked, not the routing key they never typed: a token by its
  // ticker rather than its address, an outcome by its question. The event
  // heading is the backstop for a pin made before the label rules landed, or
  // by a venue that publishes no question at all.
  const label = pinned
    ? readablePinLabel(predictionQuestionOf(pinned), pinned.eventTitle)
    : pairLabel

  if (blocked && current) {
    return (
      <PaneNotice
        art={<NoticePair>{label}</NoticePair>}
        body={t('geoRestriction.description', { exchange: current.label })}
        hushed={hushed}
        title={t('layout.venueCheck.blocked', { venue: current.label })}
      >
        {alternatives.length > 0 && (
          <VenueAlternatives
            onSelect={onSelectMarket ?? switchVenue}
            pairKey={pairKey}
            venues={alternatives}
          />
        )}
        <PaneNoticeButton
          onClick={() => useSettingsDialogStore.getState().open('region')}
          quiet={alternatives.length > 0}
        >
          <MapPin strokeWidth={2} />
          {t('geoRestriction.changeRegion')}
        </PaneNoticeButton>
      </PaneNotice>
    )
  }

  return (
    <PaneNotice
      art={<NoticePair>{label}</NoticePair>}
      body={
        isPrediction
          ? t('layout.paneUnavailable.predictionDescription')
          : isNft
            ? t('layout.paneUnavailable.nftDescription')
            : t('layout.paneUnavailable.description')
      }
      hushed={hushed}
      // Two keys rather than English's " on {venue}" tail: word order and case
      // around the venue differ per language, so the sentence has to be
      // translated whole.
      title={
        current
          ? t('layout.paneUnavailable.title', {
              pair: label,
              venue: current.label,
            })
          : t('layout.paneUnavailable.titleAnyVenue', { pair: label })
      }
    >
      {/* Retry, not "try another venue": dropping this session's verdict is
          what makes the stream probe the venue again. */}
      {isPrediction && (
        <PaneNoticeButton onClick={() => clearVerdict(market, pairKey)}>
          <RotateCw strokeWidth={2} />
          {t('layout.paneUnavailable.retry')}
        </PaneNoticeButton>
      )}

      {alternatives.length > 0 && (
        <VenueAlternatives
          onSelect={onSelectMarket ?? switchVenue}
          pairKey={pairKey}
          venues={alternatives}
        />
      )}
    </PaneNotice>
  )
}

/** Prefer the question; fall back to the event heading; shorten a bare id. */
function readablePinLabel(question: string, eventTitle?: string): string {
  if (!isOpaqueTitle(question)) return question
  return eventTitle || shortenId(question)
}
