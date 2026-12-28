// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An outside agent asks for your OK.
 *
 * It arrives when the agent wants it to, so it takes nothing away from what
 * somebody is doing: no backdrop, no focus, and a button that only a hold
 * presses. It hangs from the top of the window, away from the ticket and from
 * the messages, one question at a time.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button } from '@pairlens/ui/components/ui/button'

import { AgentMark } from './agent-mark'
import type { CSSProperties } from 'react'
import type { TFunction } from 'i18next'
import type { AgentOrder } from '@/stores/agent-orders-store'
import type { CopilotOrderActions } from '@/components/copilot/copilot-order-card'
import type { useMarketData } from '@/lib/market-data-provider'
import type { OrderMode } from '@/lib/orders/standing-ok'
import {
  CopilotCancelOrderCard,
  CopilotOrderActionsProvider,
  CopilotPlaceOrderCard,
} from '@/components/copilot/copilot-order-card'
import {
  closeAgentOrder,
  dismissAgentOrder,
  sendAgentOrder,
} from '@/lib/agents/orders'
import { askAgainAlways, connectedAgent } from '@/lib/agents/connected'
import { letAgentTrade } from '@/lib/agents/trade-alone'
import { assistantOrderActions } from '@/lib/copilot/order-actions'
import { toast } from '@/lib/messages'
import { refusalReason } from '@/lib/messages/refusal-reason'
import {
  getSystemNotificationPermission,
  sendOsNotification,
} from '@/lib/notifications/platform-notify'
import { okFor, standingOk } from '@/lib/orders/standing-ok'
import { splitPairAssets } from '@/lib/pairs'
import {
  isOpen,
  nextUp,
  useAgentOrdersStore,
} from '@/stores/agent-orders-store'
import { CREDENTIAL_SCHEMAS } from '@/stores/credentials-store'
import { lookupPredictionOutcome } from '@/stores/prediction-directory-store'

/** Long enough to read that it was placed. */
const RECEIPT_MS = 6_000

type MarketData = ReturnType<typeof useMarketData>

export function AgentOrders({ marketData }: { marketData: () => MarketData }) {
  const { t } = useTranslation()
  const orders = useAgentOrdersStore((state) => state.orders)
  const shown = orders.filter((order) => order.shown)
  const first = nextUp(shown)
  const newest = shown.filter((order) => order.state === 'waiting').at(-1)
  const newestId = newest?.id
  useAllowedNews(orders)

  useEffect(() => {
    if (!newest) return
    void tellOutside(
      t('agents.order.asks', { name: newest.agentName }),
      t('agents.order.lookInPairlens'),
    )
    // Told once, when it arrives.
  }, [newestId])

  if (!first) return null
  return (
    <AskPanel
      key={first.id}
      order={first}
      more={shown.length - 1}
      marketData={marketData}
    />
  )
}

