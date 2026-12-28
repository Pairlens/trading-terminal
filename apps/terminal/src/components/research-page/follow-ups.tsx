// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Questions about a report, asked and answered in the report.
 *
 * The field stays at the bottom of the screen. An answer stands at the end,
 * or right under the block it was asked about, and it is a part of the report
 * from then on: it can have blocks of its own, and it is there next week.
 */
import { ArrowUp, Copy, FileText, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { RefObject } from 'react'

import type { AnswerPart } from '@/lib/research/follow-up'
import type {
  AnswerPiece,
  FollowUp,
  ResearchReport,
} from '@/lib/research/report'
import type { AnswerLive } from '@/lib/research/live'
import type { ResearchEntry } from '@/stores/research-store'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { ResearchMarkdown } from '@/components/research/research-markdown'
import { toast } from '@/lib/messages'
import {
  RESEARCH_AI,
  askFollowUp,
  askFollowUpAgain,
  dropFollowUp,
} from '@/lib/research/desk'
import { kindOfDrawing } from '@/lib/research/draft'
import { partsOfAnswer } from '@/lib/research/follow-up'
import { keepKnownLinks } from '@/lib/research/known-links'
import { useAnswersLive } from '@/lib/research/live'
import { answerText } from '@/lib/research/report-text'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { useFollowsEnd } from '@/components/research-page/follow-end'
import { hostOf } from '@/components/research-page/kit'
import { WithNumbers } from '@/components/research-page/numbers'
import { Block, blockName } from '@/components/research-page/report-block'
import { useResearchShell } from '@/components/research-page/shell'
import {
  connectAi,
  connectIfWaiting,
} from '@/components/research-page/use-start'
import { Ghost } from '@/components/research-page/work/ghost'
import { readText } from '@/components/research-page/work/words'
import { aiText, failureText, whenText } from '@/components/research-page/words'

// ── The answer ───────────────────────────────────────────────────────

/**
 * What is written never becomes shorter while it is: it starts again after
 * it looked something up, and whatever stands below it would jump each time.
 */
function useNeverShorter(
  ref: RefObject<HTMLElement | null>,
  writing: boolean,
): void {
  useEffect(() => {
    const element = ref.current
    if (!element || !writing) return
    let before = element.clientWidth
    const release = () => {
      element.style.minHeight = ''
    }
    const sizes = new ResizeObserver(() => {
      const wide = element.clientWidth
      // To the fraction: rounded up, it would be a new height by itself.
      const { height } = element.getBoundingClientRect()
      if (wide === before) element.style.minHeight = `${height}px`
      // Other lines than before, in a wider or a narrower window.
      else requestAnimationFrame(release)
      before = wide
    })
    sizes.observe(element)
    return () => {
      sizes.disconnect()
      release()
    }
  }, [ref, writing])
}

/** What it is on right now, when that is not to be seen in the words. */
function Doing({ live }: { live: AnswerLive | undefined }) {
  const { t } = useTranslation()
  const { text = '', writing, searching, reading, looking } = live ?? {}
  const last = writing ? partsOfAnswer(text).at(-1) : undefined
  const doing = reading
    ? t('researchPage.work.page', { title: hostOf(reading) })
    : searching
      ? t('researchPage.work.searching', { words: searching })
      : looking
        ? readText(t, looking)
        : last?.kind === 'drawing'
          ? t('researchPage.follow.drawing')
          : last
            ? null
            : t('researchPage.follow.working')
  return doing ? (
    <p className="rs-doing" role="status">
      <i aria-hidden />
      <span>{doing}</span>
    </p>
  ) : null
}

/**
 * The words and the drawings of an answer, as far as it got or done. They are
 * the same elements from the first word on, so that nothing is taken off the
 * page when the last one is there.
 */
function Said({
  one,
  live,
  entry,
  report,
}: {
  one: FollowUp
  live: AnswerLive | undefined
  entry: ResearchEntry
  report: ResearchReport
}) {
  const { status, pieces } = one
  const working = status === 'working'
  const text = live?.text ?? ''
  const box = useRef<HTMLDivElement>(null)
  useNeverShorter(box, working)
  const sources = useMemo(
    () => [...report.sources, ...one.sources],
    [report.sources, one.sources],
  )
  const members = useMemo(
    () => [...report.members, ...one.members],
    [report.members, one.members],
  )
  const parts: Array<AnswerPiece | AnswerPart> = useMemo(
    () => (working ? partsOfAnswer(text) : pieces),
    [working, text, pieces],
  )
  if (!working && parts.length === 0) return null
  // A drawing that did not hold is left out. The words keep their place.
  let words = 0
  return (
    <div ref={box} className="rs-reply">
      {parts.map((part, i) => {
        if (part.kind === 'words')
          return (
            <div key={`words ${words++}`} className="rs-col rs-answer">
              <ResearchMarkdown
                // A new page becomes a link once the answer has been checked.
                text={working ? keepKnownLinks(part.text, sources) : part.text}
                sources={sources}
                roomy
              />
            </div>
          )
        if (part.kind === 'drawing') {
          const kind = kindOfDrawing(part.json)
          return kind ? (
            <Ghost key={`${i} drawn`} of={{ kind, title: '', lines: [] }} />
          ) : null
        }
        return (
          <WithNumbers key={i} block={part} entry={entry}>
            <Block
              block={part}
              entry={entry}
              sources={sources}
              members={members}
            />
          </WithNumbers>
        )
      })}
      {working ? <Doing live={live} /> : null}
    </div>
  )
}

function Answer({
  entry,
  report,
  one,
  arrived,
}: {
  entry: ResearchEntry
  report: ResearchReport
  one: FollowUp
  arrived: boolean
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { open } = useResearchShell()
  const { id, question, status, ai, askedAt, failure } = one
  const live = useAnswersLive(
    (state) => state.live[id] as AnswerLive | undefined,
  )
  const working = status === 'working'
  const element = useRef<HTMLElement>(null)
  useFollowsEnd(element, arrived, working)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${question}\n\n${answerText(one)}`)
      toast.success(t('researchPage.follow.copied'))
    } catch {
      toast.error(t('researchPage.report.notCopied'))
    }
  }
  const makeReport = () => {
    const { about, where, sites } = entry.ask
    // Not started from here: the choices and the AI come first.
    useResearchQuestionStore.getState().put({
      about,
      question: 'own',
      words: question,
      where,
      ...(sites ? { sites } : {}),
    })
    open(null)
  }
  const drop = (
    <button
      type="button"
      className="rs-follow-icon"
      aria-label={`${t('researchPage.follow.remove')}: ${question}`}
      title={t('researchPage.follow.remove')}
      onClick={() => dropFollowUp(entry.id, id)}
    >
      <X size={17} strokeWidth={2.2} aria-hidden />
    </button>
  )

  return (
    <section
      ref={element}
      className="rs-follow-up"
      data-end={one.at === undefined || undefined}
      aria-label={question}
    >
      <span className="rs-bubble">{question}</span>
      <Said one={one} live={live} entry={entry} report={report} />
      {status === 'done' ? (
        <footer>
          <small>
            {[
              ai ? aiText(t, ai, language) : null,
              whenText(t, askedAt, language),
            ]
              .filter(Boolean)
              .join(', ')}
          </small>
          <button type="button" className="rs-follow-act" onClick={makeReport}>
            <FileText size={16} strokeWidth={2} aria-hidden />
            {t('researchPage.follow.report')}
          </button>
          <button
            type="button"
            className="rs-follow-icon"
            aria-label={t('researchPage.follow.copy')}
            title={t('researchPage.follow.copy')}
            onClick={() => void copy()}
          >
            <Copy size={16} strokeWidth={2} aria-hidden />
          </button>
          {drop}
        </footer>
      ) : working ? (
        <footer>
          <button
            type="button"
            className="rs-follow-act"
            onClick={() => dropFollowUp(entry.id, id)}
          >
            {t('researchPage.follow.stop')}
          </button>
        </footer>
      ) : (
        <div className="rs-col rs-stopped">
          <div className="min-w-0">
            <b>
              {status === 'waiting'
                ? t('researchPage.noAi.title')
                : failureText(t, one)}
            </b>
            {failure?.reason ? <p>{failure.reason}</p> : null}
          </div>
          <button
            type="button"
            className="rs-button"
            data-size="sm"
            onClick={() => {
              if (!askFollowUpAgain(entry.id, id)) connectAi()
            }}
          >
            {t(
              status === 'waiting'
                ? 'researchPage.noAi.connect'
                : 'researchPage.failed.again',
            )}
          </button>
          {drop}
        </div>
      )}
    </section>
  )
}

/** What was asked about one block, or about all of it. */
export function FollowUps({
  entry,
  report,
  at,
  arrived,
}: {
  entry: ResearchEntry
  report: ResearchReport
  at?: number
  arrived: string | null
}) {
  return (report.asked ?? [])
    .filter((one) => one.at === at)
    .map((one) => (
      <Answer
        key={one.id}
        entry={entry}
        report={report}
        one={one}
        arrived={one.id === arrived}
      />
    ))
}

// ── The field ────────────────────────────────────────────────────────

export function AskBar({
  entry,
  report,
  about,
  onAbout,
  onAsked,
}: {
  entry: ResearchEntry
  report: ResearchReport
  /** The block it is about, by its place. Null: all of it. */
  about: number | null
  onAbout: (at: number | null) => void
  onAsked: (id: string) => void
}) {
  const { t } = useTranslation()
  const { phone, sheet } = useResearchShell()
  const switcher = useAiSwitcher()
  const choice = useAiChoice(RESEARCH_AI)
  const [typed, setTyped] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const block = about === null ? undefined : report.blocks.at(about)
  useEffect(() => {
    if (about !== null) field.current?.focus({ preventScroll: true })
  }, [about])

  return (
    <form
      className="rs-question"
      onSubmit={(event) => {
        event.preventDefault()
        const one = askFollowUp(entry.id, typed, about ?? undefined)
        if (!one) return
        setTyped('')
        onAbout(null)
        onAsked(one.id)
        // The keyboard would cover the answer.
        if (phone) field.current?.blur()
        // The question is kept until there is somebody to answer it.
        connectIfWaiting(one)
      }}
    >
      {block ? (
        <button
          type="button"
          className="rs-about"
          title={t('researchPage.follow.whole')}
          aria-label={`${t('researchPage.follow.whole')}. ${blockName(t, block)}`}
          onClick={() => {
            onAbout(null)
            field.current?.focus({ preventScroll: true })
          }}
        >
          <span>{blockName(t, block)}</span>
          <X size={15} strokeWidth={2.4} aria-hidden />
        </button>
      ) : null}
      <input
        ref={field}
        value={typed}
        autoComplete="off"
        aria-label={t('researchPage.report.askField')}
        placeholder={t('researchPage.report.askField')}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Backspace' && !typed && block) onAbout(null)
        }}
      />
      {choice ? <AiWord choice={choice} switcher={switcher} /> : null}
      <button
        type="submit"
        className="rs-ask-go"
        disabled={!typed.trim()}
        aria-label={t('researchPage.report.send')}
      >
        <ArrowUp size={21} strokeWidth={2.4} aria-hidden />
      </button>
      {choice ? (
        <AiPanel choice={choice} switcher={switcher} sheet={sheet} end />
      ) : null}
    </form>
  )
}
