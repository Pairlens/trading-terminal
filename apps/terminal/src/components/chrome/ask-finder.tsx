// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A word of an `AskField` whose list is too long to read: it opens a field to
 * type in, attached to the word, and the list under it narrows as you go.
 *
 * A row that cannot be picked is still listed, with the reason and what to do
 * about it. Somebody looking for a thing they made learns nothing from it not
 * being there.
 */
import { Popover } from '@base-ui/react/popover'
import { ChevronDown, Search } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'

import { cn } from '@pairlens/ui'

import {
  ASK_POPUP,
  ASK_POSITIONER,
  ASK_TEXT,
  ASK_TRIGGER,
  useWordRoll,
} from './ask-word'

import type { KeyboardEvent, ReactNode } from 'react'
import { HEADER_CHIP } from '@/components/chrome/header-chrome'
import { formatMove, moveClass } from '@/lib/format-move'

export type FinderRow<T extends string> = {
  value: T
  label: string
  hint?: string
  icon?: ReactNode
  /** What it comes to, at the end of the row. */
  result?: ReactNode
  /** Other words it can be found by. */
  words?: string
  /** It cannot be picked, and this is what can be done about it. */
  instead?: { text: string; onPress: () => void }
}

export type FinderGroup<T extends string> = {
  label: string
  rows: ReadonlyArray<FinderRow<T>>
}

const MOST_ROWS = 60

/** How well a row answers what was typed. 0 is not at all. */
export function finderScore(row: FinderRow<string>, query: string): number {
  if (!query) return 1
  const label = row.label.toLowerCase()
  if (label.startsWith(query)) return 4
  if (label.includes(query)) return 3
  const all =
    `${label} ${row.hint ?? ''} ${row.words ?? ''} ${row.value}`.toLowerCase()
  return query.split(/\s+/).every((word) => all.includes(word)) ? 1 : 0
}

