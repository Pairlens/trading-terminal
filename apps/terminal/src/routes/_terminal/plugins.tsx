// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createFileRoute } from '@tanstack/react-router'

import type { PluginsTab } from '@/components/plugins/plugins-page'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { PLUGIN_TABS, PluginsPage } from '@/components/plugins/plugins-page'

type PluginsSearch = {
  tab?: PluginsTab
  /** The plugin whose page is open. */
  manage?: string
  /** The plugin whose details are open on the Installed tab. */
  show?: string
}

export const Route = createFileRoute('/_terminal/plugins')({
  component: PluginsRoute,
  validateSearch: (search: Record<string, unknown>): PluginsSearch => ({
    tab: PLUGIN_TABS.includes(search.tab as PluginsTab)
      ? (search.tab as PluginsTab)
      : undefined,
    manage: typeof search.manage === 'string' ? search.manage : undefined,
    show: typeof search.show === 'string' ? search.show : undefined,
  }),
})

function PluginsRoute() {
  const { tab, manage, show } = Route.useSearch()

  return (
    <main className={PAGE_FRAME}>
      <PluginsPage tab={tab ?? 'store'} manage={manage} show={show} />
    </main>
  )
}
