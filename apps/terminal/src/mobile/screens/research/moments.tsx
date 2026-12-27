// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What stands in front of a report the first time it has news: it is out of
 * date, or it has looked again. A whole screen for one thing to know and one
 * thing to do, because on a phone the band above the report is all you would
 * see of it anyway.
 */
import { useTranslation } from 'react-i18next'
import { ArrowRight } from 'lucide-react'

import type { ReactNode } from 'react'
import type { ResearchEntry } from '@/stores/research-store'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { newsWords } from '@/components/research-page/news-words'
import { useResearchShell } from '@/components/research-page/shell'
import { useStart } from '@/components/research-page/use-start'
import {
  askTitle,
  goodText,
  outReason,
  writtenText,
} from '@/components/research-page/words'
import { fitTitle } from '@/lib/fit-title'
import { depthOf } from '@/lib/research/depth'
import { RESEARCH_AI } from '@/lib/research/desk'
import { researchEntry } from '@/stores/research-store'

const TITLE = { size: 58, width: 330, height: 212, leading: 0.9 }

export type Moment = 'out' | 'again'

/** What there is to say before the report itself, if anything. */
export function momentOf(entry: ResearchEntry | undefined): Moment | null {
  if (entry?.status !== 'done') return null
  const { out, outSeen, next, origin, readAt } = entry
  if (out && !next) return outSeen ? null : 'out'
  return origin === 'again' && !readAt && !out ? 'again' : null
}

function Frame({
  look,
  small,
  title,
  children,
}: {
  look: 'cream' | 'research'
  small: string
  title: string
  children: ReactNode
}) {
  return (
    <section className="rs-moment" data-look={look}>
      <p>{small}</p>
      <h1 style={{ fontSize: fitTitle(title, TITLE) }}>{title}</h1>
      {children}
    </section>
  )
}

function OutMoment({
  entry,
  onRead,
}: {
  entry: ResearchEntry
  onRead: () => void
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { open, sheet } = useResearchShell()
  const { again } = useStart(open)
  const switcher = useAiSwitcher()
  const choice = useAiChoice(RESEARCH_AI)
  const { id, ask, askedAt, finishedAt = askedAt, headline, out } = entry
  const { title } = newsWords(
    t,
    { kind: 'out', entry, at: out?.at ?? finishedAt },
    language,
  )
  return (
    <Frame look="cream" small={askTitle(t, ask, language)} title={title}>
      {/* Above and below are in the title already. */}
      {out?.by === 'above' || out?.by === 'below' ? null : (
        <p>{outReason(t, entry)}</p>
      )}
      <div className="rs-moment-said">
        <small>{writtenText(t, finishedAt, language)}</small>
        <p>{headline}</p>
      </div>
      <div className="rs-moment-act">
        {choice ? (
          <span className="rs-moment-ai">
            <AiWord choice={choice} switcher={switcher} />
            {t('researchPage.work.minutes', {
              count: depthOf(choice.effort, ask).minutes,
            })}
          </span>
        ) : null}
        <button type="button" className="rs-go" onClick={() => again(id)}>
          {t('researchPage.out.look')}
          <ArrowRight size={24} strokeWidth={2.4} aria-hidden />
        </button>
        <button type="button" className="rs-moment-quiet" onClick={onRead}>
          {t('researchPage.report.old')}
        </button>
      </div>
      {choice ? (
        <AiPanel choice={choice} switcher={switcher} sheet={sheet} />
      ) : null}
    </Frame>
  )
}

function AgainMoment({
  entry,
  onRead,
}: {
  entry: ResearchEntry
  onRead: () => void
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { ask, previous, headline, good } = entry
  const before = previous ? researchEntry(previous) : undefined
  return (
    <Frame
      look="research"
      small={askTitle(t, ask, language)}
      title={t('researchPage.phone.again')}
    >
      {before ? <p>{outReason(t, before)}</p> : null}
      <div className="rs-moment-said">
        {before?.headline ? (
          <>
            <small>
              {writtenText(t, before.finishedAt ?? before.askedAt, language)}
            </small>
            <s>{before.headline}</s>
          </>
        ) : null}
        <small>{t('researchPage.report.now')}</small>
        <p>{headline}</p>
      </div>
      <div className="rs-moment-act">
        <button type="button" className="rs-go" onClick={onRead}>
          {t('researchPage.news.changed')}
        </button>
        {good ? <small>{goodText(t, good, language)}</small> : null}
      </div>
    </Frame>
  )
}

export function ResearchMoment({
  moment,
  ...rest
}: {
  moment: Moment
  entry: ResearchEntry
  onRead: () => void
}) {
  return moment === 'out' ? <OutMoment {...rest} /> : <AgainMoment {...rest} />
}
