// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A sentence you finish.
 *
 * Several pages ask for something in one large sentence ("Show me desks for
 * any trader") and let you change the words in it. `AskField` is the sentence
 * on its solid field; `AskWord` is one word of it. Pressing a word opens its
 * list right under it, attached, so it is clear which word the list belongs
 * to; picking swaps the word in place and the sentence closes up around it.
 *
 * The keyboard, the focus and the screen reader are the menu primitive's.
 */
import { Menu } from '@base-ui/react/menu'
import { Check, ChevronDown } from 'lucide-react'
import { useLayoutEffect, useRef } from 'react'

import { cn } from '@pairlens/ui'

import type { CSSProperties, ReactNode } from 'react'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

/**
 * The word itself. Open, it squares off into the list that hangs from it.
 *
 * The block hangs a little low so "any trader", with its tail, sits in the
 * middle of it. `--word-rise` lifts the block and leaves the text on the
 * sentence's line, for words without tails: tickers, or a script that has none
 * (`lib/writing-systems.css`).
 */
export const ASK_TRIGGER =
  'group/word relative -top-(--word-rise,0em) mx-[0.03em] inline-flex h-(--word-tall,1.13em) max-w-full cursor-pointer items-center gap-[0.16em] rounded-[0.26em] bg-(--ask-ink) px-[0.27em] pb-[calc(0.14em-2*var(--word-rise,0em))] align-middle leading-none tracking-[inherit] text-(--ask) outline-hidden transition-[background-color,color,border-radius,transform] duration-150 focus-visible:ring-4 focus-visible:ring-(--ask-ink)/35 active:translate-y-[3px] data-popup-open:rounded-b-none data-popup-open:bg-solid data-popup-open:text-solid-foreground'

/** The text in it. Room to spare above and below, or `truncate` cuts the marks
 *  a Thai or a Vietnamese word carries. */
export const ASK_TEXT =
  'truncate -mt-[0.25em] -mb-[0.1em] pt-[0.25em] pb-[0.18em]'

/** What hangs from the word: the list, on the no-money solid. */
export const ASK_POPUP =
  'rounded-[0_18px_18px_18px] bg-solid p-1.5 text-solid-foreground outline-hidden transition-[clip-path,opacity] duration-200 ease-settle [clip-path:inset(0_round_0_18px_18px_18px)] data-ending-style:opacity-0 data-starting-style:[clip-path:inset(0_0_100%_0_round_0_18px_18px_18px)] motion-reduce:transition-none'

export const ASK_POSITIONER = 'isolate z-50 outline-hidden'

export type AskOption<T extends string> = {
  value: T
  /** As it reads inside the sentence. */
  label: string
  /** One line under it, in the list only. */
  hint?: string
}

export function AskField({
  children,
  fill,
  ink = 'var(--ink)',
  className,
  textClassName,
}: {
  children: ReactNode
  /** The field's colour, and the colour of the words that can change. */
  fill: string
  ink?: string
  className?: string
  /** For a sentence that is longer than most. */
  textClassName?: string
}) {
  return (
    <section
      className={cn(
        '@container rounded-board bg-(--ask) text-(--ask-ink) transition-colors duration-300',
        className,
      )}
      style={{ '--ask': fill, '--ask-ink': ink } as CSSProperties}
    >
      <div
        className={cn(
          'px-[3cqi] py-[2.6cqi] font-display text-[clamp(26px,4.6cqi,62px)] leading-(--sentence-line,1.24) font-bold tracking-[-0.055em] @min-[1400px]:px-9 @min-[1400px]:py-8',
          textClassName,
        )}
      >
        {children}
      </div>
    </section>
  )
}

/** `Anything` in the list, `anything` in the sentence. */
function capital(text: string): string {
  const [first = '', ...rest] = [...text]
  return first.toLocaleUpperCase() + rest.join('')
}

/**
 * The word changes size with what it says, and everything after it moves:
 * slide there instead of jumping.
 */
export function useWordRoll(word: string) {
  const trigger = useRef<HTMLButtonElement>(null)
  const text = useRef<HTMLSpanElement>(null)
  const width = useRef(0)

  useLayoutEffect(() => {
    const el = trigger.current
    if (!el) return
    const from = width.current
    width.current = el.offsetWidth
    if (!from || from === width.current || prefersReducedMotion()) return
    el.animate([{ width: `${from}px` }, { width: `${width.current}px` }], {
      duration: 240,
      easing: 'cubic-bezier(.2,.9,.2,1)',
    })
    text.current?.animate(
      [
        { translate: '0 .55em', opacity: 0 },
        { translate: '0 -.07em', opacity: 1, offset: 0.65 },
        { translate: '0 0' },
      ],
      { duration: 300, easing: 'ease-out' },
    )
  }, [word])

  return { trigger, text }
}

export function AskWord<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  /** What this word decides, for a screen reader. */
  label: string
  value: T
  options: ReadonlyArray<AskOption<T>>
  onChange: (value: T) => void
}) {
  const current = options.find((o) => o.value === value) ?? options[0]
  const { trigger, text } = useWordRoll(current.label)

  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        ref={trigger}
        aria-label={`${label}: ${current.label}`}
        className={ASK_TRIGGER}
      >
        <span ref={text} className={ASK_TEXT}>
          {current.label}
        </span>
        <ChevronDown
          aria-hidden
          strokeWidth={2.75}
          className="mt-[0.1em] size-[0.42em] shrink-0 transition-transform duration-300 ease-settle group-data-popup-open/word:rotate-180"
        />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          side="bottom"
          align="start"
          sideOffset={-1}
          collisionAvoidance={{ side: 'none', align: 'shift' }}
          className={ASK_POSITIONER}
        >
          <Menu.Popup
            className={cn(
              ASK_POPUP,
              'grid max-h-(--available-height) min-w-[max(270px,calc(var(--anchor-width)+30px))] gap-0.5 overflow-y-auto',
            )}
          >
            <Menu.RadioGroup
              value={value}
              onValueChange={(next: T) => onChange(next)}
              aria-label={label}
              className="grid gap-0.5"
            >
              {options.map((option) => (
                <Menu.RadioItem
                  key={option.value}
                  value={option.value}
                  closeOnClick
                  className="flex min-h-[46px] cursor-pointer items-center gap-3 rounded-[13px] py-1.5 pr-3.5 pl-3 text-left outline-hidden transition-colors select-none data-checked:bg-[color-mix(in_oklab,currentColor_14%,transparent)] data-highlighted:bg-[color-mix(in_oklab,currentColor_10%,transparent)]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-[21px] leading-[1.1] font-semibold tracking-[-0.04em]">
                      {capital(option.label)}
                    </span>
                    {option.hint ? (
                      <span className="mt-0.5 block text-[13px] leading-[1.3] font-medium opacity-70">
                        {option.hint}
                      </span>
                    ) : null}
                  </span>
                  <Menu.RadioItemIndicator className="shrink-0">
                    <Check className="size-[22px]" strokeWidth={3} />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
