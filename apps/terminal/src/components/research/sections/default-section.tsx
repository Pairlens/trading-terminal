// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  Building2,
  Droplets,
  Gavel,
  Globe,
  MessagesSquare,
  Percent,
  Split,
  Tags,
  ThumbsDown,
  ThumbsUp,
  Users,
} from 'lucide-react'
import { ResearchHeading } from '../research-heading'
import { ResearchMarkdown } from '../research-markdown'
import type { LucideIcon } from 'lucide-react'

import type { ResearchSection } from '../parse-research-sections'

type SourceInfo = { url: string; title: string }

const SLUG_ICONS: Record<string, LucideIcon> = {
  'market-context': Globe,
  positioning: Users,
  'token-liquidity': Droplets,
  attention: MessagesSquare,
  'business-valuation': Building2,
  'the-odds': Percent,
  'the-case-for': ThumbsUp,
  'the-case-against': ThumbsDown,
  'how-it-settles': Gavel,
  'floor-offers': Tags,
  'what-would-prove-it-wrong': Split,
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
      <ResearchHeading section={section} icon={SLUG_ICONS[section.slug]} />
      <ResearchMarkdown text={section.body} sources={sources} />
    </div>
  )
}
