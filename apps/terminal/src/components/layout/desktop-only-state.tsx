// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Shown when the selected venue cannot be reached from a browser build.
 *
 * Coinbase, Gate, KuCoin and MEXC serve their public REST without an
 * `Access-Control-Allow-Origin` header and stream no candle history, so a
 * browser tab has no way in — KuCoin cannot even open a socket, since its WS
 * URL comes from a REST POST that is itself blocked. Desktop fetches from Rust
 * and is unaffected, which is why this is a platform statement and not a
 * "no data for this pair" one (that is `PaneDataUnavailable`).
 *
 * It replaces the WHOLE workspace rather than sitting in the chart alone: the
 * chart is not the only pane bound to the venue, and the others have no
 * equivalent branch — they would simply hold their last values and look live.
 * One honest wall beats six panes quietly going stale. See `LayoutShell`.
 *
 * Every browser-capable venue OF THE SAME ASSET CLASS is offered, not a
 * sample: the list IS the recovery, and picking for the user only hides the
 * one they wanted. Other classes are not a narrower recovery, they are the
 * same wall with a different name on it.
 *
 * When the caller names the pair, each of those venues is asked live whether it
 * carries it (`VenueAlternatives`), so the way out of one wall can't be a click
 * into the next one.
 */
import { useState } from 'react'
import { Globe, Monitor } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import type { MarketOption } from '@/hooks/use-available-markets'
import type { VenueListingStatus } from '@/hooks/use-venue-listings'
import type { VenueQuote } from '@/hooks/use-venue-quotes'
import { MiniPriceChart } from '@/components/discovery/mini-price-chart'
import { DesktopDownloadDialog } from '@/components/feedback/desktop-download-dialog'
import { OS_ICON } from '@/components/feedback/os-icons'
import { VenueStatusMark } from '@/components/layout/venue-alternatives'
import { PaneNoticeButton } from '@/components/panes/pane-notice'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useVenueListings } from '@/hooks/use-venue-listings'
import { useVenueQuotes } from '@/hooks/use-venue-quotes'
import { track } from '@/lib/analytics-events'
import { detectOs } from '@/lib/desktop-download'
import { formatPrice } from '@/lib/format-price'
import { alternativeVenuesFor } from '@/lib/market-ref/resolve'

/** Rows the list has room for. */
const MAX_VENUES = 6

