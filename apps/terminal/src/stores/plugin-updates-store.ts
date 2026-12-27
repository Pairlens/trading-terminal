// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * New versions of plugins: how the user wants them, and which ones there are.
 *
 * The Settings page and the badge read these through `usePersistedState`, the
 * background check without React, so both sides have to spell the same key. For
 * months they did not: "Automatic" and "Off" did nothing, and no badge ever
 * showed. `stored` and `store` are the one place that adds the prefix.
 */
import { usePersistedState } from '@/hooks/use-persisted-state'
import { STORAGE_PREFIX } from '@/lib/storage-prefix'
import { emitWrite } from '@/lib/sync/sync-channel'

function stored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function store(key: string, value: unknown): void {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value))
  } catch {
    // Storage full
  }
  // To the hooks of this window: the badge, and an open Settings page.
  emitWrite(key, value)
}

// ── Auto-update settings ────────────────────────────────────────────

export type PluginAutoUpdateMode = 'auto' | 'notify' | 'off'

export type PluginAutoUpdateSettings = {
  mode: PluginAutoUpdateMode
  checkIntervalHours: number
}

const AUTO_UPDATE_KEY = 'plugin-auto-update-settings'

const DEFAULT_AUTO_UPDATE: PluginAutoUpdateSettings = {
  mode: 'notify',
  checkIntervalHours: 6,
}

export function usePluginAutoUpdateSettings() {
  const [settings, setSettings] = usePersistedState<PluginAutoUpdateSettings>(
    AUTO_UPDATE_KEY,
    DEFAULT_AUTO_UPDATE,
  )
  return { settings, setSettings }
}

/** The same outside React. */
export function getPluginAutoUpdateSettings(): PluginAutoUpdateSettings {
  return stored(AUTO_UPDATE_KEY, DEFAULT_AUTO_UPDATE)
}

// ── Available updates (discovered, not downloaded yet) ──────────────

export type PluginUpdateInfo = {
  pluginId: string
  currentVersion: string
  latestVersion: string
  moduleUrl: string
  moduleHash?: string
  styleUrl?: string
  styleHash?: string
  // Publisher signature over the new version — required by the mandatory
  // signature check in the registry install path.
  signature?: string
  publisherKeyId?: string
}

const UPDATES_KEY = 'plugin-available-updates'

export function getAvailableUpdates(): Array<PluginUpdateInfo> {
  return stored(UPDATES_KEY, [])
}

export function setAvailableUpdates(updates: Array<PluginUpdateInfo>): void {
  store(UPDATES_KEY, updates)
}

export function clearAvailableUpdates(): void {
  setAvailableUpdates([])
}

export function removeUpdateForPlugin(pluginId: string): void {
  const updates = getAvailableUpdates().filter((u) => u.pluginId !== pluginId)
  setAvailableUpdates(updates)
}

// ── Versions that did not start on this device ──────────────────────

const REFUSED_KEY = 'plugin-updates-not-started'

const notStarted = () => stored<Record<string, string>>(REFUSED_KEY, {})

/** Remember the version of a plugin that did not start, one per plugin. */
export function noteDidNotStart(pluginId: string, version: string): void {
  store(REFUSED_KEY, { ...notStarted(), [pluginId]: version })
}

export function hasNotStarted(pluginId: string, version: string): boolean {
  return notStarted()[pluginId] === version
}

// ── Last check timestamp ────────────────────────────────────────────

const LAST_CHECK_KEY = 'plugin-update-last-check'

export function getLastUpdateCheck(): number {
  return stored(LAST_CHECK_KEY, 0)
}

export function setLastUpdateCheck(timestamp: number): void {
  store(LAST_CHECK_KEY, timestamp)
}

// ── Hook: available update count (follows every write above) ──────

export function useAvailableUpdateCount(): number {
  const [updates] = usePersistedState<Array<PluginUpdateInfo>>(UPDATES_KEY, [])
  return updates.length
}
