// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An alert in a few words: "Rises above 50,000". */
import { levelPriceOf } from '@pairlens/notification-engine/line-touch'
import {
  lineAlertName,
  readLineAlert,
  readSimpleAlert,
  simpleAlertName,
} from '@pairlens/notification-engine/simple-alerts'
import type { LineTouchData } from '@pairlens/notification-engine/line-touch'
import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'
import type { TFunction } from 'i18next'

import { plainNumber } from '@/lib/workflows/step-text'

export function sayAlert(t: TFunction, spec: SimpleAlertSpec): string {
  if (spec.kind === 'price-level')
    return t(`notifications.list.${spec.direction}`, {
      price: plainNumber(spec.price),
    })
  return t(`notifications.list.${spec.direction}`, {
    percent: `${plainNumber(spec.percent)}%`,
    window: spec.window,
  })
}

/** An alert on something drawn: "Reaches the line you drew". */
export function sayLine(t: TFunction, line: LineTouchData): string {
  const { name, drawing } = line
  const price = levelPriceOf(line)
  if (name) return t('notifications.list.reachesNamed', { name })
  if (price !== null)
    return t('notifications.list.reachesPrice', { price: plainNumber(price) })
  if (drawing === 'fibonacci') return t('notifications.list.reachesLevel')
  if (drawing === 'channel') return t('notifications.list.reachesChannel')
  return t('notifications.list.reachesLine')
}

export type AlertWords = {
  text: string
  /** The name nobody chose. A list has a better way to say the same. */
  isGenerated: (name: string, pair: string) => boolean
}

/** What an alert waits for. Null for a flow, which only has its name. */
export function alertWords(
  t: TFunction,
  rule: NotificationRuleDSL,
): AlertWords | null {
  const spec = readSimpleAlert(rule)
  if (spec)
    return {
      text: sayAlert(t, spec),
      isGenerated: (name, pair) => name === simpleAlertName(spec, pair),
    }
  const line = readLineAlert(rule)
  if (line)
    return {
      text: sayLine(t, line),
      isGenerated: (name, pair) => name === lineAlertName(line, pair),
    }
  return null
}

/**
 * What to call a rule: an alert by what it waits for, a flow or an alert
 * somebody named by that name. `pairs` are the ones it watches.
 */
export function ruleTitle(
  t: TFunction,
  rule: NotificationRuleDSL,
  pairs: ReadonlyArray<string>,
): { text: string; pair?: string } {
  const words = alertWords(t, rule)
  const pair = words && pairs.find((one) => words.isGenerated(rule.name, one))
  return words && pair ? { text: words.text, pair } : { text: rule.name }
}
