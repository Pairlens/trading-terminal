// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Check, Zap } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@pairlens/ui/components/ui/button'
import { cn } from '@pairlens/ui/lib/utils'
import type { ReactNode } from 'react'
import type {
  AssistantCancel,
  AssistantOrder,
  AssistantOrderActions,
  OrderOutcome,
} from '@/lib/copilot/order-actions'
import type { Allows } from '@/components/copilot/order-lasts'
import type { Lasts, OrderMode } from '@/lib/orders/standing-ok'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { OrderLasts } from '@/components/copilot/order-lasts'
import { OrderButton } from '@/components/terminal/order-button/order-button'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import {
  useIsPredictionPair,
  usePairDisplayLabel,
} from '@/hooks/use-prediction-pair'
import { track } from '@/lib/analytics-events'
import { useTradeConfirmMode } from '@/hooks/use-trade-confirm'
import { formatOrderTotal, formatPredictionPrice } from '@/lib/format-price'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import {
  startingOrderMode,
  unattendedOrderMode,
} from '@/lib/copilot/order-account'
import { useContractSize } from '@/lib/futures/contract-size'
import { refusalReason } from '@/lib/messages/refusal-reason'
import { giveOk, okFor } from '@/lib/orders/standing-ok'
import { isPerpPairKey, splitPairAssets } from '@/lib/pairs'
import { tradeHoldMs } from '@/lib/settings/trade-confirm'
import { useCredentialsStore } from '@/stores/credentials-store'
import {
  PROPOSAL_FRESHNESS_MS,
  markProposalExecuted,
  useTradeConsentStore,
  wasProposalExecuted,
} from '@/stores/trade-consent-store'

// ---------------------------------------------------------------------------
// Order confirmation card + actions context.
//
// The copilot's place_order / cancel_order tools NEVER execute — they return a
// proposal. This card is the human-in-the-loop gate: it renders the proposed
// order and only calls the risk-guarded MarketDataProvider.placeOrder /
// cancelOrder when the user explicitly confirms. Paper is preselected, unless
// every account for the venue is live. The choice picks the ACCOUNT the order
// goes to (lib/copilot/order-account), because an account is paper or live.
//
// The tap can be given beforehand: for this session, for today or for good, on
// paper or live on one exchange (lib/orders/standing-ok). Auto-execution is
// restricted to FRESH proposals (proposalId + proposedAt from the tool call,
// within PROPOSAL_FRESHNESS_MS) that were never executed before, so re-rendered
// chat history can never replay an order. It can be taken back on the card, and
// is paused once the conversation has read the web (lib/copilot/outside-text).
// ---------------------------------------------------------------------------

export type CopilotOrderActions = AssistantOrderActions & {
  /** The user's configured default trading mode (from settings). */
  tradingMode: 'paper' | 'live'
}

const CopilotOrderActionsContext = createContext<CopilotOrderActions | null>(
  null,
)

export const CopilotOrderActionsProvider = CopilotOrderActionsContext.Provider

const reasonOf = (outcome: OrderOutcome) =>
  outcome.error === undefined ? undefined : refusalReason(outcome.error)

export function useCopilotOrderActions(): CopilotOrderActions | null {
  return useContext(CopilotOrderActionsContext)
}

// ---------------------------------------------------------------------------

/** Exactly what will be sent, so never rounded further than a venue takes. */
function exact(n: number, locale: string): string {
  return n.toLocaleString(
    locale,
    n < 1 ? { maximumSignificantDigits: 8 } : { maximumFractionDigits: 8 },
  )
}

