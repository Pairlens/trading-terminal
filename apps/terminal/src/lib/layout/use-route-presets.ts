// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The quick-apply presets a route's workspaces menu offers, live.
 *
 * `WorkspaceConfig.presets` is the built-in base, frozen at module scope so
 * the pair and discovery routes boot deterministically. The rest arrives from
 * whichever plugins are active: an asset-class family ships its own layouts
 * through `contributes.workspaces`, so the perp menu's "Default" is the futures
 * plugin's and goes the moment that plugin is disabled. Subscribing to the
 * registry is what makes it go without a reload.
 *
 * The route still boots on `defaultPreset` either way, so `mergeRoutePresets`
 * synthesizes the Default entry from it when no plugin offers one. Losing a
 * family must not leave the layout the page opened on unreachable.
 *
 * What is offered is what this window can show. A board built around a panel
 * that needs the desktop app is not in a browser's menu, and a panel whose
 * plugin is switched off leaves the board with its neighbours taking the room.
 *
 * Custom workspaces carry no `presetContext` and get the base untouched, which
 * for them is empty.
 */
import { useMemo, useSyncExternalStore } from 'react'

import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'
import { desktopPanels, paneTypesOf } from './desktop-panels'
import { usePaneRegistry } from './pane-registry'
import { pruneLayout } from './utils'
import type { RoutePreset } from '@/lib/workspace-store/catalog'
import type { PaneDefinition, TerminalLayout, WorkspaceConfig } from './types'
import {
  DEFAULT_PRESET_LABEL,
  mergeRoutePresets,
} from '@/lib/workspace-store/catalog'
import { isStandalone } from '@/lib/platform'
import { workspaceTemplateRegistry } from '@/lib/workspace-store/workspace-template-registry'

/** The board without the panels nobody provides, or null when none is left. */
function withKnownPanes(
  layout: TerminalLayout,
  defs: Record<string, PaneDefinition>,
): TerminalLayout | null {
  const known = paneTypesOf(layout).filter((type) => type in defs)
  if (known.length === 0) return null
  if (known.length === paneTypesOf(layout).length) return layout
  return pruneLayout({
    ...layout,
    columns: layout.columns.map((column) => ({
      ...column,
      cells: column.cells.map((cell) => {
        const panes = cell.panes.filter((pane) => pane.type in defs)
        const open = panes.indexOf(cell.panes[cell.activeTabIndex])
        return { ...cell, panes, activeTabIndex: Math.max(open, 0) }
      }),
    })),
  })
}

/** The boards of a menu that this window can really show. */
export function showablePresets(
  presets: Record<string, RoutePreset>,
  defs: Record<string, PaneDefinition>,
  desktop: boolean,
): Record<string, RoutePreset> {
  const out: Record<string, RoutePreset> = {}
  for (const [id, preset] of Object.entries(presets)) {
    // The way back to the board this page opens on is always there.
    if (preset.label === DEFAULT_PRESET_LABEL) {
      out[id] = preset
      continue
    }
    if (!desktop && desktopPanels(preset.layout, defs).length > 0) continue
    const layout = withKnownPanes(preset.layout, defs)
    if (!layout) continue
    const wide = preset.wide && withKnownPanes(preset.wide, defs)
    out[id] = { ...preset, layout, wide: wide ?? undefined }
  }
  return out
}

export function useRoutePresets(
  workspace: WorkspaceConfig,
): Record<string, RoutePreset> {
  const version = useSyncExternalStore(
    workspaceTemplateRegistry.subscribe,
    workspaceTemplateRegistry.getSnapshot,
    workspaceTemplateRegistry.getSnapshot,
  )
  const defs = usePaneRegistry().getDefinitions()

  const { presets, presetContext, assetClass, defaultPreset, widePreset } =
    workspace

  return useMemo(() => {
    if (!presetContext) return presets
    // Touch the version so the menu rebuilds when a plugin activates or goes.
    void version
    // Both routes are class-scoped now: a pair page serves one instrument
    // class, and so does each Discovery section.
    const cls = normalizeInstrumentClass(assetClass)
    return showablePresets(
      mergeRoutePresets(
        presets,
        workspaceTemplateRegistry.getTemplates(),
        presetContext,
        cls,
        { layout: defaultPreset, wide: widePreset },
      ),
      defs,
      isStandalone,
    )
  }, [
    presets,
    presetContext,
    assetClass,
    defaultPreset,
    widePreset,
    version,
    defs,
  ])
}
