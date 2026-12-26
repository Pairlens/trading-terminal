// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One line of the list, and the same line open for changing. */
import { Pencil, ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@pairlens/ui/components/ui/button'

import { CoinOf } from './coin-of'
import { IdeaFields } from './idea-fields'
import { IdeaRuler } from './idea-ruler'
import { limitValue } from './memory-card'
import { UndoButton } from './undo-button'
import type { KeyboardEvent, ReactNode } from 'react'
import type {
  Idea,
  IdeaMemory,
  Memory,
  TextMemory,
} from '@/lib/assistant-memory/memory'
import { bringBack, forgetForNow } from '@/lib/assistant-memory/forgotten'
import { daysAway, ideaSentence } from '@/lib/assistant-memory/idea-words'
import { dayText } from '@/lib/format-time'
import {
  MEMORY_TEXT_LIMIT,
  isInPlay,
  renew,
} from '@/lib/assistant-memory/memory'
import { limitInForce } from '@/lib/assistant-memory/rule-limits'
import { plainNumber } from '@/lib/workflows/step-text'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'
import { useRiskConfigStore } from '@/stores/risk-config-store'

/** This close to its end it asks whether it should go on. */
const ENDS_SOON_MS = 3 * 24 * 60 * 60_000

export function MemoryRow({
  item,
  onOpen,
}: {
  item: Memory
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const text = item.kind === 'idea' ? ideaSentence(t, item.idea) : item.text
  const tools = (
    <RowTools onForget={() => forgetForNow([item.id])} onOpen={onOpen} />
  )
  return (
    <li className="memory-row" data-kind={item.kind} data-memory={item.id}>
      <button
        aria-label={`${t('assistantMemory.list.change')}: ${text}`}
        className="memory-row-open"
        onClick={onOpen}
        type="button"
      />
      {item.kind === 'idea' ? (
        <IdeaLine item={item} text={text} tools={tools} />
      ) : (
        <>
          <span className="memory-row-words" dir="auto">
            {text}
            <small>
              <SaidOn item={item} />
            </small>
          </span>
          {tools}
        </>
      )}
    </li>
  )
}

/** For a pointer: a finger presses the row, which holds both. */
function RowTools({
  onOpen,
  onForget,
}: {
  onOpen: () => void
  onForget: () => void
}) {
  const { t } = useTranslation()
  return (
    <span className="memory-row-do" data-hover="">
      <button
        aria-label={t('assistantMemory.list.change')}
        onClick={onOpen}
        tabIndex={-1}
        title={t('assistantMemory.list.change')}
        type="button"
      >
        <Pencil className="size-[15px]" />
      </button>
      <button
        aria-label={t('assistantMemory.list.forget')}
        onClick={onForget}
        title={t('assistantMemory.list.forget')}
        type="button"
      >
        <Trash2 className="size-[15px]" />
      </button>
    </span>
  )
}

function SaidOn({ item }: { item: TextMemory }) {
  const { t, i18n } = useTranslation()
  const limit = item.limit && item.limit !== 'reminds' ? item.limit : null
  const inForce = useRiskConfigStore((config) =>
    limit ? limitInForce(config, limit.kind) : null,
  )
  if (limit && inForce !== null) {
    const value = limitValue({ ...limit, value: inForce })
    return (
      <>
        <ShieldCheck aria-hidden className="size-[13px]" />
        {limit.kind === 'daily_loss_percent'
          ? t('assistantMemory.limit.alsoLoss', { value })
          : t('assistantMemory.limit.alsoTrades', { value })}
      </>
    )
  }
  return item.source
    ? t('assistantMemory.list.saidOn', {
        day: dayText(item.createdAt, i18n.language),
      })
    : t('assistantMemory.list.addedByHand')
}

function IdeaLine({
  item,
  text,
  tools,
}: {
  item: IdeaMemory
  text: string
  tools: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const change = useAssistantMemoryStore((state) => state.change)
  const { idea, state, turned } = item
  const now = Date.now()
  const inPlay = isInPlay(item, now)
  const day = (at: number) => dayText(at, i18n.language)

  const about =
    state === 'wrong'
      ? {
          first: t('assistantMemory.state.wrong', {
            day: day(turned?.at ?? item.updatedAt),
          }),
          then: t('assistantMemory.state.closedAt', {
            price: plainNumber(turned?.close ?? idea.wrongAt),
          }),
        }
      : !inPlay
        ? {
            first: t('assistantMemory.state.ended', { day: day(idea.until) }),
          }
        : idea.until - now < ENDS_SOON_MS
          ? {
              first: t('assistantMemory.state.ends', {
                when: daysAway(idea.until, now, i18n.language),
              }),
            }
          : {
              first:
                state === 'waiting' && idea.startsAt
                  ? t('assistantMemory.state.waiting', {
                      price: plainNumber(idea.startsAt.price),
                    })
                  : t('assistantMemory.state.on', {
                      day: day(turned?.at ?? item.createdAt),
                    }),
              then: t('assistantMemory.state.until', { day: day(idea.until) }),
            }
  const goesOn = state !== 'wrong' && !('then' in about)

  return (
    <>
      <div className="memory-row-idea">
        <CoinOf className="size-[26px] text-[9px]" idea={idea} />
        <b dir="auto">{text}</b>
        {tools}
      </div>
      <IdeaRuler bare idea={idea} live={inPlay} />
      <div className="memory-row-state">
        <span>
          <b>{about.first}</b>
          {'then' in about ? <> {about.then}</> : null}
        </span>
        {goesOn ? (
          <button
            className="memory-small"
            onClick={() =>
              change((memory) => renew(memory, item.id, Date.now()))
            }
            type="button"
          >
            {t('assistantMemory.state.renew')}
          </button>
        ) : null}
      </div>
    </>
  )
}

/** Where a line was, for as long as it can come back. */
export function GoneRow({ count = 1 }: { count?: number }) {
  const { t } = useTranslation()
  return (
    <div className="memory-gone" role="status">
      <span>
        {count > 1
          ? t('assistantMemory.list.forgottenAll', { total: count })
          : t('assistantMemory.list.forgotten')}
      </span>
      <UndoButton onUndo={bringBack} />
    </div>
  )
}

/** What the answers under an open line do. */
type Doing = {
  onSave: () => void
  onClose: () => void
  /** Only for one that is there already. */
  onForget?: () => void
  disabled?: boolean
}

function EditBox({
  label,
  children,
  onSave,
  onClose,
  onForget,
  disabled,
}: Doing & { label: ReactNode; children: ReactNode }) {
  const { t } = useTranslation()
  const box = useRef<HTMLLIElement>(null)
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  // Escape goes back to the list, not out of the window.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }
  return (
    <li className="memory-edit" data-open="" onKeyDown={onKeyDown} ref={box}>
      <small>{label}</small>
      {children}
      <div className="memory-answers">
        <Button
          className="h-11"
          onClick={onForget ?? onClose}
          variant="secondary"
        >
          {onForget ? t('assistantMemory.list.forget') : t('common.cancel')}
        </Button>
        <Button
          className="h-11"
          disabled={disabled}
          onClick={onSave}
          variant="solid"
        >
          {t('common.save')}
        </Button>
      </div>
    </li>
  )
}

export function WordsEditor({
  label,
  words,
  placeholder,
  limit = MEMORY_TEXT_LIMIT,
  long = false,
  mayBeEmpty = false,
  onSave,
  ...doing
}: Omit<Doing, 'onSave' | 'disabled'> & {
  label: string
  words: string
  placeholder?: string
  limit?: number
  /** A note: several lines, so Enter starts a new one. */
  long?: boolean
  mayBeEmpty?: boolean
  onSave: (words: string) => void
}) {
  const [text, setText] = useState(words)
  const disabled = !mayBeEmpty && text.trim() === ''
  const save = () => {
    if (!disabled) onSave(text.trim())
  }
  return (
    <EditBox {...doing} disabled={disabled} label={label} onSave={save}>
      <textarea
        aria-label={label}
        autoFocus
        className="memory-words"
        data-long={long ? '' : undefined}
        dir="auto"
        maxLength={limit}
        onChange={(event) => setText(event.target.value)}
        onFocus={({ currentTarget }) =>
          currentTarget.setSelectionRange(text.length, text.length)
        }
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          if (long && !event.metaKey && !event.ctrlKey) return
          event.preventDefault()
          save()
        }}
        placeholder={placeholder}
        rows={2}
        value={text}
      />
    </EditBox>
  )
}

export function IdeaEditor({
  idea: before,
  now,
  onSave,
  ...doing
}: Omit<Doing, 'onSave' | 'disabled'> & {
  idea: Idea
  /** The price now, for a new one that can still go either way. */
  now?: number
  onSave: (idea: Idea) => void
}) {
  const { t } = useTranslation()
  const [idea, setIdea] = useState(before)
  return (
    <EditBox
      {...doing}
      label={
        <span className="flex items-center gap-2">
          <CoinOf className="size-[18px]" idea={idea} />
          {t('assistantMemory.list.ideaFor', { symbol: idea.symbol })}
        </span>
      }
      onSave={() => onSave(idea)}
    >
      <IdeaFields flipAround={now} idea={idea} onChange={setIdea} />
    </EditBox>
  )
}