function AskPanel({
  order,
  more,
  marketData,
}: {
  order: AgentOrder
  more: number
  marketData: () => MarketData
}) {
  const { t } = useTranslation()
  const { id, agentId, ask, agentName, app, state } = order

  const actions = useMemo<CopilotOrderActions>(() => {
    // Allowing the next ones took the password, so this one goes with them.
    const out = (mode: OrderMode, market: string) =>
      assistantOrderActions(
        marketData,
        'agent',
        standingOk(connectedAgent(agentId)?.alone ?? [], mode, market) !==
          undefined,
      )
    return {
      tradingMode: 'paper',
      placeOrder: (request, mode) =>
        sendAgentOrder(id, mode, () =>
          out(mode, request.market).placeOrder(request, mode),
        ),
      cancelOrder: (cancel) =>
        sendAgentOrder(id, undefined, () =>
          assistantOrderActions(marketData, 'agent').cancelOrder(cancel),
        ),
    }
  }, [id, agentId, marketData])

  const over = !isOpen(state)
  useEffect(() => {
    if (state !== 'done') return
    const timer = setTimeout(() => closeAgentOrder(id), RECEIPT_MS)
    return () => clearTimeout(timer)
  }, [state, id])

  const dismiss = () => dismissAgentOrder(id)
  return (
    <section
      // Said when it comes, and it takes no focus from anybody.
      aria-live="polite"
      aria-labelledby={`agent-order-${id}`}
      // The card inside is drawn for the assistant's window. Here the panel is
      // its ground.
      style={{ '--ai-tile': 'transparent' } as CSSProperties}
      className="fixed top-[92px] left-1/2 z-[49] w-[min(420px,calc(100vw-24px))] -translate-x-1/2 animate-in rounded-[20px] bg-float text-foreground shadow-2xl duration-200 ease-settle fade-in slide-in-from-top-4 motion-reduce:animate-none"
    >
      <header className="flex items-center gap-2.5 px-3.5 pt-3.5 pb-1">
        <AgentMark app={app} />
        <p
          id={`agent-order-${id}`}
          className="min-w-0 flex-1 text-[14.5px] leading-[1.3] font-semibold text-pretty"
        >
          {over ? agentName : t('agents.order.asks', { name: agentName })}
        </p>
        {more > 0 ? (
          <span className="shrink-0 rounded-chip bg-well px-2 py-1 text-[12.5px] font-medium text-quiet">
            {t('agents.order.more', { count: more })}
          </span>
        ) : null}
        {over ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('common.close')}
            onClick={() => closeAgentOrder(id)}
          >
            <X />
          </Button>
        ) : null}
      </header>
      <CopilotOrderActionsProvider value={actions}>
        {ask.kind === 'place' ? (
          <CopilotPlaceOrderCard
            order={ask.order}
            agent={{
              account: ask.account,
              onDismiss: dismiss,
              onAllow: (mode, lasts) =>
                letAgentTrade(
                  { id: agentId, app },
                  okFor(mode, ask.order.market),
                  lasts,
                  'card',
                ),
            }}
          />
        ) : (
          <CopilotCancelOrderCard cancel={ask.cancel} onDismiss={dismiss} />
        )}
      </CopilotOrderActionsProvider>
    </section>
  )
}

/** Somebody who is in their agent's window does not see this one. */
async function tellOutside(title: string, body: string): Promise<void> {
  if (document.visibilityState === 'visible' && document.hasFocus()) return
  // Never asked for from here: nobody pressed anything.
  if ((await getSystemNotificationPermission()) !== 'granted') return
  await sendOsNotification(title, body).catch(() => undefined)
}

/**
 * An order nobody was asked about is told, with the way to stop it beside it.
 * One message for each agent, and the newest order in it.
 */
function useAllowedNews(orders: ReadonlyArray<AgentOrder>): void {
  const { t } = useTranslation()
  const told = useRef(new Set<string>())
  useEffect(() => {
    for (const order of orders) {
      const { id, agentId, agentName: name, allowed, state, reason } = order
      if (!allowed || isOpen(state) || told.current.has(id)) continue
      told.current.add(id)
      const what = orderInWords(order, t)
      const done = state === 'done'
      const title = done
        ? order.kind === 'place'
          ? t('agents.alone.placed', { name })
          : t('agents.alone.cancelled', { name })
        : t('agents.alone.refused', { name })
      const say = done ? toast.success : toast.error
      say(title, {
        id: `agent-alone-${agentId}`,
        description:
          done || !reason ? what : `${what}. ${refusalReason(reason)}`,
        action: {
          label: t('agents.alone.stop'),
          onClick: () => {
            askAgainAlways(agentId)
            toast(t('agents.alone.stopped', { name }))
          },
        },
      })
      void tellOutside(title, what)
    }
  }, [orders, t])
}

/** "Buy 0.01 BTC · OKX · Live" */
function orderInWords({ ask, mode }: AgentOrder, t: TFunction): string {
  const { market, pair } = ask.kind === 'place' ? ask.order : ask.cancel
  const outcome = lookupPredictionOutcome(pair)?.outcome
  const base = outcome ?? splitPairAssets(pair).base
  const what =
    ask.kind === 'cancel'
      ? base
      : t(
          ask.order.side === 'buy'
            ? 'terminal.trade.buyAsset'
            : 'terminal.trade.sellAsset',
          {
            asset: `${ask.order.size.toLocaleString(undefined, { maximumSignificantDigits: 8 })} ${base}`,
          },
        )
  return [
    what,
    CREDENTIAL_SCHEMAS[market]?.label ?? market,
    mode && t(mode === 'live' ? 'accounts.live' : 'accounts.paper'),
  ]
    .filter(Boolean)
    .join(' · ')
}
