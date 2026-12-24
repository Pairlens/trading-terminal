// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A phrase to type, one tile per letter. A tile fills when its letter is
 * right; a wrong one never goes in, and the row shakes its head.
 *
 * Japanese, Korean and Chinese are written in two steps, so nothing is judged
 * until the word is chosen: what is being written shows above the tiles.
 */
import { useEffect, useRef, useState } from 'react'

import { cn } from '@pairlens/ui'

import type { Ref } from 'react'
import { phraseFit, phraseLength, phraseTiles } from '@/lib/bots/arm-phrase'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'
import { shake } from '@/lib/motion/travel'

const POP = 'cubic-bezier(.2,1.5,.4,1)'

/** Longer phrases get smaller tiles, so every language stays on one line. */
const size = (letters: number) =>
  letters > 12
    ? 'gap-1 [--tile:28px] [--round:11px]'
    : letters > 11
      ? 'gap-[5px] [--tile:34px] [--round:12px]'
      : letters > 8
        ? 'gap-1.5 [--tile:42px] [--round:14px]'
        : 'gap-[7px] [--tile:50px] [--round:15px]'

export function PhraseTiles({
  phrase,
  label,
  typed,
  onTyped,
  onEnter,
  writing,
  inputRef,
  rowRef,
}: {
  phrase: string
  label: string
  typed: string
  onTyped: (typed: string) => void
  onEnter: () => void
  /** What is on the way to becoming a word, for the line above. */
  writing: (text: string) => void
  inputRef: Ref<HTMLInputElement>
  rowRef: Ref<HTMLLabelElement>
}) {
  const tiles = phraseTiles(phrase)
  const letters = phraseLength(phrase)
  const filled = Math.max(0, phraseFit(typed, phrase))
  const done = filled === letters
  const row = useRef<HTMLSpanElement>(null)
  // What the field holds while a word is being chosen. It is not an answer.
  const [draft, setDraft] = useState<string | null>(null)

  const judge = (text: string) => {
    setDraft(null)
    writing('')
    if (phraseFit(text, phrase) >= 0) onTyped(text)
    else shake(row.current)
  }

  const before = useRef(filled)
  useEffect(() => {
    const was = before.current
    before.current = filled
    if (filled <= was || prefersReducedMotion()) return
    const all = row.current?.querySelectorAll('[data-letter]') ?? []
    if (filled < letters) {
      all[filled - 1]?.animate(
        [
          { translate: '0 9px', scale: '.93' },
          { translate: '0 0', scale: '1' },
        ],
        { duration: 220, easing: POP },
      )
      return
    }
    all.forEach((tile, i) =>
      tile.animate(
        [
          { translate: '0 0' },
          { translate: '0 -12px', offset: 0.35 },
          { translate: '0 3px', scale: '1.02 .97', offset: 0.7 },
          { translate: '0 0', scale: '1' },
        ],
        { duration: 440, delay: i * 30, easing: 'cubic-bezier(.3,0,.3,1)' },
      ),
    )
  }, [filled, letters])

  let letter = -1
  return (
    <label ref={rowRef} className="relative mt-[9px] block cursor-text">
      <input
        ref={inputRef}
        aria-label={label}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        value={draft ?? typed}
        onChange={(event) => {
          const text = event.target.value
          const native = event.nativeEvent as Partial<InputEvent>
          if (native.isComposing) {
            setDraft(text)
            writing(phraseFit(text, phrase) < 0 ? text : '')
            return
          }
          judge(text)
        }}
        onCompositionEnd={(event) => judge(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) onEnter()
        }}
        className="peer absolute inset-0 z-10 size-full cursor-text opacity-0"
      />
      <span
        ref={row}
        aria-hidden
        className={cn(
          'flex peer-focus:[&_[data-now]::after]:bg-foreground',
          size(letters),
        )}
      >
        {tiles.map((tile, i) => {
          if (tile.trim() === '') return <i key={i} className="w-3 sm:w-5" />
          letter += 1
          const at = letter
          return (
            <i
              key={i}
              data-letter
              data-now={at === filled || undefined}
              className={cn(
                'relative flex h-16 min-w-0 flex-1 items-center justify-center rounded-(--round) font-display text-[length:min(var(--tile),7.5vw)] leading-none font-bold tracking-[-0.04em] not-italic transition-colors duration-200 sm:h-[84px]',
                done
                  ? 'bg-raised text-foreground'
                  : at < filled
                    ? 'bg-solid text-solid-foreground'
                    : 'bg-raised text-lip',
                at === filled &&
                  'after:absolute after:inset-x-[22%] after:bottom-2.5 after:h-1 after:rounded-xs after:bg-lip',
              )}
              style={
                done ? { transitionDelay: `${at * 30 + 180}ms` } : undefined
              }
            >
              {tile}
            </i>
          )
        })}
      </span>
    </label>
  )
}
