// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Send an alert once, now, to see that it reaches you. */
import {
  dispatchNotification,
  evaluateRule,
} from '@pairlens/notification-engine/evaluator'
import { getStepType } from '@pairlens/notification-engine/step-registry'
import type { ChannelDeliveryResult } from '@pairlens/notification-engine/evaluator'
import type {
  NotificationEventPayload,
  NotificationRuleDSL,
} from '@pairlens/notification-engine/types'
import i18n from '@/lib/i18n'
import { testPayload } from '@/lib/notifications/test-payload'
import { useNotificationLogStore } from '@/stores/notification-log-store'

export type TestTarget = {
  pair: string
  market: string
  /**
   * The last time it would have rung. Sending that again shows the message
   * as it would have come, and conditions judge what they would have judged.
   */
  last?: { payload: NotificationEventPayload; at: number }
  /** The price now, for an alert that never rang. */
  price?: number
}

/**
 * Fire a rule once, to its real channels. Neither the cooldown nor the switch
 * holds it back, so it can be tried before it is armed.
 */
export async function sendTestNotification(
  rule: NotificationRuleDSL,
  { pair, market, last, price }: TestTarget,
): Promise<{ ok: boolean; deliveries: Array<ChannelDeliveryResult> }> {
  const event = rule.steps.find(
    (step) => getStepType(step.type)?.category === 'event',
  )
  if (!event) return { ok: false, deliveries: [] }

  const binding = {
    id: 'test-binding',
    ruleId: rule.id,
    pair,
    market,
    enabled: true,
    createdAt: Date.now(),
  }
  const armed = { ...rule, enabled: true }
  const made = last?.payload ?? testPayload(event, pair, market, price)
  const real = evaluateRule(armed, binding, made, last?.at)
  // An invented event may not get past a condition, and whether the message
  // arrives is what a test is about: then it goes straight to the channels.
  const { message, channelSteps } = real.shouldFire
    ? real
    : evaluateRule(
        {
          ...armed,
          edges: rule.steps
            .filter((step) => getStepType(step.type)?.category === 'channel')
            .map((step) => ({
              id: step.id,
              source: event.id,
              target: step.id,
            })),
        },
        binding,
        testPayload(event, pair, market, price),
      )
  if (!message) return { ok: false, deliveries: [] }

  const told = {
    ...message,
    title: i18n.t('notifications.testTitle', { title: message.title }),
  }
  const deliveries = await dispatchNotification(told, channelSteps)
  useNotificationLogStore.getState().append({
    id: crypto.randomUUID(),
    ruleId: rule.id,
    ruleName: rule.name,
    title: told.title,
    body: told.body,
    severity: told.severity,
    timestamp: Date.now(),
    channels: channelSteps.map(({ def }) => def.type),
    deliveries,
    event: 'test',
    pair,
  })
  return { ok: deliveries.every(({ ok }) => ok), deliveries }
}
