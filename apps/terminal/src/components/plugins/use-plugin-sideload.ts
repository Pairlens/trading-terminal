// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ways into the list of installed plugins that are not the store: a .zip
 * from disk, an address, a plugin that waits for full trust, a newer version
 * of one that is here, and the way back to how Pairlens ships.
 */
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { unpackPlugin } from '@pairlens/shared/plugin-package'

import { usePluginDesk } from './use-plugin-desk'
import type { PluginManifest } from '@pairlens/plugin-system'
import type {
  FreshModule,
  PluginModule,
} from '@/lib/plugins/plugin-module-loader'
import type { PluginTrustLevel } from '@/lib/plugins/plugin-ledger'
import type { PendingTrustEntry } from '@/stores/plugin-pending-trust-store'
import type { PluginUpdateInfo } from '@/stores/plugin-updates-store'
import { track } from '@/lib/analytics-events'
import { api } from '@/lib/api'
import { ABOUT, toast } from '@/lib/messages'
import { usePairlens } from '@/lib/pairlens-provider'
import { pluginTitle } from '@/lib/plugin-text'
import { BOOTSTRAP_PLUGIN_IDS } from '@/lib/plugins/bootstrap-bundle'
import { isCommunityEntry } from '@/lib/plugins/community-tier'
import {
  hasLocalPluginStore,
  readLocalPlugin,
  writeLocalPlugin,
} from '@/lib/plugins/local-plugin-store'
import {
  reloadForGrants,
  requestAndApplyNetworkConsent,
} from '@/lib/plugins/network-grants'
import { buildActivationConfig } from '@/lib/plugins/official-config'
import {
  clearTombstonesAndRemoteEntries,
  getLedger,
  removeFromLedger,
  setPluginTrust,
  upsertLedgerEntry,
} from '@/lib/plugins/plugin-ledger'
import { PluginFullTrustRequiredError } from '@/lib/plugins/plugin-module-loader'
import { deletePluginSecrets } from '@/lib/plugins/plugin-secrets'
import { stageUpdate as download } from '@/lib/plugins/plugin-updates'
import { clearPendingFullTrust } from '@/stores/plugin-pending-trust-store'
import { clearAvailableUpdates } from '@/stores/plugin-updates-store'

function defaultsOf(manifest: PluginManifest): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(manifest.config).map(([key, field]) => [
      key,
      field.default ?? (field.type === 'boolean' ? false : ''),
    ]),
  )
}

