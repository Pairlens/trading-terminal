// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'
import { MarketPicker } from './market-picker'
import { WalletSelector } from './wallet-selector'
import { ConnectionIndicator } from './connection-indicator'
import type { InstrumentDesk } from '@/lib/instrument-desk-context'

import { HEADER_ICON } from '@/components/chrome/header-chrome'
import { AlertBell } from '@/components/notifications/alert-bell'

/**
 * Where you are trading it, from which account, and the two things you can ask
 * of it: keep it in a list, tell me when it moves. Drawn by the price header,
 * or by the top bar on a board that has no chart.
 */
export function InstrumentControls({
  desk,
  onCard = false,
}: {
  desk: InstrumentDesk
  /** Standing on a column rather than on the ground: chips become wells. */
  onCard?: boolean
}) {
  const { t } = useTranslation()
  const chip = onCard ? 'bg-well' : undefined

  return (
    <div className="flex shrink-0 items-center gap-1">
      <ConnectionIndicator
        desk={desk}
        className={
          onCard ? 'hover:bg-well data-[popup-open]:bg-well' : undefined
        }
      />
      {/* The picker is scoped to what is being charted: a venue that cannot
          serve this class is not a choice, it is a dark terminal one click
          away. The perpetual of a spot pair is the exception, and it gets its
          own section in the list. */}
      <MarketPicker
        market={desk.market}
        marketOptions={desk.marketOptions}
        assetClass={desk.assetClass}
        instrumentId={desk.pairKey}
        onMarketChange={desk.onMarketChange}
        onMarketHover={desk.onMarketHover}
        aria-label={t('terminal.market')}
        className={chip}
      />
      <WalletSelector market={desk.market} className={chip} />
      <button
        type="button"
        className={cn(HEADER_ICON, onCard && 'hover:bg-well')}
        onClick={desk.onStarClick}
        aria-label={t('terminal.manageWatchlists')}
        aria-pressed={desk.isWatched}
      >
        <Star
          className={cn(
            'size-[17px]',
            desk.isWatched && 'fill-current text-foreground',
          )}
        />
      </button>
      <AlertBell pairKey={desk.streamPairKey} market={desk.market} />
    </div>
  )
}