export function AskFinder<T extends string>({
  label,
  word,
  value,
  groups,
  placeholder,
  none,
  note,
  action,
  inline = false,
  chip,
  onChange,
  onQuery,
  onOpenChange,
}: {
  /** What this word decides, for a screen reader. */
  label: string
  /** As it reads inside the sentence. */
  word: string
  value: T | null
  groups: ReadonlyArray<FinderGroup<T>>
  placeholder: string
  none: string
  /** One line under the list. */
  note?: string
  action?: ReactNode
  /** Keep a short hint on the same line as the name. */
  inline?: boolean
  /** Outside a sentence: what the chip that opens the list shows. */
  chip?: ReactNode
  onChange: (value: T) => void
  /** For lists that are looked up as you type. */
  onQuery?: (query: string) => void
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const listId = useId()
  const list = useRef<HTMLDivElement>(null)
  const { trigger, text } = useWordRoll(word)

  const wanted = query.trim().toLowerCase()
  const found = useMemo(
    () =>
      groups
        .map((group) => {
          const rows = group.rows
            .map((row) => ({ row, score: finderScore(row, wanted) }))
            .filter((entry) => entry.score > 0)
          if (wanted) rows.sort((a, b) => b.score - a.score)
          return {
            label: group.label,
            count: rows.length,
            rows: rows.slice(0, MOST_ROWS).map((entry) => entry.row),
          }
        })
        .filter((group) => group.rows.length > 0),
    [groups, wanted],
  )
  const pickable = found.flatMap((group) =>
    group.rows.filter((row) => !row.instead),
  )
  const marked = pickable.at(Math.min(at, pickable.length - 1))
  const total = groups.reduce((sum, group) => sum + group.rows.length, 0)
  const shown = found.reduce((sum, group) => sum + group.count, 0)

  const change = (next: boolean) => {
    setOpen(next)
    onOpenChange?.(next)
    if (!next) return
    setQuery('')
    onQuery?.('')
    setAt(
      Math.max(
        0,
        groups
          .flatMap((group) => group.rows)
          .filter((row) => !row.instead)
          .findIndex((row) => row.value === value),
      ),
    )
  }
  const pick = (row: FinderRow<T>) => {
    change(false)
    if (row.value !== value) onChange(row.value)
  }
  const move = (to: number) => {
    const next = Math.max(0, Math.min(pickable.length - 1, to))
    setAt(next)
    requestAnimationFrame(() => {
      list.current
        ?.querySelector('[data-marked]')
        ?.scrollIntoView({ block: 'nearest' })
    })
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[
      event.key
    ]
    if (step !== undefined) {
      event.preventDefault()
      move(Math.min(at, pickable.length - 1) + step)
    } else if (event.key === 'Enter' && marked) {
      event.preventDefault()
      pick(marked)
    }
  }

  return (
    <Popover.Root open={open} onOpenChange={change}>
      {chip ? (
        <Popover.Trigger
          aria-label={`${label}: ${word}`}
          className={cn(HEADER_CHIP, 'bg-well')}
        >
          {chip}
          <ChevronDown className="size-[13px] text-muted-foreground" />
        </Popover.Trigger>
      ) : (
        <Popover.Trigger
          ref={trigger}
          aria-label={`${label}: ${word}`}
          className={ASK_TRIGGER}
        >
          <span ref={text} className={ASK_TEXT}>
            {word}
          </span>
          <ChevronDown
            aria-hidden
            strokeWidth={2.75}
            className="mt-[0.1em] size-[0.42em] shrink-0 transition-transform duration-300 ease-settle group-data-popup-open/word:rotate-180"
          />
        </Popover.Trigger>
      )}
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="start"
          sideOffset={chip ? 6 : -1}
          collisionAvoidance={{ side: chip ? 'flip' : 'none', align: 'shift' }}
          className={ASK_POSITIONER}
        >
          <Popover.Popup
            aria-label={label}
            className={cn(
              ASK_POPUP,
              'flex max-h-[min(520px,var(--available-height))] max-w-[calc(100vw-2rem)] flex-col overflow-hidden p-0',
              chip
                ? 'w-[min(420px,100vw-2rem)] rounded-[18px]'
                : 'w-[max(min(600px,100vw-2rem),calc(var(--anchor-width)+30px))]',
            )}
          >
            <label className="flex h-[60px] shrink-0 items-center gap-3 bg-[color-mix(in_oklab,currentColor_9%,transparent)] px-[18px]">
              <Search aria-hidden className="size-[21px]" strokeWidth={2.5} />
              <input
                role="combobox"
                aria-expanded
                aria-controls={listId}
                aria-activedescendant={
                  marked ? `${listId}-${marked.value}` : undefined
                }
                aria-label={placeholder}
                placeholder={placeholder}
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  onQuery?.(event.target.value.trim())
                  setAt(0)
                  list.current?.scrollTo({ top: 0 })
                }}
                onKeyDown={onKeyDown}
                className="min-w-0 flex-1 bg-transparent font-display text-2xl leading-none font-semibold tracking-[-0.045em] outline-hidden placeholder:text-current placeholder:opacity-50"
              />
              <span className="shrink-0 text-[13px] font-semibold opacity-65 tabular-nums">
                {wanted ? `${shown} / ${total}` : total}
              </span>
            </label>
            <div
              ref={list}
              id={listId}
              role="listbox"
              aria-label={label}
              className="min-h-0 flex-1 scroll-pt-9 overflow-y-auto p-1.5 pt-1 [scrollbar-width:none]"
            >
              {found.map((group) => (
                <div key={group.label} role="group" aria-label={group.label}>
                  <div className="flex justify-between px-3 pt-3 pb-1.5 text-[13px] font-semibold opacity-60">
                    <span>{group.label}</span>
                    <span className="tabular-nums">{group.count}</span>
                  </div>
                  {group.rows.map((row) => (
                    <Row
                      key={row.value}
                      id={`${listId}-${row.value}`}
                      row={row}
                      query={wanted}
                      inline={inline}
                      marked={row === marked}
                      chosen={row.value === value}
                      onOver={() => setAt(pickable.indexOf(row))}
                      onPick={() => pick(row)}
                      onLeave={() => change(false)}
                    />
                  ))}
                </div>
              ))}
              {found.length === 0 ? (
                <p className="px-3.5 pt-5 pb-6 text-[15px] font-medium">
                  {none}
                </p>
              ) : null}
            </div>
            {note || action ? (
              <div className="flex h-12 shrink-0 items-center gap-2 bg-[color-mix(in_oklab,currentColor_6%,transparent)] pr-2 pl-[18px] text-[13px] font-medium">
                <span className="min-w-0 flex-1 truncate opacity-65">
                  {note}
                </span>
                {action}
              </div>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Row<T extends string>({
  id,
  row,
  query,
  inline,
  marked,
  chosen,
  onOver,
  onPick,
  onLeave,
}: {
  id: string
  row: FinderRow<T>
  query: string
  inline: boolean
  marked: boolean
  chosen: boolean
  onOver: () => void
  onPick: () => void
  onLeave: () => void
}) {
  const { instead } = row
  const body = (
    <>
      {row.icon}
      <span
        className={cn(
          'min-w-0 flex-1',
          inline && 'flex items-baseline gap-2.5',
          instead && 'opacity-60',
        )}
      >
        <span className="block truncate font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.04em]">
          <Found text={row.label} query={query} />
        </span>
        {row.hint ? (
          <span
            className={cn(
              'text-[13px] leading-[1.3] font-medium opacity-70',
              inline ? 'truncate' : 'mt-0.5 block',
            )}
          >
            {row.hint}
          </span>
        ) : null}
      </span>
    </>
  )
  const shape =
    'flex min-h-[46px] w-full items-center gap-3 rounded-[13px] py-1.5 pr-3.5 pl-3 text-left'
  if (instead) {
    return (
      <div className={shape}>
        {body}
        <button
          type="button"
          onClick={() => {
            onLeave()
            instead.onPress()
          }}
          className="shrink-0 cursor-pointer rounded-pick text-[13px] font-semibold underline underline-offset-[3px] outline-hidden focus-visible:ring-2 focus-visible:ring-current"
        >
          {instead.text}
        </button>
      </div>
    )
  }
  return (
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={chosen}
      data-marked={marked ? '' : undefined}
      onPointerMove={marked ? undefined : onOver}
      onClick={onPick}
      className={cn(
        shape,
        'cursor-pointer transition-colors data-marked:bg-[color-mix(in_oklab,currentColor_12%,transparent)]',
      )}
    >
      {body}
      {row.result ? (
        <span className="shrink-0 font-display text-base font-semibold tracking-[-0.02em] tabular-nums">
          {row.result}
        </span>
      ) : null}
    </div>
  )
}

/** The name with the part you typed marked in it. */
function Found({ text, query }: { text: string; query: string }) {
  const lower = text.toLowerCase()
  const part = query.split(/\s+/).find((word) => word && lower.includes(word))
  if (!part) return text
  const from = lower.indexOf(part)
  return (
    <>
      {text.slice(0, from)}
      <mark className="rounded-[4px] bg-(--ask-mark,var(--field-violet,var(--field-iris))) text-ink shadow-[0_0_0_2px_var(--ask-mark,var(--field-iris))]">
        {text.slice(from, from + part.length)}
      </mark>
      {text.slice(from + part.length)}
    </>
  )
}

/**
 * A result in the money colours. The list hangs on the solid, which is light
 * on a dark theme and dark on a light one, so the usual text colours would be
 * the wrong way round.
 */
export function FinderMove({ percent }: { percent: number }) {
  const way = moveClass(percent, 1)
  return (
    <span
      className={cn(
        way === 'text-up' &&
          'text-[oklch(from_var(--up)_0.8_c_h)] dark:text-[oklch(from_var(--up)_0.48_c_h)]',
        way === 'text-down' &&
          'text-[oklch(from_var(--down)_0.74_c_h)] dark:text-[oklch(from_var(--down)_0.5_c_h)]',
      )}
    >
      {formatMove(percent, 1)}
    </span>
  )
}
