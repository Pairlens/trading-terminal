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
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { RefObject } from 'react'

import type { FollowUp, ResearchReport } from '@/lib/research/report'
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
import { partsOfAnswer } from '@/lib/research/follow-up'
import { keepKnownLinks } from '@/lib/research/known-links'
import { useAnswersLive } from '@/lib/research/live'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { answerText } from '@/lib/research/report-text'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { hostOf } from '@/components/research-page/kit'
import { WithNumbers } from '@/components/research-page/numbers'
import { Block, blockName } from '@/components/research-page/report-block'
import { useResearchShell } from '@/components/research-page/shell'
import { readText } from '@/components/research-page/work/words'
import { connectAi } from '@/components/research-page/use-start'
import { aiText, failureText, whenText } from '@/components/research-page/words'

// ── The answer ───────────────────────────────────────────────────────

/** Room above the question, and for the field below the answer. */
const ABOVE = 18
const BELOW = 92
const SCROLL_KEYS = /^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/

/**
 * Keeps the end of an answer in view while it is written, until its question
 * is at the top: from there on somebody is reading, and it stays where it is.
 * Whoever scrolls takes over.
 */
export function useKeepInView(
  ref: RefObject<HTMLElement | null>,
  /** Another number than before starts over. */
  follow: boolean | number,
  grows: unknown,
): void {
  const taken = useRef(false)
  useEffect(() => {
    const scroller = ref.current?.closest('.rs')
    if (!follow || !scroller) return
    taken.current = false
    const by = new AbortController()
    const { signal } = by
    const take = () => {
      taken.current = true
    }
    scroller.addEventListener('wheel', take, { passive: true, signal })
    scroller.addEventListener('touchmove', take, { passive: true, signal })
    // Only its scroll bar answers for the page itself.
    const press = (event: Event) =>
      event.target === scroller ? take() : undefined
    scroller.addEventListener('pointerdown', press, { signal })
    const key = (event: KeyboardEvent) =>
      SCROLL_KEYS.test(event.key) ? take() : undefined
    window.addEventListener('keydown', key, { signal })
    return () => by.abort()
  }, [ref, follow])
  useEffect(() => {
    if (!follow || taken.current) return
    // After the screen itself has gone to its top.
    const frame = requestAnimationFrame(() => {
      const element = ref.current
      const scroller = element?.closest('.rs')
      if (!element || !scroller) return
      const box = element.getBoundingClientRect()
      const room = scroller.getBoundingClientRect()
      const over = box.top - room.top - ABOVE
      const under = box.bottom - (room.bottom - BELOW)
      const by = over < 0 ? over : Math.min(over, Math.max(0, under))
      if (Math.abs(by) > 1)
        scroller.scrollBy({
          top: by,
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        })
    })
    return () => cancelAnimationFrame(frame)
  }, [ref, follow, grows])
}

/** The answer while it is written: what it does, or the words so far. */
function Writing({
  live,
  report,
}: {
  live: AnswerLive | undefined
  report: ResearchReport
}) {
  const { t } = useTranslation()
  const { text = '', searching, reading, looking } = live ?? {}
  const parts = partsOfAnswer(text)
  const last = parts.at(-1)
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
  return (
    <>
      {parts.map((part, i) =>
        part.kind === 'words' ? (
          <div key={i} className="rs-col rs-answer">
            <ResearchMarkdown
              // A new page becomes a link once the answer has been checked.
              text={keepKnownLinks(part.text, report.sources)}
              sources={report.sources}
              roomy
            />
          </div>
        ) : null,
      )}
      {doing ? (
        <p className="rs-doing" role="status">
          <i aria-hidden />
          <span>{doing}</span>
        </p>
      ) : null}
    </>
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
  const { id, question, status, pieces, ai, askedAt, failure } = one
  const live = useAnswersLive(
    (state) => state.live[id] as AnswerLive | undefined,
  )
  const working = status === 'working'
  const element = useRef<HTMLElement>(null)
  useKeepInView(element, arrived, `${live?.text.length ?? 0}${status}`)
  const sources = [...report.sources, ...one.sources]
  const members = [...report.members, ...one.members]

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
      {working ? <Writing live={live} report={report} /> : null}
      {pieces.map((piece, i) =>
        piece.kind === 'words' ? (
          <div key={i} className="rs-col rs-answer">
            <ResearchMarkdown text={piece.text} sources={sources} roomy />
          </div>
        ) : (
          <WithNumbers key={i} block={piece} entry={entry}>
            <Block
              block={piece}
              entry={entry}
              sources={sources}
              members={members}
            />
          </WithNumbers>
        ),
      )}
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
        if (one.status === 'waiting') connectAi()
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
