// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Who answers what, in the order the user put them in.
 *
 * The order lives on this device, signed in or not. The App Server keeps one
 * plugin per question for the account, so it gets the first of each order: that
 * is what another device needs to know, and the rest is this device's own.
 *
 * `synced` is what lets the two meet without either undoing the other. An order
 * the server has taken and no longer has was reset on another device, and goes
 * here too. One it never took (made signed out, or while it was unreachable) is
 * newer than anything it holds, and is sent again.
 */
import type { CapabilityId, PluginManager } from '@pairlens/plugin-system'
import { api } from '@/lib/api'
import { isDomainSyncEnabled } from '@/lib/sync/sync-preferences'

const KEY = 'pairlens:answer-order'

type Stored = {
  /** First one first. Empty while a reset still has to reach the server. */
  ids: Array<string>
  synced: boolean
}

export type ServerPin = {
  capability: string
  market: string
  pluginId: string
}

const keyOf = (capability: string, market: string) => `${capability}|${market}`

function split(key: string): { capability: CapabilityId; market: string } {
  const at = key.lastIndexOf('|')
  return {
    capability: key.slice(0, at) as CapabilityId,
    market: key.slice(at + 1),
  }
}

function read(): Record<string, Stored> {
  if (typeof localStorage === 'undefined') return {}
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (raw === null || typeof raw !== 'object') return {}
    const out: Record<string, Stored> = {}
    for (const [key, value] of Object.entries(raw)) {
      const ids = (value as Partial<Stored> | null)?.ids
      if (!key.includes('|') || !Array.isArray(ids)) continue
      out[key] = {
        ids: ids.filter((id) => typeof id === 'string'),
        synced: (value as Stored).synced === true,
      }
    }
    return out
  } catch {
    return {}
  }
}

function write(all: Record<string, Stored>): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (Object.keys(all).length === 0) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    // Storage full or refused: the order still counts until the app closes.
  }
}

/** Tells the server the first of an order, or that there is none any more. */
async function send(key: string, ids: ReadonlyArray<string>): Promise<void> {
  const { capability, market } = split(key)
  if (ids.length > 0) {
    await api.setPluginPin({ capability, market, pluginId: ids[0] })
  } else {
    await api.removePluginPin(capability, market)
  }
  const all = read()
  // Changed again meanwhile: that change sends itself.
  if (all[key]?.ids.join() !== ids.join()) return
  if (ids.length > 0) all[key] = { ids: [...ids], synced: true }
  else delete all[key]
  write(all)
}

/**
 * Puts the plugins for one question in the user's order, or back to automatic
 * with an empty list. It counts at once; the server hears of it when there is
 * an account.
 */
export function setAnswerOrder(
  manager: PluginManager,
  {
    capability,
    market,
    ids,
    signedIn,
  }: {
    capability: CapabilityId
    market: string
    ids: ReadonlyArray<string>
    signedIn: boolean
  },
): void {
  manager.setUserOrder(capability, market, ids)
  const key = keyOf(capability, market)
  const all = read()
  const toAccount = signedIn && isDomainSyncEnabled('plugins')
  if (ids.length === 0 && !toAccount && !all[key]?.synced) delete all[key]
  else all[key] = { ids: [...ids], synced: false }
  write(all)
  if (toAccount) void send(key, ids).catch(() => {})
}

/** Everything back to automatic. */
export function resetAnswerOrders(
  manager: PluginManager,
  signedIn: boolean,
): void {
  for (const { capability, market } of manager.getUserOrders()) {
    setAnswerOrder(manager, { capability, market, ids: [], signedIn })
  }
}

/** The orders this device keeps, at start and again when someone signs out. */
export function restoreAnswerOrders(manager: PluginManager): void {
  manager.clearAllPins()
  for (const [key, { ids }] of Object.entries(read())) {
    const { capability, market } = split(key)
    manager.setUserOrder(capability, market, ids)
  }
}

/**
 * Brings the account's choices and this device's together.
 *
 * A plugin uninstalled here can still be first on the server, from another
 * device or from before. Applying it would report a choice that cannot be kept,
 * and installing the plugin again later would quietly bring the old one back.
 * So it is taken off the server instead of only being skipped, or it would come
 * back at every start.
 *
 * Only ever hand it what the server really said: an empty list means the account
 * has no choices, and the ones it used to have go here as well.
 *
 * Returns how many orders changed, so a caller can leave the screen alone when
 * nothing moved.
 */
export function applyServerPins(
  manager: PluginManager,
  pins: ReadonlyArray<ServerPin>,
): number {
  // Sync switched off means there is no answer, not an empty one.
  if (!isDomainSyncEnabled('plugins')) return 0

  const installed = new Set(
    manager.getInstalledPlugins().map((p) => p.manifest.id),
  )
  const all = read()
  const onServer = new Set<string>()
  let changed = 0

  for (const { capability, market, pluginId } of pins) {
    const key = keyOf(capability, market)
    onServer.add(key)
    const mine = all[key] as Stored | undefined
    if (mine && !mine.synced) continue
    if (!installed.has(pluginId)) {
      api.removePluginPin(capability, market).catch(() => {
        // Offline: it stays there and is skipped again next time.
      })
      continue
    }
    if (mine?.ids[0] === pluginId) continue
    manager.pinPlugin(capability as CapabilityId, market, pluginId)
    all[key] = {
      ids: manager.getUserOrder(capability as CapabilityId, market),
      synced: true,
    }
    changed += 1
  }

  for (const [key, mine] of Object.entries(all)) {
    if (!mine.synced) {
      void send(key, mine.ids).catch(() => {})
    } else if (!onServer.has(key)) {
      const { capability, market } = split(key)
      manager.setUserOrder(capability, market, [])
      delete all[key]
      changed += 1
    }
  }

  write(all)
  return changed
}

/**
 * An uninstalled plugin leaves every line it stood in. The others keep the
 * order they had, so whoever was second is first now.
 */
export function leaveAnswerOrders(
  manager: PluginManager,
  pluginId: string,
  signedIn: boolean,
): void {
  for (const { capability, market, pluginIds } of manager.getUserOrders()) {
    if (!pluginIds.includes(pluginId)) continue
    setAnswerOrder(manager, {
      capability,
      market,
      ids: pluginIds.filter((id) => id !== pluginId),
      signedIn,
    })
  }
}
