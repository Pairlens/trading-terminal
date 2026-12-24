// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An alert while it is being said: every word of its sentence at once, also
 * the ones the sentence does not show right now. Going from "rises above" to
 * "moves" and back finds the level where it was.
 */
import { DEFAULT_SIMPLE_ALERT_CHANNELS } from '@pairlens/notification-engine/simple-alerts'
import type {
  PercentWindow,
  SimpleAlertChannels,
  SimpleAlertKind,
  SimpleAlertSpec,
} from '@pairlens/notification-engine/simple-alerts'

export type AlertWay = 'above' | 'below' | 'either' | 'up' | 'down'

export const ALERT_WAYS: ReadonlyArray<AlertWay> = [
  'above',
  'below',
  'either',
  'up',
  'down',
]

export type AlertDraft = {
  pair: string
  market: string
  way: AlertWay
  /** 0 until there is one. */
  price: number
  percent: number
  window: PercentWindow
  channels: SimpleAlertChannels
}

export const isLevel = (way: AlertWay): way is 'above' | 'below' =>
  way === 'above' || way === 'below'

export function newAlertDraft(
  on: { pair: string; market: string },
  kind: SimpleAlertKind = 'price-level',
): AlertDraft {
  return {
    ...on,
    way: kind === 'price-level' ? 'above' : 'either',
    price: 0,
    percent: 5,
    window: '24h',
    channels: { ...DEFAULT_SIMPLE_ALERT_CHANNELS },
  }
}

export function draftOf(
  spec: SimpleAlertSpec,
  on: { pair: string; market: string },
): AlertDraft {
  const start = newAlertDraft(on, spec.kind)
  return {
    ...start,
    way: spec.direction,
    channels: spec.channels,
    ...(spec.kind === 'price-level'
      ? { price: spec.price }
      : { percent: spec.percent, window: spec.window }),
  }
}

export function specOf(draft: AlertDraft): SimpleAlertSpec {
  const { way, price, percent, window, channels } = draft
  return way === 'above' || way === 'below'
    ? { kind: 'price-level', direction: way, price, channels }
    : { kind: 'percent-move', direction: way, percent, window, channels }
}

export const hasChannel = ({ channels }: AlertDraft): boolean =>
  channels.toast || channels.os || channels.telegram

/** It says where, how much, and how to reach you. */
export function isComplete(draft: AlertDraft): boolean {
  const { pair, way, price, percent } = draft
  return (
    pair.includes('-') &&
    (isLevel(way) ? price > 0 : percent > 0) &&
    hasChannel(draft)
  )
}

/** Without the crumbs of adding and dividing: 0.30000000000000004 is 0.3. */
export const clean = (value: number) => Number(value.toPrecision(10))

/** The distance between the numbers people call round, near this price. */
export function roundStep(price: number): number {
  const least = price * 0.02
  const power = 10 ** Math.floor(Math.log10(least))
  const times = [1, 2, 2.5, 5, 10].find((one) => one * power >= least) ?? 10
  return clean(times * power)
}

/** The next round number on one side, far enough away to be news. */
export function roundLevel(price: number, way: 'above' | 'below'): number {
  if (!(price > 0)) return 0
  const step = roundStep(price)
  const room = price * 0.003
  return clean(
    way === 'above'
      ? Math.ceil((price + room) / step) * step
      : Math.max(Math.floor((price - room) / step) * step, step / 10),
  )
}

/** As fine as the price itself moves, and no finer. */
export function tidyLevel(price: number): number {
  return price > 0 ? Number(price.toPrecision(price >= 1000 ? 6 : 5)) : 0
}

export type LevelIdea = {
  id: 'highest' | 'roundUp' | 'now' | 'roundDown' | 'lowest'
  price: number
}

/** Levels worth a look, from the highest down. */
export function levelIdeas(
  bars: ReadonlyArray<{ high: number; low: number; close: number }>,
): Array<LevelIdea> {
  const now = bars.at(-1)?.close ?? 0
  if (!(now > 0)) return []
  const ideas: Array<LevelIdea> = [
    { id: 'highest', price: Math.max(...bars.map((bar) => bar.high)) },
    { id: 'roundUp', price: roundLevel(now, 'above') },
    { id: 'now', price: now },
    { id: 'roundDown', price: roundLevel(now, 'below') },
    { id: 'lowest', price: Math.min(...bars.map((bar) => bar.low)) },
  ]
  const taken = new Set<number>()
  return ideas
    .map((idea) => ({ ...idea, price: tidyLevel(idea.price) }))
    .filter(({ price }) => price > 0 && !taken.has(price) && taken.add(price))
    .sort((a, b) => b.price - a.price)
}

/** How far the price has to go, in percent. Below zero when it is past it. */
export const awayFrom = (
  level: number,
  price: number,
  way: 'above' | 'below',
): number => ((way === 'above' ? level - price : price - level) / price) * 100
