// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a flow would have caught lately, on the pair it watches.
 *
 * A flow that waits for a candle is counted over the last hundred of them,
 * each a bar as tall as the candle moved, with the condition's percent as two
 * lines to drag. What past candles cannot tell shows the message instead.
 */
import { getStepType } from '@pairlens/notification-engine/step-registry'
import { BellRing } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { AlertChart, AlertCount } from './alert-chart'
import { useAlertReplay } from './use-alert-replay'
import type {
  NotificationBinding,
  NotificationEventPayload,
  NotificationRuleDSL,
  NotificationStepDSL,
} from '@pairlens/notification-engine/types'
import type { AlertBar, Ring } from '@/lib/notifications/rehearsal'
import { PAGE_COLUMN_TITLE } from '@/components/chrome/page-chrome'
import { useScrub } from '@/components/chrome/use-scrub'
import { useNodeData } from '@/components/flow/flow-node'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useInstrumentName } from '@/lib/assistant-core/use-looking-at'
import { spanText } from '@/lib/bots/quote-money'
import { formatTokenPrice } from '@/lib/format-price'
import { shortMoment } from '@/lib/format-time'
import { barMs, sampleMessage } from '@/lib/notifications/rehearsal'
import { timeframeMark } from '@/lib/notifications/step-text'
import { readNumber } from '@/lib/read-number'
import { percentText } from '@/lib/workflows/step-text'

const NOWHERE = { pair: '', market: '' }

export function FlowCatch({
  rule,
  binding,
  className,
}: {
  /** The draft, as it is on the canvas. */
  rule: NotificationRuleDSL
  binding: NotificationBinding | undefined
  className?: string
}) {
  const { t, i18n } = useTranslation()
  const { markets } = useAvailableMarkets()
  const { pair, market } = binding ?? NOWHERE
  const { name } = useInstrumentName(pair, market)
  const replay = useAlertReplay(rule, { pair, market })
  const venue = markets.find((one) => one.value === market)?.label ?? market
  const { plan, rings } = replay
  const event = rule.steps.find(
    (step) => getStepType(step.type)?.category === 'event',
  )

  if (!event || !pair || !plan)
    return (
      <aside className={cn(className, 'p-[18px]')}>
        {!event ? (
          <Quiet>{t('notifications.write.addEvent')}</Quiet>
        ) : !pair ? (
          <Quiet>{t('notifications.write.addPair')}</Quiet>
        ) : (
          <Message event={event} pair={pair} market={market} />
        )}
      </aside>
    )

  const candles =
    event.type === 'candle-close' || event.type === 'signal-generated'
  return (
    <aside className={className}>
      <AlertCount
        state={replay.state}
        count={rings.length}
        title={
          candles
            ? t('notifications.write.timesCandles', {
                count: rings.length,
                candles: plan.bars,
              })
            : t('notifications.write.times', {
                count: rings.length,
                span: spanText(
                  plan.bars * barMs(plan.timeframe),
                  i18n.language,
                ),
              })
        }
        className="px-[18px] pt-[22px]"
      >
        {candles
          ? t('notifications.write.candlesOn', {
              pair: name,
              timeframe: timeframeMark(plan.timeframe),
              venue,
            })
          : t('notifications.write.pairOn', { pair: name, venue })}
      </AlertCount>
      {event.type === 'candle-close' && replay.state === 'ready' ? (
        <CandleMoves
          steps={rule.steps}
          bars={replay.bars}
          rings={rings}
          span={barMs(plan.timeframe)}
        />
      ) : event.type === 'price-alert' ? (
        <LevelChart event={event} replay={replay} pair={name} venue={venue} />
      ) : (
        <AlertChart
          replay={replay}
          pair={name}
          venue={venue}
          className="mx-[18px] my-4"
        />
      )}
      <LastRings rings={rings} />
    </aside>
  )
}

const Quiet = ({ children }: { children: string }) => (
  <p className="text-[13.5px] leading-[1.45] text-pretty text-muted-foreground">
    {children}
  </p>
)

