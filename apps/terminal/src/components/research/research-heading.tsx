// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'

import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ResearchSection } from './parse-research-sections'

/**
 * The headings a report is asked for (lib/research/report-prompt.ts), and what
 * they are called here. They come in English whatever the rest is written in.
 */
export const SECTION_TITLES: Record<string, string> = {
  report: 'assistantDock.researchCardTitleGeneric',
  'executive-summary': 'research.headings.summary',
  'price-action': 'research.headings.price',
  'price-action-structure': 'research.headings.price',
  'catalysts-developments': 'research.headings.catalysts',
  'market-context': 'research.headings.context',
  'trade-setup': 'research.headings.setup',
  'what-would-prove-it-wrong': 'research.headings.wrong',
  'risk-factors': 'research.headings.risks',
  positioning: 'research.headings.positioning',
  'token-liquidity': 'research.headings.token',
  attention: 'research.headings.attention',
  'business-valuation': 'research.headings.business',
  'the-odds': 'research.headings.odds',
  'the-case-for': 'research.headings.for',
  'the-case-against': 'research.headings.against',
  'how-it-settles': 'research.headings.settles',
  'floor-offers': 'research.headings.floor',
}

/** A section's name in a research report, set like a heading in an answer. */
export function ResearchHeading({
  section: { heading, slug },
  icon: Icon,
  after,
}: {
  section: ResearchSection
  icon?: LucideIcon
  /** The section's one-word verdict, beside its name. */
  after?: ReactNode
}) {
  const { t } = useTranslation()
  const title = SECTION_TITLES[slug]
  return (
    <div className="mb-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
      <h3
        id={slug}
        className="flex scroll-mt-4 items-center gap-2 font-display text-[19px] leading-tight font-semibold tracking-[-0.03em]"
      >
        {Icon ? (
          <Icon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
            strokeWidth={2.25}
          />
        ) : null}
        {title ? t(title) : heading}
      </h3>
      {after}
    </div>
  )
}
