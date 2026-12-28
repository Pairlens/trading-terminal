// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The desk at the top of its own page: drawn at once, and then with its real
 * panels in it.
 */
import { useCallback, useState } from 'react'

import { cn } from '@pairlens/ui/lib/utils'

import { NamedDeskDrawing } from './desk-drawing'
import { LiveDesk } from './live-desk'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'

export function DeskOnShow({ template }: { template: WorkspaceTemplate }) {
  const [covered, setCovered] = useState(false)
  return (
    <div className="relative min-h-[260px] flex-1">
      <NamedDeskDrawing
        layout={template.layout}
        classes={template.facets.assetClasses}
        seed={template.id}
        className={cn('h-full', covered && 'invisible')}
      />
      <LiveDesk
        template={template}
        onStands={useCallback(() => setCovered(true), [])}
      />
    </div>
  )
}