export function DesktopOnlyState({
  market,
  pairKey,
  onSelectMarket,
}: {
  market: string
  /**
   * The pair on screen, when the caller knows it. With it the alternatives are
   * checked against each venue before they are offered; without it they are
   * listed as they always were, since there is no question to ask.
   */
  pairKey?: string
  onSelectMarket: (market: string) => void
}) {
  const { t } = useTranslation()
  const [downloadOpen, setDownloadOpen] = useState(false)
  const { markets } = useAvailableMarkets()

  const current = markets.find((m) => m.value === market)
  // Offer only venues that actually work here AND serve the same asset class,
  // or the CTA moves the wall instead of removing it: Kalshi behind the
  // browser wall used to offer OKX, whose answer to an event contract id is
  // the same blank screen. A venue-bound class gets no list at all, which
  // leaves the download as the one real way through.
  const alternatives = alternativeVenuesFor(current, markets)

  // The machine's own platform mark, the same three the install page uses —
  // it says WHICH build is one click away, which a generic monitor cannot.
  const os = detectOs()
  const OsIcon = os ? OS_ICON[os] : null

  return (
    <div className="desktop-wall">
      <section className="desktop-wall-say">
        <div aria-hidden className="desktop-wall-art">
          {current?.iconUrl ? (
            <img alt="" src={current.iconUrl} />
          ) : (
            <span className="desktop-wall-mark">
              <Monitor strokeWidth={1.75} />
            </span>
          )}
          <span className="desktop-wall-gap">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="desktop-wall-tab">
            <b>
              <i />
              <i />
              <i />
            </b>
            <Globe strokeWidth={1.75} />
          </span>
        </div>
        <h1>
          {t('desktopCta.wall.title', { venue: current?.label ?? market })}
        </h1>
        <p>{t('desktopCta.wall.description')}</p>
        <div className="mt-6">
          <PaneNoticeButton onClick={() => setDownloadOpen(true)}>
            {OsIcon ? <OsIcon /> : <Monitor strokeWidth={2} />}
            {t('nav.getDesktopApp')}
          </PaneNoticeButton>
        </div>
      </section>

      {alternatives.length > 0 && (
        <section className="desktop-wall-list">
          <h2>{t('desktopCta.wall.alternatives')}</h2>
          {pairKey ? (
            <CheckedVenues
              onSelect={onSelectMarket}
              pairKey={pairKey}
              venues={alternatives}
            />
          ) : (
            <ul>
              {alternatives.slice(0, MAX_VENUES).map((m) => (
                <li key={m.value}>
                  <VenueRow
                    onSelect={() => onSelectMarket(m.value)}
                    venue={m}
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <DesktopDownloadDialog
        open={downloadOpen}
        onOpenChange={setDownloadOpen}
        scene="venues"
      />
    </div>
  )
}

/** Answered first, unproven next, refused last, once every answer is in. */
function rank(status: VenueListingStatus | undefined): number {
  if (status === 'listed') return 0
  return status === 'unlisted' || status === 'blocked' ? 2 : 1
}

/**
 * The venues that work here, each asked whether it lists the pair and each
 * showing what it trades at. The prices are the point: this wall replaces the
 * whole workspace, so without them the way back in is a list of names.
 */
function CheckedVenues({
  pairKey,
  venues,
  onSelect,
}: {
  pairKey: string
  venues: ReadonlyArray<MarketOption>
  onSelect: (market: string) => void
}) {
  const { t } = useTranslation()
  const statuses = useVenueListings(pairKey, venues)
  const settled = venues.every(
    (m) => (statuses[m.value] ?? 'checking') !== 'checking',
  )
  const ordered = settled
    ? [...venues].sort(
        (a, b) => rank(statuses[a.value]) - rank(statuses[b.value]),
      )
    : venues
  const visible = ordered.slice(0, MAX_VENUES)
  const quotes = useVenueQuotes({ markets: visible, pairKey })

  return (
    <>
      <p>{t('desktopCta.wall.alternativesHint', { pair: pairKey })}</p>
      <ul>
        {visible.map((m) => {
          const status = statuses[m.value] ?? 'checking'
          return (
            <li key={m.value}>
              <VenueRow
                onSelect={() => {
                  track('venue_alternative_taken', {
                    status: status === 'listed' ? 'listed' : 'unknown',
                    venue: m.value,
                  })
                  onSelect(m.value)
                }}
                pairKey={pairKey}
                quote={quotes.find((q) => q.market === m.value)}
                status={status}
                venue={m}
              />
            </li>
          )
        })}
      </ul>
    </>
  )
}

function VenueRow({
  venue,
  onSelect,
  pairKey,
  status,
  quote,
}: {
  venue: MarketOption
  onSelect: () => void
  pairKey?: string
  status?: VenueListingStatus
  quote?: VenueQuote
}) {
  const { t } = useTranslation()
  const refused = status === 'unlisted' || status === 'blocked'
  const change = quote?.change24h ?? null

  return (
    <button disabled={refused} onClick={onSelect} type="button">
      {venue.iconUrl ? <img alt="" src={venue.iconUrl} /> : <span />}
      <span className="min-w-0">
        <b>{venue.label}</b>
        {refused && pairKey ? (
          <small>
            {status === 'blocked'
              ? t('layout.venueCheck.blocked', { venue: venue.label })
              : t('layout.venueCheck.unlisted', {
                  pair: pairKey,
                  venue: venue.label,
                })}
          </small>
        ) : null}
      </span>
      {pairKey && !refused ? (
        <>
          <MiniPriceChart
            className="desktop-wall-line"
            market={venue.value}
            pair={pairKey}
          />
          <span className="desktop-wall-price">
            {quote?.last != null ? (
              formatPrice(quote.last)
            ) : status ? (
              <VenueStatusMark status={status} />
            ) : null}
          </span>
          <span
            className={cn(
              'desktop-wall-change',
              change !== null && (change < 0 ? 'text-down' : 'text-up'),
            )}
          >
            {change !== null
              ? `${change > 0 ? '+' : ''}${change.toFixed(2)}%`
              : null}
          </span>
        </>
      ) : null}
    </button>
  )
}
