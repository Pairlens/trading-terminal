// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The row on top: what you are looking at, where it trades, and you.
 *
 * The market is a solid block of its class colour, the same block the
 * instrument tab is on the desktop, because "is this spot or a perpetual" is
 * the one thing about a screen nobody should have to read. The venue says
 * whether its prices are arriving, in words, and nothing here is in a colour
 * that means money.
 *
 * Nothing in this row subscribes to a stream. The live state comes from the
 * connection, not from the ticks.
 */
import { memo } from 'react'
import { ChevronDown, Eye, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { isVenueBoundClass } from '@pairlens/shared/market-ref'
import { useMobileFocus } from '../mobile-focus-context'
import {
  useTradesOnPaper,
  useVenueTradePermission,
} from '../lib/venue-permission'
import { openFrom } from '../lib/open-from'
import { PRESS } from './press'
import {
  PairAvatar,
  PredictionAvatar,
} from '@/components/pair-picker/pair-avatar'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  useIsPredictionPair,
  usePairDisplayLabel,
} from '@/hooks/use-prediction-pair'
import { useMarketData } from '@/lib/market-data-provider'
import { useStreamHealth } from '@/hooks/use-stream-health'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { useOptimisticSession } from '@/lib/session'

export type ContextBarProps = {
  onOpenPairPicker: () => void
  onOpenVenuePicker: () => void
  onOpenSettings: () => void
}

/**
 * What the venue is doing right now.
 *
 *  live        ticks are arriving
 *  delayed     connected, but what is held on screen is not up to date
 *  connecting  no answer yet
 *  offline     a venue this device cannot reach at all
 */
type VenueLiveState = 'live' | 'delayed' | 'connecting' | 'offline'

/** Static keys: the i18n audit cannot follow a template literal. */
const LIVE_LABEL_KEY: Record<VenueLiveState, string> = {
  live: 'mobile.shell.live.live',
  delayed: 'mobile.shell.live.delayed',
  connecting: 'mobile.shell.live.connecting',
  offline: 'mobile.shell.live.offline',
}

const LIVE_A11Y_KEY: Record<VenueLiveState, string> = {
  live: 'mobile.shell.live.liveA11y',
  delayed: 'mobile.shell.live.delayedA11y',
  connecting: 'mobile.shell.live.connectingA11y',
  offline: 'mobile.shell.live.offlineA11y',
}