export function CopilotPlaceOrderCard({
  order,
  proposalId,
  proposedAt,
  readOutside,
  agent,
}: {
  order: AssistantOrder
  /** Set by place_order for fresh proposals; absent on legacy history. */
  proposalId?: string
  proposedAt?: number
  /** The conversation had read the web by then. Not said counts as yes. */
  readOutside?: boolean
  /**
   * Asked by an agent from outside (`lib/agents`). It is held, always, and
   * nothing the user allowed the assistant covers it: what is allowed here is
   * kept with this agent. An order that was refused is over, because the agent
   * has heard so by then.
   */
  agent?: {
    /** The account it said the order is for. */
    account?: OrderMode
    /** False when they did not finish what allowing it takes. */
    onAllow: (mode: OrderMode, lasts: Lasts) => Promise<boolean>
    onDismiss: () => void
  }
}) {
  const { t, i18n } = useTranslation()
  const actions = useCopilotOrderActions()
  const accounts = useCredentialsStore((s) => s.credentials)
  // Read once. Accounts that load later must not turn a card from paper to live
  // under someone's finger; a mode with no account is refused with the reason.
  const [mode, setMode] = useState<OrderMode>(
    () =>
      agent?.account ??
      (actions?.tradingMode === 'live'
        ? 'live'
        : startingOrderMode(accounts, order.market)),
  )
  const [state, setState] = useState<'idle' | 'placing' | 'done'>('idle')
  const [outcome, setOutcome] = useState<OrderOutcome | null>(null)
  const [allows, setAllows] = useState<Allows>('once')
  const [autoApproved, setAutoApproved] = useState(false)

  const { allow, covers, takeBack } = useTradeConsentStore.getState()
  // Allowed before this card, and not for a conversation that read the web.
  // Read once, so that allowing it here does not change what the card says
  // while it is sent.
  const [paused] = useState(() => {
    const isPaused = (it: OrderMode) =>
      readOutside === true && covers(it, order.market)?.evenAfterWeb === false
    return { paper: isPaused('paper'), live: isPaused('live') }
  })

  const isBuy = order.side === 'buy'
  const { markets } = useAvailableMarkets()
  const venue =
    markets.find((entry) => entry.value === order.market)?.label ?? order.market
  const isPrediction = useIsPredictionPair(order.pair, order.market)
  const named = useInstrumentName(order.pair, order.market)
  const pairLabel = usePairDisplayLabel(order.pair)
  // What is traded on a prediction is one answer, never the question.
  const symbol = isPrediction ? null : named.symbol
  const asset = isPrediction ? pairLabel : (symbol ?? named.name)
  const { quote } = splitPairAssets(order.pair)
  const fmt = (n: number) => exact(n, i18n.language)
  const limit = order.type === 'limit' ? (order.price ?? null) : null
  const total = limit !== null ? limit * order.size : null
  const [gesture] = useTradeConfirmMode()
  // A perp order goes out in contracts, so the card says how many that is.
  const { contractSize, known } = useContractSize(order.market, order.pair)
  const contracts =
    isPerpPairKey(order.pair) && known && contractSize !== 1
      ? Number((order.size / contractSize).toPrecision(12))
      : null

  /** The next orders too. The password is asked for each of the assistant's. */
  const allowMore = async (forMode: OrderMode, lasts: Lasts) => {
    if (agent) return agent.onAllow(forMode, lasts)
    const ok = await giveOk(okFor(forMode, order.market), lasts, {
      password: false,
      evenAfterWeb: readOutside === true,
    })
    if (ok) allow(ok)
    return ok !== null
  }

  /** Resolves true only when the order was taken. */
  const confirm = async (
    execMode: OrderMode,
    opts?: { allows?: Allows; auto?: boolean },
  ): Promise<boolean> => {
    if (!actions || state !== 'idle') return false
    setOutcome(null)
    setState('placing')
    const lasts = opts?.allows ?? 'once'
    if (lasts !== 'once' && !(await allowMore(execMode, lasts))) {
      setOutcome({ success: false, error: t('standingOk.notGiven') })
      setState('idle')
      return false
    }
    if (!agent) {
      track('trade_proposal_decided', {
        decision: 'accepted',
        mode: execMode,
        auto_approved: opts?.auto ?? false,
        grant_paused: paused[execMode],
        allowed: lasts,
      })
    }
    if (proposalId) markProposalExecuted(proposalId)
    const result = await actions
      .placeOrder(order, execMode)
      .catch((err: unknown) => ({
        success: false,
        error: err instanceof Error ? err.message : String(err),
      }))
    setOutcome(result)
    // Refused by hand goes back to the button, with the reason under it: the
    // order never left, and most refusals are a thing you can fix. One that
    // went by itself is over either way.
    if (opts?.auto || !result.success) {
      setState(opts?.auto || agent ? 'done' : 'idle')
    }
    return result.success
  }

  // Auto-execute under standing consent — only for a fresh, never-executed
  // proposal, only in the user's default trading mode, and only when an account
  // of that mode is there to take it.
  const autoRan = useRef(false)
  useEffect(() => {
    if (agent || autoRan.current || !actions || state !== 'idle') return
    if (!proposalId || !proposedAt) return
    if (Date.now() - proposedAt > PROPOSAL_FRESHNESS_MS) return
    if (wasProposalExecuted(proposalId)) return
    const runMode = unattendedOrderMode({
      defaultMode: actions.tradingMode,
      oks: useTradeConsentStore.getState().oks,
      readOutside: readOutside !== false,
      accounts,
      market: order.market,
    })
    if (!runMode) return
    autoRan.current = true
    setMode(runMode)
    setAutoApproved(true)
    void confirm(runMode, { auto: true })
    // Consent + proposal identity are fixed for the card's lifetime; this is
    // a mount-time decision, not a reactive one.
  }, [])

  const isLive = mode === 'live'
  const modeName = isLive ? t('accounts.live') : t('accounts.paper')
  const over = state === 'done' && outcome !== null

  return (
    <div className="assistant-tile px-3.5 pt-2.5 pb-3 max-md:rounded-[18px] max-md:px-[15px] max-md:pt-4 max-md:pb-3.5">
      <div className="flex min-h-[34px] items-center justify-between gap-3 max-md:flex-col max-md:items-stretch max-md:gap-3.5">
        <h3 className="min-w-0 font-display text-[23px] leading-none font-semibold tracking-[-0.04em] text-balance max-md:text-[25px] max-md:tracking-[-0.05em]">
          {isBuy
            ? t('terminal.trade.buyAsset', { asset })
            : t('terminal.trade.sellAsset', { asset })}
        </h3>
        {over || autoApproved ? null : (
          <div className="-mr-1 flex shrink-0 gap-0.5 rounded-chip bg-well p-[3px] max-md:mr-0 max-md:rounded-board max-md:bg-card">
            {(['live', 'paper'] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={state === 'placing'}
                onClick={() => {
                  setMode(m)
                  // What was picked for the other account is not meant for
                  // this one.
                  setAllows('once')
                }}
                className={cn(
                  PICK,
                  'h-[26px] max-md:h-11 max-md:flex-1 max-md:rounded-[11px] max-md:text-[15px]',
                  mode === m && PICK_ON,
                )}
              >
                {m === 'live' ? t('accounts.live') : t('accounts.paper')}
              </button>
            ))}
          </div>
        )}
      </div>

      <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-[9px]">
        {isPrediction && named.name !== order.pair ? (
          <Fact
            wide
            label={t('predictionPositions.colMarket')}
            value={named.name}
          />
        ) : null}
        <Fact
          label={isBuy ? t('copilot.buyAt') : t('copilot.sellAt')}
          value={
            limit === null
              ? t('copilot.marketPrice')
              : isPrediction
                ? formatPredictionPrice(limit)
                : `${fmt(limit)} ${quote}`
          }
        />
        <Fact
          label={
            isPrediction
              ? t('terminal.trade.contracts')
              : t('terminal.trade.amount')
          }
          value={symbol ? `${fmt(order.size)} ${symbol}` : fmt(order.size)}
        />
        {contracts !== null ? (
          <Fact label={t('terminal.trade.contracts')} value={fmt(contracts)} />
        ) : null}
        {total !== null ? (
          <Fact
            label={t('positions.total')}
            value={
              isPrediction
                ? `$${formatOrderTotal(total, 'USD', i18n.language)}`
                : `${formatOrderTotal(total, quote, i18n.language)} ${quote}`
            }
          />
        ) : null}
        {/* With no price to carry the currency, the pair says it. */}
        {limit === null && !isPrediction ? (
          <Fact label={t('positions.pair')} value={pairLabel} />
        ) : null}
        <Fact label={t('accounts.exchange')} value={venue} />
      </dl>

      {order.reason && (
        <p className="mt-3 text-[13.5px] leading-[1.42] text-pretty text-muted-foreground">
          {order.reason}
        </p>
      )}

      {over ? (
        <div className="mt-3">
          <p
            role="status"
            className="flex items-start gap-2 text-[14.5px] leading-[1.42] font-semibold"
          >
            {outcome.success ? (
              <Check className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} />
            ) : null}
            <span className="min-w-0 break-words">
              {outcome.success
                ? isLive
                  ? t('copilot.orderPlaced')
                  : t('copilot.orderPlacedPaper')
                : (reasonOf(outcome) ?? t('terminal.trade.orderFailed'))}
              {outcome.success && outcome.orderId ? (
                <span className="block truncate font-mono text-[12px] font-normal text-muted-foreground">
                  {outcome.orderId}
                </span>
              ) : null}
            </span>
          </p>
          {autoApproved && (
            <div className="mt-2 flex items-center justify-between gap-3 text-[12.5px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Zap className="size-3.5 shrink-0" />
                {t('copilot.autoApprovedNote', { mode: modeName })}
              </span>
              <button
                type="button"
                className="shrink-0 cursor-pointer font-semibold text-foreground underline underline-offset-3"
                onClick={() => takeBack(okFor(mode, order.market))}
              >
                {t('copilot.turnOff')}
              </button>
            </div>
          )}
        </div>
      ) : autoApproved ? (
        <p className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground">
          <Zap className="size-4 shrink-0" />
          {t('copilot.autoApproving', { mode: modeName })}
        </p>
      ) : (
        <div className="mt-3.5">
          {isLive && (
            <p className="mb-2.5 text-[13px] leading-snug">
              {t('copilot.liveOrderWarning')}
            </p>
          )}
          {!agent && paused[mode] ? (
            <p className="mb-3 text-[13px] leading-snug text-pretty text-muted-foreground">
              {t('copilot.askPaused')}
            </p>
          ) : null}
          <OrderLasts
            value={allows}
            onChange={setAllows}
            mode={mode}
            venue={venue}
            disabled={state === 'placing'}
          />
          <div className="grid grid-cols-[auto_1fr] items-start gap-2">
            <Button
              variant="secondary"
              className="h-[46px] px-4 max-md:h-14 max-md:rounded-2xl max-md:px-[18px] max-md:text-base"
              disabled={state === 'placing'}
              onClick={() => {
                if (agent) {
                  agent.onDismiss()
                  return
                }
                track('trade_proposal_decided', {
                  decision: 'rejected',
                  mode,
                  auto_approved: false,
                  grant_paused: paused[mode],
                  allowed: 'once',
                })
                setOutcome({ success: false, error: t('copilot.dismissed') })
                setState('done')
              }}
            >
              {t('common.dismiss')}
            </Button>
            <OrderButton
              key={mode}
              className="assistant-order-button min-w-0"
              label={t('copilot.confirmMode', { mode: modeName })}
              tone={isLive ? order.side : 'paper'}
              holdMs={tradeHoldMs(isLive)}
              alwaysHold={agent !== undefined}
              disabled={!actions}
              sentLabel={
                isLive
                  ? t('terminal.trade.sentTo', { venue })
                  : t('terminal.trade.placedOnPaper')
              }
              hint={t('terminal.trade.gestureAndMoney', {
                gesture: t(
                  gesture === 'hold' || agent
                    ? 'copilot.holdToConfirm'
                    : 'copilot.clickToConfirm',
                ),
                money: isLive
                  ? t('terminal.trade.realMoneyOn', { venue })
                  : t('terminal.trade.noRealMoney'),
              })}
              onConfirm={() => confirm(mode, { allows })}
              onDone={() => setState('done')}
            />
          </div>
          {outcome && !outcome.success ? (
            <p
              role="alert"
              className="mt-2 text-[13px] leading-snug font-semibold break-words"
            >
              {reasonOf(outcome) ?? t('terminal.trade.orderFailed')}
            </p>
          ) : null}
        </div>
      )}
    </div>
  )
}

