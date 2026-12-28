// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where the agents somebody connected meet this window: it answers what they
 * ask, says when one starts, and shows the orders they want to place. Desktop
 * only, and loaded only there.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'

import { AgentOrders } from './agent-orders'
import { attendDoor } from '@/lib/agents/door'
import { useAssistantDeps } from '@/lib/assistant-core/assistant-provider'
import { executeClientTool } from '@/lib/assistant-core/client-tools'
import { assistantOrderActions } from '@/lib/copilot/order-actions'
import { useMarketData } from '@/lib/market-data-provider'
import { useMarketRefWithPreferred } from '@/lib/market-ref/use-market-ref'
import { toast } from '@/lib/messages'
import { stillGiven } from '@/lib/orders/standing-ok'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'

/** An agent that starts with the app asks before the exchanges are there. */
const READY_MS = 15_000

export function AgentHost() {
  const { t } = useTranslation()
  const deps = useAssistantDeps()
  const marketData = useMarketData()
  const navigate = useNavigate()
  const resolveMarketRef = useMarketRefWithPreferred()
  const latest = useRef({ deps, marketData, navigate, resolveMarketRef, t })
  latest.current = { deps, marketData, navigate, resolveMarketRef, t }

  useEffect(
    () =>
      attendDoor({
        get deps() {
          return latest.current.deps
        },
        perform: (tool, input, toolCallId) =>
          executeClientTool(tool, input, {
            chart: latest.current.deps.getChart(),
            navigate: latest.current.navigate,
            resolveMarketRef: latest.current.resolveMarketRef,
            toolCallId,
          }),
        trade: assistantOrderActions(
          () => latest.current.marketData,
          'agent',
          true,
        ),
        ready: async () => {
          const until = Date.now() + READY_MS
          while (!latest.current.marketData?.pluginsReady) {
            if (Date.now() > until) return false
            await new Promise((done) => setTimeout(done, 200))
          }
          return true
        },
        onStart: ({ id, name, may, alone }, first) => {
          const { t: words } = latest.current
          const trades = may.includes('orders') && stillGiven(alone).length > 0
          toast(
            first
              ? words('agents.connected', { name })
              : trades
                ? words('agents.startedAlone', { name })
                : words('agents.started', { name }),
            {
              id: `agent-${id}`,
              action: {
                label: words('agents.whatItMayDo'),
                onClick: () => useSettingsDialogStore.getState().open('agents'),
              },
            },
          )
        },
      }),
    [],
  )

  return <AgentOrders marketData={() => latest.current.marketData} />
}
