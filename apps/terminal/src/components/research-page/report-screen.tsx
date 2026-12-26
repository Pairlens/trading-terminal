// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report: the answer first, then how long it holds, then the blocks it is
 * made of. What is out of date says so above everything else.
 */
import { ArrowRight, ArrowUp, Clock3, FileText, Globe } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import type { ReportBlock, ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { ResearchMarkdown } from '@/components/research/research-markdown'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { RESEARCH_AI } from '@/lib/research/desk'
import { researchEntry, useResearchStore } from '@/stores/research-store'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { ChartView } from '@/components/research-page/blocks/chart'
import {
  ClaimsView,
  TextView,
  TimelineView,
} from '@/components/research-page/blocks/claims'
import {
  BarsView,
  FactsView,
  OddsView,
  SplitView,
  TableView,
} from '@/components/research-page/blocks/figures'
import { FindsView } from '@/components/research-page/blocks/finds'
import { FlowView } from '@/components/research-page/blocks/flow'
import { MovesView, RankView } from '@/components/research-page/blocks/group'
import { LineView, StoryView } from '@/components/research-page/blocks/line'
import { GoodCard } from '@/components/research-page/good-card'
import { Column } from '@/components/research-page/kit'
import {
  ActAsides,
  BasisAsides,
} from '@/components/research-page/report-asides'
import { useResearchShell } from '@/components/research-page/shell'
import { AboutMark, MembersMark } from '@/components/research-page/thing'
import { useStart } from '@/components/research-page/use-start'
import {
  aboutName,
  aiText,
  askTitle,
  outReason,
  outSince,
  priceText,
  writtenText,
} from '@/components/research-page/words'

// ── The blocks ───────────────────────────────────────────────────────

/** Two of these stand side by side. The rest want the whole width. */
const HALVES: ReadonlySet<ReportBlock['kind']> = new Set([
  'bars',
  'split',
  'text',
])

export function rowsOf(
  blocks: ReadonlyArray<ReportBlock>,
): Array<Array<ReportBlock>> {
  const rows: Array<Array<ReportBlock>> = []
  for (const block of blocks) {
    const before = rows.at(-1)
    if (
      before?.length === 1 &&
      HALVES.has(block.kind) &&
      HALVES.has(before[0].kind)
    )
      before.push(block)
    else rows.push([block])
  }
  return rows
}

function Block({
  block,
  entry,
  report: { sources, members },
}: {
  block: ReportBlock
  entry: ResearchEntry
  report: ResearchReport
}): ReactNode {
  const { about } = entry.ask
  switch (block.kind) {
    case 'chart':
      return (
        <ChartView
          block={block}
          about={about}
          good={entry.good}
          left={Boolean(entry.out && entry.out.by !== 'day')}
        />
      )
    case 'bars':
      return <BarsView block={block} sources={sources} />
    case 'split':
      return <SplitView block={block} sources={sources} />
    case 'line':
      return <LineView block={block} about={about} />
    case 'claims':
      return <ClaimsView block={block} sources={sources} />
    case 'flow':
      return <FlowView block={block} members={members} sources={sources} />
    case 'moves':
      return <MovesView block={block} members={members} />
    case 'rank':
      return <RankView block={block} members={members} />
    case 'story':
      return <StoryView block={block} sources={sources} />
    case 'timeline':
      return <TimelineView block={block} sources={sources} />
    case 'finds':
      return <FindsView block={block} />
    case 'facts':
      return <FactsView block={block} />
    case 'text':
      return <TextView block={block} sources={sources} />
    case 'table':
      return <TableView block={block} sources={sources} />
    case 'odds':
      return <OddsView block={block} />
  }
}

// ── Above it ─────────────────────────────────────────────────────────

/** It is out of date: since when, why, and the way to a new one. */
function OutBand({ entry }: { entry: ResearchEntry }) {
  const { t, i18n } = useTranslation()
  const { sheet, open } = useResearchShell()
  const { again } = useStart(open)
  const switcher = useAiSwitcher()
  const choice = useAiChoice(RESEARCH_AI)
  const { id, out, next } = entry
  if (!out && !next) return null
  return (
    <section className="rs-band">
      <div className="min-w-0">
        <h2>
          {next
            ? t('researchPage.out.newer')
            : outSince(t, out?.at ?? 0, i18n.language)}
        </h2>
        {out ? <p>{outReason(t, entry)}</p> : null}
      </div>
      {next ? (
        <button
          type="button"
          className="rs-button"
          data-solid=""
          onClick={() => open(next)}
        >
          {t('researchPage.out.readNewer')}
          <ArrowRight size={21} strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <div className="rs-band-act">
          <button
            type="button"
            className="rs-button"
            data-solid=""
            onClick={() => again(id)}
          >
            {t('researchPage.out.look')}
            <ArrowRight size={21} strokeWidth={2.4} aria-hidden />
          </button>
          {choice ? (
            <>
              <AiWord choice={choice} switcher={switcher} />
              <AiPanel choice={choice} switcher={switcher} sheet={sheet} end />
            </>
          ) : null}
        </div>
      )}
    </section>
  )
}

function Meta({
  entry,
  report,
}: {
  entry: ResearchEntry
  report: ResearchReport
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { markets } = useAvailableMarkets()
  const { ask, ai, price } = entry
  const { about } = ask
  const pages = report.sources.length
  // Where its prices are from. For a company that is no more than a detail.
  const venue =
    about.kind === 'one' && about.ref.cls !== 'stocks'
      ? markets.find(({ value }) => value === about.ref.market)?.label
      : undefined
  const written = writtenText(t, entry.finishedAt ?? entry.askedAt, language)
  return (
    <div className="rs-meta">
      <span>
        {about.kind === 'group' ? (
          <MembersMark members={about.members} size={18} most={4} />
        ) : (
          <AboutMark about={about} size={18} />
        )}
        {venue ? `${aboutName(about)}, ${venue}` : aboutName(about)}
      </span>
      <span>
        <Clock3 size={15} strokeWidth={1.9} aria-hidden />
        {written}
        {price && about.kind === 'one'
          ? `. ${t('researchPage.report.at', { price: priceText(about.ref, price.value) })}`
          : null}
      </span>
      {pages > 0 ? (
        <span>
          <FileText size={15} strokeWidth={1.9} aria-hidden />
          {t('researchPage.report.pages', { count: pages })}
        </span>
      ) : (
        <span>
          <Globe size={15} strokeWidth={1.9} aria-hidden />
          <span className="first-letter:uppercase">
            {t('researchPage.where.terminal')}
          </span>
        </span>
      )}
      {ai ? <span>{aiText(t, ai, language)}</span> : null}
    </div>
  )
}

/** The answer, or the new answer over the one it had before. */
function Hero({
  entry,
  report,
}: {
  entry: ResearchEntry
  report: ResearchReport
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { ask, previous } = entry
  const { headline, summary } = report
  const before = previous ? researchEntry(previous) : undefined
  const title = askTitle(t, ask, language)
  if (!before?.headline)
    return (
      <header className="rs-hero">
        <span className="rs-bubble">{title}</span>
        <h1>{headline}</h1>
        <p>{summary}</p>
        <Meta entry={entry} report={report} />
      </header>
    )
  const at = before.finishedAt ?? before.askedAt
  const reason = outReason(t, before)
  return (
    <>
      <header className="rs-field rs-again">
        <span className="rs-bubble">{title}</span>
        <h1>{headline}</h1>
        <p>{summary}</p>
        <div className="rs-then">
          <div>
            <small>{writtenText(t, at, language)}</small>
            <p>{before.headline}</p>
          </div>
          <div>
            <small>{t('researchPage.report.why')}</small>
            <p>
              {reason ||
                t(
                  entry.origin === 'again'
                    ? 'researchPage.report.whySelf'
                    : 'researchPage.report.whyAsked',
                )}
            </p>
          </div>
        </div>
      </header>
      <Meta entry={entry} report={report} />
    </>
  )
}

/** What the one before it said, point by point. */
function Compared({ report: { compared } }: { report: ResearchReport }) {
  const { t } = useTranslation()
  if (!compared) return null
  const words = {
    still: 'still',
    gone: 'gone_claim',
    new: 'new_claim',
  } as const
  return (
    <Column title={t('researchPage.report.compared')}>
      <ul className="rs-checked">
        {compared.map(({ state, claim, text }) => (
          <li key={claim} data-state={state}>
            <div className="min-w-0">
              <b>{claim}</b>
              <p>{text}</p>
            </div>
            <em>{t(`researchPage.report.${words[state]}`)}</em>
          </li>
        ))}
      </ul>
    </Column>
  )
}

function AskAbout({ report }: { report: ResearchReport }) {
  const { t } = useTranslation()
  const { talk } = useResearchShell()
  const [typed, setTyped] = useState('')
  return (
    <form
      className="rs-question"
      onSubmit={(event) => {
        event.preventDefault()
        const question = typed.trim()
        if (!question) return
        setTyped('')
        // Not marked as typed: the headline in it is the model's.
        talk(
          t('researchPage.report.question', {
            title: report.headline,
            question,
          }),
        )
      }}
    >
      <input
        value={typed}
        autoComplete="off"
        aria-label={t('researchPage.report.askField')}
        placeholder={t('researchPage.report.askField')}
        onChange={(event) => setTyped(event.target.value)}
      />
      <button type="submit" aria-label={t('researchPage.report.send')}>
        <ArrowUp size={21} strokeWidth={2.4} aria-hidden />
      </button>
    </form>
  )
}

export function ReportScreen({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const { id } = entry
  const open = useResearchStore((state) => state.open)
  const [report, setReport] = useState(() => open(id))
  useEffect(() => setReport(open(id)), [id, open])

  if (!report)
    return <p className="rs-foot px-3 py-8">{t('researchPage.report.gone')}</p>

  const [first, ...rest] = rowsOf(report.blocks)
  const draw = (row: Array<ReportBlock>, i: number) => (
    <div key={i} className={row.length > 1 ? 'rs-two' : 'rs-block'}>
      {row.map((block, at) => (
        <Block
          key={`${at}${block.kind}`}
          block={block}
          entry={entry}
          report={report}
        />
      ))}
    </div>
  )
  return (
    <div className="rs-page">
      <OutBand entry={entry} />
      <article className="rs-report" data-wide="">
        <div className="rs-main">
          <Hero entry={entry} report={report} />
          {first ? draw(first, 0) : null}
          <Compared report={report} />
          {rest.map((row, i) => draw(row, i + 1))}
          {report.plain ? (
            <section className="rs-col rs-plain">
              <ResearchMarkdown text={report.plain} sources={report.sources} />
            </section>
          ) : null}
          <AskAbout report={report} />
          <p className="rs-foot rs-legal">{t('researchPage.report.legal')}</p>
        </div>
        <aside className="rs-sides">
          <div className="rs-side">
            <GoodCard entry={entry} />
            <ActAsides entry={entry} report={report} />
          </div>
          <div className="rs-side">
            <BasisAsides entry={entry} report={report} />
          </div>
        </aside>
      </article>
    </div>
  )
}
