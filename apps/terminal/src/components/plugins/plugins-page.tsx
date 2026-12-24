// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Plugin Store and its five tabs.
 *
 * The tab you are on is the page's colour, so there is no second title saying
 * "Plugins" next to it. A plugin's own page lies over the tab it was opened
 * from instead of replacing it: going back finds the shelf, the search and the
 * scroll where they were. The address holds both, `?tab=` and `?manage=`.
 */
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  Blocks,
  Hammer,
  Plug,
  Radio,
  SlidersHorizontal,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { CapabilityProviders } from './capability-providers'
import { DevelopGuide } from './develop-guide'
import { InstalledPlugins } from './installed-plugins'
import { MarketConnectors } from './market-connectors'
import { PluginProductPage } from './plugin-product-page'
import { PluginStore } from './plugin-store'
import { usePluginCatalog } from './use-plugin-catalog'
import { PluginDeskProvider } from './use-plugin-desk'
import type { LucideIcon } from 'lucide-react'
import {
  HEADER_CHIP,
  HEADER_GROUP,
  HEADER_TAB,
  HEADER_TAB_ON,
} from '@/components/chrome/header-chrome'
import { sectionFill } from '@/components/chrome/rail-chrome'
import { PageHeader } from '@/components/page-header'
import { track } from '@/lib/analytics-events'

export const PLUGIN_TABS = [
  'store',
  'markets',
  'installed',
  'providers',
  'build',
] as const

export type PluginsTab = (typeof PLUGIN_TABS)[number]

const TABS: Record<PluginsTab, { icon: LucideIcon; label: string }> = {
  store: { icon: Blocks, label: 'pluginStore.backToStore' },
  markets: { icon: Radio, label: 'panes.markets' },
  installed: { icon: Plug, label: 'pluginStore.installedLabel' },
  providers: { icon: SlidersHorizontal, label: 'pluginStore.configuration' },
  build: { icon: Hammer, label: 'routes.plugins.tabBuild' },
}

export function PluginsPage({
  tab,
  manage,
  show,
}: {
  tab: PluginsTab
  /** The plugin whose page is open. */
  manage?: string
  /** The plugin whose details are open on the Installed tab. */
  show?: string
}) {
  return (
    <PluginDeskProvider>
      <Frame tab={tab} manage={manage} show={show} />
    </PluginDeskProvider>
  )
}

function Frame({
  tab,
  manage,
  show,
}: {
  tab: PluginsTab
  manage?: string
  show?: string
}) {
  const { t } = useTranslation()
  const catalog = usePluginCatalog()
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const open = manage ? catalog.find(manage) : undefined
  const openId = open?.manifest.id

  useEffect(() => {
    if (openId) track('plugin_page_viewed', { plugin_id: openId })
  }, [openId])

  return (
    <>
      <PageHeader
        actions={
          open ? (
            <div className={HEADER_GROUP}>
              <Link
                to="/plugins"
                search={{ tab, show }}
                className={HEADER_CHIP}
              >
                <ArrowLeft className="size-[15px]" />
                {t(
                  tab === 'store'
                    ? 'pluginStore.backToTheStore'
                    : 'pluginStore.back',
                )}
              </Link>
            </div>
          ) : (
            <div ref={setSlot} className={HEADER_GROUP} />
          )
        }
      >
        <nav
          aria-label={t('nav.plugins')}
          className={cn(HEADER_GROUP, 'overflow-x-auto [scrollbar-width:none]')}
        >
          {PLUGIN_TABS.map((id) => {
            const { icon: Icon, label } = TABS[id]
            const on = id === tab
            return (
              <Link
                key={id}
                to="/plugins"
                search={{ tab: id }}
                replace
                aria-current={on ? 'page' : undefined}
                data-plugins-tab={id}
                className={cn(
                  on ? HEADER_TAB_ON : HEADER_TAB,
                  on && sectionFill('plugins'),
                )}
              >
                <Icon
                  className="size-4"
                  strokeWidth={on ? 2.25 : 2}
                  aria-hidden
                />
                <span className={cn(!on && 'max-[1080px]:sr-only')}>
                  {t(label)}
                </span>
              </Link>
            )
          })}
        </nav>
      </PageHeader>

      <div className="relative min-h-0 flex-1">
        <div
          key={tab}
          inert={open !== undefined}
          className={cn(
            'h-full overflow-y-auto pr-2.5 pb-2.5',
            open && 'invisible',
          )}
        >
          {tab === 'store' ? (
            <PluginStore catalog={catalog} slot={open ? null : slot} />
          ) : tab === 'markets' ? (
            <MarketConnectors catalog={catalog} slot={open ? null : slot} />
          ) : tab === 'installed' ? (
            <InstalledPlugins show={show} slot={open ? null : slot} />
          ) : tab === 'providers' ? (
            <CapabilityProviders slot={open ? null : slot} />
          ) : (
            <DevelopGuide />
          )}
        </div>
        {open ? (
          <PluginProductPage
            key={open.manifest.id}
            entry={open}
            categoryLabel={catalog.categoryLabel(open)}
          />
        ) : null}
      </div>
    </>
  )
}
