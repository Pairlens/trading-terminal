// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The assistant asks before it keeps something.
 *
 * One card under an answer, about words the user typed themselves. Yes folds
 * it into a small bubble, the shape of something you said, with a few seconds
 * to take it back; no takes it away for good. A rule that says the same as one
 * of the terminal's own limits gets one more question, because a memory only
 * reminds and a limit stops the order.
 */
import { Pencil, ShieldCheck } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useShallow } from 'zustand/react/shallow'

import { Button } from '@pairlens/ui/components/ui/button'

import { CoinOf } from './coin-of'
import { IdeaFields } from './idea-fields'
import { UndoButton } from './undo-button'
import type { MemoryQuestion } from '@/lib/assistant-core/memory-tools'
import type {
  Idea,
  Memory,
  RuleLimit,
  TextMemory,
} from '@/lib/assistant-memory/memory'
import { UNDO_MS } from '@/lib/assistant-core/conversation-trash'
import { numberChanged } from '@/lib/assistant-memory/idea-draft'
import { dayText } from '@/lib/format-time'
import { ideaSentence } from '@/lib/assistant-memory/idea-words'
import {
  IDEA_LIFE_MS,
  MEMORY_COUNT_LIMIT,
  MEMORY_TEXT_LIMIT,
  answerLimit,
  cleanText,
  decline,
  isUsedIn,
  keep,
  unkeep,
} from '@/lib/assistant-memory/memory'
import { saysNumber } from '@/lib/assistant-memory/own-words'
import {
  canSetLimit,
  limitInForce,
  limitPatch,
} from '@/lib/assistant-memory/rule-limits'
import { track } from '@/lib/analytics-events'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { requestSystemNotificationPermission } from '@/lib/notifications/platform-notify'
import { percentText, plainNumber } from '@/lib/workflows/step-text'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'
import { useAssistantStore } from '@/stores/assistant-store'
import { useRiskConfigStore } from '@/stores/risk-config-store'

type Answer = { text: string } | { idea: Idea }

export function MemoryCard({
  ask,
  question,
  conversationId,
  surface,
}: {
  /** The call that asked, which is how the answer finds its way back. */
  ask: string
  question: MemoryQuestion
  conversationId: string
  surface: 'dock' | 'mobile'
}) {
  const { t } = useTranslation()
  const memory = useAssistantMemoryStore((state) => state.memory)
  const change = useAssistantMemoryStore((state) => state.change)
  const isOpen = useAssistantStore((state) => state.isOpen)
  const live = surface === 'mobile' || isOpen
  const { kind, source } = question

  const item = memory.items.find((one) => one.ask === ask)
  const old = memory.items.find(({ id }) => id === question.replaces)
  const box = useRef<HTMLDivElement>(null)
  const folds = useRef<DOMRect | null>(null)
  /** What the yes took the place of, for as long as it can be taken back. */
  const [undo, setUndo] = useState<{ replaced?: Memory } | null>(null)

  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setUndo(null), UNDO_MS)
    return () => clearTimeout(timer)
  }, [undo])

  // The card folds into the bubble that takes its place.
  const isKept = item !== undefined
  useLayoutEffect(() => {
    const from = folds.current
    const bubble = box.current?.querySelector<HTMLElement>('.memory-kept')
    folds.current = null
    if (!isKept || !from || !bubble || prefersReducedMotion()) return
    const to = bubble.getBoundingClientRect()
    const size = ({ width, height }: DOMRect) => ({
      width: `${width}px`,
      height: `${height}px`,
      color: 'transparent',
    })
    bubble.animate(
      [
        { ...size(from), backgroundColor: 'var(--ai-tile)' },
        { ...size(to), offset: 0.8 },
        { width: `${to.width}px`, height: `${to.height}px` },
      ],
      { duration: 420, easing: 'cubic-bezier(.2,.9,.2,1)' },
    )
  }, [isKept])

  if (
    !item &&
    (!isUsedIn(memory, conversationId) ||
      memory.declined.some((entry) => entry.ask === ask))
  )
    return null

  const yes = (answer: Answer) => {
    folds.current =
      box.current?.querySelector('.memory-card')?.getBoundingClientRect() ??
      null
    const now = Date.now()
    const base = {
      ask,
      source: {
        conversationId: source.conversationId,
        messageId: source.messageId,
      },
    }
    // Answered days later: its month starts now, not when it was asked.
    const idea =
      'idea' in answer && answer.idea.until <= now
        ? { ...answer.idea, until: now + IDEA_LIFE_MS }
        : 'idea' in answer
          ? answer.idea
          : null
    change((all) =>
      keep(
        all,
        idea
          ? { ...base, kind: 'idea', idea, text: ideaSentence(t, idea) }
          : {
              ...base,
              kind: kind === 'answer' ? 'answer' : 'rule',
              text: 'text' in answer ? answer.text : question.text,
            },
        now,
        old?.id,
      ),
    )
    setUndo({ replaced: old })
    // Asked for in the press that wants it: later there is none to ask with.
    if (idea?.tell) void requestSystemNotificationPermission()
    track('assistant_memory_answered', {
      kind,
      answer: 'kept',
      edited: idea
        ? JSON.stringify(idea) !== JSON.stringify(question.idea)
        : 'text' in answer && answer.text !== question.text,
    })
  }
  const no = () => {
    change((all) => decline(all, ask, question.text))
    track('assistant_memory_answered', {
      kind,
      answer: 'declined',
      edited: false,
    })
  }
  const takeBack = () => {
    if (!item) return
    setUndo(null)
    change((all) => unkeep(all, item.id, undo?.replaced, Date.now()))
    track('assistant_memory_answered', {
      kind,
      answer: 'undone',
      edited: false,
    })
  }

  return (
    <div ref={box}>
      {item ? (
        <>
          <Kept
            changed={question.replaces !== null}
            item={item}
            onUndo={undo ? takeBack : undefined}
          />
          {item.kind === 'rule' ? (
            <LimitQuestion
              fresh={undo !== null}
              item={item}
              limit={question.limit}
            />
          ) : null}
        </>
      ) : memory.items.length >= MEMORY_COUNT_LIMIT && !old ? (
        <section className="memory-card">
          <Asking text={t('assistantMemory.ask.remember')} />
          <h3>{question.text}</h3>
          <p>{t('assistantMemory.full', { total: MEMORY_COUNT_LIMIT })}</p>
        </section>
      ) : question.idea ? (
        <IdeaQuestion
          idea={question.idea}
          live={live}
          old={old}
          onNo={no}
          onYes={(idea) => yes({ idea })}
          workedOut={question.workedOut}
        />
      ) : (
        <WordsQuestion
          old={old}
          onNo={no}
          onYes={(text) => yes({ text })}
          text={question.text}
        />
      )}
    </div>
  )
}

