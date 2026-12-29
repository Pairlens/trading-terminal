// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The alerts of the pair on screen, each at its distance from the price.
 *
 * The same alerts the bell keeps: made here they show there, and the other way
 * round. What is not one price (a move in an hour, a whole flow) stays there.
 */
import { useMemo, useState } from 'react'
import { Bell, BellRing, Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { levelPriceOf } from '@pairlens/notification-engine/line-touch'
import {
  readLineAlert,
  readSimpleAlert,
} from '@pairlens/notification-engine/simple-alerts'
import { cn } from '@pairlens/ui/lib/utils'
import {
  Foot,
  ForPair,
  Nothing,
  Waiting,
  readLevel,
  readPrice,
  useCoinName,
  useHeight,
} from './kit'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'
import type { FormEvent } from 'react'
import type { OnPair } from './kit'
import { PICK } from '@/components/chrome/picks'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { useCalmPrice } from '@/hooks/use-calm-price'
import { useDayStats } from '@/hooks/use-day-stats'
import { clockTime } from '@/lib/format-time'
import { ladderHeight, placeRungs } from '@/lib/market-read/alert-ladder'
import { tidyPrice } from '@/lib/market-read/position-plan'
import { normalizePairKey } from '@/lib/pairs'
import { readNumber } from '@/lib/read-number'
import { useNotificationLogStore } from '@/stores/notification-log-store'
import { useNotificationStore } from '@/stores/notification-store'
import { usePairUnavailable } from '@/stores/pair-availability-store'

const DAY_MS = 86_400_000

type PairAlert = {
  id: string
  /** Takes it off this pair, and only this one. */
  remove: () => void
  price: number
  /** Switched off in the alerts page. */
  off: boolean
  /** When it last rang, if that was today. */
  rang: number | null
}

export function AlertsPane() {
  return <ForPair>{(on) => <Alerts {...on} />}</ForPair>
}

function Alerts({ market, pairKey }: OnPair) {
  const { t } = useTranslation()
  const coin = useCoinName(market, pairKey)
  const price = useCalmPrice(market, pairKey)
  const unavailable = usePairUnavailable(market, pairKey)
  const alerts = usePairAlerts(market, pairKey)
  const day = useDayStats(market, normalizePairKey(pairKey))
  const waiting = alerts.filter(({ off, rang }) => !off && rang === null).length

  if (price === null) {
    return unavailable ? (
      <Nothing
        body={t('marketRead.alerts.noneBody')}
        title={t('marketRead.alerts.noneTitle', { coin })}
      />
    ) : (
      <Waiting rows={4} />
    )
  }

  const add = (at: number) => {
    if (!(at > 0) || alerts.some((one) => one.price === at)) return
    useNotificationStore.getState().createPriceAlertRule({
      pair: normalizePairKey(pairKey),
      market,
      price: at,
      direction: at >= price ? 'above' : 'below',
    })
  }
  const ideas = [
    { label: t('marketRead.alerts.dayHigh'), price: day?.high ?? null },
    { label: t('marketRead.alerts.dayLow'), price: day?.low ?? null },
    {
      label: t('marketRead.alerts.percentUp', { percent: 5 }),
      price: tidyPrice(price * 1.05),
    },
    {
      label: t('marketRead.alerts.percentDown', { percent: 5 }),
      price: tidyPrice(price * 0.95),
    },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('marketRead.alerts.waiting', { count: waiting })}
      </PaneHeaderMetric>
      <NewAlert coin={coin} onAdd={add} price={price} />
      <div className="-ml-0.5 mt-1.5 mb-1 flex shrink-0 flex-wrap gap-0.5">
        {ideas.map((idea) =>
          idea.price === null ? null : (
            <button
              className={cn(PICK, 'px-2')}
              disabled={alerts.some((one) => one.price === idea.price)}
              key={idea.label}
              onClick={() => add(idea.price ?? 0)}
              title={readPrice(idea.price)}
              type="button"
            >
              {idea.label}
            </button>
          ),
        )}
      </div>
      <Ladder alerts={alerts} price={price} />
      <Foot className="mt-1">{t('marketRead.alerts.foot')}</Foot>
    </div>
  )
}

function NewAlert({
  coin,
  price,
  onAdd,
}: {
  coin: string
  price: number
  onAdd: (price: number) => void
}) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const at = readNumber(typed)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (at === null || !(at > 0)) return
    onAdd(at)
    setTyped('')
  }
  return (
    <form
      className="@container flex shrink-0 items-center gap-2 rounded-[11px] bg-well p-1.5 pl-3 focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset"
      onSubmit={submit}
    >
      {/* The words go on top when a price no longer fits beside them. */}
      <label className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-[12.5px] text-muted-foreground">
        <span className="shrink-0 pt-1 @min-[300px]:pt-0">
          {t('marketRead.alerts.tellMe', { coin })}
        </span>
        <input
          autoComplete="off"
          className="h-8 w-0 min-w-24 flex-1 bg-transparent font-display text-[19px] font-semibold tracking-[-0.03em] text-foreground tabular-nums outline-hidden placeholder:text-muted-foreground/60"
          inputMode="decimal"
          onChange={(event) => setTyped(event.target.value)}
          placeholder={readLevel(tidyPrice(price * 1.02))}
          value={typed}
        />
      </label>
      <button
        aria-label={t('marketRead.alerts.set')}
        className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-[8px] bg-field-orange text-ink transition-transform active:translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden"
        type="submit"
      >
        <Plus aria-hidden className="size-4" strokeWidth={2.5} />
      </button>
    </form>
  )
}

