// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A person lets an agent place orders without asking. Called from the card of
 * an order and from Settings, and from nothing an agent can reach:
 * `trade-alone.test.ts` reads the source for that.
 */
import { letTradeAlone } from './connected'
import type { ConnectedAgent } from './connected'
import type { Lasts, OkFor } from '@/lib/orders/standing-ok'
import { track } from '@/lib/analytics-events'
import { giveOk } from '@/lib/orders/standing-ok'

/** False when they walked away from what it takes to allow it. */
export async function letAgentTrade(
  { id, app }: Pick<ConnectedAgent, 'id' | 'app'>,
  what: OkFor,
  lasts: Lasts,
  from: 'card' | 'settings',
): Promise<boolean> {
  const ok = await giveOk(what, lasts, {
    // These orders go out with nobody there to type it.
    password: true,
    // Nobody can say what somebody else's agent has read.
    evenAfterWeb: true,
  })
  if (!ok) return false
  letTradeAlone(id, ok)
  track('agent_trades_alone', { app, mode: what.mode, lasts, from })
  return true
}
