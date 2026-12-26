// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Copying a desk from the store into the user's own workspaces, with every
 * plugin it needs. One flow for the card, the peek and the desk's own page.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import type { ReactNode } from 'react'
import type { WorkspaceStoreRegistry } from '@/lib/workspace-store/provider'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { ABOUT, toast } from '@/lib/messages'
import { track } from '@/lib/analytics-events'
import { useFullTrustConsent } from '@/components/plugins/full-trust-consent'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { usePairlens } from '@/lib/pairlens-provider'
import { setPluginTrust } from '@/lib/plugins/plugin-ledger'
import {
  BundledPluginUnavailableError,
  reinstallBundledPlugin,
} from '@/lib/plugins/bootstrap-reinstall'
import { analyzeTemplateDependencies } from '@/lib/workspace-store/dependency-analysis'
import { templateToWorkspaceParams } from '@/lib/workspace-store/catalog'
import {
  templateDescription,
  templateName,
} from '@/lib/workspace-store/template-labels'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'
import { api, queryKeys } from '@/lib/api'

export type AddDeskOptions = {
  /** What to call the copy, when the user named it. */
  name?: string
  icon?: string
  /** Go straight to the copy instead of offering the way there. */
  thenOpen?: boolean
}

export type AddDesk = {
  /** Resolves to whether a copy was made: a permission can be declined. */
  add: (
    template: WorkspaceTemplate,
    options?: AddDeskOptions,
  ) => Promise<boolean>
  /** Opens the copy the user has of a desk. */
  open: (template: WorkspaceTemplate) => void
  /** Desks being copied right now (a plugin may have to start first). */
  adding: string | null
  /** Desk ids the user has a copy of. */
  owned: ReadonlySet<string>
  /** The permission dialog a desk with someone else's plugin asks for. */
  dialog: ReactNode
}

