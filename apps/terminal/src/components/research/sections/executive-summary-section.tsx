// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Activity, TrendingDown, TrendingUp } from 'lucide-react'

import { Badge } from '@pairlens/ui/components/ui/badge'

import { ResearchHeading } from '../research-heading'
import { ResearchMarkdown } from '../research-markdown'
import { DefaultSection } from './default-section'
import type { ResearchSection } from '../parse-research-sections'

type SourceInfo = { url: string; title: string }

type Verdict = 'bullish' | 'bearish' | 'neutral'

const VERDICT_RE = /\*\*(Bullish|Bearish|Neutral)\*\*/i

const VERDICT_CONFIG: Record<
  Verdict,
  { icon: typeof TrendingUp; className: string }
> = {
  bullish: { icon: TrendingUp, className: 'bg-up-wash text-up' },
  bearish: { icon: TrendingDown, className: 'bg-down-wash text-down' },
  neutral: { icon: Activity, className: 'bg-raised text-foreground' },
}

function parseVerdict(body: string): Verdict | null {
  const match = body.match(VERDICT_RE)
  if (!match) return null
  return match[1].toLowerCase() as Verdict
}

export function ExecutiveSummarySection({
  section,
  sources,
}: {
  section: ResearchSection
  sources: Array<SourceInfo>
}) {
  const verdict = parseVerdict(section.body)

  // Graceful fallback: no verdict detected yet (streaming) → default
  if (!verdict) {
    return <DefaultSection section={section} sources={sources} />
  }

  const config = VERDICT_CONFIG[verdict]
  const Icon = config.icon

  return (
    <div>
      <ResearchHeading
        id={section.slug}
        after={
          <Badge className={config.className}>
            <Icon className="size-3" />
            {verdict.charAt(0).toUpperCase() + verdict.slice(1)}
          </Badge>
        }
      >
        {section.heading}
      </ResearchHeading>
      <ResearchMarkdown text={section.body} sources={sources} />
    </div>
  )
}
