// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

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
  onReachSection: (id: DiscoverySectionId | null) => void
}

export function DiscoveryTopBar({
  sections,
  activeSection,
  onSelectSection,
  onReorderSections,
  onReachSection,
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
      {/* The tabs say where you are; a screen reader still gets a title. */}
      <h1 className="sr-only">{t('discovery.title')}</h1>
      <div className={HEADER_GROUP}>
        <DiscoverySectionTabs
          sections={sections}
          active={activeSection}
          onSelect={onSelectSection}
          onReorder={onReorderSections}
          onReach={onReachSection}
        />
      </div>
    </PageHeader>
  )
}