function LevelChart({
  event,
  ...chart
}: Omit<Parameters<typeof AlertChart>[0], 'level'> & {
  event: NotificationStepDSL
}) {
  const { onStart, write } = useNodeData(event.id)
  return (
    <AlertChart
      {...chart}
      className="mx-[18px] my-4"
      level={{
        price: Number(event.data.price) || 0,
        way: event.data.direction === 'below' ? 'below' : 'above',
        onStart,
        onChange: (price) => write({ price }),
      }}
    />
  )
}

/** The last few, newest first. */
function LastRings({ rings }: { rings: ReadonlyArray<Ring> }) {
  const { i18n } = useTranslation()
  if (rings.length === 0) return null
  return (
    <ul className="grid shrink-0 gap-1.5 p-3 pt-0">
      {rings
        .slice(-3)
        .reverse()
        .map(({ at, payload }) => {
          const change = payload.data.percentChange
          return (
            <li
              key={at}
              className="flex h-[34px] items-center gap-2.5 rounded-chip bg-well px-2.5 text-[13px] text-muted-foreground"
            >
              <BellRing
                className="size-4 text-(--section)"
                strokeWidth={2.25}
              />
              <span className="min-w-0 flex-1 truncate">
                {shortMoment(at, i18n.language)}
              </span>
              <b className="font-display text-[15px] font-semibold text-foreground tabular-nums">
                {typeof change === 'number'
                  ? percentText(change)
                  : formatTokenPrice(payload.price ?? 0)}
              </b>
            </li>
          )
        })}
    </ul>
  )
}

// ── What candles cannot tell ─────────────────────────────────────────

function Message({
  event,
  pair,
  market,
}: {
  event: NotificationStepDSL
  pair: string
  market: string
}) {
  const { t } = useTranslation()
  const message = sampleMessage([event], { pair, market })
  const { type } = event
  return (
    <>
      <h2 className={cn(PAGE_COLUMN_TITLE, 'mb-3')}>
        {t('notifications.write.reaches')}
      </h2>
      {message ? (
        <div className="mb-3 rounded-xl bg-(--section) px-3.5 py-3 text-[13px] leading-[1.4] text-ink">
          <b className="block font-display text-[15px] font-semibold tracking-[-0.02em]">
            {message.title}
          </b>
          {message.body}
        </div>
      ) : null}
      <Quiet>
        {t(
          type === 'order-executed'
            ? 'notifications.write.whyOrders'
            : type === 'indicator-alert'
              ? 'notifications.write.whyIndicators'
              : 'notifications.write.whyOthers',
        )}
      </Quiet>
    </>
  )
}

// ── Candles, by how much they moved ──────────────────────────────────

const moved = (bar: AlertBar) =>
  bar.open > 0 ? (bar.close / bar.open - 1) * 100 : 0

function CandleMoves({
  steps,
  bars,
  rings,
  span,
}: {
  steps: ReadonlyArray<NotificationStepDSL>
  bars: ReadonlyArray<AlertBar>
  rings: ReadonlyArray<Ring>
  /** How long a candle lasts. */
  span: number
}) {
  const { t } = useTranslation()
  const [held, setHeld] = useState<number | null>(null)
  const condition = steps.find((step) => step.type === 'percent-change')
  const percent = Math.abs(Number(condition?.data.percent)) || 0
  const direction = condition?.data.direction
  const rang = useMemo(() => new Set(rings.map((ring) => ring.index)), [rings])

  const moves = bars.map(moved)
  const high = held ?? Math.max(...moves.map(Math.abs), percent, 0.05) * 1.16
  const y = (percentage: number) => 50 - (percentage / high) * 50

  // A flow may only be awake for some hours: those candles stand on a band.
  const hours = steps.filter((step) => step.type === 'time-window')
  const awake = (bar: AlertBar) =>
    hours.every(
      ({ type, data }) =>
        getStepType(type)?.evaluate?.(data, NO_PAYLOAD, bar.ts + span) ?? true,
    )
  const counted = moves.filter(
    (move, index) =>
      awake(bars[index]) &&
      (direction === 'up' ? move > 0 : direction === 'down' ? move < 0 : true),
  )
  const biggest = counted.reduce(
    (most, move) => (Math.abs(move) > Math.abs(most) ? move : most),
    0,
  )
  const lower = Math.floor(Math.abs(biggest) * 10) / 10

  return (
    <>
      <div className="relative my-4 min-h-[180px] flex-1">
        <svg
          viewBox={`0 0 ${bars.length} 100`}
          preserveAspectRatio="none"
          aria-hidden
          className="absolute inset-0 size-full"
        >
          {hours.length > 0
            ? bars.map((bar, index) =>
                awake(bar) ? (
                  <rect
                    key={bar.ts}
                    x={index}
                    width={1.02}
                    height={100}
                    fill="var(--section)"
                    opacity={0.13}
                  />
                ) : null,
              )
            : null}
          {moves.map((move, index) => (
            <path
              key={bars[index].ts}
              d={`M${index + 0.5} ${move >= 0 ? 49.4 : 50.6}V${
                Math.abs(y(move) - 50) < 1.2
                  ? move >= 0
                    ? 48.8
                    : 51.2
                  : y(move)
              }`}
              stroke={rang.has(index) ? 'var(--section)' : 'var(--lip)'}
              strokeWidth={rang.has(index) ? 0.9 : 0.72}
            />
          ))}
        </svg>
        {condition
          ? ([1, -1] as const).map((sign) =>
              direction === (sign > 0 ? 'down' : 'up') ? null : (
                <Threshold
                  key={sign}
                  step={condition}
                  percent={percent}
                  sign={sign}
                  top={y(percent * sign)}
                  high={high}
                  onHold={setHeld}
                />
              ),
            )
          : null}
      </div>
      {condition && rings.length === 0 && percent > Math.abs(biggest) ? (
        <Lower step={condition} to={lower}>
          {biggest === 0
            ? t('notifications.write.noneInHours')
            : t('notifications.write.biggest', { move: percentText(biggest) })}
        </Lower>
      ) : null}
    </>
  )
}

