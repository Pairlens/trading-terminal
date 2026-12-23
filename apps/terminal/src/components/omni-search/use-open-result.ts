// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What opening a result does, and where on the screen it ends up.
 *
 * It returns how to find that place once the terminal has moved on, or null
 * for the things that have none: those the window simply closes over.
 */
import { useCallback } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import {
  formatMarketRef,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'
import type { IndicatorInstanceInput } from '@pairlens/fast-financial-charts'

import type { SearchResult } from './result-look'
import type { MessageHome } from '@/lib/messages'
import { homeOf } from '@/components/messages/message-motion'
import { useChartService } from '@/hooks/use-chart-service'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useSwitchVenue } from '@/hooks/use-switch-venue'
import { track } from '@/lib/analytics-events'
import { hasMatchingIndicator } from '@/lib/assistant-core/client-tools'
import { resolveIndicatorRequest } from '@/lib/indicators/resolve-indicator-request'
import { entryToMarketRef } from '@/lib/market-ref/entry'
import { chartLinkProps } from '@/lib/market-ref/link'
import { toast } from '@/lib/messages'
import { shortenId } from '@/lib/predictions/event-labels'
import { useRecentPairs } from '@/lib/recent-tickers'
import { askAssistant, openAssistantFrom } from '@/stores/assistant-store'
import { useNotificationStore } from '@/stores/notification-store'
import { usePaneAddRequestStore } from '@/stores/pane-add-request-store'
import { useWorkflowStore } from '@/stores/workflow-store'

const MAX_RECENT_ACTIONS = 8

/** Where to look for the thing that was opened, once it is on the screen. */
export type Landing = (() => HTMLElement | null) | null

const railMark =
  (home: MessageHome | 'pairs'): Landing =>
  () =>
    homeOf(home as MessageHome)

const PAGE_MARK: Record<string, MessageHome | 'pairs'> = {
  '/': 'pairs',
  '/plugins': 'plugins',
  '/accounts': 'accounts',
  '/workflows': 'workflows',
  '/bots': 'bots',
  '/notifications': 'notifications',
  '/indicators': 'indicators',
  '/workspace-store': 'workspace-store',
}

/** Routes that render a pane layout and can receive an added pane. */
function pathHasLayout(pathname: string): boolean {
  return (
    pathname === '/' ||
    Boolean(parseMarketRefPath(pathname)) ||
    pathname.startsWith('/pair/') ||
    (pathname.startsWith('/workspace/') &&
      !pathname.startsWith('/workspace-store'))
  )
}

export function useRecentActionIds() {
  return usePersistedState<Array<string>>('omni-search.recent-actions', [])
}

export function useOpenResult(): (result: SearchResult) => Landing {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const switchVenue = useSwitchVenue()
  const chart = useChartService()
  // The shared store rather than a third writer to `pair-picker.recent`.
  const [, trackRecent] = useRecentPairs()
  const resolveMarket = usePreferredMarketResolver()
  const [, setRecentActionIds] = useRecentActionIds()
  const [, setAssetClassMap] = usePersistedState<Record<string, string>>(
    'pair-picker.assetClassMap',
    {},
  )

  return useCallback(
    (result) => {
      switch (result.type) {
        case 'pair': {
          const { symbol, assetClass } = result.pair
          if (assetClass) {
            setAssetClassMap((prev) => ({ ...prev, [symbol]: assetClass }))
          }
          const ref = entryToMarketRef(result.pair, resolveMarket(assetClass))
          trackRecent(ref)
          void navigate(chartLinkProps(ref))
          const tab = CSS.escape(formatMarketRef(ref))
          return () =>
            document.querySelector<HTMLElement>(`[data-open-tab="${tab}"]`)
        }
        case 'market': {
          // What a venue switch moves depends on where it lands: on a pair
          // page the venue is in the URL, so this navigates and the chart,
          // the book and the ticket all follow — carrying the asset class
          // with them when the venue trades a different one, which is what
          // makes BTC-USDT on Binance reachable as BTC-USDT-USDT on Binance
          // Futures from one row. The two outcomes that change nothing on
          // screen are the ones that get a message: off a chart there is
          // nothing to move, and on one the venue may simply not trade what
          // is charted.
          const plan = switchVenue(result.marketId)
          if (plan.scope === 'preference') {
            toast.success(t('search.marketSwitched', { name: result.label }))
          } else if (plan.scope === 'unavailable') {
            track('venue_class_switched', {
              venue: result.marketId,
              asset_class: result.assetClass ?? 'unknown',
              outcome: 'stranded',
              source: 'search',
            })
            toast.warning(
              t('search.marketNoInstrument', {
                name: result.label,
                pair: shortenId(plan.stranded?.id ?? ''),
              }),
              { description: t('search.marketNoInstrumentHint') },
            )
          } else if (plan.scope === 'cross-class') {
            track('venue_class_switched', {
              venue: result.marketId,
              asset_class: plan.navigateTo?.cls ?? 'unknown',
              outcome: 'moved',
              source: 'search',
            })
          }
          return null
        }
        case 'page': {
          void navigate({ to: result.path as '/' })
          const mark = PAGE_MARK[result.path]
          return mark ? railMark(mark) : null
        }
        case 'workspace':
          void navigate({
            to: '/workspace/$workspaceId',
            params: { workspaceId: result.id },
          })
          return railMark('workspaces')
        case 'workflow': {
          const { selectWorkflow, startEditing } = useWorkflowStore.getState()
          selectWorkflow(result.id)
          startEditing(result.id)
          void navigate({ to: '/workflows' })
          return railMark('workflows')
        }
        case 'notification': {
          const { selectRule, startEditing } = useNotificationStore.getState()
          selectRule(result.id)
          startEditing(result.id)
          void navigate({ to: '/notifications' })
          return railMark('notifications')
        }
        case 'pane':
          // Enter add-pane placement mode on the active layout; if the
          // current route has no layout, land on Discovery first.
          usePaneAddRequestStore.getState().requestPane(result.paneType)
          if (!pathHasLayout(window.location.pathname)) {
            void navigate({ to: '/' })
          }
          return null
        case 'plugin':
          void navigate({ to: '/plugins', search: { manage: result.id } })
          return railMark('plugins')
        case 'indicator': {
          const wanted = resolveIndicatorRequest(result.indicatorType)
          // Adding what is already drawn would only stack a second copy.
          if (chart && !hasMatchingIndicator(chart, wanted)) {
            chart.addIndicator(wanted as IndicatorInstanceInput)
          }
          return null
        }
        case 'ask':
          openAssistantFrom('palette')
          askAssistant(result.text)
          return null
        case 'action':
          setRecentActionIds((prev) =>
            [result.id, ...prev.filter((id) => id !== result.id)].slice(
              0,
              MAX_RECENT_ACTIONS,
            ),
          )
          result.execute()
          return null
      }
    },
    [
      chart,
      navigate,
      switchVenue,
      t,
      trackRecent,
      resolveMarket,
      setAssetClassMap,
      setRecentActionIds,
    ],
  )
}
