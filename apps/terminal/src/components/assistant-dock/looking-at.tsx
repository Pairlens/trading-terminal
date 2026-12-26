// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Looking at BTC-USDT on OKX, 15m": the title line of the assistant's window.
 *
 * It is the one promise the window makes, that it sees what you see, so it is
 * said again whenever that changes. Words both phrases share hold still and
 * only the ones that differ roll over, letter by letter, while the eye blinks.
 */
import { useLayoutEffect, useRef } from 'react'
import { Eye } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useReducedMotion } from 'motion/react'

const ROLL_OUT = 'cubic-bezier(.5,0,.9,.5)'
const ROLL_IN = 'cubic-bezier(.2,.8,.3,1)'

function letters(text: string): HTMLSpanElement {
  const word = document.createElement('span')
  word.setAttribute('aria-hidden', 'true')
  word.className = 'col-start-1 row-start-1 whitespace-nowrap'
  for (const char of Array.from(text)) {
    const letter = document.createElement('i')
    letter.className = 'inline-block not-italic'
    letter.textContent = char === ' ' ? '\u00a0' : char
    word.append(letter)
  }
  return word
}

/** How many words two phrases share at the front and at the back. */
export function sharedWords(
  before: Array<string>,
  after: Array<string>,
): { front: number; back: number } {
  const most = Math.min(before.length, after.length) - 1
  let front = 0
  while (front < most && before[front] === after[front]) front += 1
  let back = 0
  while (
    back < most - front &&
    before[before.length - 1 - back] === after[after.length - 1 - back]
  )
    back += 1
  return { front, back }
}

function rollTo(line: HTMLElement, before: string, after: string): () => void {
  const a = before.split(' ')
  const b = after.split(' ')
  const { front, back } = sharedWords(a, b)
  const out = letters(a.slice(front, a.length - back).join(' '))
  const into = letters(b.slice(front, b.length - back).join(' '))
  const slot = document.createElement('span')
  slot.className = 'inline-grid justify-items-start overflow-clip align-bottom'
  slot.append(out, into)
  line.replaceChildren(
    a.slice(0, front).join(' ') + (front ? '\u00a0' : ''),
    slot,
    (back ? '\u00a0' : '') + (back ? a.slice(a.length - back).join(' ') : ''),
  )
  slot.animate(
    [{ width: `${out.offsetWidth}px` }, { width: `${into.offsetWidth}px` }],
    { duration: 420, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'both' },
  )
  Array.from(out.children).forEach((letter, i) =>
    letter.animate(
      [
        { transform: 'none' },
        { transform: 'translateY(-1.5em) rotate(-12deg)' },
      ],
      { duration: 200, delay: i * 14, easing: ROLL_OUT, fill: 'both' },
    ),
  )
  Array.from(into.children).forEach((letter, i) =>
    letter.animate(
      [
        { transform: 'translateY(1.6em) rotate(14deg)' },
        { transform: 'translateY(-.16em)', offset: 0.7 },
        { transform: 'none' },
      ],
      { duration: 340, delay: 120 + i * 20, easing: ROLL_IN, fill: 'both' },
    ),
  )
  const timer = setTimeout(
    () => line.replaceChildren(after),
    480 + into.children.length * 20,
  )
  return () => clearTimeout(timer)
}

export function LookingAt({ what }: { what: string }) {
  const { t } = useTranslation()
  const reduceMotion = useReducedMotion() ?? false
  const phrase = t('assistantDock.lookingAt', { what })
  const lineRef = useRef<HTMLSpanElement>(null)
  const eyeRef = useRef<SVGSVGElement>(null)
  const shown = useRef('')

  // The letters are drawn by hand, so React only ever owns the empty span.
  useLayoutEffect(() => {
    const line = lineRef.current
    if (!line || shown.current === phrase) return
    const before = shown.current
    shown.current = phrase
    if (!before || reduceMotion || line.offsetParent === null) {
      line.replaceChildren(phrase)
      return
    }
    eyeRef.current?.animate(
      [
        { transform: 'none' },
        { transform: 'scale(1.25,.08)', offset: 0.22 },
        { transform: 'scale(1.18)', offset: 0.42 },
        { transform: 'scale(1.1,.12)', offset: 0.58 },
        { transform: 'none' },
      ],
      { duration: 620, easing: 'ease-in-out' },
    )
    return rollTo(line, before, phrase)
  }, [phrase, reduceMotion])

  return (
    <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px] font-semibold">
      <Eye ref={eyeRef} className="size-4 shrink-0" strokeWidth={2} />
      <span ref={lineRef} className="min-w-0 truncate" aria-label={phrase} />
    </span>
  )
}
