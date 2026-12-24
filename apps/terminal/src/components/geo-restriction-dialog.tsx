// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { MapPin } from 'lucide-react'

import { venueAccess } from '@pairlens/plugins/venue-access'
import { Dialog } from '@pairlens/ui/components/ui/dialog'
import {
  Moment,
  MomentActions,
  MomentButton,
  MomentText,
  MomentTitle,
} from '@/components/chrome/moment'
import { track } from '@/lib/analytics-events'

import { useGeoRestrictionStore } from '@/stores/geo-restriction-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { getCountrySetting } from '@/lib/region-settings'
import { countryName } from '@/lib/countries'
import { alternativeVenuesFor } from '@/lib/market-ref/resolve'
import { useSwitchVenue } from '@/hooks/use-switch-venue'

/**
 * App-level dialog shown when the currently selected connector is unavailable
 * for the user's region. Detection lives in use-candle-stream (proactive static
 * blocks + reactive 451/403 probes) and reports into useGeoRestrictionStore;
 * this dialog only renders the result and offers recovery actions.
 *
 * It is gated on the *active* connector (`terminal.market`) so switching away
 * dismisses it automatically, and acts as a cache when switching back. The gate
 * stays on that preference; the SWITCH goes through `useSwitchVenue`, because
 * on a pair page the charted venue is the one in the URL.
 */
export function GeoRestrictionDialog() {
  const { t, i18n } = useTranslation()
  const restriction = useGeoRestrictionStore((s) => s.restriction)
  const clear = useGeoRestrictionStore((s) => s.clear)
  const { markets, defaultMarket } = useAvailableMarkets()
  const switchVenue = useSwitchVenue()
  const [activeMarket] = usePersistedState<string>(
    'terminal.market',
    defaultMarket,
  )

  const open = !!restriction && restriction.market === activeMarket
  const blockedMarket = restriction?.market
  useEffect(() => {
    if (open && blockedMarket) {
      track('geo_restriction_shown', { venue: blockedMarket })
    }
  }, [open, blockedMarket])
  if (!open || !restriction) return null

  const region = getCountrySetting()

  // Suggest a venue that trades the same kind of thing and has no rule against
  // this country. Offering one that refuses it too would only bring this
  // window straight back under another name.
  const blocked = markets.find((m) => m.value === restriction.market)
  const alternative = alternativeVenuesFor(blocked, markets).find(
    (m) => venueAccess(m.value, region).kind !== 'refused',
  )

  const handleChangeRegion = () => {
    clear()
    useSettingsDialogStore.getState().open('region')
  }

  const handleSwitch = () => {
    if (!alternative) return
    // Through the shared switch, not a bare preference write: on a pair page
    // the venue lives in the URL, and this dialog exists BECAUSE the venue in
    // that URL is blocked. Writing only the preference left the blocked tape
    // charted and the dialog re-arming on the next probe.
    switchVenue(alternative.value)
    // The gate reads the preference, which the switch still writes, so this
    // would hide on its own; clear proactively so it can't flicker on a stale
    // frame.
    clear()
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && clear()}>
      <Moment ground="solid">
        {blocked?.iconUrl ? (
          <img
            alt=""
            className="mb-7 size-14 rounded-[14px] object-cover"
            src={blocked.iconUrl}
          />
        ) : null}
        <MomentTitle>
          {t('geoRestriction.title', { exchange: restriction.exchange })}
        </MomentTitle>
        <MomentText ground="solid">
          {t('geoRestriction.description', { exchange: restriction.exchange })}
        </MomentText>

        <p className="mt-5 flex items-center gap-3 rounded-xl bg-solid-foreground/10 px-3.5 py-3 text-[15px] font-medium">
          <MapPin aria-hidden className="size-[18px] shrink-0" />
          {t('geoRestriction.yourRegion')}
          <b className="ml-auto text-right font-semibold">
            {region
              ? countryName(region, i18n.language)
              : t('geoRestriction.notSet')}
          </b>
        </p>

        <MomentActions>
          {alternative ? (
            <MomentButton ground="solid" onClick={handleSwitch}>
              {t('geoRestriction.switchTo', { venue: alternative.label })}
            </MomentButton>
          ) : null}
          <MomentButton
            ground="solid"
            onClick={handleChangeRegion}
            second={Boolean(alternative)}
          >
            {t('geoRestriction.changeRegion')}
          </MomentButton>
        </MomentActions>
      </Moment>
    </Dialog>
  )
}
