// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── A research report, rendered in the chat ──────────────────────────
//
// deep_research replaced the research pane, and a pane's worth of
// rendering came with it: numbered citations wired to their sources,
// prices and tickers turned into chart links, source cards with
// favicons. Handing the model's raw markdown to the generic chat
// renderer would have thrown all of that away, so the report keeps its
// own presentation and just lives inside a message now.

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronRight, FileSearch } from 'lucide-react'
import { cn } from '@pairlens/ui'

import type { ResearchSource } from '@/lib/research/web'
import { ResearchSectionRenderer } from '@/components/research/research-section-renderer'
import { ResearchSourceCard } from '@/components/research/research-source-card'

export type AssistantResearchCardProps = {
  /** What people call it. A token's or an event's id says nothing. */
  name?: string
  pair: string
  market: string
  report: string
  sources: Array<ResearchSource>
}

/** Reads a deep_research tool output, tolerating a half-streamed one. */
export function readResearchOutput(
  output: Record<string, unknown> | undefined,
): AssistantResearchCardProps | null {
  if (!output || typeof output.report !== 'string' || !output.report.trim()) {
    return null
  }
  const rawSources = Array.isArray(output.sources) ? output.sources : []
  return {
    name: typeof output.name === 'string' ? output.name : undefined,
    pair: typeof output.pair === 'string' ? output.pair : '',
    market: typeof output.market === 'string' ? output.market : '',
    report: output.report,
    sources: rawSources.filter(
      (source): source is ResearchSource =>
        !!source &&
        typeof (source as ResearchSource).url === 'string' &&
        typeof (source as ResearchSource).title === 'string',
    ),
  }
}

export function AssistantResearchCard({
  name,
  pair,
  market,
  report,
  sources,
}: AssistantResearchCardProps) {
  const { t } = useTranslation()
  // Collapsed by default: a full report is long, and the assistant's own
  // summary sits right underneath it. The user opens the report when the
  // summary is not enough.
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="assistant-tile overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        className="flex min-h-[52px] w-full cursor-pointer items-center gap-3 py-2 pr-3.5 pl-2.5 text-left hover:bg-(--ai-tile-hover)"
        aria-expanded={expanded}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-chip bg-field-iris text-ink">
          <FileSearch className="size-[18px]" />
        </span>
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-[14.5px] font-semibold">
            {pair
              ? t('assistantDock.researchCardTitle', {
                  pair: name || pair,
                  market,
                })
              : t('assistantDock.researchCardTitleGeneric')}
          </span>
          <span className="text-muted-foreground text-[12.5px]">
            {t('assistantDock.researchCardSources', { count: sources.length })}
          </span>
        </span>
        <ChevronRight
          className={cn(
            'size-4 shrink-0 transition-transform duration-150',
            expanded && 'rotate-90',
          )}
        />
      </button>

      {expanded ? (
        <div className="px-3.5 pt-3.5 pb-3.5">
          {/* The same structured renderers the research pane used: an
              executive summary, price action with sparklines, catalysts,
              trade setup, risk factors. A plain markdown dump would have
              thrown all of that away when the pane went. */}
          <ResearchSectionRenderer
            report={report}
            sources={sources}
            market={market}
            pair={pair}
          />
          {sources.length > 0 ? (
            <div className="mt-3 flex flex-col gap-1">
              {sources.map((source, index) => (
                <ResearchSourceCard
                  key={source.url}
                  url={source.url}
                  title={source.title}
                  index={index + 1}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
