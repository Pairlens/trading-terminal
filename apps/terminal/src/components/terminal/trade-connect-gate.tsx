// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from '@tanstack/react-router'
import {
  ChevronDown,
  KeyRound,
  MapPin,
  Plug,
  Plus,
  Shield,
  Wallet,
} from 'lucide-react'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@pairlens/ui'

import type { WalletChain } from '@pairlens/market-engine/adapter'
import type { Closed } from '@pairlens/plugins/venue-countries'
import type { NoticeTile } from '@/components/panes/pane-notice'
import type { MarketOption } from '@/hooks/use-available-markets'
import {
  NoticeTiles,
  PaneNotice,
  PaneNoticeButton,
  paneNoticeButton,
} from '@/components/panes/pane-notice'
import { useHushed } from '@/components/panes/notice-voice'
import {
  VenueStatusMark,
  venueStatusLabel,
} from '@/components/layout/venue-alternatives'
import { KeySecurityDialog } from '@/components/security/key-security-dialog'
import { useClosedHere, useClosedShown } from '@/hooks/use-closed-here'
import { useSwitchVenue } from '@/hooks/use-switch-venue'
import { useTradeElsewhere } from '@/hooks/use-trade-elsewhere'
import { useVenueListings } from '@/hooks/use-venue-listings'
import { track } from '@/lib/analytics-events'
import { sayClosed } from '@/lib/venues/closed-here'
import { hasCredentialForMarket } from '@/lib/venues/credential-alias'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import {
  chainBrand,
  chainPosterSrc,
  venuePosterSrc,
} from '@/components/accounts/venue-art'

/** The venue's own mark, or the chain's monogram on its official tint. */
export function venueTile(market: string, chain?: WalletChain): NoticeTile {
  const poster = chain ? chainPosterSrc(chain) : venuePosterSrc(market)
  if (poster) return { src: poster }
  if (!chain) return { fill: 'bg-cream', icon: Plug }
  const brand = chainBrand(chain)
  return {
    node: (
      <span
        className="flex size-full items-center justify-center font-display text-xl font-semibold text-white"
        style={{ background: brand.tint }}
      >
        {brand.mono}
      </span>
    ),
  }
}

/**
 * What the trade panel shows when it cannot place an order: the venue is
 * selected but nothing can sign for it (no API keys for the exchange, no wallet
 * for the chain), or the connector is data-only.
 *
 * It stands where the ticket would, rather than over a blurred one. A blurred
 * form reads as something broken or paid for, and the panel already says what
 * it is in its title. The button deep-links into the venue's own connect flow
 * on the Accounts page instead of dropping the user on a page where they have
 * to find the venue again.
 *
 * An exchange is not the only place to buy the pair, so its gate also offers
 * the others, and leads with one the user already has an account on.
 */
export function TradeConnectGate({
  market,
  venueLabel,
  pairKey = '',
  chain,
  readOnly = false,
}: {
  market: string
  /**
   * Exchange or broker name, or the chain name for a DEX venue. Leave it empty
   * where the trade does not settle on the wallet's own chain: Polymarket takes
   * an Ethereum wallet and settles on Polygon.
   */
  venueLabel: string
  /** What an exchange's ticket trades, to know who else has it. */
  pairKey?: string
  /** Set for DEX venues — they sign with a chain wallet, not API keys. */
  chain?: WalletChain
  /** The connector streams prices but cannot route orders. */
  readOnly?: boolean
}) {
  const { t } = useTranslation()
  // On paper, because an account to practise with is one worth connecting.
  const closed = useClosedHere(market, 'paper')
  // The panels beside the ticket leave the button to it.
  useHushed(`${readOnly ? 'readonly' : 'missing'}:${market}`, false)

  if (readOnly) {
    return (
      <PaneNotice
        art={
          <NoticeTiles
            a={venueTile(market, chain)}
            b={{ fill: 'bg-raised text-foreground', icon: Shield }}
          />
        }
        body={t('terminal.wallet.gateNoTrading')}
        title={venueLabel}
      />
    )
  }

  if (closed) {
    return <ClosedGate closed={closed} market={market} pairKey={pairKey} />
  }

  if (chain == null) {
    return (
      <ExchangeGate market={market} pairKey={pairKey} venueLabel={venueLabel} />
    )
  }

  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={venueTile(market, chain)}
          b={{ fill: 'bg-(--section-accounts)', icon: Plus }}
        />
      }
      keep={<KeysStayHere wallet />}
      title={
        venueLabel
          ? t('terminal.wallet.connectHintWallet', { chain: venueLabel })
          : t('terminal.wallet.connectHintWalletAny')
      }
    >
      <Link
        to="/accounts"
        search={{ connectChain: chain }}
        {...paneNoticeButton()}
      >
        <Wallet strokeWidth={2} />
        {t('terminal.wallet.connectWallet')}
      </Link>
    </PaneNotice>
  )
}

