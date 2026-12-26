// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { AlertTriangle } from 'lucide-react'

import { ResearchHeading } from '../research-heading'
import { ResearchMarkdown } from '../research-markdown'
import type { ResearchSection } from '../parse-research-sections'

type SourceInfo = { url: string; title: string }

export function RiskFactorsSection({
  section,
  sources,
}: {
  section: ResearchSection
  sources: Array<SourceInfo>
}) {
  return (
    <div className="rounded-chip bg-well p-3.5">
      <ResearchHeading id={section.slug} icon={AlertTriangle}>
        {section.heading}
      </ResearchHeading>
      <ResearchMarkdown text={section.body} sources={sources} />
    </div>
  )
}
