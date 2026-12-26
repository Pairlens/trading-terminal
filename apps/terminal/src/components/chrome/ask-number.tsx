// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A number of an `AskField`. It is a field you type in, and under it hang a
 * few numbers worth picking, each with what it would have come to.
 *
 * What is typed is shown as it is typed; it counts once the word closes, so
 * nobody is held to the 4 of a 46,000.
 */
import { Popover } from '@base-ui/react/popover'
import { useId, useRef, useState } from 'react'

import { cn } from '@pairlens/ui'

import { ASK_POPUP, ASK_POSITIONER } from './ask-word'

import type { KeyboardEvent } from 'react'

export type NumberIdea = {
  value: number
  text: string
  hint?: string
  /** What it comes to, at the end of the row. */
  result?: string
}

export function AskNumber({
  label,
  text,
  ideas,
  note,
  read,
  onTry,
  onKeep,
  onOpenChange,
}: {
  label: string
  /** As it reads in the sentence. */
  text: string
  ideas: ReadonlyArray<NumberIdea>
  note?: string
  /** What was typed as a value, or null when it is none. */
  read: (typed: string) => number | null
  /**
   * While typing, or on an idea in the list: worth showing, not worth keeping
   * yet. Null when it is back to what it was.
   */
  onTry: (value: number | null) => void
  /** Settled, or null when it stays what it was. */
  onKeep: (value: number | null) => void
  onOpenChange?: (open: boolean) => void
}) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState<string | null>(null)
  const [at, setAt] = useState(-1)
  const listId = useId()
  const word = useRef<HTMLSpanElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const marked = at >= 0 ? ideas.at(at) : undefined
  const shown = marked?.text ?? typed ?? text

  const change = (next: boolean) => {
    if (next === open) return
    setOpen(next)
    setAt(-1)
    onOpenChange?.(next)
  }
  const start = () => {
    if (open) return
    setTyped(null)
    change(true)
  }
  const close = (value: number | null) => {
    setTyped(null)
    change(false)
    onKeep(value)
    field.current?.blur()
  }
  const settle = () => close(typed === null ? null : read(typed))
  /** An idea shows what it would do before it is picked. */
  const mark = (index: number) => {
    setAt(index)
    onTry(index >= 0 ? ideas[index].value : typed === null ? null : read(typed))
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      start()
      if (ideas.length === 0) return
      const down = event.key === 'ArrowDown'
      if (at < 0) mark(down ? 0 : ideas.length - 1)
      else mark((at + (down ? 1 : -1) + ideas.length) % ideas.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (marked) close(marked.value)
      else settle()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close(null)
    } else if (event.key === 'Tab') settle()
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next, details) => {
        // The word is the anchor, not a trigger: a press on it is not outside.
        if (
          details.event.target instanceof Node &&
          word.current?.contains(details.event.target)
        )
          return
        if (!next) settle()
      }}
    >
      <span
        ref={word}
        data-popup-open={open ? '' : undefined}
        onPointerDown={(event) => {
          if (event.target === field.current) return
          event.preventDefault()
          field.current?.focus()
        }}
        className="mx-[0.03em] inline-flex h-[1.13em] max-w-full cursor-text items-center rounded-[0.26em] bg-(--ask-ink) px-[0.27em] pb-[0.14em] align-middle leading-none text-(--ask) transition-[background-color,color,border-radius] duration-150 focus-within:ring-4 focus-within:ring-(--ask-ink)/35 data-popup-open:rounded-b-none data-popup-open:bg-solid data-popup-open:text-solid-foreground data-popup-open:ring-0"
      >
        <span className="relative inline-grid min-w-[0.9em] pb-[0.08em] tabular-nums">
          <span aria-hidden className="invisible pr-[0.06em] whitespace-pre">
            {shown || ' '}
          </span>
          <input
            ref={field}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-activedescendant={at >= 0 ? `${listId}-${at}` : undefined}
            aria-label={label}
            inputMode="decimal"
            autoComplete="off"
            spellCheck={false}
            size={1}
            value={shown}
            onFocus={(event) => {
              event.currentTarget.select()
              start()
            }}
            onClick={start}
            onChange={(event) => {
              setTyped(event.target.value)
              setAt(-1)
              const value = read(event.target.value)
              if (value !== null) onTry(value)
            }}
            onKeyDown={onKeyDown}
            className="absolute inset-0 size-full bg-transparent tracking-[inherit] outline-hidden selection:bg-current/20 selection:text-solid-foreground"
          />
        </span>
      </span>
      <Popover.Portal>
        <Popover.Positioner
          anchor={word}
          side="bottom"
          align="start"
          sideOffset={-1}
          collisionAvoidance={{ side: 'none', align: 'shift' }}
          className={ASK_POSITIONER}
        >
          <Popover.Popup
            aria-label={label}
            initialFocus={false}
            finalFocus={false}
            className={cn(
              ASK_POPUP,
              'grid max-h-(--available-height) w-[max(min(340px,100vw-2rem),calc(var(--anchor-width)+30px))] gap-0.5 overflow-y-auto',
            )}
          >
            <div id={listId} role="listbox" aria-label={label}>
              {ideas.map((idea, index) => (
                <div
                  key={`${idea.value}-${idea.hint ?? ''}`}
                  id={`${listId}-${index}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={idea.text === text}
                  data-marked={index === at ? '' : undefined}
                  onPointerMove={at === index ? undefined : () => mark(index)}
                  onPointerLeave={() => mark(-1)}
                  // The field keeps the focus, so nothing closes too early.
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => close(idea.value)}
                  className="flex min-h-[50px] cursor-pointer items-center gap-3 rounded-[13px] py-1.5 pr-3.5 pl-3 transition-colors data-marked:bg-[color-mix(in_oklab,currentColor_12%,transparent)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em] tabular-nums">
                      {idea.text}
                    </span>
                    {idea.hint ? (
                      <span className="mt-0.5 block text-[13px] leading-[1.3] font-medium opacity-70">
                        {idea.hint}
                      </span>
                    ) : null}
                  </span>
                  {idea.result ? (
                    <span className="shrink-0 text-[13px] font-semibold opacity-75">
                      {idea.result}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
            {note ? (
              <p className="px-3 pt-1.5 pb-2 text-[13px] leading-[1.3] font-medium opacity-70">
                {note}
              </p>
            ) : null}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