function Asking({ text }: { text: string }) {
  return (
    <small>
      <span aria-hidden className="memory-dot" />
      {text}
    </small>
  )
}

function Answers({
  no,
  yes,
  onNo,
  onYes,
  disabled,
}: {
  no: string
  yes: string
  onNo: () => void
  onYes: () => void
  disabled?: boolean
}) {
  return (
    <div className="memory-answers">
      <Button className="h-[46px]" onClick={onNo} size="lg" variant="secondary">
        {no}
      </Button>
      {/* Cream, not green: nothing here moves money. */}
      <Button
        className="h-[46px]"
        disabled={disabled}
        onClick={onYes}
        size="lg"
        variant="solid"
      >
        {yes}
      </Button>
    </div>
  )
}

function WordsQuestion({
  text: proposed,
  old,
  onYes,
  onNo,
}: {
  text: string
  old: Memory | undefined
  onYes: (text: string) => void
  onNo: () => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(proposed)
  const [editing, setEditing] = useState(false)
  const words = cleanText(text)
  const number = old ? numberChanged(old.text, words ?? '') : null
  const title = old
    ? t('assistantMemory.ask.change')
    : t('assistantMemory.ask.remember')

  return (
    <section aria-label={title} className="memory-card">
      <Asking text={title} />
      {old ? <p className="memory-card-old">{old.text}</p> : null}
      {editing ? (
        <textarea
          aria-label={t('assistantMemory.ask.words')}
          autoFocus
          className="memory-words"
          dir="auto"
          maxLength={MEMORY_TEXT_LIMIT}
          onChange={(event) => setText(event.target.value)}
          onFocus={({ currentTarget }) =>
            currentTarget.setSelectionRange(text.length, text.length)
          }
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              if (words) onYes(words)
            } else if (event.key === 'Escape') {
              // The words go back, the window stays.
              event.stopPropagation()
              setText(proposed)
              setEditing(false)
            }
          }}
          rows={2}
          value={text}
        />
      ) : (
        <div className="memory-card-words">
          <h3 dir="auto">{text}</h3>
          <button
            aria-label={t('assistantMemory.ask.edit')}
            onClick={() => setEditing(true)}
            type="button"
          >
            <Pencil className="size-4" />
          </button>
        </div>
      )}
      <Answers
        disabled={!words}
        no={
          number
            ? t('assistantMemory.ask.keepNumber', { value: number.from })
            : old
              ? t('assistantMemory.ask.keepOld')
              : t('assistantMemory.ask.no')
        }
        onNo={onNo}
        onYes={() => {
          if (words) onYes(words)
        }}
        yes={
          number
            ? t('assistantMemory.ask.changeNumber', { value: number.to })
            : old
              ? t('assistantMemory.ask.changeIt')
              : t('assistantMemory.ask.yes')
        }
      />
    </section>
  )
}

