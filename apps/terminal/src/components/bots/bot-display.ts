// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Presentation helpers shared by the bot card, the detail panel and the
 * create flow.
 *
 * Kept apart from the components so the status vocabulary has exactly one
 * definition: a bot that reads "halted" in the list must read "halted" on its
 * own page.
 */
import type { BotMode, BotStatus } from '@pairlens/bot-engine/types'
import type { CustomIndicatorMeta } from '@pairlens/shared/plugin-types'
import type { PreviewParams } from '@/components/indicators/preview-params'
import { defaultPreviewParams } from '@/components/indicators/preview-params'

/** `?create=` for a bot that starts from nothing. Anything else is a script. */
export const CREATE_BLANK = 'new'

/** i18n key for a status, under the flat `botsPage` namespace. */
export function statusLabelKey(status: BotStatus): string {
  switch (status) {
    case 'running':
      return 'botsPage.statusRunning'
    case 'warming-up':
      return 'botsPage.statusWarmingUp'
    case 'error':
      return 'botsPage.statusError'
    case 'halted':
      return 'botsPage.statusHalted'
    case 'waiting-unlock':
      return 'botsPage.statusWaitingUnlock'
    case 'stopped':
    default:
      return 'botsPage.statusStopped'
  }
}

/**
 * How a list row reads at a glance.
 *
 * The word carries the state, and its colour says whether it wants something
 * from you. The whole state space has to map onto that: "strong when running"
 * alone would leave halted and errored bots looking exactly like ones the user
 * turned off, which is the one confusion this feature cannot afford.
 */
export type BotRowTone = 'active' | 'attention' | 'error' | 'idle'

export function rowTone(
  status: BotStatus,
  needsRearm: boolean,
  scriptMissing = false,
): BotRowTone {
  // A bot with no strategy left cannot run at all, whatever its last run said.
  // That outranks every other reading of the row: it is broken, not idle.
  if (scriptMissing) return 'error'
  // A bot waiting to be re-armed is stopped, but stopped *pending a decision* —
  // it must not blend in with the ones deliberately switched off.
  if (needsRearm) return 'attention'
  switch (status) {
    case 'running':
    case 'warming-up':
      return 'active'
    // `waiting-unlock` is armed and waiting, not switched off — it reads as
    // attention for the same reason `needsRearm` does: the user has a
    // decision to make.
    case 'halted':
    case 'waiting-unlock':
      return 'attention'
    case 'error':
      return 'error'
    case 'stopped':
    default:
      return 'idle'
  }
}

/** The colour of the word. Never green: green on a row is money. */
export const TONE_TEXT: Record<BotRowTone, string> = {
  active: 'text-foreground',
  attention: 'text-caution',
  error: 'text-destructive',
  idle: 'text-muted-foreground',
}

/** The word itself. What stops it from running outranks how it last ran. */
export function rowStateKey(
  status: BotStatus,
  needsRearm: boolean,
  scriptMissing = false,
): string {
  if (scriptMissing) return 'botsPage.scriptMissing'
  return needsRearm ? 'botsPage.rearm' : statusLabelKey(status)
}

/**
 * Turning a bot on or off, wherever the control happens to live.
 *
 * Shared rather than duplicated because it encodes a safety rule, not a
 * convenience: turning a bot OFF is always immediate, but turning a live one
 * ON is the moment real orders resume and must go through the arming dialog.
 * A second copy of this in a list row is a second chance to get it wrong.
 *
 * `needsRearm` counts as live for this purpose — it is set precisely because a
 * live bot came back from a restart without the user having said so yet.
 *
 * A bot whose script has been deleted can only ever be turned OFF. The runtime
 * would halt it a moment after starting anyway, and the round trip through
 * "on, then error, then off by itself" is what makes a deleted strategy read
 * as a broken app rather than a missing file.
 */
export function requestBotToggle(
  bot: {
    id: string
    mode: BotMode
    needsRearm?: boolean
    /** The strategy behind `scriptId` is gone — see `isScriptMissing`. */
    scriptMissing?: boolean
  },
  checked: boolean,
  handlers: {
    setEnabled: (id: string, enabled: boolean) => void
    requestArm: () => void
  },
): void {
  if (!checked) {
    handlers.setEnabled(bot.id, false)
    return
  }
  if (bot.scriptMissing) return
  if (bot.mode === 'live' || bot.needsRearm) {
    handlers.requestArm()
    return
  }
  handlers.setEnabled(bot.id, true)
}

/** P&L colour. Exactly zero stays neutral rather than claiming a direction. */
export function pnlClass(value: number): string {
  if (value > 0) return 'text-up'
  if (value < 0) return 'text-down'
  return 'text-muted-foreground'
}

/** Base-currency size. Small sizes need precision; big ones do not. */
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return '--'
  if (value >= 1000) return value.toFixed(2)
  if (value >= 1) return value.toFixed(4)
  return value.toPrecision(4)
}

/**
 * A bot's stored `params` reconciled against the script's current `inputs`:
 * keys the script still declares keep their value, keys it dropped fall away,
 * and keys it gained arrive at the declared default.
 *
 * Scripts get edited after a bot is deployed, so the stored params are only
 * ever a hint — the script's declaration is the authority on what exists.
 */
export function mergeBotParams(
  meta: CustomIndicatorMeta,
  stored: Record<string, unknown> | undefined,
): PreviewParams {
  const params = defaultPreviewParams(meta)
  if (!stored) return params
  for (const input of meta.inputs) {
    const value = stored[input.key]
    if (value !== undefined && typeof value === typeof input.default) {
      params[input.key] = value as number | boolean | string
    }
  }
  return params
}
