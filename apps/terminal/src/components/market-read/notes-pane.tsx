// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What you thought, and what the price did after.
 *
 * A note keeps the price of its moment, which is the half people never write
 * down and the only half that can be checked later.
 */
import { useMemo, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Trans, useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui/lib/utils'
import {
  Foot,
  ForPair,
  Plot,
  pathOf,
  readPrice,
  useCoinName,
  useScale,
} from './kit'
import type { FormEvent } from 'react'
import type { Candle } from '@pairlens/shared/types'
import type { PairNote } from '@/stores/pair-notes-store'
import type { OnPair } from './kit'
import { PaneHeaderMetric } from '@/components/layout/pane-header-slot'
import { useCalmPrice } from '@/hooks/use-calm-price'
import { useMarketCandles } from '@/hooks/use-market-candles'
import { formatMove, moveClass } from '@/lib/format-move'
import { clockTime, dayText } from '@/lib/format-time'
import { toast } from '@/lib/messages'
import {
  LONGEST_NOTE,
  noteKey,
  usePairNotesStore,
} from '@/stores/pair-notes-store'

const DAY_MS = 86_400_000
const DAYS = 30

export function NotesPane() {
  return <ForPair>{(on) => <Notes {...on} />}</ForPair>
}

function Notes({ market, pairKey }: OnPair) {
  const { t } = useTranslation()
  const coin = useCoinName(market, pairKey)
  const live = useCalmPrice(market, pairKey)
  const request = useMemo(
    () => ({ market, pair: pairKey, timeframe: '1d' as const, bars: DAYS + 1 }),
    [market, pairKey],
  )
  const { candles } = useMarketCandles(request)
  const price = live ?? candles.at(-1)?.close ?? null
  const about = noteKey(market, pairKey)
  const all = usePairNotesStore((s) => s.notes)
  const notes = useMemo(
    () => all.filter((note) => note.about === about),
    [about, all],
  )
  const [hot, setHot] = useState<string | null>(null)

  const remove = (note: PairNote) => {
    const { remove: drop, restore } = usePairNotesStore.getState()
    drop(note.id)
    toast(t('marketRead.notes.removed'), {
      action: { label: t('messages.undo'), onClick: () => restore(note) },
    })
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PaneHeaderMetric>
        {t('marketRead.notes.count', { count: notes.length, coin })}
      </PaneHeaderMetric>
      <NewNote about={about} coin={coin} price={price} />
      {candles.length > 1 && price !== null && (
        <Month
          candles={candles}
          hot={hot}
          notes={notes}
          onHot={setHot}
          price={price}
        />
      )}
      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        {notes.map((note) => (
          <Note
            hot={hot === note.id}
            key={note.id}
            note={note}
            onHot={setHot}
            onRemove={() => remove(note)}
            price={price}
          />
        ))}
        <Foot className={notes.length > 0 ? 'mt-1' : 'mt-2.5'}>
          {notes.length === 0
            ? t('marketRead.notes.none')
            : t('marketRead.notes.foot')}
        </Foot>
      </div>
    </div>
  )
}

function NewNote({
  about,
  coin,
  price,
}: {
  about: string
  coin: string
  price: number | null
}) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (text.trim() === '') {
      field.current?.focus()
      return
    }
    if (price === null) return
    const kept = usePairNotesStore
      .getState()
      .add({ about, text: text.trim(), at: Date.now(), price })
    // What was written stays in the field, so it can still be copied.
    if (kept) setText('')
    else toast.error(t('marketRead.notes.noRoom'))
  }
  return (
    <form
      className="shrink-0 rounded-[11px] bg-well p-2.5 pl-3 focus-within:ring-2 focus-within:ring-ring focus-within:ring-inset"
      onSubmit={submit}
    >
      <textarea
        aria-label={t('marketRead.notes.label', { coin })}
        className="block h-11 w-full resize-none bg-transparent text-sm leading-[22px] outline-hidden placeholder:text-muted-foreground"
        maxLength={LONGEST_NOTE}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }}
        placeholder={t('marketRead.notes.placeholder', { coin })}
        ref={field}
        value={text}
      />
      <button
        className="mt-1.5 h-[30px] cursor-pointer rounded-[8px] bg-raised px-3 text-[13px] font-semibold transition-transform active:translate-y-px focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden disabled:cursor-default disabled:opacity-50"
        disabled={price === null}
        type="submit"
      >
        {price === null ? (
          t('marketRead.notes.keep')
        ) : (
          <Trans
            components={{ b: <b className="font-mono tabular-nums" /> }}
            i18nKey="marketRead.notes.keepAt"
            values={{ price: readPrice(price) }}
          />
        )}
      </button>
    </form>
  )
}