/** '' when the name yields nothing to initial, and then a person is drawn. */
function initialsFrom(name: string): string {
  return name
    .split(/[\s.@_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((segment) => segment[0]?.toUpperCase() ?? '')
    .join('')
}

export const ContextBar = memo(function ContextBar({
  onOpenPairPicker,
  onOpenVenuePicker,
  onOpenSettings,
}: ContextBarProps) {
  const { t } = useTranslation()
  const { focusedPair, focusedClass, focusedVenue } = useMobileFocus()
  const { markets } = useAvailableMarkets()
  const { status } = useMarketData()
  const health = useStreamHealth()
  const permission = useVenueTradePermission(focusedVenue)
  const paper = useTradesOnPaper(focusedVenue)
  const { session } = useOptimisticSession()
  const [assetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )

  const base = focusedPair.split('-')[0] ?? focusedPair
  const pairLabel = usePairDisplayLabel(focusedPair)
  const isPrediction = useIsPredictionPair(focusedPair, focusedVenue)
  const venue = markets.find((m) => m.value === focusedVenue)
  const venueLabel = venue?.label ?? focusedVenue.toUpperCase()
  const venueBound = isVenueBoundClass(focusedClass)
  // Delivery outranks capability, but only for a venue this build can
  // actually reach: a desktop-only venue in a browser is silent by design, and
  // calling that "delayed" would blame the link for a refusal.
  const reachable = Boolean(venue && !venue.desktopOnly)
  const lagging = health === 'degraded' || health === 'stale'
  const liveState: VenueLiveState =
    status !== 'connected'
      ? 'connecting'
      : !reachable
        ? 'offline'
        : lagging
          ? 'delayed'
          : 'live'
  const userName = session?.user.name ?? session?.user.email ?? ''
  const initials = userName ? initialsFrom(userName) : ''
  const readOnly = permission === 'read' && liveState !== 'offline'
  // "View only" is an eye, so the words have to survive somewhere: the chip's
  // accessible name is the only place a screen reader reaches them.
  // On a practice account "Live" would be the wrong word to stand beside the
  // name of the venue, whatever the prices are doing.
  const onPaper = paper && liveState === 'live'
  const liveA11y = onPaper ? t('accounts.paper') : t(LIVE_A11Y_KEY[liveState])

  const venueFace = (
    <>
      {venue?.iconUrl ? (
        <img
          alt=""
          className="size-[26px] shrink-0 rounded-[7px] object-cover"
          src={venue.iconUrl}
        />
      ) : null}
      {/* The eye and the state give way before the name does: what there is no
          room for drops to a second line nobody sees. Unless something is
          wrong, and then the name is what gets shorter. */}
      <span
        className={cn(
          'flex h-[1.4em] min-w-0 items-baseline gap-x-[7px] overflow-hidden leading-[1.4]',
          liveState === 'live' && 'flex-wrap',
        )}
      >
        <span className="max-w-full min-w-0 truncate">{venueLabel}</span>
        {readOnly ? (
          <Eye
            aria-hidden
            className="size-4 shrink-0 self-center text-muted-foreground"
            strokeWidth={1.9}
          />
        ) : null}
        <span
          className={cn(
            'shrink-0 text-[13px] font-normal',
            liveState === 'delayed' ? 'text-caution' : 'text-muted-foreground',
          )}
        >
          {onPaper ? t('accounts.paper') : t(LIVE_LABEL_KEY[liveState])}
        </span>
      </span>
    </>
  )

  return (
    <div className="pl-top" data-move="top">
      {/* The way into search: the picker it opens starts with the field. */}
      <button
        aria-label={t('mobile.shell.changePair')}
        className={cn(
          'pl-top-chip pl-press max-w-[46%] min-w-0 shrink-0',
          assetClassVisual(focusedClass).fill,
        )}
        data-move="pair"
        onClick={(event) => {
          openFrom(event.currentTarget)
          onOpenPairPicker()
        }}
        type="button"
        {...PRESS}
      >
        <span className="flex shrink-0" data-move="coin">
          {isPrediction ? (
            <PredictionAvatar className="size-[26px]" size="sm" />
          ) : (
            <PairAvatar
              assetClass={assetClassMap[focusedPair]}
              base={base}
              className="size-[26px] text-[10px]"
              market={focusedVenue}
              size="sm"
            />
          )}
        </span>
        <span className="min-w-0 truncate">{pairLabel}</span>
        <ChevronDown className="size-4 shrink-0" />
      </button>

      {/* A token and an event contract carry their venue in their own
          identity, so for those two this is a label and not a way in: the
          picker behind it could only offer venues that have never heard of
          this market. */}
      {venueBound ? (
        <div className="pl-top-chip min-w-0 flex-1" data-move="venue">
          {venueFace}
        </div>
      ) : (
        <button
          aria-label={t('mobile.shell.changeVenueA11y', {
            venue: venueLabel,
            status: readOnly
              ? t('mobile.shell.readOnlyA11y', { status: liveA11y })
              : liveA11y,
          })}
          className="pl-top-chip pl-press min-w-0 flex-1"
          data-move="venue"
          onClick={(event) => {
            openFrom(event.currentTarget)
            onOpenVenuePicker()
          }}
          type="button"
          {...PRESS}
        >
          {venueFace}
          <ChevronDown className="size-4 shrink-0 max-[389px]:hidden" />
        </button>
      )}

      <button
        aria-label={t('mobile.shell.openSettings')}
        className={cn(
          'pl-top-chip pl-press w-[46px] shrink-0 justify-center px-0',
          !initials && 'text-muted-foreground',
        )}
        onClick={(event) => {
          openFrom(event.currentTarget)
          onOpenSettings()
        }}
        type="button"
        {...PRESS}
      >
        {initials ? (
          <span className="text-[15px]">{initials}</span>
        ) : (
          <UserRound className="mx-auto size-[19px]" />
        )}
      </button>
    </div>
  )
})
