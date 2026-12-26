// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Activity, TrendingDown, TrendingUp } from 'lucide-react'

import { Badge } from '@pairlens/ui/components/ui/badge'

import { ResearchHeading } from '../research-heading'
import { ResearchMarkdown } from '../research-markdown'
import { DefaultSection } from './default-section'
import type { ResearchSection } from '../parse-research-sections'

type SourceInfo = { url: string; title: string }

type Verdict = 'bullish' | 'bearish' | 'neutral'

const VERDICT_RE = /\*\*(Bullish|Bearish|Neutral)[.:]?\*\*/i
/** The verdict where it was asked for: on its own, before the first sentence. */
const LEADING_VERDICT_RE =
  /^\s*\*\*(?:Bullish|Bearish|Neutral)[.:]?\*\*(?:[.:。：]\s*|\s*\n|\s*(?=[\p{Lu}\p{Lo}]))/iu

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
  const { t } = useTranslation()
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
        section={section}
        after={
          <Badge className={config.className}>
            <Icon className="size-3" />
            {t(`research.verdict.${verdict}`)}
          </Badge>
        }
      />
      {/* The badge says it, in the reader's language. */}
      <ResearchMarkdown
        text={section.body.replace(LEADING_VERDICT_RE, '')}
        sources={sources}
      />
    </div>
  )
}