function Ladder({
  alerts,
  price,
}: {
  alerts: Array<PairAlert>
  price: number
}) {
  const { t, i18n } = useTranslation()
  const [ref, height] = useHeight()
  const tall = Math.max(height, ladderHeight(alerts, price))
  const at = placeRungs(alerts, price, tall)
  return (
    <div className="no-scrollbar min-h-32 flex-1 overflow-y-auto" ref={ref}>
      <ul className="relative" style={{ height: tall }}>
        <li
          aria-hidden
          className="absolute inset-y-1 left-3 w-0.5 rounded-full bg-raised"
        />
        {alerts.map((alert) => {
          const away = (alert.price / price - 1) * 100
          const rang = alert.rang !== null
          const Icon = rang ? BellRing : Bell
          return (
            <li
              className={cn(
                'group read-new absolute inset-x-0 grid h-[30px] -translate-y-1/2 grid-cols-[26px_auto_1fr_auto] items-center gap-2.5 transition-[top] duration-500 ease-settle motion-reduce:transition-none',
                rang &&
                  'rounded-[11px] rounded-l-full bg-field-orange pr-1 text-ink',
                alert.off && 'opacity-50',
              )}
              key={alert.id}
              style={{ top: at.get(alert.id) }}
            >
              <span
                className={cn(
                  'grid place-items-center rounded-full',
                  rang
                    ? 'ml-1 size-[22px] bg-ink text-field-orange'
                    : 'size-[26px] bg-raised ring-3 ring-card',
                )}
              >
                <Icon
                  aria-hidden
                  className={cn('size-3.5', rang && 'read-ring')}
                  strokeWidth={2.25}
                />
              </span>
              <b className="font-mono text-[13px] font-semibold tabular-nums">
                {readPrice(alert.price)}
              </b>
              <span
                className={cn(
                  'truncate text-xs',
                  !rang && 'text-muted-foreground',
                )}
              >
                {alert.rang !== null
                  ? t('marketRead.alerts.rangAt', {
                      time: clockTime(alert.rang, i18n.language),
                    })
                  : alert.off
                    ? t('marketRead.alerts.off')
                    : t(
                        away >= 0
                          ? 'marketRead.alerts.above'
                          : 'marketRead.alerts.below',
                        { percent: Math.abs(away).toFixed(1) },
                      )}
              </span>
              <button
                aria-label={t('marketRead.alerts.remove', {
                  price: readPrice(alert.price),
                })}
                className={cn(
                  'grid size-[26px] cursor-pointer place-items-center rounded-[7px] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden pointer-coarse:opacity-100',
                  !rang && 'text-muted-foreground hover:text-foreground',
                )}
                onClick={alert.remove}
                type="button"
              >
                <X aria-hidden className="size-3.5" />
              </button>
            </li>
          )
        })}
        <li className="absolute top-1/2 left-0 flex h-8 -translate-y-1/2 items-center gap-1.5 rounded-[9px] bg-foreground px-3 text-background">
          <b className="font-mono text-sm font-semibold tabular-nums">
            {readPrice(price)}
          </b>
          <span className="text-xs">{t('marketRead.now')}</span>
        </li>
      </ul>
    </div>
  )
}

/** The one price an alert waits for, set by hand or by a horizontal line. */
function levelOf(rule: NotificationRuleDSL): number | null {
  const spec = readSimpleAlert(rule)
  if (spec) return spec.kind === 'price-level' ? spec.price : null
  const line = readLineAlert(rule)
  return line && levelPriceOf(line)
}

/** The price alerts that watch this pair on this venue. */
function usePairAlerts(market: string, pairKey: string): Array<PairAlert> {
  const rules = useNotificationStore((s) => s.rules)
  const bindings = useNotificationStore((s) => s.bindings)
  const entries = useNotificationLogStore((s) => s.entries)
  return useMemo(() => {
    const pair = normalizePairKey(pairKey)
    const here = bindings.filter(
      (one) => one.market === market && normalizePairKey(one.pair) === pair,
    )
    const today = Date.now() - DAY_MS
    return here.flatMap((binding) => {
      const rule = rules.find(({ id }) => id === binding.ruleId)
      if (!rule) return []
      const price = levelOf(rule)
      if (price === null) return []
      const last = entries.find(
        (entry) =>
          entry.ruleId === rule.id &&
          entry.event !== 'test' &&
          entry.timestamp > today,
      )
      return [
        {
          id: binding.id,
          remove: () => {
            const store = useNotificationStore.getState()
            // One alert can watch several pairs, and the others keep theirs.
            if (store.getBindingsForRule(rule.id).length > 1) {
              store.removeBinding(binding.id)
            } else store.deleteRule(rule.id)
          },
          price,
          off: rule.enabled === false || !binding.enabled,
          rang: last?.timestamp ?? null,
        },
      ]
    })
  }, [bindings, entries, market, pairKey, rules])
}
