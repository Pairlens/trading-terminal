// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A venue that may not be used where the person lives, said in the two places
 * the Trade tab has for it: where the ticket would be, for somebody without an
 * account there, and where the button would be, for somebody who has one and
 * can still sell.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin } from 'lucide-react'

import { useMobileActions } from '../mobile-focus-context'
import { BigButton } from '../primitives/phone-kit'
import { PRESS } from '../primitives/press'
import type { Closed } from '@pairlens/plugins/venue-countries'
import { NoticeTiles } from '@/components/panes/pane-notice'
import { venueTile } from '@/components/terminal/trade-connect-gate'
import { useClosedShown } from '@/hooks/use-closed-here'
import { useTradeElsewhere } from '@/hooks/use-trade-elsewhere'
import { track } from '@/lib/analytics-events'
import { fitTitle } from '@/lib/fit-title'
import { sayClosed } from '@/lib/venues/closed-here'

function useChangeRegion(): () => void {
  const { pushOverlay } = useMobileActions()
  return useCallback(
    () => pushOverlay({ kind: 'settings', section: 'region' }),
    [pushOverlay],
  )
}

export function ClosedNotice({
  closed,
  market,
  pairKey,
}: {
  closed: Closed
  market: string
  pairKey: string
}) {
  const { t } = useTranslation()
  const { pushOverlay, setFocusedVenue } = useMobileActions()
  const { all, ready } = useTradeElsewhere(market, pairKey)
  const changeRegion = useChangeRegion()
  useClosedShown(market)
  const title = t('venueClosed.title', { venue: closed.venue })

  return (
    <section className="flex flex-1 flex-col justify-end pt-6 pb-4">
      <div className="pl-connect-tiles">
        <NoticeTiles
          a={venueTile(market)}
          b={{ fill: 'bg-raised text-foreground', icon: MapPin }}
        />
      </div>
      <h2
        className="font-display leading-[0.95] font-bold tracking-[-0.055em] text-balance"
        style={{
          fontSize: fitTitle(title, { size: 44, width: 350, height: 130 }),
        }}
      >
        {title}
      </h2>
      <p className="mt-3 text-[15px] leading-[1.45] text-quiet">
        {sayClosed(t, closed)}
      </p>
      {ready ? (
        <BigButton
          className="mt-5"
          onClick={() => {
            track('venue_alternative_taken', {
              status: 'listed',
              venue: ready.value,
            })
            setFocusedVenue(ready.value)
          }}
          tone="solid"
        >
          {t('terminal.wallet.tradeOn', { venue: ready.label })}
        </BigButton>
      ) : all.length > 0 ? (
        <BigButton
          className="mt-5"
          onClick={() => pushOverlay({ kind: 'venuePicker' })}
          tone="solid"
        >
          {t('terminal.wallet.anotherExchange')}
        </BigButton>
      ) : null}
      <BigButton className="mt-2 px-3 text-base" onClick={changeRegion}>
        {t('geoRestriction.changeRegion')}
      </BigButton>
    </section>
  )
}

/** In cream like the card of the user's own limit: no money moves. */
export function ClosedStop({ closed }: { closed: Closed }) {
  const { t } = useTranslation()
  const changeRegion = useChangeRegion()
  return (
    <div
      className="rounded-[18px] bg-solid p-[18px] text-solid-foreground"
      role="alert"
    >
      <h3 className="font-display text-[24px] leading-[1.05] font-semibold tracking-[-0.045em] text-balance">
        {t('venueClosed.title', { venue: closed.venue })}
      </h3>
      <p className="mt-2.5 mb-3.5 text-sm leading-[1.4]">
        {sayClosed(t, closed)} {t('venueClosed.stays')}
      </p>
      <button
        className="pl-press flex h-11 w-full items-center justify-center rounded-board bg-solid-foreground/12 px-4 text-[15px] font-semibold"
        onClick={changeRegion}
        type="button"
        {...PRESS}
      >
        {t('geoRestriction.changeRegion')}
      </button>
    </div>
  )
}
