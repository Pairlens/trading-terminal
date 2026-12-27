// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report: the answer first, then how long it holds, then the blocks it is
 * made of. What is out of date says so above everything else.
 */
import {
  ArrowRight,
  Clock3,
  FileText,
  Globe,
  MessageCircleQuestion,
} from 'lucide-react'
import { Fragment, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import type { ReportBlock, ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { ResearchMarkdown } from '@/components/research/research-markdown'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { RESEARCH_AI, setOnScreen, settleFollowUps } from '@/lib/research/desk'
import { researchEntry, useResearchStore } from '@/stores/research-store'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { AskBar, FollowUps } from '@/components/research-page/follow-ups'
import { GoodCard } from '@/components/research-page/good-card'
import { Column } from '@/components/research-page/kit'
import {
  ActAsides,
  BasisAsides,
} from '@/components/research-page/report-asides'
import {
  Block,
  blockName,
  rowsOf,
} from '@/components/research-page/report-block'
import { useResearchShell } from '@/components/research-page/shell'
import { AboutMark, MembersMark } from '@/components/research-page/thing'
import { useStart } from '@/components/research-page/use-start'
import {
  aboutName,
  aiText,
  askTitle,
  isAllItSays,
  outReason,
  outSince,
  priceText,
  writtenText,
} from '@/components/research-page/words'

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
      {isAllItSays(ask) ? null : (
        <span>
          {about.kind === 'group' ? (
            <MembersMark members={about.members} size={18} most={4} />
          ) : (
            <AboutMark about={about} size={18} />
          )}
          {venue ? `${aboutName(about)}, ${venue}` : aboutName(about)}
        </span>
      )}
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

/** Everything in a report can be asked about where it stands. */
function Askable({
  block,
  chosen,
  onAsk,
  children,
}: {
  block: ReportBlock
  chosen: boolean
  onAsk: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <div className="rs-askable" data-chosen={chosen || undefined}>
      {children}
      <button
        type="button"
        className="rs-ask-this"
        aria-label={`${t('researchPage.follow.this')}: ${blockName(t, block)}`}
        onClick={onAsk}
      >
        <MessageCircleQuestion size={16} strokeWidth={2.2} aria-hidden />
        {t('researchPage.follow.this')}
      </button>
    </div>
  )
}

export function ReportScreen({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const { id } = entry
  const open = useResearchStore((state) => state.open)
  // Read once it is needed, and again when an answer is written into it.
  const report = useResearchStore(
    (state) => state.reports[id] as ResearchReport | undefined,
  )
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    setMissing(open(id) === null)
    void settleFollowUps(id)
    setOnScreen(id)
    return () => setOnScreen(null)
  }, [id, open])
  /** The block they are asking about, by its place. */
  const [about, setAbout] = useState<number | null>(null)
  // What was just asked, or answered while they were somewhere else.
  const [arrived, setArrived] = useState(entry.answered?.id ?? null)

  if (!report)
    return missing ? (
      <p className="rs-foot px-3 py-8">{t('researchPage.report.gone')}</p>
    ) : null

  const { blocks, sources, members, plain } = report
  const [first, ...rest] = rowsOf(blocks)
  const draw = (row: Array<ReportBlock>) => {
    const places = row.map((block) => blocks.indexOf(block))
    return (
      <Fragment key={places[0]}>
        <div className={row.length > 1 ? 'rs-two' : 'rs-block'}>
          {row.map((block, i) => (
            <Askable
              key={places[i]}
              block={block}
              chosen={about === places[i]}
              onAsk={() => setAbout(places[i])}
            >
              <Block
                block={block}
                entry={entry}
                sources={sources}
                members={members}
              />
            </Askable>
          ))}
        </div>
        {places.map((at) => (
          <FollowUps
            key={at}
            entry={entry}
            report={report}
            at={at}
            arrived={arrived}
          />
        ))}
      </Fragment>
    )
  }
  return (
    <div className="rs-page">
      <OutBand entry={entry} />
      <article className="rs-report" data-wide="">
        <div className="rs-main">
          <Hero entry={entry} report={report} />
          {first ? draw(first) : null}
          <Compared report={report} />
          {rest.map(draw)}
          {plain ? (
            <section className="rs-col rs-plain">
              <ResearchMarkdown text={plain} sources={sources} />
            </section>
          ) : null}
          <FollowUps entry={entry} report={report} arrived={arrived} />
          <AskBar
            entry={entry}
            report={report}
            about={about}
            onAbout={setAbout}
            onAsked={setArrived}
          />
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
