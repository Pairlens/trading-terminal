// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * New versions of installed plugins: looking for them, and downloading one for
 * the next start. What happens at that start is in `first-starts.ts`.
 *
 * Built-in plugins are left out: they are part of the app and come with its
 * updates. So are plugins of the local folder, where the folder is the plugin.
 */
import { getLedgerEntry } from './plugin-ledger'
import { PluginModuleLoader } from './plugin-module-loader'
import { getRegistryUrl } from './registry-settings'
import type { PluginManager, PluginManifest } from '@pairlens/plugin-system'
import type { PluginUpdateInfo } from '@/stores/plugin-updates-store'
import type { PluginTrustLevel } from './plugin-ledger'
import i18n from '@/lib/i18n'
import { ABOUT, toast } from '@/lib/messages'
import {
  getAvailableUpdates,
  getLastUpdateCheck,
  getPluginAutoUpdateSettings,
  hasNotStarted,
  removeUpdateForPlugin,
  setAvailableUpdates,
  setLastUpdateCheck,
} from '@/stores/plugin-updates-store'

/** Download a new version, ready for the next start. Throws when it cannot. */
export async function stageUpdate(
  loader: PluginModuleLoader,
  installed: PluginManifest,
  update: PluginUpdateInfo,
  trust?: PluginTrustLevel,
): Promise<void> {
  await loader.stage(
    {
      // The NEW version: the signature binds {id, version, content hashes},
      // and the module has to say the same id and version of itself.
      manifest: { ...installed, version: update.latestVersion },
      category: '',
      tagline: '',
      moduleUrl: update.moduleUrl,
      moduleHash: update.moduleHash,
      styleUrl: update.styleUrl,
      styleHash: update.styleHash,
      signature: update.signature,
      publisherKeyId: update.publisherKeyId,
    },
    trust,
  )
  removeUpdateForPlugin(update.pluginId)
}

function showRestartToast(count: number): void {
  toast.info(i18n.t('connection.pluginUpdatesReady', { count }), {
    ...ABOUT.plugins,
    description: i18n.t('connection.pluginUpdatesDescription'),
    duration: Infinity,
    id: 'plugin-updates-staged',
    action: {
      label: i18n.t('connection.restartNow'),
      onClick: () => window.location.reload(),
    },
    cancel: {
      label: i18n.t('connection.later'),
      onClick: () => toast.dismiss('plugin-updates-staged'),
    },
  })
}

export async function runUpdateCheck(manager: PluginManager): Promise<void> {
  const settings = getPluginAutoUpdateSettings()
  if (settings.mode === 'off') return

  // Respect check interval
  const now = Date.now()
  const last = getLastUpdateCheck()
  const intervalMs = settings.checkIntervalHours * 60 * 60 * 1000
  if (now - last < intervalMs) return

  setLastUpdateCheck(now)

  const loader = new PluginModuleLoader(getRegistryUrl())

  const installed = manager.getInstalledPlugins().filter(({ manifest }) => {
    const source = getLedgerEntry(manifest.id)?.source
    return source === 'registry' || source === 'url'
  })
  if (installed.length === 0) return

  const found: Array<PluginUpdateInfo> = []
  for (const update of await loader.checkForUpdates(
    installed.map(({ manifest }) => ({
      id: manifest.id,
      version: manifest.version,
    })),
  )) {
    // Downloaded already, and waiting for the next start.
    const waiting = await loader.onTrial(update.pluginId)
    if (waiting?.version !== update.latestVersion) found.push(update)
  }

  if (found.length === 0) return

  // Merge with existing (don't lose updates the user hasn't acted on)
  const existing = getAvailableUpdates()
  const merged = new Map(existing.map((u) => [u.pluginId, u]))
  for (const u of found) merged.set(u.pluginId, u)
  setAvailableUpdates(Array.from(merged.values()))

  if (settings.mode === 'auto') {
    // Auto mode: download the new versions for the next start.
    let stagedCount = 0
    for (const update of found) {
      const plugin = installed.find((p) => p.manifest.id === update.pluginId)
      if (!plugin) continue
      // It was tried on this device and did not start. A person can still ask
      // for it on the Plugins page; fetching it again every few hours is no use.
      if (hasNotStarted(update.pluginId, update.latestVersion)) continue
      try {
        await stageUpdate(loader, plugin.manifest, update)
        stagedCount++
        console.info(
          `[plugins] Staged update: ${update.pluginId} ${update.currentVersion} → ${update.latestVersion}`,
        )
      } catch (err) {
        // It stays on the list of the Plugins page, also when it wants full
        // trust now, which only its owner can give.
        console.warn(
          `[plugins] Failed to stage update for ${update.pluginId}:`,
          err,
        )
      }
    }

    if (stagedCount > 0) {
      showRestartToast(stagedCount)
    }
  } else {
    // Notify mode: just log + badge is already shown via available updates
    console.info(
      `[plugins] ${found.length} update(s) available — check the Plugins page`,
    )
  }
}

/** Run the update check once, then schedule recurring checks. */
export function startUpdateCheckScheduler(manager: PluginManager): () => void {
  // Initial check (delayed 10s to not compete with boot)
  const initialTimeout = setTimeout(() => {
    void runUpdateCheck(manager).catch(() => {})
  }, 10_000)

  // Recurring check every hour — the check itself respects the user's interval setting
  const interval = setInterval(
    () => {
      void runUpdateCheck(manager).catch(() => {})
    },
    60 * 60 * 1000,
  )

  return () => {
    clearTimeout(initialTimeout)
    clearInterval(interval)
  }
}
