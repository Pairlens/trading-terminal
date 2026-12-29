// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How often an alert would have rung, on candles that already happened.
 *
 * Nothing here decides anything: the events the live subscriptions would have
 * sent are put together again from candles and given to the engine's own
 * evaluator, conditions, crossings and cooldown included. So an alert that
 * says "3 times in the last 7 days" is the alert that runs.
 *
 * Between the four prices of a candle nobody knows the way the price took. It
 * is walked the usual way: a candle that closed higher went down first, one
 * that closed lower went up first.
 */
import {
  evaluateRule,
  matchesEventFilter,
} from '@pairlens/notification-engine/evaluator'
import {
  linePriceAt,
  readLineTouch,
} from '@pairlens/notification-engine/line-touch'
import {
  PERCENT_WINDOW_BASE_TIMEFRAME,
  PERCENT_WINDOW_MS,
  isPercentWindow,
} from '@pairlens/notification-engine/simple-alerts'
import { getStepType } from '@pairlens/notification-engine/step-registry'
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import { computeSignals } from '@pairlens/strategy-engine'
import type {
  NotificationEventPayload,
  NotificationMessage,
  NotificationRuleDSL,
  NotificationStepDSL,
} from '@pairlens/notification-engine/types'

export type AlertBar = {
  ts: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/** What an alert is, without the parts that do not change when it rings. */
export type AlertRule = Pick<NotificationRuleDSL, 'steps' | 'edges'> & {
  cooldown?: number
}

export type Ring = {
  /** The candle it rang in. */
  index: number
  /** For a move: the candle it is measured from. */
  from: number
  /** When it would have reached you. */
  at: number
  payload: NotificationEventPayload
  message: NotificationMessage
}

/** Which candles a replay needs, and over how many of them it counts. */
export type RehearsalPlan = {
  event: NotificationStepDSL
  timeframe: string
  /** The candles that count. */
  bars: number
  /** The ones before them, which it needs to know where the price was. */
  before: number
}

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** A flow counts candles, an alert counts days. */
export const FLOW_BARS = 100
/** What the live subscription keeps per market, and so what a signal sees. */
const SIGNAL_BARS = 200

const TIMEFRAMES: Partial<Record<string, number>> = TIMEFRAME_TO_MS
export const barMs = (timeframe: string): number =>
  TIMEFRAMES[timeframe] ?? HOUR

/**
 * What it takes to replay a rule, or null when candles cannot tell: an order
 * of yours, or a condition of an indicator, is not in them.
 */
export function rehearsalPlan(
  steps: ReadonlyArray<NotificationStepDSL>,
): RehearsalPlan | null {
  for (const event of steps) {
    const { type, data } = event
    if (
      type === 'price-alert' ||
      (type === 'line-touch' && readLineTouch(data))
    )
      return { event, timeframe: '1h', bars: 7 * 24, before: 1 }
    if (type === 'candle-close' || type === 'signal-generated')
      return {
        event,
        timeframe: String(data.timeframe ?? '1h'),
        bars: FLOW_BARS,
        before: type === 'signal-generated' ? SIGNAL_BARS : 0,
      }
    if (type === 'percent-move' && isPercentWindow(data.window)) {
      const timeframe = PERCENT_WINDOW_BASE_TIMEFRAME[data.window]
      const window = PERCENT_WINDOW_MS[data.window]
      // A week of one-minute candles is ten thousand of them, for a move
      // that is over in five. A day says as much.
      const span = timeframe === '1m' ? DAY : 7 * DAY
      return {
        event,
        timeframe,
        bars: span / barMs(timeframe),
        before: window / barMs(timeframe) + 1,
      }
    }
  }
  return null
}

/** The way through one candle, from its first price to its last. */
function walk(bar: AlertBar): Array<number> {
  return bar.close >= bar.open
    ? [bar.open, bar.low, bar.high, bar.close]
    : [bar.open, bar.high, bar.low, bar.close]
}

/** From one price to the next, stopping at every level in between. */
function* stops(from: number, to: number, levels: Array<number>) {
  const low = Math.min(from, to)
  const high = Math.max(from, to)
  const between = levels.filter((level) => level > low && level < high)
  between.sort((a, b) => (to >= from ? a - b : b - a))
  yield* between
  yield to
}

const number = (value: unknown): number => {
  const read = Number(value)
  return Number.isFinite(read) ? read : 0
}

/** Every price these steps wait for, which for a slanted line moves. */
function levelsOf(steps: ReadonlyArray<NotificationStepDSL>) {
  const fixed = steps
    .filter(({ type }) => type === 'price-alert')
    .map(({ data }) => number(data.price))
  const drawn = steps.flatMap(({ type, data }) =>
    type === 'line-touch' ? (readLineTouch(data) ?? []) : [],
  )
  return (at: number): Array<number> => [
    ...fixed,
    ...drawn.flatMap(({ lines, isLog }) =>
      lines.flatMap((line) => linePriceAt(line, at, isLog) ?? []),
    ),
  ]
}

/**
 * Play the candles to a rule. `bars` may start before the ones that count;
 * the rings point into what came back, which holds only those.
 */
export function rehearse(
  rule: AlertRule,
  bars: ReadonlyArray<AlertBar>,
  { pair, market }: { pair: string; market: string },
): { bars: Array<AlertBar>; rings: Array<Ring> } | null {
  const plan = rehearsalPlan(rule.steps)
  if (!plan) return null
  const { event, timeframe } = plan
  const span = barMs(timeframe)
  const first = Math.max(0, bars.length - plan.bars)
  const watched = rule.steps.filter((step) => step.type === event.type)
  const whole: NotificationRuleDSL = {
    version: 1,
    id: 'rehearsal',
    name: '',
    createdAt: 0,
    updatedAt: 0,
    steps: rule.steps,
    edges: rule.edges,
  }
  const binding = {
    id: 'rehearsal',
    ruleId: 'rehearsal',
    pair,
    market,
    enabled: true,
    createdAt: 0,
  }
  const quiet = (rule.cooldown ?? 0) * 1000
  const rings: Array<Ring> = []
  let last = -Infinity

  const tell = (
    index: number,
    at: number,
    payload: Pick<NotificationEventPayload, 'price' | 'prevPrice' | 'data'>,
    from = index,
  ) => {
    if (index < first || at - last < quiet) return
    const told: NotificationEventPayload = {
      ...payload,
      eventType: event.type,
      timestamp: at,
      pair,
      market,
    }
    // Most prices match no event at all, and asking that is cheap.
    if (!watched.some((step) => matchesEventFilter(step, told))) return
    const { shouldFire, message } = evaluateRule(whole, binding, told, at)
    if (!shouldFire || !message) return
    last = at
    rings.push({
      index: index - first,
      from: Math.max(0, from - first),
      at,
      payload: told,
      message: { ...message, timestamp: at },
    })
  }

  if (event.type === 'price-alert' || event.type === 'line-touch') {
    const levelsAt = levelsOf(watched)
    let price = bars.at(0)?.open ?? 0
    let prevAt = bars.at(0)?.ts ?? 0
    bars.forEach((bar, index) => {
      walk(bar).forEach((next, leg) => {
        const at = bar.ts + (span * leg) / 4
        for (const stop of stops(price, next, levelsAt(at))) {
          tell(index, at, { price: stop, prevPrice: price, data: { prevAt } })
          price = stop
          prevAt = at
        }
      })
    })
  } else if (event.type === 'percent-move') {
    const window = String(event.data.window)
    const back = Math.round(
      (isPercentWindow(window) ? PERCENT_WINDOW_MS[window] : span) / span,
    )
    const moves = watched.flatMap((step) => {
      const percent = Math.abs(number(step.data.percent)) + 1e-9
      return [percent, -percent]
    })
    let price = 0
    let before: number | undefined
    for (let index = back; index < bars.length; index += 1) {
      const base = bars[index - back].close
      if (!(base > 0)) continue
      const levels = moves.map((move) => base * (1 + move / 100))
      price ||= bars[index].open
      walk(bars[index]).forEach((next, leg) => {
        for (const stop of stops(price, next, levels)) {
          const change = (stop / base - 1) * 100
          if (before !== undefined)
            tell(
              index,
              bars[index].ts + (span * leg) / 4,
              {
                price: stop,
                data: {
                  window,
                  percentChange: change,
                  prevPercentChange: before,
                },
              },
              index - back,
            )
          before = change
          price = stop
        }
      })
    }
  } else {
    let run = ''
    for (let index = first; index < bars.length; index += 1) {
      const bar = bars[index]
      const data: Record<string, unknown> = {
        timeframe,
        percentChange: bar.open > 0 ? (bar.close / bar.open - 1) * 100 : 0,
      }
      if (event.type === 'signal-generated') {
        const signal = computeSignals(
          bars.slice(Math.max(0, index + 1 - SIGNAL_BARS), index + 1),
        )
        const now = signal ? `${signal.strategy}:${signal.direction}` : ''
        const same = now === run
        run = now
        // One run of the same signal is one piece of news.
        if (!signal || same) continue
        data.signalType = signal.strategy
        data.direction = signal.direction
        data.confidence = signal.confidence
        data.regime = signal.regime
      }
      tell(index, bar.ts + span, { price: bar.close, data })
    }
  }

  return { bars: bars.slice(first), rings }
}

/** What the message would say now, for something candles cannot replay. */
export function sampleMessage(
  steps: ReadonlyArray<NotificationStepDSL>,
  { pair, market, price }: { pair: string; market: string; price?: number },
): Pick<NotificationMessage, 'title' | 'body'> | null {
  const event = steps.find(
    (step) => getStepType(step.type)?.category === 'event',
  )
  if (!event) return null
  const { data, type } = event
  const change =
    Math.abs(number(data.percent)) * (data.direction === 'down' ? -1 : 1)
  const said = getStepType(type)?.formatMessage?.(data, {
    eventType: type,
    timestamp: Date.now(),
    pair,
    market,
    price:
      type === 'price-alert' || type === 'line-touch'
        ? levelsOf([event])(Date.now()).at(0)
        : price,
    data: {
      ...data,
      side: data.side === 'sell' ? 'sell' : 'buy',
      status:
        data.status === 'partially_filled' ? 'partially_filled' : 'filled',
      percentChange: change,
    },
  })
  return said ? { title: said.title, body: said.body } : null
}
