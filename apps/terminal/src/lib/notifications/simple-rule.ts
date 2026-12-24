// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  buildSimpleAlertGraph,
  simpleAlertCooldownSeconds,
} from '@pairlens/notification-engine/simple-alerts'
import type { SimpleAlertSpec } from '@pairlens/notification-engine/simple-alerts'
import type { AlertRule } from '@/lib/notifications/rehearsal'

/**
 * A simple alert as the rule it would be. One with every channel switched off
 * reaches nobody, yet how often it would have rung is still worth knowing.
 */
export function simpleRule(spec: SimpleAlertSpec): AlertRule {
  return {
    ...buildSimpleAlertGraph({
      ...spec,
      channels: { toast: true, os: false, telegram: false },
    }),
    cooldown: simpleAlertCooldownSeconds(spec),
  }
}
