// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Fill the ticket" on a long or a short: its entry, its target and its stop
 * go to the order ticket. It fills the fields and nothing else. Whoever pressed
 * it still picks the amount and holds the button.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  Chart,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'
import type { RefObject } from 'react'
import type { DraftOrigin } from '@/stores/ticket-draft-store'

import { track } from '@/lib/analytics-events'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { orderOfDrawing } from '@/lib/drawings/ticket-of'
import { useMarketData } from '@/lib/market-data-provider'
import { toast } from '@/lib/messages'
import { exitsWay } from '@/lib/orders/ticket-exits'
import { usePaneAddRequestStore } from '@/stores/pane-add-request-store'
import { ticketKey, useTicketDraftStore } from '@/stores/ticket-draft-store'

/** Half the width of a price on the axis, which is where the prices are. */
const FROM_THE_EDGE = 34

/** Undefined for a drawing that no order here could follow. */
export function useFillTicket(
  chartRef: RefObject<Chart | null>,
  layerRef: RefObject<HTMLElement | null>,
  pairKey: string,
): (drawing: DrawingObject) => (() => void) | undefined {
  const { t } = useTranslation()
  const { market } = useChartConfig()
  const { setIsFullscreen } = useChartActions()
  const venue = useMarketData().availableMarkets.find(
    ({ marketId }) => marketId === market,
  )

  return useCallback(
    (drawing) => {
      if (
        !venue?.capabilities.includes('trade') ||
        venue.assetClasses.some((of) => of === 'prediction' || of === 'nft') ||
        // Without a stop loss it would not be the trade that was drawn.
        exitsWay(venue, 'market', 'base') === 'never'
      ) {
        return undefined
      }
      const isPerp = venue.assetClasses.includes('crypto-perp')
      // On spot there is nothing to sell short.
      if (drawing.type !== 'long-position' && !isPerp) return undefined

      return () => {
        const chart = chartRef.current
        const order = orderOfDrawing(drawing, chart?.data() ?? [])
        if (!chart || !order) return
        const store = useTicketDraftStore.getState()
        const isHere = store.open.includes(ticketKey(market, pairKey))
        if (!isHere && store.open.length > 0) {
          toast.info(t('marketRead.positionSize.otherTicket'))
          return
        }
        const box = layerRef.current?.getBoundingClientRect()
        const at = (price: number | null | undefined) => {
          const y = price == null ? null : chart.priceToCoordinate(price)
          return box && y !== null
            ? { x: box.right - FROM_THE_EDGE, y: box.top + y }
            : null
        }
        const from: DraftOrigin = {
          price: at(order.price),
          target: at(Number(order.exits.target)),
          stop: order.exits.stop === '' ? null : at(Number(order.exits.stop)),
        }
        store.put({
          market,
          pairKey,
          ...order,
          // Only for a ticket that is there to fly to.
          ...(isHere ? { from } : {}),
          at: Date.now(),
        })
        track('ticket_filled_from_drawing', {
          side: order.side,
          entry: order.price === null ? 'now' : 'limit',
          exits: exitsWay(
            venue,
            order.price === null ? 'market' : 'limit',
            'base',
          ),
        })
        setIsFullscreen(false)
        if (!isHere) {
          usePaneAddRequestStore.getState().requestPane('trade-entry')
        }
      }
    },
    [chartRef, layerRef, market, pairKey, setIsFullscreen, t, venue],
  )
}
