// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What stands where the chart would be when there is none: the pair is not
 * listed here, the venue wants a key first, or no browser may read it.
 *
 * Each says what happened in one large sentence and has its way out right
 * under it, in reach of a thumb. The words are the desktop's own, and the one
 * that asks for a key looks like the same question on the Trade tab.
 */
import { memo, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyRound } from 'lucide-react'

import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { PRESS } from '../primitives/press'
import type { ReactNode } from 'react'
import type { MarketOption } from '@/hooks/use-available-markets'
import { NoticeTiles } from '@/components/panes/pane-notice'
import { venueTile } from '@/components/terminal/trade-connect-gate'
import { VaultUnlockDialog } from '@/components/security/vault-unlock-dialog'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePairDisplayLabel } from '@/hooks/use-prediction-pair'
import { useVenueListings } from '@/hooks/use-venue-listings'
import { useVenueQuotes } from '@/hooks/use-venue-quotes'
import { track } from '@/lib/analytics-events'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { fitTitle } from '@/lib/fit-title'
import { formatBookPrice } from '@/lib/format-price'
import { alternativeVenuesFor } from '@/lib/market-ref/resolve'
import { usePairAvailabilityStore } from '@/stores/pair-availability-store'

function ChartNotice({
  title,
  body,
  market,
  children,
}: {
  title: string
  body: string
  /** The venue that wants its key: the two are drawn side by side. */
  market?: string
  children: ReactNode
}) {
  return (
    <div className="pl-chart-notice" role="status">
      {market ? (
        <div className="pl-connect-tiles">
          <NoticeTiles
            a={venueTile(market)}
            b={{ fill: 'bg-(--section-accounts)', icon: KeyRound }}
          />
        </div>
      ) : null}
      <h2
        style={{
          fontSize: fitTitle(title, { size: 44, width: 350, height: 130 }),
        }}
      >
        {title}
      </h2>
      <p>{body}</p>
      {children}
    </div>
  )
}

function NoticeAction({
  quiet = false,
  onPress,
  children,
}: {
  quiet?: boolean
  onPress: () => void
  children: ReactNode
}) {
  return (
    <button
      className="pl-notice-action pl-press"
      data-quiet={quiet ? '' : undefined}
      onClick={onPress}
      type="button"
      {...PRESS}
    >
      {children}
    </button>
  )
}

/** The venue answered, and it has nothing for this pair. */
export const ChartUnavailable = memo(function ChartUnavailable({
  onSwitchVenue,
  venueBound,
  venueLabel,
}: {
  onSwitchVenue: () => void
  /** The market names its own venue, so there is nowhere else to try. */
  venueBound: boolean
  venueLabel: string
}) {
  const { t } = useTranslation()
  const { focusedClass, focusedPair, focusedVenue } = useMobileFocus()
  const pair = usePairDisplayLabel(focusedPair)
  const clearVerdict = usePairAvailabilityStore((s) => s.clear)

  return (
    <ChartNotice
      body={
        focusedClass === 'prediction'
          ? t('layout.paneUnavailable.predictionDescription')
          : venueBound
            ? t('terminal.venueBound', { venue: venueLabel })
            : t('layout.paneUnavailable.description')
      }
      title={t('layout.paneUnavailable.title', { pair, venue: venueLabel })}
    >
      {/* Dropping this session's verdict is what makes the stream ask the
          venue again. */}
      <NoticeAction onPress={() => clearVerdict(focusedVenue, focusedPair)}>
        {t('layout.paneUnavailable.retry')}
      </NoticeAction>
      {venueBound ? null : (
        <NoticeAction onPress={onSwitchVenue} quiet>
          {t('mobile.shell.switchVenue')}
        </NoticeAction>
      )}
    </ChartNotice>
  )
})

