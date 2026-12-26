// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One step of a workflow in a few characters: "+5%", "15m", "Sell 100%". */
import type { TFunction } from 'i18next'

export type StepLike = {
  id: string
  type: string
  data: Record<string, unknown>
}

/** A typed number the way it was typed: no rounding, thousands grouped. */
export function plainNumber(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 8 })
}

export function percentText(value: number, signed = true): string {
  const text = plainNumber(Math.abs(Number(value.toFixed(2))))
  const sign = value < 0 ? '-' : signed && value > 0 ? '+' : ''
  return `${sign}${text}%`
}

const UNIT_MARK: Partial<Record<string, string>> = {
  seconds: 's',
  minutes: 'm',
  hours: 'h',
}

/** "90 seconds" reads as 1m 30s, "60 minutes" as 1h. */
export function spanMark(ms: number): string {
  const total = Math.round(ms / 1000)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  const parts = [
    hours > 0 ? `${hours}h` : '',
    minutes > 0 ? `${minutes}m` : '',
    seconds > 0 ? `${seconds}s` : '',
  ].filter(Boolean)
  return parts.slice(0, 2).join(' ') || '0s'
}

const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

/** The number a step is about, or '' when it has none. */
export function stepNumber({ type, data }: Omit<StepLike, 'id'>): string {
  switch (type) {
    case 'take-profit':
    case 'stop-loss': {
      const wins = type === 'take-profit'
      const value = num(data.triggerValue, wins ? 5 : 3)
      return data.triggerMode === 'absolute'
        ? plainNumber(value)
        : percentText(wins ? value : -value)
    }
    case 'limit-order': {
      const value = num(data.priceValue, 0)
      if (data.priceMode === 'absolute') return plainNumber(value)
      return data.priceMode === 'offset-absolute'
        ? `${value > 0 ? '+' : ''}${plainNumber(value)}`
        : percentText(value)
    }
    case 'condition': {
      const value = num(data.value, 0)
      return data.conditionType === 'percent-change'
        ? percentText(value)
        : plainNumber(value)
    }
    case 'wait':
      return `${plainNumber(num(data.duration, 5))}${UNIT_MARK[String(data.unit ?? 'seconds')] ?? ''}`
    case 'split':
      return String(num(data.branches, 2))
    default:
      return ''
  }
}

/** How much it trades: "Sell 100%", "Same side 0.5". */
export function stepSize(t: TFunction, step: Omit<StepLike, 'id'>): string {
  const { type, data } = step
  if (type === 'take-profit' || type === 'stop-loss')
    return t('workflows.plan.closes', {
      size: percentText(num(data.sizePercent, 100), false),
    })
  if (type !== 'market-order' && type !== 'limit-order') return ''
  const side = String(data.side ?? 'inherit')
  const size = num(data.size, 100)
  return `${t(`workflows.steps.side.${side}`)} ${
    data.sizeMode === 'absolute' ? plainNumber(size) : percentText(size, false)
  }`
}

/** Everything a step is set to, on one line. */
export function stepSummary(t: TFunction, step: Omit<StepLike, 'id'>): string {
  return [stepNumber(step), stepSize(t, step)].filter(Boolean).join(', ')
}
