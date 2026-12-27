// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'

import type { DiscoverySectionId } from '@/lib/layout/workspaces/discovery-sections'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { MessageAction, PageMessage } from '@/components/chrome/page-message'
import { DiscoveryAssistantSurface } from '@/components/discovery/discovery-assistant-surface'
import { DiscoveryTopBar } from '@/components/discovery/discovery-top-bar'
import { DiscoveryWarmer } from '@/components/discovery/discovery-warmer'
import { EquitiesConnectDialog } from '@/components/equities/equities-connect-dialog'
import { LayoutShell } from '@/components/layout/layout-shell'
import { useCatalog } from '@/hooks/use-market-instruments'
import { useDiscoverySections } from '@/hooks/use-discovery-sections'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { LayoutProvider } from '@/lib/layout/context'
import { WorkspaceProvider, useWorkspace } from '@/lib/layout/workspace-context'
import { useApplyPreset } from '@/lib/layout/use-apply-preset'
import { useRoutePresets } from '@/lib/layout/use-route-presets'
import { track } from '@/lib/analytics-events'
import { afterPaint } from '@/lib/after-paint'
import { usePairlens } from '@/lib/pairlens-provider'
import {
  DEFAULT_DISCOVERY_SECTION,
  isDiscoverySectionId,
  resolveSection,
} from '@/lib/layout/workspaces/discovery-sections'
import { discoveryWorkspaceFor } from '@/lib/layout/workspaces/discovery-workspace'
import { DiscoverySectionProvider } from '@/lib/discovery-section-context'
import { ActivePairProvider } from '@/lib/active-pair-context'
import { ActiveWalletProvider } from '@/lib/active-wallet-context'
import { ChartTerminalAutoProvider } from '@/lib/chart-terminal-context'

/**
 * `?preset=<template id>` applies a named Discovery preset once on arrival and
 * then strips itself from the URL, so a pane elsewhere in the app can send the
 * user here WITH a board rather than dropping them on whatever Discovery
 * happened to look like. Validated to a template id shape; nothing is applied
 * unless the id is actually in this route's preset menu.
 *
 * `?section=<asset class>` picks which asset-class section is open. Optional:
 * without it the route opens on the section this device used last, so the
 * param is a way to LINK to a section, not the record of which one is active.
 */
const PRESET_ID_RE = /^[a-z0-9][a-z0-9:_-]{0,127}$/

type DiscoverySearch = { preset?: string; section?: DiscoverySectionId }

/** Where this device left Discovery. Local: another screen is not this one. */
const LAST_SECTION_KEY = 'discovery.section'

export const Route = createFileRoute('/_terminal/')({
  component: DiscoveryPage,
  validateSearch: (search: Record<string, unknown>): DiscoverySearch => {
    const out: DiscoverySearch = {}
    const preset = search['preset']
    if (typeof preset === 'string' && PRESET_ID_RE.test(preset)) {
      out.preset = preset
    }
    const section = search['section']
    if (isDiscoverySectionId(section)) out.section = section
    return out
  },
})

/**
 * Applies the `?preset=` board once it is available — plugins activate after
 * first paint, so the preset the link names may arrive a beat later.
 */
function PresetFromSearch() {
  const { preset: requested, section } = Route.useSearch()
  const navigate = useNavigate()
  const applyPreset = useApplyPreset()
  const presets = useRoutePresets(useWorkspace())
  // A board can hold panels of several plugins: with only some of them up it
  // would open with holes.
  const { pluginsReady } = usePairlens()
  const applied = useRef(false)

  const preset = requested ? presets[requested] : undefined

  useEffect(() => {
    if (!pluginsReady || !requested || !preset || applied.current) return
    applied.current = true
    applyPreset(requested, preset)
    // Strip the preset, keep the section: the board is a one-shot instruction,
    // the section is where the user now is.
    void navigate({
      to: '/',
      search: section ? { section } : {},
      replace: true,
    })
  }, [pluginsReady, requested, preset, section, applyPreset, navigate])

  return null
}

function NoDiscoveryState() {
  const { t } = useTranslation()
  return (
    <PageMessage
      title={t('routes.discovery.noInstrumentCatalog')}
      body={t('routes.discovery.noInstrumentCatalogDescription')}
    >
      <MessageAction nativeButton={false} render={<Link to="/plugins" />}>
        {t('routes.discovery.goToPlugins')}
      </MessageAction>
    </PageMessage>
  )
}

