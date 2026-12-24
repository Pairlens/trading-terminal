// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An alert in a few words: "Rises above 50,000". */
import {
  readSimpleAlert,
  simpleAlertName,
} from '@pairlens/notification-engine/simple-alerts'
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

/** The name nobody chose. A list has a better way to say the same. */
export const isGeneratedName = (
  name: string,
  spec: SimpleAlertSpec,
  pair: string,
): boolean => name === simpleAlertName(spec, pair)

/**
 * What to call a rule: an alert by what it waits for, a flow or an alert
 * somebody named by that name. `pairs` are the ones it watches.
 */
export function ruleTitle(
  t: TFunction,
  rule: NotificationRuleDSL,
  pairs: ReadonlyArray<string>,
): { text: string; pair?: string } {
  const spec = readSimpleAlert(rule)
  const pair =
    spec && pairs.find((one) => isGeneratedName(rule.name, spec, one))
  return spec && pair ? { text: sayAlert(t, spec), pair } : { text: rule.name }
}