/** A clock is all a time window looks at. */
const NO_PAYLOAD: NotificationEventPayload = {
  eventType: 'candle-close',
  timestamp: 0,
  data: {},
}

function Lower({
  step,
  to,
  children,
}: {
  step: NotificationStepDSL
  to: number
  children: string
}) {
  const { t } = useTranslation()
  const { change } = useNodeData(step.id)
  return (
    <div className="grid shrink-0 gap-2.5 p-3 pt-0">
      <Quiet>{children}</Quiet>
      {to > 0 ? (
        <Button
          variant="secondary"
          size="lg"
          onClick={() => change({ percent: to })}
        >
          {t('notifications.write.lowerTo', {
            percent: percentText(to, false),
          })}
        </Button>
      ) : null}
    </div>
  )
}

function Threshold({
  step,
  percent,
  sign,
  top,
  high,
  onHold,
}: {
  step: NotificationStepDSL
  percent: number
  sign: 1 | -1
  top: number
  /** The percent at the edge of the drawing. */
  high: number
  onHold: (high: number | null) => void
}) {
  const { t } = useTranslation()
  const { onStart, write } = useNodeData(step.id)
  const grain = high > 4 ? 0.1 : 0.05
  const { typing, handle, field } = useScrub({
    label: t('notifications.node.percent'),
    value: percent * sign,
    text: percentText(percent * sign),
    read: (typed) => {
      const next = readNumber(typed)
      return next === null ? null : Math.abs(next) * sign
    },
    step: grain,
    min: sign > 0 ? grain : -high,
    max: sign > 0 ? high : -grain,
    soft: true,
    axis: 'y',
    pixels: (element) =>
      ((element.parentElement?.clientHeight ?? 400) * grain) / (high * 2),
    onStart,
    onChange: (next, held) => {
      if (held) onHold(high)
      write({ percent: Math.max(0.01, Math.abs(next)) })
    },
    onDragged: () => onHold(null),
  })
  return (
    <>
      <i
        className="absolute inset-x-0 h-1 -translate-y-1/2 bg-solid"
        style={{ top: `${top}%` }}
      />
      <div
        {...handle}
        title={t('flow.dragToChange')}
        className="absolute right-3 z-[2] flex h-7 -translate-y-1/2 cursor-ns-resize touch-none items-center rounded-[9px] bg-solid px-2.5 text-[14px] font-semibold text-solid-foreground tabular-nums outline-hidden select-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ top: `${top}%` }}
      >
        {typing ? (
          <input {...field} className="w-14 bg-transparent outline-hidden" />
        ) : (
          percentText(percent * sign)
        )}
      </div>
    </>
  )
}
