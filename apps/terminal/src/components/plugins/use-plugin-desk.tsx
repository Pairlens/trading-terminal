// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything the Plugin Store can do to a plugin, in one place.
 *
 * The store page, a plugin's own page and the list of installed plugins used
 * to carry a copy each of "turn it on", "save its keys" and "remove it", and
 * the copies had drifted: only one of them told the analytics, only one said
 * when it failed. The page mounts this once, and every tab reads the same busy
 * state, the same half-typed key and the same answer.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import { ConfirmUninstallDialog } from './confirm-uninstall-dialog'
import { useFullTrustConsent } from './full-trust-consent'
import { useNetworkConsent } from './network-consent'
import { usePluginInstallConsent } from './plugin-install-consent'
import { useRegistrySettings } from './use-registry-settings'
import type { ReactNode } from 'react'
import type { PluginInstance, PluginManifest } from '@pairlens/plugin-system'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import type { InstallConsentTarget } from './plugin-install-consent'
import type { PluginStateResponse } from '@/lib/api'
import type {
  PluginPermissions,
  PluginTrustLevel,
} from '@/lib/plugins/plugin-ledger'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { track } from '@/lib/analytics-events'
import { api, queryKeys } from '@/lib/api'
import { ABOUT, toast } from '@/lib/messages'
import { jumpTo, kick } from '@/lib/motion/travel'
import { usePairlens } from '@/lib/pairlens-provider'
import { localizedText, pluginTitle } from '@/lib/plugin-text'
import {
  isReinstallableBundledPlugin,
  reinstallBundledPlugin,
} from '@/lib/plugins/bootstrap-reinstall'
import { isCommunityEntry } from '@/lib/plugins/community-tier'
import {
  editableConfigFields,
  missingRequiredConfig,
} from '@/lib/plugins/config-requirements'
import {
  reloadForGrants,
  requestAndApplyNetworkConsent,
} from '@/lib/plugins/network-grants'
import { buildActivationConfig } from '@/lib/plugins/official-config'
import {
  consentFor,
  isEmptyPermissions,
  needsInstallConsent,
  permissionsBeyond,
  permissionsOf,
  remotePanelLabels,
} from '@/lib/plugins/plugin-consent'
import { isThemeManifest } from '@/lib/plugins/plugin-entry'
import {
  removeFromLedger,
  setLedgerEnabled,
  upsertLedgerEntry,
} from '@/lib/plugins/plugin-ledger'
import {
  PluginFullTrustRequiredError,
  PluginModuleLoader,
} from '@/lib/plugins/plugin-module-loader'
import { registerSecretFields } from '@/lib/plugins/plugin-secret-fields'
import {
  persistPluginConfig,
  withStoredSecrets,
} from '@/lib/plugins/plugin-secrets'
import {
  PluginUninstallRefusedError,
  uninstallPluginEverywhere,
} from '@/lib/plugins/uninstall-plugin'
import { useOptimisticSession } from '@/lib/session'
import { HOUSE_THEME_ID } from '@/lib/theme/house-theme'

export type PluginFeedback = { type: 'error' | 'success'; message: string }

/** How an attempt to put a plugin to work ended. */
export type TurnOnOutcome =
  /** Running. */
  | 'on'
  /** It needs a key or a sign-in first: open its page. */
  | 'needs-setup'
  /** The person said no to something it asked for. */
  | 'declined'
  /** It broke, and `feedback` says how. */
  | 'failed'

