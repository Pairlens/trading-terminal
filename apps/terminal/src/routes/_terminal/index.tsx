// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createFileRoute } from '@tanstack/react-router'

import type { DiscoverySectionId } from '@/lib/layout/workspaces/discovery-sections'
import { desktopPage } from '@/lib/desktop-page'
import { isDiscoverySectionId } from '@/lib/layout/workspaces/discovery-sections'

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

export const Route = createFileRoute('/_terminal/')({
  component: desktopPage(() =>
    import('@/components/discovery/discovery-page').then((m) => ({
      default: m.DiscoveryPage,
    })),
  ),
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