export function useAddDesk(registry: WorkspaceStoreRegistry): AddDesk {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { pluginManager, notifyPluginStateChange } = usePairlens()
  const paneRegistry = usePaneRegistry()
  const workspaces = useCustomWorkspacesStore((s) => s.workspaces)
  const createWorkspace = useCustomWorkspacesStore((s) => s.createWorkspace)
  const { requestFullTrust, dialog } = useFullTrustConsent()
  const [adding, setAdding] = useState<string | null>(null)
  const inFlight = useRef(false)

  // Restoring a plugin for a template writes the same server state the Plugin
  // Store reads, so it goes through a mutation rather than a bare API call —
  // otherwise the Store keeps showing the plugin as uninstalled until a reload.
  const saveState = useMutation({
    mutationFn: (data: {
      pluginId: string
      enabled: boolean
      config: Record<string, unknown>
    }) => api.setPluginState(data),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: queryKeys.pluginStates() }),
  }).mutate

  const goTo = useCallback(
    (workspaceId: string) =>
      void navigate({
        to: '/workspace/$workspaceId',
        params: { workspaceId },
      }),
    [navigate],
  )

  const add = useCallback(
    async (
      template: WorkspaceTemplate,
      { name: chosenName, icon, thenOpen = false }: AddDeskOptions = {},
    ) => {
      if (inFlight.current) return false
      inFlight.current = true
      setAdding(template.id)
      try {
        // Recomputed at click time, not read from the memo: a plugin can be
        // disabled or removed from another surface after the card rendered,
        // and applying against a stale report silently skips the plugin the
        // workspace actually needs.
        const report = analyzeTemplateDependencies(
          template,
          pluginManager.getInstalledPlugins(),
          (paneType) => paneRegistry.getPluginForPane(paneType),
        )

        // Security gate: every full-access plugin that isn't already trusted must
        // be explicitly approved before we adopt a workspace that relies on it.
        // Gather all approvals first and commit the grants only once every one
        // succeeds — so declining a later plugin never leaves an earlier one
        // silently granted full access to credentials and trades.
        const toTrust = report.untrustedFullTrust
        for (const plugin of toTrust) {
          const granted = await requestFullTrust({
            id: plugin.pluginId,
            name: plugin.name,
          })
          if (!granted) return false
        }
        for (const plugin of toTrust) {
          setPluginTrust(plugin.pluginId, 'full')
        }
        if (toTrust.length > 0) notifyPluginStateChange()

        // Bundled plugins this workspace needs come straight back from the
        // binary — first-party code, already trusted, no download. Uninstalled
        // and merely switched-off take the same call: `reinstallBundledPlugin`
        // revives the ledger row and activates either way, and a workspace
        // whose panels are dark because the connector is disabled is just as
        // broken as one whose connector is gone. Registry plugins still have to
        // be fetched by hand from the Plugin Store, which is what the "missing"
        // toast below is about.
        const bundledToRestore = report.plugins.filter(
          (p) =>
            p.bootstrap &&
            (p.status === 'missing-bundled' || p.status === 'disabled'),
        )
        const outcomes = await Promise.allSettled(
          bundledToRestore.map((p) =>
            reinstallBundledPlugin({
              manager: pluginManager,
              pluginId: p.pluginId,
              // Through the mutation, so the Plugin Store's cached states do
              // not go stale behind a workspace the user just adopted.
              persistState: (data) => saveState(data),
            }),
          ),
        )

        const restored: Array<string> = []
        // Failed to start (bad config, the connector threw): voiced once, by
        // the error toast below, and never counted again further down.
        const failed: Array<string> = []
        // Refused outright, because this deployment does not ship the family.
        // Nothing to install, so it belongs with the plugins that stay missing.
        const unavailableIds = new Set<string>()
        outcomes.forEach((outcome, i) => {
          const plugin = bundledToRestore[i]
          if (outcome.status === 'fulfilled') {
            restored.push(outcome.value.name)
          } else if (outcome.reason instanceof BundledPluginUnavailableError) {
            unavailableIds.add(plugin.pluginId)
          } else {
            failed.push(plugin.name)
          }
        })

        if (outcomes.length > 0) notifyPluginStateChange()
        if (restored.length > 0) {
          toast.success(
            t('workspaceStore.bundledInstalled', {
              names: restored.join(', '),
            }),
            ABOUT.workspaces,
          )
        }
        if (failed.length > 0) {
          toast.error(
            t('workspaceStore.bundledInstallFailed', {
              names: failed.join(', '),
            }),
          )
        }

        const name = chosenName ?? templateName(t, template)
        const id = createWorkspace({
          ...templateToWorkspaceParams(template),
          ...(icon ? { icon } : {}),
          // In the user's language: from here on it is their own board, and
          // the name they saw in the store is the one they will look for.
          name,
          description: templateDescription(t, template),
          templateId: template.id,
        })
        track('workspace_template_applied', {
          template_id: template.id,
          community: Boolean(template.community),
        })
        // Bump the provider's popularity counter (best-effort, if supported).
        const provider = registry.providerFor(template)
        if (template.community && provider?.capabilities.install) {
          void provider
            .install?.(template.community.submissionId)
            .then(() =>
              queryClient.invalidateQueries({
                queryKey: queryKeys.workspaceStore(),
              }),
            )
            .catch(() => {})
        }
        // What is still unmet: plugins this surface cannot install for the user
        // — registry downloads, unknown ids, and families this deployment
        // dropped. A plugin that came back but would not start is deliberately
        // absent: it already had its own toast, and counting it here would say
        // the same failure twice in two different words.
        const stillMissing = report.plugins.filter(
          (p) =>
            p.status === 'missing-remote' ||
            p.status === 'unknown' ||
            unavailableIds.has(p.pluginId),
        ).length
        if (thenOpen) goTo(id)
        const goThere = thenOpen
          ? {}
          : {
              action: {
                label: t('workspaceStore.openCopyShort'),
                onClick: () => goTo(id),
              },
            }
        if (stillMissing > 0) {
          toast.info(t('workspaceStore.addedWithMissing', { name }), {
            ...ABOUT.workspaces,
            ...goThere,
          })
        } else if (!thenOpen) {
          toast.success(t('workspaceStore.added', { name }), {
            ...ABOUT.workspaces,
            ...goThere,
          })
        }
        return true
      } finally {
        inFlight.current = false
        setAdding(null)
      }
    },
    [
      paneRegistry,
      requestFullTrust,
      pluginManager,
      notifyPluginStateChange,
      saveState,
      createWorkspace,
      goTo,
      queryClient,
      registry,
      t,
    ],
  )

  const owned = useMemo(
    () =>
      new Set(workspaces.flatMap((w) => (w.templateId ? [w.templateId] : []))),
    [workspaces],
  )

  const open = useCallback(
    (template: WorkspaceTemplate) => {
      // The newest copy: the one just made, if there are several.
      const copies = workspaces.filter((w) => w.templateId === template.id)
      const copy = copies.at(-1)
      if (copy) goTo(copy.id)
    },
    [workspaces, goTo],
  )

  return { add, open, adding, owned, dialog }
}