export type PluginDesk = {
  installed: Array<PluginInstance>
  instanceOf: (pluginId: string) => PluginInstance | undefined
  isInstalled: (pluginId: string) => boolean
  isActive: (pluginId: string) => boolean
  busyId: string | null
  setBusyId: (pluginId: string | null) => void
  feedbackOf: (pluginId: string) => PluginFeedback | null
  hasSavedConfig: (pluginId: string) => boolean
  /** What the form shows: typed, else saved, else the default. */
  draftOf: (manifest: PluginManifest) => Record<string, unknown>
  setDraft: (manifest: PluginManifest, key: string, value: unknown) => void
  /** Bundled ones come out of the app, the rest out of the registry. */
  turnOn: (
    manifest: PluginManifest,
    options?: {
      entry?: RegistryPluginEntry
      /** Say nothing on the way: a switch for a whole row reports once. */
      quiet?: boolean
    },
  ) => Promise<TurnOnOutcome>
  turnOff: (
    manifest: PluginManifest,
    options?: { quiet?: boolean },
  ) => Promise<boolean>
  saveConfig: (manifest: PluginManifest) => Promise<boolean>
  /** Asks first, then removes it everywhere. */
  askUninstall: (manifest: PluginManifest) => void
  /** Get a theme ready to be worn: installed and awake. */
  readyTheme: (
    manifest: PluginManifest,
    entry?: RegistryPluginEntry,
  ) => Promise<boolean>
  keepTheme: (manifest: PluginManifest) => void
  takeOffTheme: () => void
  loader: PluginModuleLoader
  saveState: (data: {
    pluginId: string
    enabled: boolean
    config: Record<string, unknown>
  }) => void
  requestFullTrust: ReturnType<typeof useFullTrustConsent>['requestFullTrust']
  requestInstallConsent: (target: InstallConsentTarget) => Promise<boolean>
  requestNetworkConsent: ReturnType<
    typeof useNetworkConsent
  >['requestNetworkConsent']
}

/** The mark of a plugin that can be seen right now, of all there may be. */
const markOnScreen = (pluginId: string): Element | null =>
  [
    ...document.querySelectorAll(
      `[data-plugin-mark="${CSS.escape(pluginId)}"]`,
    ),
  ].find((mark) => {
    const { top, bottom } = mark.getBoundingClientRect()
    return (
      mark.checkVisibility({ visibilityProperty: true }) &&
      bottom > 0 &&
      top < window.innerHeight
    )
  }) ?? null

/** What was just installed jumps to where it will be found. */
const toInstalledTab = (mark: Element | null): void => {
  const tab = document.querySelector('[data-plugins-tab="installed"]')
  if (!tab || tab.getAttribute('aria-current')) return
  void jumpTo(mark, tab.querySelector('svg')).then(() => kick(tab, 2.4))
}

const PluginDeskContext = createContext<PluginDesk | null>(null)

export function usePluginDesk(): PluginDesk {
  const desk = useContext(PluginDeskContext)
  if (!desk) throw new Error('usePluginDesk needs a PluginDeskProvider')
  return desk
}