/** A month of the price, with a dot where each note was written. */
function Month({
  candles,
  notes,
  price,
  hot,
  onHot,
}: {
  candles: Array<Candle>
  notes: Array<PairNote>
  price: number
  hot: string | null
  onHot: (id: string | null) => void
}) {
  const { t } = useTranslation()
  const start = candles[0].ts
  const now = Date.now()
  const across = (at: number) => ((at - start) / (now - start)) * 100
  const closes = [...candles.slice(0, -1).map(({ close }) => close), price]
  const low = Math.min(...closes)
  const high = Math.max(...closes)
  const y = useScale(low, high, 10)
  const seen = notes.filter((note) => note.at >= start)
  return (
    <div className="relative mt-2.5 mb-1 h-16 shrink-0">
      <div className="absolute inset-y-0 right-2 left-1.5">
        <Plot label={t('marketRead.notes.plot', { count: DAYS })}>
          <path
            d={pathOf(
              closes.map((close, i) => [
                (i / (closes.length - 1)) * 100,
                y(close),
              ]),
            )}
            fill="none"
            stroke="var(--muted-foreground)"
            strokeLinejoin="round"
            strokeWidth={1.75}
          />
        </Plot>
        {seen.map((note) => (
          <i
            className={cn(
              'read-pop absolute -mt-[5.5px] -ml-[5.5px] size-[11px] rounded-full bg-field-gold ring-2 ring-card transition-[scale]',
              hot === note.id && 'scale-150',
            )}
            key={note.id}
            onPointerEnter={() => onHot(note.id)}
            onPointerLeave={() => onHot(null)}
            style={{
              left: `${Math.min(100, across(note.at))}%`,
              top: `${y(Math.min(high, Math.max(low, note.price)))}%`,
            }}
          />
        ))}
      </div>
    </div>
  )
}

function Note({
  note,
  price,
  hot,
  onHot,
  onRemove,
}: {
  note: PairNote
  price: number | null
  hot: boolean
  onHot: (id: string | null) => void
  onRemove: () => void
}) {
  const { t, i18n } = useTranslation()
  const move = price === null ? null : (price / note.price - 1) * 100
  return (
    <article
      className="group read-new border-t border-(--pane-rule) py-2.5 first:border-t-0"
      onPointerEnter={() => onHot(note.id)}
      onPointerLeave={() => onHot(null)}
    >
      <p
        className={cn(
          'text-[13.5px] leading-[1.45] break-words whitespace-pre-line',
          hot &&
            'underline decoration-field-gold decoration-2 underline-offset-4',
        )}
      >
        {note.text}
      </p>
      <div className="mt-1 flex h-6 items-center justify-between gap-3 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          <Trans
            components={{ b: <b className="font-mono font-medium" /> }}
            i18nKey="marketRead.notes.when"
            values={{
              when: whenText(note.at, i18n.language),
              price: readPrice(note.price),
            }}
          />
        </span>
        <span className="flex shrink-0 items-center gap-1">
          <button
            aria-label={t('marketRead.notes.remove')}
            className="grid size-6 cursor-pointer place-items-center rounded-[7px] opacity-0 transition-opacity group-hover:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden pointer-coarse:opacity-100"
            onClick={onRemove}
            type="button"
          >
            <X aria-hidden className="size-3.5" />
          </button>
          {move !== null && (
            <span className={cn('font-mono tabular-nums', moveClass(move, 1))}>
              {t('marketRead.notes.since', { move: formatMove(move, 1) })}
            </span>
          )}
        </span>
      </div>
    </article>
  )
}

/** The clock today, the weekday this week, the date before that. */
function whenText(at: number, language: string): string {
  const now = new Date()
  const midnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
  ).getTime()
  if (at >= midnight) return clockTime(at, language)
  if (at >= midnight - 6 * DAY_MS) {
    return new Intl.DateTimeFormat(language, { weekday: 'long' }).format(at)
  }
  return dayText(at, language)
}
