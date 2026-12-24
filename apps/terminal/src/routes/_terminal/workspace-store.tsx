// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { createFileRoute } from '@tanstack/react-router'

import type { AssetClass } from '@/lib/workspace-store/types'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { WorkspaceStore } from '@/components/workspace-store/workspace-store'
import { ASSET_CLASSES } from '@/lib/workspace-store/catalog'

type WorkspaceStoreSearch = {
  /** The desk whose page is open. */
  template?: string
  /** Pre-selects the asset-class facet (links from a pair page's menu). */
  assetClass?: AssetClass
}

export const Route = createFileRoute('/_terminal/workspace-store')({
  component: WorkspaceStorePage,
  validateSearch: (search: Record<string, unknown>): WorkspaceStoreSearch => ({
    template: typeof search.template === 'string' ? search.template : undefined,
    assetClass: ASSET_CLASSES.includes(search.assetClass as AssetClass)
      ? (search.assetClass as AssetClass)
      : undefined,
  }),
})

function WorkspaceStorePage() {
  const { template, assetClass } = Route.useSearch()

  return (
    <main className={PAGE_FRAME}>
      <WorkspaceStore
        {...(template ? { templateId: template } : {})}
        {...(assetClass ? { initialAssetClass: assetClass } : {})}
      />
    </main>
  )
}