/** The venue has no public prices, and there is no usable key for it. */
export const ChartCredentialsRequired = memo(function ChartCredentialsRequired({
  state,
  venueLabel,
}: {
  state: 'sealed' | 'missing'
  venueLabel: string
}) {
  const { t } = useTranslation()
  const { pushOverlay } = useMobileActions()
  const { focusedVenue } = useMobileFocus()
  const [unlockOpen, setUnlockOpen] = useState(false)

  return state === 'sealed' ? (
    <ChartNotice
      body={t('layout.paneCredentials.sealedDescription', {
        venue: venueLabel,
      })}
      market={focusedVenue}
      title={t('layout.paneCredentials.sealedTitle', { venue: venueLabel })}
    >
      <NoticeAction onPress={() => setUnlockOpen(true)}>
        {t('security.vault.sealedBannerAction')}
      </NoticeAction>
      <VaultUnlockDialog onOpenChange={setUnlockOpen} open={unlockOpen} />
    </ChartNotice>
  ) : (
    <ChartNotice
      body={t('layout.paneCredentials.missingDescription', {
        venue: venueLabel,
      })}
      market={focusedVenue}
      title={t('layout.paneCredentials.missingTitle', { venue: venueLabel })}
    >
      <NoticeAction
        onPress={() => pushOverlay({ kind: 'connect', market: focusedVenue })}
      >
        <KeyRound aria-hidden />
        {t('layout.paneCredentials.connectAction', { venue: venueLabel })}
      </NoticeAction>
    </ChartNotice>
  )
})

/** Six fit without scrolling on a tall phone. */
const MAX_VENUES = 6

/**
 * No browser may read this venue, and a phone is a browser. It takes the
 * place of the price as well: there is none, and there will not be one here.
 */
export const DesktopVenueWall = memo(function DesktopVenueWall({
  venueBound,
  venueLabel,
}: {
  venueBound: boolean
  venueLabel: string
}) {
  const { t } = useTranslation()
  const { focusedPair, focusedVenue } = useMobileFocus()
  const { pushOverlay } = useMobileActions()
  const { markets } = useAvailableMarkets()
  const { name } = useInstrumentName(focusedPair, focusedVenue)
  const venues = useMemo(
    () =>
      venueBound
        ? []
        : alternativeVenuesFor(
            markets.find((m) => m.value === focusedVenue),
            markets,
          ),
    [focusedVenue, markets, venueBound],
  )
  const title = t('desktopCta.wall.title', { venue: venueLabel })

  return (
    <section className="pl-venue-wall">
      <h2
        style={{
          fontSize: fitTitle(title, { size: 58, width: 346, height: 210 }),
        }}
      >
        {title}
      </h2>
      <p>
        {t('mobile.venueWall.body')}{' '}
        <button
          className="pl-press-text"
          onClick={() => pushOverlay({ kind: 'settings', section: 'desktop' })}
          type="button"
          {...PRESS}
        >
          {t('mobile.venueWall.more')}
        </button>
      </p>
      {venues.length > 0 ? (
        <VenueTiles name={name} pair={focusedPair} venues={venues} />
      ) : null}
    </section>
  )
})

function VenueTiles({
  name,
  pair,
  venues,
}: {
  name: string
  pair: string
  venues: ReadonlyArray<MarketOption>
}) {
  const { t } = useTranslation()
  const { focusedClass } = useMobileFocus()
  const { setFocusedVenue } = useMobileActions()
  const statuses = useVenueListings(pair, venues)
  const offered = venues
    .filter((venue) => {
      const status = statuses[venue.value]
      return status !== 'unlisted' && status !== 'blocked'
    })
    .slice(0, MAX_VENUES)
  const quotes = useVenueQuotes({ markets: offered, pairKey: pair })

  if (offered.length === 0) return null
  return (
    <>
      <h3>{t('mobile.venueWall.keepWatching', { name })}</h3>
      <div className="pl-venue-tiles">
        {offered.map((venue, i) => {
          const last = quotes.find((q) => q.market === venue.value)?.last
          return (
            <button
              className={
                i === 0
                  ? `pl-press ${assetClassVisual(focusedClass).fill}`
                  : 'pl-press'
              }
              key={venue.value}
              onClick={() => {
                track('venue_alternative_taken', {
                  status:
                    statuses[venue.value] === 'listed' ? 'listed' : 'unknown',
                  venue: venue.value,
                })
                setFocusedVenue(venue.value)
              }}
              type="button"
              {...PRESS}
            >
              {venue.iconUrl ? <img alt="" src={venue.iconUrl} /> : null}
              <span>{venue.label}</span>
              <b>{last == null ? '--' : formatBookPrice(last)}</b>
            </button>
          )
        })}
      </div>
    </>
  )
}