function IdeaQuestion({
  idea: proposed,
  workedOut,
  old,
  live,
  onYes,
  onNo,
}: {
  idea: Idea
  workedOut: Array<number>
  old: Memory | undefined
  live: boolean
  onYes: (idea: Idea) => void
  onNo: () => void
}) {
  const { t } = useTranslation()
  const [idea, setIdea] = useState(proposed)
  const { symbol } = idea
  const title = old
    ? t('assistantMemory.idea.changeAsk', { symbol })
    : t('assistantMemory.idea.ask', { symbol })
  // One they have moved since is theirs.
  const notSaid = workedOut.filter(
    (price) => price === idea.wrongAt || price === idea.startsAt?.price,
  )

  return (
    <section aria-label={title} className="memory-card">
      <small>
        <CoinOf idea={idea} className="size-[18px]" />
        {title}
      </small>
      {old ? <p className="memory-card-old">{old.text}</p> : null}
      <IdeaFields idea={idea} live={live} onChange={setIdea} />
      {notSaid.length > 0 ? (
        <p>
          {t('assistantMemory.idea.workedOut', {
            prices: notSaid.map(plainNumber).join(', '),
          })}
        </p>
      ) : null}
      <Answers
        no={
          old ? t('assistantMemory.ask.keepOld') : t('assistantMemory.ask.no')
        }
        onNo={onNo}
        onYes={() => onYes(idea)}
        yes={
          old
            ? t('assistantMemory.ask.changeIt')
            : t('assistantMemory.idea.keep')
        }
      />
    </section>
  )
}

function Kept({
  item,
  changed,
  onUndo,
}: {
  item: Memory
  changed: boolean
  onUndo?: () => void
}) {
  const { t, i18n } = useTranslation()
  return (
    <div className="memory-kept" role="status">
      <span dir="auto">
        <small>
          {item.kind === 'idea'
            ? t('assistantMemory.kept.until', {
                day: dayText(item.idea.until, i18n.language),
              })
            : changed
              ? t('assistantMemory.kept.changed')
              : t('assistantMemory.kept.remembered')}
        </small>
        {item.kind === 'idea' ? ideaSentence(t, item.idea) : item.text}
      </span>
      {onUndo ? <UndoButton onUndo={onUndo} /> : null}
    </div>
  )
}

/** "3%" of a loss, "4" trades. */
export const limitValue = ({ kind, value }: RuleLimit): string =>
  kind === 'daily_loss_percent'
    ? percentText(value, false)
    : plainNumber(Math.floor(value))

/** Remind you, or stop you? Only a tap here ever sets the limit. */
function LimitQuestion({
  item,
  limit,
  fresh,
}: {
  item: TextMemory
  limit: RuleLimit | null
  /** It comes up under a press, so it has to be seen. */
  fresh: boolean
}) {
  const { t } = useTranslation()
  const card = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!fresh) return
    // After the card above it has folded, or there is nothing to scroll to.
    const timer = setTimeout(
      () =>
        card.current?.scrollIntoView({
          block: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth',
        }),
      440,
    )
    return () => clearTimeout(timer)
  }, [fresh])
  const change = useAssistantMemoryStore((state) => state.change)
  const updateConfig = useRiskConfigStore((state) => state.updateConfig)
  const config = useRiskConfigStore(
    useShallow(
      ({
        maxDailyLoss,
        dailyLossAction,
        maxDailyTrades,
        dailyTradesAction,
        resetInterval,
      }) => ({
        maxDailyLoss,
        dailyLossAction,
        maxDailyTrades,
        dailyTradesAction,
        resetInterval,
      }),
    ),
  )

  const set = item.limit
  if (set && set !== 'reminds') {
    // It says what is in force, so it goes when they lift it in the settings.
    if (limitInForce(config, set.kind) !== set.value) return null
    const value = limitValue(set)
    return (
      <p className="memory-fact" role="status">
        <ShieldCheck aria-hidden className="size-[18px]" />
        {set.kind === 'daily_loss_percent'
          ? t('assistantMemory.limit.lossSet', { value })
          : t('assistantMemory.limit.tradesSet', { value })}
      </p>
    )
  }
  // The words may have been changed since, and then it is another limit.
  if (
    set === 'reminds' ||
    !limit ||
    !saysNumber(item.text, limit.value) ||
    !canSetLimit(config, limit)
  )
    return null

  const answer = (how: RuleLimit | 'reminds') => {
    if (how !== 'reminds') updateConfig(limitPatch(how))
    change((all) => answerLimit(all, item.id, how, Date.now()))
    track('assistant_memory_limit', {
      kind: limit.kind,
      answer: how === 'reminds' ? 'reminds' : 'set',
    })
  }
  const value = limitValue(limit)
  return (
    <section className="memory-card mt-2.5" ref={card}>
      <h3>{t('assistantMemory.limit.title')}</h3>
      <p>{t('assistantMemory.limit.why')}</p>
      <Answers
        no={t('assistantMemory.limit.remind')}
        onNo={() => answer('reminds')}
        onYes={() => answer(limit)}
        yes={
          limit.kind === 'daily_loss_percent'
            ? t('assistantMemory.limit.setLoss', { value })
            : t('assistantMemory.limit.setTrades', { value })
        }
      />
    </section>
  )
}
