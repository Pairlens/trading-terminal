// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { BarChart3, Globe } from 'lucide-react'
import { ResearchHeading } from '../research-heading'
import { ResearchMarkdown } from '../research-markdown'
import type { LucideIcon } from 'lucide-react'

import type { ResearchSection } from '../parse-research-sections'

type SourceInfo = { url: string; title: string }

const SLUG_ICONS: Record<string, LucideIcon> = {
  'price-action-structure': BarChart3,
  'market-context': Globe,
}

export function DefaultSection({
  section,
  sources,
}: {
  section: ResearchSection
  sources: Array<SourceInfo>
}) {
  return (
    <div>
      <ResearchHeading id={section.slug} icon={SLUG_ICONS[section.slug]}>
        {section.heading}
      </ResearchHeading>
      <ResearchMarkdown text={section.body} sources={sources} />
    </div>
  )
}
