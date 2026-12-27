// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the account says about its plugins (on or off, and their settings),
 * brought to this device.
 *
 * The terminal starts from what the device knows, the ledger, and never waits
 * for this: an App Server that is slow, or that takes a request and never
 * answers, used to leave a signed-in user in front of an empty board. The
 * answer is written into the ledger when it comes, and only the plugins it
 * changes are switched or started again.
 */
import { buildActivationConfig } from './official-config'
import { getLedger, saveLedger } from './plugin-ledger'
import { secretFieldsOf, stripSecretConfig } from './plugin-secret-fields'
import type { PluginManager } from '@pairlens/plugin-system'
import type { PluginLedger, PluginLedgerEntry } from './plugin-ledger'
import { unsentPlugins } from '@/lib/sync/unsent'

export type AccountPluginState = {
  pluginId: string
  enabled: boolean
  config: Record<string, unknown>
}

/** The same settings, whatever order their fields came in. */
function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => key in right && sameValue(left[key], right[key]))
  )
}

const sameEntry = (
  a: Pick<PluginLedgerEntry, 'enabled' | 'config'>,
  b: Pick<PluginLedgerEntry, 'enabled' | 'config'>,
): boolean => a.enabled === b.enabled && sameValue(a.config, b.config)

/**
 * Writes the account's answer into the ledger and names the plugins it
 * changed. `asked` is the ledger as it was when the question went out: what
 * somebody switched in the meantime is newer than the answer, and stands. So
 * does what the account had not heard of by then, `unsentThen`: a plugin
 * switched off without a connection came back on at the next start.
 */
export function takeAccountStates(
  states: Array<AccountPluginState>,
  asked: PluginLedger,
  unsentThen: ReadonlyArray<string>,
): Array<string> {
  const ledger = getLedger()
  const unsent = new Set([...unsentThen, ...unsentPlugins()])
  const changed: Array<string> = []

  const take = (
    pluginId: string,
    next: Pick<PluginLedgerEntry, 'enabled' | 'config'>,
  ) => {
    const entry = ledger[pluginId]
    if (sameEntry(entry, next)) return
    entry.enabled = next.enabled
    entry.config = next.config
    changed.push(pluginId)
  }

  for (const state of states) {
    const entry = ledger[state.pluginId] as PluginLedgerEntry | undefined
    // The ledger says what is installed here; the account only how.
    if (!entry || entry.tombstoned) continue
    const before = asked[state.pluginId] as PluginLedgerEntry | undefined
    if (before && !sameEntry(before, entry)) continue
    if (unsent.has(state.pluginId)) continue
    // The server's copy never carries a secret (`api.getPluginStates` drops
    // them) and must not erase one the ledger is still holding for a sealed
    // vault, so those fields survive the assignment.
    const kept: Record<string, unknown> = {}
    for (const field of secretFieldsOf(state.pluginId)) {
      if (field in entry.config) kept[field] = entry.config[field]
    }
    take(state.pluginId, {
      enabled: state.enabled,
      config: { ...stripSecretConfig(state.pluginId, state.config), ...kept },
    })
  }

  // Legacy basic-symbols → pairlens-core (config-only migration)
  const legacy = states.find((state) => state.pluginId === 'basic-symbols')
  const core = ledger['pairlens-core'] as PluginLedgerEntry | undefined
  if (legacy && core && Object.keys(core.config).length === 0) {
    take(core.pluginId, { enabled: core.enabled, config: legacy.config })
  }

  if (changed.length > 0) saveLedger(ledger)
  return changed
}

/**
 * Brings the running plugins in line with the ledger. One that is already
 * right is left alone, and so is a running one that takes no settings: to
 * restart it would take its panels off the board for nothing.
 */
export async function followLedger(
  manager: PluginManager,
  pluginIds: Array<string>,
  isGone: () => boolean = () => false,
): Promise<void> {
  const ledger = getLedger()
  for (const pluginId of pluginIds) {
    const entry = ledger[pluginId] as PluginLedgerEntry | undefined
    const plugin = manager
      .getInstalledPlugins()
      .find((candidate) => candidate.manifest.id === pluginId)
    if (!entry || !plugin) continue
    const running = plugin.status === 'active'
    const wanted = entry.enabled && !entry.tombstoned
    const takesSettings = Object.keys(plugin.manifest.config ?? {}).length > 0
    if (running === wanted && !(running && takesSettings)) continue
    try {
      if (running) await manager.deactivatePlugin(pluginId)
      if (wanted) {
        await manager.activatePlugin(
          pluginId,
          buildActivationConfig(pluginId, entry.config),
        )
      }
    } catch (err) {
      // It stays as it is; the others still follow.
      console.warn(
        `[plugins] '${pluginId}' could not follow the account:`,
        err instanceof Error ? err.message : err,
      )
    }
    if (isGone()) return
  }
}
