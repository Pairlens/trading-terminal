// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Install consent for plugins that bring their own panes or come from the
 * community tier.
 *
 * The model is the one VS Code and browser extensions use for permissions:
 * the user sees what a plugin asks for before its code runs, the answer is
 * recorded, and an update that asks for MORE does not get it silently. Here
 * the update still installs, but it runs inside the old grant: the sandbox
 * only lets it reach the hosts the user approved, and only the panes and
 * context the user approved are mounted. The Installed tab shows a review
 * prompt for the rest.
 */
import { isRemotePanelEntry } from './plugin-ledger'
import type { PluginConsent, PluginPermissions } from './plugin-ledger'

/**
 * Workspace context a remote panel may read. `workspace:active-wallet` is
 * deliberately absent: a plugin pane never learns which wallet you use.
 */
export const REMOTE_PANEL_CONTEXT: ReadonlyArray<string> = [
  'workspace:active-pair',
]

type ManifestLike = {
  network?: { hosts?: ReadonlyArray<string> }
  contributes?: { panels?: ReadonlyArray<unknown> }
}

const lower = (values: Iterable<string>): Array<string> =>
  [...new Set([...values].map((v) => v.toLowerCase()))].sort()

/** What a manifest asks for, normalized for comparison and display. */
export function permissionsOf(manifest: ManifestLike): PluginPermissions {
  const panels: Array<string> = []
  const context = new Set<string>()
  for (const panel of manifest.contributes?.panels ?? []) {
    if (!isRemotePanelEntry(panel)) continue
    const { id, requires } = panel as { id?: unknown; requires?: unknown }
    if (typeof id === 'string') panels.push(id)
    if (Array.isArray(requires)) {
      for (const r of requires) {
        if (typeof r === 'string' && REMOTE_PANEL_CONTEXT.includes(r)) {
          context.add(r)
        }
      }
    }
  }
  return {
    hosts: lower(manifest.network?.hosts ?? []),
    panels: [...new Set(panels)].sort(),
    context: [...context].sort(),
  }
}

/** The part of `wanted` that `granted` does not cover. */
export function permissionsBeyond(
  granted: PluginPermissions,
  wanted: PluginPermissions,
): PluginPermissions {
  const has = (list: ReadonlyArray<string>) => {
    const set = new Set(list.map((v) => v.toLowerCase()))
    return (v: string) => set.has(v.toLowerCase())
  }
  const host = has(granted.hosts)
  const panel = has(granted.panels)
  const ctx = has(granted.context)
  return {
    hosts: wanted.hosts.filter((h) => !host(h)),
    panels: wanted.panels.filter((p) => !panel(p)),
    context: wanted.context.filter((c) => !ctx(c)),
  }
}

export function isEmptyPermissions(p: PluginPermissions): boolean {
  return p.hosts.length === 0 && p.panels.length === 0 && p.context.length === 0
}

/** Build the record stored in the ledger when the user approves. */
export function consentFor(
  permissions: PluginPermissions,
  version: string,
): PluginConsent {
  return {
    hosts: [...permissions.hosts],
    panels: [...permissions.panels],
    context: [...permissions.context],
    version,
    approvedAt: Date.now(),
  }
}

/** Display names of a manifest's remote panels, by panel id. */
export function remotePanelLabels(
  manifest: ManifestLike,
  text: (value: never) => string | undefined,
): Record<string, string> {
  const labels: Record<string, string> = {}
  for (const panel of manifest.contributes?.panels ?? []) {
    if (!isRemotePanelEntry(panel)) continue
    const { id, label } = panel as { id?: unknown; label?: unknown }
    if (typeof id !== 'string') continue
    labels[id] = text(label as never) ?? id
  }
  return labels
}

/**
 * Whether a plugin needs the install sheet: every community plugin, and any
 * plugin that brings remote panels (whatever its tier), because a pane is
 * something the user will look at and should know where it came from.
 */
export function needsInstallConsent(
  manifest: ManifestLike,
  community: boolean,
): boolean {
  return community || permissionsOf(manifest).panels.length > 0
}