/**
 * One section of Discovery: its own workspace, its own persisted layout, its
 * own slice of the layouts menu.
 *
 * `key={section}` on the LayoutProvider is load-bearing, not decoration. The
 * route component survives a section change, and the provider initializes its
 * reducer lazily from the workspace's storage key — without the remount, the
 * persistence effect writes the OLD section's layout into the NEW section's
 * key on the first switch.
 */
function DiscoveryBoard() {
  const { preset, section: requestedSection } = Route.useSearch()
  const navigate = useNavigate()
  const { sections, reorder } = useDiscoverySections()
  const [remembered, setRemembered] = usePersistedState<string>(
    LAST_SECTION_KEY,
    DEFAULT_DISCOVERY_SECTION,
  )

  const active = resolveSection(sections, requestedSection, remembered)

  // A link into a section is also a choice to work there: remember it, so
  // coming back to a bare `/` lands on the same desk.
  useEffect(() => {
    if (active !== remembered) setRemembered(active)
  }, [active, remembered, setRemembered])

  // And the address says which desk that is, always — not only after the
  // user clicks a tab. A bare `/` is ambiguous the moment Discovery has
  // more than one section, to a shared link and to the assistant alike.
  //
  // Only ever FILLS IN a missing section, never corrects one. A link to a
  // section whose plugin has not activated yet resolves to the default for
  // a beat, and rewriting the address in that beat would burn the link
  // before the board it names ever appeared. Held back while a preset is
  // in flight too: that effect owns the URL until it has stripped itself.
  useEffect(() => {
    if (preset || requestedSection !== undefined) return
    void navigate({ to: '/', search: { section: active }, replace: true })
  }, [preset, requestedSection, active, navigate])

  // The tab answers the press at once and its board follows: building one is
  // the most the terminal ever does in one go. Two quick presses build only
  // the second.
  const [pressed, setPressed] = useState<DiscoverySectionId | null>(null)
  if (pressed === active) setPressed(null)
  const building = useRef<(() => void) | null>(null)
  const selectSection = useCallback(
    (id: DiscoverySectionId) => {
      setPressed(id)
      track('discovery_section_selected', { section: id })
      building.current?.()
      building.current = afterPaint(() => {
        building.current = null
        setRemembered(id)
        void navigate({ to: '/', search: { section: id }, replace: true })
      })
    },
    [navigate, setRemembered],
  )
  useEffect(() => () => building.current?.(), [])

  const workspace = discoveryWorkspaceFor(active)
  const [reached, setReached] = useState<DiscoverySectionId | null>(null)

  return (
    <DiscoverySectionProvider section={active}>
      <DiscoveryWarmer sections={sections} active={active} reached={reached} />
      <WorkspaceProvider config={workspace}>
        <LayoutProvider key={active}>
          <DiscoveryAssistantSurface
            section={active}
            sections={sections.map((entry) => entry.id)}
          />
          {preset ? <PresetFromSearch /> : null}
          {/* Says once, per device, why the stocks board comes up gated when
              no broker key has been provisioned. Inert on every other
              section and for anyone already connected. */}
          <EquitiesConnectDialog section={active} />
          <main className={PAGE_FRAME}>
            <DiscoveryTopBar
              sections={sections}
              activeSection={pressed ?? active}
              onSelectSection={selectSection}
              onReorderSections={reorder}
              onReachSection={setReached}
            />
            <LayoutShell />
          </main>
        </LayoutProvider>
      </WorkspaceProvider>
    </DiscoverySectionProvider>
  )
}

function DiscoveryPage() {
  const { pluginsReady } = usePairlens()
  const { hasDiscovery } = useCatalog()

  if (!hasDiscovery && pluginsReady) {
    return <NoDiscoveryState />
  }

  return (
    <ActivePairProvider initial={null}>
      <ActiveWalletProvider initial={null}>
        <ChartTerminalAutoProvider>
          <DiscoveryBoard />
        </ChartTerminalAutoProvider>
      </ActiveWalletProvider>
    </ActivePairProvider>
  )
}
