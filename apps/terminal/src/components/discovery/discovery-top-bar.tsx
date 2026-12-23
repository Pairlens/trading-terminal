// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Logo } from '@pairlens/design-system/logo'

import type {
  DiscoverySection,
  DiscoverySectionId,
} from '@/lib/layout/workspaces/discovery-sections'
import { HEADER_GROUP } from '@/components/chrome/header-chrome'
import { LayoutToolbar } from '@/components/layout/layout-toolbar'
import { PageHeader } from '@/components/page-header'
import { DiscoverySectionTabs } from '@/components/discovery/discovery-section-tabs'
import { DiscoveryVenuePicker } from '@/components/discovery/discovery-venue-picker'

type DiscoveryTopBarProps = {
  sections: Array<DiscoverySection>
  activeSection: DiscoverySectionId
  onSelectSection: (id: DiscoverySectionId) => void
  onReorderSections: (fromId: string, toId: string) => void
}

export function DiscoveryTopBar({
  sections,
  activeSection,
  onSelectSection,
  onReorderSections,
}: DiscoveryTopBarProps) {
  const { t } = useTranslation()
  const [workspacesOpen, setWorkspacesOpen] = useState(false)

  return (
    <PageHeader
      actions={
        <>
          <DiscoveryVenuePicker section={activeSection} />
          <LayoutToolbar
            open={workspacesOpen}
            onOpenChange={setWorkspacesOpen}
          />
        </>
      }
    >
      {/* Discovery is the front door, so the bar names it with the logo rather
          than the word. The price in the lenses takes the colour of the tab
          you are on. It holds still: real prices move all around it.

          `peek="rest"` keeps the shades out of the way of somebody changing
          tabs. They only drop after the pointer stayed on the logo itself for
          five seconds.

          The heading keeps its text for screen readers: the logo is the page
          title visually, "Discovery" is the page title out loud. */}
      <h1 aria-label={t('discovery.title')} className="shrink-0 leading-none">
        <Logo glasses peek="rest" asset={activeSection} className="w-10" />
      </h1>
      <div className={HEADER_GROUP}>
        <DiscoverySectionTabs
          sections={sections}
          active={activeSection}
          onSelect={onSelectSection}
          onReorder={onReorderSections}
        />
      </div>
    </PageHeader>
  )
}
