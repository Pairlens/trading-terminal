// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Textarea } from '@pairlens/ui/components/ui/textarea'
import { cn } from '@pairlens/ui/lib/utils'

import { SettingsBlock } from './settings-kit'
import type { TraderNotes } from '@/lib/ai/trader-notes'
import { useCloudSyncPreferences } from '@/hooks/use-cloud-sync'
import { useTraderNotes } from '@/hooks/use-trader-notes'
import { NOTE_LIMIT } from '@/lib/ai/trader-notes'
import { track } from '@/lib/analytics-events'
import { useOptimisticSession } from '@/lib/session'
import { isDomainSyncEnabled } from '@/lib/sync/sync-preferences'

/** Say how much room is left only once it is running out. */
const NEARLY_FULL = NOTE_LIMIT * 0.8

/**
 * "What it should know about you", in Settings → Assistant.
 *
 * Saved as it is typed, like every other setting. The line under the two
 * fields is part of the feature: it says where the words are kept, who reads
 * them, and what they can never do.
 */
export function TraderNotesBlock() {
  const { t } = useTranslation()
  const [notes, change] = useTraderNotes()
  const { session } = useOptimisticSession()
  // Subscribed, so the line is right the moment the switch moves.
  useCloudSyncPreferences()
  const synced = session !== null && isDomainSyncEnabled('assistant')

  // What the notes were when a field was entered, to tell a visit from a change.
  const before = useRef(notes)
  const field = {
    onFocus: () => {
      before.current = notes
    },
    onBlur: () => {
      if (before.current === notes) return
      before.current = notes
      track('assistant_notes_changed', {
        trade: notes.trade.trim() !== '',
        answer: notes.answer.trim() !== '',
      })
    },
  }

  return (
    <SettingsBlock
      title={t('settings.ai.notes.title')}
      description={t('settings.ai.notes.description')}
    >
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-x-3 gap-y-4 @[640px]/set:grid-cols-2">
        <Note
          {...field}
          label={t('settings.ai.notes.trade')}
          phrases={[
            t('settings.ai.notes.phrases.trade1'),
            t('settings.ai.notes.phrases.trade2'),
            t('settings.ai.notes.phrases.trade3'),
          ]}
          name="trade"
          onChange={change}
          placeholder={t('settings.ai.notes.tradeExample')}
          value={notes.trade}
        />
        <Note
          {...field}
          label={t('settings.ai.notes.answer')}
          phrases={[
            t('settings.ai.notes.phrases.answer1'),
            t('settings.ai.notes.phrases.answer2'),
            t('settings.ai.notes.phrases.answer3'),
          ]}
          name="answer"
          onChange={change}
          placeholder={t('settings.ai.notes.answerExample')}
          value={notes.answer}
        />
      </div>
      <p className="mt-3 max-w-[680px] text-[13.5px] leading-[1.45] text-pretty text-muted-foreground">
        {synced
          ? t('settings.ai.notes.keptSynced')
          : t('settings.ai.notes.keptDevice')}{' '}
        {t('settings.ai.notes.goes')}
      </p>
    </SettingsBlock>
  )
}

const withLine = (note: string, line: string) =>
  note.trim() ? `${note.trimEnd()}\n${line}` : line

/** Takes the phrase out and leaves the rest as it was typed. */
const without = (note: string, line: string) =>
  note
    .replace(note.includes(`\n${line}`) ? `\n${line}` : line, '')
    .replace(/^\n/, '')

function Note({
  label,
  name,
  value,
  placeholder,
  phrases,
  onChange,
  onFocus,
  onBlur,
}: {
  label: string
  name: keyof TraderNotes
  value: string
  placeholder: string
  /** Things people often want to say, for whoever stares at an empty box. */
  phrases: Array<string>
  onChange: (change: Partial<TraderNotes>) => void
  onFocus: () => void
  onBlur: () => void
}) {
  const { i18n } = useTranslation()
  const id = useId()
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[13.5px]">
        <label className="font-semibold" htmlFor={id}>
          {label}
        </label>
        {value.length >= NEARLY_FULL ? (
          <span className="text-muted-foreground tabular-nums">
            {value.length.toLocaleString(i18n.language)} /{' '}
            {NOTE_LIMIT.toLocaleString(i18n.language)}
          </span>
        ) : null}
      </div>
      <Textarea
        className="max-h-72 min-h-28 resize-none rounded-2xl px-4 py-3 text-[15px] leading-[1.45] md:text-[15px]"
        data-testid={`trader-note-${name}`}
        dir="auto"
        id={id}
        maxLength={NOTE_LIMIT}
        onBlur={onBlur}
        onChange={(event) => onChange({ [name]: event.target.value })}
        onFocus={onFocus}
        placeholder={placeholder}
        value={value}
      />
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {phrases.map((phrase) => {
          const said = value.includes(phrase)
          return (
            <button
              aria-pressed={said}
              className={cn(
                'min-h-8 cursor-pointer rounded-chip px-3 py-1 text-left text-[13px] font-medium transition-colors disabled:cursor-default disabled:opacity-50',
                said
                  ? 'bg-field-iris text-ink'
                  : 'bg-well text-quiet hover:text-foreground',
              )}
              disabled={!said && value.length + phrase.length >= NOTE_LIMIT}
              key={phrase}
              onBlur={onBlur}
              onClick={() =>
                onChange({
                  [name]: said
                    ? without(value, phrase)
                    : withLine(value, phrase),
                })
              }
              onFocus={onFocus}
              type="button"
            >
              {phrase}
            </button>
          )
        })}
      </div>
    </div>
  )
}
