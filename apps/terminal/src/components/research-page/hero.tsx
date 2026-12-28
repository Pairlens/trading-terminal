// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The top of a report, from the question to the answer: first what it is
 * doing, then the headline and the answer as they are written, in the place
 * where they stay.
 */
import { Clock3, FileText, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { ResearchLive } from '@/lib/research/live'
import type { ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { hasBlocks } from '@/lib/research/live'
import { readsPricesOnly } from '@/lib/research/ask'
import { researchEntry } from '@/stores/research-store'
import { Roll } from '@/components/ai/switch-motion'
import { AboutMark, MembersMark } from '@/components/research-page/thing'
import { useVenue } from '@/components/research-page/use-venue'
import { whereText } from '@/components/research-page/where-word'
import { NowLine } from '@/components/research-page/work/now-line'
import { Typed } from '@/components/research-page/work/typed'
import { stepText } from '@/components/research-page/work/words'
import {
  aboutName,
  aiText,
  askTitle,
  isAllItSays,
  outReason,
  priceText,
  writtenText,
} from '@/components/research-page/words'

function ReportMeta({
  entry,
  report,
}: {
  entry: ResearchEntry
  report: ResearchReport
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { ask, ai, price } = entry
  const { about } = ask
  const pages = report.sources.length
  const venue = useVenue(ask)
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

/** The same line before there is a report: where it looks, and with what. */
export function WorkMeta({ entry: { ask, ai } }: { entry: ResearchEntry }) {
  const { t, i18n } = useTranslation()
  return (
    <div className="rs-meta">
      {isAllItSays(ask) ? null : (
        <span>
          <AboutMark about={ask.about} size={18} />
          {aboutName(ask.about)}
        </span>
      )}
      <span>
        <Globe size={15} strokeWidth={1.9} aria-hidden />
        <span className="first-letter:uppercase">
          {readsPricesOnly({ ...ask, where: 'everywhere' })
            ? t('researchPage.ask.prices')
            : whereText(t, ask)}
        </span>
      </span>
      {ai ? <span>{aiText(t, ai, i18n.language)}</span> : null}
    </div>
  )
}

/** The answer, or the new answer over the one it had before. */
export function Hero({
  entry,
  report,
  live,
}: {
  entry: ResearchEntry
  /** As far as it is written. */
  report: ResearchReport | undefined
  live: ResearchLive | undefined
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { ask, previous } = entry
  const working = entry.status === 'working'
  const before = previous ? researchEntry(previous) : undefined
  const meta =
    working || !report ? (
      <WorkMeta entry={entry} />
    ) : (
      <ReportMeta entry={entry} report={report} />
    )
  const title = <span className="rs-bubble">{askTitle(t, ask, language)}</span>
  if (!report)
    return (
      <header className="rs-hero">
        {title}
        <h1 aria-live="polite">
          <Roll text={stepText(t, live, !readsPricesOnly(ask))} by={40} />
        </h1>
        {live?.startedAt ? <NowLine live={live} /> : null}
        {meta}
      </header>
    )

  const { headline, summary } = report
  const begun = hasBlocks(live?.draft)
  const words = (
    <>
      <h1>
        <Typed text={headline} live={working} caret={!summary} />
      </h1>
      <p>
        <Typed
          text={summary}
          live={working}
          caret={Boolean(summary) && !begun}
          size={20}
        />
      </p>
    </>
  )
  if (!before?.headline)
    return (
      <header className="rs-hero" aria-busy={working || undefined}>
        {title}
        {words}
        {meta}
      </header>
    )
  const at = before.finishedAt ?? before.askedAt
  const reason = outReason(t, before)
  return (
    <>
      <header className="rs-field rs-again" aria-busy={working || undefined}>
        {title}
        {words}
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
      {meta}
    </>
  )
}