export function usePluginSideload() {
  const { t } = useTranslation()
  const { pluginManager, notifyPluginStateChange } = usePairlens()
  const desk = usePluginDesk()
  const { loader } = desk
  const [sideloading, setSideloading] = useState(false)
  const [resetting, setResetting] = useState(false)

  const why = (err: unknown) =>
    err instanceof Error ? err.message : t('common.unknownError')
  const restart = {
    label: t('pluginStore.restartNow'),
    onClick: () => window.location.reload(),
  }

  /**
   * Load it in the sandbox. One that cannot run there is asked about, by name,
   * before it gets the whole page.
   */
  const loadAsking = async <T>(
    load: (trust?: PluginTrustLevel) => Promise<T>,
    who: Parameters<typeof desk.requestFullTrust>[0],
  ): Promise<{ module: T; trust: PluginTrustLevel } | null> => {
    try {
      return { module: await load(), trust: 'sandboxed' }
    } catch (err) {
      if (!(err instanceof PluginFullTrustRequiredError)) throw err
      if (!(await desk.requestFullTrust(who))) {
        toast.info(t('pluginStore.installCancelledNoTrust'), ABOUT.plugins)
        return null
      }
      return { module: await load('full'), trust: 'full' }
    }
  }

  /**
   * Start it, over the version that is here if there is one, and keep it once
   * it runs. When it does not, the version that was here runs again.
   */
  const settle = async (
    { module, trust }: { module: FreshModule; trust: PluginTrustLevel },
    source: 'local' | 'url',
  ) => {
    const { manifest } = module
    const config = defaultsOf(manifest)
    try {
      await pluginManager.installAndActivate(
        manifest,
        module.factory,
        buildActivationConfig(manifest.id, config),
      )
    } catch (err) {
      module.dispose?.()
      // The one that was here went and came back.
      notifyPluginStateChange()
      throw err
    }
    await module.keep()
    upsertLedgerEntry({
      pluginId: manifest.id,
      source,
      enabled: true,
      config,
      version: manifest.version,
      trust,
    })
    track('plugin_installed', { plugin_id: manifest.id })
    desk.saveState({ pluginId: manifest.id, enabled: true, config })
    notifyPluginStateChange()
    toast.success(
      t('pluginStore.installedVersionToast', {
        name: pluginTitle(manifest),
        version: manifest.version,
      }),
      ABOUT.plugins,
    )

    // Surface any external hosts it needs (desktop only); on consent, persist
    // the grant and reload so the widened CSP applies.
    const network = await requestAndApplyNetworkConsent(
      manifest,
      desk.requestNetworkConsent,
    )
    if (network === 'granted') {
      toast.success(
        t('pluginStore.networkGrantedToast', { name: pluginTitle(manifest) }),
        ABOUT.plugins,
      )
      reloadForGrants()
    } else if (network === 'denied') {
      toast.warning(
        t('pluginStore.networkDeniedToast', { name: pluginTitle(manifest) }),
      )
    }
  }

  /** Install a module from an address. `true` once it runs. */
  const installFromUrl = async (address: string): Promise<boolean> => {
    const url = address.trim()
    if (!url) return false
    setSideloading(true)
    try {
      const loaded = await loadAsking(
        (trust) => loader.fetchFromUrl(url, trust),
        {
          name: url,
        },
      )
      if (!loaded) return false
      const { id } = loaded.module.manifest
      if (desk.isInstalled(id)) {
        // An address names itself whatever it likes, and a plugin is handed the
        // keys stored under its name. So it never replaces one that is here.
        loaded.module.dispose?.()
        throw new Error(`'${id}' is already installed. Uninstall it first.`)
      }
      await settle(loaded, 'url')
      return true
    } catch (err) {
      toast.error(t('pluginStore.installFailedToast', { error: why(err) }))
      return false
    } finally {
      setSideloading(false)
    }
  }

  /** Install a .zip package, over the version that is here if there is one. */
  const importFile = async (file: File): Promise<void> => {
    setSideloading(true)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      // Checked and unpacked before anything else: a bad zip says why.
      const pkg = unpackPlugin(bytes)
      const { manifest } = pkg

      const onDisk = hasLocalPluginStore()
      const loaded = await loadAsking(
        async (trust): Promise<FreshModule> => {
          const fresh = await loader.loadPackageBytes(
            bytes,
            { type: 'manual', url: file.name },
            trust,
          )
          if (!onDisk) return fresh
          return {
            ...fresh,
            // On desktop the folder is the plugin: what runs is what is on disk.
            keep: async () => {
              loader.showStyle(manifest.id, pkg.styleText ?? null)
              await writeLocalPlugin({
                id: manifest.id,
                manifest: JSON.stringify(manifest, null, 2),
                moduleText: pkg.moduleText,
                styleText: pkg.styleText,
              })
            },
          }
        },
        { name: manifest.name, author: manifest.author },
      )
      if (!loaded) return
      await settle(loaded, onDisk ? 'local' : 'url')
    } catch (err) {
      toast.error(t('pluginStore.importFailedToast', { error: why(err) }))
    } finally {
      setSideloading(false)
    }
  }

  /** Download a newer version, ready for the next start. */
  const stageUpdate = async (update: PluginUpdateInfo): Promise<void> => {
    const { pluginId } = update
    const manifest = desk.instanceOf(pluginId)?.manifest
    if (!manifest) return
    desk.setBusyId(pluginId)
    try {
      const load = (trust?: PluginTrustLevel) =>
        download(loader, manifest, update, trust)
      if (isCommunityEntry(update)) {
        // Always sandboxed, so there is nothing to ask when that fails.
        await load()
      } else {
        const loaded = await loadAsking(load, {
          id: pluginId,
          icon: manifest.icon,
          name: pluginTitle(manifest),
          author: manifest.author,
        })
        if (!loaded) return
        if (loaded.trust === 'full') setPluginTrust(pluginId, 'full')
      }
      notifyPluginStateChange()
      toast.info(t('pluginStore.updateStagedToast'), {
        ...ABOUT.plugins,
        action: restart,
      })
    } catch (err) {
      toast.error(t('pluginStore.updateStageFailedToast', { error: why(err) }))
    } finally {
      desk.setBusyId(null)
    }
  }

  /** Back to the plugins Pairlens ships, all of them. */
  const reset = async (): Promise<void> => {
    setResetting(true)
    try {
      for (const { manifest } of desk.installed) {
        if (BOOTSTRAP_PLUGIN_IDS.has(manifest.id)) continue
        try {
          // Before the manager forgets the manifest that names the fields.
          await deletePluginSecrets(manifest.id)
          await pluginManager.uninstallPlugin(manifest.id)
          await loader.evict(manifest.id)
          api.removePluginState(manifest.id).catch(() => {})
        } catch {
          // One that will not go does not keep the others.
        }
      }
      // Lifts the tombstones too, so an uninstalled built-in comes back.
      clearTombstonesAndRemoteEntries()
      clearAvailableUpdates()
      notifyPluginStateChange()
      toast.info(t('pluginStore.resetStagedToast'), {
        ...ABOUT.plugins,
        action: restart,
      })
    } finally {
      setResetting(false)
    }
  }

  /** A plugin that cannot run in the sandbox, and has not been allowed out. */
  const grantPending = async (entry: PendingTrustEntry): Promise<void> => {
    const { pluginId } = entry
    if (!(await desk.requestFullTrust({ id: pluginId, name: pluginId }))) return
    desk.setBusyId(pluginId)
    try {
      setPluginTrust(pluginId, 'full')
      let module: PluginModule | null
      if (entry.source === 'local') {
        const files = await readLocalPlugin(pluginId)
        if (!files) throw new Error(t('pluginStore.localFilesNotFound'))
        module = await loader.loadModuleWithStyle(
          files.module_text,
          files.style_text,
          pluginId,
          'full',
        )
      } else {
        module = await loader.loadCached(pluginId, 'full')
      }
      if (!module) throw new Error(t('pluginStore.pluginCodeNotFound'))
      await pluginManager.installPlugin(module.manifest, module.factory)
      await pluginManager.activatePlugin(
        pluginId,
        buildActivationConfig(pluginId, getLedger()[pluginId]?.config ?? {}),
      )
      clearPendingFullTrust(pluginId)
      notifyPluginStateChange()
      toast.success(
        t('pluginStore.fullTrustGrantedNameToast', {
          name: pluginTitle(module.manifest),
        }),
        ABOUT.plugins,
      )
    } catch (err) {
      // Not half granted.
      setPluginTrust(pluginId, 'sandboxed')
      toast.error(t('pluginStore.loadPluginFailedToast', { error: why(err) }))
    } finally {
      desk.setBusyId(null)
    }
  }

  const dropPending = (entry: PendingTrustEntry) => {
    removeFromLedger(entry.pluginId)
    clearPendingFullTrust(entry.pluginId)
    void loader.evict(entry.pluginId)
    notifyPluginStateChange()
  }

  return {
    sideloading,
    resetting,
    installFromUrl,
    importFile,
    stageUpdate,
    reset,
    grantPending,
    dropPending,
  }
}

export type PluginSideload = ReturnType<typeof usePluginSideload>