function Fact({
  label,
  value,
  wide = false,
}: {
  label: string
  value: ReactNode
  wide?: boolean
}) {
  return (
    <div className={cn('min-w-0', wide && 'col-span-2')}>
      <dt className="text-[12px] text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'font-mono text-[14px] leading-[1.35] font-medium tabular-nums',
          wide ? 'break-words' : 'truncate',
        )}
      >
        {value}
      </dd>
    </div>
  )
}

export function CopilotCancelOrderCard({
  cancel,
  onDismiss,
}: {
  cancel: AssistantCancel
  /** What "keep it" does instead of saying so on the card. */
  onDismiss?: () => void
}) {
  const { t } = useTranslation()
  const actions = useCopilotOrderActions()
  const [state, setState] = useState<'idle' | 'working' | 'done'>('idle')
  const [outcome, setOutcome] = useState<OrderOutcome | null>(null)

  const confirm = async () => {
    if (!actions || state !== 'idle') return
    setState('working')
    try {
      setOutcome(await actions.cancelOrder(cancel))
    } catch (err) {
      setOutcome({
        success: false,
        error: err instanceof Error ? err.message : String(err),
      })
    }
    setState('done')
  }

  return (
    <div className="assistant-tile px-3.5 pt-3 pb-3.5 max-md:rounded-[18px] max-md:p-[15px]">
      <p className="text-[14.5px] leading-[1.42] break-words">
        {t('copilot.cancelOrderPrompt', {
          orderId: cancel.orderId,
          pair: cancel.pair,
          market: cancel.market,
        })}
      </p>
      {state === 'done' && outcome ? (
        <p
          role="status"
          className="mt-2.5 flex items-center gap-2 text-[14.5px] font-semibold"
        >
          {outcome.success ? (
            <Check className="size-4 shrink-0" strokeWidth={2.25} />
          ) : null}
          {outcome.success
            ? t('copilot.cancelled')
            : (reasonOf(outcome) ?? t('copilot.cancelFailed'))}
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-[auto_1fr] gap-2">
          <Button
            variant="secondary"
            className="h-[46px] px-4 max-md:h-14 max-md:rounded-2xl max-md:px-[18px] max-md:text-base"
            disabled={state === 'working'}
            onClick={() => {
              if (onDismiss) {
                onDismiss()
                return
              }
              setOutcome({ success: false, error: t('copilot.dismissed') })
              setState('done')
            }}
          >
            {t('copilot.keep')}
          </Button>
          {/* Cream: cancelling moves no money. */}
          <Button
            variant="solid"
            className="h-[46px] max-md:h-14 max-md:rounded-2xl max-md:text-base"
            disabled={state === 'working' || !actions}
            onClick={confirm}
          >
            {state === 'working'
              ? t('copilot.cancelling')
              : t('copilot.confirmCancel')}
          </Button>
        </div>
      )}
    </div>
  )
}
