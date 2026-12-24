// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'

import { usePanePair } from '@pairlens/plugin-sdk'
import type { OrderbookStreamValue } from '@/lib/chart-terminal-context'
import {
  useOptionalChartConfig,
  useOptionalOrderbookData,
} from '@/lib/chart-terminal-context'
import { DepthPicture } from '@/components/terminal/depth/depth-picture'
import { PanePairPicker } from '@/components/layout/pane-pair-picker'
import { PaneTransition } from '@/components/layout/pane-transition'
import { PaneDataUnavailable } from '@/components/layout/pane-data-unavailable'
import { PaneCredentialsRequired } from '@/components/layout/pane-credentials-required'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useSwitchTransition } from '@/hooks/use-switch-transition'
import { usePairUnavailable } from '@/stores/pair-availability-store'

export function DepthPane() {
  const activePair = usePanePair()
  const orderbookData = useOptionalOrderbookData()

  if (!activePair || !orderbookData) {
    return <PanePairPicker />
  }

  return (
    <DepthPaneInner
      orderbookData={orderbookData}
      pairKey={activePair.pairKey}
    />
  )
}

function DepthPaneInner({
  orderbookData,
  pairKey,
}: {
  orderbookData: OrderbookStreamValue
  pairKey: string
}) {
  const { t } = useTranslation()
  const { orderbook, orderbookStatus, orderbookError } = orderbookData

  // Switch transition: retain the previous book and dim it until the new
  // stream's first snapshot arrives (`book` is what we actually render).
  const chartConfig = useOptionalChartConfig()
  const market = chartConfig?.market ?? ''
  const { markets } = useAvailableMarkets()
  const marketLabel = markets.find((m) => m.value === market)?.label ?? market
  const predictionPrices = useIsPredictionPair(pairKey, market)
  const base = pairKey.split('-')[0]
  const unavailable = usePairUnavailable(market, pairKey)
  const credentialGate = useMarketCredentialGate(market)
  const {
    phase,
    display: book,
    marketChanged,
  } = useSwitchTransition(market, pairKey, orderbook)

  // Before the pair-availability check, which cannot be trusted here: nothing
  // was ever subscribed, so "the venue doesn't list this pair" would be a
  // verdict on a request that was never made.
  if (credentialGate.state !== 'ok') {
    return (
      <PaneCredentialsRequired
        compact
        state={credentialGate.state}
        market={market}
        venueLabel={credentialGate.venueLabel}
      />
    )
  }

  if (unavailable) {
    return <PaneDataUnavailable compact pairKey={pairKey} market={market} />
  }

  if (orderbookError) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-destructive">
        {orderbookError}
      </div>
    )
  }

  if (!book) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
        <span>
          {orderbookStatus === 'connecting'
            ? t('terminal.status.connecting')
            : t('terminal.status.loadingDepth')}
        </span>
      </div>
    )
  }

  return (
    <PaneTransition
      className="relative h-full w-full"
      phase={phase}
      marketLabel={marketChanged ? marketLabel : undefined}
    >
      <DepthPicture
        bids={book.bids}
        asks={book.asks}
        // A contract address or a question is not a unit anybody reads.
        unit={!predictionPrices && base && base.length <= 8 ? base : null}
        prediction={predictionPrices}
      />
    </PaneTransition>
  )
}