function ExchangeGate({
  market,
  venueLabel,
  pairKey,
}: {
  market: string
  venueLabel: string
  pairKey: string
}) {
  const { t } = useTranslation()
  const { all, ready } = useTradeElsewhere(market, pairKey)
  const switchVenue = useSwitchVenue()

  const take = (venue: string, status: 'listed' | 'unknown') => {
    track('venue_alternative_taken', { status, venue })
    switchVenue(venue)
  }

  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={venueTile(ready?.value ?? market)}
          b={
            ready
              ? venueTile(market)
              : { fill: 'bg-(--section-accounts)', icon: KeyRound }
          }
        />
      }
      keep={<KeysStayHere />}
      title={
        ready
          ? t('terminal.wallet.tradeOnOrConnect', {
              other: ready.label,
              venue: venueLabel,
            })
          : t('terminal.wallet.connectHintAccount', { venue: venueLabel })
      }
    >
      {ready ? (
        <PaneNoticeButton onClick={() => take(ready.value, 'listed')}>
          {t('terminal.wallet.tradeOn', { venue: ready.label })}
        </PaneNoticeButton>
      ) : null}
      <Link
        to="/accounts"
        search={{ connect: market }}
        {...paneNoticeButton(ready !== null)}
      >
        {ready ? null : <Wallet strokeWidth={2} />}
        {ready
          ? t('layout.paneCredentials.connectAction', { venue: venueLabel })
          : t('terminal.wallet.connectAccount')}
      </Link>
      {all.length > (ready ? 1 : 0) ? (
        <OtherExchanges onTake={take} pairKey={pairKey} venues={all} />
      ) : null}
    </PaneNotice>
  )
}

/**
 * A venue that may not be used where they live: no account to connect, so the
 * way on is another exchange, or the country if that is wrong.
 */
function ClosedGate({
  market,
  pairKey,
  closed,
}: {
  market: string
  pairKey: string
  closed: Closed
}) {
  const { t } = useTranslation()
  const { all, ready } = useTradeElsewhere(market, pairKey)
  const switchVenue = useSwitchVenue()
  useClosedShown(market)

  const take = (venue: string, status: 'listed' | 'unknown') => {
    track('venue_alternative_taken', { status, venue })
    switchVenue(venue)
  }

  return (
    <PaneNotice
      art={
        <NoticeTiles
          a={venueTile(market)}
          b={{ fill: 'bg-raised text-foreground', icon: MapPin }}
        />
      }
      body={sayClosed(t, closed)}
      title={t('venueClosed.title', { venue: closed.venue })}
    >
      {ready ? (
        <PaneNoticeButton onClick={() => take(ready.value, 'listed')}>
          {t('terminal.wallet.tradeOn', { venue: ready.label })}
        </PaneNoticeButton>
      ) : null}
      {all.length > (ready ? 1 : 0) ? (
        <OtherExchanges onTake={take} pairKey={pairKey} venues={all} />
      ) : null}
      <PaneNoticeButton
        onClick={() => useSettingsDialogStore.getState().open('region')}
        quiet
      >
        {t('geoRestriction.changeRegion')}
      </PaneNoticeButton>
    </PaneNotice>
  )
}

/**
 * The same pair elsewhere. Each exchange is asked when the menu opens, not
 * before: the panel is on every board, and most people never open it.
 */
function OtherExchanges({
  venues,
  pairKey,
  onTake,
}: {
  venues: ReadonlyArray<MarketOption>
  pairKey: string
  onTake: (venue: string, status: 'listed' | 'unknown') => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const statuses = useVenueListings(pairKey, venues, open)
  const credentials = useCredentialsStore((s) => s.credentials)

  return (
    <DropdownMenu onOpenChange={setOpen} open={open}>
      <DropdownMenuTrigger render={<PaneNoticeButton quiet />}>
        {t('terminal.wallet.anotherExchange')}
        <ChevronDown strokeWidth={2} />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        className="max-h-80 w-auto min-w-60 overflow-y-auto"
      >
        {venues.map((venue) => {
          const status = statuses[venue.value] ?? 'checking'
          return (
            <DropdownMenuItem
              aria-label={venueStatusLabel(t, status, venue.label, pairKey)}
              disabled={status === 'unlisted' || status === 'blocked'}
              key={venue.value}
              onClick={() =>
                onTake(venue.value, status === 'listed' ? 'listed' : 'unknown')
              }
            >
              {venue.iconUrl ? (
                <img
                  alt=""
                  className="size-5 rounded-[5px]"
                  src={venue.iconUrl}
                />
              ) : null}
              <span className="font-medium">{venue.label}</span>
              <span className="ml-auto flex items-center gap-2 pl-6 text-muted-foreground">
                {hasCredentialForMarket(credentials, venue.value) ? (
                  <span className="text-[12px]">
                    {t('terminal.wallet.yourAccount')}
                  </span>
                ) : null}
                <VenueStatusMark status={status} />
              </span>
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * The claim is clickable. Telling someone their keys are safe and giving them
 * no way to ask "how?" is the part that reads as a slogan; the same explainer
 * the Accounts badge opens is one tap away right where they are being asked to
 * hand over an API key.
 */
function KeysStayHere({ wallet = false }: { wallet?: boolean }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('accounts.localOnly.badgeAria')}
        className="flex cursor-pointer items-center gap-1.5 rounded-sm text-left underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Shield className="size-3.5 shrink-0" />
        {wallet ? t('accounts.keyKeptPrivate') : t('accounts.storedSecurely')}
      </button>
      <KeySecurityDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
