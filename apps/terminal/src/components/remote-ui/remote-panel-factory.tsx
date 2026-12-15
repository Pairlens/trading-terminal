// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pane components for remote panels, built when a plugin activates.
 *
 * The pane registry takes one lazy component per panel. A remote panel has
 * no component of its own to ship, so this binds the generic host renderer
 * to one plugin's sandbox handle and one panel id. A re-activation builds
 * new components, which remounts the panes against the new sandbox.
 */
import { lazy } from 'react'
import type { ComponentType, LazyExoticComponent } from 'react'

import type { ContributedPanel, PluginInstance } from '@pairlens/plugin-system'
import type { RemotePanelProps } from './remote-panel'
import { getLedgerEntry, isRemotePanelEntry } from '@/lib/plugins/plugin-ledger'
import { getRemoteUi } from '@/lib/plugins/sandbox/sandboxed-plugin'

const ACTIVE_PAIR = 'workspace:active-pair'

function createRemotePanelComponent(
  props: RemotePanelProps,
): LazyExoticComponent<ComponentType> {
  return lazy(async () => {
    const { RemotePanel } = await import('./remote-panel')
    function BoundRemotePanel() {
      return <RemotePanel {...props} />
    }
    return { default: BoundRemotePanel }
  })
}

/**
 * The remote panels of an activated plugin that may mount, each with its
 * component, and the manifest entries to register them under.
 *
 * A panel mounts when the plugin's sandbox runtime renders it and the user
 * approved it. A plugin with no consent record is approved implicitly only
 * when it is NOT community-signed (a sideloaded package the user chose to
 * install by hand); a community plugin with no record mounts nothing until
 * the user reviews it. Panel `requires` is narrowed to the pair context the
 * user approved, so the header never offers a wallet binding to a plugin.
 */
export function remotePanelsFor(plugin: PluginInstance): {
  panels: Array<ContributedPanel>
  components: Record<string, LazyExoticComponent<ComponentType>>
} {
  const ui = getRemoteUi(plugin)
  const declared = (plugin.manifest.contributes?.panels ?? []).filter(
    isRemotePanelEntry,
  )
  if (!ui || declared.length === 0) return { panels: [], components: {} }

  const consent = getLedgerEntry(plugin.manifest.id)?.consent
  const panelApproved = (id: string) =>
    consent ? consent.panels.includes(id) : !ui.hardened
  const pairApproved = consent
    ? consent.context.includes(ACTIVE_PAIR)
    : !ui.hardened

  const panels: Array<ContributedPanel> = []
  const components: Record<string, LazyExoticComponent<ComponentType>> = {}
  for (const panel of declared) {
    if (!ui.panels.includes(panel.id) || !panelApproved(panel.id)) continue
    const sharePair =
      pairApproved && (panel.requires ?? []).includes(ACTIVE_PAIR)
    panels.push({
      ...panel,
      // A third-party plugin cannot add catalog keys; its inline label is
      // what the header shows.
      labelKey: undefined,
      descriptionKey: undefined,
      requires: (panel.requires ?? []).filter(
        (r) => !r.startsWith('workspace:') || (r === ACTIVE_PAIR && sharePair),
      ),
    })
    components[panel.id] = createRemotePanelComponent({
      pluginId: plugin.manifest.id,
      pluginName: plugin.manifest.name,
      panelId: panel.id,
      ui,
      sharePair,
      config: plugin.config ?? {},
    })
  }
  return { panels, components }
}
