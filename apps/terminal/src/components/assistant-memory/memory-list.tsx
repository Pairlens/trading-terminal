// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "What it knows about you", over the conversation: the two notes, the ideas
 * in play, the rules, how to answer. All of it can be read, changed and
 * forgotten here, and switched off in one go.
 */
import { ArrowLeft, Pencil, Smartphone, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Switch } from '@pairlens/ui/components/ui/switch'

import { useMemoryLines } from './memory-lines'
import { WordsEditor } from './memory-row'
import type { OpenLine } from './memory-lines'
import type { KeyboardEvent, ReactNode } from 'react'
import type { MemoryKind } from '@/lib/assistant-memory/memory'
import type { TraderNotes } from '@/lib/ai/trader-notes'
import { useAssistantSynced } from '@/hooks/use-assistant-synced'
import { useTraderNotes } from '@/hooks/use-trader-notes'
import { NOTE_LIMIT } from '@/lib/ai/trader-notes'
import { track } from '@/lib/analytics-events'
import { forgetForNow } from '@/lib/assistant-memory/forgotten'
import { useAssistantMemoryStore } from '@/stores/assistant-memory-store'

/** The switch, wherever the list is. */
export function MemorySwitch() {
  const { t } = useTranslation()
  const on = useAssistantMemoryStore((state) => state.memory.on)
  const change = useAssistantMemoryStore((state) => state.change)
  return (
    <Switch
      aria-label={t('assistantMemory.list.switch')}
      checked={on}
      onCheckedChange={(next) => change((memory) => ({ ...memory, on: next }))}
    />
  )
}

/** Said in its place while it is off. */
export function MemoryOff({ count }: { count: number }) {
  const { t } = useTranslation()
  const items = useAssistantMemoryStore((state) => state.memory.items)
  return (
    <>
      <p className="memory-fact">{t('assistantMemory.list.off')}</p>
      {count > 0 ? (
        <button
          className="memory-forget-all"
          onClick={() => forgetForNow(items.map(({ id }) => id))}
          type="button"
        >
          <Trash2 className="size-[15px]" />
          {t('assistantMemory.list.forgetAll', { total: count })}
        </button>
      ) : null}
    </>
  )
}

export function MemoryList({
  open: openAtFirst,
  onClose,
  size = 'sm',
}: {
  /** The line somebody came here for. */
  open: OpenLine
  onClose: () => void
  size?: 'sm' | 'md'
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<OpenLine>(openAtFirst)
  const lines = useMemoryLines(open, setOpen)
  const on = useAssistantMemoryStore((state) => state.memory.on)
  const synced = useAssistantSynced()
  const [notes] = useTraderNotes()
  const back = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!openAtFirst) back.current?.focus({ preventScroll: true })
  }, [openAtFirst])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }

  const section = (kind: MemoryKind, title: string): ReactNode => {
    const rows = lines.rows(kind)
    return rows.length > 0 ? (
      <section>
        <h4>{title}</h4>
        <ul>{rows}</ul>
      </section>
    ) : null
  }
  const ideas = section('idea', t('assistantMemory.list.ideas'))
  const rules = section('rule', t('assistantMemory.list.rules'))
  const answers = section('answer', t('assistantMemory.list.answers'))
  const hasNotes = Boolean(notes.trade.trim() || notes.answer.trim())
  const nothing = !ideas && !rules && !answers && !lines.goneAll && !hasNotes
  const noteRows = (
    <ul className="pt-1.5">
      <NoteRow name="trade" onOpen={setOpen} open={open} />
      <NoteRow name="answer" onOpen={setOpen} open={open} />
    </ul>
  )

  return (
    <div
      className="memory flex min-h-0 flex-1 flex-col"
      data-off={on ? undefined : ''}
      data-size={size}
      onKeyDown={onKeyDown}
    >
      <div className="memory-head">
        <button
          aria-label={t('assistantDock.conversations.back')}
          className="memory-back"
          onClick={onClose}
          ref={back}
          title={t('assistantDock.conversations.back')}
          type="button"
        >
          <ArrowLeft className="size-[17px]" strokeWidth={2.25} />
        </button>
        <h2>{t('assistantDock.notes.edit')}</h2>
        <MemorySwitch />
      </div>

      <div className="memory-scroll no-scrollbar">
        {/* The switch is not about the notes: the AI goes on getting those,
            so they stand above what it switched off. */}
        {on ? !nothing && noteRows : hasNotes && noteRows}
        {on ? null : <MemoryOff count={lines.count} />}
        {lines.goneAll}
        {on && nothing ? (
          <div className="memory-nothing">
            <h3>{t('assistantMemory.list.nothing')}</h3>
            <p>{t('assistantMemory.list.nothingMore')}</p>
          </div>
        ) : (
          <div className="memory-lines" inert={!on}>
            {ideas}
            {rules}
            {answers}
          </div>
        )}
        {!on ? null : nothing ? lines.kinds : lines.add}
      </div>

      <p className="memory-foot">
        <Smartphone aria-hidden className="size-3.5" />
        {synced
          ? t('assistantMemory.list.keptSynced')
          : t('assistantMemory.list.keptDevice')}
      </p>
    </div>
  )
}

/** The two notes from the settings, as the first two lines. */
function NoteRow({
  name,
  open,
  onOpen,
}: {
  name: keyof TraderNotes
  open: OpenLine
  onOpen: (line: OpenLine) => void
}) {
  const { t } = useTranslation()
  const [notes, change] = useTraderNotes()
  const label =
    name === 'trade'
      ? t('settings.ai.notes.trade')
      : t('settings.ai.notes.answer')
  const example =
    name === 'trade'
      ? t('settings.ai.notes.tradeExample')
      : t('settings.ai.notes.answerExample')
  const words = notes[name]
  const line = `note:${name}`

  if (open === line)
    return (
      <WordsEditor
        label={label}
        limit={NOTE_LIMIT}
        long
        mayBeEmpty
        onClose={() => onOpen(null)}
        onSave={(next) => {
          if (next !== words) {
            change({ [name]: next })
            const after = { ...notes, [name]: next }
            track('assistant_notes_changed', {
              trade: after.trade.trim() !== '',
              answer: after.answer.trim() !== '',
            })
          }
          onOpen(null)
        }}
        placeholder={example}
        words={words}
      />
    )
  return (
    <li className="memory-row">
      <button
        aria-label={`${t('assistantMemory.list.change')}: ${label}`}
        className="memory-row-open"
        onClick={() => onOpen(line)}
        type="button"
      />
      <span className="memory-row-words" dir="auto">
        <small>{label}</small>
        {words.trim() || (
          <span className="text-quiet">{t('assistantMemory.list.noNote')}</span>
        )}
      </span>
      <Pencil aria-hidden className="size-[15px] shrink-0 text-quiet" />
    </li>
  )
}