export function PluginDeskProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { pluginManager, pluginStateVersion, notifyPluginStateChange } =
    usePairlens()
  const { session } = useOptimisticSession()
  const { activeThemeId, selectTheme } = useThemePluginContext()
  const { requestFullTrust, dialog: fullTrustDialog } = useFullTrustConsent()
  const {
    requestInstallConsent,
    finishInstall,
    dialog: installConsentDialog,
  } = usePluginInstallConsent()
  const { requestNetworkConsent, dialog: networkConsentDialog } =
    useNetworkConsent()

  const { effectiveUrl } = useRegistrySettings()
  const loaderRef = useRef<PluginModuleLoader | null>(null)
  if (!loaderRef.current)
    loaderRef.current = new PluginModuleLoader(effectiveUrl)
  loaderRef.current.setRegistryUrl(effectiveUrl)
  const loader = loaderRef.current
  const inFlight = useRef(new Set<string>())

  const [busyId, setBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Record<string, PluginFeedback>>({})
  const [drafts, setDrafts] = useState<Record<string, Record<string, unknown>>>(
    {},
  )
  // The manifest, not an id: what is behind the dialog can change while it is
  // open, and confirming must remove what the person was looking at.
  const [leaving, setLeaving] = useState<PluginManifest | null>(null)

  const installed = useMemo(
    () => pluginManager.getInstalledPlugins(),
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
    [pluginManager, pluginStateVersion],
  )
  // Read live, not from the memo above: a handler asks right after it changed
  // something, before React has rendered.
  const instanceOf = useCallback(
    (pluginId: string) =>
      pluginManager
        .getInstalledPlugins()
        .find((p) => p.manifest.id === pluginId),
    [pluginManager],
  )
  const isInstalled = useCallback(
    (pluginId: string) => instanceOf(pluginId) !== undefined,
    [instanceOf],
  )
  const isActive = useCallback(
    (pluginId: string) => instanceOf(pluginId)?.status === 'active',
    [instanceOf],
  )

  const statesQuery = useQuery({
    queryKey: queryKeys.pluginStates(),
    queryFn: () => api.getPluginStates(),
  })
  const states = useMemo(() => {
    const map: Record<string, PluginStateResponse | undefined> = {}
    for (const state of statesQuery.data ?? []) map[state.pluginId] = state
    return map
  }, [statesQuery.data])
  const { mutate: saveState } = useMutation({
    mutationFn: (data: {
      pluginId: string
      enabled: boolean
      config: Record<string, unknown>
    }) => api.setPluginState(data),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.pluginStates() }),
  })

  const say = useCallback(
    (pluginId: string, type: PluginFeedback['type'], message: string) =>
      setFeedback((prev) => ({ ...prev, [pluginId]: { type, message } })),
    [],
  )
  const hush = useCallback(
    (pluginId: string) =>
      setFeedback((prev) => {
        if (!(pluginId in prev)) return prev
        const next = { ...prev }
        delete next[pluginId]
        return next
      }),
    [],
  )

  /**
   * The whole config, the fields no form shows included. Secrets are not in
   * the saved state: they come from the secret store, so what is written back
   * carries them too and saving one field never erases a sign-in.
   */
  const configOf = (manifest: PluginManifest): Record<string, unknown> => {
    const config = withStoredSecrets(
      manifest.id,
      states[manifest.id]?.config ?? {},
    )
    for (const [key, field] of editableConfigFields(manifest)) {
      config[key] ??= field.default ?? (field.type === 'boolean' ? false : '')
    }
    return { ...config, ...drafts[manifest.id] }
  }
  const draftOf = (manifest: PluginManifest): Record<string, unknown> => {
    const config = configOf(manifest)
    return Object.fromEntries(
      editableConfigFields(manifest).map(([key]) => [key, config[key]]),
    )
  }
  const setDraft = (manifest: PluginManifest, key: string, value: unknown) => {
    hush(manifest.id)
    setDrafts((prev) => ({
      ...prev,
      [manifest.id]: { ...prev[manifest.id], [key]: value },
    }))
  }

  /** A `fetch` that never got an answer throws a bare TypeError. */
  const whyNot = (err: unknown): string =>
    err instanceof TypeError
      ? t('pluginStore.downloadFailed')
      : err instanceof Error
        ? err.message
        : t('pluginStore.operationFailed')

  /** Start it, and write down everywhere that it is on. */
  const activate = async (manifest: PluginManifest) => {
    const config = configOf(manifest)
    await pluginManager.activatePlugin(
      manifest.id,
      buildActivationConfig(manifest.id, config),
    )
    setLedgerEnabled(manifest.id, true)
    // Only what was typed here is worth writing: an untouched plugin keeps
    // the config it has.
    if (drafts[manifest.id]) await persistPluginConfig(manifest.id, config)
    track('plugin_toggled', { plugin_id: manifest.id, enabled: true })
    saveState({ pluginId: manifest.id, enabled: true, config })
  }

  /**
   * Fetch a plugin from the registry, ask what has to be asked, install and
   * start it. Answers whether it was installed: `false` is a no from the
   * person, and leaves nothing behind.
   */
  const installRemote = async (
    entry: RegistryPluginEntry,
  ): Promise<boolean> => {
    const { manifest } = entry
    const community = isCommunityEntry(entry)
    let running: PluginManifest | null

    if (needsInstallConsent(manifest, community)) {
      // Community plugins, and any plugin with its own panes, are asked about
      // BEFORE their code is downloaded. What the person approves is recorded
      // and is all the plugin gets: the sandbox only reaches approved hosts
      // and only approved panes mount. The window stays while it comes in, so
      // a failure is said where the button is, and pressing it tries again.
      const wanted = permissionsOf(manifest)
      let answered = false
      for (;;) {
        const ok = await requestInstallConsent({
          id: manifest.id,
          name: pluginTitle(manifest),
          icon: manifest.icon,
          themeColors: manifest.theme?.previewColors,
          author: manifest.author,
          githubUser: entry.githubUser,
          sourceUrl: entry.sourceUrl,
          community,
          permissions: wanted,
          panelLabels: remotePanelLabels(manifest, (v) => localizedText(v)),
          mode: 'install',
        })
        if (!answered) {
          track('plugin_install_consent', {
            plugin_id: manifest.id,
            outcome: ok ? 'approved' : 'declined',
            community,
            remote_panels: wanted.panels.length,
          })
        }
        answered = true
        if (!ok) return false
        try {
          running = await bringIn(entry, wanted)
          if (running) toInstalledTab(await finishInstall('installed'))
          else await finishInstall('called-off')
          break
        } catch (err) {
          await finishInstall({
            failed: whyNot(err),
          })
        }
      }
    } else {
      running = await bringIn(entry)
      if (running) toInstalledTab(markOnScreen(manifest.id))
    }
    if (!running) return false

    // Surface any external hosts the plugin needs (desktop only); on consent,
    // persist the grant and reload so the widened CSP applies.
    const consent = await requestAndApplyNetworkConsent(
      running,
      requestNetworkConsent,
    )
    if (consent === 'granted') reloadForGrants()
    return true
  }

  /**
   * Download it, check it is what was approved, and start it. Answers the
   * manifest that runs, or `null` when the person kept it out of the page.
   */
  const bringIn = async (
    entry: RegistryPluginEntry,
    approved?: PluginPermissions,
  ): Promise<PluginManifest | null> => {
    const { id } = entry.manifest
    const community = isCommunityEntry(entry)

    // Try sandboxed (default). If the plugin needs the main realm (UI
    // contributions), ask for explicit full-trust consent and retry.
    let trust: PluginTrustLevel = 'sandboxed'
    let pluginModule
    try {
      pluginModule = await loader.fetchAndCache(entry, undefined, approved)
    } catch (err) {
      if (!(err instanceof PluginFullTrustRequiredError)) throw err
      // Community plugins are permanently sandbox-only: never offer the
      // full-trust grant. (The loader independently clamps community-signed
      // code to the sandbox, so this is UX, not the enforcement.)
      if (community) {
        await loader.evict(id)
        throw new Error(
          t('pluginStore.communityFullTrustBlocked', {
            name: entry.manifest.name,
          }),
        )
      }
      const granted = await requestFullTrust({
        id,
        icon: entry.manifest.icon,
        name: entry.manifest.name,
        author: entry.manifest.author,
      })
      if (!granted) {
        // Leave nothing behind: without the cached code the plugin is simply
        // not installed and can be tried again later.
        await loader.evict(id)
        return null
      }
      trust = 'full'
      pluginModule = await loader.fetchAndCache(entry, 'full')
    }

    if (pluginModule.manifest.id !== id) {
      pluginModule.dispose?.()
      await loader.evict(id)
      throw new Error(
        `Plugin ID mismatch: registry says "${id}" but module declares "${pluginModule.manifest.id}"`,
      )
    }

    // The module's own manifest is what runs. If it asks for more than the
    // listing that was just approved, nothing is installed.
    if (
      approved &&
      !isEmptyPermissions(
        permissionsBeyond(approved, permissionsOf(pluginModule.manifest)),
      )
    ) {
      pluginModule.dispose?.()
      await loader.evict(id)
      throw new Error(
        t('pluginStore.installConsent.mismatch', {
          name: pluginTitle(entry.manifest),
        }),
      )
    }

    // Recorded in the local ledger before activation: the pane registration
    // that activation triggers reads the recorded consent to decide which
    // panes mount.
    const config = configOf(pluginModule.manifest)
    // Not in the manager yet, so say which fields are secret before the
    // ledger write that has to leave them out.
    registerSecretFields(pluginModule.manifest)
    upsertLedgerEntry({
      pluginId: id,
      source: 'registry',
      enabled: true,
      config,
      version: pluginModule.manifest.version,
      trust,
      consent: approved
        ? consentFor(approved, pluginModule.manifest.version)
        : undefined,
    })

    try {
      await pluginManager.installPlugin(
        pluginModule.manifest,
        pluginModule.factory,
      )
      await pluginManager.activatePlugin(id, buildActivationConfig(id, config))
    } catch (err) {
      removeFromLedger(id)
      throw err
    }
    track('plugin_installed', { plugin_id: id })
    saveState({ pluginId: id, enabled: true, config })

    return pluginModule.manifest
  }

  const turnOn: PluginDesk['turnOn'] = async (manifest, options = {}) => {
    const { id } = manifest
    if (inFlight.current.has(id)) return 'failed'
    inFlight.current.add(id)
    hush(id)
    setBusyId(id)
    try {
      const fresh = !isInstalled(id)
      // Turning on something that is missing its key would throw from inside
      // the plugin. It comes back installed and off, and its page asks.
      const typed = configOf(manifest)
      const awaiting = missingRequiredConfig(manifest).some(
        ({ key }) => !typed[key],
      )
      if (fresh && isReinstallableBundledPlugin(id)) {
        // Bundled plugins install from the compiled-in bundle, never from the
        // registry: downloading one would rewrite its ledger source and it
        // would stop being a built-in for good.
        await reinstallBundledPlugin({
          manager: pluginManager,
          pluginId: id,
          activate: !awaiting,
          persistState: saveState,
        })
        if (!options.quiet) toInstalledTab(markOnScreen(id))
      } else if (fresh && options.entry?.moduleUrl) {
        if (!(await installRemote(options.entry))) return 'declined'
      } else if (!awaiting && !isActive(id)) {
        await activate(manifest)
      }
      notifyPluginStateChange()
      if (awaiting && !isActive(id)) return 'needs-setup'
      if (!options.quiet) {
        toast.success(pluginTitle(manifest), {
          ...ABOUT.plugins,
          description: fresh
            ? t('pluginStore.installedToast')
            : t('pluginStore.activated'),
        })
      }
      return 'on'
    } catch (err) {
      const message = whyNot(err)
      say(id, 'error', message)
      if (!options.quiet) {
        toast.error(
          t('pluginStore.toggleFailedEnable', { name: pluginTitle(manifest) }),
          { description: message },
        )
      }
      return 'failed'
    } finally {
      inFlight.current.delete(id)
      setBusyId(null)
    }
  }

  const takeOffTheme = () => {
    selectTheme(null)
    track('theme_changed', { theme: 'default' })
  }

  const turnOff: PluginDesk['turnOff'] = async (manifest, options = {}) => {
    const { id } = manifest
    hush(id)
    setBusyId(id)
    try {
      // A theme that is being worn hands the palette back first: the plugin
      // is about to stop answering for it.
      if (isThemeManifest(manifest) && activeThemeId === id) takeOffTheme()
      await pluginManager.deactivatePlugin(id)
      setLedgerEnabled(id, false)
      track('plugin_toggled', { plugin_id: id, enabled: false })
      saveState({
        pluginId: id,
        enabled: false,
        config: states[id]?.config ?? instanceOf(id)?.config ?? {},
      })
      notifyPluginStateChange()
      return true
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      say(id, 'error', message)
      if (!options.quiet) {
        toast.error(
          t('pluginStore.toggleFailedDisable', { name: pluginTitle(manifest) }),
          { description: message },
        )
      }
      return false
    } finally {
      setBusyId(null)
    }
  }

  const saveConfig: PluginDesk['saveConfig'] = async (manifest) => {
    const { id } = manifest
    hush(id)
    const config = configOf(manifest)
    for (const [key, field] of editableConfigFields(manifest)) {
      if (field.required && !config[key]) {
        say(
          id,
          'error',
          t('pluginStore.fieldRequired', { label: localizedText(field.label) }),
        )
        return false
      }
    }
    setBusyId(id)
    try {
      if (isActive(id)) await pluginManager.deactivatePlugin(id)
      await pluginManager.activatePlugin(id, buildActivationConfig(id, config))
      setLedgerEnabled(id, true)
      await persistPluginConfig(id, config)
      track('plugin_toggled', { plugin_id: id, enabled: true })
      saveState({ pluginId: id, enabled: true, config })
      notifyPluginStateChange()
      say(id, 'success', t('pluginStore.activatedWithConfig'))
      return true
    } catch (err) {
      say(
        id,
        'error',
        err instanceof Error ? err.message : t('pluginStore.activationFailed'),
      )
      return false
    } finally {
      setBusyId(null)
    }
  }

  /**
   * Remove a plugin for good. Bundled plugins leave a ledger tombstone so boot
   * skips them; the store keeps listing them with an Install button, which is
   * what makes dropping a whole asset class a reversible decision.
   */
  const uninstall = async (manifest: PluginManifest) => {
    const { id } = manifest
    hush(id)
    setBusyId(id)
    try {
      // One sequence for every surface: manager, ledger, module cache, network
      // grant, server state, pins. A worn theme is taken off in there too.
      await uninstallPluginEverywhere({
        manager: pluginManager,
        pluginId: id,
        moduleLoader: loader,
        signedIn: session !== null,
      })
      notifyPluginStateChange()
      toast.success(pluginTitle(manifest), {
        ...ABOUT.plugins,
        description: t('pluginStore.uninstalledToast'),
      })
    } catch (err) {
      const message =
        err instanceof PluginUninstallRefusedError
          ? t('pluginStore.uninstallRefusedCore')
          : err instanceof Error
            ? err.message
            : t('pluginStore.operationFailed')
      say(id, 'error', message)
      toast.error(pluginTitle(manifest), { description: message })
    } finally {
      setBusyId(null)
      setLeaving(null)
    }
  }

  const readyTheme: PluginDesk['readyTheme'] = async (manifest, entry) => {
    if (manifest.id === HOUSE_THEME_ID || isActive(manifest.id)) return true
    return (await turnOn(manifest, { entry, quiet: true })) === 'on'
  }

  const keepTheme = (manifest: PluginManifest) => {
    selectTheme(manifest.id)
    track('theme_changed', { theme: manifest.id })
    toast.success(pluginTitle(manifest), {
      ...ABOUT.plugins,
      description: t('pluginStore.themeAppliedToast'),
    })
  }

  const desk: PluginDesk = {
    installed,
    instanceOf,
    isInstalled,
    isActive,
    busyId,
    setBusyId,
    feedbackOf: (pluginId) => feedback[pluginId] ?? null,
    hasSavedConfig: (pluginId) =>
      Object.keys(states[pluginId]?.config ?? {}).length > 0,
    draftOf,
    setDraft,
    turnOn,
    turnOff,
    saveConfig,
    askUninstall: setLeaving,
    readyTheme,
    keepTheme,
    takeOffTheme,
    loader,
    saveState,
    requestFullTrust,
    requestInstallConsent,
    requestNetworkConsent,
  }

  return (
    <PluginDeskContext.Provider value={desk}>
      {children}
      <ConfirmUninstallDialog
        manifest={leaving}
        onOpenChange={(open) => {
          if (!open) setLeaving(null)
        }}
        onConfirm={(manifest) => void uninstall(manifest)}
      />
      {fullTrustDialog}
      {installConsentDialog}
      {networkConsentDialog}
    </PluginDeskContext.Provider>
  )
}
